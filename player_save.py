"""玩家存档：金币、已解锁英雄、科技树与已结算的对局。

- 开发环境写入 `<仓库>/save/profile.json`（已 gitignore，方便随时维护测试存档）。
- PyInstaller 打包后写入 `%LOCALAPPDATA%/2d-da-jibai/save.json`：安装目录通常在
  Program Files 下不可写，写在那里会导致存档失败。
- 设置环境变量 `DAJIBAI_SAVE` 可指定存档路径（自动化测试用）。

存档结构：
    {
      "version": 6,
      "username": "",             # 玩家在本地与联机中使用的名称
      "coins": 0,                 # 当前金币
      "infinite_coins": false,    # 测试存档：金币无限，购买不扣钱
      "unlocked_heroes": [],      # 额外解锁的英雄（免费英雄恒解锁，不入档）
      "tech_nodes": {},           # 科技树节点等级 {node_id: level}（旧装备存档读入时自动退币迁移）
      "battle_entry_transition_unlocked": false, # 是否永久解锁战场圆形入场动画
      "battle_entry_transition_enabled": false,  # 是否启用战场圆形入场动画
      "battle_entry_road_unlocked": false, # 是否永久解锁道路追击入场动画
      "battle_entry_selected_effect": "classic", # 当前入场动画
      "settled_runs": []          # 已结算的对局编号（同一局只发一次金币）
    }
"""

from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import threading
import time
from contextvars import ContextVar
from pathlib import Path

import tech_tree

# ---------- 存档作用域（本地单文件 / 云端按身份分档） ----------
# 统一入口：应用层只调 bind_scope()，不直接碰路径。
#   bind_scope("")     → 本地单文件档（桌面版、开发环境，老存档原样保留）
#   bind_scope("<uid>") → 该身份独占的一份存档（云端网页版，cookie 里的身份标识）
# 用 ContextVar 而不是模块级变量：Flask 多线程并发请求时各请求的身份互不串档。
_ACTIVE_SCOPE: ContextVar[str] = ContextVar("dajibai_archive_scope", default="")
UID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def valid_uid(uid: str) -> bool:
    """身份标识格式校验；同时挡住路径穿越（只允许字母数字下划线连字符）。"""
    return bool(UID_PATTERN.match(uid or ""))


def bind_scope(uid: str = "") -> str:
    """绑定当前存档身份，返回生效的 scope。空字符串 = 本地单文件档。"""
    value = uid if valid_uid(uid) else ""
    _ACTIVE_SCOPE.set(value)
    return value


def current_scope() -> str:
    """当前生效的存档身份；空字符串表示本地单文件档。"""
    return _ACTIVE_SCOPE.get()

SAVE_VERSION = tech_tree.TECH_SAVE_VERSION
BATTLE_ENTRY_TRANSITION_PRICE = 1500
BATTLE_ENTRY_ROAD_PRICE = 1500
# 结算公式：通过波次 × 10 + 击杀数 × 1，单局上限 500。
COINS_PER_WAVE = 10
COINS_PER_KILL = 1
COINS_RUN_CAP = 500
# 只保留最近若干局的对局编号，避免存档无限膨胀。
SETTLED_HISTORY = 120
# 金币上限，防止手改/导入的存档写出天文数字。
MAX_COINS = 999_999_999
# 测试存档可以把金币直接写成这些词，表示无限金币。
INFINITE_WORDS = {"infinity", "infinite", "inf", "∞", "无限", "무한"}

_LOCK = threading.RLock()

# ── 剧情进度（与对战数据完全隔离，单独一个 "story" 子结构）──────────────────
# 结构版本变了就 +1；读档时版本不符会保守丢弃该子结构，不影响金币与英雄。
STORY_STATE_VERSION = 1
# 防御性上限，避免手改存档把文件撑爆。
STORY_CHAPTER_LIMIT = 64
STORY_FLAG_LIMIT = 64
STORY_REWARD_LIMIT = 256


def default_story_state() -> dict:
    return {"version": STORY_STATE_VERSION, "chapters": {}}


def _normalized_story(raw) -> dict:
    """把任意形状的剧情进度整理成合法结构，坏数据一律丢弃而不是报错。"""
    state = default_story_state()
    if not isinstance(raw, dict):
        return state
    if raw.get("version") != STORY_STATE_VERSION:
        return state
    chapters = raw.get("chapters")
    if not isinstance(chapters, dict):
        return state
    for chapter_id, entry in list(chapters.items())[:STORY_CHAPTER_LIMIT]:
        if not isinstance(chapter_id, str) or not chapter_id or not isinstance(entry, dict):
            continue
        flags = {}
        for key, value in list((entry.get("flags") or {}).items())[:STORY_FLAG_LIMIT]:
            if isinstance(key, str) and key:
                flags[key] = bool(value)
        objectives = {}
        for key, value in list((entry.get("objectives") or {}).items())[:STORY_FLAG_LIMIT]:
            if isinstance(key, str) and key:
                objectives[key] = bool(value)
        choices = {}
        for key, value in list((entry.get("choices") or {}).items())[:STORY_FLAG_LIMIT]:
            if isinstance(key, str) and key:
                choices[key] = str(value)[:64]
        rewards = [
            str(item)[:96]
            for item in (entry.get("claimed_rewards") or [])
            if isinstance(item, str) and item
        ][:STORY_REWARD_LIMIT]
        state["chapters"][chapter_id] = {
            "node": entry.get("node") if isinstance(entry.get("node"), str) else None,
            "flags": flags,
            "objectives": objectives,
            "choices": choices,
            "claimed_rewards": rewards,
            "completed": bool(entry.get("completed")),
            "updated_at": float(entry.get("updated_at") or 0),
        }
    return state


def save_path() -> Path:
    override = os.environ.get("DAJIBAI_SAVE")
    if override:
        return Path(override).expanduser()
    scope = current_scope()
    if scope:
        # 云端多用户：每个身份一份存档，互不干扰
        profiles = Path(__file__).resolve().parent / "save" / "profiles"
        profiles.mkdir(parents=True, exist_ok=True)
        return profiles / f"{scope}.json"
    if getattr(sys, "frozen", False):
        base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
        return Path(base) / "2d-da-jibai" / "save.json"
    return Path(__file__).resolve().parent / "save" / "profile.json"


def default_profile() -> dict:
    return {
        "version": SAVE_VERSION,
        "username": "",
        "coins": 0,
        "infinite_coins": False,
        "unlocked_heroes": [],
        "tech_nodes": {},
        "battle_entry_transition_unlocked": False,
        "battle_entry_transition_enabled": False,
        "battle_entry_road_unlocked": False,
        "battle_entry_selected_effect": "classic",
        "settled_runs": [],
        "story": default_story_state(),
    }


def _truthy(value) -> bool:
    """宽松判断布尔值：手写存档里的 "true" / "1" / "infinity" 都算真。"""
    if isinstance(value, str):
        return value.strip().lower() in INFINITE_WORDS | {"1", "true", "yes", "on"}
    return bool(value)


def _normalized(raw) -> dict:
    """把任意（可能被手改坏的）存档整理成合法结构。"""
    profile = default_profile()
    if not isinstance(raw, dict):
        return profile
    username = raw.get("username")
    if isinstance(username, str):
        username = username.strip()
        if username and len(username) <= 20 and not any(ord(char) < 32 or ord(char) == 127 for char in username):
            profile["username"] = username
    infinite = _truthy(raw.get("infinite_coins"))
    coins = raw.get("coins")
    if isinstance(coins, str):
        # 手写的测试存档允许直接把金币写成 "infinity"
        if coins.strip().lower() in INFINITE_WORDS:
            infinite = True
        coins = 0
    if isinstance(coins, bool) or not isinstance(coins, (int, float)) or coins != coins:
        coins = 0
    elif coins == float("inf"):
        infinite = True
        coins = 0
    elif coins <= 0:
        coins = 0
    profile["coins"] = min(MAX_COINS, int(coins))
    profile["infinite_coins"] = infinite
    profile["battle_entry_transition_unlocked"] = _truthy(raw.get("battle_entry_transition_unlocked"))
    profile["battle_entry_road_unlocked"] = _truthy(raw.get("battle_entry_road_unlocked"))
    selected_effect = raw.get("battle_entry_selected_effect")
    if not isinstance(selected_effect, str) or selected_effect not in {"classic", "circle", "road"}:
        selected_effect = "circle" if _truthy(raw.get("battle_entry_transition_enabled")) else "classic"
    if selected_effect == "circle" and not profile["battle_entry_transition_unlocked"]:
        selected_effect = "classic"
    if selected_effect == "road" and not profile["battle_entry_road_unlocked"]:
        selected_effect = "classic"
    profile["battle_entry_selected_effect"] = selected_effect
    profile["battle_entry_transition_enabled"] = selected_effect == "circle"
    unlocked = raw.get("unlocked_heroes")
    if isinstance(unlocked, list):
        seen = []
        for item in unlocked:
            if isinstance(item, str) and item and item not in seen:
                seen.append(item)
        profile["unlocked_heroes"] = seen
    settled = raw.get("settled_runs")
    if isinstance(settled, list):
        profile["settled_runs"] = [str(item) for item in settled if isinstance(item, str)][-SETTLED_HISTORY:]

    # 科技树（存档版本 6）：只保存节点等级；旧装备存档自动迁移——
    # 背包里的旧装备按品质退还金币，装备字段自此不再保留，重复读档不会二次退币。
    raw_nodes = raw.get("tech_nodes")
    if isinstance(raw_nodes, dict):
        profile["tech_nodes"] = tech_tree.normalize_levels(raw_nodes)
    else:
        profile["tech_nodes"] = {}
        refund = tech_tree.legacy_equipment_refund(raw.get("equipment_inventory"))
        if refund:
            profile["coins"] = min(MAX_COINS, profile["coins"] + refund)

    # 剧情进度：独立子结构，旧存档没有时补默认值
    profile["story"] = _normalized_story(raw.get("story"))

    return profile


def write(profile: dict) -> None:
    """原子写入，避免中途崩溃留下半截存档。"""
    path = save_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(profile, ensure_ascii=False, indent=2)
    handle, temporary = tempfile.mkstemp(dir=str(path.parent), prefix=".profile-", suffix=".tmp")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as stream:
            stream.write(payload)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    except OSError:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def load() -> dict:
    """读取存档；文件不存在或损坏时按默认值重建。"""
    with _LOCK:
        path = save_path()
        raw = None
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            raw = None
        profile = _normalized(raw)
        needs_write = raw is None or not path.exists()
        if isinstance(raw, dict) and (
            raw.get("version") != SAVE_VERSION
            or not isinstance(raw.get("tech_nodes"), dict)
            or "equipment_inventory" in raw
            or "equipment_loadout" in raw
        ):
            # 旧存档（装备系统或更早版本）：写回迁移后的新结构，避免每次读档重复迁移
            needs_write = True
        if needs_write:
            try:
                write(profile)
            except OSError:
                pass
        return profile


def set_username(username: str) -> dict:
    """设置存档用户名；用于主页身份与联机大厅展示。"""
    value = username.strip()
    if not value or len(value) > 20 or any(ord(char) < 32 or ord(char) == 127 for char in value):
        raise ValueError("用户名需为 1 至 20 个字符，且不能包含控制字符。")
    with _LOCK:
        profile = load()
        profile["username"] = value
        write(profile)
        return profile


def run_reward(wave, kills) -> int:
    return max(0, min(COINS_RUN_CAP, int(wave) * COINS_PER_WAVE + int(kills) * COINS_PER_KILL))


def settle_run(run_id: str, wave, kills) -> dict:
    """结算一局。

    同一 `run_id` 只发一次金币：阵亡结算与中途退出结算走同一个编号，
    退出时还会用 sendBeacon 兜底，重复请求会被忽略。
    """
    with _LOCK:
        profile = load()
        if run_id in profile["settled_runs"]:
            return {
                "gained": 0,
                "duplicate": True,
                "coins": profile["coins"],
                "infinite_coins": profile["infinite_coins"],
            }
        gained = run_reward(wave, kills)
        profile["coins"] += gained
        profile["settled_runs"] = (profile["settled_runs"] + [run_id])[-SETTLED_HISTORY:]
        write(profile)
        return {
            "gained": gained,
            "duplicate": False,
            "coins": profile["coins"],
            "infinite_coins": profile["infinite_coins"],
        }


def purchase(hero_id: str, price: int) -> dict:
    """购买英雄。测试存档（infinite_coins）不扣金币。"""
    with _LOCK:
        profile = load()
        price = max(0, int(price))
        if hero_id in profile["unlocked_heroes"]:
            return {
                "ok": False,
                "reason": "owned",
                "coins": profile["coins"],
                "infinite_coins": profile["infinite_coins"],
            }
        if price > 0 and not profile["infinite_coins"] and profile["coins"] < price:
            return {
                "ok": False,
                "reason": "poor",
                "coins": profile["coins"],
                "infinite_coins": profile["infinite_coins"],
            }
        if price > 0 and not profile["infinite_coins"]:
            profile["coins"] -= price
        profile["unlocked_heroes"].append(hero_id)
        write(profile)
        return {
            "ok": True,
            "reason": "",
            "coins": profile["coins"],
            "infinite_coins": profile["infinite_coins"],
        }


def purchase_battle_entry_transition() -> dict:
    """购买一次性战场入场动画解锁。"""
    return _purchase_battle_entry_effect("circle")


def purchase_battle_entry_road() -> dict:
    """购买一次性道路追击入场动画解锁。"""
    return _purchase_battle_entry_effect("road")


def _purchase_battle_entry_effect(effect: str) -> dict:
    unlock_field = {
        "circle": "battle_entry_transition_unlocked",
        "road": "battle_entry_road_unlocked",
    }.get(effect)
    if unlock_field is None:
        raise ValueError("未知的入场动画。")
    price = BATTLE_ENTRY_TRANSITION_PRICE if effect == "circle" else BATTLE_ENTRY_ROAD_PRICE
    with _LOCK:
        profile = load()
        if profile[unlock_field]:
            return {"ok": True, "reason": "owned", "coins": profile["coins"],
                    "infinite_coins": profile["infinite_coins"]}
        if not profile["infinite_coins"] and profile["coins"] < price:
            return {"ok": False, "reason": "poor", "coins": profile["coins"],
                    "infinite_coins": profile["infinite_coins"]}
        if not profile["infinite_coins"]:
            profile["coins"] -= price
        profile[unlock_field] = True
        write(profile)
        return {"ok": True, "reason": "", "coins": profile["coins"],
                "infinite_coins": profile["infinite_coins"]}


def set_battle_entry_effect(effect: str) -> dict:
    """保存入场动画偏好；未购买的效果不能启用。"""
    if not isinstance(effect, str) or effect not in {"classic", "circle", "road"}:
        raise ValueError("入场动画选择无效。")
    with _LOCK:
        profile = load()
        if effect == "circle" and not profile["battle_entry_transition_unlocked"]:
            raise PermissionError("请先在商店解锁圆环入场动画。")
        if effect == "road" and not profile["battle_entry_road_unlocked"]:
            raise PermissionError("请先在商店解锁道路追击入场动画。")
        profile["battle_entry_selected_effect"] = effect
        profile["battle_entry_transition_enabled"] = effect == "circle"
        write(profile)
        return profile


def set_battle_entry_transition_enabled(enabled: bool) -> dict:
    """兼容旧版圆环布尔设置接口。"""
    if not isinstance(enabled, bool):
        raise ValueError("动画开关必须是布尔值。")
    return set_battle_entry_effect("circle" if enabled else "classic")


def reset() -> dict:
    """重置存档：清空金币、已解锁英雄、装备与无限金币标记。

    对局编号账本（settled_runs）会保留：它只是防止同一局重复发币的记账，
    清掉它反而可能让人重放旧对局刷金币。
    """
    with _LOCK:
        profile = load()
        fresh = default_profile()
        fresh["username"] = profile.get("username", "")
        fresh["settled_runs"] = profile["settled_runs"]
        write(fresh)
        return fresh


def calculate_tech_bonuses(profile: dict | None = None) -> dict:
    """按当前科技树等级计算战斗属性加成。"""
    if profile is None:
        profile = load()
    return tech_tree.calculate_bonuses(profile.get("tech_nodes", {}))


def purchase_tech_upgrade(node_id: str) -> dict:
    """升级一个科技节点：校验前置与金币，扣费写档并返回最新等级与加成。"""
    node_id = str(node_id or "").strip()
    node = tech_tree.TECH_NODE_BY_ID.get(node_id)
    with _LOCK:
        profile = load()
        if node is None:
            return {"ok": False, "reason": "unknown", "coins": profile["coins"],
                    "infinite_coins": profile["infinite_coins"]}
        levels = profile["tech_nodes"]
        level = levels.get(node_id, 0)
        cost = tech_tree.upgrade_cost(node, level)
        if cost is None:
            return {"ok": False, "reason": "maxed", "coins": profile["coins"],
                    "infinite_coins": profile["infinite_coins"],
                    "level": level, "levels": dict(levels)}
        missing = tech_tree.missing_requirements(node, levels)
        if missing:
            return {"ok": False, "reason": "locked", "coins": profile["coins"],
                    "infinite_coins": profile["infinite_coins"],
                    "level": level, "levels": dict(levels),
                    "missing": [{"node": item[0], "need": item[1], "have": item[2]} for item in missing]}
        if not profile["infinite_coins"] and profile["coins"] < cost:
            return {"ok": False, "reason": "poor", "cost": cost, "coins": profile["coins"],
                    "infinite_coins": profile["infinite_coins"],
                    "level": level, "levels": dict(levels)}
        if not profile["infinite_coins"]:
            profile["coins"] -= cost
        levels[node_id] = level + 1
        profile["tech_nodes"] = levels
        write(profile)
        return {
            "ok": True,
            "reason": "",
            "node_id": node_id,
            "level": level + 1,
            "cost": cost,
            "coins": profile["coins"],
            "infinite_coins": profile["infinite_coins"],
            "levels": dict(levels),
            "bonuses": tech_tree.calculate_bonuses(levels),
        }


def export_text() -> str:
    """导出存档文本（供下载备份）。"""
    with _LOCK:
        return json.dumps(load(), ensure_ascii=False, indent=2) + "\n"


def import_data(raw, allowed_heroes=None) -> dict:
    """导入存档：规范化后覆盖写入，返回新的存档。

    `allowed_heroes` 用于过滤文件里不认识的英雄 id。
    """
    if not isinstance(raw, dict):
        raise ValueError("存档文件内容必须是一个 JSON 对象。")
    profile = _normalized(raw)
    if allowed_heroes is not None:
        allowed = set(allowed_heroes)
        profile["unlocked_heroes"] = [hero for hero in profile["unlocked_heroes"] if hero in allowed]
    with _LOCK:
        write(profile)
        return profile


def import_text(text: str, allowed_heroes=None) -> dict:
    """导入存档文本（例如手动上传的备份文件）。"""
    try:
        raw = json.loads(text)
    except ValueError as error:
        raise ValueError("存档文件不是合法的 JSON。") from error
    return import_data(raw, allowed_heroes)


# ── 剧情进度读写 ──────────────────────────────────────────────────────────
def story_state() -> dict:
    """返回全部章节的剧情进度。"""
    return load()["story"]


def _story_entry(profile: dict, chapter_id: str) -> dict:
    chapters = profile["story"]["chapters"]
    entry = chapters.get(chapter_id)
    if entry is None:
        entry = {
            "node": None,
            "flags": {},
            "objectives": {},
            "choices": {},
            "claimed_rewards": [],
            "completed": False,
            "updated_at": 0.0,
        }
        chapters[chapter_id] = entry
    return entry


def save_story_progress(
    chapter_id: str,
    node=None,
    flags=None,
    objectives=None,
    choices=None,
    completed=None,
) -> dict:
    """写入单章进度：只覆盖传入的字段，未传的保持原值。"""
    chapter_id = str(chapter_id or "").strip()
    if not chapter_id:
        return {"ok": False, "reason": "invalid_chapter"}
    with _LOCK:
        profile = load()
        entry = _story_entry(profile, chapter_id)
        if isinstance(node, str):
            entry["node"] = node
        if isinstance(flags, dict):
            for key, value in flags.items():
                if isinstance(key, str) and key:
                    entry["flags"][key] = bool(value)
        if isinstance(objectives, dict):
            for key, value in objectives.items():
                if isinstance(key, str) and key:
                    entry["objectives"][key] = bool(value)
        if isinstance(choices, dict):
            for key, value in choices.items():
                if isinstance(key, str) and key:
                    entry["choices"][key] = str(value)[:64]
        if completed is not None:
            entry["completed"] = bool(completed)
        entry["updated_at"] = time.time()
        write(profile)
        return {"ok": True, "chapter": chapter_id, "entry": entry}


def claim_story_reward(chapter_id: str, reward_id: str, coins: int = 0) -> dict:
    """幂等发放剧情奖励：同一 rewardId 只入账一次。

    重复调用（重试、页面刷新、从存档恢复后重新进节点）都返回
    `already_claimed: True` 且 `gained: 0`，不会二次加币。
    """
    chapter_id = str(chapter_id or "").strip()
    reward_id = str(reward_id or "").strip()
    if not chapter_id or not reward_id:
        return {"ok": False, "reason": "invalid_reward"}
    coins = max(0, int(coins or 0))
    with _LOCK:
        profile = load()
        entry = _story_entry(profile, chapter_id)
        if reward_id in entry["claimed_rewards"]:
            return {
                "ok": True,
                "already_claimed": True,
                "gained": 0,
                "coins": profile["coins"],
                "infinite_coins": profile["infinite_coins"],
            }
        entry["claimed_rewards"].append(reward_id)
        entry["claimed_rewards"] = entry["claimed_rewards"][-STORY_REWARD_LIMIT:]
        if not profile["infinite_coins"]:
            profile["coins"] = min(MAX_COINS, profile["coins"] + coins)
        entry["updated_at"] = time.time()
        write(profile)
        return {
            "ok": True,
            "already_claimed": False,
            "gained": coins,
            "coins": profile["coins"],
            "infinite_coins": profile["infinite_coins"],
        }


def reset_story_progress(chapter_id: str = None) -> dict:
    """重置某章或全部剧情进度（金币与已解锁英雄不受影响）。"""
    with _LOCK:
        profile = load()
        if chapter_id:
            profile["story"]["chapters"].pop(str(chapter_id), None)
        else:
            profile["story"] = default_story_state()
        write(profile)
        return {"ok": True, "chapters": profile["story"]["chapters"]}
