import copy
import json
import math
import os
import secrets
import socket
import sys
import threading
import time
from pathlib import Path

from flask import Flask, g, jsonify, redirect, render_template, request, send_file, url_for

import player_save
import story_script
import tech_tree
from map_codex import codex_entries


app = Flask(__name__)
ROOMS = {}
ROOMS_LOCK = threading.RLock()
MP_HALL_PLAYERS = {}
MP_HALL_INVITATIONS = {}
ROOM_CAPACITY = 8
ROOM_PLAYER_TIMEOUT = 30
MP_HALL_TIMEOUT = 15
MP_INVITATION_TIMEOUT = 60
# 房主点「开始」后的准备时间：期间可以换英雄并点准备，全员就绪或读秒结束即开战。
ROOM_PREP_SECONDS = 30
# 1V1 联机房启用 PvP；协作肉鸽房始终关闭队友伤害。
MP_ROOM_MODES = ("rogue", "duel")
# 进房不选英雄时的占位英雄（免费，永远解锁，保证快照里有完整配色与名字）。
DEFAULT_ROOM_HERO = "volt"
# 最后一个主题（school）不参与联机房间随机；新增主题请插在它前面。
MAP_THEMES = ("city", "hospital", "music", "gym", "airport", "station", "school")

LOCALE_DIRECTORY = Path(__file__).resolve().parent / "locale"
STORY_LOCALE_DIRECTORY = LOCALE_DIRECTORY / "story"
ASSET_DIRECTORY = Path(__file__).resolve().parent / "assets"


def load_story_modules(language, package):
    """把 `locale/story/<卡编号>.<语言>.json` 合并回语言包的 `story` 段。

    刻意做成「一张重现卡一个文件」：新增剧本只需要丢 3 个文件（中/英/日），
    不用再去改三份上千行的主语言包，也不会因为合并冲突把别人的卡写坏。
    主语言包只保留 `story.categories`（分类是全局的，不属于任何一张卡）。
    """
    story = package.setdefault("story", {})
    story.setdefault("categories", {})
    story.setdefault("cards", {})
    story.setdefault("sections", {})
    if not STORY_LOCALE_DIRECTORY.is_dir():
        return package
    for path in sorted(STORY_LOCALE_DIRECTORY.glob(f"*.{language}.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            raise ValueError(f"剧情语言包损坏：{path.name}") from error
        if not isinstance(data, dict):
            raise ValueError(f"剧情语言包结构错误：{path.name}")
        card_id = data.get("id") or path.name.split(".")[0]
        card = data.get("card")
        if isinstance(card, dict):
            story["cards"][card_id] = card
        sections = data.get("sections")
        if isinstance(sections, dict):
            story["sections"].update(sections)
    return package


LOCALE_PACKAGES = {
    language: json.loads((LOCALE_DIRECTORY / f"{language}.json").read_text(encoding="utf-8"))
    for language in ("zh", "en", "ja")
}
for _language, _package in LOCALE_PACKAGES.items():
    load_story_modules(_language, _package)


def get_locale(language):
    return LOCALE_PACKAGES[language if language in LOCALE_PACKAGES else "zh"]


def localized_heroes(language):
    package = get_locale(language)
    tier_labels = package.get("tier_labels", {})
    heroes = copy.deepcopy(HEROES)
    unlocked = unlocked_hero_ids()
    for hero in heroes:
        hero["price"] = hero_price(hero)
        hero["locked"] = hero["id"] not in unlocked
        localized = package["heroes"][hero["id"]]
        hero["name"] = localized["name"]
        hero["class_name"] = localized["class_name"]
        hero["tagline"] = localized["tagline"]
        hero["initial"] = localized["initial"]
        hero["stats"] = dict(zip(localized["stats"], hero["stats"].values()))
        hero["rating"] = dict(zip(localized["rating"], hero["rating"]))
        hero["radar"] = radar_geometry(list(hero["rating"].keys()), list(hero["rating"].values()))
        passive = dict(hero["passive"])
        passive["name"] = localized["passive"]["name"]
        passive["description"] = localized["passive"]["description"]
        hero["passive"] = passive
        for skill in hero["skills"]:
            translation = localized["skills"].get(skill["id"])
            if translation:
                skill.update(translation)
            for tier_effect in skill.get("tier_effects", {}).values():
                if tier_effect["label"] in tier_labels:
                    tier_effect["label"] = tier_labels[tier_effect["label"]]
    return heroes


# ---------- 存档作用域：统一入口 ----------
# 应用层只认 player_save.bind_scope() 一个入口：
#   桌面版 / 开发环境 → scope 为空 → 仍是原来那一个本地存档文件（老存档不丢）
#   云端网页版        → scope = cookie 里的身份标识 → 每个浏览器一份自己的存档
# 云端判定：显式环境变量优先，其次是「有 PORT 且不是打包环境」（沙箱部署会注入 PORT）。
ARCHIVE_COOKIE = "dajibai_uid"
ARCHIVE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365 * 2  # 两年


def cloud_archive_enabled() -> bool:
    if os.environ.get("DAJIBAI_CLOUD_ARCHIVE") == "1":
        return True
    return bool(os.environ.get("PORT")) and not getattr(sys, "frozen", False)


@app.before_request
def bind_archive_scope():
    """把本次请求的存档身份绑到当前作用域（本地单文件 / 云端分档）。"""
    uid = ""
    if cloud_archive_enabled():
        uid = request.cookies.get(ARCHIVE_COOKIE, "")
        if not player_save.valid_uid(uid):
            uid = secrets.token_urlsafe(24)
    player_save.bind_scope(uid)
    g.archive_uid = uid


@app.after_request
def remember_archive_scope(response):
    """云端把身份标识还回浏览器，之后每次访问都认自己的存档。"""
    uid = getattr(g, "archive_uid", "")
    if player_save.valid_uid(uid):
        response.set_cookie(
            ARCHIVE_COOKIE,
            uid,
            max_age=ARCHIVE_COOKIE_MAX_AGE,
            samesite="Lax",
        )
    return response


@app.context_processor
def inject_language():
    lang = request.args.get("lang", request.cookies.get("lang", "zh"))
    if lang not in LOCALE_PACKAGES:
        lang = "zh"
    def _tr(key, **kwargs):
        text = get_locale(lang)["ui"].get(key, key)
        return text.format(**kwargs) if kwargs else text
    return {"lang": lang, "locale_pack": get_locale(lang), "tr": _tr}


@app.after_request
def persist_language(response):
    lang = request.args.get("lang")
    if lang in LOCALE_PACKAGES:
        response.set_cookie("lang", lang, max_age=60 * 60 * 24 * 365, samesite="Lax")
    return response


@app.get("/favicon.ico")
def favicon():
    language = request.args.get("lang", request.cookies.get("lang", "zh"))
    icons = {"en": "2d_da_jibai_ico_en.ico", "ja": "2d_da_jibai_ico_jp.ico"}
    icon = icons.get(language, "2d_da_jibai_ico.ico")
    return send_file(ASSET_DIRECTORY / icon, mimetype="image/vnd.microsoft.icon", max_age=3600)


# 英雄机制的唯一配置源。
# 新增英雄时只需在 HEROES 里追加一条记录：调色板走 palette，战斗数值走 combat，
# 技能的 2/3 阶效果走技能自身的 tier_effects。前端不再按 accent 硬编码分支。
def radar_geometry(labels, values):
    """把六维评分转成 SVG 坐标；前端只渲染，避免两端各算一套三角函数。"""
    center = 90.0
    radius = 64.0
    count = len(values)

    def point(index, ratio):
        angle = -math.pi / 2 + index * 2 * math.pi / count
        return (center + radius * ratio * math.cos(angle),
                center + radius * ratio * math.sin(angle))

    def fmt(points):
        return " ".join(f"{x:.1f},{y:.1f}" for x, y in points)

    grids = [fmt(point(i, ratio) for i in range(count)) for ratio in (1.0, 0.66, 0.33)]
    axes = []
    shape = []
    rendered_labels = []
    for index, (label, value) in enumerate(zip(labels, values)):
        outer = point(index, 1.0)
        axes.append({
            "x1": round(center, 1), "y1": round(center, 1),
            "x2": round(outer[0], 1), "y2": round(outer[1], 1),
        })
        ratio = max(0.0, min(100.0, float(value))) / 100.0
        vx, vy = point(index, ratio)
        shape.append(f"{vx:.1f},{vy:.1f}")
        lx, ly = point(index, 1.24)
        if abs(lx - center) < 10:
            anchor = "middle"
        elif lx > center:
            anchor = "start"
        else:
            anchor = "end"
        rendered_labels.append({
            "label": label, "value": value,
            "x": round(lx, 1), "y": round(ly, 1), "anchor": anchor,
        })
    return {
        "grid": grids,
        "axes": axes,
        "polygon": " ".join(shape),
        "labels": rendered_labels,
    }


WEAPON_TYPES = ("MS", "PL", "CW", "SP", "LD", "TC")
"""武器型号六系：15 对关系 = 3 对相生 + 12 条单向克制；每系克 2 / 被克 2 / 相生 1。"""

WEAPON_GENERATES = {
    "MS": ["SP"], "PL": ["LD"], "CW": ["TC"],
    "SP": ["MS"], "LD": ["PL"], "TC": ["CW"],
}
WEAPON_STRONG_AGAINST = {
    "MS": ["PL", "LD"],
    "PL": ["CW", "SP"],
    "CW": ["MS", "LD"],
    "SP": ["CW", "TC"],
    "LD": ["SP", "TC"],
    "TC": ["MS", "PL"],
}
WEAPON_RELATIONS = {
    code: {
        "generates": WEAPON_GENERATES[code],
        "beats": WEAPON_STRONG_AGAINST[code],
        "resisted_by": [other for other in WEAPON_TYPES if code in WEAPON_STRONG_AGAINST[other]],
    }
    for code in WEAPON_TYPES
}


# 击败技：开局携带一个，战场 Z 键释放。数值只在这里定义，文案走三语 locale.ui。
FINISHERS = {
    "anesthetic": {"cooldown": 40, "stun": 5, "radius": 0},
    "adrenaline": {
        "cooldown": 45, "duration": 5,
        "attack_speed_mult": 2.2, "move_speed_mult": 1.6, "damage_mult": 2,
        "settle_ratio": 1,
    },
    "sweep": {"cooldown": 30, "radius": 460, "lost_hp_ratio": 0.2, "reset_on_kill": True},
}
FINISHER_IDS = tuple(FINISHERS)
FINISHER_COOLDOWN = 40


def localized_finishers(language):
    """把击败技数值与当前语言文案合并，供选人页弹窗直接渲染。"""
    ui = get_locale(language)["ui"]
    result = []
    for finisher_id, numbers in FINISHERS.items():
        result.append({
            "id": finisher_id,
            "name": ui[f"FINISHER_{finisher_id.upper()}_NAME"],
            "description": ui[f"FINISHER_{finisher_id.upper()}_DESC"],
            "call": ui[f"FINISHER_{finisher_id.upper()}_CALL"],
            **numbers,
        })
    return result


HEROES = [
    {
        "id": "volt",
        "weapon_type": "SP",
        "name": "霓虹拳王",
        "class_name": "突进斗士",
        "tagline": "贴脸、击飞、再追上去打一拳。",
        "initial": "拳",
        "accent": "pink",
        "palette": {"main": "#ff4fa3", "light": "#ffd3e8", "dark": "#812354"},
        "stats": {"攻击": 92, "防御": 58, "机动": 86},
        "combat": {
            "speed": 235,
            "basic_range": 95,
            "basic_damage": 16,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": None,
            "basic_restore_label": "MELEE_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "volt_limit_break",
            "on_basic_attack": {"attack_speed": 0.05},
            "uncapped": ["attack_speed"],
        },
        "rating": [88, 55, 78, 72, 82, 92],
        "skills": [
            {"id": "volt-ult", "name": "雷霆追猎", "description": "突进最近敌人 · 范围眩晕", "kind": "大招", "target": "enemy", "action": "dash_aoe", "cost": 60, "cooldown": 14, "damage": 38, "radius": 115, "dash_range": 300, "effect": "眩晕", "effect_turns": 2,
             "tier_effects": {2: {"label": "范围眩晕半径 +40", "patch": {"radius": {"add": 40}}},
                              3: {"label": "眩晕时间 +1 秒", "patch": {"effect_turns": {"add": 0.5}}}}},
            {"id": "volt-chain", "name": "震荡重拳", "description": "强化下次普攻 · 击退", "kind": "小技能", "target": "self", "action": "empower_attack", "cost": 20, "cooldown": 7, "damage": 0, "effect": "强化普攻", "effect_turns": 1,
             "tier_effects": {2: {"label": "强化普攻额外伤害 +12", "patch": {"empowered_damage": {"add": 12, "base": 34}}},
                              3: {"label": "强化普攻可波及周围敌人", "patch": {"empowered_splash_radius": {"set": 90}}}}},
            {"id": "volt-overdrive", "name": "破阵冲刺", "description": "朝移动方向冲刺 · 路径伤害", "kind": "小技能", "target": "self", "action": "dash_strike", "cost": 25, "cooldown": 8, "damage": 24, "dash_range": 230, "effect": "", "effect_turns": 0,
             "tier_effects": {2: {"label": "冲刺距离 +45", "patch": {"dash_range": {"add": 45}}},
                              3: {"label": "冲刺伤害提高 30%", "patch": {"damage": {"scale": 1.3}}}}},
        ],
    },
    {
        "id": "moss",
        "weapon_type": "PL",
        "name": "苔藓守卫",
        "class_name": "荆棘壁垒",
        "tagline": "把战场变成自己的花园。",
        "initial": "苔",
        "accent": "green",
        "palette": {"main": "#b7ef55", "light": "#e9ffb7", "dark": "#426b2e"},
        "stats": {"攻击": 66, "防御": 94, "机动": 42},
        "combat": {
            "speed": 235,
            "basic_range": 150,
            "basic_damage": 12,
            "basic_effect": "禁锢",
            "basic_effect_turns": 0.8,
            "basic_beam": {"color": "#b7ef55", "duration": 0.25},
            "basic_restore_label": "VINE_RESTORE",
            "bot_skill_effect": "禁锢",
            "bot_skill_effect_turns": 1.2,
            "bot_skill_damage_scale": 1.8,
            "thorns_damage": 12,
        },
        "passive": {
            "id": "moss_gift",
            "init": {"lifesteal": 0.1},
            "on_kill": {"lifesteal": 0.01},
            "uncapped": ["lifesteal"],
        },
        "rating": [60, 95, 80, 85, 88, 92],
        "skills": [
            {"id": "moss-ult", "name": "荆棘花园", "description": "目标区域扎根 · 群体禁锢并回复生命", "kind": "大招", "target": "enemy", "action": "moss_rootfield", "cast_range": 430, "cost": 60, "cooldown": 16, "damage": 32, "radius": 185, "effect": "禁锢", "effect_turns": 3,
             "tier_effects": {2: {"label": "荆棘花园半径 +40", "patch": {"radius": {"add": 40}}},
                              3: {"label": "禁锢时间 +1 秒，回复生命 +15", "patch": {"effect_turns": {"add": 0.5}, "heal_bonus": {"add": 15}}}}},
            {"id": "moss-vine", "name": "树皮壁垒", "description": "获得减伤 · 近战敌人会被荆棘反伤", "kind": "小技能", "target": "self", "action": "moss_barkskin", "cost": 20, "cooldown": 10, "damage": 0, "effect": "荆棘护甲", "effect_turns": 6,
             "tier_effects": {2: {"label": "荆棘壁垒持续时间 +2 秒", "patch": {"effect_turns": {"add": 2}}},
                              3: {"label": "减伤提升，荆棘反伤提高至 20", "player_patch": {"thornDamageMultiplier": {"set": 0.3}, "thornReturnDamage": {"set": 20}}}}},
            {"id": "moss-bark", "name": "孢子绽放", "description": "目标区域爆开 · 持续毒伤", "kind": "小技能", "target": "enemy", "action": "moss_spore", "cast_range": 400, "cost": 30, "cooldown": 9, "damage": 14, "radius": 130, "effect": "中毒", "effect_turns": 5,
             "tier_effects": {2: {"label": "中毒每秒伤害 +4", "patch": {"poison_damage_bonus": {"add": 4}}},
                              3: {"label": "中毒持续时间 +2 秒", "patch": {"effect_turns": {"add": 2}}}}},
        ],
    },
    {
        "id": "luna",
        "weapon_type": "LD",
        "name": "月蚀术士",
        "class_name": "月相炮手",
        "tagline": "在安全距离外，把整片夜空砸下来。",
        "initial": "蚀",
        "accent": "blue",
        "voice": "luna.mp3",
        "palette": {"main": "#8c9aff", "light": "#e0e4ff", "dark": "#414f9e"},
        "stats": {"攻击": 88, "防御": 48, "机动": 79},
        "combat": {
            "speed": 235,
            "basic_range": 300,
            "basic_damage": 15,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#bda5ff", "duration": 0.22},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "减速",
            "bot_skill_effect_turns": 1.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "luna_expansion",
            "on_kill": {"basic_range": 5},
            "uncapped": ["basic_range"],
            "every_kills": 20,
            "every_kills_effect": "extra_meteor",
        },
        "rating": [90, 58, 76, 70, 78, 94],
        "skills": [
            {"id": "luna-ult", "name": "新月陨星", "description": "远距离指定落点 · 大范围爆发", "kind": "大招", "target": "enemy", "action": "luna_moonfall", "cast_range": 560, "cost": 65, "cooldown": 17, "damage": 58, "radius": 150, "effect": "眩晕", "effect_turns": 1,
             "tier_effects": {2: {"label": "陨星爆炸半径 +40", "patch": {"radius": {"add": 40}}},
                              3: {"label": "眩晕时间 +1 秒", "patch": {"effect_turns": {"add": 0.5}}}}},
            {"id": "luna-orbit", "name": "弦月穿波", "description": "朝最近敌人射出月刃 · 穿透直线敌人", "kind": "小技能", "target": "enemy", "action": "luna_crescent", "cast_range": 500, "cost": 25, "cooldown": 6, "damage": 27, "dash_range": 480, "effect": "减速", "effect_turns": 3,
             "tier_effects": {2: {"label": "月刃伤害 +10", "patch": {"damage": {"add": 10}}},
                              3: {"label": "月刃飞行距离 +120", "patch": {"dash_range": {"add": 120}}}}},
            {"id": "luna-phase", "name": "月影相移", "description": "沿移动方向闪现 · 获得 30 点护盾", "kind": "小技能", "target": "self", "action": "luna_phase", "cost": 25, "cooldown": 9, "damage": 0, "dash_range": 190, "shield": 30, "effect": "月影护盾", "effect_turns": 4,
             "tier_effects": {2: {"label": "获得护盾 +25", "patch": {"shield": {"add": 25, "base": 30}}},
                              3: {"label": "护盾持续时间 +2 秒", "patch": {"effect_turns": {"add": 2}}}}},
        ],
    },
    {
        "id": "tech",
        "weapon_type": "TC",
        "name": "科技男",
        "class_name": "全息游击手",
        "tagline": "用平板、残影和三段冲刺接管战场。",
        "initial": "科",
        "accent": "tech",
        # 该英雄的展示语音（相对 static/voices/）；没有就留空，选人页不显示试听按钮
        "voice": "tech.mp3",
        "palette": {"main": "#438dff", "light": "#e1eeff", "dark": "#183c88"},
        "stats": {"攻击": 84, "防御": 58, "机动": 90},
        "combat": {
            "speed": 235,
            "basic_range": 330,
            "basic_damage": 14,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#49e6e0", "duration": 0.24},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "tech_overclock",
            "every_kills": 20,
            "threshold_effect": "tech_stack",
            "tech_burst": {"extra_round_trips": 1, "extra_tablets": 1, "ultimate_damage_scale": 1.2},
        },
        "rating": [82, 74, 88, 76, 80, 96],
        "skills": [
            {"id": "tech-ult", "name": "超频突袭", "description": "眩晕普攻范围内敌人 · 朝移动方向冲刺", "kind": "大招", "target": "self", "action": "tech_overdrive", "cost": 60, "cooldown": 16, "damage": 36, "radius": 330, "dash_range": 300, "effect": "眩晕", "effect_turns": 2,
             "tier_effects": {2: {"label": "范围眩晕半径 +40", "patch": {"radius": {"add": 40}}},
                              3: {"label": "眩晕时间 +1 秒", "patch": {"effect_turns": {"add": 0.5}}}}},
            {"id": "tech-tablets", "name": "五屏合击", "description": "五台平板向前飞行 · 200 米处汇聚爆炸", "kind": "小技能", "target": "self", "action": "tech_tablets", "cost": 30, "cooldown": 10, "damage": 18, "radius": 100, "dash_range": 200, "effect": "减速", "effect_turns": 3,
             "tier_effects": {2: {"label": "平板合击爆炸半径 +35", "patch": {"radius": {"add": 35}}},
                              3: {"label": "减速持续时间 +2 秒", "patch": {"effect_turns": {"add": 1}}}}},
            {"id": "tech-afterimage", "name": "残影折返", "description": "留下幻影 · 三次往返瞬移无敌 · 沿途伤害击退", "kind": "小技能", "target": "self", "action": "tech_afterimage", "cost": 35, "cooldown": 12, "damage": 16, "radius": 180, "dash_range": 180, "effect": "", "effect_turns": 0,
             "tier_effects": {2: {"label": "残影冲刺伤害提高 30%", "patch": {"damage": {"scale": 1.3}}},
                              3: {"label": "额外增加一次往返冲刺", "patch": {"extra_round_trips": {"add": 1}}}}},
        ],
    },
    {
        "id": "pipa",
        "weapon_type": "MS",
        "name": "琵琶女",
        "class_name": "弦音控场师",
        "tagline": "弦起阳春，埋伏四方，狂舞收场。",
        "initial": "琵",
        "accent": "pipa",
        "voice": "pipa.mp3",
        "palette": {"main": "#f1b95b", "light": "#fff0b8", "dark": "#80552a"},
        "stats": {"攻击": 78, "防御": 66, "机动": 72},
        "combat": {
            "speed": 235,
            "basic_range": 200,
            "basic_damage": 13,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": None,
            "basic_restore_label": "MELEE_RESTORE",
            "bot_skill_effect": "减速",
            "bot_skill_effect_turns": 1.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "pipa_endless",
            "frenzy_kills": 3,
            "minion_kills": 10,
            "threshold_effect": "extra_minion",
            "minion_bonus": 1,
            "frenzy_duration_bonus": 1,
        },
        "rating": [66, 70, 88, 94, 76, 88],
        "skills": [
            {"id": "pipa-ult", "name": "金蛇狂舞", "description": "重击周围生命值最高的 3 个敌人，并令其狂舞 5 秒", "kind": "大招", "target": "self", "action": "pipa_kinsnake", "cost": 65, "cooldown": 18, "damage": 34, "radius": 360, "effect": "狂舞", "effect_turns": 5,
             "tier_effects": {2: {"label": "狂舞时间 +1 秒", "patch": {"frenzy_duration_bonus": {"add": 1}}},
                              3: {"label": "狂舞目标攻速 +20%", "patch": {"frenzy_attack_speed_bonus": {"add": 0.2}}}}},
            {"id": "pipa-yangchun", "name": "阳春白雪", "description": "攻击最近的 3 个敌人，造成伤害、禁锢 3 秒并按伤害量的 20% 吸血", "kind": "小技能", "target": "self", "action": "pipa_yangchun", "cast_range": 420, "cost": 35, "cooldown": 10, "damage": 28, "radius": 0, "effect": "禁锢", "effect_turns": 3,
             "tier_effects": {2: {"label": "攻击对象 +1", "patch": {"target_count": {"add": 1, "base": 3}}},
                              3: {"label": "禁锢时间 +1 秒", "patch": {"effect_turns": {"add": 1}}}}},
            {"id": "pipa-shimian", "name": "十面埋伏", "description": "召唤 5 名生命值 15 的小兵，自主追击并攻击敌人", "kind": "小技能", "target": "self", "action": "pipa_shimian", "cost": 40, "cooldown": 16, "damage": 0, "radius": 0, "effect": "", "effect_turns": 0,
             "tier_effects": {2: {"label": "小兵生命 +50%", "patch": {"minion_hp_multiplier": {"scale": 1.5, "base": 1, "round": False}}},
                              3: {"label": "小兵数量 +2", "patch": {"minion_count": {"add": 2, "base": 5}}}}},
        ],
    },
    {
        "id": "volt2",
        "weapon_type": "MS",
        "name": "电音人",
        "class_name": "声浪打击者",
        "tagline": "把整片战场当成舞池。",
        "initial": "音",
        "accent": "volt2",
        "palette": {"main": "#ff5cf0", "light": "#ffd6fb", "dark": "#7a1f6d"},
        "stats": {"攻击": 86, "防御": 55, "机动": 85},
        "combat": {
            "speed": 245,
            "basic_range": 300,
            "basic_damage": 13,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#ff5cf0", "duration": 0.22},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "volt2_resonance",
            "stack_required": 3,
            "stack_effect": "frenzy",
            "frenzy_turns": 3,
            "frenzy_damage_scale": 1.5,
        },
        "rating": [86, 50, 82, 80, 84, 80],
        "skills": [
            {"id": "volt2-ult", "name": "碟片风暴", "description": "向最近的敌人连续投出 10 枚追踪唱片", "kind": "大招", "target": "self", "action": "volt2_discs", "cost": 65, "cooldown": 18, "damage": 16, "radius": 90, "effect": "", "effect_turns": 0,
             "disc_count": 10, "disc_interval": 0.09, "disc_speed": 620, "disc_knockback": 40,
             "tier_effects": {2: {"label": "唱片数量 +4", "patch": {"disc_count": {"add": 4, "base": 10}}},
                              3: {"label": "唱片伤害 +50%", "patch": {"damage": {"scale": 1.5}}}}},
            {"id": "volt2-wave", "name": "音浪冲击", "description": "朝移动方向射出音浪 · 造成伤害并击退", "kind": "小技能", "target": "self", "action": "volt2_wave", "cost": 35, "cooldown": 11, "damage": 30, "dash_range": 420, "radius": 130, "effect": "", "effect_turns": 0,
             "tier_effects": {2: {"label": "音浪飞行更远", "patch": {"dash_range": {"add": 130}}},
                              3: {"label": "音浪忽视建筑 · 击中 2 个敌人后爆炸", "patch": {"wave_pierce": {"set": 1}, "wave_max_targets": {"set": 2}}}}},
            {"id": "volt2-empower", "name": "低音震荡", "description": "强化下次普攻 · 伤害 +50% 并附加狂舞", "kind": "小技能", "target": "self", "action": "volt2_empower", "cost": 25, "cooldown": 10, "damage": 0, "effect": "强化普攻", "effect_turns": 1,
             "empowered_damage": 20, "empower_frenzy_turns": 3,
             "tier_effects": {2: {"label": "强化普攻伤害变为 200%", "patch": {"empower_damage_scale": {"scale": 2, "base": 1.5}}},
                              3: {"label": "强化普攻计入被动 · 狂舞延长至 9 秒", "patch": {"empower_counts_as_skill": {"set": 1}}}}},
        ],
    },
    {
        "id": "sakura",
        "weapon_type": "PL",
        "name": "樱花少女",
        "class_name": "花火术士",
        "tagline": "把祭典的烟花，尽数砸在敌人身上。",
        "initial": "樱",
        "accent": "sakura",
        "palette": {"main": "#ff8fc4", "light": "#ffe3f0", "dark": "#8c2f5c"},
        "stats": {"攻击": 82, "防御": 58, "机动": 84},
        "combat": {
            "speed": 235,
            "basic_range": 250,
            "basic_damage": 14,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#ff8fc4", "duration": 0.22},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "减速",
            "bot_skill_effect_turns": 1.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "sakura_ignite",
            "ignite_dps_ratio": 0.05,
            "ignite_duration": 3,
            "ignite_bonus_scale": 1.1,
            "ignite_max_scale": 4,
        },
        "rating": [88, 84, 78, 76, 86, 82],
        "skills": [
            {"id": "sakura-song", "name": "樱花之歌", "description": "加速·无敌·撞飞敌人", "kind": "大招", "target": "self", "action": "sakura_song", "cost": 60, "cooldown": 16, "damage": 24, "radius": 90, "effect": "", "effect_turns": 0,
             "song_duration": 3,
             "tier_effects": {2: {"label": "樱花之歌加速时间 +1 秒", "patch": {"song_duration": {"add": 1}}},
                              3: {"label": "樱花之歌触碰敌人时同时施加樱花风暴", "patch": {"song_casts_storm": {"set": 1}}}}},
            {"id": "sakura-festival", "name": "夏日祭", "description": "普攻范围内持续灼烧 · 粉色区域提示", "kind": "小技能", "target": "self", "action": "sakura_festival", "cost": 30, "cooldown": 9, "damage": 6, "radius": 0, "effect": "", "effect_turns": 0,
             "festival_duration": 3, "festival_interval": 0.5,
             "tier_effects": {2: {"label": "夏日祭持续时间 +1 秒", "patch": {"festival_duration": {"add": 1}}},
                              3: {"label": "夏日祭伤害频率提升至 0.25 秒", "patch": {"festival_interval": {"set": 0.25}}}}},
            {"id": "sakura-storm", "name": "樱花风暴", "description": "在最近敌人处掀起风暴 · 聚拢、伤害并眩晕", "kind": "小技能", "target": "enemy", "action": "sakura_storm", "cast_range": 460, "cost": 35, "cooldown": 11, "damage": 12, "radius": 200, "effect": "眩晕", "effect_turns": 1,
             "storm_pull_duration": 0.5,
             "tier_effects": {2: {"label": "樱花风暴后减速 50% 持续 3 秒", "patch": {"storm_slow_duration": {"set": 3}}},
                              3: {"label": "樱花风暴吸引时间延长至 1 秒", "patch": {"storm_pull_duration": {"set": 1}}}}},
        ],
    },
    {
        "id": "jianghu",
        "weapon_type": "CW",
        "name": "江湖客",
        "class_name": "独行剑客",
        "tagline": "剑起时人已在身后，江湖只留下一个背影。",
        "initial": "江",
        "accent": "jianghu",
        # price > 0 的英雄需要在商店用金币解锁；免费英雄不写 price。
        "price": 1000,
        "palette": {"main": "#ffd98e", "light": "#fff6d8", "dark": "#7a4a12"},
        "stats": {"攻击": 88, "防御": 54, "机动": 90},
        "combat": {
            "speed": 245,
            "basic_range": 150,
            "basic_damage": 16,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#ffd98e", "duration": 0.18},
            "basic_restore_label": "MELEE_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "jianghu_execute",
            # 目标每损失 1% 生命，每次攻击 +0.6% 概率直接斩杀。
            "execute_per_percent": 0.006,
        },
        "rating": [92, 82, 80, 40, 74, 94],
        "skills": [
            {"id": "jianghu-xia-ke-xing", "name": "侠客行", "description": "进入无敌状态 · 连续位移攻击最近的敌人", "kind": "大招", "target": "self", "action": "jianghu_xia_ke_xing", "cost": 60, "cooldown": 16, "damage": 34, "radius": 300, "effect": "", "effect_turns": 0,
             "dash_interval": 0.5, "dash_max": 5, "dash_distance": 130,
             "tier_effects": {2: {"label": "侠客行每次位移攻击额外造成 0.5 秒眩晕", "patch": {"dash_stun": {"add": 0.5, "base": 0}}},
                              3: {"label": "位移间隔缩短至 0.25 秒 · 位移次数提升到 10 次", "patch": {"dash_interval": {"set": 0.25}, "dash_max": {"set": 10}}}}},
            {"id": "jianghu-sword-rain", "name": "剑雨", "description": "向面朝方向推出剑雨 · 宽幅剑气造成中等伤害", "kind": "小技能", "target": "self", "action": "jianghu_sword_rain", "cost": 25, "cooldown": 9, "damage": 30, "effect": "", "effect_turns": 0,
             "rain_width": 200, "rain_range": 420, "rain_speed": 620, "rain_linger": 0, "rain_slow": 0,
             "tier_effects": {2: {"label": "剑雨宽度 200 → 300", "patch": {"rain_width": {"set": 300}}},
                              3: {"label": "剑落地后保留 3 秒，对经过的敌人造成伤害和减速", "patch": {"rain_linger": {"set": 3}, "rain_slow": {"set": 2}}}}},
            {"id": "jianghu-flight", "name": "御剑飞行", "description": "短时间内速度与闪避大幅提升", "kind": "小技能", "target": "self", "action": "jianghu_flight", "cost": 30, "cooldown": 12, "damage": 0, "effect": "", "effect_turns": 0,
             "flight_duration": 3, "flight_speed_scale": 1.5, "flight_dodge": 0.5,
             "tier_effects": {2: {"label": "御剑飞行持续时间 3 秒 → 5 秒", "patch": {"flight_duration": {"set": 5}}},
                              3: {"label": "御剑飞行速度提升 50% → 100%", "patch": {"flight_speed_scale": {"set": 2}}}}},
        ],
    },
    {
        "id": "skater",
        "weapon_type": "SP",
        "name": "滑板小子",
        "class_name": "街头滑手",
        "tagline": "速度就是武器，滑板就是态度。",
        "initial": "滑",
        "accent": "skater",
        "price": 1000,
        "palette": {"main": "#ff8a00", "light": "#ffe4c2", "dark": "#7a3d00"},
        "stats": {"攻击": 80, "防御": 56, "机动": 94},
        "combat": {
            "speed": 235,
            "basic_range": 100,
            "basic_damage": 14,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": None,
            "basic_restore_label": "MELEE_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "skater_momentum",
            # 每次普攻永久 +0.5% 移速；普攻附加 (当前移速 / 基础移速 - 1) × 基础伤害 的额外伤害
            "speed_per_attack": 0.005,
            "speed_bonus_base": 235,
        },
        "rating": [82, 76, 90, 72, 70, 96],
        "skills": [
            {"id": "skater-ult", "name": "炫酷滑板", "description": "将滑板当回旋镖飞出 · 穿透建筑并眩晕敌人", "kind": "大招", "target": "self", "action": "skater_boomerang", "cost": 60, "cooldown": 16, "damage": 42, "radius": 70, "effect": "眩晕", "effect_turns": 1,
             "boomerang_range": 350, "boomerang_speed": 350, "boomerang_extra_targets": 0,
             "tier_effects": {2: {"label": "回旋镖飞行距离 350 → 500", "patch": {"boomerang_range": {"add": 150}}},
                              3: {"label": "期间不减速且向最近 2 个敌人额外发射滑板", "patch": {"boomerang_self_slow": {"set": 0}, "boomerang_extra_targets": {"set": 2}}}}},
            {"id": "skater-smash", "name": "坚硬滑板", "description": "猛砸滑板 · 附近敌人受到伤害并减速", "kind": "小技能", "target": "self", "action": "skater_smash", "cost": 25, "cooldown": 8, "damage": 26, "radius": 200, "effect": "减速", "effect_turns": 3,
             "smash_slow_ratio": 0.2,
             "tier_effects": {2: {"label": "减速 20% → 30%", "patch": {"smash_slow_ratio": {"set": 0.3}}},
                              3: {"label": "范围 200 → 270", "patch": {"radius": {"add": 70}}}}},
            {"id": "skater-flight", "name": "滑板能飞", "description": "加速滑行 · 空格起跳无敌砸地造成伤害和击退", "kind": "小技能", "target": "self", "action": "skater_flight", "cost": 35, "cooldown": 12, "damage": 18, "radius": 200, "effect": "", "effect_turns": 0,
             "flight_duration": 5, "flight_speed_ratio": 0.3, "jump_speed_ratio": 0.2, "jump_slam_delay": 1,
             "tier_effects": {2: {"label": "持续时间 5 秒 → 7 秒", "patch": {"flight_duration": {"add": 2}}},
                              3: {"label": "砸地后额外眩晕 1 秒", "patch": {"slam_stun_turns": {"set": 1}}}}},
        ],
    },
    {
        "id": "bball",
        "weapon_type": "SP",
        "name": "篮球少年",
        "class_name": "球场射手",
        "tagline": "弹夹不空，火力不停。",
        "initial": "篮",
        "accent": "bball",
        "price": 1500,
        "palette": {"main": "#ff6b35", "light": "#ffe0d4", "dark": "#7a2600"},
        "stats": {"攻击": 86, "防御": 52, "机动": 82},
        "combat": {
            "speed": 230,
            "basic_range": 200,
            "basic_damage": 12,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#ff8a5b", "duration": 0.18},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "减速",
            "bot_skill_effect_turns": 1.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "bball_magazine",
            # 弹夹容量 10，每击杀 5 个敌人 +1；普攻时若弹夹有子弹，以 5 个/秒射出；空弹夹时不能普攻
            "magazine_size": 10,
            "kills_per_magazine_bonus": 5,
            "fire_rate": 5,
        },
        "rating": [90, 78, 72, 66, 80, 94],
        "skills": [
            {"id": "bball-ult", "name": "快速过人", "description": "连续穿透最近敌人 · 延迟后造成大额伤害", "kind": "大招", "target": "self", "action": "bball_crossover", "cost": 60, "cooldown": 16, "damage": 48, "radius": 90, "effect": "", "effect_turns": 0,
             "crossover_targets": 5, "crossover_duration": 0.5, "crossover_delay": 1,
             "tier_effects": {2: {"label": "造成伤害同时眩晕 1 秒", "patch": {"crossover_stun_turns": {"set": 1}}},
                              3: {"label": "穿透目标 5 → 10 个", "patch": {"crossover_targets": {"add": 5}}}}},
            {"id": "bball-layup", "name": "三步上篮", "description": "向前冲刺并无敌 · 终点造成伤害和眩晕", "kind": "小技能", "target": "self", "action": "bball_layup", "cost": 30, "cooldown": 9, "damage": 28, "radius": 90, "effect": "眩晕", "effect_turns": 1,
             "layup_range": 350, "layup_duration": 1, "layup_charges": 1,
             "tier_effects": {2: {"label": "眩晕 +1 秒", "patch": {"effect_turns": {"add": 1}}},
                              3: {"label": "连续进行 2 次冲刺和攻击", "patch": {"layup_charges": {"set": 2}}}}},
            {"id": "bball-shooter", "name": "投篮高手", "description": "接下来数秒内弹夹容量视为无限", "kind": "小技能", "target": "self", "action": "bball_shooter", "cost": 25, "cooldown": 10, "damage": 0, "effect": "", "effect_turns": 0,
             "shooter_duration": 3, "shooter_fire_rate": 5, "shooter_ignore_range": 0,
             "tier_effects": {2: {"label": "篮球发射速度 5/秒 → 10/秒", "patch": {"shooter_fire_rate": {"set": 10}}},
                              3: {"label": "时长 +2 秒且普攻无视距离（不无视建筑）", "patch": {"shooter_duration": {"add": 2}, "shooter_ignore_range": {"set": 1}}}}},
        ],
    },
    {
        "id": "dual_tone",
        "weapon_type": "MS",
        "name": "双音琴师",
        "class_name": "双形态控场师",
        "tagline": "一弦定心，转调惊鸿。",
        "initial": "琴",
        "accent": "dual-tone",
        "price": 2000,
        "palette": {"main": "#9b8cff", "light": "#eee8ff", "dark": "#463b82"},
        "stats": {"攻击": 82, "防御": 62, "机动": 86},
        "combat": {
            "speed": 230,
            "basic_range": 250,
            "basic_damage": 16,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#b9a7ff", "duration": 0.2},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "减速",
            "bot_skill_effect_turns": 1.5,
            "bot_skill_damage_scale": 2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "dual_tone_forms",
        },
        "rating": [72, 80, 96, 92, 84, 76],
        "skills": [
            {"id": "dual-tone-ult", "name": "琴瑟共鸣", "description": "强化 5 秒 · 期间技能获得强化，结束后切换形态", "kind": "大招", "target": "self", "action": "dual_tone_ult", "cost": 60, "cooldown": 18, "damage": 0, "effect": "", "effect_turns": 0,
             "ultimate_duration": 5, "ultimate_slow_radius": 300, "ultimate_slow_ratio": 0.25, "ultimate_damage_scale": 1, "ultimate_e_radius": 420,
             "tier_effects": {2: {"label": "琴瑟共鸣持续时间 5 → 10 秒", "patch": {"ultimate_duration": {"set": 10}}},
                              3: {"label": "强化期间伤害 +30%", "patch": {"ultimate_damage_scale": {"set": 1.3}}}}},
            {"id": "dual-tone-e", "name": "七弦之上", "description": "古琴链接敌人；竖琴释放多段音波", "kind": "小技能", "target": "self", "action": "dual_tone_e", "cost": 30, "cooldown": 12, "damage": 60, "radius": 250, "effect": "", "effect_turns": 1,
             "target_count": 7, "link_delay": 1, "link_pull_distance": 70, "harp_wave_count": 3, "harp_wave_damage": 14, "harp_wave_bonus_damage": 28, "harp_wave_radius": 250,
             "tier_effects": {2: {"label": "七弦之上与高贵之音的眩晕时间 +1 秒", "patch": {"effect_turns": {"add": 1}}},
                              3: {"label": "古琴链接目标 7 → 10；竖琴音波 3 → 5", "patch": {"target_count": {"add": 3}, "harp_wave_count": {"add": 2}}}}},
            {"id": "dual-tone-r", "name": "竹林之梦", "description": "古琴全场减速并缓慢回复；竖琴驻足弹奏、击退并吸血", "kind": "小技能", "target": "self", "action": "dual_tone_r", "cost": 35, "cooldown": 14, "damage": 0, "radius": 250, "effect": "", "effect_turns": 0,
             "global_duration": 3, "global_heal_per_tick": 3, "global_damage_per_tick": 5, "global_slow_ratio": 0.6,
             "play_duration": 3, "play_interval": 0.4, "play_damage": 6, "play_knockback": 38, "play_heal_ratio": 0.5,
             "tier_effects": {2: {"label": "竹林之梦与甜蜜和弦持续时间 3 → 5 秒", "patch": {"global_duration": {"set": 5}, "play_duration": {"set": 5}}},
                              3: {"label": "竹林之梦持续伤害；甜蜜和弦吸血比例 50% → 100%", "patch": {"global_damage_per_tick": {"set": 5}, "play_heal_ratio": {"set": 1}}}}},
        ],
    },
    {
        "id": "star_messenger",
        "weapon_type": "LD",
        "name": "星之使者",
        "class_name": "星环控场师",
        "tagline": "以星能点亮星环，将敌人困于星空。",
        "initial": "星",
        "accent": "star",
        "price": 2000,
        "palette": {"main": "#8bdcff", "light": "#e6f8ff", "dark": "#24547f"},
        "stats": {"攻击": 84, "防御": 64, "机动": 82},
        "combat": {
            "speed": 230,
            "basic_range": 300,
            "basic_damage": 14,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#8bdcff", "duration": 0.2},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 1,
            "bot_skill_damage_scale": 2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "star_energy",
        },
        "rating": [74, 78, 86, 92, 82, 78],
        "skills": [
            {"id": "star-ult", "name": "困于星空", "description": "无视距离生成星环 · 困住敌人并持续造成伤害", "kind": "大招", "target": "enemy", "action": "star_cage", "cost": 60, "cooldown": 20, "cast_range": 9999, "damage": 6, "radius": 150, "effect": "", "effect_turns": 5,
             "cage_tick_interval": 0.5, "cage_duration": 5, "cage_slow_ratio": 0.3,
             "tier_effects": {2: {"label": "星环内敌人每隔 0.5 秒眩晕 0.5 秒", "patch": {"cage_stun_interval": {"set": 0.5}, "cage_stun_duration": {"set": 0.5}}},
                              3: {"label": "星环内敌人减速 30%，受到伤害 +30%", "patch": {"cage_slow_ratio": {"set": 0.3}, "cage_damage_scale": {"set": 1.3}}}}},
            {"id": "star-guard", "name": "星环守护", "description": "获得 3 秒守护 · 抵挡伤害并积攒星能", "kind": "小技能", "target": "self", "action": "star_guard", "cost": 25, "cooldown": 12, "damage": 0, "effect": "星环守护", "effect_turns": 3,
             "guard_charges": 1, "guard_star_gain": 3, "guard_reflect_multiplier": 2,
             "tier_effects": {2: {"label": "可抵挡伤害次数 +1", "patch": {"guard_charges": {"add": 1}}},
                              3: {"label": "每次抵挡时对普攻范围敌人造成抵挡伤害的 200%", "patch": {"guard_reflect_multiplier": {"set": 2}}}}},
            {"id": "star-suppression", "name": "星之压抑", "description": "向最近敌人投放星环 · 眩晕并减速", "kind": "小技能", "target": "enemy", "action": "star_suppression", "cost": 30, "cooldown": 14, "cast_range": 300, "damage": 18, "radius": 135, "effect": "眩晕", "effect_turns": 1,
             "suppression_slow_ratio": 0.4, "suppression_slow_duration": 3, "suppression_delay": 2.5, "suppression_bursts": 1,
             "tier_effects": {2: {"label": "星环爆炸 3 次，间隔 0.5 秒", "patch": {"suppression_bursts": {"set": 3}, "suppression_interval": {"set": 0.5}}},
                              3: {"label": "可投放至最近 2 名敌人；仅 1 名时眩晕和减速时间翻倍", "patch": {"suppression_target_count": {"set": 2}}}}},
        ],
    },
    {
        "id": "grapple",
        "weapon_type": "CW",
        "name": "飞索超人",
        "class_name": "高空猎手",
        "tagline": "在楼顶之间荡来荡去，看谁先落地。",
        "initial": "飞",
        "accent": "grapple",
        "price": 2000,
        "palette": {"main": "#ff8a3d", "light": "#ffd9a8", "dark": "#8a3a10"},
        "stats": {"攻击": 86, "防御": 58, "机动": 94},
        "combat": {
            "speed": 245,
            "basic_range": 200,
            "basic_damage": 13,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": None,
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "grapple_perch",
        },
        "rating": [78, 80, 90, 88, 72, 96],
        "skills": [
            {"id": "grapple-ult", "name": "万重飞索", "description": "牵引范围内所有敌人 · 拉向自己并眩晕", "kind": "大招", "target": "self", "action": "grapple_myriad", "cost": 65, "cooldown": 22, "damage": 46, "radius": 400, "effect": "眩晕", "effect_turns": 1,
             "myriad_pull_duration": 1, "myriad_range_scale": 2,
             "tier_effects": {2: {"label": "牵引范围 +120，牵引伤害 +25%", "patch": {"radius": {"add": 120}, "myriad_damage_scale": {"set": 1.25}}},
                              3: {"label": "牵引时间延长至 1.5 秒，额外眩晕 1 秒", "patch": {"myriad_pull_duration": {"set": 1.5}, "effect_turns": {"add": 1}}}}},
            {"id": "grapple-hook", "name": "飞索·抓", "description": "地面抓向命中点；屋顶仅连接其他建筑并在转移途中造成范围伤害", "kind": "小技能", "target": "self", "action": "grapple_hook", "cost": 25, "cooldown": 8, "damage": 22, "radius": 130, "effect": "", "effect_turns": 0,
             "hook_range": 620, "hook_speed": 1150, "hook_flight_speed": 720, "hook_flight_damage": 9, "hook_flight_damage_interval": 0.35,
             "tier_effects": {2: {"label": "命中时对全场敌人施加 1.5 秒眩晕，飞行伤害延迟结算", "patch": {"hook_global_stun": {"set": 1.5}, "hook_defer_damage": {"set": 1}}},
                              3: {"label": "只锁定建筑与地图边缘，穿透敌人并眩晕", "patch": {"hook_only_structure": {"set": 1}, "hook_pierce_stun": {"set": 1}}}}},
            {"id": "grapple-leap", "name": "飞索·移", "description": "跳向空中 · 落在建筑上或砸向地面", "kind": "小技能", "target": "self", "action": "grapple_leap", "cost": 20, "cooldown": 1, "damage": 26, "radius": 150, "effect": "", "effect_turns": 0,
             "leap_charges": 5, "leap_recharge": 3, "leap_duration": 1, "leap_slow_turns": 2, "leap_slow_ratio": 0.5, "leap_edge_refund": 0.7,
             "tier_effects": {2: {"label": "充能 10 次，每 2 秒恢复 1 次，使用冷却 0.5 秒", "patch": {"leap_charges": {"set": 10}, "leap_recharge": {"set": 2}, "cooldown": {"set": 0.5}}},
                              3: {"label": "可在建筑上使用普攻，但伤害 -50%", "patch": {"leap_rooftop_attack": {"set": 1}, "leap_rooftop_attack_scale": {"set": 0.5}}}}},
        ],
    },
    {
        "id": "blood_reaper",
        "weapon_type": "LD",
        "name": "血月死神",
        "class_name": "收割者",
        "tagline": "杀戮使我强大，而我的生命，就是最后的代价。",
        "initial": "血",
        "accent": "blood",
        "price": 3000,
        "palette": {
            "main": "#d92e4f",
            "light": "#ffb3c1",
            "dark": "#4a0818",
        },
        "stats": {
            "攻击": 88,
            "防御": 62,
            "机动": 80,
        },
        "combat": {
            "speed": 230,
            "basic_range": 200,
            "basic_damage": 14,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {
                "color": "#ff4d6d",
                "duration": 0.16,
            },
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "blood_reaper_passive",
            "on_kill": {
                "lifesteal": 0.02,
                "max_hp": 10,
            },
            "uncapped": ["max_hp"],
            "lifesteal_cap": 1,
        },
        "rating": [94, 86, 76, 82, 76, 98],
        "skills": [{
            "id": "blood-ult",
            "name": "立即执行",
            "description": "献祭生命 · 全场敌人按比例失血并眩晕",
            "kind": "大招",
            "target": "self",
            "action": "blood_execute",
            "cost": 65,
            "cooldown": 20,
            "damage": 0,
            "radius": 0,
            "effect": "眩晕",
            "effect_turns": 1,
            "self_hp_ratio": 0.3,
            "enemy_hp_ratio": 0.5,
            "stun_turns": 1,
            "suppress_lifesteal": 1,
            "tier_effects": {
                2: {
                    "label": "执行伤害提升至自身最大生命的 70%",
                    "patch": {
                        "enemy_hp_ratio": {
                            "set": 0.7,
                        },
                    },
                },
                3: {
                    "label": "全场眩晕提升至 3 秒",
                    "patch": {
                        "stun_turns": {
                            "set": 3,
                        },
                    },
                },
            },
        }, {
            "id": "blood-moonrise",
            "name": "血月升起",
            "description": "持续波伤害 · 叠加减速与禁锢",
            "kind": "小技能",
            "target": "self",
            "action": "blood_moon_rise",
            "cost": 30,
            "cooldown": 10,
            "damage": 6,
            "radius": 200,
            "effect": "禁锢",
            "effect_turns": 1.5,
            "moon_duration": 3,
            "wave_interval": 0.5,
            "wave_damage": 10,
            "slow_ratio": 0.33,
            "root_hits": 3,
            "root_duration": 1.5,
            "tier_effects": {
                2: {
                    "label": "血月持续时间 3 秒 → 5 秒",
                    "patch": {
                        "moon_duration": {
                            "set": 5,
                        },
                    },
                },
                3: {
                    "label": "减速 33% → 50%，命中 2 次即禁锢 2.5 秒",
                    "patch": {
                        "slow_ratio": {
                            "set": 0.5,
                        },
                        "root_hits": {
                            "set": 2,
                        },
                        "root_duration": {
                            "set": 2.5,
                        },
                    },
                },
            },
        }, {
            "id": "blood-scythe",
            "name": "带血镰刀",
            "description": "投镰眩晕 · 无敌突进 · 落点范围伤害",
            "kind": "小技能",
            "target": "enemy",
            "action": "blood_scythe",
            "cost": 35,
            "cooldown": 12,
            "damage": 45,
            "radius": 200,
            "effect": "眩晕",
            "effect_turns": 1.5,
            "impact_damage": 12,
            "scythe_bonus_damage": 0,
            "invuln_duration": 0.5,
            "target_count": 1,
            "dash_count": 1,
            "tier_effects": {
                2: {
                    "label": "落点伤害提升为巨量，镰刀命中者额外再受一次巨量伤害",
                    "patch": {
                        "impact_damage": {
                            "set": 45,
                        },
                        "scythe_bonus_damage": {
                            "set": 45,
                        },
                    },
                },
                3: {
                    "label": "向最近 3 个敌人投镰刀，只冲向最近敌人，重叠范围伤害叠加",
                    "patch": {
                        "target_count": {
                            "set": 3,
                        },
                        "dash_count": {
                            "set": 1,
                        },
                    },
                },
            },
        }],
    },
    {
        "id": "void_bastion",
        "weapon_type": "TC",
        "name": "零号壁垒",
        "class_name": "绝对防御",
        "tagline": "只要我还站着，你们就别想过去。",
        "initial": "盾",
        "accent": "bastion",
        "price": 3000,
        "palette": {
            "main": "#4f9dff",
            "light": "#cfe4ff",
            "dark": "#133a70",
        },
        "stats": {
            "攻击": 58,
            "防御": 98,
            "机动": 42,
        },
        "combat": {
            "speed": 195,
            "basic_range": 150,
            "basic_damage": 14,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": None,
            "basic_restore_label": "MELEE_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "absolute_armor",
            "armor_per_hit": 0.01,
            "armor_max_stacks": 10,
            "armor_shield_ratio": 0.15,
            "armor_shield_duration": 5,
        },
        "rating": [62, 98, 80, 74, 90, 78],
        "skills": [{
            "id": "void-ult",
            "name": "最后防线",
            "description": "巨型护盾 · 自身与友方减伤 · 免疫击退",
            "kind": "大招",
            "target": "self",
            "action": "last_stand",
            "cost": 65,
            "cooldown": 22,
            "damage": 0,
            "radius": 300,
            "effect": "",
            "effect_turns": 0,
            "stand_duration": 5,
            "self_reduction": 0.8,
            "ally_reduction": 0.5,
            "enemy_attack_speed_reduction": 0.3,
            "reflect_ratio": 0,
            "tier_effects": {
                2: {
                    "label": "持续时间 5 → 7 秒，自身减伤 80% → 90%",
                    "patch": {
                        "stand_duration": {
                            "set": 7,
                        },
                        "self_reduction": {
                            "set": 0.9,
                        },
                    },
                },
                3: {
                    "label": "护盾结束时反弹期间受到伤害的 30%",
                    "patch": {
                        "reflect_ratio": {
                            "set": 0.3,
                        },
                    },
                },
            },
        }, {
            "id": "void-domain",
            "name": "钢铁领域",
            "description": "范围减伤 · 敌人减速 · 周期伤害",
            "kind": "小技能",
            "target": "self",
            "action": "steel_domain",
            "cost": 30,
            "cooldown": 11,
            "damage": 5,
            "radius": 200,
            "effect": "",
            "effect_turns": 0,
            "domain_duration": 4,
            "self_reduction": 0.4,
            "enemy_slow_ratio": 0.2,
            "tick_interval": 0.5,
            "end_burst_damage": 0,
            "end_knockback": 0,
            "tier_effects": {
                2: {
                    "label": "持续时间 4 → 6 秒，自身减伤 40% → 50%",
                    "patch": {
                        "domain_duration": {
                            "set": 6,
                        },
                        "self_reduction": {
                            "set": 0.5,
                        },
                    },
                },
                3: {
                    "label": "减伤提升至 65%，结束时冲击波造成巨量伤害并击退",
                    "patch": {
                        "self_reduction": {
                            "set": 0.65,
                        },
                        "end_burst_damage": {
                            "set": 60,
                        },
                        "end_knockback": {
                            "set": 160,
                        },
                    },
                },
            },
        }, {
            "id": "void-charge",
            "name": "磁轨冲锋",
            "description": "冲锋撞击 · 减伤护盾 · 击退",
            "kind": "小技能",
            "target": "enemy",
            "action": "mag_rail_charge",
            "cost": 35,
            "cooldown": 12,
            "damage": 42,
            "radius": 90,
            "dash_range": 320,
            "effect": "",
            "effect_turns": 0,
            "charge_reduction": 0.5,
            "shield_ratio": 0.1,
            "shield_duration": 5,
            "knockback": 120,
            "stun_turns": 0,
            "pierce": 0,
            "extra_hit_damage": 0,
            "end_explosion_damage": 0,
            "tier_effects": {
                2: {
                    "label": "冲锋距离 +50%，撞击额外眩晕 1 秒",
                    "patch": {
                        "dash_range": {
                            "scale": 1.5,
                        },
                        "stun_turns": {
                            "set": 1,
                        },
                    },
                },
                3: {
                    "label": "穿敌而过，每撞一名额外中量伤害，结束范围爆炸",
                    "patch": {
                        "pierce": {
                            "set": 1,
                        },
                        "extra_hit_damage": {
                            "set": 24,
                        },
                        "end_explosion_damage": {
                            "set": 70,
                        },
                    },
                },
            },
        }],
    },
    {
        "id": "light_dark",
        "weapon_type": "LD",
        "name": "光暗双生",
        "class_name": "双面裁决者",
        "tagline": "是谁说，光与暗不能共存呢？",
        "initial": "光",
        "accent": "light_dark",
        "price": 3000,
        "palette": {"main": "#b388ff", "light": "#ffe9a8", "dark": "#2b1b4d"},
        "stats": {"攻击": 85, "防御": 60, "机动": 82},
        "combat": {
            "speed": 235,
            "basic_range": 300,
            "basic_damage": 14,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#d9b3ff", "duration": 0.2},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.6,
            "bot_skill_damage_scale": 2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "ld_duality_charge",
            "charge_duration": 30,
            "charge_max": 1,
        },
        "rating": [84, 64, 88, 96, 78, 86],
        "skills": [
            {
                "id": "ld-ult",
                "name": "光暗裁决",
                "description": "消耗光/暗充能 · 四种截然不同的大招",
                "kind": "大招",
                "target": "self",
                "action": "ld_ultimate",
                "cost": 65,
                "cooldown": 18,
                "damage": 20,
                "radius": 300,
                "effect": "",
                "effect_turns": 0,
                "sword_count": 3,
                "sword_duration": 5,
                "sword_damage": 12,
                "sword_end_damage": 0,
                "burn_damage": 5,
                "light_interval": 1,
                "light_radius_multiplier": 2,
                "overflow_damage": 0,
                "dark_interval": 0.5,
                "dark_damage": 18,
                "dark_execute_ratio": 0.3,
                "dark_execute_chance": 0.3,
                "dark_kill_chance": 0,
                "dark_targets": 1,
                "dual_interval": 0.5,
                "dual_damage": 60,
                "dual_explode": 0,
                "dual_confession_chance": 0,
                "dual_instant": 0,
                "tier_effects": {
                    2: {
                        "label": "6把剑 · 圣光半秒一层 · 暗流5%斩杀 · 共存引爆",
                        "patch": {
                            "sword_count": {"set": 6},
                            "light_interval": {"set": 0.5},
                            "overflow_damage": {"set": 20},
                            "dark_kill_chance": {"set": 0.05},
                            "dual_explode": {"set": 1},
                            "dual_confession_chance": {"set": 0.1},
                        },
                    },
                    3: {
                        "label": "9把剑与飞出 · 四倍叠层 · 暗流双目标 · 首层全体忏悔",
                        "patch": {
                            "sword_count": {"set": 9},
                            "sword_end_damage": {"set": 50},
                            "light_interval": {"set": 0.25},
                            "overflow_damage": {"set": 40},
                            "dark_interval": {"set": 0.25},
                            "dark_targets": {"set": 2},
                            "dual_instant": {"set": 1},
                        },
                    },
                },
            },
            {
                "id": "ld-star",
                "name": "光·闪亮星梦",
                "description": "最近敌人处放下星梦 · 吸引并持续伤害",
                "kind": "小技能",
                "target": "self",
                "action": "ld_star_dream",
                "cost": 30,
                "cooldown": 11,
                "damage": 12,
                "radius": 300,
                "effect": "",
                "effect_turns": 0,
                "dream_duration": 5,
                "dream_count": 1,
                "dream_interval": 0.5,
                "tier_effects": {
                    2: {"label": "吸引范围 300 → 450", "patch": {"radius": {"add": 150}}},
                    3: {"label": "放下2个星梦 · 双重吸引即死", "patch": {"dream_count": {"set": 2}}},
                },
            },
            {
                "id": "ld-night",
                "name": "暗·黑夜骄子",
                "description": "眩晕与击退交替 · 越近伤害越高",
                "kind": "小技能",
                "target": "self",
                "action": "ld_night_prince",
                "cost": 35,
                "cooldown": 12,
                "damage": 20,
                "radius": 300,
                "effect": "",
                "effect_turns": 0,
                "night_duration": 3,
                "night_interval": 0.5,
                "extra_tick": 0,
                "tier_effects": {
                    2: {"label": "频率翻倍：0.25秒交替", "patch": {"night_interval": {"set": 0.25}}},
                    3: {"label": "持续期间高频小量伤害", "patch": {"extra_tick": {"set": 1}}},
                },
            },
        ],
    },
    {
        "id": "dualblade",
        "weapon_type": "CW",
        "name": "双刀战神",
        "class_name": "双刃突击者",
        "tagline": "这两把刀我可是练了三十年。你觉得你躲得过？",
        "initial": "双",
        "accent": "dualblade",
        "price": 3000,
        "palette": {"main": "#58e6d2", "light": "#d8fff8", "dark": "#15564f"},
        "stats": {"攻击": 94, "防御": 62, "机动": 92},
        "combat": {
            "speed": 245,
            "basic_range": 250,
            "basic_damage": 15,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": None,
            "basic_restore_label": "MELEE_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2.2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "dualblade_fast",
            "attack_required": 10,
            "fast_duration": 5,
            "fast_attack_cooldown": 0.05,
            "fast_crit_bonus": 0.5,
        },
        "rating": [94, 62, 92, 82, 88, 94],
        "skills": [
            {
                "id": "dualblade-ult",
                "name": "带刀冲撞",
                "description": "极速冲向最远敌人，穿越建筑并击飞眩晕",
                "kind": "大招",
                "target": "self",
                "action": "dualblade_ult",
                "cost": 65,
                "cooldown": 20,
                "damage": 48,
                "radius": 120,
                "dash_range": 1000,
                "effect": "眩晕",
                "effect_turns": 1.5,
                "charge_speed": 620,
                "charge_acceleration": 360,
                "max_targets": 1,
                "pull_radius": 190,
                "pull_damage": 16,
                "tier_effects": {
                    2: {"label": "连续冲撞最多 3 个敌人", "patch": {"max_targets": {"set": 3}}},
                    3: {"label": "冲撞时牵引并眩晕敌人，终点重击强化", "patch": {"pull_radius": {"set": 240}, "pull_damage": {"set": 30}, "damage": {"add": 30}, "effect_turns": {"add": 1.5}}},
                },
            },
            {
                "id": "dualblade-rush",
                "name": "超级突击",
                "description": "向前突刺，聚集路径敌人并重击击退",
                "kind": "小技能",
                "target": "self",
                "action": "dualblade_rush",
                "cost": 30,
                "cooldown": 9,
                "damage": 42,
                "radius": 110,
                "dash_range": 310,
                "effect": "",
                "effect_turns": 0,
                "knockback": 170,
                "stun_turns": 0,
                "tier_effects": {
                    2: {"label": "突刺距离提升并附加眩晕", "patch": {"dash_range": {"add": 130}, "stun_turns": {"set": 1.2}}},
                    3: {"label": "向前、折返、再向前进行更远的三段突刺", "patch": {"rush_count": {"set": 3}, "final_range": {"set": 500}, "damage": {"add": 25}}},
                },
            },
            {
                "id": "dualblade-wind",
                "name": "快刀如风",
                "description": "移速翻倍并高速旋刀，持续伤害周围敌人",
                "kind": "小技能",
                "target": "self",
                "action": "dualblade_wind",
                "cost": 35,
                "cooldown": 14,
                "damage": 9,
                "radius": 145,
                "effect": "",
                "effect_turns": 0,
                "wind_duration": 5,
                "spin_interval": 0.1,
                "shadow_count": 0,
                "shadow_damage": 8,
                "tier_effects": {
                    2: {"label": "持续时间 5 秒 → 7 秒", "patch": {"wind_duration": {"set": 7}}},
                    3: {"label": "召唤 2 个分身追击敌人", "patch": {"shadow_count": {"set": 2}}},
                },
            },
        ],
    },
    {
        "id": "it_teacher",
        "weapon_type": "TC",
        "name": "IT老师",
        "class_name": "反制大师",
        "tagline": "我绝对不会主动惹别人。但你要是敢惹我……",
        "initial": "师",
        "accent": "it_teacher",
        "price": 3000,
        "palette": {"main": "#f7b32b", "light": "#ffedbe", "dark": "#6b3f00"},
        "stats": {"攻击": 78, "防御": 88, "机动": 70},
        "combat": {
            "speed": 228,
            "basic_range": 350,
            "basic_damage": 14,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#f7b32b", "duration": 0.2},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 0.8,
            "bot_skill_damage_scale": 2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "it_payback",
            "payback_ratio": 2.0,
            "shard_lifetime": 30,
            "shard_max": 24,
            "shards_per_stack": 5,
            "stack_max": 9,
            "throw_lift": 1.0,
            "throw_fall": 0.45,
            "throw_area_damage": 12,
            "throw_area_radius": 180,
            "throw_area_stun": 1.2,
            "throw_grab_damage": 42,
            "grab_max": 1,
        },
        "rating": [78, 88, 70, 85, 72, 90],
        "skills": [
            {
                "id": "it-ult",
                "name": "起飞！",
                "description": "无敌起飞，持续灼烧周围敌人，最多 5 秒",
                "kind": "大招",
                "target": "self",
                "action": "it_takeoff",
                "cost": 60,
                "cooldown": 22,
                "damage": 16,
                "radius": 170,
                "effect": "",
                "effect_turns": 0,
                "burn_interval": 0.5,
                "burn_duration": 5,
                "land_shards": 0,
                "tier_effects": {
                    2: {"label": "0.25 秒一烧 · 最长 7 秒", "patch": {"burn_interval": {"set": 0.25}, "burn_duration": {"set": 7}}},
                    3: {"label": "降落后随机位置落下 5 块碎片", "patch": {"land_shards": {"set": 5}}},
                },
            },
            {
                "id": "it-e1",
                "name": "不可接触",
                "description": "无敌冲向最远的碎片并爆炸击退，飞行终点回血，场上有碎片即可用，无冷却",
                "kind": "小技能",
                "target": "self",
                "action": "it_dash",
                "cost": 20,
                "cooldown": 1,
                "damage": 30,
                "radius": 170,
                "knockback": 200,
                "effect": "",
                "effect_turns": 0,
                "fly_speed": 900,
                "fly_damage": 0,
                "fly_interval": 0.25,
                "heal_ratio": 0.15,
                "blast_count": 1,
                "tier_effects": {
                    2: {"label": "飞行途中持续灼伤附近敌人", "patch": {"fly_damage": {"set": 8}}},
                    3: {"label": "炸完飞回来再炸、再飞回去再炸，共三爆", "patch": {"blast_count": {"set": 3}}},
                },
            },
            {
                "id": "it-e2",
                "name": "你敢打我？",
                "description": "立即获得 3 层【超反击】",
                "kind": "小技能",
                "target": "self",
                "action": "it_stack",
                "cost": 25,
                "cooldown": 8,
                "damage": 0,
                "radius": 0,
                "effect": "",
                "effect_turns": 0,
                "stack_gain": 3,
                "grab_max": 1,
                "tier_effects": {
                    2: {"label": "超反击一次最多抓起 3 个敌人", "patch": {"grab_max": {"set": 3}}},
                    3: {"label": "获得层数 3 → 5", "patch": {"stack_gain": {"set": 5}}},
                },
            },
        ],
    },
    {
        "id": "candy_girl",
        "weapon_type": "PL",
        "name": "糖果女孩",
        "class_name": "甜食猎手",
        "tagline": "棉花糖……甜甜的……好吃……",
        "initial": "糖",
        "accent": "candy_girl",
        "price": 3000,
        "palette": {"main": "#ff7ab8", "light": "#ffd6ec", "dark": "#8c2f63"},
        "stats": {"攻击": 72, "防御": 60, "机动": 82},
        "combat": {
            "speed": 236,
            "basic_range": 250,
            "basic_damage": 16,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#ff9ecb", "duration": 0.2},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "减速",
            "bot_skill_effect_turns": 2,
            "bot_skill_damage_scale": 2,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "candy_girl_sugar",
            "every_kills": 10,
            "candy_mark_count": 1,
            "candy_heal": 14,
            "candy_heal_per_wave": 2,
        },
        "rating": [70, 60, 76, 82, 74, 66],
        "skills": [
            {
                "id": "candy-ult",
                "name": "吃糖吗",
                "description": "扔出 5 个带毒的糖果吸引敌人 · 吃到的敌人受伤、变成糖果并狂舞 5 秒",
                "kind": "大招",
                "target": "self",
                "action": "candy_ult",
                "cost": 60,
                "cooldown": 18,
                "damage": 20,
                "radius": 210,
                "effect": "狂舞",
                "effect_turns": 5,
                "candy_count": 5,
                "candy_duration": 6,
                "candy_interval": 0.5,
                "candy_burn": 0,
                "tier_effects": {
                    2: {"label": "中毒的敌人持续灼烧周围敌人", "patch": {"candy_burn": {"set": 1}}},
                    3: {"label": "糖果 5 → 10 · 狂舞 5 → 7 秒", "patch": {"candy_count": {"set": 10}, "effect_turns": {"set": 7}}},
                },
            },
            {
                "id": "candy-bomb",
                "name": "糖糖炸弹",
                "description": "向最近的敌人投掷糖弹 · 范围伤害并留下持续减速的糖霜",
                "kind": "小技能",
                "target": "enemy",
                "action": "candy_bomb",
                "cast_range": 460,
                "cost": 25,
                "cooldown": 8,
                "damage": 26,
                "radius": 150,
                "effect": "减速",
                "effect_turns": 3,
                "bomb_count": 1,
                "bomb_root": 0,
                "tier_effects": {
                    2: {"label": "伤害与糖霜范围翻倍 · 减速 3 → 5 秒", "patch": {"damage": {"scale": 2}, "radius": {"scale": 2}, "effect_turns": {"set": 5}}},
                    3: {"label": "同时投出 3 颗糖弹 · 被两颗同时波及者禁锢", "patch": {"bomb_count": {"set": 3}, "bomb_root": {"set": 1}}},
                },
            },
            {
                "id": "candy-lollipop",
                "name": "巨大棒棒糖",
                "description": "举起巨大棒棒糖绕身旋转 · 击退范围内敌人并造成中等伤害",
                "kind": "小技能",
                "target": "self",
                "action": "candy_lollipop",
                "cost": 30,
                "cooldown": 12,
                "damage": 18,
                "radius": 250,
                "effect": "",
                "effect_turns": 0,
                "spin_duration": 1.5,
                "spin_interval": 0.5,
                "spin_knockback": 150,
                "spin_bomb": 0,
                "tier_effects": {
                    2: {"label": "每 0.5 秒一圈 · 持续 1.5 → 3 秒", "patch": {"spin_duration": {"set": 3}}},
                    3: {"label": "旋转期间使用糖糖炸弹会持续环身发射", "patch": {"spin_bomb": {"set": 1}}},
                },
            },
        ],
    },
    {
        "id": "band_girl",
        "weapon_type": "MS",
        "name": "乐队少女",
        "class_name": "盛夏主音",
        "tagline": "摇滚和乐队，才是真正的盛夏！",
        "initial": "乐",
        "accent": "band_girl",
        "price": 3000,
        "palette": {"main": "#ff5c7c", "light": "#ffd1dc", "dark": "#8b1e3f"},
        "stats": {"攻击": 80, "防御": 55, "机动": 88},
        "combat": {
            "speed": 232,
            "basic_range": 250,
            "basic_damage": 18,
            "basic_effect": "",
            "basic_effect_turns": 0,
            "basic_beam": {"color": "#ff8fa3", "duration": 0.2},
            "basic_restore_label": "RANGED_RESTORE",
            "bot_skill_effect": "眩晕",
            "bot_skill_effect_turns": 1,
            "bot_skill_damage_scale": 1.8,
            "thorns_damage": 0,
        },
        "passive": {
            "id": "band_rock_roll",
            "max_stacks": 100,
            "full_stack_bonus": 5,
            "attack_speed_per_stack": 0.1,
            "move_speed_per_stack": 0.1,
            "damage_per_stack": 0.1,
            "decay_delay": 5,
            "decay_rate": 1,
            "swing_angle_deg": 120,
            "chord_enemy_threshold": 3,
        },
        "rating": [86, 52, 74, 80, 70, 88],
        "skills": [
            {
                "id": "band-ult",
                "name": "乐队集合",
                "description": "停下召唤贝斯手、架子鼓手与键盘手 · 击退、范围伤害与回血 5 秒",
                "kind": "大招",
                "target": "self",
                "action": "band_ult",
                "cost": 70,
                "cooldown": 22,
                "damage": 0,
                "radius": 260,
                "effect": "",
                "effect_turns": 0,
                "duration": 5,
                "effect_scale": 1,
                "bass_knockback": 130,
                "bass_interval": 0.5,
                "bass_radius": 230,
                "drum_damage": 16,
                "drum_interval": 0.5,
                "drum_radius": 230,
                "key_heal": 10,
                "key_interval": 0.5,
                "vocal_damage": 52,
                "vocal_interval": 0.6,
                "vocal_radius": 250,
                "vocal_enabled": 0,
                "tier_effects": {
                    2: {"label": "所有乐手效果 +50%", "patch": {"effect_scale": {"set": 1.5}}},
                    3: {"label": "加入主唱 · 持续 5 → 10 秒", "patch": {"vocal_enabled": {"set": 1}, "duration": {"set": 10}}},
                },
            },
            {
                "id": "band-chord",
                "name": "雷霆和弦",
                "description": "音波震晕周围敌人 1 秒 · 获得 3 次强化普攻（前空翻砸地）",
                "kind": "小技能",
                "target": "self",
                "action": "band_chord",
                "cost": 30,
                "cooldown": 10,
                "damage": 0,
                "radius": 260,
                "effect": "眩晕",
                "effect_turns": 1,
                "empower_count": 3,
                "dash_range": 460,
                "smash_damage": 48,
                "smash_radius": 150,
                "smash_stun": 1,
                "smash_kill_refund": 0,
                "tier_effects": {
                    2: {"label": "音波与砸地眩晕 1 → 3 秒", "patch": {"effect_turns": {"set": 3}, "smash_stun": {"set": 3}}},
                    3: {"label": "强化普攻 3 → 5 次 · 强普击杀额外获得 1 次", "patch": {"empower_count": {"set": 5}, "smash_kill_refund": {"set": 1}}},
                },
            },
            {
                "id": "band-show",
                "name": "热烈弹唱",
                "description": "立即叠满并锁定被动层数 · 移速 +50%，持续 6 秒",
                "kind": "小技能",
                "target": "self",
                "action": "band_show",
                "cost": 35,
                "cooldown": 14,
                "damage": 0,
                "radius": 0,
                "effect": "",
                "effect_turns": 0,
                "duration": 6,
                "move_speed_bonus": 0.5,
                "bonus_stacks": 0,
                "tier_effects": {
                    2: {"label": "持续时间 6 → 10 秒", "patch": {"duration": {"set": 10}}},
                    3: {"label": "叠满被动时额外再获得 100 层", "patch": {"bonus_stacks": {"set": 100}}},
                },
            },
        ],
    },
]


def hero_price(hero):
    """英雄价格：缺失或 0 表示默认解锁。"""
    try:
        return max(0, int(hero.get("price", 0)))
    except (TypeError, ValueError):
        return 0


def unlocked_hero_ids():
    """免费英雄恒解锁，其余以存档为准（测试存档可直接写入 unlocked_heroes）。"""
    free = {hero["id"] for hero in HEROES if hero_price(hero) <= 0}
    return free | set(player_save.load()["unlocked_heroes"])


def profile_snapshot():
    """存档的公开状态：金币、是否无限金币、已解锁英雄与装备摘要。"""
    profile = player_save.load()
    return {
        "username": profile["username"],
        "coins": profile["coins"],
        "infinite_coins": profile["infinite_coins"],
        "unlocked_heroes": sorted(unlocked_hero_ids()),
        "tech_bonuses": player_save.calculate_tech_bonuses(profile),
        "battle_entry_transition_unlocked": profile["battle_entry_transition_unlocked"],
        "battle_entry_transition_enabled": profile["battle_entry_transition_enabled"],
        "battle_entry_road_unlocked": profile["battle_entry_road_unlocked"],
        "battle_entry_selected_effect": profile["battle_entry_selected_effect"],
    }



def hero_by_id(hero_id):
    return next((item for item in HEROES if item["id"] == hero_id), HEROES[0])


def hero_roster(language="zh"):
    """注入前端的英雄花名册：id、配色、战斗数值与防御，accent 仅作为 CSS 主题键。"""
    package = get_locale(language)
    roster = []
    for hero in HEROES:
        localized = package["heroes"][hero["id"]]
        combat = dict(hero["combat"])
        combat["basic_hit_message"] = package["battle"]["basic_hit"].get(
            hero["id"], "普攻命中，造成 {damage} 点伤害，回复 5 点能量。"
        )
        passive = dict(hero["passive"])
        passive["name"] = localized["passive"]["name"]
        passive["description"] = localized["passive"]["description"]
        roster.append({
            "id": hero["id"],
            "weaponType": hero["weapon_type"],
            "accent": hero["accent"],
            "initial": localized["initial"],
            "name": localized["name"],
            "palette": hero["palette"],
            "defense": hero["stats"]["防御"],
            "combat": combat,
            "passive": passive,
            "voice": hero.get("voice", ""),
        })
    return roster


@app.get("/")
def home():
    """主页：可步行探索的家中据点。"""
    profile = player_save.load()
    if not profile["username"]:
        return redirect(url_for("username_setup", next="/"))
    language = request.args.get("lang", request.cookies.get("lang", "zh"))
    heroes = localized_heroes(language)
    unlocked = unlocked_hero_ids()
    return render_template(
        "index.html",
        profile=profile_snapshot(),
        heroes=heroes,
        owned_count=sum(1 for hero in heroes if hero["id"] in unlocked),
        save_path=str(player_save.save_path()),
        settled_count=len(player_save.load()["settled_runs"]),
    )


@app.get("/settings")
def settings_page():
    """常驻用户偏好设置页。"""
    return render_template(
        "settings.html",
        profile=profile_snapshot(),
        lang=request.args.get("lang", request.cookies.get("lang", "zh")),
    )


@app.route("/profile/name", methods=["GET", "POST"])
def username_setup():
    next_page = request.values.get("next", "/")
    if not next_page.startswith("/") or next_page.startswith("//") or "\\" in next_page:
        next_page = "/"
    if request.method == "POST":
        try:
            player_save.set_username(request.form.get("username", ""))
        except ValueError as error:
            return render_template(
                "username.html", error=str(error), next_page=next_page,
                profile=player_save.load(),
            ), 400
        return redirect(next_page)
    return render_template(
        "username.html", error="", next_page=next_page,
        profile=player_save.load(),
    )


@app.get("/mode")
def mode_page():
    """模式选择独立页面：左侧列表，右侧详情，选定后返回主页。"""
    lang = request.args.get("lang", request.cookies.get("lang", "zh"))
    locale = get_locale(lang)["ui"]
    modes = [
        {
            "id": "rogue",
            "name": locale["ROGUE"],
            "kicker": locale.get("ROGUE_KICKER", "单机挑战"),
            "tagline": locale["ROGUE_TAGLINE"],
            "description": locale["ROGUE_DESCRIPTION"],
            "icon": locale["ROGUE_ICON"],
            "accent": "rogue",
            "palette": {"main": "#ff66c4", "light": "#ffd6f0", "dark": "#7a1a52"},
        },
        {
            "id": "lan",
            "name": locale["LAN"],
            "kicker": locale.get("LAN_KICKER", "本地联机"),
            "tagline": locale["LAN_TAGLINE"],
            "description": locale["LAN_DESCRIPTION"],
            "icon": locale["LAN_ICON"],
            "accent": "lan",
            "palette": {"main": "#49e6e0", "light": "#d4fffd", "dark": "#0f5a57"},
        },
        {
            "id": "story",
            "name": locale["STORY_TITLE"],
            "kicker": locale.get("STORY_KICKER", "剧情模式"),
            "tagline": locale["STORY_TAGLINE"],
            "description": locale["STORY_DESCRIPTION"],
            "icon": locale["STORY_ICON"],
            "accent": "story",
            "palette": {"main": "#a78bfa", "light": "#e9e1ff", "dark": "#4c2d99"},
        },
    ]
    return render_template("mode.html", profile=profile_snapshot(), modes=modes, default_mode=modes[0])


@app.get("/story/choose")
def story_choose_page():
    """重现卡库：按分类列出卡，卡内是逐段解锁的分区。"""
    lang = request.args.get("lang", request.cookies.get("lang", "zh"))
    lang = lang if lang in LOCALE_PACKAGES else "zh"
    pack = get_locale(lang)
    progress = player_save.story_state().get("chapters", {})
    return render_template(
        "story_choose.html",
        profile=profile_snapshot(),
        categories=story_script.category_list(lang, pack),
        cards=story_script.card_list(lang, pack, progress),
        roster=hero_roster(lang),
        story=player_save.story_state(),
    )


@app.get("/story")
def story_page():
    """剧情执行页：按 chapter 加载章节，进度来自存档。"""
    lang = request.args.get("lang", request.cookies.get("lang", "zh"))
    lang = lang if lang in LOCALE_PACKAGES else "zh"
    chapter_id = request.args.get("chapter", "").strip()
    if not chapter_id:
        return redirect(url_for("story_choose_page"))
    chapter = story_script.localized_chapter(chapter_id, lang, get_locale(lang))
    if chapter is None:
        return redirect(url_for("story_choose_page"))
    progress = player_save.story_state().get("chapters", {})
    # 分区解锁校验：上一段没打完不允许直接改 URL 跳进来
    if story_script.section_locked(chapter_id, progress):
        return redirect(url_for("story_choose_page"))
    # 赛博世界剧情可在战斗前自选英雄，所以要把花名册（含解锁状态）带给页面
    story_heroes = [
        {
            "id": hero["id"],
            "name": hero["name"],
            "initial": hero["initial"],
            "palette": hero["palette"],
            "locked": hero["locked"],
            "price": hero["price"],
        }
        for hero in localized_heroes(lang)
    ]
    return render_template(
        "story.html",
        profile=profile_snapshot(),
        chapter=chapter,
        chapters=story_script.card_list(lang, get_locale(lang), progress),
        roster=hero_roster(lang),
        story_heroes=story_heroes,
        story=player_save.story_state(),
    )


@app.get("/api/story/state")
def api_story_state():
    return jsonify({"ok": True, "story": player_save.story_state()})


@app.post("/api/story/progress")
def api_story_progress():
    body = request.get_json(silent=True) or {}
    chapter_id = str(body.get("chapter", "")).strip()
    if not chapter_id:
        return jsonify({"ok": False, "reason": "invalid_chapter"}), 400
    result = player_save.save_story_progress(
        chapter_id,
        node=body.get("node"),
        flags=body.get("flags"),
        objectives=body.get("objectives"),
        choices=body.get("choices"),
        completed=body.get("completed"),
    )
    return jsonify(result)


@app.post("/api/story/reward")
def api_story_reward():
    """剧情奖励发放：服务端按 rewardId 幂等，重复请求不会二次入账。"""
    body = request.get_json(silent=True) or {}
    chapter_id = str(body.get("chapter", "")).strip()
    reward_id = str(body.get("reward_id", "")).strip()
    if not chapter_id or not reward_id:
        return jsonify({"ok": False, "reason": "invalid_reward"}), 400
    result = player_save.claim_story_reward(chapter_id, reward_id, body.get("coins", 0))
    return jsonify({**result, **profile_snapshot()})


@app.post("/api/story/reset")
def api_story_reset():
    body = request.get_json(silent=True) or {}
    chapter_id = str(body.get("chapter", "")).strip() or None
    return jsonify({**player_save.reset_story_progress(chapter_id), "ok": True})


@app.get("/training")
def training_page():
    return redirect(url_for("select_hero", mode="training"))


@app.get("/select")
def select_hero():
    requested_mode = request.args.get("mode")
    game_mode = requested_mode if requested_mode in ("duel", "training") else "rogue"
    heroes = localized_heroes(request.args.get("lang", request.cookies.get("lang", "zh")))
    # ?hero= 指定默认展示谁（分享链接、语音试听等场景用），没指定就选第一个解锁的
    requested_id = request.args.get("hero", "").strip()
    default_hero = (
        next((hero for hero in heroes if hero["id"] == requested_id), None)
        or next((hero for hero in heroes if not hero["locked"]), heroes[0])
    )
    return render_template(
        "select.html",
        heroes=heroes,
        default_hero=default_hero,
        game_mode=game_mode,
        profile=profile_snapshot(),
        weapon_relations=WEAPON_RELATIONS,
        finishers=localized_finishers(request.args.get("lang", request.cookies.get("lang", "zh"))),
        finisher_labels={
            "title": get_locale(request.args.get("lang", request.cookies.get("lang", "zh")))["ui"]["FINISHER_TITLE"],
            "none": get_locale(request.args.get("lang", request.cookies.get("lang", "zh")))["ui"]["FINISHER_NONE"],
            "ready": get_locale(request.args.get("lang", request.cookies.get("lang", "zh")))["ui"]["FINISHER_READY"],
            "cd": get_locale(request.args.get("lang", request.cookies.get("lang", "zh")))["ui"]["FINISHER_CD"],
            "calls": {
                fid: get_locale(request.args.get("lang", request.cookies.get("lang", "zh")))["ui"][f"FINISHER_{fid.upper()}_CALL"]
                for fid in FINISHER_IDS
            },
        },
        finisher_cooldown=FINISHER_COOLDOWN,
    )


@app.get("/shop")
def shop():
    """英雄商店：用对局赚到的金币解锁新英雄。"""
    language = request.args.get("lang", request.cookies.get("lang", "zh"))
    heroes = localized_heroes(language)
    heroes.sort(key=lambda hero: (hero["locked"] is False, hero["price"], hero["id"]))
    snapshot = profile_snapshot()
    return render_template(
        "shop.html",
        heroes=heroes,
        profile=snapshot,
        owned_count=sum(1 for hero in heroes if not hero["locked"]),
        transition_price=player_save.BATTLE_ENTRY_TRANSITION_PRICE,
        road_transition_price=player_save.BATTLE_ENTRY_ROAD_PRICE,
    )


def localized_tech_state(language="zh"):
    """科技树页面 / 接口需要的完整状态：本地化节点文案 + 当前位置 + 当前等级与加成。"""
    profile = player_save.load()
    package = get_locale(language)
    tech_locale = package.get("tech") or {}
    branch_locale = tech_locale.get("branches") or {}
    node_locale = tech_locale.get("nodes") or {}
    stat_locale = tech_locale.get("stats") or {}

    branches = []
    for branch in tech_tree.TECH_BRANCHES:
        meta = branch_locale.get(branch["id"], {})
        branches.append({
            "id": branch["id"],
            "color": branch["color"],
            "angle": branch["angle"],
            "name": meta.get("name", branch["id"]),
            "desc": meta.get("desc", ""),
        })
    core_meta = branch_locale.get("core", {})
    branches.append({
        "id": "core",
        "color": "#ffe45c",
        "angle": 0,
        "name": core_meta.get("name", "core"),
        "desc": core_meta.get("desc", ""),
    })

    nodes = []
    for node in tech_tree.TECH_NODES:
        meta = node_locale.get(node["id"], {})
        x, y = tech_tree.node_position(node)
        entry = {
            "id": node["id"],
            "branch": node["branch"],
            "tier": node["tier"],
            "layer": tech_tree.node_layer(node),
            "max_level": node["max_level"],
            "costs": node["costs"],
            "per_level": node["per_level"],
            "reqs": node["reqs"],
            "junction": node["junction"],
            "x": x,
            "y": y,
            "name": meta.get("name", node["id"]),
            "glyph": meta.get("glyph", "◆"),
            "desc": meta.get("desc", ""),
        }
        if node.get("multiplier"):
            entry["special"] = tech_tree.TECH_CORE_SPECIAL
            entry["multiplier"] = node["multiplier"]
        nodes.append(entry)

    levels = profile["tech_nodes"]
    layer_locale = tech_locale.get("layers") or {}
    layers = []
    for layer in tech_tree.TECH_LAYERS:
        meta = layer_locale.get(str(layer["id"]), {})
        unlock = layer.get("unlock")
        layers.append({
            "id": layer["id"],
            "name": meta.get("name", f"Layer {layer['id']}"),
            "desc": meta.get("desc", ""),
            "color": layer.get("color", "#49e6e0"),
            "core_id": layer["core_id"],
            "unlock": {"node": unlock[0], "level": unlock[1]} if unlock else None,
            "unlocked": tech_tree.layer_unlocked(layer["id"], levels),
        })

    stats = {}
    for key in tech_tree.BONUS_KEYS:
        meta = stat_locale.get(key, {})
        stats[key] = {
            "label": meta.get("label", key),
            "format": meta.get("format", "flat"),
        }

    return {
        "coins": profile["coins"],
        "infinite_coins": profile["infinite_coins"],
        "levels": levels,
        "bonuses": tech_tree.calculate_bonuses(levels),
        "branches": branches,
        "layers": layers,
        "nodes": nodes,
        "stats": stats,
        "canvas": tech_tree.TECH_CANVAS,
        "core_id": tech_tree.CORE_NODE_ID,
        "core_multiplier": tech_tree.CORE_MULTIPLIER,
    }


@app.get("/tech")
def tech_page():
    """科技树：取代旧装备工坊 / 衣柜。"""
    language = request.args.get("lang", request.cookies.get("lang", "zh"))
    if language not in LOCALE_PACKAGES:
        language = "zh"
    return render_template(
        "tech.html",
        profile=profile_snapshot(),
        tech_state=localized_tech_state(language),
    )


@app.get("/equipment")
@app.get("/backpack")
@app.get("/wardrobe")
def legacy_equipment_redirect():
    """旧装备 / 衣柜入口统一重定向到科技树，旧书签不至于 404。"""
    return redirect("/tech")


@app.get("/api/profile")
def api_profile():
    return jsonify({"ok": True, **profile_snapshot()})


@app.post("/api/settings/battle-entry-transition")
def api_battle_entry_transition_setting():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({"ok": False, "reason": "invalid", "message": "入场动画设置无效。",
                        **profile_snapshot()}), 400
    effect = body.get("effect")
    if effect is None and isinstance(body.get("enabled"), bool):
        effect = "circle" if body["enabled"] else "classic"
    if not isinstance(effect, str) or effect not in {"classic", "circle", "road"}:
        return jsonify({"ok": False, "reason": "invalid", "message": "入场动画选择无效。",
                        **profile_snapshot()}), 400
    try:
        player_save.set_battle_entry_effect(effect)
    except PermissionError as error:
        return jsonify({"ok": False, "reason": "locked", "message": str(error),
                        **profile_snapshot()}), 403
    return jsonify({"ok": True, **profile_snapshot()})


def save_manage_payload():
    """存档管理面板的数据：总览 + 每个英雄的解锁状态。"""
    language = request.args.get("lang", request.cookies.get("lang", "zh"))
    profile = player_save.load()
    unlocked = unlocked_hero_ids()
    return {
        **profile_snapshot(),
        "settled_count": len(profile["settled_runs"]),
        "save_path": str(player_save.save_path()),
        "heroes": [
            {
                "id": hero["id"],
                "name": hero["name"],
                "initial": hero["initial"],
                "accent": hero["accent"],
                "price": hero["price"],
                "owned": hero["id"] in unlocked,
            }
            for hero in localized_heroes(language)
        ],
    }


@app.get("/api/save")
def api_save_info():
    """存档管理面板的初始数据。"""
    return jsonify({"ok": True, **save_manage_payload()})


@app.get("/api/save/export")
def api_save_export():
    """导出存档：浏览器直接下载 JSON 备份。"""
    response = app.response_class(player_save.export_text(), mimetype="application/json")
    response.headers["Content-Disposition"] = 'attachment; filename="2d-da-jibai-save.json"'
    return response


@app.post("/api/save/import")
def api_save_import():
    """导入存档：覆盖当前存档，未知英雄 id 会被忽略。"""
    body = request.get_json(silent=True)
    if isinstance(body, dict) and isinstance(body.get("save"), dict):
        body = body["save"]
    if body is None:
        raw = request.get_data(as_text=True).strip()
        message = "存档文件不是合法的 JSON。" if raw else "没有收到存档内容。"
        return jsonify({"ok": False, "reason": "invalid", "message": message, **profile_snapshot()}), 400
    try:
        player_save.import_data(body, allowed_heroes={hero["id"] for hero in HEROES})
    except ValueError as error:
        return jsonify({"ok": False, "reason": "invalid", "message": str(error), **profile_snapshot()}), 400
    return jsonify({"ok": True, **save_manage_payload()})


@app.post("/api/save/reset")
def api_save_reset():
    """重置存档：清空金币与已解锁英雄（对局编号账本保留，避免重复发币）。"""
    player_save.reset()
    return jsonify({"ok": True, **save_manage_payload()})


@app.post("/api/shop/buy")
def api_shop_buy():
    body = request.get_json(silent=True) or {}
    hero_id = str(body.get("hero_id", "")).strip()
    hero = next((item for item in HEROES if item["id"] == hero_id), None)
    if hero is None:
        return jsonify({"ok": False, "reason": "unknown", "message": "没有这个英雄。", **profile_snapshot()}), 400
    price = hero_price(hero)
    unlocked = unlocked_hero_ids()
    if price <= 0 or hero_id in unlocked:
        return jsonify({"ok": True, "already": True, "bought": hero_id, "price": price, **profile_snapshot()})
    result = player_save.purchase(hero_id, price)
    if not result["ok"]:
        message = "金币不足，先去打几局。" if result["reason"] == "poor" else "无法购买这个英雄。"
        return jsonify({"ok": False, "reason": result["reason"], "message": message, "bought": hero_id,
                        "price": price, **profile_snapshot()}), 400
    return jsonify({"ok": True, "bought": hero_id, "price": price, "reason": "", **profile_snapshot()})


@app.post("/api/shop/buy-transition")
def api_shop_buy_transition():
    result = player_save.purchase_battle_entry_transition()
    if not result["ok"]:
        return jsonify({
            "ok": False,
            "reason": result["reason"],
            "price": player_save.BATTLE_ENTRY_TRANSITION_PRICE,
            **profile_snapshot(),
        }), 400
    return jsonify({
        "ok": True,
        "already": result["reason"] == "owned",
        "price": player_save.BATTLE_ENTRY_TRANSITION_PRICE,
        **profile_snapshot(),
    })


@app.post("/api/shop/buy-road-transition")
def api_shop_buy_road_transition():
    result = player_save.purchase_battle_entry_road()
    if not result["ok"]:
        return jsonify({
            "ok": False,
            "reason": result["reason"],
            "price": player_save.BATTLE_ENTRY_ROAD_PRICE,
            **profile_snapshot(),
        }), 400
    return jsonify({
        "ok": True,
        "already": result["reason"] == "owned",
        "price": player_save.BATTLE_ENTRY_ROAD_PRICE,
        **profile_snapshot(),
    })


@app.get("/api/tech/state")
def api_tech_state():
    """科技树完整状态：节点等级、加成、金币与本地化文案。"""
    language = request.args.get("lang", request.cookies.get("lang", "zh"))
    if language not in LOCALE_PACKAGES:
        language = "zh"
    return jsonify({"ok": True, **localized_tech_state(language)})


@app.post("/api/tech/upgrade")
def api_tech_upgrade():
    """升级一个科技节点；空参数/非法请求一律 400，不会 500。"""
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({"ok": False, "reason": "invalid", **profile_snapshot()}), 400
    node_id = str(body.get("node_id", "") or "").strip()
    if not node_id:
        return jsonify({"ok": False, "reason": "missing_id", **profile_snapshot()}), 400
    result = player_save.purchase_tech_upgrade(node_id)
    payload = {**profile_snapshot(), **result}
    payload["ok"] = result["ok"]
    return jsonify(payload), 200 if result["ok"] else 400


@app.post("/api/run/settle")
def api_run_settle():
    """结算一局肉鸽：阵亡与中途退出都会调用，同一 run_id 只发一次金币。"""
    body = request.get_json(silent=True) or {}
    run_id = str(body.get("run_id", "")).strip()[:64]
    if not run_id:
        return jsonify({"ok": False, "message": "缺少对局编号。", **profile_snapshot()}), 400
    wave = _safe_count(body.get("wave"))
    kills = _safe_count(body.get("kills"))
    result = player_save.settle_run(run_id, wave, kills)
    return jsonify({"ok": True, "wave": wave, "kills": kills, **result})


def _safe_count(value, limit=100000):
    try:
        number = int(value)
    except (TypeError, ValueError):
        return 0
    return max(0, min(limit, number))


@app.get("/codex")
def map_codex():
    """地图图鉴：把地图的地形、随机事件和实机布局摊开给玩家看。"""
    package = get_locale(request.args.get("lang", request.cookies.get("lang", "zh")))
    ui = package["ui"]
    maps = []
    for entry in codex_entries():
        maps.append(
            {
                "id": entry["id"],
                "name": ui.get(entry["name_key"], entry["name_key"]),
                "event": ui.get(entry["event_key"], entry["event_key"]),
                "terrain": ui.get(entry["terrain_key"], entry["terrain_key"]),
                "size": entry["size"],
                "buildings": entry["buildings"],
                "barriers": entry["barriers"],
                "preview": entry["preview"],
            }
        )
    return render_template("codex.html", maps=maps)


def public_player(player):
    # 准备阶段允许先占位再选英雄，这里兜底成免费英雄，避免快照炸掉
    hero = hero_by_id(player.get("hero_id") or DEFAULT_ROOM_HERO)
    effects = {
        name: max(0, round(expires_at - time.time(), 2))
        for name, expires_at in player["effects"].items()
        if expires_at > time.time()
    }
    return {
        "player_id": player["player_id"],
        "name": player["name"],
        "hero_id": hero["id"],
        "hero_name": hero["name"],
        "initial": hero["initial"],
        "accent": hero["accent"],
        "ready": bool(player.get("ready")),
        "x": player["x"],
        "y": player["y"],
        "hp": player["hp"],
        "max_hp": player["max_hp"],
        "shield": player.get("shield", 0) if effects.get("月影护盾", 0) > 0 else 0,
        "energy": player["energy"],
        "max_energy": player["max_energy"],
        "star_energy": player.get("star_energy", 0),
        "star_guard_charges": player.get("star_guard_charges", 0),
        "grapple_leap_charges": player.get(
            "grapple_leap_charges",
            next((skill.get("leap_charges", 5) for skill in hero["skills"]
                  if skill.get("action") == "grapple_leap"), 5),
        ),
        "effects": effects,
        "invulnerable": player["invulnerable_until"] > time.time() or (
            active_effect(player, "星环守护", time.time()) and player.get("star_guard_charges", 0) > 0
        ),
    }


def player_limits(hero_id):
    combat = hero_by_id(hero_id)["combat"]
    return combat["basic_range"], combat["basic_damage"]


def hero_damage_reduction(hero_id):
    return min(0.6, hero_by_id(hero_id)["stats"]["防御"] / 250)


def active_effect(player, name, now):
    return player["effects"].get(name, 0) > now


def expanded_skill(skill, tier):
    """按 tier_effects 展开技能数值，与前端 applyTierPatch 的 DSL 顺序一致。

    联机结算只看得到 skill_id / skill_tier；服务端不展开 patch 的话，
    2/3 阶配置写了也是摆设（前端有 applyTierPatch，服务端没有）。
    """
    values = dict(skill)
    for level in (2, 3):
        if level > tier:
            break
        patch = (skill.get("tier_effects") or {}).get(level, {}).get("patch") or {}
        for key, rule in patch.items():
            if not isinstance(rule, dict):
                continue
            current = values.get(key, rule.get("base", 0))
            if "set" in rule:
                values[key] = rule["set"]
            elif "scale" in rule:
                scaled = current * rule["scale"]
                values[key] = round(scaled, 2) if rule.get("round") is False else round(scaled)
            elif "add" in rule:
                values[key] = current + rule["add"]
    return values


def safe_coord(value, fallback, low=-3200.0, high=3200.0):
    """把客户端上报的坐标夹到地图范围内，非法值回落，避免服务端被脏数据带崩。"""
    try:
        return max(low, min(high, float(value)))
    except (TypeError, ValueError):
        return fallback


def grapple_leap_charges(player, skill, now):
    """服务端权威的 R 充能计数，返回 (剩余次数, 本次是否允许结算)。

    前端的充能是本地状态，服务端若只按 1 秒冷却放行，联机 1v1 里 R 可以无限连放。
    """
    max_charges = max(1, int(skill.get("leap_charges", 5)))
    recharge = max(0.1, float(skill.get("leap_recharge", 3)))
    if player.get("grapple_leap_max") != max_charges:
        player["grapple_leap_max"] = max_charges
        player["grapple_leap_charges"] = max_charges
        player["grapple_leap_timer"] = 0.0
        player["grapple_leap_tick_at"] = now
    charges = int(player.get("grapple_leap_charges", max_charges))
    timer = float(player.get("grapple_leap_timer", 0.0))
    last = float(player.get("grapple_leap_tick_at", now))
    # 与前端 advanceGrappleCharges 一致：充能未满才累加计时，满了就停表。
    if charges < max_charges:
        timer += max(0.0, now - last)
        while timer >= recharge and charges < max_charges:
            timer -= recharge
            charges += 1
        if charges >= max_charges:
            timer = 0.0
    else:
        timer = 0.0
    allowed = charges > 0
    if allowed:
        charges -= 1
    player["grapple_leap_charges"] = charges
    player["grapple_leap_timer"] = timer
    player["grapple_leap_tick_at"] = now
    return charges, allowed


def apply_player_attack(room, attacker, attack, now):
    # 只有 1V1 对抗房结算玩家攻击；协作肉鸽中的玩家永远是队友。
    if room.get("mode") != "duel" or room.get("status") != "playing":
        return
    if not isinstance(attack, dict):
        return
    attack_id = str(attack.get("id", ""))[:80]
    if not attack_id or attack_id in attacker["seen_attacks"]:
        return
    if attacker["hp"] <= 0:
        return
    attacker["seen_attacks"][attack_id] = now
    if len(attacker["seen_attacks"]) > 128:
        attacker["seen_attacks"] = {
            key: created for key, created in attacker["seen_attacks"].items()
            if now - created < 30
        }
    attacker["dash_casts"] = {
        key: expires_at for key, expires_at in attacker["dash_casts"].items()
        if expires_at > now
    }
    attack_kind = attack.get("kind")
    is_grapple_landing = attack_kind == "grapple_landing"
    dash_action = attack_kind in ("dash_start", "dash_hit", "grapple_landing")
    if (
        (
            active_effect(attacker, "眩晕", now)
            or (active_effect(attacker, "狂舞", now) and attack_kind != "basic")
            or (attacker["invulnerable_until"] > now and not dash_action)
        )
        and not is_grapple_landing
    ):
        return

    hero = hero_by_id(attacker["hero_id"])
    basic_range, basic_damage = player_limits(attacker["hero_id"])
    skill_id = str(attack.get("skill_id", ""))
    action = ""
    grapple_leap_allowed = True
    origin_x, origin_y = attacker["x"], attacker["y"]
    lifesteal_rate = 0
    star_empowered_attack = False
    skill_tier = max(1, min(3, _safe_count(attack.get("skill_tier"), 3)))
    if attack_kind == "dash_start":
        skill = next((item for item in hero["skills"] if item["id"] == skill_id), None)
        cast_id = str(attack.get("cast_id", ""))
        if attacker["hero_id"] != "tech" or skill_id != "tech-afterimage" or skill is None or not cast_id:
            return
        if attacker["skill_cooldowns"].get(skill_id, 0) > now or attacker["energy"] < skill["cost"]:
            return
        attacker["energy"] -= skill["cost"]
        attacker["skill_cooldowns"][skill_id] = now + skill["cooldown"]
        attacker["dash_casts"][cast_id] = now + 8
        attacker["invulnerable_until"] = max(attacker["invulnerable_until"], now + 2.5)
        return
    if attack_kind == "basic":
        if now - attacker["last_basic_attack"] < 0.5:
            return
        attacker["last_basic_attack"] = now
        attacker["energy"] = min(attacker["max_energy"], attacker["energy"] + 5)
        damage = basic_damage
        if active_effect(attacker, "强化普攻", now):
            damage = max(damage, 34)
            attacker["effects"].pop("强化普攻", None)
        effect = hero["combat"]["basic_effect"]
        effect_duration = hero["combat"]["basic_effect_turns"]
        attack_range = basic_range
        if attacker["hero_id"] == "star_messenger":
            star_energy = min(6, max(0, _safe_count(attacker.get("star_energy", 0), 6)))
            star_empowered_attack = star_energy >= 6
            attacker["star_energy"] = 0 if star_empowered_attack else min(6, star_energy + 1)
            if star_empowered_attack:
                effect = "眩晕"
                effect_duration = 1
    elif attack_kind in ("skill", "dash_hit", "grapple_landing"):
        skill = next((item for item in hero["skills"] if item["id"] == skill_id), None)
        if skill is None:
            return
        # 联机只上报 skill_tier，服务端自己展开 2/3 阶 patch（飞索超人靠 patch 取数值）。
        # 新英雄的 2/3 阶数值同样由服务端展开，不能只信前端上报的 skill_id。
        if str(skill.get("action", "")).startswith(
            ("grapple_", "blood_", "steel_", "mag_", "last_", "dualblade_")
        ):
            skill = expanded_skill(skill, skill_tier)
        is_dash_hit = attack_kind == "dash_hit"
        cast_id = str(attack.get("cast_id", ""))
        if is_grapple_landing:
            # 落地包：施法时已扣过能量/冷却，这里只按真实落点结算伤害与减速。
            if skill.get("action") != "grapple_leap":
                return
        elif is_dash_hit:
            if skill_id != "tech-afterimage" or attacker["dash_casts"].get(cast_id, 0) < now:
                return
            attacker["dash_casts"].pop(cast_id, None)
        else:
            cooldowns = attacker["skill_cooldowns"]
            if cooldowns.get(skill_id, 0) > now or attacker["energy"] < skill["cost"]:
                return
            if skill.get("action") == "grapple_leap":
                _, grapple_leap_allowed = grapple_leap_charges(attacker, skill, now)
            attacker["energy"] -= skill["cost"]
            cooldowns[skill_id] = now + skill["cooldown"]
        damage = skill["damage"]
        effect = skill.get("effect", "")
        action = skill.get("action", "")
        if action == "star_guard":
            attacker["effects"]["星环守护"] = max(
                attacker["effects"].get("星环守护", 0), now + skill.get("effect_turns", 3)
            )
            attacker["star_guard_charges"] = skill.get("guard_charges", 1) + (skill_tier >= 2)
            attacker["star_guard_reflect"] = (
                skill.get("guard_reflect_multiplier", 2) if skill_tier >= 3 else 0
            )
            return
        if skill.get("action") == "pipa_yangchun":
            lifesteal_rate = 0.2
        if skill.get("action") == "pipa_yangchun":
            effect_duration = 3
        elif skill.get("action") == "pipa_kinsnake":
            effect_duration = 2
        else:
            effect_duration = skill.get("effect_turns", 0) if skill.get("action") in (
                "moss_barkskin", "luna_phase", "empower_attack"
            ) else skill.get("effect_turns", 0) * 2
        attack_range = skill.get("dash_range", 0) * 2 if is_dash_hit else max(
            basic_range,
            skill.get("cast_range", 0) + skill.get("radius", 0),
            skill.get("dash_range", 0) + skill.get("radius", 0),
        )
        # ---- 3.0.0 新英雄：把单机数值映射到 duel 服务端权威结算 ----
        # duel 是 1V1，周期技能按首波 + 一次持续结算，避免服务端也跑一套计时器。
        if action == "blood_execute":
            cost = max(1, round(attacker["max_hp"] * (skill.get("self_hp_ratio") or 0.3)))
            attacker["hp"] = max(0, attacker["hp"] - cost)
            damage = round(attacker["max_hp"] * (skill.get("enemy_hp_ratio") or 0.5))
            effect = "眩晕"
            effect_duration = skill.get("stun_turns") or 1
            attack_range = 3000.0
            lifesteal_rate = 0
            if attacker["hp"] <= 0:
                room["winner_id"] = next(
                    (pid for pid in room["players"] if pid != attacker["player_id"]), ""
                )
                room["status"] = "finished"
        elif action == "blood_moon_rise":
            damage = (skill.get("damage") or 6) + (skill.get("wave_damage") or 10)
            attack_range = basic_range
            effect = "比例减速" + str(round((skill.get("slow_ratio") or 0.33) * 100))
            effect_duration = 1.5
            if (skill.get("root_hits") or 3) <= 2:
                effect = "禁锢"
                effect_duration = skill.get("root_duration") or 2.5
        elif action == "blood_scythe":
            damage = (
                (skill.get("damage") or 45) + (skill.get("impact_damage") or 12)
                + (skill.get("scythe_bonus_damage") or 0) * (skill.get("target_count") or 1)
            )
            effect = "眩晕"
            effect_duration = skill.get("effect_turns") or 1.5
            attacker["invulnerable_until"] = max(
                attacker["invulnerable_until"], now + (skill.get("invuln_duration") or 0.5)
            )
            attack_range = basic_range
        elif action == "steel_domain":
            damage = (skill.get("damage") or 5) * 4
            attack_range = skill.get("radius") or 200
            effect = "比例减速" + str(round((skill.get("enemy_slow_ratio") or 0.2) * 100))
            effect_duration = 1.2
            attacker["steel_reduction"] = skill.get("self_reduction") or 0.4
            attacker["steel_until"] = now + (skill.get("domain_duration") or 4)
            if skill_tier >= 3:
                damage += skill.get("end_burst_damage") or 0
        elif action == "mag_rail_charge":
            damage = skill.get("damage") or 42
            attack_range = max(basic_range, skill.get("dash_range") or 320)
            attacker["charge_reduction"] = skill.get("charge_reduction") or 0.5
            attacker["charge_until"] = now + 0.6
            attacker["shield"] = attacker.get("shield", 0) + round(
                attacker["max_hp"] * (skill.get("shield_ratio") or 0.1)
            )
            if skill_tier >= 3:
                damage += (skill.get("extra_hit_damage") or 0) + (skill.get("end_explosion_damage") or 0)
            else:
                effect = "眩晕"
                effect_duration = skill.get("stun_turns") or 0
        elif action == "dualblade_ult":
            damage = skill.get("damage") or 48
            effect = "眩晕"
            effect_duration = skill.get("effect_turns") or 1.5
            attack_range = (skill.get("dash_range") or 1000) + (skill.get("radius") or 120)
        elif action == "dualblade_rush":
            damage = skill.get("damage") or 42
            effect = "眩晕" if skill.get("stun_turns") else ""
            effect_duration = skill.get("stun_turns") or 0
            attack_range = max(
                basic_range,
                skill.get("dash_range") or 310,
                skill.get("final_range") or 0,
            ) + (skill.get("radius") or 110)
        elif action == "dualblade_wind":
            interval = max(0.05, skill.get("spin_interval") or 0.1)
            duration = skill.get("wind_duration") or 5
            damage = (skill.get("damage") or 9) * max(1, round(duration / interval))
            attack_range = skill.get("radius") or 145
            effect = ""
            effect_duration = 0
        elif action in ("ld_star_dream", "ld_night_prince", "ld_ultimate"):
            # 光暗双生：duel 服务端只做简化范围结算，持续形态由客户端呈现。
            damage = (skill.get("damage") or 12) * (3 if action == "ld_ultimate" else 1)
            attack_range = (skill.get("radius") or 300) * (2 if action == "ld_ultimate" else 1)
            effect = skill.get("effect", "")
            effect_duration = skill.get("effect_turns", 0)
        elif action == "last_stand":
            # 纯防御技能：服务端只写自身减伤与免控标记，不结算伤害。
            attacker["stand_reduction"] = skill.get("self_reduction") or 0.8
            attacker["stand_until"] = now + (skill.get("stand_duration") or 5)
            attacker["ally_reduction"] = skill.get("ally_reduction") or 0.5
            attacker["effects"]["最后防线"] = max(
                attacker["effects"].get("最后防线", 0), now + (skill.get("stand_duration") or 5)
            )
            return

        # ---- 飞索超人：把单机数值映射到服务端权威结算 ----
        if action.startswith("grapple_"):
            if action == "grapple_myriad":
                # 单机牵引范围 = radius × scale；眩晕按 effect_turns 秒，别被通用 *2 放大。
                damage = round(skill["damage"] * (skill.get("myriad_damage_scale") or 1))
                effect = skill.get("effect", "眩晕")
                effect_duration = skill.get("effect_turns", 1)
                attack_range = skill.get("radius", 400) * (skill.get("myriad_range_scale") or 2)
            elif action == "grapple_hook":
                # 沿途伤害 + 落点范围伤害合并结算；射程是飞索长度而不是普攻距离。
                damage = skill["damage"] + (skill.get("hook_flight_damage") or 0)
                effect = "眩晕"
                effect_duration = 1.0
                attack_range = skill.get("hook_range", 620)
            elif action == "grapple_leap":
                # 落地范围只看 radius，别被 200 的普攻距离撑大。
                attack_range = skill.get("radius", 150)
                effect = ""
                effect_duration = 0
        if is_grapple_landing:
            attack_range = max(1.0, safe_coord(attack.get("landing_radius"), attack_range, 1.0, 1000.0))
            origin_x = safe_coord(attack.get("landing_x"), attacker["x"], 0.0, 3200.0)
            origin_y = safe_coord(attack.get("landing_y"), attacker["y"], 0.0, 2400.0)
        if not is_dash_hit and skill.get("action") in ("moss_barkskin", "luna_phase", "empower_attack") and effect and effect_duration > 0:
            attacker["effects"][effect] = max(attacker["effects"].get(effect, 0), now + effect_duration)
            if skill.get("action") == "luna_phase":
                attacker["shield"] = max(attacker.get("shield", 0), skill.get("shield", 30))
        if action == "grapple_leap" and not grapple_leap_allowed:
            return
        if damage <= 0:
            return
    else:
        return

    # 血月死神的击杀成长写在这里，普攻与技能都能吃到累积吸血。
    if attacker["hero_id"] == "blood_reaper" and action != "blood_execute":
        # 立即执行明确禁止吸血，不能被这里的通用累积值覆盖。
        lifesteal_rate = min(1.0, attacker.get("lifesteal_rate", 0))

    target_ids = attack.get("target_ids", [])
    if not isinstance(target_ids, list):
        return
    target_ids = set(str(item) for item in target_ids)
    # 位移技能的通用派发只发空包（扣蓝进冷却），服务端按真实范围补全目标；
    # E 是方向型，方向只有前端知道，所以只补全 Q / R 这类半径型技能。
    if (
        action in ("grapple_myriad", "grapple_leap")
        and not target_ids
        and not active_effect(attacker, "狂舞", now)
    ):
        target_ids = {
            pid for pid, other in room["players"].items()
            if pid != attacker["player_id"] and other["hp"] > 0
            and (other["x"] - origin_x) ** 2 + (other["y"] - origin_y) ** 2 <= attack_range ** 2
        }
    if (
        action == "grapple_hook"
        and not is_grapple_landing
        and (skill.get("hook_global_stun") or 0) > 0
    ):
        # 2 阶：全图眩晕，无视距离与 target_ids；世界照常推进，只锁敌人行动。
        stun_until = now + float(skill["hook_global_stun"])
        for other in room["players"].values():
            if other["player_id"] == attacker["player_id"] or other["hp"] <= 0:
                continue
            other["effects"]["眩晕"] = max(other["effects"].get("眩晕", 0), stun_until)
    if action == "grapple_hook" and not is_grapple_landing:
        # 拉拽期间施法者无敌，时长按双方距离 / 飞行速度估算。
        opponents = [
            ((other["x"] - attacker["x"]) ** 2 + (other["y"] - attacker["y"]) ** 2) ** 0.5
            for other in room["players"].values()
            if other["player_id"] != attacker["player_id"] and other["hp"] > 0
        ]
        pull = max(0.12, min(min(opponents), skill.get("hook_range", 620)) /
                   (skill.get("hook_flight_speed") or 720)) if opponents else 0.12
        attacker["invulnerable_until"] = max(attacker["invulnerable_until"], now + pull)
    elif (
        action == "grapple_leap"
        and grapple_leap_allowed
        and not is_grapple_landing
    ):
        attacker["invulnerable_until"] = max(
            attacker["invulnerable_until"], now + (skill.get("leap_duration") or 1)
        )
    if active_effect(attacker, "狂舞", now):
        target_ids.intersection_update({attacker["player_id"]})
    else:
        target_ids.discard(attacker["player_id"])
    for target_id in target_ids:
        target = room["players"].get(target_id)
        if target is None or target["hp"] <= 0:
            continue
        if (target["x"] - origin_x) ** 2 + (target["y"] - origin_y) ** 2 > attack_range ** 2:
            continue
        if (
            target["hero_id"] == "star_messenger"
            and active_effect(target, "星环守护", now)
            and target.get("star_guard_charges", 0) > 0
        ):
            target["star_guard_charges"] -= 1
            target["star_energy"] = min(6, target.get("star_energy", 0) + 3)
            reflected = round(damage * target.get("star_guard_reflect", 0))
            if reflected > 0:
                attacker["hp"] = max(0, attacker["hp"] - reflected)
                if attacker["hp"] <= 0:
                    room["winner_id"] = target["player_id"]
                    room["status"] = "finished"
            continue
        if target["invulnerable_until"] > now:
            continue
        if not active_effect(target, "月影护盾", now):
            target["shield"] = 0
        damage_multiplier = (0.45 if active_effect(target, "荆棘护甲", now) else 1) * (
            1 - hero_damage_reduction(target["hero_id"])
        )
        # 3.0.0：临时减伤状态按乘算叠加，避免多技能互相覆盖。
        if target.get("steel_until", 0) > now:
            damage_multiplier *= 1 - target.get("steel_reduction", 0.4)
        if target.get("stand_until", 0) > now:
            damage_multiplier *= 1 - target.get("stand_reduction", 0.8)
        if target.get("charge_until", 0) > now:
            damage_multiplier *= 1 - target.get("charge_reduction", 0.5)
        if target["hero_id"] == "void_bastion":
            damage_multiplier *= 1 - min(10, target.get("armor_charges", 0)) * 0.01
        incoming_damage = max(1, round(damage * damage_multiplier))
        absorbed = min(target.get("shield", 0), incoming_damage)
        target["shield"] = max(0, target.get("shield", 0) - absorbed)
        health_damage = min(target["hp"], incoming_damage - absorbed)
        target["hp"] = max(0, target["hp"] - health_damage)
        if lifesteal_rate:
            attacker["hp"] = min(
                attacker["max_hp"],
                attacker["hp"] + int(health_damage * lifesteal_rate),
            )
        if effect and effect_duration > 0:
            target["effects"][effect] = max(
                target["effects"].get(effect, 0), now + effect_duration
            )
        if attack_kind == "basic" and attacker["hero_id"] == "star_messenger":
            if star_empowered_attack:
                target["effects"]["减速"] = max(target["effects"].get("减速", 0), now + 3)
            elif (target["x"] - attacker["x"]) ** 2 + (target["y"] - attacker["y"]) ** 2 < 150 ** 2:
                target["effects"]["减速"] = max(target["effects"].get("减速", 0), now + 0.5)
        if action == "grapple_leap" and (attack_kind == "skill" or is_grapple_landing):
            target["effects"]["减速"] = max(
                target["effects"].get("减速", 0), now + (skill.get("leap_slow_turns") or 2)
            )
        if attack_kind == "skill" and skill.get("action") == "star_cage":
            target["effects"]["星环禁锢"] = max(
                target["effects"].get("星环禁锢", 0), now + skill.get("cage_duration", 5)
            )
            if skill_tier >= 3:
                target["effects"]["星环减速"] = max(
                    target["effects"].get("星环减速", 0), now + skill.get("cage_tick_interval", 0.5)
                )
        if attack_kind == "skill" and skill.get("action") == "star_suppression":
            targets_count = len(target_ids)
            duration_scale = 2 if skill_tier >= 3 and targets_count == 1 else 1
            target["effects"]["眩晕"] = max(
                target["effects"].get("眩晕", 0), now + skill.get("effect_turns", 1) * duration_scale
            )
            target["effects"]["星之压抑减速"] = max(
                target["effects"].get("星之压抑减速", 0),
                now + skill.get("suppression_slow_duration", 3) * duration_scale,
            )
        if attack_kind == "skill" and skill.get("action") == "star_cage" and skill_tier >= 2:
            target["effects"]["眩晕"] = max(
                target["effects"].get("眩晕", 0), now + skill.get("cage_stun_duration", 0.5)
            )
        if attack_kind == "skill" and skill.get("action") == "star_cage" and skill_tier >= 3:
            target["effects"]["星环减速"] = max(
                target["effects"].get("星环减速", 0), now + skill.get("cage_tick_interval", 0.5)
            )
        thorns = hero_by_id(target["hero_id"])["combat"]["thorns_damage"]
        if thorns > 0 and active_effect(target, "荆棘护甲", now):
            attacker["hp"] = max(0, attacker["hp"] - thorns)
        # 零号壁垒·绝对装甲：受击充能，满 10 层时下一次受击换护盾。
        if target["hero_id"] == "void_bastion":
            stacks = min(10, target.get("armor_charges", 0))
            if stacks >= 10:
                target["shield"] = target.get("shield", 0) + round(target["max_hp"] * 0.15)
                target["armor_charges"] = 0
            else:
                target["armor_charges"] = stacks + 1
        if target["hp"] <= 0 and attacker["hp"] > 0:
            # 血月死神：每次击杀永久 +10 最大生命、+2% 吸血（上限 100%）。
            if attacker["hero_id"] == "blood_reaper":
                attacker["max_hp"] = attacker.get("max_hp", 100) + 10
                attacker["lifesteal_rate"] = min(1.0, attacker.get("lifesteal_rate", 0) + 0.02)
                attacker["hp"] = min(
                    attacker["max_hp"], attacker["hp"] + 10
                )
            room["winner_id"] = attacker["player_id"]
            room["status"] = "finished"


def advance_room_status(room, now=None):
    """推进准备阶段：全员就绪、或 30 秒读秒结束，就进入战斗。

    读秒超时也会开战，用的是玩家当前选的英雄（没改过就是占位的免费英雄），
    这样房主不会被一个挂机的人拖死。
    """
    now = time.time() if now is None else now
    if room["status"] != "preparing":
        return
    everyone_ready = bool(room["players"]) and all(
        player.get("ready") for player in room["players"].values()
    )
    expired = now >= room.get("prep_deadline", 0)
    if everyone_ready or expired:
        room["status"] = "playing"
        room.pop("prep_deadline", None)


def room_snapshot(room, now=None):
    now = time.time() if now is None else now
    advance_room_status(room, now)
    prep_remaining = 0
    if room["status"] == "preparing":
        prep_remaining = max(0, round(room.get("prep_deadline", now) - now, 1))
    return {
        "room_id": room["room_id"],
        "host_id": room["host_id"],
        "mode": room.get("mode", "rogue"),
        "status": room["status"],
        "winner_id": room.get("winner_id"),
        "prep_remaining": prep_remaining,
        "players": [public_player(player) for player in room["players"].values()],
        "capacity": 2 if room.get("mode") == "duel" else ROOM_CAPACITY,
    }


def find_room_player(room_id, player_id):
    room = ROOMS.get(room_id.upper())
    if room is None:
        return None, None
    return room, room["players"].get(player_id)


def demote_if_too_few(room):
    """准备阶段掉到 1 人时退回大厅，别让房主对着空气读秒。"""
    if room["status"] == "preparing" and len(room["players"]) < 2:
        room["status"] = "waiting"
        room.pop("prep_deadline", None)
        for player in room["players"].values():
            player["ready"] = False


def cleanup_rooms():
    now = time.time()
    for room_id, room in list(ROOMS.items()):
        for player_id, player in list(room["players"].items()):
            if now - player["last_seen"] > ROOM_PLAYER_TIMEOUT:
                room["players"].pop(player_id, None)
        if not room["players"]:
            ROOMS.pop(room_id, None)
            continue
        if room.get("mode") == "duel" and room["status"] == "playing" and len(room["players"]) == 1:
            room["winner_id"] = next(iter(room["players"]))
            room["status"] = "finished"
        if room["host_id"] not in room["players"]:
            room["host_id"] = next(iter(room["players"]))
        demote_if_too_few(room)


def resolve_room_hero(hero_id):
    """房间里的英雄：允许先留空（用占位免费英雄），写死的 id 必须存在且已解锁。"""
    candidate = str(hero_id or "").strip()
    if not candidate:
        return DEFAULT_ROOM_HERO, None
    if candidate not in {hero["id"] for hero in HEROES}:
        return None, "请选择有效英雄。"
    if candidate not in unlocked_hero_ids():
        return None, "该英雄尚未解锁，请先到商店购买。"
    return candidate, None


def error_response(message, status=400):
    return jsonify({"ok": False, "error": message}), status


def cleanup_multiplayer_hall(now=None):
    now = time.time() if now is None else now
    for player_id, player in list(MP_HALL_PLAYERS.items()):
        if now - player["last_seen"] > MP_HALL_TIMEOUT:
            MP_HALL_PLAYERS.pop(player_id, None)
    for invitation_id, invitation in list(MP_HALL_INVITATIONS.items()):
        if now >= invitation["expires_at"] or invitation["target_id"] not in MP_HALL_PLAYERS:
            MP_HALL_INVITATIONS.pop(invitation_id, None)


def multiplayer_hall_spawn(player_id):
    occupied = [
        (player["x"], player["y"])
        for player in MP_HALL_PLAYERS.values()
    ]
    points = [
        (x, y)
        for y in (90, 220, 350, 480, 610)
        for x in (100, 300, 500, 700, 900)
        if not (200 <= x <= 400 and 170 <= y <= 390)
        and not (620 <= x <= 810 and 170 <= y <= 390)
    ]
    offset = sum(player_id.encode("utf-8")) % len(points)
    points = points[offset:] + points[:offset]
    for x, y in points:
        if all((x - other_x) ** 2 + (y - other_y) ** 2 >= 90 ** 2 for other_x, other_y in occupied):
            return x, y
    for _ in range(128):
        x = 70 + secrets.randbelow(860)
        y = 70 + secrets.randbelow(560)
        near_venue = (200 <= x <= 400 or 620 <= x <= 810) and 170 <= y <= 390
        if not near_venue and all((x - other_x) ** 2 + (y - other_y) ** 2 >= 90 ** 2 for other_x, other_y in occupied):
            return x, y
    return 500, 350


@app.get("/multiplayer")
def multiplayer():
    profile = player_save.load()
    if not profile["username"]:
        return redirect(url_for("username_setup", next=request.full_path))
    return render_template(
        "multiplayer.html",
        heroes=localized_heroes(request.args.get("lang", request.cookies.get("lang", "zh"))),
        profile=profile_snapshot(),
    )


@app.route("/api/mp/hall", methods=["GET", "POST", "DELETE"])
def multiplayer_hall_presence():
    body = request.get_json(silent=True) or {}
    raw_player_id = body.get("player_id") if request.method == "POST" else request.args.get("player_id", "")
    player_id = str(raw_player_id or "").strip()
    if not player_id or len(player_id) > 100:
        return error_response("大厅身份无效。")

    with ROOMS_LOCK:
        now = time.time()
        cleanup_multiplayer_hall(now)
        if request.method == "DELETE":
            MP_HALL_PLAYERS.pop(player_id, None)
            for invitation_id, invitation in list(MP_HALL_INVITATIONS.items()):
                if invitation["target_id"] == player_id:
                    MP_HALL_INVITATIONS.pop(invitation_id, None)
            return jsonify({"ok": True})
        if request.method == "POST":
            name = player_save.load()["username"] or str(body.get("name", "")).strip()[:20]
            if not name:
                return error_response("请先设置用户名。")
            try:
                x = float(body.get("x"))
                y = float(body.get("y"))
            except (TypeError, ValueError):
                return error_response("大厅坐标无效。")
            if not (0 <= x <= 1000 and 0 <= y <= 700):
                return error_response("大厅坐标超出地图范围。")
            if player_id not in MP_HALL_PLAYERS:
                x, y = multiplayer_hall_spawn(player_id)
            MP_HALL_PLAYERS[player_id] = {"player_id": player_id, "name": name, "x": x, "y": y, "last_seen": now}
        elif player_id in MP_HALL_PLAYERS:
            MP_HALL_PLAYERS[player_id]["last_seen"] = now

        players = [
            {key: player[key] for key in ("player_id", "name", "x", "y")}
            for other_id, player in MP_HALL_PLAYERS.items()
            if other_id != player_id
        ]
        invitations = [
            {
                "invitation_id": invitation_id,
                "from_name": invitation["from_name"],
                "room_id": invitation["room_id"],
                "mode": invitation["mode"],
                "expires_at": invitation["expires_at"],
            }
            for invitation_id, invitation in MP_HALL_INVITATIONS.items()
            if invitation["target_id"] == player_id
        ]
        self_presence = MP_HALL_PLAYERS.get(player_id)
        self_snapshot = (
            {key: self_presence[key] for key in ("player_id", "name", "x", "y")}
            if self_presence else None
        )
    return jsonify({"ok": True, "players": players, "invitations": invitations, "self": self_snapshot})


@app.post("/api/mp/hall/invitations")
def create_multiplayer_hall_invitation():
    body = request.get_json(silent=True) or {}
    inviter_id = str(body.get("player_id", "")).strip()
    target_id = str(body.get("target_id", "")).strip()
    room_id = str(body.get("room_id", "")).strip().upper()
    mode = str(body.get("mode", "")).strip()
    if mode not in MP_ROOM_MODES:
        return error_response("请选择有效的联机模式。")
    with ROOMS_LOCK:
        cleanup_multiplayer_hall()
        inviter = MP_HALL_PLAYERS.get(inviter_id)
        target = MP_HALL_PLAYERS.get(target_id)
        room = ROOMS.get(room_id)
        if not inviter or not target or inviter_id == target_id:
            return error_response("玩家已离开大厅。", 404)
        if room is None or room.get("mode") != mode or room.get("host_hall_id") != inviter_id or room["status"] != "waiting":
            return error_response("邀请房间已关闭或无法加入。", 409)
        capacity = 2 if mode == "duel" else ROOM_CAPACITY
        if len(room["players"]) >= capacity:
            return error_response("房间人数已满。", 409)
        invitation_id = secrets.token_urlsafe(12)
        MP_HALL_INVITATIONS[invitation_id] = {
            "target_id": target_id,
            "from_name": inviter["name"],
            "room_id": room_id,
            "mode": mode,
            "expires_at": time.time() + MP_INVITATION_TIMEOUT,
        }
    return jsonify({"ok": True, "invitation_id": invitation_id})


@app.post("/api/mp/hall/invitations/<invitation_id>/dismiss")
def dismiss_multiplayer_hall_invitation(invitation_id):
    body = request.get_json(silent=True) or {}
    player_id = str(body.get("player_id", "")).strip()
    with ROOMS_LOCK:
        invitation = MP_HALL_INVITATIONS.get(invitation_id)
        if invitation and invitation["target_id"] == player_id:
            MP_HALL_INVITATIONS.pop(invitation_id, None)
    return jsonify({"ok": True})


@app.get("/api/server-info")
def server_info():
    port = int(request.environ.get("SERVER_PORT", "5000"))
    addresses = set()
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("192.0.2.1", 80))
            addresses.add(probe.getsockname()[0])
    except OSError:
        pass
    try:
        for address in socket.gethostbyname_ex(socket.gethostname())[2]:
            if not address.startswith("127."):
                addresses.add(address)
    except OSError:
        pass
    return jsonify({
        "ok": True,
        "port": port,
        "lan_urls": [f"http://{address}:{port}/multiplayer" for address in sorted(addresses)],
    })


@app.get("/api/mp/rooms")
def list_multiplayer_rooms():
    with ROOMS_LOCK:
        cleanup_rooms()
        rooms = [
            {
                "room_id": room["room_id"],
                "host_name": room["players"].get(room["host_id"], {}).get("name", "未知玩家"),
                "count": len(room["players"]),
                "capacity": ROOM_CAPACITY,
                "status": room["status"],
                "players": [player["name"] for player in room["players"].values()],
            }
            for room in ROOMS.values()
        ]
    return jsonify({"ok": True, "rooms": rooms})


@app.post("/api/mp/rooms")
def create_multiplayer_room():
    body = request.get_json(silent=True) or {}
    name = player_save.load()["username"] or str(body.get("name", "")).strip()[:20]
    if not name:
        return error_response("请先输入昵称。")
    hero_id, hero_error = resolve_room_hero(body.get("hero_id"))
    if hero_error:
        return error_response(hero_error)
    mode = str(body.get("mode") or "rogue").strip()
    if mode not in MP_ROOM_MODES:
        return error_response("请选择有效的联机模式。")
    hall_player_id = str(body.get("hall_player_id", "")).strip()
    with ROOMS_LOCK:
        cleanup_rooms()
        if hall_player_id and hall_player_id not in MP_HALL_PLAYERS:
            return error_response("大厅连接已失效，请重新进入大厅。", 409)
        room_id = secrets.token_hex(3).upper()
        player_id = secrets.token_urlsafe(18)
        player = {
            "player_id": player_id,
            "name": name,
            "hero_id": hero_id,
            "ready": False,
            "x": 300 if mode == "duel" else 1600,
            "y": 450 if mode == "duel" else 1200,
            "hp": 100,
            "max_hp": 100,
            "shield": 0,
            "energy": 100,
            "max_energy": 100,
            "effects": {},
            "invulnerable_until": 0,
            "last_basic_attack": 0,
            "skill_cooldowns": {},
            "dash_casts": {},
            "seen_attacks": {},
            "last_seen": time.time(),
        }
        room = {
            "room_id": room_id,
            "host_id": player_id,
            "mode": mode,
            "status": "waiting",
            "host_hall_id": hall_player_id,
            "players": {player_id: player},
        }
        ROOMS[room_id] = room
        snapshot = room_snapshot(room)
    return jsonify({"ok": True, "player_id": player_id, "room": snapshot})


@app.post("/api/mp/rooms/join")
def join_multiplayer_room():
    body = request.get_json(silent=True) or {}
    room_id = str(body.get("room_id", "")).strip().upper()
    name = player_save.load()["username"] or str(body.get("name", "")).strip()[:20]
    if not name:
        return error_response("请先输入昵称。")
    hero_id, hero_error = resolve_room_hero(body.get("hero_id"))
    if hero_error:
        return error_response(hero_error)
    mode = str(body.get("mode") or "rogue").strip()
    if mode not in MP_ROOM_MODES:
        return error_response("请选择有效的联机模式。")
    with ROOMS_LOCK:
        cleanup_rooms()
        room = ROOMS.get(room_id)
        if room is None:
            return error_response("房间不存在或已关闭。", 404)
        if room["status"] != "waiting":
            return error_response("该房间已经开始游戏。", 409)
        if room.get("mode", "rogue") != mode:
            return error_response("房间模式不匹配，请选择相同的联机模式。", 409)
        capacity = 2 if mode == "duel" else ROOM_CAPACITY
        if len(room["players"]) >= capacity:
            return error_response("房间人数已满。", 409)
        player_id = secrets.token_urlsafe(18)
        slot = len(room["players"])
        spawn_points = ([(300, 450), (1100, 450)] if mode == "duel" else
                        [(1600, 1200), (1650, 1200), (1600, 1250), (1650, 1250),
                        (1550, 1200), (1600, 1150), (1700, 1200), (1600, 1300)]
                        )
        x, y = spawn_points[slot % len(spawn_points)]
        room["players"][player_id] = {
            "player_id": player_id,
            "name": name,
            "hero_id": hero_id,
            "ready": False,
            "x": x,
            "y": y,
            "hp": 100,
            "max_hp": 100,
            "shield": 0,
            "energy": 100,
            "max_energy": 100,
            "effects": {},
            "invulnerable_until": 0,
            "last_basic_attack": 0,
            "skill_cooldowns": {},
            "dash_casts": {},
            "seen_attacks": {},
            "last_seen": time.time(),
        }
        snapshot = room_snapshot(room)
    return jsonify({"ok": True, "player_id": player_id, "room": snapshot})


@app.get("/api/mp/rooms/<room_id>")
def get_multiplayer_room(room_id):
    with ROOMS_LOCK:
        # 轮询即心跳：大厅里唯一持续动作就是轮询 GET。必须先把 pid 的在线时间刷掉再清理，
        # 否则等 31 秒的人会在 cleanup_rooms 里先被踢，touch 永远轮不到（真实事故：房主凭空消失）。
        room = ROOMS.get(room_id.upper())
        pid = request.args.get("pid", "").strip()
        if room is not None and pid:
            player = room["players"].get(pid)
            if player is not None:
                player["last_seen"] = time.time()
        cleanup_rooms()
        if room is None or room["room_id"] not in ROOMS:
            return error_response("房间不存在或已关闭。", 404)
        return jsonify({"ok": True, "room": room_snapshot(room)})


@app.post("/api/mp/rooms/<room_id>/start")
def start_multiplayer_room(room_id):
    body = request.get_json(silent=True) or {}
    with ROOMS_LOCK:
        cleanup_rooms()
        room, player = find_room_player(room_id, str(body.get("player_id", "")))
        if room is None or player is None:
            return error_response("你已离开房间，请重新加入。", 404)
        if room["host_id"] != player["player_id"]:
            return error_response("只有房主可以开始游戏。", 403)
        if len(room["players"]) < 2:
            return error_response("至少需要两名玩家才能开始。", 409)
        if room["status"] != "waiting":
            return error_response("房间已经在准备或进行中。", 409)
        # 进入 30 秒准备期：这段时间选英雄、点准备，全员就绪就提前开打
        room["status"] = "preparing"
        room["prep_deadline"] = time.time() + ROOM_PREP_SECONDS
        for member in room["players"].values():
            member["ready"] = False
        return jsonify({"ok": True, "room": room_snapshot(room)})


@app.post("/api/mp/rooms/<room_id>/hero")
def set_multiplayer_hero(room_id):
    """准备阶段换英雄：换完要重新点准备。"""
    body = request.get_json(silent=True) or {}
    player_id = str(body.get("player_id", ""))
    hero_id, hero_error = resolve_room_hero(body.get("hero_id"))
    if hero_error:
        return error_response(hero_error)
    with ROOMS_LOCK:
        cleanup_rooms()
        room, player = find_room_player(room_id, player_id)
        if room is None or player is None:
            return error_response("你已离开房间，请重新加入。", 404)
        if room["status"] == "playing":
            return error_response("战斗已经开始，无法更换英雄。", 409)
        player["hero_id"] = hero_id
        player["ready"] = False
        # 换英雄视为重新整备：血量与状态重置，不带伤开打
        player["hp"] = player["max_hp"]
        player["shield"] = 0
        player["effects"] = {}
        player["energy"] = player["max_energy"]
        return jsonify({"ok": True, "player_id": player_id, "room": room_snapshot(room)})


@app.post("/api/mp/rooms/<room_id>/ready")
def set_multiplayer_ready(room_id):
    body = request.get_json(silent=True) or {}
    player_id = str(body.get("player_id", ""))
    ready = bool(body.get("ready", True))
    with ROOMS_LOCK:
        cleanup_rooms()
        room, player = find_room_player(room_id, player_id)
        if room is None or player is None:
            return error_response("你已离开房间，请重新加入。", 404)
        if room["status"] == "waiting":
            return error_response("房主还没开始，暂时不需要准备。", 409)
        if room["status"] == "playing":
            return error_response("战斗已经开始。", 409)
        player["ready"] = ready
        player["last_seen"] = time.time()
        return jsonify({"ok": True, "player_id": player_id, "room": room_snapshot(room)})


@app.post("/api/mp/rooms/<room_id>/leave")
def leave_multiplayer_room(room_id):
    body = request.get_json(silent=True) or {}
    with ROOMS_LOCK:
        room, player = find_room_player(room_id, str(body.get("player_id", "")))
        if room is not None and player is not None:
            if room.get("mode") == "duel" and room["status"] == "playing" and len(room["players"]) == 2:
                room["winner_id"] = next(
                    member_id for member_id in room["players"] if member_id != player["player_id"]
                )
                room["status"] = "finished"
            room["players"].pop(player["player_id"], None)
            if not room["players"]:
                ROOMS.pop(room["room_id"], None)
            else:
                if room["host_id"] == player["player_id"]:
                    room["host_id"] = next(iter(room["players"]))
                demote_if_too_few(room)
        return jsonify({"ok": True})


@app.post("/api/mp/rooms/<room_id>/sync")
def sync_multiplayer_room(room_id):
    body = request.get_json(silent=True) or {}
    player_id = str(body.get("player_id", ""))
    try:
        x = float(body.get("x"))
        y = float(body.get("y"))
    except (TypeError, ValueError):
        return error_response("玩家坐标无效。")
    if not (0 <= x <= 3200 and 0 <= y <= 2400):
        return error_response("玩家坐标超出地图范围。")
    with ROOMS_LOCK:
        cleanup_rooms()
        room, player = find_room_player(room_id, player_id)
        if room is None or player is None:
            return error_response("房间已关闭或你已掉线。", 404)
        if room.get("mode") == "duel" and not (0 <= x <= 1400 and 0 <= y <= 900):
            return error_response("玩家坐标超出竞技场范围。")
        if room["status"] not in ("playing", "finished"):
            return error_response("房间尚未开始。", 409)
        now = time.time()
        player["last_seen"] = now
        if room["status"] == "playing":
            player["energy"] = min(player["max_energy"], player["energy"] + max(0, now - player.get("energy_updated_at", now)) * 1.5)
            player["energy_updated_at"] = now
            attacks = body.get("attacks", [])
            if isinstance(attacks, list):
                for attack in attacks[:16]:
                    apply_player_attack(room, player, attack, now)
                    if room["status"] != "playing":
                        break
            if (
                room["status"] == "playing"
                and player["hp"] > 0
                and not active_effect(player, "眩晕", now)
                and not active_effect(player, "禁锢", now)
                and not active_effect(player, "狂舞", now)
            ):
                player["x"] = x
                player["y"] = y
        others = [public_player(other) for other in room["players"].values() if other["player_id"] != player_id]
        return jsonify({
            "ok": True,
            "winner_id": room.get("winner_id"),
            "players": others,
            "self": public_player(player),
        })


@app.get("/battle")
def battle():
    # 剧情战斗：章节可绑定英雄并声明目标波次，胜负由前端按波次判定后回传
    story_context = None
    story_chapter_id = request.args.get("story", "").strip()
    story_node_id = request.args.get("node", "").strip()
    story_chapter = story_script.chapter_by_id(story_chapter_id) if story_chapter_id else None
    story_node = None
    if story_chapter:
        story_node = next(
            (node for node in story_chapter["nodes"] if node["id"] == story_node_id), None
        )

    selected_id = request.args.get("hero", "volt")
    training_mode = request.args.get("mode") == "training"
    if story_chapter and story_chapter.get("hero"): 
        # 英雄剧情固定用该英雄；剧情内借用角色，不检查解锁
        selected_id = story_chapter["hero"]
    elif not training_mode and selected_id not in unlocked_hero_ids():
        # 未解锁的英雄不允许直接开打，训练场例外：这里就是拿来试英雄的。
        return redirect(url_for("shop"))
    lang = request.args.get("lang", request.cookies.get("lang", "zh"))
    if story_chapter and story_node and story_node.get("type") == "battle":
        # 用本地化后的章节：波次数值来自 story_script.py，技能名/波次文案来自 locale
        localized_story = story_script.localized_chapter(story_chapter_id, lang, get_locale(lang))
        localized_node = next(
            (node for node in (localized_story or {}).get("nodes", []) if node["id"] == story_node_id),
            None,
        )
        battle_config = (localized_node or story_node).get("battle") or {}
        waves = battle_config.get("waves") or []
        target_waves = max(1, int(battle_config.get("target_waves", 1)))
        if waves:
            # 有结构化波次时以真实波次数量为准，避免配置与判定脱节
            target_waves = len(waves)
        story_context = {
            "chapter": story_chapter_id,
            "node": story_node_id,
            "target_waves": target_waves,
            "hero": story_chapter.get("hero"),
            "return_url": f"/story?chapter={story_chapter_id}&node={story_node_id}",
            "map_theme": battle_config.get("map_theme"),
            "waves": waves,
        }

    base_player = hero_by_id(selected_id)
    base_defense = base_player["stats"]["防御"]
    player = base_player
    enemy = next(hero for hero in HEROES if hero["id"] != player["id"])
    room_id = request.args.get("room", "").strip().upper()
    player_id = request.args.get("pid", "").strip()
    multiplayer_config = None
    game_mode = "training" if training_mode else ("duel" if request.args.get("mode") == "duel" else "rogue")
    # 击败技：只认白名单里的 id，非法值当空处理。
    requested_finisher = request.args.get("finisher", "").strip()
    finisher_id = requested_finisher if requested_finisher in FINISHERS else ""
    if room_id and player_id:
        with ROOMS_LOCK:
            preflight_room, preflight_player = find_room_player(room_id, player_id)
            if preflight_room is None or preflight_player is None or preflight_room["status"] not in ("playing", "finished"):
                return redirect(url_for("multiplayer"))
            game_mode = "duel" if preflight_room.get("mode") == "duel" else "rogue"
    is_story_battle = bool(story_node and story_node.get("type") == "battle")
    story_battle_config = (story_node.get("battle") or {}) if is_story_battle else {}
    resolved_map = story_script.resolve_battle_map(
        story_battle_config,
        story_battle=is_story_battle,
        game_mode=("rogue" if training_mode else game_mode),
        has_room=bool(room_id),
        chooser=secrets.choice,
    )
    map_theme = resolved_map["map_theme"]
    story_arena = resolved_map["arena"]
    if room_id and player_id:
        with ROOMS_LOCK:
            room, room_player = find_room_player(room_id, player_id)
            if room is None or room_player is None or room["status"] not in ("playing", "finished"):
                return redirect(url_for("multiplayer"))
            player = hero_by_id(room_player["hero_id"])
            base_defense = player["stats"]["防御"]
            game_mode = "duel" if room.get("mode") == "duel" else "rogue"
            if game_mode == "duel":
                room_player["x"] = 300 if room_player["player_id"] == room["host_id"] else 1100
                room_player["y"] = 450
            multiplayer_config = {
                "room_id": room_id,
                "player_id": player_id,
                "mode": game_mode,
                "x": room_player["x"],
                "y": room_player["y"],
                "hp": room_player["hp"],
                "max_hp": room_player["max_hp"],
                "shield": room_player.get("shield", 0),
                "energy": room_player["energy"],
                "max_energy": room_player["max_energy"],
            }
    player = next(hero for hero in localized_heroes(lang) if hero["id"] == player["id"])
    transition_map_keys = {
        "city": ("MAP_CITY", "MAP_EVENT_CITY"),
        "hospital": ("MAP_HOSPITAL", "MAP_EVENT_HOSPITAL"),
        "music": ("MAP_MUSIC", "MAP_EVENT_MUSIC"),
        "gym": ("MAP_GYM", "MAP_EVENT_GYM"),
        "airport": ("MAP_AIRPORT", "MAP_EVENT_AIRPORT"),
        "station": ("MAP_STATION", "MAP_EVENT_STATION"),
        "school": ("MAP_SCHOOL", "MAP_EVENT_SCHOOL"),
        "ancient_town": ("MAP_ANCIENT_TOWN", "MAP_EVENT_ANCIENT_TOWN"),
        "windy_valley": ("MAP_WINDY_VALLEY", "MAP_EVENT_WINDY_VALLEY"),
        "neon_beach": ("MAP_NEON_BEACH", "MAP_EVENT_NEON_BEACH"),
    }
    map_name_key, map_event_key = transition_map_keys[map_theme]
    if game_mode == "duel" and not multiplayer_config:
        map_event_key = "MAP_EVENT_DUEL"
    elif multiplayer_config:
        map_event_key = "MAP_EVENT_MULTIPLAYER"
    locale_ui = get_locale(lang)["ui"]
    localized = {hero["id"]: hero for hero in localized_heroes(lang)}
    # 联机对局（合作/对抗）统一不应用科技树加成，保证公平；单机、训练场与剧情照常生效
    tech_bonuses = {} if multiplayer_config else player_save.calculate_tech_bonuses()
    transition_map_name = locale_ui[map_name_key]
    transition_event = locale_ui[map_event_key]
    if multiplayer_config and multiplayer_config["mode"] == "duel":
        transition_event = locale_ui.get("MP_MODE_PVP_HINT", transition_event)
    if is_story_battle:
        # 剧情战斗不跑随机地图事件，别把该地图的事件文案挂到过场页上
        transition_event = locale_ui.get("STORY_BATTLE_EVENT", transition_event)
    if multiplayer_config and multiplayer_config["mode"] == "duel":
        story_arena = True
    if story_arena:
        transition_map_name = locale_ui.get("STORY_ARENA_MAP", transition_map_name)
    profile = player_save.load()
    return render_template(
        "battle.html",
        player=localized[player["id"]],
        enemy=localized[enemy["id"]],
        roster=hero_roster(lang),
        multiplayer=multiplayer_config,
        game_mode=game_mode,
        training_mode=training_mode,
        defense=base_defense,
        map_theme=map_theme,
        arena=story_arena,
        story_context=story_context,
        transition_map_name=transition_map_name,
        transition_event=transition_event,
        tech_bonuses=tech_bonuses,
        weapon_type=player["weapon_type"],
        weapon_types=list(WEAPON_TYPES),
        weapon_relations=WEAPON_RELATIONS,
        finisher_id=finisher_id,
        finisher=FINISHERS.get(finisher_id) or {},
        battle_entry_selected_effect=profile["battle_entry_selected_effect"],
        battle_entry_transition_enabled=profile["battle_entry_selected_effect"] == "circle",
        player_username=profile["username"] if game_mode == "rogue" and not multiplayer_config else "",
    )


if __name__ == "__main__":
    # 云部署：沙箱会把实际端口注入 PORT 环境变量；本地跑默认还是 5000
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", debug=False, port=port)
