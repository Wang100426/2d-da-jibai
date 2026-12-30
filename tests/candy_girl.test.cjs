/**
 * 糖果女孩战斗回归测试。
 *
 * 用 DOM stub 真跑 static/app.js，通过 __grappleTest 钩子驱动战斗并断言状态。
 * 覆盖：被动【爱吃糖】标记与命中秒杀回血、【糖糖炸弹】范围伤害与糖霜减速、
 *       3 阶三连弹双重波及禁锢、【巨大棒棒糖】旋转击退与 3 阶环身发射、
 *       大招【吃糖吗】吸引 / 中毒 / 狂舞 / 2 阶灼烧，
 *       以及 5 张专属卡（超级爱吃糖 / 糖糖糖糖糖 / 炸弹大惊喜 / 超大棒棒糖 / 爱吃棉花糖）。
 *
 * 跑法：node tests/candy_girl.test.cjs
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

/* ---------- 固定随机源：让标记/撒糖落点可复现 ---------- */
const fixedMath = Object.create(Math);
fixedMath.random = () => 0.5;

/* ---------- 英雄配置（与 app.py HEROES 的 candy_girl 保持一致） ---------- */
const CANDY_SKILLS = [
  {
    id: "candy-ult", name: "吃糖吗", kind: "大招", target: "self", action: "candy_ult",
    cost: 60, cooldown: 18, damage: 20, radius: 210, effect: "狂舞", effect_turns: 5,
    candy_count: 5, candy_duration: 6, candy_interval: 0.5, candy_burn: 0,
    tier_effects: {
      2: { label: "中毒的敌人持续灼烧周围敌人", patch: { candy_burn: { set: 1 } } },
      3: { label: "糖果 5 → 10 · 狂舞 5 → 7 秒", patch: { candy_count: { set: 10 }, effect_turns: { set: 7 } } },
    },
  },
  {
    id: "candy-bomb", name: "糖糖炸弹", kind: "小技能", target: "enemy", action: "candy_bomb",
    cast_range: 460, cost: 25, cooldown: 8, damage: 26, radius: 150, effect: "减速", effect_turns: 3,
    bomb_count: 1, bomb_root: 0,
    tier_effects: {
      2: { label: "伤害与糖霜范围翻倍 · 减速 3 → 5 秒", patch: { damage: { scale: 2 }, radius: { scale: 2 }, effect_turns: { set: 5 } } },
      3: { label: "同时投出 3 颗糖弹 · 被两颗同时波及者禁锢", patch: { bomb_count: { set: 3 }, bomb_root: { set: 1 } } },
    },
  },
  {
    id: "candy-lollipop", name: "巨大棒棒糖", kind: "小技能", target: "self", action: "candy_lollipop",
    cost: 30, cooldown: 12, damage: 18, radius: 250, effect: "", effect_turns: 0,
    spin_duration: 1.5, spin_interval: 0.5, spin_knockback: 150, spin_bomb: 0,
    tier_effects: {
      2: { label: "每 0.5 秒一圈 · 持续 1.5 → 3 秒", patch: { spin_duration: { set: 3 } } },
      3: { label: "旋转期间使用糖糖炸弹会持续环身发射", patch: { spin_bomb: { set: 1 } } },
    },
  },
];

const HERO = {
  id: "candy_girl", name: "糖果女孩", initial: "糖", accent: "candy_girl",
  palette: { main: "#ff7ab8", light: "#ffd6ec", dark: "#8c2f63" }, defense: 60,
  combat: {
    speed: 236, basic_range: 250, basic_damage: 16, basic_effect: "", basic_effect_turns: 0,
    basic_beam: { color: "#ff9ecb", duration: 0.2 },
    basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
    bot_skill_effect: "减速", bot_skill_effect_turns: 2, bot_skill_damage_scale: 2, thorns_damage: 0,
  },
  passive: {
    id: "candy_girl_sugar", name: "爱吃糖", description: "d",
    every_kills: 10, candy_mark_count: 1, candy_heal: 14, candy_heal_per_wave: 2,
  },
  stats: { 攻击: 72, 防御: 60, 机动: 82 }, skills: CANDY_SKILLS, price: 0, locked: false,
};

function makeApi() {
  const hero = HERO;
  // 每个沙箱都要独立的技能对象：升阶 patch 会就地改写技能数值，
  // 复用同一份对象会让数值在用例之间不断累加。
  const clonedSkills = hero.skills.map((skill) => ({ ...skill }));
  const clonedHero = { ...hero, skills: clonedSkills };
  const ids = {};
  ELEMENT_IDS.forEach((id) => { ids[id] = new El("div"); });
  ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay", "pickup-prompt", "final-wave"].forEach((id) => { ids[id].hidden = true; });
  ids.world = makeCanvas();
  ids.minimap = makeCanvas();
  const skillButtons = clonedSkills.map((skill) => {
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
    Math: fixedMath, Date, JSON, Map, Set, WeakMap, Array, Object, Number, String, Boolean,
    isNaN, parseInt, parseFloat,
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
  };
  sandbox.window.document = documentStub;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  sandbox.window.__GRAPPLE_TEST_HOOK__ = true;
  sandbox.window.MAP_CONFIG = {
    heroId: clonedHero.id, name: clonedHero.name, playerName: "测试", initial: clonedHero.initial, accent: clonedHero.accent,
    roster: [clonedHero], mapTheme: "city", skills: clonedSkills, locale: LOCALE,
    duel: false, arena: false, defense: clonedHero.defense, equipmentBonuses: {}, multiplayer: null,
    finisherId: "", finisher: {},
    finisherLabels: { ready: "就绪", cd: "冷却 {s}s", call: "击败技！" },
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_CODE, sandbox);
  const raw = sandbox.window.__grappleTest || sandbox.__grappleTest;
  if (!raw) throw new Error("missing test hook");
  // 每次调用钩子后都要把升级弹窗藏起来：击杀会触发技能升级弹窗，
  // 弹窗一旦打开 skillIsPaused() 为真，后续战斗推进全部停摆。
  const hideOverlays = () => {
    ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay"].forEach((id) => { ids[id].hidden = true; });
  };
  const api = new Proxy(raw, {
    get(target, prop) {
      const value = target[prop];
      if (typeof value !== "function") return value;
      return (...args) => {
        const result = value.apply(target, args);
        hideOverlays();
        return result;
      };
    },
  });
  /** 推进固定时长（默认每帧 0.05 秒，避免大 dt 把状态效果一次性耗尽）。 */
  function stepFor(seconds, dt = 0.05) {
    const frames = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < frames; i += 1) api.step(dt);
    hideOverlays();
  }
  return { api, step: stepFor, place: null };
}

function near(actual, expected, tolerance = 1) {
  return Math.abs(actual - expected) <= tolerance;
}

/* ==================== 被动【爱吃糖】 ==================== */
function runTests() {
{
  const { api } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(200);
  api.setPlayerEnergy(999);
  // 11 个敌人：杀掉前 10 个，第 10 次击杀时场上还剩 1 个活人 → 应当被标记。
  for (let i = 0; i < 11; i += 1) api.spawnEnemy(300 + i * 10, 300, 10);
  for (let i = 0; i < 9; i += 1) api.damageEnemy(i, 999);
  check("糖果·被动 9 次击杀尚未标记", api.getCandyMarkedCount() === 0, api.getCandyMarkedCount());
  api.damageEnemy(9, 999);
  check("糖果·被动 每 10 杀标记 1 个敌人", api.getCandyMarkedCount() === 1, api.getCandyMarkedCount());
  check("糖果·被动 标记的是场上剩余的活人", api.getCandyMarkedIndexes()[0] === 10, JSON.stringify(api.getCandyMarkedIndexes()));
}

{
  // 场上没有敌人时挂起标记，出现敌人后补标记
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(200);
  api.setPlayerEnergy(999);
  for (let i = 0; i < 10; i += 1) api.spawnEnemy(300 + i * 10, 300, 10);
  for (let i = 0; i < 10; i += 1) api.damageEnemy(i, 999);
  check("糖果·被动 场上无怪时挂起标记", api.getCandyPendingMark() === true, api.getCandyPendingMark());
  api.spawnEnemy(400, 400, 300);
  step(0.05);
  check("糖果·被动 新敌人出现后补上糖果标记", api.getCandyMarkedCount() === 1, api.getCandyMarkedCount());
  check("糖果·被动 补标记后不再挂起", api.getCandyPendingMark() === false, api.getCandyPendingMark());
}

{
  // 命中被标记的敌人 → 秒杀 + 回血
  const { api } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerHp(100);
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 400);
  api.setCandyMarked(0, true);
  const ok = api.basicAttack();
  check("糖果·普攻命中糖果目标", ok === true, ok);
  check("糖果·命中糖果直接秒杀", api.getEnemyHp(0) === 0, api.getEnemyHp(0));
  check("糖果·吃掉糖果后回血 14", near(api.getPlayerHp(), 114, 1), api.getPlayerHp());
  check("糖果·吃掉后清除糖果标记", api.getCandyMarkedCount() === 0, api.getCandyMarkedCount());
}

/* ==================== 一技能【糖糖炸弹】 ==================== */
{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 500);
  api.castSkill(1); // 糖糖炸弹
  check("糖果·糖糖炸弹 投出 1 颗糖弹", api.getCandyBombCount() === 1, api.getCandyBombCount());
  step(0.4);
  check("糖果·糖糖炸弹 爆炸造成范围伤害", near(api.getEnemyHp(0), 500 - 26, 2), api.getEnemyHp(0));
  check("糖果·糖糖炸弹 爆炸留下糖霜区", api.getCandyFrostCount() === 1, api.getCandyFrostCount());
  const frost = api.getCandyFrostInfo(0);
  check("糖果·糖糖炸弹 糖霜半径 150", near(frost.radius, 150, 1), frost.radius);
  check("糖果·糖糖炸弹 糖霜持续 3 秒", frost.remaining > 2.9 && frost.remaining <= 3.001, frost.remaining);
  step(0.1);
  check("糖果·糖霜范围内敌人被减速", !!(api.getEnemyEffects(0)["减速"] > 0), JSON.stringify(api.getEnemyEffects(0)));
  step(3.0);
  check("糖果·糖霜 3 秒后消失", api.getCandyFrostCount() === 0, api.getCandyFrostCount());
}

{
  // 2 阶：伤害与范围翻倍，减速 3 → 5 秒
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applySkillTier("candy-bomb", 2);
  check("糖果·2 阶 糖弹伤害翻倍", api.getSkillValue("candy-bomb", "damage") === 52, api.getSkillValue("candy-bomb", "damage"));
  check("糖果·2 阶 糖霜范围翻倍", api.getSkillValue("candy-bomb", "radius") === 300, api.getSkillValue("candy-bomb", "radius"));
  check("糖果·2 阶 减速时长 5 秒", api.getSkillValue("candy-bomb", "effect_turns") === 5, api.getSkillValue("candy-bomb", "effect_turns"));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 500);
  api.castSkill(1);
  step(0.4);
  check("糖果·2 阶 糖弹伤害 52", near(api.getEnemyHp(0), 500 - 52, 2), api.getEnemyHp(0));
  const frost = api.getCandyFrostInfo(0);
  check("糖果·2 阶 糖霜持续 5 秒", frost.remaining > 4.85 && frost.remaining <= 5.001, frost.remaining);
}

{
  // 3 阶：3 颗糖弹打最近的 3 个敌人，被 2 颗同时波及者禁锢
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applySkillTier("candy-bomb", 3);
  check("糖果·3 阶 糖弹数量 3", api.getSkillValue("candy-bomb", "bomb_count") === 3, api.getSkillValue("candy-bomb", "bomb_count"));
  check("糖果·3 阶 启用禁锢判定", api.getSkillValue("candy-bomb", "bomb_root") === 1, api.getSkillValue("candy-bomb", "bomb_root"));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 500); // 最近
  api.spawnEnemy(700, 100, 500); // 次近
  api.castSkill(1);
  check("糖果·3 阶 一次投出 3 颗糖弹", api.getCandyBombCount() === 3, api.getCandyBombCount());
  step(0.65);
  check("糖果·3 阶 三块糖霜落地", api.getCandyFrostCount() === 3, api.getCandyFrostCount());
  check("糖果·3 阶 被两颗同时波及的敌人禁锢", !!(api.getEnemyEffects(0)["禁锢"] > 0), JSON.stringify(api.getEnemyEffects(0)));
  check("糖果·3 阶 只被一颗波及的敌人不禁锢", !(api.getEnemyEffects(1)["禁锢"] > 0), JSON.stringify(api.getEnemyEffects(1)));
  check("糖果·3 阶 两个敌人都受到范围伤害", api.getEnemyHp(0) < 500 && api.getEnemyHp(1) < 500, `${api.getEnemyHp(0)}/${api.getEnemyHp(1)}`);
}

{
  // 3 阶：只有 1 个敌人时 3 颗糖弹全砸它
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applySkillTier("candy-bomb", 3);
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 900);
  api.castSkill(1);
  step(0.65);
  check("糖果·3 阶 单敌时被 3 颗糖弹覆盖", near(api.getEnemyHp(0), 900 - 52 * 3, 4), api.getEnemyHp(0));
  check("糖果·3 阶 单敌时被禁锢", !!(api.getEnemyEffects(0)["禁锢"] > 0), JSON.stringify(api.getEnemyEffects(0)));
}

/* ==================== 二技能【巨大棒棒糖】 ==================== */
{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 500);
  const beforeX = api.getEnemyPositionAt(0).x;
  api.castSkill(2); // 巨大棒棒糖
  check("糖果·棒棒糖 进入旋转状态", api.getCandySpinActive() === true, api.getCandySpinActive());
  check("糖果·棒棒糖 击退半径 250", api.getCandySpinInfo().radius === 250, api.getCandySpinInfo().radius);
  step(0.25);
  check("糖果·棒棒糖 每圈造成中等伤害", near(api.getEnemyHp(0), 500 - 18, 2), api.getEnemyHp(0));
  check("糖果·棒棒糖 把敌人击退", api.getEnemyPositionAt(0).x > beforeX + 50, api.getEnemyPositionAt(0).x);
  step(1.4);
  check("糖果·棒棒糖 1.5 秒后结束", api.getCandySpinActive() === false, api.getCandySpinActive());
}

{
  // 2 阶：转 3 秒
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applySkillTier("candy-lollipop", 2);
  check("糖果·2 阶 旋转持续 3 秒", api.getSkillValue("candy-lollipop", "spin_duration") === 3, api.getSkillValue("candy-lollipop", "spin_duration"));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 500);
  api.castSkill(2);
  step(1.8);
  check("糖果·2 阶 1.8 秒后仍在旋转", api.getCandySpinActive() === true, api.getCandySpinActive());
}

{
  // 3 阶：旋转期间使用一技能 → 持续环身发射糖弹
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applySkillTier("candy-lollipop", 3);
  check("糖果·3 阶 旋转期间可发射糖弹", api.getSkillValue("candy-lollipop", "spin_bomb") === 1, api.getSkillValue("candy-lollipop", "spin_bomb"));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 900);
  api.castSkill(2);
  api.castSkill(1);
  check("糖果·3 阶 一技能转为环身发射", api.getCandySpinInfo().rapidBombs === true, JSON.stringify(api.getCandySpinInfo()));
  step(0.05);
  check("糖果·3 阶 旋转中持续投出糖弹", api.getCandyBombCount() > 0, api.getCandyBombCount());
}

/* ==================== 大招【吃糖吗】 ==================== */
{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(300, 300, 600);
  api.castSkill(0); // 吃糖吗
  check("糖果·大招 撒出 5 个毒糖果", api.getCandyLureCount() === 5, api.getCandyLureCount());
  const lure = api.getCandyLureInfo(0);
  check("糖果·大招 糖果吸引半径 210", near(lure.radius, 210, 1), lure.radius);
  // 只留一颗糖果，避免多颗糖果叠在同一点上互相"吃掉"
  api.trimCandyLures(1);
  step(0.05);
  check("糖果·大招 吃糖的敌人受到伤害", api.getEnemyHp(0) < 600, api.getEnemyHp(0));
  check("糖果·大招 吃糖的敌人获得狂舞", !!(api.getEnemyEffects(0)["狂舞"] > 0), JSON.stringify(api.getEnemyEffects(0)));
  check("糖果·大招 狂舞 5 秒", near(api.getEnemyEffects(0)["狂舞"], 5, 0.2), api.getEnemyEffects(0)["狂舞"]);
  check("糖果·大招 吃糖的敌人被标记为糖果", api.getCandyMarkedIndexes().includes(0), JSON.stringify(api.getCandyMarkedIndexes()));
}

{
  // 毒糖果会毒到范围内的敌人
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.setPlayerPosition(0, 0);
  api.spawnCandyLure(500, 300, 210, 6, 20, 0);
  api.spawnEnemy(700, 300, 600); // 距离毒糖果 200：在范围内但吃不到
  step(0.6);
  check("糖果·毒糖果毒到范围内的敌人", !!(api.getEnemyEffects(0)["中毒"] > 0), JSON.stringify(api.getEnemyEffects(0)));
  check("糖果·毒糖果持续灼毒", api.getEnemyHp(0) < 600, api.getEnemyHp(0));
}

{
  // 2 阶：中毒的敌人持续灼烧周围敌人（与 1 阶做对照）
  const runBurn = (tier) => {
    const { api, step } = makeApi();
    api.resetAll();
    api.setPlayerMaxHp(300);
    api.setPlayerEnergy(999);
    if (tier > 1) api.applySkillTier("candy-ult", tier);
    api.setPlayerPosition(0, 0);
    api.spawnCandyLure(500, 300, 210, 6, 20, 0);
    api.spawnEnemy(700, 300, 600); // 中毒者
    api.spawnEnemy(830, 300, 600); // 灼烧范围内
    step(0.6);
    return api.getEnemyHp(1);
  };
  const tier1 = runBurn(1);
  const tier2 = runBurn(2);
  check("糖果·2 阶 中毒的敌人灼烧身边敌人", tier2 < tier1, `1 阶 ${tier1} / 2 阶 ${tier2}`);
}

{
  // 3 阶：10 个糖果，狂舞 7 秒
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applySkillTier("candy-ult", 3);
  check("糖果·3 阶 糖果数量 10", api.getSkillValue("candy-ult", "candy_count") === 10, api.getSkillValue("candy-ult", "candy_count"));
  check("糖果·3 阶 狂舞 7 秒", api.getSkillValue("candy-ult", "effect_turns") === 7, api.getSkillValue("candy-ult", "effect_turns"));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(300, 300, 900);
  api.castSkill(0);
  check("糖果·3 阶 撒出 10 个毒糖果", api.getCandyLureCount() === 10, api.getCandyLureCount());
  api.trimCandyLures(1);
  step(0.05);
  check("糖果·3 阶 狂舞 7 秒", near(api.getEnemyEffects(0)["狂舞"], 7, 0.2), api.getEnemyEffects(0)["狂舞"]);
}

/* ==================== 专属卡 ==================== */
{
  // 超级爱吃糖：每次标记 1 → 3
  const { api } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  const applied = api.applyUpgrade("candy-super-sugar");
  check("糖果·卡【超级爱吃糖】可选", applied === true, applied);
  check("糖果·卡【超级爱吃糖】已生效", api.getCandyFlags().superSugar === true, JSON.stringify(api.getCandyFlags()));
  for (let i = 0; i < 13; i += 1) api.spawnEnemy(300 + i * 10, 300, 10);
  for (let i = 0; i < 10; i += 1) api.damageEnemy(i, 999);
  check("糖果·卡【超级爱吃糖】一次标记 3 个", api.getCandyMarkedCount() === 3, api.getCandyMarkedCount());
}

{
  // 糖糖糖糖糖：按住 Q 持续发射毒糖果
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applyUpgrade("candy-candy-candy");
  check("糖果·卡【糖糖糖糖糖】已生效", api.getCandyFlags().rapid === true, JSON.stringify(api.getCandyFlags()));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(300, 300, 900);
  api.startCandyRapid();
  check("糖果·卡【糖糖糖糖糖】按住 Q 进入连射", api.getCandyRapidActive() === true, api.getCandyRapidActive());
  step(0.05);
  check("糖果·卡【糖糖糖糖糖】持续产出毒糖果", api.getCandyLureCount() > 0, api.getCandyLureCount());
  step(0.2);
  check("糖果·卡【糖糖糖糖糖】毒糖果打中敌人", api.getEnemyHp(0) < 900, api.getEnemyHp(0));
  api.stopCandyRapid();
  check("糖果·卡【糖糖糖糖糖】松开后停止", api.getCandyRapidActive() === false, api.getCandyRapidActive());
  check("糖果·卡【糖糖糖糖糖】冷却按发射时长结算", api.getSkillCooldown("candy-ult") > 0, api.getSkillCooldown("candy-ult"));
}

{
  // 炸弹大惊喜：糖弹爆炸处出现带毒的糖果
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applyUpgrade("candy-bomb-surprise");
  check("糖果·卡【炸弹大惊喜】已生效", api.getCandyFlags().bombSurprise === true, JSON.stringify(api.getCandyFlags()));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 500);
  api.castSkill(1);
  step(0.5);
  check("糖果·卡【炸弹大惊喜】爆炸处出现毒糖果", api.getCandyLureCount() >= 1, api.getCandyLureCount());
}

{
  // 超大棒棒糖：击退范围提升
  const { api } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applyUpgrade("candy-super-lollipop");
  check("糖果·卡【超大棒棒糖】已生效", api.getCandyFlags().superLollipop === true, JSON.stringify(api.getCandyFlags()));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 500);
  api.castSkill(2);
  check("糖果·卡【超大棒棒糖】击退范围 250 → 400", api.getCandySpinInfo().radius === 400, api.getCandySpinInfo().radius);
}

{
  // 爱吃棉花糖：敌人死亡处出现棉花糖，持续伤害并减速经过的敌人
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerEnergy(999);
  api.applyUpgrade("candy-marshmallow");
  check("糖果·卡【爱吃棉花糖】已生效", api.getCandyFlags().marshmallow === true, JSON.stringify(api.getCandyFlags()));
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(300, 300, 10);
  api.damageEnemy(0, 999);
  check("糖果·卡【爱吃棉花糖】死亡处生成棉花糖", api.getCandyMarshmallowCount() === 1, api.getCandyMarshmallowCount());
  api.spawnEnemy(320, 300, 500);
  step(0.6);
  check("糖果·卡【爱吃棉花糖】棉花糖持续伤害敌人", api.getEnemyHp(1) < 500, api.getEnemyHp(1));
  check("糖果·卡【爱吃棉花糖】经过的敌人被减速", !!(api.getEnemyEffects(1)["减速"] > 0), JSON.stringify(api.getEnemyEffects(1)));
}

/* ==================== 结果 ==================== */
console.log(`\n糖果女孩回归：${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
}

if (require.main === module) runTests();

module.exports = { makeApi, check, near, runTests };
