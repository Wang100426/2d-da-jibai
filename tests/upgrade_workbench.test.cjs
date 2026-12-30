/**
 * 升级 / 装备窗口回归测试：左侧三选一 + 右侧全属性 / 技能详情，
 * 以及「先选中预览，再点一次确认」的两阶段交互。
 *
 * 跑法：node tests/upgrade_workbench.test.cjs
 */
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.join(__dirname, "..");
const APP_CODE = fs.readFileSync(path.join(root, "static", "app.js"), "utf8");
const MAP_SOURCE = fs.readFileSync(path.join(root, "frontend", "map.ts"), "utf8").replace(/\r\n/g, "\n");
const MAP_CSS = fs.readFileSync(path.join(root, "static", "map.css"), "utf8").replace(/\r\n/g, "\n");
const BATTLE_HTML = fs.readFileSync(path.join(root, "templates", "battle.html"), "utf8");
const ZH = JSON.parse(fs.readFileSync(path.join(root, "locale", "zh.json"), "utf8"));
const EN = JSON.parse(fs.readFileSync(path.join(root, "locale", "en.json"), "utf8"));
const JA = JSON.parse(fs.readFileSync(path.join(root, "locale", "ja.json"), "utf8"));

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

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this._text = "";
    this._class = "";
    this._ev = {};
    this.dataset = {};
    this.hidden = false;
    this.value = "";
    this.style = {};
    this.width = 800;
    this.height = 600;
    const set = new Set();
    this.classList = {
      add: (...n) => n.forEach((x) => set.add(x)),
      remove: (...n) => n.forEach((x) => set.delete(x)),
      contains: (n) => set.has(n),
      toggle: (n, on) => (on === undefined ? (set.has(n) ? set.delete(n) : set.add(n)) : on ? set.add(n) : set.delete(n)),
    };
    this._classes = set;
  }
  set className(v) {
    this._class = String(v);
    this._classes.clear();
    String(v).split(/\s+/).filter(Boolean).forEach((c) => this._classes.add(c));
  }
  get className() { return this._class; }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set innerHTML(v) { this._html = String(v); this._text = ""; }
  get innerHTML() { return this._html !== undefined ? this._html : this._text; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; this._html = undefined; }
  remove() {}
  insertBefore(node) { this.children.unshift(node); }
  addEventListener(type, fn) { this._ev[type] = fn; }
  removeEventListener() {}
  click() { if (this._ev.click) this._ev.click({ preventDefault() {} }); }
  focus() {}
  blur() {}
  setAttribute(k, v) { this[k] = v; }
  getAttribute(k) { return this[k]; }
  removeAttribute(k) { delete this[k]; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }; }
  querySelector(sel) {
    const cls = sel.replace(/^\./, "");
    return (this.children || []).find((c) => c.className && String(c.className).split(/\s+/).includes(cls)) || null;
  }
  querySelectorAll(sel) {
    const isClass = sel.startsWith(".");
    const parts = isClass ? sel.slice(1).split(".") : [];
    const out = [];
    const walk = (node) => {
      (node.children || []).forEach((child) => {
        const ok = isClass
          ? parts.every((part) => String(child.className || "").split(/\s+/).includes(part))
          : child.tagName === sel.toUpperCase();
        if (ok) out.push(child);
        walk(child);
      });
    };
    walk(this);
    return out;
  }
}

const ctxStub = new Proxy({}, {
  get(target, prop) {
    if (prop === "canvas") return { width: 800, height: 600 };
    if (prop === "measureText") return () => ({ width: 10 });
    if (prop === "createLinearGradient" || prop === "createRadialGradient") return () => ({ addColorStop() {} });
    if (prop === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
    if (prop === "setLineDash") return () => {};
    return () => {};
  },
  set() { return true; },
});
function makeCanvas() { const c = new El("canvas"); c.getContext = () => ctxStub; return c; }

const ELEMENT_IDS = [
  "basic-attack", "combat-traits", "energy-bar", "energy-label", "final-wave", "hp-bar",
  "hp-label", "loot-count", "map-mode", "map-toast", "minimap", "peer-list",
  "pickup-key", "pickup-label", "pickup-prompt", "retry-run", "run-level", "run-over-overlay",
  "run-over-title", "run-over-description", "run-death-description", "run-over-home", "shield-bar",
  "skill-exp-bar", "skill-exp-label", "skill-upgrade-choices", "skill-upgrade-overlay",
  "skill-upgrade-subtitle", "skill-upgrade-title", "touch-mode-toggle", "upgrade-choices",
  "upgrade-detail", "skill-upgrade-detail", "duel-upgrade-detail",
  "upgrade-overlay", "wave-subtitle", "wave-title",
];

const HERO = {
  id: "volt", name: "电音人", initial: "电", accent: "volt", defense: 50,
  palette: { main: "#49e6e0", light: "#bdf8ff", dark: "#173b48" },
  combat: {
    speed: 230, basic_range: 200, basic_damage: 14, basic_effect: "",
    basic_effect_turns: 0, basic_beam: null,
    basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
    bot_skill_effect: "眩晕", bot_skill_effect_turns: 0.8, bot_skill_damage_scale: 2, thorns_damage: 0,
  },
  passive: { id: "volt_passive", name: "过载", description: "d" },
  stats: { 攻击: 60, 防御: 50, 机动: 60 }, price: 0, locked: false,
  skills: [
    {
      id: "test-ult", name: "雷霆追猎", kind: "大招", target: "enemy", action: "generic",
      cost: 60, cooldown: 14, damage: 38, radius: 115, effect: "", effect_turns: 2,
      description: "攻击 1 次 · 范围眩晕",
      tier_effects: {
        2: { label: "攻击 1 次变成攻击 3 次", patch: { empower_count: { set: 3 }, damage: { add: 10 } } },
        3: { label: "眩晕时间 +1 秒", patch: { effect_turns: { add: 1 } } },
      },
    },
    { id: "test-e1", name: "震荡重拳", kind: "小技能", target: "enemy", action: "generic", cost: 20, cooldown: 8, damage: 20, radius: 100, effect: "", effect_turns: 0, tier_effects: {} },
    { id: "test-e2", name: "破阵冲刺", kind: "小技能", target: "self", action: "generic", cost: 20, cooldown: 8, damage: 0, radius: 0, effect: "", effect_turns: 0, tier_effects: {} },
  ],
};

function makeRuntime() {
  const ids = {};
  ELEMENT_IDS.forEach((id) => { ids[id] = new El("div"); });
  ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay"].forEach((id) => { ids[id].hidden = true; });
  ids.world = makeCanvas();
  ids.minimap = makeCanvas();
  const skillButtons = HERO.skills.map((skill) => {
    const button = new El("button");
    button.dataset.skill = JSON.stringify(skill);
    button.querySelector = (s) => {
      if (s === ".skill-cooldown") return button._cd || (button._cd = new El("span"));
      if (s === ".skill-rank") return button._rank || (button._rank = new El("span"));
      if (s === ".skill-charges") return button._charges || (button._charges = new El("span"));
      return null;
    };
    return button;
  });
  const documentStub = {
    hidden: false,
    getElementById: (id) => ids[id] || null,
    querySelector: (s) => {
      if (s === "#world") return ids.world;
      if (s === "#minimap") return ids.minimap;
      const m = /^#([a-z-]+)$/.exec(s);
      return m ? (ids[m[1]] || null) : null;
    },
    querySelectorAll: (s) => {
      if (s === ".map-skill[data-skill]") return skillButtons;
      if (s === "canvas") return [ids.world, ids.minimap];
      return [];
    },
    createElement: (tag) => (tag === "canvas" ? makeCanvas() : new El(tag)),
    addEventListener() {}, removeEventListener() {},
    body: new El("body"), documentElement: new El("html"),
  };
  const sandbox = {
    console, document: documentStub,
    window: {
      innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
      addEventListener() {}, removeEventListener() {},
      requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
      setTimeout: () => 1, clearTimeout: () => {},
      setInterval: () => 1, clearInterval: () => {},
      performance: { now: () => 0 },
      location: { href: "", replace() {}, search: "" },
    },
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    setTimeout: () => 1, clearTimeout: () => {},
    setInterval: () => 1, clearInterval: () => {},
    performance: { now: () => 0 },
    Math, Date, JSON, Map, Set, WeakMap, Array, Object, Number, String, Boolean,
    isNaN, parseInt, parseFloat,
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
  };
  sandbox.window.document = documentStub;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  sandbox.window.__GRAPPLE_TEST_HOOK__ = true;
  sandbox.window.MAP_CONFIG = {
    heroId: HERO.id, name: HERO.name, playerName: "测试", initial: HERO.initial, accent: HERO.accent,
    roster: [HERO], mapTheme: "city", skills: HERO.skills.map((s) => ({ ...s })), locale: ZH,
    duel: false, arena: false, defense: HERO.defense, equipmentBonuses: {}, multiplayer: null,
    finisherId: "", finisher: {},
    finisherLabels: { ready: "就绪", cd: "冷却 {s}s", call: "击败技！" },
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_CODE, sandbox);
  const api = sandbox.window.__grappleTest || sandbox.__grappleTest;
  if (!api) throw new Error("missing test hook");
  return { api, ids };
}

/* ==================== 静态结构 / 三语文案 ==================== */
const UI_KEYS = [
  "UPGRADE_SELECT_HINT", "UPGRADE_CONFIRM_HINT", "UPGRADE_OVERVIEW", "UPGRADE_NO_PREVIEW",
  "UPGRADE_SKILL_BOOST", "UPGRADE_TIER_CHANGE", "UPGRADE_CARD_TAG",
  "STAT_MAX_HP", "STAT_DAMAGE_MULT", "STAT_ATTACK_SPEED", "STAT_CRIT_CHANCE",
  "STAT_SKILL_DAMAGE", "STAT_SKILL_RADIUS", "STAT_SKILL_COOLDOWN", "FLAG_COUNT",
];
UI_KEYS.forEach((key) => {
  check(`文案·${key} 三语齐全`, Boolean(ZH.ui[key] && EN.ui[key] && JA.ui[key]));
});
check("布局·三个升级窗口均有左侧列表与右侧大框",
  ["upgrade-choices", "duel-upgrade-choices", "skill-upgrade-choices"].every((id) =>
    BATTLE_HTML.includes(`id="${id}"`) && BATTLE_HTML.includes('class="upgrade-layout"')) &&
  ["upgrade-detail", "duel-upgrade-detail", "skill-upgrade-detail"].every((id) =>
    BATTLE_HTML.includes(`id="${id}" class="upgrade-detail"`)));
check("布局·左侧一列三卡 + 右侧详情大框",
  MAP_CSS.includes(".upgrade-choice-list{display:flex;flex-direction:column;") &&
  MAP_CSS.includes(".upgrade-layout{display:grid;grid-template-columns:minmax(240px,.85fr) minmax(380px,1.45fr)") &&
  MAP_CSS.includes(".upgrade-detail{min-height:0;overflow:auto"));
check("布局·窗口居中留白且左侧三卡等分主体高度",
  MAP_CSS.includes(".upgrade-overlay{position:fixed;z-index:7;inset:0;display:grid;place-items:center;") &&
  MAP_CSS.includes(".upgrade-panel{width:min(980px,calc(100vw - 32px));height:min(720px,calc(100vh - 120px));display:flex;flex-direction:column;") &&
  MAP_CSS.includes(".upgrade-layout{display:grid;grid-template-columns:minmax(240px,.85fr) minmax(380px,1.45fr);gap:18px;margin-top:18px;align-items:stretch;flex:1;min-height:0}") &&
  MAP_CSS.includes(".upgrade-choice-list .upgrade-choice{flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:center;"));
check("样式·选中预览与绿色提升高亮",
  MAP_CSS.includes(".upgrade-choice-list.has-selection .upgrade-choice:not(.is-selected){opacity:.55") &&
  MAP_CSS.includes(".upgrade-choice-list .upgrade-choice.is-selected{border-color:#5dffab") &&
  MAP_CSS.includes(".upgrade-stat.buffed{border-color:#5dffab88") &&
  MAP_CSS.includes(".upgrade-stat.buffed .stat-value{color:#5dffab"));
check("样式·[hidden] 不被卡片 span 的 display:block 覆盖",
  MAP_CSS.includes(".upgrade-choice b,.upgrade-choice span{display:block}.upgrade-choice [hidden]{display:none}"));
check("预览·沙盒捕获与还原，绝不污染战斗状态",
  MAP_SOURCE.includes("function captureUpgradeSnapshot(): UpgradeSnapshot") &&
  MAP_SOURCE.includes("function restoreUpgradeSnapshot(snap: UpgradeSnapshot)") &&
  MAP_SOURCE.includes("function previewUpgradeEffect(apply: () => void, description: string)") &&
  MAP_SOURCE.includes("restoreUpgradeSnapshot(before);"));
check("交互·首次选中预览，二次确认升级",
  MAP_SOURCE.includes("function bindUpgradeSelection(") &&
  MAP_SOURCE.includes("if (active !== button) {") &&
  MAP_SOURCE.includes("animateUpgradeChoice(container, button);\n    onConfirm();"));
check("技能·展示伤害/范围/冷却与升阶描述变化",
  MAP_SOURCE.includes('{ label: "STAT_SKILL_DAMAGE", key: "damage"') &&
  MAP_SOURCE.includes('{ label: "STAT_SKILL_RADIUS", key: "radius"') &&
  MAP_SOURCE.includes('{ label: "STAT_SKILL_COOLDOWN", key: "cooldown"') &&
  MAP_SOURCE.includes('tu("UPGRADE_TIER_CHANGE")') &&
  MAP_SOURCE.includes("buildSkillUpgradePreview("));

/* ==================== 普通强化窗口：真实点击流程 ==================== */
{
  const { api, ids } = makeRuntime();
  api.showWaveUpgradeForTest();
  const cards = ids["upgrade-choices"].children;
  const detail = ids["upgrade-detail"];
  check("强化·打开即渲染三张卡与全属性总览",
    cards.length === 3 && detail.textContent.includes(ZH.ui.UPGRADE_OVERVIEW) &&
    detail.textContent.includes(ZH.ui.UPGRADE_NO_PREVIEW));
  check("强化·初始三张卡都不显示「已选中」提示",
    cards.every((c) => c.querySelector(".upgrade-choice-confirm") &&
      c.querySelector(".upgrade-choice-confirm").hidden === true));

  const beforeStats = api.getPlayerStatsForTest();
  // 找一张确实改变属性的卡（冷却类只改技能冷却，这里挑属性卡以验证快照）
  let idx = -1;
  for (let i = 0; i < cards.length; i += 1) {
    cards[i].click();
    if (detail.querySelectorAll(".upgrade-stat.buffed").length > 0) { idx = i; break; }
  }
  const chosen = cards[idx];
  check("强化·首次点击只选中预览，不锁定也不真正生效",
    idx >= 0 && chosen.classList.contains("is-selected") &&
    !ids["upgrade-choices"].classList.contains("upgrade-choice-locked") &&
    JSON.stringify(api.getPlayerStatsForTest()) === JSON.stringify(beforeStats));
  check("强化·仅被选中的那张卡显示「已选中 · 再点一次确认」",
    chosen.querySelector(".upgrade-choice-confirm").hidden === false &&
    cards.filter((c) => c !== chosen).every((c) => c.querySelector(".upgrade-choice-confirm").hidden === true));
  check("强化·预览右侧展示绿色变化与「当前 → 升级后」",
    detail.textContent.includes("→") && detail.querySelectorAll(".upgrade-stat.buffed").length > 0 &&
    detail.textContent.includes(ZH.ui.UPGRADE_SKILL_BOOST));

  // 改选另一张卡：预览应跟随切换，仍不生效
  const other = cards[(idx + 1) % 3];
  other.click();
  check("强化·可改选另一张卡，仍未真正生效",
    other.classList.contains("is-selected") && !chosen.classList.contains("is-selected") &&
    JSON.stringify(api.getPlayerStatsForTest()) === JSON.stringify(beforeStats));

  chosen.click();
  chosen.click();
  const afterStats = api.getPlayerStatsForTest();
  const statsChanged = Object.keys(beforeStats).some((key) => afterStats[key] !== beforeStats[key]);
  check("强化·再次点击已选中卡才真正确认升级",
    ids["upgrade-choices"].classList.contains("upgrade-choice-locked") &&
    cards.every((c) => c.classList.contains("upgrade-choice-selected") || c.classList.contains("upgrade-choice-rejected")) &&
    statsChanged);
  check("强化·确认后右侧仍保留变化前后值",
    detail.textContent.includes("→") && detail.querySelectorAll(".upgrade-stat.buffed").length > 0);
  const afterCounts = api.getSelectedUpgradeCounts();
  check("强化·只应用一次，不会重复叠加强化",
    Object.values(afterCounts).reduce((a, b) => a + b, 0) === 1);
  chosen.click();
  check("强化·确认后不能再点其它卡",
    Object.values(api.getSelectedUpgradeCounts()).reduce((a, b) => a + b, 0) === 1);
}

/* ==================== 技能升级窗口：真实点击流程 ==================== */
{
  const { api, ids } = makeRuntime();
  api.grantSkillExperienceForTest(80);
  const cards = ids["skill-upgrade-choices"].children;
  const detail = ids["skill-upgrade-detail"];
  check("技能·打开即渲染 3 个技能与伤害/范围/冷却",
    cards.length === 3 &&
    detail.textContent.includes(ZH.ui.STAT_SKILL_DAMAGE) &&
    detail.textContent.includes(ZH.ui.STAT_SKILL_RADIUS) &&
    detail.textContent.includes(ZH.ui.STAT_SKILL_COOLDOWN));

  const damageBefore = api.getSkillDamageForTest(0);
  const radiusBefore = api.getSkillRadiusForTest(0);
  const cdBefore = api.getSkillCooldownForTest(0);
  const card = cards[0];
  card.click();
  check("技能·首次点击只预览数值变化，技能数据不变",
    card.classList.contains("is-selected") &&
    !ids["skill-upgrade-choices"].classList.contains("upgrade-choice-locked") &&
    api.getSkillDamageForTest(0) === damageBefore &&
    api.getSkillRadiusForTest(0) === radiusBefore &&
    api.getSkillCooldownForTest(0) === cdBefore &&
    detail.querySelectorAll(".upgrade-stat.buffed").length > 0);
  check("技能·预览用绿色标出提升指标与前后值",
    detail.textContent.includes("→") &&
    detail.querySelectorAll(".upgrade-stat.buffed").length > 0);

  card.click();
  const changed = api.getSkillDamageForTest(0) !== damageBefore ||
    api.getSkillRadiusForTest(0) !== radiusBefore ||
    api.getSkillCooldownForTest(0) !== cdBefore;
  check("技能·二次点击确认后数值真正提升",
    changed && ids["skill-upgrade-choices"].classList.contains("upgrade-choice-locked"));

  // 模拟连续升级到 2 阶，验证升阶描述变化
  ids["skill-upgrade-choices"].classList.remove("upgrade-choice-locked");
  let guard = 0;
  while (api.getTier("test-ult") < 2 && guard < 5) {
    guard += 1;
    ids["skill-upgrade-choices"].classList.remove("upgrade-choice-locked");
    ids["skill-upgrade-choices"].children.forEach((c) => c.classList.remove("is-selected"));
    api.grantSkillExperienceForTest(80);
    const upgradeCards = ids["skill-upgrade-choices"].children;
    if (!upgradeCards.length) break;
    upgradeCards[0].click();
    upgradeCards[0].click();
  }
  check("技能·升阶展示描述变化与次数前后值",
    api.getTier("test-ult") >= 2 &&
    ids["skill-upgrade-detail"].textContent.includes(ZH.ui.UPGRADE_TIER_CHANGE) &&
    ids["skill-upgrade-detail"].textContent.includes("攻击 1 次变成攻击 3 次") &&
    ids["skill-upgrade-detail"].textContent.includes("1 → 3"));
}

console.log(`\n升级/装备窗口回归：${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
