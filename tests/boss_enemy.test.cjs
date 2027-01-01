/**
 * 新怪物种类 Boss 回归测试。
 *
 * 覆盖：第 5 波首现、每 3 波刷出一只 Boss（不占小怪名额）、血量/伤害极高且移速很慢、
 *       击败给大量技能经验并计入击杀分类、三语名称与提示文案齐全。
 *
 * 跑法：node tests/boss_enemy.test.cjs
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
const EN_LOCALE = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "locale", "en.json"), "utf8"));
const JA_LOCALE = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "locale", "ja.json"), "utf8"));
const APP_CODE = fs.readFileSync(path.join(__dirname, "..", "static", "app.js"), "utf8");
const MAP_SOURCE = fs.readFileSync(path.join(__dirname, "..", "frontend", "map.ts"), "utf8").replace(/\r\n/g, "\n");

/* ---------- 最小 DOM stub（与 map_events.test.cjs 同款） ---------- */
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
  return { api, step };
}

/** 让当前处于 starting 的波次推进到下一波，并跑一小段时间让刷怪开始。 */
function advanceIntoWave(api, step, waveBefore, seconds = 2) {
  api.setWave(waveBefore);
  api.setWaveState("starting");
  for (let elapsed = 0; elapsed < seconds; elapsed += 0.1) step(0.1);
}

/* ==================== 静态结构 ==================== */
{
  check("EnemyUnit.kind 包含 boss", /kind: "grunt" \| "runner" \| "brute" \| "doctor" \| "dummy" \| "boss"/.test(MAP_SOURCE));
  check("定义 Boss 首现波次 5 与间隔 3", /const BOSS_FIRST_WAVE = 5;/.test(MAP_SOURCE) && /const BOSS_WAVE_INTERVAL = 3;/.test(MAP_SOURCE));
  check("定义 Boss 基础数值（血厚/高伤/慢速）", /const BOSS_BASE = \{ hp: 3000, attack: 46, speed: 20 \};/.test(MAP_SOURCE));
  check("Boss 血量成长比小怪更陡", /const hpScale = 1 \+ waveStep \* 0\.24 \+ waveStep \* waveStep \* 0\.05;/.test(MAP_SOURCE));
  check("定义 Boss 经验常量 420", /const BOSS_EXPERIENCE = 420;/.test(MAP_SOURCE));
  check("存在 spawnBossForWave", /function spawnBossForWave\(\): void/.test(MAP_SOURCE));
  check("startWave 按首现波次 + 3 波间隔调用 spawnBossForWave", /bossWave = wave >= BOSS_FIRST_WAVE && \(wave - BOSS_FIRST_WAVE\) % BOSS_WAVE_INTERVAL === 0;[\s\S]{0,120}spawnBossForWave\(\);/.test(MAP_SOURCE));
  check("存在 drawBossEnemy 绘制分支", /function drawBossEnemy\(enemy: EnemyUnit\)/.test(MAP_SOURCE) && /enemy\.kind === "boss"[\s\S]{0,60}drawBossEnemy\(enemy\)/.test(MAP_SOURCE));
  check("Boss 使用独立攻击间隔与攻击范围", /BOSS_ATTACK_INTERVAL/.test(MAP_SOURCE) && /BOSS_ATTACK_RANGE/.test(MAP_SOURCE));
  check("击杀统计包含 boss 分类", /type RunKillCategory = [^;]*"boss"/.test(MAP_SOURCE) && /boss: "RUN_KILL_BOSS"/.test(MAP_SOURCE));
  check("剧情波次不刷 Boss（spawnBossForWave 在剧情 return 之后）", MAP_SOURCE.indexOf("if (storyWaves.length > 0) {") < MAP_SOURCE.indexOf("spawnBossForWave();"));
}

/* ==================== 三语文案 ==================== */
{
  const packs = [["zh", LOCALE], ["en", EN_LOCALE], ["ja", JA_LOCALE]];
  for (const [lang, pack] of packs) {
    const toast = pack.battle.templates["event.boss_arrives"];
    check(`${lang}: battle.templates 有 event.boss_arrives 且含 {wave}`, typeof toast === "string" && toast.includes("{wave}"));
    check(`${lang}: battle.messages 有 首领`, typeof pack.battle.messages["首领"] === "string" && pack.battle.messages["首领"].length > 0);
    check(`${lang}: ui.RUN_KILL_BOSS 存在`, typeof pack.ui.RUN_KILL_BOSS === "string" && pack.ui.RUN_KILL_BOSS.length > 0);
  }
}

/* ==================== 第 5 波首只 Boss ==================== */
{
  const { api, step } = makeApi("city");
  // 初始 breakTimer=1.5：0.8 秒后才会进入第 5 波，再等刷怪计时器弹出小怪
  advanceIntoWave(api, step, 4, 2.4);
  check("第 5 波开始", api.getWave() === 5, api.getWave());
  const roster = api.getEnemyRoster();
  const boss = roster.find((enemy) => enemy.kind === "boss");
  check("第 5 波刷出 Boss", !!boss, JSON.stringify(roster.map((e) => e.kind)));
  if (boss) {
    check("Boss 血量极高（8280）", boss.maxHp === 8280 && boss.hp === 8280, `${boss.hp}/${boss.maxHp}`);
    check("Boss 伤害极高（61）", boss.attack === 61, boss.attack);
    check("Boss 移速很慢（20）", boss.speed === 20, boss.speed);
    const dist = Math.hypot(boss.x - api.getPlayerX(), boss.y - api.getPlayerY());
    check("Boss 不会刷在玩家脸上（>=290）", dist >= 290, dist.toFixed(1));
    const normal = roster.filter((enemy) => enemy.kind !== "boss");
    check("Boss 是额外单位，不占小怪名额（仍有普通怪）", normal.length >= 1 && normal.every((enemy) => enemy.speed > boss.speed));
  }
}

/* ==================== 非 Boss 波次不刷 Boss（第 6、7 波） ==================== */
{
  const { api, step } = makeApi("city");
  advanceIntoWave(api, step, 5, 2.4); // +1 → 第 6 波
  check("第 6 波开始", api.getWave() === 6, api.getWave());
  check("第 6 波不刷 Boss", !api.getEnemyRoster().some((e) => e.kind === "boss"));
  advanceIntoWave(api, step, 6, 2.4); // +1 → 第 7 波
  check("第 7 波开始", api.getWave() === 7, api.getWave());
  check("第 7 波不刷 Boss", !api.getEnemyRoster().some((e) => e.kind === "boss"));
}

/* ==================== 第 8 波第二只 Boss（间隔 3 波，数值随波成长） ==================== */
{
  const { api, step } = makeApi("city");
  advanceIntoWave(api, step, 7, 2.4);
  check("第 8 波开始", api.getWave() === 8, api.getWave());
  const boss = api.getEnemyRoster().find((enemy) => enemy.kind === "boss");
  check("第 8 波刷出 Boss", !!boss);
  if (boss) {
    check("第 8 波 Boss 血量 15390", boss.maxHp === 15390, boss.maxHp);
    check("第 8 波 Boss 攻击 72", boss.attack === 72, boss.attack);
    check("第 8 波 Boss 移速仍为 20", boss.speed === 20, boss.speed);
  }
}

/* ==================== 击败 Boss 给大量技能经验 + 击杀分类 ==================== */
{
  const { api } = makeApi("city");
  api.spawnEnemy(520, 320, 9000, "boss");
  const roster = api.getEnemyRoster();
  check("测试钩子可生成 Boss", roster.length === 1 && roster[0].kind === "boss", JSON.stringify(roster[0]));
  check("测试钩子生成的 Boss 使用 Boss 数值", roster[0].attack === 46 && roster[0].speed === 20, JSON.stringify(roster[0]));
  const before = api.getSkillExperienceForTest();
  const killed = api.damageEnemy(0, 99999);
  check("Boss 可被击杀", killed && api.getEnemyHp(0) === 0);
  const after = api.getSkillExperienceForTest();
  // 420 经验：60 → 90 → 120 → 150 正好连升 4 级技能经验等级
  check("击败 Boss 获得 420 点技能经验（连升 4 级）", after.level - before.level === 4, `${before.level} → ${after.level}, exp ${after.experience}`);
  check("击杀统计计入 boss 分类", api.getRunKillBreakdown().boss === 1, JSON.stringify(api.getRunKillBreakdown()));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
