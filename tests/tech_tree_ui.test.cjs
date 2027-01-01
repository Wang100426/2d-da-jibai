/**
 * 科技树（原装备系统）回归测试：
 * - 页面模板 / 编译产物 / 样式 / 后端路由与旧路由重定向
 * - 三语语言包结构一致（21 节点、6 分支含 core、12 项加成、tiers）
 * - 战斗改用 techBonuses 注入，旧 equipmentBonuses 已清干净
 * - 旧装备文件已删除、构建脚本与 tsconfig 已切换
 *
 * 跑法：node tests/tech_tree_ui.test.cjs
 */
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8").replace(/\r\n/g, "\n");
const exists = (rel) => fs.existsSync(path.join(root, rel));

const TECH_HTML = read("templates/tech.html");
const TECH_JS = read("static/tech.js");
const TECH_TS = read("frontend/tech.ts");
const TECH_CSS = read("static/tech.css");
const BATTLE_HTML = read("templates/battle.html");
const INDEX_HTML = read("templates/index.html");
const MAP_TS = read("frontend/map.ts");
const APP_PY = read("app.py");
const TECH_TREE_PY = read("tech_tree.py");
const PACKAGE_JSON = JSON.parse(read("package.json"));
const ZH = JSON.parse(read("locale/zh.json"));
const EN = JSON.parse(read("locale/en.json"));
const JA = JSON.parse(read("locale/ja.json"));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail !== undefined ? ` — ${detail}` : ""}`);
  }
}

const NODE_IDS = [
  "caliber", "crit_matrix", "overload",
  "plating", "reactive_armor", "undying",
  "thruster", "evade_field", "phase_jump",
  "battery", "regen_loop", "overclock",
  "trigger", "blood_loop", "combat_mastery",
  "juggernaut", "berserker", "predator", "phase_reactor", "aegis",
  "singularity",
  "asc_firepower", "asc_armor", "asc_mobility", "asc_energy", "asc_tactics",
  "asc_juggernaut", "asc_berserker", "asc_predator", "asc_phase_reactor", "asc_aegis",
  "asc_singularity",
  "ult_firepower", "ult_armor", "ult_mobility", "ult_energy", "ult_tactics",
  "ult_juggernaut", "ult_berserker", "ult_predator", "ult_phase_reactor", "ult_aegis",
  "ult_singularity",
];
const BRANCH_IDS = ["firepower", "tactics", "mobility", "energy", "armor", "core"];
const STAT_KEYS = [
  "attack", "max_hp", "speed", "max_energy", "attack_speed", "crit_chance",
  "damage_reduction", "dodge_chance", "energy_regen", "cooldown_reduction",
  "lifesteal", "damage_multiplier",
];

// ---------- 模板 ----------
for (const id of [
  "tech-canvas-wrap", "tech-stage", "tech-canvas", "tech-links", "tech-nodes",
  "tech-detail", "tech-summary", "tech-toast",
]) {
  check(`tech.html 含 #${id}`, TECH_HTML.includes(`id="${id}"`));
}
check("tech.html 注入 TECH_STATE", TECH_HTML.includes("window.TECH_STATE"));
check("tech.html 注入 TECH_STRINGS 含 tiers", /TECH_STRINGS[\s\S]*tiers:/.test(TECH_HTML));
check("tech.html 含阶位切换菜单 #tech-layer-switch（上部）", TECH_HTML.includes('id="tech-layer-switch"'));
check("阶位切换菜单位于 header 之后、main 之前", TECH_HTML.indexOf('id="tech-layer-switch"') > TECH_HTML.indexOf("</header>") && TECH_HTML.indexOf('id="tech-layer-switch"') < TECH_HTML.indexOf("<main"));
check("tech.html 注入阶位提示文案", ["TECH_LAYER_LOCKED", "TECH_LAYER_UNLOCKED", "TECH_LAYER_LOCKED_TAB"].every((key) => TECH_HTML.includes(key)));
check("tech.html 标题走 TECH_TITLE", TECH_HTML.includes('tr("TECH_TITLE")') || TECH_HTML.includes("tr('TECH_TITLE')"));
check("tech.html 加载 tech.js / tech.css", TECH_HTML.includes("'tech.js'") && TECH_HTML.includes("'tech.css'"));
check("tech.html svg viewBox 1120x760", TECH_HTML.includes('viewBox="0 0 1120 760"'));
check("首页衣柜入口改为 /tech", INDEX_HTML.includes('data-home-href="/tech"') && INDEX_HTML.includes("HOME_TECH"));
check("首页不再有 /backpack 或 /wardrobe 入口", !INDEX_HTML.includes('data-home-href="/backpack"') && !INDEX_HTML.includes("/wardrobe"));

// ---------- 前端脚本 / 样式 ----------
check("tech.js 已编译存在", exists("static/tech.js") && TECH_JS.includes('"use strict"'));
check("tech.js 请求 /api/tech/upgrade", TECH_JS.includes('"/api/tech/upgrade"'));
check("tech.js 渲染交会六边形", TECH_JS.includes('"is-junction"') && TECH_JS.includes("--branch2"));
check("tech.js 渲染核心节点", TECH_JS.includes('"is-core"'));
check("tech.js 状态类齐全", ["is-locked", "is-available", "is-poor", "is-maxed", "is-selected"].every((c) => TECH_JS.includes(c)));
check("tech.js 渲染阶位切换菜单与锁定态", TECH_JS.includes('"tech-layer-tab"') && TECH_JS.includes("layerSwitchEl") && TECH_JS.includes("layer_locked"));
check("tech.js 二阶与三阶画布类", TECH_JS.includes('"is-layer-2"') && TECH_JS.includes('"is-layer-3"'));
check("tech.js 三阶页签样式类与动态解锁检测", TECH_JS.includes('"is-transcendent"') && TECH_JS.includes("lockedLayersBefore") && TECH_JS.includes("{layer}"));
check("tech.js 用节点自身 multiplier 显示核心倍率", TECH_JS.includes("node.multiplier"));
check("tech.ts 与 tech.js 同步（含 junction 逻辑）", TECH_TS.includes("is-junction") && TECH_TS.includes("api/tech/upgrade"));
check("tech.css 含阶位切换与二/三阶色调样式", [".tech-layer-switch", ".tech-layer-tab.is-active", ".tech-layer-tab.is-ascendant.is-active", ".tech-layer-tab.is-transcendent.is-active", ".tech-layer-tab.is-locked", ".tech-canvas.is-layer-2", ".tech-canvas.is-layer-3"].every((s) => TECH_CSS.includes(s)));
check("tech.css 含节点状态与交会/核心样式", [".tech-node.is-locked", ".tech-node.is-junction", ".tech-node.is-core", "@keyframes tech-flow"].every((s) => TECH_CSS.includes(s)));
check("tech.css 画布固定 1120x760", /#tech-canvas\{[^}]*width:\s*1120px/.test(TECH_CSS.replace(/\s*\n\s*/g, "")) || (TECH_CSS.includes("1120px") && TECH_CSS.includes("760px")));

// ---------- 后端 ----------
check("app.py 有 /tech 页面路由", APP_PY.includes('@app.get("/tech")'));
check("app.py 有 /api/tech/state", APP_PY.includes('@app.get("/api/tech/state")'));
check("app.py 有 /api/tech/upgrade", APP_PY.includes('@app.post("/api/tech/upgrade")'));
for (const legacy of ["/equipment", "/backpack", "/wardrobe"]) {
  check(`旧路由 ${legacy} 重定向`, new RegExp(`@app\\.get\\("${legacy}"\\)`).test(APP_PY));
}
check("旧路由统一 redirect 到 /tech", APP_PY.includes('return redirect("/tech")'));
check("app.py 提供 localized_tech_state", APP_PY.includes("def localized_tech_state("));
check("app.py 状态输出 layers 与节点 layer/multiplier", APP_PY.includes('"layers": layers') && APP_PY.includes('"layer": tech_tree.node_layer(node)') && APP_PY.includes('entry["multiplier"] = node["multiplier"]'));
check("tech_tree.py 定义二阶阶位与解锁规则", TECH_TREE_PY.includes("TECH_LAYERS") && TECH_TREE_PY.includes('"unlock": (CORE_NODE_ID, 1)') && TECH_TREE_PY.includes("def layer_unlocked("));
check("tech_tree.py 二阶节点齐全", ["asc_firepower", "asc_armor", "asc_mobility", "asc_energy", "asc_tactics", "asc_juggernaut", "asc_berserker", "asc_predator", "asc_phase_reactor", "asc_aegis", "asc_singularity"].every((id) => TECH_TREE_PY.includes(`"${id}"`)));
check("tech_tree.py 定义三阶阶位与解锁规则", TECH_TREE_PY.includes('"unlock": (CORE2_NODE_ID, 1)') && TECH_TREE_PY.includes("CORE3_NODE_ID") && TECH_TREE_PY.includes("CORE3_MULTIPLIER"));
check("tech_tree.py 三阶节点齐全", ["ult_firepower", "ult_armor", "ult_mobility", "ult_energy", "ult_tactics", "ult_juggernaut", "ult_berserker", "ult_predator", "ult_phase_reactor", "ult_aegis", "ult_singularity"].every((id) => TECH_TREE_PY.includes(`"${id}"`)));
check("app.py 战斗注入 tech_bonuses 且联机为空", APP_PY.includes("tech_bonuses = {} if multiplayer_config else player_save.calculate_tech_bonuses()"));
check("tech_tree.py 主源含 LEGACY_EQUIPMENT_REFUND", TECH_TREE_PY.includes("LEGACY_EQUIPMENT_REFUND"));
for (const id of NODE_IDS) {
  check(`tech_tree.py 节点 ${id}`, new RegExp(`"id":\\s*"${id}"`).test(TECH_TREE_PY) || new RegExp(`"${id}"`).test(TECH_TREE_PY));
}

// ---------- 战斗注入 ----------
check("battle.html 注入 techBonuses", BATTLE_HTML.includes("techBonuses: {{ tech_bonuses|tojson }}"));
check("battle.html 不再有 equipmentBonuses", !BATTLE_HTML.includes("equipmentBonuses"));
check("map.ts 读取 config.techBonuses", MAP_TS.includes("techBonuses"));
check("map.ts 不再读 equipmentBonuses", !MAP_TS.includes("equipmentBonuses"));
check("map.ts 暂停面板键为 pause_stats.tech_attack", MAP_TS.includes("pause_stats.tech_attack") && !MAP_TS.includes("pause_stats.equipment_attack"));

// ---------- 语言包 ----------
for (const [lang, pack] of [["zh", ZH], ["en", EN], ["ja", JA]]) {
  const tech = pack.tech || {};
  check(`${lang}: tech 段存在`, !!pack.tech);
  check(`${lang}: branches 六项`, BRANCH_IDS.every((id) => tech.branches && Object.prototype.hasOwnProperty.call(tech.branches, id)));
  check(`${lang}: nodes 恰好 43 个且键一致`, tech.nodes && Object.keys(tech.nodes).length === NODE_IDS.length && NODE_IDS.every((id) => Object.prototype.hasOwnProperty.call(tech.nodes, id)));
  check(`${lang}: layers 三阶齐全`, tech.layers && ["1", "2", "3"].every((id) => tech.layers[id] && typeof tech.layers[id].name === "string" && tech.layers[id].name && typeof tech.layers[id].desc === "string" && tech.layers[id].desc));
  check(`${lang}: 每个节点有 name/glyph/desc`, NODE_IDS.every((id) => {
    const node = tech.nodes[id];
    return node && typeof node.name === "string" && node.name && typeof node.glyph === "string" && node.glyph && typeof node.desc === "string" && node.desc;
  }));
  check(`${lang}: stats 12 项齐全`, STAT_KEYS.every((key) => tech.stats && tech.stats[key] && tech.stats[key].label && ["flat", "percent", "decimal"].includes(tech.stats[key].format)));
  check(`${lang}: tiers 1-5 齐全`, tech.tiers && ["1", "2", "3", "4", "5"].every((tier) => typeof tech.tiers[tier] === "string" && tech.tiers[tier]));
  const ui = pack.ui || {};
  for (const key of ["TECH_TITLE", "TECH_KICKER", "TECH_SUBTITLE", "TECH_LEVEL", "TECH_CURRENT", "TECH_NEXT", "TECH_MAXED", "TECH_LOCKED", "TECH_PREREQ", "TECH_UPGRADE", "TECH_TOTAL_BONUS", "TECH_NO_BONUS", "TECH_SELECT_HINT", "TECH_UPGRADE_OK", "TECH_POOR", "TECH_LOCKED_TOAST", "TECH_MAXED_TOAST", "TECH_FAILED", "TECH_CORE_EFFECT", "TECH_JUNCTION", "TECH_OWNED", "HOME_TECH", "TECH_LAYER_SWITCH", "TECH_LAYER_LOCKED", "TECH_LAYER_UNLOCKED", "TECH_LAYER_LOCKED_TAB"]) {
    check(`${lang}: ui.${key} 存在`, typeof ui[key] === "string" && ui[key].length > 0);
  }
  const templates = (pack.battle && pack.battle.templates) || {};
  check(`${lang}: pause_stats.tech_attack 存在`, typeof templates["pause_stats.tech_attack"] === "string" && templates["pause_stats.tech_attack"].length > 0);
  check(`${lang}: 旧 pause_stats.equipment_attack 已删`, !("pause_stats.equipment_attack" in templates));
}
check("zh 交会节点名：重装火力", ZH.tech.nodes.juggernaut.name === "重装火力");
check("en 交会节点名：Juggernaut Doctrine", EN.tech.nodes.juggernaut.name === "Juggernaut Doctrine");
check("ja 核心节点存在", typeof JA.tech.nodes.singularity.name === "string" && JA.tech.nodes.singularity.name.length > 0);
check("zh 三阶终焉奇点存在", ZH.tech.nodes.ult_singularity.name === "终焉奇点");
check("en 三阶 Omega Singularity 存在", EN.tech.nodes.ult_singularity.name === "Omega Singularity");
check("ja 三阶終焉特異点存在", JA.tech.nodes.ult_singularity.name === "終焉特異点");

// ---------- 旧文件清理 / 构建脚本 ----------
for (const dead of [
  "frontend/equipment.ts", "frontend/backpack.ts",
  "static/equipment.js", "static/backpack.js",
  "templates/equipment.html", "templates/backpack.html",
  "tsconfig.equipment.json", "tsconfig.backpack.json",
]) {
  check(`旧文件已删除：${dead}`, !exists(dead));
}
check("tsconfig.tech.json 存在且输出 static/tech.js", exists("tsconfig.tech.json") && read("tsconfig.tech.json").includes('"static/tech.js"'));
check("build 脚本含 tsconfig.tech.json", String(PACKAGE_JSON.scripts.build).includes("tsconfig.tech.json"));
check("build 脚本不再含 equipment/backpack", !String(PACKAGE_JSON.scripts.build).includes("tsconfig.equipment.json") && !String(PACKAGE_JSON.scripts.build).includes("tsconfig.backpack.json"));
check("typecheck 脚本含 tsconfig.tech.json", String(PACKAGE_JSON.scripts.typecheck).includes("tsconfig.tech.json"));
check("新增 build:tech 与 test:tech", !!PACKAGE_JSON.scripts["build:tech"] && !!PACKAGE_JSON.scripts["test:tech"]);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
