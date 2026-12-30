/**
 * 乐队少女战斗回归测试。
 *
 * 用 DOM stub 真跑 static/app.js，通过 __grappleTest 钩子驱动战斗并断言状态。
 * 覆盖：被动【Rock'n Roll!】叠层/满层加成/衰减、扇形与群体普攻、
 *       一技能【雷霆和弦】眩晕与强化普攻前空翻砸地、二技能【热烈弹唱】锁层与移速、
 *       大招【乐队集合】四位乐手与各阶强化、resetAll 清理。
 *
 * 跑法：node tests/band_girl.test.cjs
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

/* ---------- 固定随机源：让伤害与升级判定可复现 ---------- */
const fixedMath = Object.create(Math);
fixedMath.random = () => 0.5;

/* ---------- 英雄配置（与 app.py HEROES 的 band_girl 保持一致） ---------- */
const BAND_SKILLS = [
  {
    id: "band-ult", name: "乐队集合", kind: "大招", target: "self", action: "band_ult",
    cost: 70, cooldown: 22, damage: 0, radius: 260, effect: "", effect_turns: 0,
    duration: 5, effect_scale: 1,
    bass_knockback: 130, bass_interval: 0.5, bass_radius: 230,
    drum_damage: 16, drum_interval: 0.5, drum_radius: 230,
    key_heal: 10, key_interval: 0.5,
    vocal_damage: 52, vocal_interval: 0.6, vocal_radius: 250, vocal_enabled: 0,
    tier_effects: {
      2: { label: "所有乐手效果 +50%", patch: { effect_scale: { set: 1.5 } } },
      3: { label: "加入主唱 · 持续 5 → 10 秒", patch: { vocal_enabled: { set: 1 }, duration: { set: 10 } } },
    },
  },
  {
    id: "band-chord", name: "雷霆和弦", kind: "小技能", target: "self", action: "band_chord",
    cost: 30, cooldown: 10, damage: 0, radius: 260, effect: "眩晕", effect_turns: 1,
    empower_count: 3, dash_range: 460, smash_damage: 48, smash_radius: 150, smash_stun: 1, smash_kill_refund: 0,
    tier_effects: {
      2: { label: "音波与砸地眩晕 1 → 3 秒", patch: { effect_turns: { set: 3 }, smash_stun: { set: 3 } } },
      3: { label: "强化普攻 3 → 5 次 · 强普击杀额外获得 1 次", patch: { empower_count: { set: 5 }, smash_kill_refund: { set: 1 } } },
    },
  },
  {
    id: "band-show", name: "热烈弹唱", kind: "小技能", target: "self", action: "band_show",
    cost: 35, cooldown: 14, damage: 0, radius: 0, effect: "", effect_turns: 0,
    duration: 6, move_speed_bonus: 0.5, bonus_stacks: 0,
    tier_effects: {
      2: { label: "持续时间 6 → 10 秒", patch: { duration: { set: 10 } } },
      3: { label: "叠满被动时额外再获得 100 层", patch: { bonus_stacks: { set: 100 } } },
    },
  },
];

const HERO = {
  id: "band_girl", name: "乐队少女", initial: "乐", accent: "band_girl",
  palette: { main: "#ff5c7c", light: "#ffd1dc", dark: "#8b1e3f" }, defense: 55,
  combat: {
    speed: 232, basic_range: 250, basic_damage: 18, basic_effect: "", basic_effect_turns: 0,
    basic_beam: { color: "#ff8fa3", duration: 0.2 },
    basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
    bot_skill_effect: "眩晕", bot_skill_effect_turns: 1, bot_skill_damage_scale: 1.8, thorns_damage: 0,
  },
  passive: {
    id: "band_rock_roll", name: "Rock'n Roll!", description: "d",
    max_stacks: 100, full_stack_bonus: 5,
    attack_speed_per_stack: 0.1, move_speed_per_stack: 0.1, damage_per_stack: 0.1,
    decay_delay: 5, decay_rate: 1, swing_angle_deg: 120, chord_enemy_threshold: 3,
  },
  stats: { 攻击: 80, 防御: 55, 机动: 88 }, skills: BAND_SKILLS, price: 0, locked: false,
};

function makeApi() {
  // 每个沙箱都要独立的技能对象：升阶 patch 会就地改写技能数值，
  // 复用同一份对象会让数值在用例之间不断累加。
  const clonedSkills = HERO.skills.map((skill) => ({ ...skill }));
  const clonedHero = { ...HERO, skills: clonedSkills };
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
  function stepFor(seconds, dt = 0.05) {
    const frames = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < frames; i += 1) api.step(dt);
    hideOverlays();
  }
  return { api, step: stepFor };
}

function near(actual, expected, tolerance = 0.001) {
  return Math.abs(actual - expected) <= tolerance;
}

function runTests() {
/* ==================== 被动【Rock'n Roll!】 ==================== */
{
  const { api } = makeApi();
  api.resetAll();
  api.setPlayerEnergy(999);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(700, 600, 1000);
  check("乐队·初始 0 层，三项倍率均为 1",
    api.getBandStacks() === 0 && near(api.getBandAttackSpeedMultiplier(), 1) &&
    near(api.getBandMoveSpeedMultiplier(), 1) && near(api.getBandDamageMultiplier(), 1));
  check("乐队·普攻命中", api.basicAttack() === true);
  check("乐队·命中叠 1 层", api.getBandStacks() === 1, api.getBandStacks());
  check("乐队·每层 +10% 攻速/移速/伤害",
    near(api.getBandAttackSpeedMultiplier(), 1.1) &&
    near(api.getBandMoveSpeedMultiplier(), 1.1) &&
    near(api.getBandDamageMultiplier(), 1.1),
    JSON.stringify([api.getBandAttackSpeedMultiplier(), api.getBandMoveSpeedMultiplier(), api.getBandDamageMultiplier()]));
  // 一次攻击命中多个目标也只叠 1 层
  api.step(1.0);
  api.spawnEnemy(680, 620, 1000);
  api.spawnEnemy(720, 580, 1000);
  api.basicAttack();
  check("乐队·一次攻击多目标命中只叠 1 层", api.getBandStacks() === 2, api.getBandStacks());
}

{
  const { api, step } = makeApi();
  api.resetAll();
  api.setBandStacks(100);
  check("乐队·满层按 105 层计算（额外 5 层效果）", api.getBandEffectiveStacks() === 105, api.getBandEffectiveStacks());
  check("乐队·满层三项倍率 11.5",
    near(api.getBandAttackSpeedMultiplier(), 11.5) &&
    near(api.getBandMoveSpeedMultiplier(), 11.5) &&
    near(api.getBandDamageMultiplier(), 11.5));
  api.setBandStacks(10);
  step(5.1);
  check("乐队·未命中 5 秒内不掉层", api.getBandStacks() === 10, api.getBandStacks());
  step(1.0);
  check("乐队·超过 5 秒后每秒掉 1 层（第 1 秒）", api.getBandStacks() === 9, api.getBandStacks());
  step(1.0);
  check("乐队·超过 5 秒后每秒掉 1 层（第 2 秒）", api.getBandStacks() === 8, api.getBandStacks());
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(700, 600, 1000);
  api.basicAttack();
  step(5.5);
  check("乐队·命中后重置衰减计时", api.getBandStacks() === 9, api.getBandStacks());
}

/* ==================== 普攻形态：扇形 / 群体弹奏 ==================== */
{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerEnergy(999);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(700, 600, 1000);   // 0：正前方
  api.spawnEnemy(500, 600, 1000);   // 1：正后方（扇形外）
  api.spawnEnemy(600, 700, 1000);   // 2：侧面 90°（扇形外）
  check("乐队·普通普攻", api.basicAttack() === true);
  check("乐队·≤3 敌：扇形命中正前方", api.getEnemyHp(0) < 1000, api.getEnemyHp(0));
  check("乐队·≤3 敌：扇形不命中背后", api.getEnemyHp(1) === 1000, api.getEnemyHp(1));
  check("乐队·≤3 敌：扇形不命中侧面 90°", api.getEnemyHp(2) === 1000, api.getEnemyHp(2));
  check("乐队·首击按 0 层结算基础伤害 18，之后叠至 1 层", near(api.getEnemyHp(0), 1000 - 18, 1), api.getEnemyHp(0));

  step(1.2);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(660, 640, 1000);   // 3：第 4 个敌人 → 切换为弹奏
  const hp1Before = api.getEnemyHp(1);
  api.basicAttack();
  check("乐队·>3 敌：改为弹奏命中背后敌人", api.getEnemyHp(1) < hp1Before, [hp1Before, api.getEnemyHp(1)]);
  check("乐队·>3 敌：弹奏命中范围内全部敌人",
    api.getEnemyHp(0) < 1000 && api.getEnemyHp(1) < 1000 && api.getEnemyHp(2) < 1000 && api.getEnemyHp(3) < 1000,
    [0, 1, 2, 3].map((i) => api.getEnemyHp(i)));
}

/* ==================== 一技能【雷霆和弦】 ==================== */
{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerEnergy(999);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(720, 600, 1000);
  api.spawnEnemy(760, 600, 1000);
  api.castSkill(1); // 雷霆和弦
  check("乐队·雷霆和弦 震晕 1 秒", near(api.getEnemyEffects(0)["眩晕"], 1, 0.1), JSON.stringify(api.getEnemyEffects(0)));
  check("乐队·雷霆和弦 获得 3 次强化普攻", api.getBandEnhancedCharges() === 3, api.getBandEnhancedCharges());
  const hpBefore = api.getEnemyHp(0);
  const hp2Before = api.getEnemyHp(1);
  check("乐队·强化普攻触发", api.basicAttack() === true);
  check("乐队·强化普攻前空翻靠近敌人", api.getPlayerX() > 650, api.getPlayerX());
  check("乐队·强化普攻砸地造成范围伤害", api.getEnemyHp(0) < hpBefore && api.getEnemyHp(1) < hp2Before,
    [api.getEnemyHp(0), api.getEnemyHp(1)]);
  check("乐队·强化普攻砸地附加眩晕", (api.getEnemyEffects(0)["眩晕"] || 0) > 0, JSON.stringify(api.getEnemyEffects(0)));
  check("乐队·强化普攻消耗 1 次", api.getBandEnhancedCharges() === 2, api.getBandEnhancedCharges());

  api.applySkillTier("band-chord", 2);
  check("乐队·2 阶 眩晕 1 → 3 秒", api.getSkillValue("band-chord", "effect_turns") === 3 &&
    api.getSkillValue("band-chord", "smash_stun") === 3);
  api.clearSkillCooldown("band-chord");
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(700, 600, 1000);
  api.castSkill(1);
  check("乐队·2 阶 音波震晕 3 秒", near(api.getEnemyEffects(2)["眩晕"], 3, 0.1), JSON.stringify(api.getEnemyEffects(2)));
}

{
  const { api } = makeApi();
  api.resetAll();
  api.setPlayerEnergy(999);
  api.applySkillTier("band-chord", 3);
  check("乐队·3 阶 强化普攻 3 → 5 次", api.getSkillValue("band-chord", "empower_count") === 5);
  check("乐队·3 阶 击杀返还开关开启", api.getSkillValue("band-chord", "smash_kill_refund") === 1);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(760, 600, 20); // 强普砸地必杀
  api.castSkill(1);
  check("乐队·3 阶 施放后获得 5 次强普", api.getBandEnhancedCharges() === 5, api.getBandEnhancedCharges());
  api.basicAttack();
  check("乐队·3 阶 强普击杀敌人", api.getEnemyHp(0) === 0, api.getEnemyHp(0));
  check("乐队·3 阶 强普击杀返还 1 次（净剩 5 次）", api.getBandEnhancedCharges() === 5, api.getBandEnhancedCharges());
}

/* ==================== 二技能【热烈弹唱】 ==================== */
{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerEnergy(999);
  api.castSkill(2); // 热烈弹唱
  check("乐队·热烈弹唱 立即叠满 100 层", api.getBandStacks() === 100, api.getBandStacks());
  check("乐队·热烈弹唱 锁定层数 6 秒", near(api.getBandLockRemaining(), 6, 0.1), api.getBandLockRemaining());
  check("乐队·热烈弹唱 移速加成 = 11.5 × 1.5",
    near(api.getBandMoveSpeedMultiplier(), 11.5 * 1.5, 0.01), api.getBandMoveSpeedMultiplier());
  step(6.1);
  check("乐队·热烈弹唱 结束后解除锁定", api.getBandLockRemaining() === 0 && !near(api.getBandMoveSpeedMultiplier(), 11.5 * 1.5, 0.01));
  api.setBandStacks(100); // 验证锁定期间不衰减
  api.clearSkillCooldown("band-show");
  api.castSkill(2);
  step(4.0);
  check("乐队·锁定期间层数不衰减", api.getBandStacks() === 100, api.getBandStacks());

  api.applySkillTier("band-show", 2);
  check("乐队·2 阶 持续时间 6 → 10 秒", api.getSkillValue("band-show", "duration") === 10);
  api.applySkillTier("band-show", 3);
  check("乐队·3 阶 额外再获得 100 层", api.getSkillValue("band-show", "bonus_stacks") === 100);
  api.setBandStacks(0);
  api.clearSkillCooldown("band-show");
  api.castSkill(2);
  check("乐队·3 阶 热烈弹唱叠至 200 层", api.getBandStacks() === 200, api.getBandStacks());
}

/* ==================== 二技能结束恢复施放前层数（回归） ==================== */
{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerEnergy(999);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(700, 600, 100000);
  api.setBandStacks(23);
  api.castSkill(2);
  check("乐队·热烈弹唱施放时叠满 100 层", api.getBandStacks() === 100, api.getBandStacks());
  step(6.1);
  check("乐队·热烈弹唱结束后恢复施放前 23 层", api.getBandStacks() === 23, api.getBandStacks());
  for (let i = 0; i < 5; i += 1) {
    step(0.4);
    api.basicAttack();
  }
  check("乐队·结束后持续命中从 23 递增而非焊死 100", api.getBandStacks() === 28, api.getBandStacks());

  api.setPlayerMaxHp(99999);
  api.setBandStacks(17);
  api.applySkillTier("band-show", 3);
  api.clearSkillCooldown("band-show");
  api.setPlayerEnergy(999);
  api.castSkill(2);
  check("乐队·3 阶热烈弹唱叠至 200 层", api.getBandStacks() === 200, api.getBandStacks());
  step(10.1);
  check("乐队·3 阶结束后同样恢复施放前 17 层", api.getBandStacks() === 17, api.getBandStacks());
}

/* ==================== 大招【乐队集合】 ==================== */
{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerHp(100);
  api.setPlayerEnergy(999);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(650, 650, 1000);
  api.castSkill(0); // 乐队集合
  check("乐队·大招 召唤 3 位乐手", api.getBandMembers().map((m) => m.role).join(",") === "bass,drum,key",
    JSON.stringify(api.getBandMembers()));
  check("乐队·大招 持续 5 秒", near(api.getBandUltRemaining(), 5, 0.1), api.getBandUltRemaining());
  // 立即停下无法移动
  api.setMovementInput(1, 0);
  const xBefore = api.getPlayerX();
  step(0.55); // 乐手节拍 0.5 秒（略过浮点边界）
  check("乐队·大招 期间无法移动", near(api.getPlayerX(), xBefore, 0.001), [xBefore, api.getPlayerX()]);
  check("乐队·键盘手持续回血", api.getPlayerHp() > 100, api.getPlayerHp());
  check("乐队·鼓手持续范围伤害", api.getEnemyHp(0) < 1000, api.getEnemyHp(0));
  api.setEnemyHpDirect(0, 1000);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(700, 600, 1000);
  const x0 = api.getEnemyPositionAt(1).x;
  step(0.55);
  check("乐队·贝斯手持续击退敌人", api.getEnemyPositionAt(1).x > x0 + 50, [x0, api.getEnemyPositionAt(1).x]);
  step(4.6);
  check("乐队·大招 5 秒后乐手退场", api.getBandMembers().length === 0 && api.getBandUltRemaining() === 0,
    JSON.stringify([api.getBandMembers().length, api.getBandUltRemaining()]));
}

{
  const { api, step } = makeApi();
  api.resetAll();
  api.setPlayerMaxHp(300);
  api.setPlayerHp(100);
  api.setPlayerEnergy(999);
  api.setPlayerPosition(600, 600);
  api.applySkillTier("band-ult", 2);
  check("乐队·2 阶 乐手效果 +50%", api.getSkillValue("band-ult", "effect_scale") === 1.5);
  api.castSkill(0);
  step(0.55);
  check("乐队·2 阶 键盘手单次回血 15", near(api.getPlayerHp(), 115, 1), api.getPlayerHp());
  api.applySkillTier("band-ult", 3);
  check("乐队·3 阶 持续 5 → 10 秒", api.getSkillValue("band-ult", "duration") === 10);
  check("乐队·3 阶 主唱开关开启", api.getSkillValue("band-ult", "vocal_enabled") === 1);
  api.clearSkillCooldown("band-ult");
  api.castSkill(0);
  check("乐队·3 阶 加入主唱（4 位乐手）", api.getBandMembers().map((m) => m.role).join(",") === "bass,drum,key,vocal",
    JSON.stringify(api.getBandMembers()));
  check("乐队·3 阶 大招持续 10 秒", near(api.getBandUltRemaining(), 10, 0.1), api.getBandUltRemaining());
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(600, 500, 1000); // 主唱在 (600,504) 附近
  step(0.6); // 主唱节拍 0.6 秒
  check("乐队·3 阶 主唱对附近敌人造成高额伤害", api.getEnemyHp(0) < 1000 - 50, api.getEnemyHp(0));
}

/* ==================== resetAll 清理 ==================== */
{
  const { api } = makeApi();
  api.setPlayerEnergy(999);
  api.setBandStacks(100);
  api.castSkill(1);
  api.castSkill(2);
  api.castSkill(0);
  api.resetAll();
  check("乐队·resetAll 清空层数/锁层/强化/乐手",
    api.getBandStacks() === 0 && api.getBandLockRemaining() === 0 &&
    api.getBandEnhancedCharges() === 0 && api.getBandMembers().length === 0 &&
    api.getBandUltRemaining() === 0,
    JSON.stringify([api.getBandStacks(), api.getBandLockRemaining(), api.getBandEnhancedCharges(),
      api.getBandMembers().length, api.getBandUltRemaining()]));
}
}

runTests();
console.log(`\n乐队少女回归：${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
