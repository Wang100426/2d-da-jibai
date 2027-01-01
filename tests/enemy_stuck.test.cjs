/**
 * 敌人「被击退卡墙」回归测试。
 *
 * 根因：击退用半径 17 判定阻挡，而敌人移动/寻路用半径 24 判定阻挡。
 * 敌人被击退到距墙 17~24 的位置后就落进死角：之后 moveEnemyToward 的每一步
 * 都被 isEnemyPositionBlocked 拒绝，敌人永久原地冻结。
 * 修复：击退改用与移动一致的 ENEMY_PATH_RADIUS（24）判定；同时对齐龙卷风落点、牵引、
 * 小兵生成等处的阻挡半径，双刀换位 / 超投向等直接改坐标的技能先校验落点再写入。
 *
 * 跑法：node tests/enemy_stuck.test.cjs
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

const LOCALE = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "locale", "zh.json"), "utf8"));
const APP_CODE = fs.readFileSync(path.join(__dirname, "..", "static", "app.js"), "utf8");
const MAP_SOURCE = fs.readFileSync(path.join(__dirname, "..", "frontend", "map.ts"), "utf8").replace(/\r\n/g, "\n");

/* ---------- 最小 DOM stub（与 boss_enemy.test.cjs 同款） ---------- */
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
    duel: false, arena: false, defense: hero.defense, techBonuses: {}, multiplayer: null,
    finisherId: "", finisher: {},
    finisherLabels: { ready: "就绪", cd: "冷却 {s}s", call: "击败技！" },
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_CODE, sandbox);
  const api = sandbox.window.__grappleTest || sandbox.__grappleTest;
  if (!api) throw new Error("missing test hook");
  function step(dt = 0.05) {
    api.step(dt);
    ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay"].forEach((id) => { ids[id].hidden = true; });
  }
  api.setWaveState("active");
  return { api, step };
}

/** 墙：左立面 x = 700，y 500..920，宽 180。敌人从左侧 (620, 700) 被向右击退。 */
const WALL = { x: 700, y: 500, w: 180, h: 420, type: "building" };
const WALL_LEFT = WALL.x;

/* ==================== 静态结构 ==================== */
{
  check("定义统一敌人碰撞半径 ENEMY_PATH_RADIUS = 24", /const ENEMY_PATH_RADIUS = 24;/.test(MAP_SOURCE));
  check("isEnemyPositionBlocked 默认用 ENEMY_PATH_RADIUS", /function isEnemyPositionBlocked\(x: number, y: number, radius = ENEMY_PATH_RADIUS\)/.test(MAP_SOURCE));
  check("击退用 isEnemyPositionBlocked 而非 17 半径 blockedByRects", MAP_SOURCE.includes("if (isEnemyPositionBlocked(nextX, nextY)) break;") && !MAP_SOURCE.includes("blockedByRects(nextX, nextY, 17)"));
  check("双刀换位先校验落点再写入", /const nextX = Math\.max\(ENEMY_PATH_RADIUS,[\s\S]{0,260}if \(!isEnemyPositionBlocked\(nextX, nextY\)\) \{\s*enemy\.x = nextX;\s*enemy\.y = nextY;\s*\}[\s\S]{0,120}knockbackEnemyInDirection\(enemy, skill\.knockback/.test(MAP_SOURCE));
  check("超投落位先校验落点再写入", /player\.y \+ Math\.max\(0, enemy\.y - player\.y\) \+ 240 \* dt\)\);\s*if \(!isEnemyPositionBlocked\(nextX, nextY\)\) \{\s*enemy\.x = nextX;\s*enemy\.y = nextY;\s*\}/.test(MAP_SOURCE));
  check("三阶牵引不会把敌人拉进障碍", /const pullStep = Math\.min\([\s\S]{0,500}if \(!isEnemyPositionBlocked\(nextX, nextY\)\) \{\s*enemy\.x = nextX;\s*enemy\.y = nextY;\s*\}/.test(MAP_SOURCE));
  check("龙卷风落点对敌人用统一的 ENEMY_PATH_RADIUS", /enemy \? isEnemyPositionBlocked\(px, py\) : collides\(px, py\)/.test(MAP_SOURCE));
  check("小兵生成用统一的 ENEMY_PATH_RADIUS", !/isEnemyPositionBlocked\(x, y, 14\)/.test(MAP_SOURCE) && /isEnemyPositionBlocked\(x, y, ENEMY_PATH_RADIUS\)/.test(MAP_SOURCE));
}

/* ==================== 击退不会把敌人留在移动死角 ==================== */
{
  const { api, step } = makeApi("city");
  api.setTestObstacles([WALL]);
  api.setPlayerPosition(300, 700);
  api.spawnEnemy(620, 700, 5000);
  check("初始位置合法（距墙 80）", api.isEnemyBlockedForTest(620, 700) === false);

  api.knockbackEnemyForTest(0, 300, 1, 0);
  const knocked = api.getEnemyRoster()[0];
  check("击退确实推动了敌人", knocked.x > 640, knocked.x);
  check("击退后停在墙外 >= 24 像素", WALL_LEFT - knocked.x >= 24, (WALL_LEFT - knocked.x).toFixed(2));
  check("击退后的位置在移动判定中可行走", api.isEnemyBlockedForTest(knocked.x, knocked.y) === false, `${knocked.x.toFixed(2)}, ${knocked.y.toFixed(2)}`);

  for (let i = 0; i < 10; i += 1) step(0.05);
  const moved = api.getEnemyRoster()[0];
  check("击退后敌人能继续移动（不再卡死）", moved.x < knocked.x - 5, `${knocked.x.toFixed(1)} → ${moved.x.toFixed(1)}`);
}

/* ==================== 连续多次击退贴墙也不会被推进死角 ==================== */
{
  const { api, step } = makeApi("city");
  api.setTestObstacles([WALL]);
  api.setPlayerPosition(300, 700);
  api.spawnEnemy(620, 700, 5000);
  for (let i = 0; i < 6; i += 1) api.knockbackEnemyForTest(0, 300, 1, 0);
  const pinned = api.getEnemyRoster()[0];
  check("连续击退后仍停在墙外 >= 24", WALL_LEFT - pinned.x >= 24, (WALL_LEFT - pinned.x).toFixed(2));
  check("连续击退后位置仍可行走", api.isEnemyBlockedForTest(pinned.x, pinned.y) === false, `${pinned.x.toFixed(2)}, ${pinned.y.toFixed(2)}`);
  for (let i = 0; i < 12; i += 1) step(0.05);
  const after = api.getEnemyRoster()[0];
  check("连续击退后仍能朝玩家移动", after.x < pinned.x - 5, `${pinned.x.toFixed(1)} → ${after.x.toFixed(1)}`);
}

/* ==================== Boss 体积大也不会卡墙 ==================== */
{
  const { api, step } = makeApi("city");
  api.setTestObstacles([WALL]);
  api.setPlayerPosition(300, 700);
  api.spawnEnemy(620, 700, 9000, "boss");
  api.knockbackEnemyForTest(0, 400, 1, 0);
  const boss = api.getEnemyRoster()[0];
  check("Boss 击退后距墙 >= 24", WALL_LEFT - boss.x >= 24, (WALL_LEFT - boss.x).toFixed(2));
  check("Boss 击退后位置可行走", api.isEnemyBlockedForTest(boss.x, boss.y) === false);
  for (let i = 0; i < 40; i += 1) step(0.05);
  const bossAfter = api.getEnemyRoster()[0];
  check("Boss 击退后仍能缓慢移动", bossAfter.x < boss.x - 2, `${boss.x.toFixed(1)} → ${bossAfter.x.toFixed(1)}`);
}

/* ==================== 地图边界同样不会卡死 ==================== */
{
  const { api, step } = makeApi("city");
  api.setTestObstacles([]);
  api.setPlayerPosition(300, 700);
  api.spawnEnemy(30, 300, 5000);
  api.knockbackEnemyForTest(0, 200, -1, 0);
  const edge = api.getEnemyRoster()[0];
  check("击退到地图边缘时停在 >= 24", edge.x >= 24 - 1e-6, edge.x.toFixed(2));
  check("边缘位置可行走", api.isEnemyBlockedForTest(edge.x, edge.y) === false);
  for (let i = 0; i < 10; i += 1) step(0.05);
  const edgeMoved = api.getEnemyRoster()[0];
  check("贴边后敌人仍能动", edgeMoved.x > edge.x + 5, `${edge.x.toFixed(1)} → ${edgeMoved.x.toFixed(1)}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
