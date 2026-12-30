/**
 * 地图事件随波次递增 + 依次波次触发回归测试。
 *
 * 用 DOM stub 真跑 static/app.js，通过 __grappleTest 钩子驱动各 mapTheme 的事件。
 * 覆盖：霓虹城区逐路依次出车、第 5 波起双车连发、医院分批医生、音乐逐把竖琴、
 *       健身房连波壮汉、霓虹海滩浪涌、机场/学校/风谷波次缩放、resetAll 清理。
 *
 * 跑法：node tests/map_events.test.cjs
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
function near(actual, expected, tolerance = 1) {
  return Math.abs(actual - expected) <= tolerance;
}

const LOCALE = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "locale", "zh.json"), "utf8"));
const APP_CODE = fs.readFileSync(path.join(__dirname, "..", "static", "app.js"), "utf8");
const MAP_SOURCE = fs.readFileSync(path.join(__dirname, "..", "frontend", "map.ts"), "utf8").replace(/\r\n/g, "\n");
const EN_LOCALE = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "locale", "en.json"), "utf8"));
const JA_LOCALE = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "locale", "ja.json"), "utf8"));

/* ---------- 最小 DOM stub ---------- */
class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this._text = "";
    this._html = undefined;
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
  set className(v) { this._class = String(v); this._classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this._classes.add(c)); }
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
    { id: "test-ult", name: "大招", kind: "大招", target: "self", action: "generic", cost: 60, cooldown: 20, damage: 0, radius: 0, effect: "", effect_turns: 0, tier_effects: {} },
    { id: "test-e1", name: "一技能", kind: "小技能", target: "enemy", action: "generic", cost: 20, cooldown: 8, damage: 20, radius: 100, effect: "", effect_turns: 0, tier_effects: {} },
    { id: "test-e2", name: "二技能", kind: "小技能", target: "self", action: "generic", cost: 20, cooldown: 8, damage: 0, radius: 0, effect: "", effect_turns: 0, tier_effects: {} },
  ],
};

function makeApi(mapTheme) {
  const hero = HERO;
  const ids = {};
  ELEMENT_IDS.forEach((id) => { ids[id] = new El("div"); });
  ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay", "pickup-prompt", "final-wave"].forEach((id) => { ids[id].hidden = true; });
  ids.world = makeCanvas();
  ids.minimap = makeCanvas();
  const skillButtons = hero.skills.map((skill) => {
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
    heroId: hero.id, name: hero.name, playerName: "测试", initial: hero.initial, accent: hero.accent,
    roster: [hero], mapTheme, skills: hero.skills.map((s) => ({ ...s })), locale: LOCALE,
    duel: false, arena: false, defense: hero.defense, equipmentBonuses: {}, multiplayer: null,
    finisherId: "", finisher: {},
    finisherLabels: { ready: "就绪", cd: "冷却 {s}s", call: "击败技！" },
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_CODE, sandbox);
  const api = sandbox.window.__grappleTest || sandbox.__grappleTest;
  if (!api) throw new Error("missing test hook");
  function step(dt = 0.05) {
    api.step(dt);
    // 自动关闭升级面板（击杀事件单位会给经验），保持事件队列推进
    api.setWaveState("active");
    ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay"].forEach((id) => { ids[id].hidden = true; });
  }
  function advance(seconds, dt = 0.05) {
    for (let elapsed = 0; elapsed < seconds; elapsed += dt) step(dt);
  }
  return { api, step, advance };
}

/* ==================== 场地死亡原因三语与伤害路径 ==================== */
{
  const deathKeys = ["RUN_DEATH_GYM_RUSHER", "RUN_DEATH_PLANE"];
  for (const key of deathKeys) {
    check(`死因·${key} 三语齐全`, Boolean(LOCALE.ui[key] && EN_LOCALE.ui[key] && JA_LOCALE.ui[key]),
      JSON.stringify([LOCALE.ui[key], EN_LOCALE.ui[key], JA_LOCALE.ui[key]]));
  }
  check("死因·健身房壮汉伤害传入专属死因",
    MAP_SOURCE.includes("applyEventDamage(victim, damage, locale.ui.RUN_DEATH_GYM_RUSHER)"));
  check("死因·飞机伤害传入专属死因",
    MAP_SOURCE.includes("applyEventDamage(target, damage, locale.ui.RUN_DEATH_PLANE)"));
  check("死因·通用事件伤害支持专属死因",
    MAP_SOURCE.includes("function applyEventDamage(target: CombatTarget, damage: number, deathCause?: string)") &&
    MAP_SOURCE.includes("if (target.player) return applyPlayerDamage(damage, undefined, deathCause)"));
  check("强化·每次打开普通强化面板先解锁并清除旧动画",
    /function showWaveUpgrade\(\): void \{\s*resetUpgradeChoices\(upgradeChoices\);/.test(MAP_SOURCE) &&
    MAP_SOURCE.includes("item.disabled = false;") &&
    MAP_SOURCE.includes('container.classList.remove("upgrade-choice-locked", "has-selection");') &&
    MAP_SOURCE.includes('item.classList.remove("upgrade-choice-selected", "upgrade-choice-rejected", "is-selected");'));
  check("强化·Duel 面板每次打开先重置卡片状态",
    /function showDuelUpgrade\(\): void \{\s*if \(duelUpgradeChoices\) resetUpgradeChoices\(duelUpgradeChoices\);/.test(MAP_SOURCE));
}

/* ==================== 波次强度通用曲线 ==================== */
{
  const { api } = makeApi("city");
  check("事件·强度随波数递增", api.getEventIntensity() === 1 || api.getEventIntensity() > 1, api.getEventIntensity());
  api.setWave(1);
  const base1 = api.getEventBaseInterval();
  const warn1 = api.getEventWarningDuration();
  const gap1 = api.getEventVolleyGap();
  api.setWave(8);
  check("事件·冷却随波数缩短", api.getEventBaseInterval() < base1, `${base1} -> ${api.getEventBaseInterval()}`);
  check("事件·预警随波数缩短", api.getEventWarningDuration() < warn1, `${warn1} -> ${api.getEventWarningDuration()}`);
  check("事件·连发间隔随波数缩短", api.getEventVolleyGap() < gap1, `${gap1} -> ${api.getEventVolleyGap()}`);
}

/* ==================== 霓虹城区：每条路依次冲出车 ==================== */
{
  const { api, step } = makeApi("city");
  api.setWaveState("active");
  api.setWave(1);
  const roadCount = api.getRoadCount();
  check("城区·5 条道路", roadCount === 5, roadCount);
  api.startMapEvent();
  check("城区·触发后排入逐路车次队列", api.getEventVolleyCount() === roadCount, api.getEventVolleyCount());
  check("城区·触发瞬间尚未出车", api.getTrafficCars().length === 0, api.getTrafficCars().length);
  step(0.05);
  check("城区·第 1 条路先出 1 辆车", api.getTrafficCars().length === 1, api.getTrafficCars().length);
  step(0.9);
  check("城区·依次第 2 条路出车", api.getTrafficCars().length === 2, api.getTrafficCars().length);
  for (let index = 0; index < 90; index += 1) step(0.05);
  check("城区·全部 5 条路依次出车完毕", api.getTrafficSpawnedCount() === roadCount, api.getTrafficSpawnedCount());
  check("城区·队列清空", api.getEventVolleyActive() === false && api.getEventVolleyCount() === 0, api.getEventVolleyCount());
}

{
  const { api, step } = makeApi("city");
  api.setWaveState("active");
  api.setWave(1);
  api.startMapEvent();
  for (let index = 0; index < 20; index += 1) step(0.05);
  const slowMax = Math.max(...api.getTrafficCars().map((car) => Math.hypot(car.vx, car.vy)));
  api.resetAll();
  api.setWaveState("active");
  api.setWave(8);
  api.startMapEvent();
  for (let index = 0; index < 20; index += 1) step(0.05);
  const fastMax = Math.max(...api.getTrafficCars().map((car) => Math.hypot(car.vx, car.vy)));
  check("城区·车速随波数提高", fastMax > slowMax + 100, `${slowMax.toFixed(1)} -> ${fastMax.toFixed(1)}`);
}

{
  const { api, step } = makeApi("city");
  api.setWaveState("active");
  api.setWave(5);
  api.startMapEvent();
  const roads = api.getRoadCount();
  check("城区·5 波起先排入 5 路首发车次", api.getEventVolleyCount() === roads, api.getEventVolleyCount());
  for (let index = 0; index < 75; index += 1) step(0.05);
  check("城区·5 波每条路累计冲出 2 辆车", api.getTrafficSpawnedCount() === roads * 2, api.getTrafficSpawnedCount());
  api.resetAll();
  check("城区·resetAll 清空车流与队列", api.getTrafficCars().length === 0 && api.getEventVolleyCount() === 0 &&
      !api.getEventVolleyActive() && api.getTrafficSpawnedCount() === 0,
    JSON.stringify([api.getTrafficCars().length, api.getEventVolleyCount(), api.getEventVolleyActive(), api.getTrafficSpawnedCount()]));
}

/* ==================== 医院：分批麻醉医生 ==================== */
{
  const { api, step } = makeApi("hospital");
  api.setWaveState("active");
  api.setWave(1);
  api.startMapEvent();
  check("医院·1 波排入 2 批医生", api.getEventVolleyCount() === 2, api.getEventVolleyCount());
  step(0.05);
  check("医院·第 1 批 2 名医生", api.getEnemyCount() === 2, api.getEnemyCount());
  for (let index = 0; index < 20; index += 1) step(0.05);
  check("医院·1 波共 4 名医生", api.getEnemyCount() === 4, api.getEnemyCount());
  const hp1 = api.getEnemyHp(0);
  api.resetAll();
  api.setWaveState("active");
  api.setWave(6);
  api.startMapEvent();
  for (let index = 0; index < 60; index += 1) step(0.05);
  check("医院·6 波 5 批共 25 名医生", api.getEnemyCount() === 25, api.getEnemyCount());
  check("医院·医生血量随波数提高", api.getEnemyHp(0) > hp1 * 2, `${hp1} -> ${api.getEnemyHp(0)}`);
}

/* ==================== 音乐：逐把竖琴 ==================== */
{
  const { api, step } = makeApi("music");
  api.setWaveState("active");
  api.setWave(1);
  api.startMapEvent();
  check("音乐·1 波排入 3 把竖琴", api.getEventVolleyCount() === 3, api.getEventVolleyCount());
  step(0.05);
  check("音乐·逐把落地（先 1 把）", api.getHarpFields().length === 1, api.getHarpFields().length);
  for (let index = 0; index < 25; index += 1) step(0.05);
  check("音乐·1 波共落 3 把竖琴", api.getHarpFields().length === 3, api.getHarpFields().length);
  const base = api.getHarpFields()[0];
  api.resetAll();
  api.setWaveState("active");
  api.setWave(8);
  api.startMapEvent();
  for (let index = 0; index < 25; index += 1) step(0.05);
  const high = api.getHarpFields()[0];
  check("音乐·高波次竖琴范围扩大", high.radius > base.radius, `${base.radius} -> ${high.radius}`);
  check("音乐·高波次竖琴伤害提高", high.damage > base.damage, `${base.damage} -> ${high.damage}`);
  check("音乐·高波次竖琴持续更久", high.duration > base.duration, `${base.duration} -> ${high.duration}`);
}

/* ==================== 健身房：连波壮汉 ==================== */
{
  const { api, step } = makeApi("gym");
  api.setWaveState("active");
  api.setWave(1);
  api.startMapEvent();
  check("健身房·1 波排入 2 批", api.getEventVolleyCount() === 2, api.getEventVolleyCount());
  step(0.05);
  check("健身房·第 1 批 3 名壮汉", api.getGymRusherCount() === 3, api.getGymRusherCount());
  for (let index = 0; index < 25; index += 1) step(0.05);
  check("健身房·1 波共 6 名壮汉", api.getGymRusherCount() === 6, api.getGymRusherCount());
  const hp1 = api.getEnemyHp(0);
  api.resetAll();
  api.setWaveState("active");
  api.setWave(6);
  api.startMapEvent();
  for (let index = 0; index < 60; index += 1) step(0.05);
  check("健身房·6 波 5 批共 30 名壮汉", api.getGymRusherCount() === 30, api.getGymRusherCount());
  check("健身房·壮汉血量随波数提高", api.getEnemyHp(0) > hp1 * 2, `${hp1} -> ${api.getEnemyHp(0)}`);
}

/* ==================== 霓虹海滩：依次拍岸的霓虹浪涌 ==================== */
{
  const { api, step } = makeApi("neon_beach");
  api.setWaveState("active");
  api.setWave(1);
  api.startMapEvent();
  step(0.05);
  check("海滩·1 波先来 1 道浪涌", api.getTrafficCars().length === 1, api.getTrafficCars().length);
  check("海滩·浪涌标记为 surge", api.getTrafficCars()[0].surge === true, JSON.stringify(api.getTrafficCars()[0]));
  for (let index = 0; index < 25; index += 1) step(0.05);
  check("海滩·1 波共 2 道浪涌", api.getTrafficCars().length === 2, api.getTrafficCars().length);
  api.resetAll();
  api.setWaveState("active");
  api.setWave(6);
  api.startMapEvent();
  for (let index = 0; index < 60; index += 1) step(0.05);
  check("海滩·6 波 5 道浪涌", api.getTrafficCars().length === 5, api.getTrafficCars().length);
}

/* ==================== 机场 / 学校 / 风谷波次缩放 ==================== */
{
  const { api } = makeApi("airport");
  api.setWave(1);
  api.scheduleAirportForWave();
  const target1 = api.getAirportFlightsTarget();
  api.setWave(5);
  api.scheduleAirportForWave();
  const target5 = api.getAirportFlightsTarget();
  api.setWave(9);
  api.scheduleAirportForWave();
  const target9 = api.getAirportFlightsTarget();
  check("机场·航班目标随波数增加", target1 < target5 && target5 < target9, `${target1}/${target5}/${target9}`);
  check("机场·航班上限 16", target9 === 16, target9);
}

{
  const { api, step } = makeApi("school");
  api.setWave(1);
  api.setSchoolClassTimer(0.01);
  step(0.05);
  const duration1 = api.getSchoolClassDuration();
  api.resetAll();
  api.setWave(8);
  api.setSchoolClassTimer(0.01);
  step(0.05);
  const duration8 = api.getSchoolClassDuration();
  check("学校·上课时长随波数延长", duration8 > duration1, `${duration1} -> ${duration8}`);
}

{
  const { api } = makeApi("windy_valley");
  api.setWave(1);
  api.syncValleyTornadoes();
  check("风谷·1 波 3 个龙卷风", api.getValleyTornadoCount() === 3, api.getValleyTornadoCount());
  api.setWave(7);
  api.syncValleyTornadoes();
  check("风谷·7 波 5 个龙卷风", api.getValleyTornadoCount() === 5, api.getValleyTornadoCount());
  api.setWave(20);
  api.syncValleyTornadoes();
  check("风谷·龙卷风上限 8 个", api.getValleyTornadoCount() === 8, api.getValleyTornadoCount());
}

console.log(`\n地图事件回归：${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
