/**
 * 被动进度条绑定回归测试。
 *
 * 校验 app.py 中全部英雄的 passive.id 都在 static/app.js 的 getPassiveMeter()
 * 中有专属分支（不会落到默认 "0" 空条），并验证新英雄的层数/充能能实时反映到条子上。
 *
 * 跑法：node tests/passive_meter.test.cjs
 */
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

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

const ROOT = path.join(__dirname, "..");
const LOCALE = JSON.parse(fs.readFileSync(path.join(ROOT, "locale", "zh.json"), "utf8"));
const APP_CODE = fs.readFileSync(path.join(ROOT, "static", "app.js"), "utf8");
const APP_PY = fs.readFileSync(path.join(ROOT, "app.py"), "utf8");
const MAP_TS = fs.readFileSync(path.join(ROOT, "frontend", "map.ts"), "utf8");
/** 探针英雄的主色：故意避开所有真实被动条子的配色，便于识别是否落回 default。 */
const DEFAULT_COLOR = "#8b9bb4";

/* ---------- 最小 DOM stub ---------- */
class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this._text = "";
    this._class = "";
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
  }
  set className(v) { this._class = String(v); }
  get className() { return this._class; }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set innerHTML(v) { this._text = String(v); }
  get innerHTML() { return this._text; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  remove() {}
  insertBefore(node) { this.children.unshift(node); }
  addEventListener() {}
  removeEventListener() {}
  click() {}
  focus() {}
  blur() {}
  setAttribute(k, v) { this[k] = v; }
  getAttribute(k) { return this[k]; }
  removeAttribute(k) { delete this[k]; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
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
  "pickup-key", "pickup-label", "pickup-prompt", "retry-run", "run-level", "run-over-overlay", "run-over-title", "run-over-description", "run-death-description", "run-over-home", "shield-bar",
  "skill-exp-bar", "skill-exp-label", "skill-upgrade-choices", "skill-upgrade-overlay",
  "skill-upgrade-subtitle", "skill-upgrade-title", "touch-mode-toggle", "upgrade-choices",
  "upgrade-detail", "skill-upgrade-detail", "duel-upgrade-detail",
  "upgrade-overlay", "wave-subtitle", "wave-title",
];

function makeApi(passive, heroId = "meter_probe") {
  const ids = {};
  ELEMENT_IDS.forEach((id) => { ids[id] = new El("div"); });
  ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay", "pickup-prompt", "final-wave"].forEach((id) => { ids[id].hidden = true; });
  ids.world = makeCanvas();
  ids.minimap = makeCanvas();
  const documentStub = {
    hidden: false,
    getElementById: (id) => ids[id] || null,
    querySelector: (s) => {
      if (s === "#world") return ids.world;
      if (s === "#minimap") return ids.minimap;
      const m = /^#([a-z-]+)$/.exec(s);
      return m ? (ids[m[1]] || null) : null;
    },
    querySelectorAll: (s) => (s === "canvas" ? [ids.world, ids.minimap] : []),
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
  const hero = {
    id: heroId, name: "测试", initial: "测", accent: "volt",
    palette: { main: DEFAULT_COLOR, light: "#b9f8ff", dark: "#125b66" }, defense: 50,
    combat: {
      speed: 240, basic_range: 250, basic_damage: 20, basic_effect: "", basic_effect_turns: 0,
      basic_beam: { color: "#ffffff", duration: 0.2 },
      basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
      bot_skill_effect: "", bot_skill_effect_turns: 0, bot_skill_damage_scale: 1.8, thorns_damage: 0,
    },
    passive, stats: { 攻击: 50, 防御: 50, 机动: 50 }, skills: [], price: 0, locked: false,
  };
  sandbox.window.MAP_CONFIG = {
    heroId: hero.id, name: hero.name, playerName: "测试", initial: hero.initial, accent: hero.accent,
    roster: [hero], mapTheme: "city", skills: [], locale: LOCALE,
    duel: false, arena: false, defense: hero.defense, equipmentBonuses: {}, multiplayer: null,
    finisherId: "", finisher: {},
    finisherLabels: { ready: "就绪", cd: "冷却 {s}s", call: "击败技！" },
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_CODE, sandbox);
  const api = sandbox.window.__grappleTest || sandbox.__grappleTest;
  if (!api) throw new Error("missing test hook");
  return api;
}

function near(actual, expected, tolerance = 0.001) {
  return Math.abs(actual - expected) <= tolerance;
}

function runTests() {
/* ==================== 全英雄 passive.id 覆盖 ==================== */
{
  const heroPassiveIds = [...APP_PY.matchAll(/"passive"\s*:\s*\{\s*"id"\s*:\s*"([a-z0-9_]+)"/g)].map((m) => m[1]);
  const meterStart = MAP_TS.indexOf("function getPassiveMeter");
  const meterBody = MAP_TS.slice(meterStart, MAP_TS.indexOf("\n}\n", meterStart));
  const caseIds = [...meterBody.matchAll(/case "([a-z0-9_]+)"/g)].map((m) => m[1]);
  check("英雄被动数量与条子分支数量一致", heroPassiveIds.length === 20 && caseIds.length === 20,
    `heroes=${heroPassiveIds.length}, cases=${caseIds.length}`);
  const missing = heroPassiveIds.filter((id) => !caseIds.includes(id));
  check("全部 20 个被动 ID 都绑定了条子分支", missing.length === 0, `missing=${missing.join(",")}`);

  // 逐个建沙箱，确认没有一个被动落回默认的 "0" 空条分支
  for (const id of heroPassiveIds) {
    const api = makeApi({ id, name: "被动", description: "d" });
    const meter = api.getPassiveMeter();
    check(`被动条子有专属配色 · ${id}`, meter.color !== DEFAULT_COLOR, JSON.stringify(meter));
  }
}

/* ==================== 乐队少女 · Rock'n Roll! ==================== */
{
  const api = makeApi({
    id: "band_rock_roll", name: "Rock'n Roll!", description: "d",
    max_stacks: 100, full_stack_bonus: 5, decay_delay: 5, decay_rate: 1,
  }, "band_girl");
  check("乐队·初始 0 层空弧粉色条", api.getPassiveMeter().value === "0" &&
    near(api.getPassiveMeter().progress, 0) && api.getPassiveMeter().color === "#ff5c93",
    JSON.stringify(api.getPassiveMeter()));
  api.setBandStacks(50);
  check("乐队·50 层半圈", api.getPassiveMeter().value === "50" &&
    near(api.getPassiveMeter().progress, 0.5), JSON.stringify(api.getPassiveMeter()));
  api.setBandStacks(100);
  check("乐队·满 100 层满弧变金", api.getPassiveMeter().value === "100" &&
    near(api.getPassiveMeter().progress, 1) && api.getPassiveMeter().color === "#ffe066",
    JSON.stringify(api.getPassiveMeter()));
  api.setBandStacks(105);
  check("乐队·满层额外 5 层仍保持满弧", api.getPassiveMeter().value === "105" &&
    near(api.getPassiveMeter().progress, 1), JSON.stringify(api.getPassiveMeter()));
}

/* ==================== 飞索超人 · 高空充能 ==================== */
{
  const api = makeApi({ id: "grapple_perch", name: "高空充能", description: "d" }, "grapple");
  check("飞索·初始 0 层", api.getPassiveMeter().value === "0" &&
    near(api.getPassiveMeter().progress, 0) && api.getPassiveMeter().color === "#ff8a3d");
  api.setGrappleEnergyStacks(7);
  check("飞索·7 层显示 0.7 圈", api.getPassiveMeter().value === "7" &&
    near(api.getPassiveMeter().progress, 0.7));
  api.setGrappleEnergyStacks(12);
  check("飞索·超过 10 层按 10 层循环", api.getPassiveMeter().value === "12" &&
    near(api.getPassiveMeter().progress, 0.2));
}

/* ==================== 血月死神 · 以血养血 ==================== */
{
  const api = makeApi({
    id: "blood_reaper_passive", name: "以血养血", description: "d",
    on_kill: { lifesteal: 0.02, max_hp: 10 }, uncapped: ["max_hp"], lifesteal_cap: 1,
  }, "blood_reaper");
  api.setPassiveKills(13);
  check("血月·13 层击杀加成与循环进度", api.getPassiveMeter().value === "13" &&
    near(api.getPassiveMeter().progress, 0.3) && api.getPassiveMeter().color === "#ff526f",
    JSON.stringify(api.getPassiveMeter()));
}

/* ==================== 零号壁垒 · 绝对装甲 ==================== */
{
  const api = makeApi({
    id: "absolute_armor", name: "绝对装甲", description: "d",
    armor_per_hit: 0.01, armor_max_stacks: 10, armor_shield_ratio: 0.15, armor_shield_duration: 5,
  }, "void_bastion");
  api.setArmorCharges(6);
  check("零号·6/10 装甲充能", api.getPassiveMeter().value === "6" &&
    near(api.getPassiveMeter().progress, 0.6) && api.getPassiveMeter().color === "#8bdcff",
    JSON.stringify(api.getPassiveMeter()));
  api.setArmorCharges(10);
  check("零号·满 10 层满弧", api.getPassiveMeter().value === "10" &&
    near(api.getPassiveMeter().progress, 1));
}

/* ==================== 光暗双生 · 光暗充能 ==================== */
{
  const api = makeApi({ id: "ld_duality_charge", name: "光暗充能", description: "d", charge_duration: 30, charge_max: 1 }, "light_dark");
  check("光暗·初始 0/0", api.getPassiveMeter().value === "0/0" &&
    near(api.getPassiveMeter().progress, 0), JSON.stringify(api.getPassiveMeter()));
  api.setLdCharge(1, 0);
  check("光暗·光充能", api.getPassiveMeter().value === "1/0" &&
    near(api.getPassiveMeter().progress, 0.5) && api.getPassiveMeter().color === "#ffe9a8",
    JSON.stringify(api.getPassiveMeter()));
  api.setLdCharge(0, 1);
  check("光暗·暗充能", api.getPassiveMeter().value === "0/1" &&
    near(api.getPassiveMeter().progress, 0.5) && api.getPassiveMeter().color === "#b388ff",
    JSON.stringify(api.getPassiveMeter()));
  api.setLdCharge(1, 1);
  check("光暗·双满", api.getPassiveMeter().value === "1/1" &&
    near(api.getPassiveMeter().progress, 1), JSON.stringify(api.getPassiveMeter()));
}

/* ==================== 糖果女孩 · 爱吃糖（回归） ==================== */
{
  const api = makeApi({ id: "candy_girl_sugar", name: "爱吃糖", description: "d", every_kills: 10 }, "candy_girl");
  api.setPassiveKills(15);
  check("糖果·每 10 杀进度条不受影响", api.getPassiveMeter().value === "5" &&
    near(api.getPassiveMeter().progress, 0.5) && api.getPassiveMeter().color === "#ff9ecb",
    JSON.stringify(api.getPassiveMeter()));
}
}

runTests();
console.log(`\n被动条子测试：${passed} 通过，${failed} 失败`);
if (failed > 0) process.exit(1);
