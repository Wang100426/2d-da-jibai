"""科技树系统回归测试：树结构、交会节点、前置/价格/等级、存档自动迁移、接口与战斗注入。

跑法：python -m unittest discover -s tests -p test_tech_tree.py
（需要 Flask；仓库自带 .venv-packaging 可直接用）
"""

import copy
import json
import math
import os
import re
import tempfile
import unittest
from unittest.mock import patch

import app as game
import player_save
import tech_tree


class TechTreeDataTests(unittest.TestCase):
    def test_tree_structure_and_prerequisites(self):
        # 一阶：5 系 × 3 个本位节点 + 5 个交会节点 + 1 个核心 = 21
        # 二阶：5 个分支节点 + 5 个交会节点 + 1 个核心 = 11
        # 三阶：5 个分支节点 + 5 个交会节点 + 1 个核心 = 11；共 43
        self.assertEqual(len(tech_tree.TECH_BRANCHES), 5)
        self.assertEqual(len(tech_tree.TECH_NODES), 43)
        for branch in tech_tree.TECH_BRANCHES:
            branch_nodes = [
                node for node in tech_tree.TECH_NODES
                if node["branch"] == branch["id"] and node["layer"] == 1
            ]
            self.assertEqual([node["tier"] for node in branch_nodes], [1, 2, 3])
            layer2_nodes = [
                node for node in tech_tree.TECH_NODES
                if node["branch"] == branch["id"] and node["layer"] == 2
            ]
            self.assertEqual(len(layer2_nodes), 1)
            self.assertEqual(layer2_nodes[0]["max_level"], 3)
            self.assertEqual([r["node"] for r in layer2_nodes[0]["reqs"]], [tech_tree.CORE_NODE_ID])
        junctions = [node for node in tech_tree.TECH_NODES if node["tier"] == 4 and node["layer"] == 1]
        self.assertEqual(len(junctions), 5)
        for node in junctions:
            self.assertEqual(len(set(node["junction"])), 2)
            self.assertEqual(len(node["reqs"]), 2)
            for req in node["reqs"]:
                req_node = tech_tree.TECH_NODE_BY_ID[req["node"]]
                self.assertEqual(req_node["tier"], 2)
                self.assertEqual(req["level"], req_node["max_level"])
            branch_ids = {branch["id"] for branch in tech_tree.TECH_BRANCHES}
            for branch_id in node["junction"]:
                self.assertIn(branch_id, branch_ids)
        # 火力 + 装甲 交会节点存在（重装火力：能打能抗）
        juggernaut = tech_tree.TECH_NODE_BY_ID["juggernaut"]
        self.assertEqual(set(juggernaut["junction"]), {"armor", "firepower"})
        for key in ("attack", "max_hp", "damage_reduction"):
            self.assertIn(key, juggernaut["per_level"])
        # 每个 tier2 恰好参与两个交会节点
        tier2 = [node["id"] for node in tech_tree.TECH_NODES if node["tier"] == 2]
        for node_id in tier2:
            count = sum(1 for node in junctions if any(req["node"] == node_id for req in node["reqs"]))
            self.assertEqual(count, 2, node_id)
        # 核心前置：五系 tier3 各 1 级
        core = tech_tree.TECH_NODE_BY_ID[tech_tree.CORE_NODE_ID]
        self.assertEqual(len(core["reqs"]), 5)
        self.assertTrue(all(tech_tree.TECH_NODE_BY_ID[r["node"]]["tier"] == 3 for r in core["reqs"]))
        # 全部前置节点存在；价格表长度与等级上限一致且严格递增
        for node in tech_tree.TECH_NODES:
            for req in node["reqs"]:
                self.assertIn(req["node"], tech_tree.TECH_NODE_BY_ID)
            self.assertEqual(len(node["costs"]), node["max_level"])
            self.assertEqual(node["costs"], sorted(node["costs"]))
        # 相邻两系交会：每个交会节点的两条分支在五边形上相邻
        order = ["firepower", "tactics", "mobility", "energy", "armor"]
        for node in junctions:
            a, b = node["junction"]
            i, j = order.index(a), order.index(b)
            self.assertIn((j - i) % 5, (1, 4), f"{node['id']} 不是相邻两系交会")

        # 二阶：5 个分支节点 + 5 个交会节点 + 1 个归一奇点
        layer2 = [node for node in tech_tree.TECH_NODES if node["layer"] == 2]
        self.assertEqual(len(layer2), 11)
        asc_junctions = [node for node in layer2 if node["tier"] == 4]
        self.assertEqual(len(asc_junctions), 5)
        for node in asc_junctions:
            self.assertEqual(len(set(node["junction"])), 2)
            self.assertEqual(len(node["reqs"]), 2)
            self.assertEqual(node["max_level"], 2)
            for req in node["reqs"]:
                req_node = tech_tree.TECH_NODE_BY_ID[req["node"]]
                self.assertEqual(req_node["layer"], 2)
                self.assertEqual(req_node["tier"], 1)
                self.assertEqual(req["level"], req_node["max_level"])
        asc_core = tech_tree.TECH_NODE_BY_ID[tech_tree.CORE2_NODE_ID]
        self.assertEqual(asc_core["layer"], 2)
        self.assertEqual(len(asc_core["reqs"]), 5)
        self.assertTrue(all(tech_tree.TECH_NODE_BY_ID[r["node"]]["layer"] == 2 for r in asc_core["reqs"]))
        self.assertEqual(asc_core["multiplier"], tech_tree.CORE2_MULTIPLIER)
        self.assertEqual(asc_core["scope"], "layer")
        self.assertEqual(tech_tree.TECH_NODE_BY_ID[tech_tree.CORE_NODE_ID]["scope"], "all")

        # 三阶：5 个分支节点 + 5 个交会节点 + 1 个终焉奇点，门槛是二阶归一奇点
        layer3 = [node for node in tech_tree.TECH_NODES if node["layer"] == 3]
        self.assertEqual(len(layer3), 11)
        for branch in tech_tree.TECH_BRANCHES:
            layer3_nodes = [node for node in layer3 if node["branch"] == branch["id"]]
            self.assertEqual(len(layer3_nodes), 1, branch["id"])
            self.assertEqual(layer3_nodes[0]["max_level"], 3)
            self.assertEqual(layer3_nodes[0]["tier"], 1)
            self.assertEqual([r["node"] for r in layer3_nodes[0]["reqs"]], [tech_tree.CORE2_NODE_ID])
        ult_junctions = [node for node in layer3 if node["tier"] == 4]
        self.assertEqual(len(ult_junctions), 5)
        for node in ult_junctions:
            self.assertEqual(len(set(node["junction"])), 2)
            self.assertEqual(len(node["reqs"]), 2)
            self.assertEqual(node["max_level"], 2)
            for req in node["reqs"]:
                req_node = tech_tree.TECH_NODE_BY_ID[req["node"]]
                self.assertEqual(req_node["layer"], 3)
                self.assertEqual(req_node["tier"], 1)
                self.assertEqual(req["level"], req_node["max_level"])
            a, b = node["junction"]
            self.assertIn((order.index(b) - order.index(a)) % 5, (1, 4), f"{node['id']} 不是相邻两系交会")
        ult_core = tech_tree.TECH_NODE_BY_ID[tech_tree.CORE3_NODE_ID]
        self.assertEqual(ult_core["layer"], 3)
        self.assertEqual(ult_core["tier"], 5)
        self.assertEqual(len(ult_core["reqs"]), 5)
        self.assertTrue(all(tech_tree.TECH_NODE_BY_ID[r["node"]]["layer"] == 3 for r in ult_core["reqs"]))
        self.assertEqual(ult_core["multiplier"], tech_tree.CORE3_MULTIPLIER)
        self.assertEqual(ult_core["scope"], "layer")
        # 每阶的节点 ID 互不相同
        self.assertEqual(len({node["id"] for node in tech_tree.TECH_NODES}), 43)

        # 阶位解锁：一阶默认开，二阶需一阶奇点核心点亮，三阶需二阶归一奇点点亮
        self.assertTrue(tech_tree.layer_unlocked(1, {}))
        self.assertFalse(tech_tree.layer_unlocked(2, {}))
        self.assertFalse(tech_tree.layer_unlocked(2, {tech_tree.CORE_NODE_ID: 0}))
        self.assertTrue(tech_tree.layer_unlocked(2, {tech_tree.CORE_NODE_ID: 1}))
        self.assertFalse(tech_tree.layer_unlocked(3, {}))
        self.assertFalse(tech_tree.layer_unlocked(3, {tech_tree.CORE_NODE_ID: 1}))
        self.assertFalse(tech_tree.layer_unlocked(3, {tech_tree.CORE2_NODE_ID: 0}))
        self.assertTrue(tech_tree.layer_unlocked(3, {tech_tree.CORE2_NODE_ID: 1}))
        self.assertFalse(tech_tree.layer_unlocked(99, {tech_tree.CORE2_NODE_ID: 1}))

    def test_positions_inside_canvas_without_overlap(self):
        positions = {node["id"]: tech_tree.node_position(node) for node in tech_tree.TECH_NODES}
        canvas = tech_tree.TECH_CANVAS
        for node_id, (x, y) in positions.items():
            self.assertGreaterEqual(x, 60, node_id)
            self.assertLessEqual(x, canvas["width"] - 60, node_id)
            self.assertGreaterEqual(y, 40, node_id)
            self.assertLessEqual(y, canvas["height"] - 40, node_id)
        # 两阶分别渲染在各自画布上，只检查同阶节点不重叠
        for layer in (1, 2, 3):
            ids = [node["id"] for node in tech_tree.TECH_NODES if node["layer"] == layer]
            for i in range(len(ids)):
                for j in range(i + 1, len(ids)):
                    x1, y1 = positions[ids[i]]
                    x2, y2 = positions[ids[j]]
                    distance = math.hypot(x1 - x2, y1 - y2)
                    self.assertGreaterEqual(distance, 90, f"{ids[i]} 与 {ids[j]} 距离 {distance:.1f} 过近")

    def test_bonus_calculation(self):
        self.assertEqual(tech_tree.calculate_bonuses({}), {})
        self.assertEqual(tech_tree.calculate_bonuses(None), {})
        self.assertEqual(tech_tree.calculate_bonuses({"caliber": 5})["attack"], 15)
        # 非法等级夹取与未知节点丢弃
        levels = tech_tree.normalize_levels({"caliber": 99, "crit_matrix": -3, "hack": 5, "overload": "1", "battery": True})
        self.assertEqual(levels, {"caliber": 5, "overload": 1})
        # 交会节点多属性叠加
        bonuses = tech_tree.calculate_bonuses({"juggernaut": 2})
        self.assertAlmostEqual(bonuses["attack"], 10)
        self.assertAlmostEqual(bonuses["max_hp"], 60)
        self.assertAlmostEqual(bonuses["damage_reduction"], 0.02)
        # 核心：全部加成 ×1.1
        base_levels = {
            "caliber": 5, "plating": 5, "thruster": 5, "battery": 5, "trigger": 5,
            "crit_matrix": 3, "reactive_armor": 3, "evade_field": 3, "regen_loop": 3, "blood_loop": 3,
            "overload": 1, "undying": 1, "phase_jump": 1, "overclock": 1, "combat_mastery": 1,
        }
        before = tech_tree.calculate_bonuses(base_levels)
        after = tech_tree.calculate_bonuses({**base_levels, tech_tree.CORE_NODE_ID: 1})
        for key, value in before.items():
            self.assertAlmostEqual(after[key], round(value * 1.1, 6), places=5, msg=key)
        # 二阶核心只放大二阶加成（×1.25）；同时点亮一阶核心时二阶还要再吃 ×1.1
        asc_only = tech_tree.calculate_bonuses({"asc_firepower": 3})
        self.assertAlmostEqual(asc_only["attack"], 30)
        self.assertAlmostEqual(asc_only["crit_chance"], 0.12)
        asc_core = tech_tree.calculate_bonuses({"asc_firepower": 3, tech_tree.CORE2_NODE_ID: 1})
        self.assertAlmostEqual(asc_core["attack"], 37.5)
        self.assertAlmostEqual(asc_core["crit_chance"], 0.15)
        both_cores = tech_tree.calculate_bonuses({
            "caliber": 5, "asc_firepower": 3,
            tech_tree.CORE_NODE_ID: 1, tech_tree.CORE2_NODE_ID: 1,
        })
        self.assertAlmostEqual(both_cores["attack"], round((15 + 30 * 1.25) * 1.1, 6))
        # 二阶分支每级提升明显强于一阶基础节点
        asc_node = tech_tree.TECH_NODE_BY_ID["asc_firepower"]
        base_node = tech_tree.TECH_NODE_BY_ID["caliber"]
        self.assertGreater(asc_node["per_level"]["attack"], base_node["per_level"]["attack"])
        # 三阶核心只放大三阶加成（×1.5）；同时点亮一阶核心时三阶再吃 ×1.1
        ult_only = tech_tree.calculate_bonuses({"ult_firepower": 3})
        self.assertAlmostEqual(ult_only["attack"], 66)
        self.assertAlmostEqual(ult_only["damage_multiplier"], 0.06)
        ult_core = tech_tree.calculate_bonuses({"ult_firepower": 3, tech_tree.CORE3_NODE_ID: 1})
        self.assertAlmostEqual(ult_core["attack"], 99)
        self.assertAlmostEqual(ult_core["damage_multiplier"], round(0.06 * 1.5, 6))
        ult_all_cores = tech_tree.calculate_bonuses({
            "ult_firepower": 3, tech_tree.CORE_NODE_ID: 1, tech_tree.CORE3_NODE_ID: 1,
        })
        self.assertAlmostEqual(ult_all_cores["attack"], round(66 * 1.5 * 1.1, 6))
        # 三阶分支每级提升明显强于二阶同类节点
        ult_node = tech_tree.TECH_NODE_BY_ID["ult_firepower"]
        self.assertGreater(ult_node["per_level"]["attack"], asc_node["per_level"]["attack"])

    def test_full_tree_attack_speed_stays_below_cap(self):
        full = {node["id"]: node["max_level"] for node in tech_tree.TECH_NODES}
        bonuses = tech_tree.calculate_bonuses(full)
        self.assertLess(2 + bonuses["attack_speed"], 3.5)
        self.assertLess(bonuses["damage_reduction"], 0.6)
        self.assertLess(bonuses["dodge_chance"], 0.6)
        self.assertLess(bonuses["crit_chance"], 0.75)
        self.assertLess(bonuses["lifesteal"], 0.6)
        self.assertLess(bonuses["cooldown_reduction"], 0.4 + 0.08 + 0.01)


class TechTreeSaveTests(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.save_path = os.path.join(self.tempdir.name, "profile.json")
        self.env = patch.dict(os.environ, {"DAJIBAI_SAVE": self.save_path})
        self.env.start()
        player_save.bind_scope("")
        self.client = game.app.test_client()

    def tearDown(self):
        player_save.bind_scope("")
        self.env.stop()
        self.tempdir.cleanup()

    def write_raw(self, payload):
        with open(self.save_path, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False)

    def read_raw(self):
        with open(self.save_path, encoding="utf-8") as handle:
            return json.load(handle)

    def test_new_save_uses_tech_nodes(self):
        profile = player_save.load()
        self.assertEqual(profile["version"], 6)
        self.assertEqual(profile["tech_nodes"], {})
        self.assertNotIn("equipment_inventory", profile)
        self.assertNotIn("equipment_loadout", profile)

    def test_legacy_equipment_save_refunds_coins_once_and_rewrites(self):
        inventory = [
            {"id": "a", "slot": "weapon", "quality": "common", "stat": "attack", "value": 5, "label": "攻击"},
            {"id": "b", "slot": "helmet", "quality": "uncommon", "stat": "defense", "value": 5, "label": "防御"},
            {"id": "c", "slot": "armor", "quality": "rare", "stat": "max_hp", "value": 40, "label": "生命上限"},
            {"id": "d", "slot": "boots", "quality": "epic", "stat": "speed", "value": 13, "label": "移速"},
            {"id": "e", "slot": "accessory", "quality": "legendary", "stat": "max_energy", "value": 30, "label": "能量上限"},
            # 非法条目不应退币
            {"id": "f", "slot": "unknown", "quality": "legendary", "stat": "attack", "value": 99, "label": "攻击"},
            {"id": "g", "slot": "weapon", "quality": "mythic", "stat": "attack", "value": 99, "label": "攻击"},
            "garbage",
        ]
        legacy = {
            "version": 5,
            "username": "Old Player",
            "coins": 100,
            "infinite_coins": False,
            "unlocked_heroes": ["volt"],
            "equipment_inventory": inventory,
            "equipment_loadout": {"weapon": "a", "helmet": "b", "armor": "c", "boots": "d", "accessory": "e"},
            "battle_entry_transition_unlocked": False,
            "battle_entry_transition_enabled": False,
            "battle_entry_road_unlocked": False,
            "battle_entry_selected_effect": "classic",
            "settled_runs": ["run-1"],
        }
        self.write_raw(legacy)
        profile = player_save.load()
        # 80 + 120 + 160 + 200 + 240 = 800
        self.assertEqual(profile["coins"], 900)
        self.assertEqual(profile["tech_nodes"], {})
        self.assertEqual(profile["username"], "Old Player")
        self.assertEqual(profile["settled_runs"], ["run-1"])
        self.assertNotIn("equipment_inventory", profile)
        self.assertNotIn("equipment_loadout", profile)
        # 迁移结果写回磁盘：旧字段消失、版本升级、金币已入账
        stored = self.read_raw()
        self.assertEqual(stored["version"], 6)
        self.assertEqual(stored["coins"], 900)
        self.assertEqual(stored["tech_nodes"], {})
        self.assertNotIn("equipment_inventory", stored)
        self.assertNotIn("equipment_loadout", stored)
        # 重复读档不会二次退币
        self.assertEqual(player_save.load()["coins"], 900)
        self.assertEqual(self.read_raw()["coins"], 900)

    def test_import_old_equipment_save_also_migrates(self):
        old = {
            "version": 5,
            "coins": 10,
            "equipment_inventory": [{"id": "x", "slot": "weapon", "quality": "epic", "stat": "attack", "value": 13, "label": "攻击"}],
            "equipment_loadout": {},
        }
        profile = player_save.import_data(old)
        self.assertEqual(profile["coins"], 210)
        self.assertEqual(profile["tech_nodes"], {})

    def test_upgrade_costs_requirements_and_max_level(self):
        self.write_raw({"version": 6, "username": "Tester", "coins": 100000, "tech_nodes": {}})
        # 前置未满足
        result = player_save.purchase_tech_upgrade("crit_matrix")
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "locked")
        self.assertEqual(result["missing"][0]["node"], "caliber")
        # 膛线校准 5 级价格 60/100/160/270/440
        paid = []
        for expected_level, expected_cost in enumerate([60, 100, 160, 270, 440], start=1):
            result = player_save.purchase_tech_upgrade("caliber")
            self.assertTrue(result["ok"], result)
            self.assertEqual(result["level"], expected_level)
            self.assertEqual(result["cost"], expected_cost)
            paid.append(result["cost"])
        self.assertEqual(sum(paid), 1030)
        self.assertEqual(player_save.load()["coins"], 100000 - 1030)
        self.assertAlmostEqual(player_save.calculate_tech_bonuses()["attack"], 15)
        # 满级后拒绝
        result = player_save.purchase_tech_upgrade("caliber")
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "maxed")
        # 未知节点
        self.assertEqual(player_save.purchase_tech_upgrade("not-a-node")["reason"], "unknown")

    def test_poor_and_infinite_coins(self):
        self.write_raw({"version": 6, "username": "Tester", "coins": 59, "tech_nodes": {}})
        result = player_save.purchase_tech_upgrade("caliber")
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "poor")
        self.assertEqual(player_save.load()["coins"], 59)
        # 金币无限：不扣钱直接升
        self.write_raw({"version": 6, "username": "Tester", "coins": 0, "infinite_coins": True, "tech_nodes": {}})
        result = player_save.purchase_tech_upgrade("caliber")
        self.assertTrue(result["ok"])
        self.assertEqual(result["coins"], 0)

    def test_junction_and_core_unlock_flow(self):
        # 解锁 重装火力（装甲+火力交会）需要暴击矩阵 3 + 反应装甲 3
        self.write_raw({
            "version": 6, "username": "Tester", "coins": 50000, "infinite_coins": True,
            "tech_nodes": {"caliber": 5, "crit_matrix": 3, "plating": 5},
        })
        self.assertEqual(player_save.purchase_tech_upgrade("juggernaut")["reason"], "locked")
        # 补上反应装甲满级
        profile = player_save.load()
        profile["tech_nodes"]["reactive_armor"] = 3
        player_save.write(profile)
        first = player_save.purchase_tech_upgrade("juggernaut")
        self.assertTrue(first["ok"], first)
        self.assertEqual(first["cost"], 1200)
        second = player_save.purchase_tech_upgrade("juggernaut")
        self.assertTrue(second["ok"], second)
        self.assertEqual(second["cost"], 2000)
        self.assertEqual(player_save.purchase_tech_upgrade("juggernaut")["reason"], "maxed")
        bonuses = player_save.calculate_tech_bonuses()
        self.assertAlmostEqual(bonuses["attack"], 15 + 10)
        self.assertAlmostEqual(bonuses["max_hp"], 100 + 60)
        self.assertGreater(bonuses["damage_reduction"], 0.02)

        # 核心：五系终极节点没齐时锁定
        self.write_raw({
            "version": 6, "username": "Tester", "coins": 50000, "infinite_coins": True,
            "tech_nodes": {"overload": 1, "undying": 1, "phase_jump": 1, "overclock": 1},
        })
        core_id = tech_tree.CORE_NODE_ID
        self.assertEqual(player_save.purchase_tech_upgrade(core_id)["reason"], "locked")
        profile = player_save.load()
        profile["tech_nodes"]["combat_mastery"] = 1
        player_save.write(profile)
        result = player_save.purchase_tech_upgrade(core_id)
        self.assertTrue(result["ok"], result)
        self.assertEqual(result["cost"], 6000)
        self.assertAlmostEqual(result["bonuses"]["damage_multiplier"], round(0.10 * 1.1, 6))

    def test_layer_two_gated_by_singularity_and_stronger(self):
        full_layer1 = {
            "caliber": 5, "crit_matrix": 3, "overload": 1,
            "plating": 5, "reactive_armor": 3, "undying": 1,
            "thruster": 5, "evade_field": 3, "phase_jump": 1,
            "battery": 5, "regen_loop": 3, "overclock": 1,
            "trigger": 5, "blood_loop": 3, "combat_mastery": 1,
            "juggernaut": 2, "berserker": 2, "predator": 2, "phase_reactor": 2, "aegis": 2,
        }
        layer2_ids = [node["id"] for node in tech_tree.TECH_NODES if node["layer"] == 2]
        # 没点奇点核心时二阶全部锁定，状态里 layers[1].unlocked=False
        self.write_raw({"version": 6, "username": "Tester", "coins": 999999, "tech_nodes": dict(full_layer1)})
        for node_id in layer2_ids:
            result = player_save.purchase_tech_upgrade(node_id)
            self.assertFalse(result["ok"], node_id)
            self.assertEqual(result["reason"], "locked", node_id)
        state = game.localized_tech_state("zh")
        self.assertFalse(state["layers"][1]["unlocked"])
        self.assertEqual(len(state["layers"]), 3)
        self.assertEqual(state["layers"][0]["name"], "一阶科技")
        self.assertEqual(state["layers"][1]["name"], "二阶科技")
        self.assertEqual(state["layers"][2]["name"], "三阶科技")

        # 买下奇点核心 → 二阶自动解锁（无需其他操作）
        core = player_save.purchase_tech_upgrade(tech_tree.CORE_NODE_ID)
        self.assertTrue(core["ok"], core)
        state = game.localized_tech_state("zh")
        self.assertTrue(state["layers"][1]["unlocked"])
        self.assertIn("asc_firepower", {node["id"] for node in state["nodes"]})

        # 二阶分支 3 级，价格 2400 / 4000 / 6800
        self.write_raw({"version": 6, "username": "Tester", "coins": 100000,
                        "tech_nodes": {tech_tree.CORE_NODE_ID: 1}})
        costs = []
        for _ in range(3):
            result = player_save.purchase_tech_upgrade("asc_firepower")
            self.assertTrue(result["ok"], result)
            costs.append(result["cost"])
        self.assertEqual(costs, [2400, 4000, 6800])
        self.assertEqual(player_save.purchase_tech_upgrade("asc_firepower")["reason"], "maxed")
        bonuses = player_save.calculate_tech_bonuses()
        # 奇点核心已点亮 → 全部加成 ×1.1；二阶核心未买，所以二阶只有基础值 30 攻击 / 12% 暴击
        self.assertAlmostEqual(bonuses["attack"], 33.0)
        self.assertAlmostEqual(bonuses["crit_chance"], round(0.12 * 1.1, 6))
        # 二阶加成明显强于一阶同类节点满级前的收益
        layer1_bonus = tech_tree.calculate_bonuses({"caliber": 5})
        self.assertGreater(bonuses["attack"], layer1_bonus["attack"])

        # 二阶交会需两条二阶分支满级，2 级价格 5200 / 8800
        self.assertEqual(player_save.purchase_tech_upgrade("asc_juggernaut")["reason"], "locked")
        profile = player_save.load()
        profile["tech_nodes"]["asc_armor"] = 3
        player_save.write(profile)
        first = player_save.purchase_tech_upgrade("asc_juggernaut")
        self.assertTrue(first["ok"], first)
        self.assertEqual(first["cost"], 5200)
        second = player_save.purchase_tech_upgrade("asc_juggernaut")
        self.assertTrue(second["ok"], second)
        self.assertEqual(second["cost"], 8800)
        self.assertEqual(player_save.purchase_tech_upgrade("asc_juggernaut")["reason"], "maxed")

        # 归一奇点需五条二阶分支全满
        self.assertEqual(player_save.purchase_tech_upgrade(tech_tree.CORE2_NODE_ID)["reason"], "locked")
        profile = player_save.load()
        for node_id in ("asc_mobility", "asc_energy", "asc_tactics"):
            profile["tech_nodes"][node_id] = 3
        profile["coins"] = 100000
        player_save.write(profile)
        before_core = tech_tree.calculate_bonuses(profile["tech_nodes"])
        asc_core = player_save.purchase_tech_upgrade(tech_tree.CORE2_NODE_ID)
        self.assertTrue(asc_core["ok"], asc_core)
        self.assertEqual(asc_core["cost"], tech_tree.LAYER2_CORE_COST)
        for key, value in before_core.items():
            self.assertAlmostEqual(asc_core["bonuses"][key], round(value * 1.25, 6), places=5, msg=key)
        # 一阶核心点亮时二阶加成 / 一阶加成一起吃 ×1.1
        combined = tech_tree.calculate_bonuses({
            tech_tree.CORE_NODE_ID: 1, tech_tree.CORE2_NODE_ID: 1, "asc_firepower": 3,
        })
        self.assertAlmostEqual(combined["attack"], round(30 * 1.25 * 1.1, 6))

    def test_layer_three_gated_by_convergence_and_stronger(self):
        layer3_ids = [node["id"] for node in tech_tree.TECH_NODES if node["layer"] == 3]
        self.assertEqual(len(layer3_ids), 11)
        # 二阶归一奇点未点亮时，三阶全部锁定且阶位显示未解锁
        self.write_raw({
            "version": 6, "username": "Tester", "coins": 999999, "infinite_coins": True,
            "tech_nodes": {
                tech_tree.CORE_NODE_ID: 1,
                "asc_firepower": 3, "asc_armor": 3, "asc_mobility": 3, "asc_energy": 3, "asc_tactics": 3,
            },
        })
        for node_id in layer3_ids:
            result = player_save.purchase_tech_upgrade(node_id)
            self.assertFalse(result["ok"], node_id)
            self.assertEqual(result["reason"], "locked", node_id)
        state = game.localized_tech_state("zh")
        self.assertTrue(state["layers"][1]["unlocked"])
        self.assertFalse(state["layers"][2]["unlocked"])
        self.assertEqual(state["layers"][2]["unlock"], {"node": tech_tree.CORE2_NODE_ID, "level": 1})

        # 点亮归一奇点 → 三阶自动解锁
        core2 = player_save.purchase_tech_upgrade(tech_tree.CORE2_NODE_ID)
        self.assertTrue(core2["ok"], core2)
        state = game.localized_tech_state("zh")
        self.assertTrue(state["layers"][2]["unlocked"])
        self.assertEqual({node["id"] for node in state["nodes"] if node["layer"] == 3}, set(layer3_ids))
        # 三阶节点带 multiplier 时输出 special
        ult_core_state = next(node for node in state["nodes"] if node["id"] == tech_tree.CORE3_NODE_ID)
        self.assertEqual(ult_core_state["special"], tech_tree.TECH_CORE_SPECIAL)
        self.assertEqual(ult_core_state["multiplier"], tech_tree.CORE3_MULTIPLIER)

        # 三阶分支 3 级，价格 9000 / 15000 / 25000
        costs = []
        for _ in range(3):
            result = player_save.purchase_tech_upgrade("ult_firepower")
            self.assertTrue(result["ok"], result)
            costs.append(result["cost"])
        self.assertEqual(costs, [9000, 15000, 25000])
        self.assertEqual(player_save.purchase_tech_upgrade("ult_firepower")["reason"], "maxed")
        bonuses = player_save.calculate_tech_bonuses()
        # 一阶奇点 ×1.1 作用全局；二阶归一 ×1.25；三阶尚只有分支基础值
        self.assertAlmostEqual(bonuses["attack"], round((66 + (30 + 12) * 1.25) * 1.1, 6))
        self.assertAlmostEqual(bonuses["damage_multiplier"], round(0.06 * 1.1, 6))

        # 三阶交会需两条三阶分支满级，2 级价格 19000 / 32000
        self.assertEqual(player_save.purchase_tech_upgrade("ult_juggernaut")["reason"], "locked")
        profile = player_save.load()
        profile["tech_nodes"]["ult_armor"] = 3
        player_save.write(profile)
        first = player_save.purchase_tech_upgrade("ult_juggernaut")
        self.assertTrue(first["ok"], first)
        self.assertEqual(first["cost"], 19000)
        second = player_save.purchase_tech_upgrade("ult_juggernaut")
        self.assertTrue(second["ok"], second)
        self.assertEqual(second["cost"], 32000)
        self.assertEqual(player_save.purchase_tech_upgrade("ult_juggernaut")["reason"], "maxed")

        # 终焉奇点需五条三阶分支全满，点亮后三阶加成额外 ×1.5
        self.assertEqual(player_save.purchase_tech_upgrade(tech_tree.CORE3_NODE_ID)["reason"], "locked")
        profile = player_save.load()
        for node_id in ("ult_mobility", "ult_energy", "ult_tactics"):
            profile["tech_nodes"][node_id] = 3
        player_save.write(profile)
        ult_core = player_save.purchase_tech_upgrade(tech_tree.CORE3_NODE_ID)
        self.assertTrue(ult_core["ok"], ult_core)
        self.assertEqual(ult_core["cost"], tech_tree.LAYER3_CORE_COST)
        # 只有三阶部分被 ×1.5；二阶部分不变
        layer3_before = tech_tree.calculate_bonuses({
            key: value for key, value in profile["tech_nodes"].items()
            if tech_tree.TECH_NODE_BY_ID[key]["layer"] == 3
        })
        layer12_before = tech_tree.calculate_bonuses({
            key: value for key, value in profile["tech_nodes"].items()
            if tech_tree.TECH_NODE_BY_ID[key]["layer"] != 3
        })
        after = ult_core["bonuses"]
        for key, value in layer3_before.items():
            # 三阶核心只把三阶部分再 ×1.5；layer3_before 不含一阶全局倍率，需补 ×1.1
            self.assertAlmostEqual(after[key], round(layer12_before.get(key, 0) + value * 1.1 * 1.5, 5), places=4, msg=key)

    def test_tech_routes_and_legacy_redirects(self):
        player_save.set_username("Tester")
        self.write_raw({"version": 6, "username": "Tester", "coins": 500, "tech_nodes": {"caliber": 2}})
        response = self.client.get("/tech")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"window.TECH_STATE", response.data)
        self.assertIn(b'"caliber"', response.data)
        self.assertIn("科技树".encode(), response.data)
        for legacy in ("/equipment", "/backpack", "/wardrobe"):
            redirect = self.client.get(legacy)
            self.assertEqual(redirect.status_code, 302, legacy)
            self.assertTrue(redirect.headers["Location"].endswith("/tech"), legacy)
        # 英/日页面使用对应语言标题
        english = self.client.get("/tech?lang=en")
        self.assertEqual(english.status_code, 200)
        self.assertIn(b"TECH TREE", english.data)
        japanese = self.client.get("/tech?lang=ja")
        self.assertEqual(japanese.status_code, 200)
        self.assertIn("テックツリー".encode(), japanese.data)
        state = game.localized_tech_state("en")
        self.assertEqual(state["branches"][0]["name"], "Firepower")
        self.assertEqual(next(n for n in state["nodes"] if n["id"] == "juggernaut")["name"], "Juggernaut Doctrine")

    def test_tech_api_validation_and_upgrade(self):
        self.write_raw({"version": 6, "username": "Tester", "coins": 500, "tech_nodes": {}})
        # 空参数/坏参数都是 400 而不是 500
        self.assertEqual(self.client.post("/api/tech/upgrade", json={}).status_code, 400)
        self.assertEqual(self.client.post("/api/tech/upgrade", json={"node_id": ""}).status_code, 400)
        self.assertEqual(self.client.post("/api/tech/upgrade", data="not json", content_type="text/plain").status_code, 400)
        self.assertEqual(self.client.post("/api/tech/upgrade", json={"node_id": "nope"}).status_code, 400)
        # 锁定 / 金币不足也是 400
        locked = self.client.post("/api/tech/upgrade", json={"node_id": "crit_matrix"})
        self.assertEqual(locked.status_code, 400)
        self.assertEqual(locked.get_json()["reason"], "locked")
        ok = self.client.post("/api/tech/upgrade", json={"node_id": "caliber"})
        self.assertEqual(ok.status_code, 200)
        payload = ok.get_json()
        self.assertTrue(payload["ok"])
        self.assertEqual(payload["level"], 1)
        self.assertEqual(payload["coins"], 440)
        self.assertAlmostEqual(payload["bonuses"]["attack"], 3)
        self.assertEqual(payload["levels"], {"caliber": 1})
        # 状态接口与页面数据同步
        state = self.client.get("/api/tech/state").get_json()
        self.assertTrue(state["ok"])
        self.assertEqual(state["coins"], 440)
        self.assertEqual(state["levels"], {"caliber": 1})
        self.assertEqual(len(state["nodes"]), 43)
        self.assertEqual(len(state["branches"]), 6)
        self.assertEqual({node["id"] for node in state["nodes"] if node["tier"] == 4 and node["layer"] == 1},
                         {"juggernaut", "berserker", "predator", "phase_reactor", "aegis"})
        self.assertEqual([layer["id"] for layer in state["layers"]], [1, 2, 3])
        self.assertTrue(state["layers"][0]["unlocked"])
        self.assertFalse(state["layers"][1]["unlocked"])
        self.assertFalse(state["layers"][2]["unlocked"])
        self.assertEqual(state["layers"][1]["unlock"], {"node": tech_tree.CORE_NODE_ID, "level": 1})
        self.assertEqual(state["layers"][2]["unlock"], {"node": tech_tree.CORE2_NODE_ID, "level": 1})
        self.assertEqual(sum(1 for node in state["nodes"] if node["layer"] == 2), 11)
        self.assertEqual(sum(1 for node in state["nodes"] if node["layer"] == 3), 11)
        # 钱不够时 400 poor
        self.write_raw({"version": 6, "username": "Tester", "coins": 10, "tech_nodes": {}})
        poor = self.client.post("/api/tech/upgrade", json={"node_id": "caliber"})
        self.assertEqual(poor.status_code, 400)
        self.assertEqual(poor.get_json()["reason"], "poor")

    def test_battle_receives_tech_bonuses(self):
        self.write_raw({"version": 6, "username": "Tester", "coins": 0, "tech_nodes": {
            "caliber": 5, "crit_matrix": 3, "overload": 1, "juggernaut": 2,
        }})
        response = self.client.get("/battle?hero=volt")
        self.assertEqual(response.status_code, 200)
        html = response.data.decode("utf-8")
        self.assertIn("techBonuses: ", html)
        match = re.search(r"techBonuses: (\{[^}]*\}),", html)
        self.assertIsNotNone(match)
        bonuses = json.loads(match.group(1))
        self.assertAlmostEqual(bonuses["attack"], 15 + 10)
        self.assertAlmostEqual(bonuses["damage_multiplier"], 0.10)
        self.assertAlmostEqual(bonuses["damage_reduction"], 0.02)
        self.assertNotIn("equipmentBonuses", html)
        with open(os.path.join(os.path.dirname(__file__), "..", "app.py"), encoding="utf-8") as handle:
            source = handle.read()
        self.assertIn("tech_bonuses = {} if multiplayer_config else player_save.calculate_tech_bonuses()", source)


if __name__ == "__main__":
    unittest.main()
