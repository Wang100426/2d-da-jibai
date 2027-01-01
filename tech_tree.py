"""科技树（3.3.0 起取代旧装备系统）。

唯一数据源：分支、节点、等级上限、价格、前置与每级加成都定义在这里；
存档只保存 `{"tech_nodes": {node_id: level}}`，战斗加成一概由本模块按当前等级实时重算。

树结构（三阶，各自五系围成一圈 + 交会节点 + 核心）：
- 一阶：每系 3 个本位节点 基础(5 级) → 进阶(3 级) → 终极(1 级)，逐级解锁前置；
  相邻两系交会出 1 个交会节点（2 级）；五系终极节点全亮解锁核心「奇点核心」（全部科技加成 ×1.1）。
- 二阶：一阶奇点核心点亮后自动解锁。每系 1 个更强的分支节点（3 级），相邻两系满级交会出
  1 个二阶交会节点（2 级），五条二阶分支全满解锁「归一奇点」（二阶加成额外 ×1.25）。
- 三阶：二阶归一奇点点亮后自动解锁。每系 1 个终极分支节点（3 级），相邻两系满级交会出
  1 个三阶交会节点（2 级），五条三阶分支全满解锁「终焉奇点」（三阶加成额外 ×1.5）。
"""

from __future__ import annotations

import math

# 存档版本：5（装备系统）→ 6（科技树）
TECH_SAVE_VERSION = 6

# ---------------------------------------------------------------------------
# 分支 / 画布几何
# ---------------------------------------------------------------------------
# 五个分支按五边形顺时针排列：火力(上) → 战术(右上) → 机动(右下) → 能源(左下) → 装甲(左上)。
# angle 为屏幕坐标角度（度，0°=右，90°=下）。
TECH_BRANCHES = (
    {"id": "firepower", "color": "#ff6b6b", "angle": -90},
    {"id": "tactics", "color": "#ffd166", "angle": -18},
    {"id": "mobility", "color": "#5ff0a8", "angle": 54},
    {"id": "energy", "color": "#6ab8ff", "angle": 126},
    {"id": "armor", "color": "#c39bff", "angle": 198},
)
TECH_BRANCH_BY_ID = {branch["id"]: branch for branch in TECH_BRANCHES}

TECH_CANVAS = {"width": 1120, "height": 760, "cx": 560, "cy": 385}
TECH_TIER_RADIUS = {1: 340, 2: 244, 3: 148, 4: 204, 5: 0}

# ---------------------------------------------------------------------------
# 价格
# ---------------------------------------------------------------------------
TIER1_COSTS = (60, 100, 160, 270, 440)
TIER2_COSTS = (300, 540, 970)
TIER3_COST = 2400
JUNCTION_COSTS = (1200, 2000)
CORE_COST = 6000

# 二阶价格（更贵，也更强）
LAYER2_BRANCH_COSTS = (2400, 4000, 6800)
LAYER2_JUNCTION_COSTS = (5200, 8800)
LAYER2_CORE_COST = 15000

# 三阶价格（终局投入，最强）
LAYER3_BRANCH_COSTS = (9000, 15000, 25000)
LAYER3_JUNCTION_COSTS = (19000, 32000)
LAYER3_CORE_COST = 60000

# 核心节点：一阶核心作用于全部科技加成；二阶/三阶核心只放大本阶加成
CORE_NODE_ID = "singularity"
CORE_MULTIPLIER = 1.1
CORE2_NODE_ID = "asc_singularity"
CORE2_MULTIPLIER = 1.25
CORE3_NODE_ID = "ult_singularity"
CORE3_MULTIPLIER = 1.5

# 阶位定义：unlock=None 表示默认开放；否则需 (节点, 等级) 满足后自动解锁
TECH_LAYERS = (
    {"id": 1, "core_id": CORE_NODE_ID, "unlock": None, "color": "#49e6e0"},
    {"id": 2, "core_id": CORE2_NODE_ID, "unlock": (CORE_NODE_ID, 1), "color": "#ffe45c"},
    {"id": 3, "core_id": CORE3_NODE_ID, "unlock": (CORE2_NODE_ID, 1), "color": "#ff7a59"},
)
TECH_LAYER_IDS = tuple(layer["id"] for layer in TECH_LAYERS)

# 旧装备迁移退款（按品质）
LEGACY_EQUIPMENT_REFUND = {
    "common": 80,
    "uncommon": 120,
    "rare": 160,
    "epic": 200,
    "legendary": 240,
}
LEGACY_EQUIPMENT_SLOTS = ("weapon", "helmet", "armor", "boots", "accessory")

# 战斗侧认识的加成字段（与 frontend/map.ts 的 playerState 初始化一一对应）
BONUS_KEYS = (
    "attack",
    "max_hp",
    "speed",
    "max_energy",
    "attack_speed",
    "crit_chance",
    "damage_reduction",
    "dodge_chance",
    "energy_regen",
    "cooldown_reduction",
    "lifesteal",
    "damage_multiplier",
)


def _node(node_id, branch, tier, max_level, costs, per_level, reqs=(),
          junction=None, angle=None, layer=1, multiplier=None, scope=None):
    entry = {
        "id": node_id,
        "branch": branch,
        "tier": tier,
        "layer": layer,
        "max_level": max_level,
        "costs": list(costs),
        "per_level": dict(per_level),
        "reqs": [{"node": req_node, "level": req_level} for req_node, req_level in reqs],
        "junction": list(junction) if junction else None,
    }
    if angle is not None:
        entry["angle"] = angle
    if multiplier is not None:
        entry["multiplier"] = multiplier
        entry["scope"] = scope or "layer"
    return entry


# ---------------------------------------------------------------------------
# 科技树节点（顺序即详情/回退顺序；前置节点必须排在后面之前便于阅读）
# ---------------------------------------------------------------------------
TECH_NODES = (
    # ── 火力 firepower ────────────────────────────────────────────────
    _node("caliber", "firepower", 1, 5, TIER1_COSTS, {"attack": 3}),
    _node("crit_matrix", "firepower", 2, 3, TIER2_COSTS, {"crit_chance": 0.03}, [("caliber", 3)]),
    _node("overload", "firepower", 3, 1, (TIER3_COST,), {"damage_multiplier": 0.10},
          [("caliber", 5), ("crit_matrix", 3)]),
    # ── 装甲 armor ────────────────────────────────────────────────────
    _node("plating", "armor", 1, 5, TIER1_COSTS, {"max_hp": 20}),
    _node("reactive_armor", "armor", 2, 3, TIER2_COSTS, {"damage_reduction": 0.02}, [("plating", 3)]),
    _node("undying", "armor", 3, 1, (TIER3_COST,), {"max_hp": 50, "damage_reduction": 0.03},
          [("plating", 5), ("reactive_armor", 3)]),
    # ── 机动 mobility ─────────────────────────────────────────────────
    _node("thruster", "mobility", 1, 5, TIER1_COSTS, {"speed": 4}),
    _node("evade_field", "mobility", 2, 3, TIER2_COSTS, {"dodge_chance": 0.02}, [("thruster", 3)]),
    _node("phase_jump", "mobility", 3, 1, (TIER3_COST,), {"speed": 8, "dodge_chance": 0.03},
          [("thruster", 5), ("evade_field", 3)]),
    # ── 能源 energy ───────────────────────────────────────────────────
    _node("battery", "energy", 1, 5, TIER1_COSTS, {"max_energy": 12}),
    _node("regen_loop", "energy", 2, 3, TIER2_COSTS, {"energy_regen": 0.2}, [("battery", 3)]),
    _node("overclock", "energy", 3, 1, (TIER3_COST,), {"cooldown_reduction": 0.08},
          [("battery", 5), ("regen_loop", 3)]),
    # ── 战术 tactics ──────────────────────────────────────────────────
    _node("trigger", "tactics", 1, 5, TIER1_COSTS, {"attack_speed": 0.1}),
    _node("blood_loop", "tactics", 2, 3, TIER2_COSTS, {"lifesteal": 0.015}, [("trigger", 3)]),
    _node("combat_mastery", "tactics", 3, 1, (TIER3_COST,), {"attack_speed": 0.25, "lifesteal": 0.03},
          [("trigger", 5), ("blood_loop", 3)]),
    # ── 交会节点（相邻两系交会，各 2 级；需要两系的进阶节点满级）──────────
    _node("juggernaut", "junction", 4, 2, JUNCTION_COSTS,
          {"attack": 5, "max_hp": 30, "damage_reduction": 0.01},
          [("crit_matrix", 3), ("reactive_armor", 3)],
          junction=("armor", "firepower"), angle=234),
    _node("berserker", "junction", 4, 2, JUNCTION_COSTS,
          {"attack": 4, "attack_speed": 0.1, "crit_chance": 0.02},
          [("crit_matrix", 3), ("blood_loop", 3)],
          junction=("firepower", "tactics"), angle=-54),
    _node("predator", "junction", 4, 2, JUNCTION_COSTS,
          {"speed": 5, "lifesteal": 0.015, "attack_speed": 0.05},
          [("blood_loop", 3), ("evade_field", 3)],
          junction=("tactics", "mobility"), angle=18),
    _node("phase_reactor", "junction", 4, 2, JUNCTION_COSTS,
          {"speed": 5, "max_energy": 30, "cooldown_reduction": 0.025},
          [("evade_field", 3), ("regen_loop", 3)],
          junction=("mobility", "energy"), angle=90),
    _node("aegis", "junction", 4, 2, JUNCTION_COSTS,
          {"max_hp": 25, "damage_reduction": 0.015, "energy_regen": 0.15},
          [("regen_loop", 3), ("reactive_armor", 3)],
          junction=("energy", "armor"), angle=162),
    # ── 核心：五系终极节点全部点亮后解锁 ─────────────────────────────────
    _node(CORE_NODE_ID, "core", 5, 1, (CORE_COST,), {},
          [("overload", 1), ("undying", 1), ("phase_jump", 1), ("overclock", 1), ("combat_mastery", 1)],
          layer=1, multiplier=CORE_MULTIPLIER, scope="all"),
    # ══ 二阶（一阶奇点核心点亮后自动解锁；更强的分支 / 交会 / 核心）══════════
    # ── 二阶分支（各 3 级，前置一阶奇点核心）─────────────────────────────
    _node("asc_firepower", "firepower", 1, 3, LAYER2_BRANCH_COSTS,
          {"attack": 10, "crit_chance": 0.04}, [(CORE_NODE_ID, 1)], layer=2),
    _node("asc_armor", "armor", 1, 3, LAYER2_BRANCH_COSTS,
          {"max_hp": 130, "damage_reduction": 0.025}, [(CORE_NODE_ID, 1)], layer=2),
    _node("asc_mobility", "mobility", 1, 3, LAYER2_BRANCH_COSTS,
          {"speed": 14, "dodge_chance": 0.03}, [(CORE_NODE_ID, 1)], layer=2),
    _node("asc_energy", "energy", 1, 3, LAYER2_BRANCH_COSTS,
          {"max_energy": 55, "energy_regen": 0.45, "cooldown_reduction": 0.03},
          [(CORE_NODE_ID, 1)], layer=2),
    _node("asc_tactics", "tactics", 1, 3, LAYER2_BRANCH_COSTS,
          {"attack": 4, "attack_speed": 0.05, "lifesteal": 0.03},
          [(CORE_NODE_ID, 1)], layer=2),
    # ── 二阶交会节点（相邻两系二阶分支满级；各 2 级）─────────────────────
    _node("asc_juggernaut", "junction", 4, 2, LAYER2_JUNCTION_COSTS,
          {"attack": 12, "max_hp": 90, "damage_reduction": 0.02},
          [("asc_firepower", 3), ("asc_armor", 3)],
          junction=("armor", "firepower"), angle=234, layer=2),
    _node("asc_berserker", "junction", 4, 2, LAYER2_JUNCTION_COSTS,
          {"attack": 10, "attack_speed": 0.02, "crit_chance": 0.03},
          [("asc_firepower", 3), ("asc_tactics", 3)],
          junction=("firepower", "tactics"), angle=-54, layer=2),
    _node("asc_predator", "junction", 4, 2, LAYER2_JUNCTION_COSTS,
          {"speed": 12, "lifesteal": 0.03, "attack_speed": 0.02},
          [("asc_tactics", 3), ("asc_mobility", 3)],
          junction=("tactics", "mobility"), angle=18, layer=2),
    _node("asc_phase_reactor", "junction", 4, 2, LAYER2_JUNCTION_COSTS,
          {"speed": 12, "max_energy": 65, "cooldown_reduction": 0.025},
          [("asc_mobility", 3), ("asc_energy", 3)],
          junction=("mobility", "energy"), angle=90, layer=2),
    _node("asc_aegis", "junction", 4, 2, LAYER2_JUNCTION_COSTS,
          {"max_hp": 90, "damage_reduction": 0.02, "energy_regen": 0.4},
          [("asc_energy", 3), ("asc_armor", 3)],
          junction=("energy", "armor"), angle=162, layer=2),
    # ── 二阶核心：五条二阶分支全满后解锁 ─────────────────────────────────
    _node(CORE2_NODE_ID, "core", 5, 1, (LAYER2_CORE_COST,), {},
          [("asc_firepower", 3), ("asc_armor", 3), ("asc_mobility", 3),
           ("asc_energy", 3), ("asc_tactics", 3)],
          layer=2, multiplier=CORE2_MULTIPLIER, scope="layer"),
    # ══ 三阶（二阶归一奇点点亮后自动解锁；终极分支 / 交会 / 终焉奇点）══════════
    # ── 三阶分支（各 3 级，前置二阶归一奇点）──────────────────────────────
    _node("ult_firepower", "firepower", 1, 3, LAYER3_BRANCH_COSTS,
          {"attack": 22, "crit_chance": 0.05, "damage_multiplier": 0.02},
          [(CORE2_NODE_ID, 1)], layer=3),
    _node("ult_armor", "armor", 1, 3, LAYER3_BRANCH_COSTS,
          {"max_hp": 280, "damage_reduction": 0.02},
          [(CORE2_NODE_ID, 1)], layer=3),
    _node("ult_mobility", "mobility", 1, 3, LAYER3_BRANCH_COSTS,
          {"speed": 26, "dodge_chance": 0.04},
          [(CORE2_NODE_ID, 1)], layer=3),
    _node("ult_energy", "energy", 1, 3, LAYER3_BRANCH_COSTS,
          {"max_energy": 120, "energy_regen": 0.9, "cooldown_reduction": 0.015},
          [(CORE2_NODE_ID, 1)], layer=3),
    _node("ult_tactics", "tactics", 1, 3, LAYER3_BRANCH_COSTS,
          {"attack": 10, "lifesteal": 0.025, "damage_multiplier": 0.015},
          [(CORE2_NODE_ID, 1)], layer=3),
    # ── 三阶交会节点（相邻两系三阶分支满级；各 2 级）─────────────────────
    _node("ult_juggernaut", "junction", 4, 2, LAYER3_JUNCTION_COSTS,
          {"attack": 28, "max_hp": 220, "damage_reduction": 0.02, "damage_multiplier": 0.02},
          [("ult_firepower", 3), ("ult_armor", 3)],
          junction=("armor", "firepower"), angle=234, layer=3),
    _node("ult_berserker", "junction", 4, 2, LAYER3_JUNCTION_COSTS,
          {"attack": 22, "crit_chance": 0.03, "damage_multiplier": 0.03},
          [("ult_firepower", 3), ("ult_tactics", 3)],
          junction=("firepower", "tactics"), angle=-54, layer=3),
    _node("ult_predator", "junction", 4, 2, LAYER3_JUNCTION_COSTS,
          {"speed": 24, "lifesteal": 0.03, "damage_multiplier": 0.025},
          [("ult_tactics", 3), ("ult_mobility", 3)],
          junction=("tactics", "mobility"), angle=18, layer=3),
    _node("ult_phase_reactor", "junction", 4, 2, LAYER3_JUNCTION_COSTS,
          {"speed": 24, "max_energy": 150, "cooldown_reduction": 0.015},
          [("ult_mobility", 3), ("ult_energy", 3)],
          junction=("mobility", "energy"), angle=90, layer=3),
    _node("ult_aegis", "junction", 4, 2, LAYER3_JUNCTION_COSTS,
          {"max_hp": 220, "damage_reduction": 0.02, "energy_regen": 0.9, "lifesteal": 0.01},
          [("ult_energy", 3), ("ult_armor", 3)],
          junction=("energy", "armor"), angle=162, layer=3),
    # ── 三阶核心：五条三阶分支全满后解锁 ─────────────────────────────────
    _node(CORE3_NODE_ID, "core", 5, 1, (LAYER3_CORE_COST,), {},
          [("ult_firepower", 3), ("ult_armor", 3), ("ult_mobility", 3),
           ("ult_energy", 3), ("ult_tactics", 3)],
          layer=3, multiplier=CORE3_MULTIPLIER, scope="layer"),
)
TECH_NODE_BY_ID = {node["id"]: node for node in TECH_NODES}
TECH_CORE_SPECIAL = "core_multiplier"


def node_layer(node: dict) -> int:
    """节点所属阶位（1 / 2 / 3）。"""
    return int(node.get("layer", 1))


def layer_unlocked(layer_id: int, levels) -> bool:
    """阶位是否已解锁：一阶默认开放；二阶需一阶奇点核心；三阶需二阶归一奇点点亮。"""
    layer = next((entry for entry in TECH_LAYERS if entry["id"] == layer_id), None)
    if layer is None:
        return False
    unlock = layer.get("unlock")
    if not unlock:
        return True
    node_id, need_level = unlock
    normalized = normalize_levels(levels)
    return normalized.get(node_id, 0) >= need_level


def node_position(node: dict) -> tuple[float, float]:
    """节点在科技树画布上的坐标（与 TECH_CANVAS 一致）。"""
    if node["tier"] == 5:
        return (float(TECH_CANVAS["cx"]), float(TECH_CANVAS["cy"]))
    angle = node.get("angle")
    if angle is None:
        angle = TECH_BRANCH_BY_ID[node["branch"]]["angle"]
    radians = math.radians(angle)
    radius = TECH_TIER_RADIUS[node["tier"]]
    x = TECH_CANVAS["cx"] + radius * math.cos(radians)
    y = TECH_CANVAS["cy"] + radius * math.sin(radians)
    return (round(x, 1), round(y, 1))


# ---------------------------------------------------------------------------
# 存档读写辅助
# ---------------------------------------------------------------------------
def normalize_levels(raw) -> dict:
    """把任意输入整理成合法的 {node_id: level}：未知节点丢弃，等级夹取到 0..max。"""
    levels = {}
    if not isinstance(raw, dict):
        return levels
    for node_id, node in TECH_NODE_BY_ID.items():
        value = raw.get(node_id)
        if isinstance(value, bool) or value is None:
            continue
        if isinstance(value, (int, float)) and value == int(value):
            level = int(value)
        elif isinstance(value, str) and value.strip().lstrip("-").isdigit():
            level = int(value.strip())
        else:
            continue
        level = max(0, min(node["max_level"], level))
        if level > 0:
            levels[node_id] = level
    return levels


def legacy_equipment_refund(inventory) -> int:
    """旧装备存档迁移：按品质退还金币（每件固定价）。"""
    if not isinstance(inventory, list):
        return 0
    total = 0
    for item in inventory:
        if not isinstance(item, dict):
            continue
        if item.get("slot") not in LEGACY_EQUIPMENT_SLOTS:
            continue
        refund = LEGACY_EQUIPMENT_REFUND.get(str(item.get("quality", "")))
        if refund:
            total += refund
    return total


def missing_requirements(node: dict, levels: dict) -> list:
    """返回未满足的前置列表：[(node_id, need_level, have_level), ...]。"""
    missing = []
    for req in node["reqs"]:
        have = levels.get(req["node"], 0)
        if have < req["level"]:
            missing.append((req["node"], req["level"], have))
    return missing


def requirements_met(node: dict, levels: dict) -> bool:
    return not missing_requirements(node, levels)


def upgrade_cost(node: dict, current_level: int):
    """当前等级升到下一级的价格；已满级返回 None。"""
    if current_level >= node["max_level"]:
        return None
    return node["costs"][current_level]


def calculate_bonuses(levels) -> dict:
    """按当前等级计算战斗加成（只返回非零项）。

    一阶核心（scope=all）放大全部科技加成；二阶/三阶核心（scope=layer）只放大本阶加成。
    """
    normalized = normalize_levels(levels)
    layer_totals = {layer_id: {key: 0.0 for key in BONUS_KEYS} for layer_id in TECH_LAYER_IDS}
    for node_id, level in normalized.items():
        node = TECH_NODE_BY_ID.get(node_id)
        if not node or level <= 0:
            continue
        bucket = layer_totals.setdefault(node_layer(node), {key: 0.0 for key in BONUS_KEYS})
        for key, per_level in node["per_level"].items():
            bucket[key] = bucket.get(key, 0.0) + per_level * level
    global_multiplier = 1.0
    for layer in TECH_LAYERS:
        core = TECH_NODE_BY_ID.get(layer["core_id"])
        if core and core.get("scope") == "all" and normalized.get(core["id"], 0) >= 1:
            global_multiplier *= core.get("multiplier", 1.0)
    totals = {key: 0.0 for key in BONUS_KEYS}
    for layer in TECH_LAYERS:
        bucket = layer_totals.get(layer["id"], {})
        multiplier = global_multiplier
        core = TECH_NODE_BY_ID.get(layer["core_id"])
        if core and core.get("scope") == "layer" and normalized.get(core["id"], 0) >= 1:
            multiplier *= core.get("multiplier", 1.0)
        for key, value in bucket.items():
            totals[key] = totals.get(key, 0.0) + value * multiplier
    return {
        key: round(value, 6)
        for key, value in totals.items()
        if abs(value) > 1e-9
    }
