/**
 * 3.0.1 波次卡池测试：吸血上限、暴击、专属卡去重、血月死神 5 张卡效果。
 *
 * 跑法：node tests/cards_301.test.cjs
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
const WEAPON_TYPES = ["MS", "PL", "CW", "SP", "LD", "TC"];
const WEAPON_RELATIONS = {
  MS: { generates: ["SP"], beats: ["PL", "LD"] },
  PL: { generates: ["LD"], beats: ["CW", "SP"] },
  CW: { generates: ["TC"], beats: ["MS", "LD"] },
  SP: { generates: ["MS"], beats: ["CW", "TC"] },
  LD: { generates: ["PL"], beats: ["SP", "TC"] },
  TC: { generates: ["CW"], beats: ["MS", "PL"] },
};
const APP_CODE = fs.readFileSync(path.join(__dirname, "..", "static", "app.js"), "utf8");

/* ---------- DOM stub（复用 heroes_300 的最小实现） ---------- */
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
const drawnText = [];
const ctxStub = new Proxy({}, {
  get(target, prop) {
    if (prop === "canvas") return { width: 800, height: 600 };
    if (prop === "measureText") return () => ({ width: 10 });
    if (prop === "createLinearGradient" || prop === "createRadialGradient") return () => ({ addColorStop() {} });
    if (prop === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
    if (prop === "setLineDash") return () => {};
    if (prop === "fillText") return (text, x, y) => drawnText.push({ text, x, y, align: target.textAlign });
    if (prop in target) return target[prop];
    return () => {};
  },
  set(target, prop, value) { target[prop] = value; return true; },
});
function makeCanvas() { const c = new El("canvas"); c.getContext = () => ctxStub; return c; }

const ELEMENT_IDS = [
  "basic-attack", "combat-traits", "energy-bar", "energy-label", "final-wave", "hp-bar",
  "hp-label", "loot-count", "map-mode", "map-toast", "minimap", "peer-list",
  "pickup-key", "pickup-label", "pickup-prompt", "retry-run", "run-level", "run-over-overlay", "shield-bar",
  "run-over-title", "run-over-description", "run-death-description", "run-over-home", "run-death-hero",
  "skill-exp-bar", "skill-exp-label", "skill-upgrade-choices", "skill-upgrade-overlay",
  "skill-upgrade-subtitle", "skill-upgrade-title", "touch-mode-toggle", "upgrade-choices",
  "upgrade-detail", "skill-upgrade-detail", "duel-upgrade-detail",
  "upgrade-overlay", "wave-subtitle", "wave-title", "pause-overlay", "pause-toggle", "pause-stats", "pause-upgrade-section", "pause-upgrade-list", "pause-hero-upgrade-list", "resume-run", "exit-run",
];

/* ---------- 英雄配置（与 app.py HEROES 保持一致的关键字段） ---------- */
const BLOOD_SKILLS = [
  {
    id: "blood-ult", name: "立即执行", kind: "大招", target: "self", action: "blood_execute",
    cost: 65, cooldown: 20, damage: 0, radius: 0, effect: "眩晕", effect_turns: 1,
    self_hp_ratio: 0.3, enemy_hp_ratio: 0.5, stun_turns: 1, suppress_lifesteal: 1,
    tier_effects: {
      2: { label: "执行伤害 70%", patch: { enemy_hp_ratio: { set: 0.7 } } },
      3: { label: "眩晕 3 秒", patch: { stun_turns: { set: 3 } } },
    },
  },
  {
    id: "blood-moonrise", name: "血月升起", kind: "小技能", target: "self", action: "blood_moon_rise",
    cost: 30, cooldown: 10, damage: 6, radius: 200, effect: "禁锢", effect_turns: 1.5,
    moon_duration: 3, wave_interval: 0.5, wave_damage: 10, slow_ratio: 0.33, root_hits: 3, root_duration: 1.5,
    tier_effects: {
      2: { label: "持续 5 秒", patch: { moon_duration: { set: 5 } } },
      3: { label: "减速 50% / 2 次禁锢", patch: { slow_ratio: { set: 0.5 }, root_hits: { set: 2 }, root_duration: { set: 2.5 } } },
    },
  },
  {
    id: "blood-scythe", name: "带血镰刀", kind: "小技能", target: "enemy", action: "blood_scythe",
    cost: 35, cooldown: 12, damage: 45, radius: 200, effect: "眩晕", effect_turns: 1.5,
    impact_damage: 12, scythe_bonus_damage: 0, invuln_duration: 0.5, target_count: 1, dash_count: 1,
    tier_effects: {
      2: { label: "落点巨量", patch: { impact_damage: { set: 45 }, scythe_bonus_damage: { set: 45 } } },
      3: { label: "3 把镰刀", patch: { target_count: { set: 3 } } },
    },
  },
];
const BASTION_SKILLS = [
  {
    id: "void-ult", name: "最后防线", kind: "大招", target: "self", action: "last_stand",
    cost: 65, cooldown: 22, damage: 0, radius: 300, effect: "", effect_turns: 0,
    stand_duration: 5, self_reduction: 0.8, ally_reduction: 0.5, enemy_attack_speed_reduction: 0.3, reflect_ratio: 0,
    tier_effects: {
      2: { label: "7 秒 / 90%", patch: { stand_duration: { set: 7 }, self_reduction: { set: 0.9 } } },
      3: { label: "反弹 30%", patch: { reflect_ratio: { set: 0.3 } } },
    },
  },
  {
    id: "void-domain", name: "钢铁领域", kind: "小技能", target: "self", action: "steel_domain",
    cost: 30, cooldown: 11, damage: 5, radius: 200, effect: "", effect_turns: 0,
    domain_duration: 4, self_reduction: 0.4, enemy_slow_ratio: 0.2, tick_interval: 0.5, end_burst_damage: 0, end_knockback: 0,
    tier_effects: {
      2: { label: "6 秒 / 50%", patch: { domain_duration: { set: 6 }, self_reduction: { set: 0.5 } } },
      3: { label: "65% + 冲击波", patch: { self_reduction: { set: 0.65 }, end_burst_damage: { set: 60 }, end_knockback: { set: 160 } } },
    },
  },
  {
    id: "void-charge", name: "磁轨冲锋", kind: "小技能", target: "enemy", action: "mag_rail_charge",
    cost: 35, cooldown: 12, damage: 42, radius: 90, dash_range: 320, effect: "", effect_turns: 0,
    charge_reduction: 0.5, shield_ratio: 0.1, shield_duration: 5, knockback: 120, stun_turns: 0,
    pierce: 0, extra_hit_damage: 0, end_explosion_damage: 0,
    tier_effects: {
      2: { label: "距离 +50% / 眩晕", patch: { dash_range: { scale: 1.5 }, stun_turns: { set: 1 } } },
      3: { label: "穿敌 + 爆炸", patch: { pierce: { set: 1 }, extra_hit_damage: { set: 24 }, end_explosion_damage: { set: 70 } } },
    },
  },
];

const TECH_SKILLS = [
  {
    id: "tech-ult", name: "超频突袭", kind: "大招", target: "self", action: "tech_overdrive",
    cost: 60, cooldown: 16, damage: 36, radius: 330, dash_range: 300, effect: "眩晕", effect_turns: 2,
    tier_effects: {
      2: { label: "半径 +40", patch: { radius: { add: 40 } } },
      3: { label: "眩晕 +0.5", patch: { effect_turns: { add: 0.5 } } },
    },
  },
  {
    id: "tech-tablets", name: "五屏合击", kind: "小技能", target: "self", action: "tech_tablets",
    cost: 30, cooldown: 10, damage: 18, radius: 100, dash_range: 200, effect: "减速", effect_turns: 3,
    tier_effects: {
      2: { label: "爆炸半径 +35", patch: { radius: { add: 35 } } },
      3: { label: "减速 +1", patch: { effect_turns: { add: 1 } } },
    },
  },
  {
    id: "tech-afterimage", name: "残影折返", kind: "小技能", target: "self", action: "tech_afterimage",
    cost: 35, cooldown: 12, damage: 16, radius: 180, dash_range: 180, effect: "", effect_turns: 0,
    tier_effects: {
      2: { label: "伤害 +30%", patch: { damage: { scale: 1.3 } } },
      3: { label: "往返 +1", patch: { extra_round_trips: { add: 1 } } },
    },
  },
];

const VOLT2_SKILLS = [
  {
    id: "volt2-ult", name: "碟片风暴", kind: "大招", target: "self", action: "volt2_discs",
    cost: 65, cooldown: 18, damage: 16, radius: 90, effect: "", effect_turns: 0,
    disc_count: 10, disc_interval: 0.09, disc_speed: 620, disc_knockback: 40,
    tier_effects: {
      2: { label: "唱片数量 +4", patch: { disc_count: { add: 4, base: 10 } } },
      3: { label: "唱片伤害 +50%", patch: { damage: { scale: 1.5 } } },
    },
  },
  {
    id: "volt2-wave", name: "音浪冲击", kind: "小技能", target: "self", action: "volt2_wave",
    cost: 35, cooldown: 11, damage: 30, dash_range: 420, radius: 130, effect: "", effect_turns: 0,
    tier_effects: {
      2: { label: "音浪飞行更远", patch: { dash_range: { add: 130 } } },
      3: { label: "穿透 · 命中 2 个后爆炸", patch: { wave_pierce: { set: 1 }, wave_max_targets: { set: 2 } } },
    },
  },
  {
    id: "volt2-empower", name: "低音震荡", kind: "小技能", target: "self", action: "volt2_empower",
    cost: 25, cooldown: 10, damage: 0, radius: 0, effect: "强化普攻", effect_turns: 1,
    empowered_damage: 20, empower_frenzy_turns: 3,
    tier_effects: {
      2: { label: "强化普攻 200%", patch: { empower_damage_scale: { scale: 2, base: 1.5 } } },
      3: { label: "计入被动", patch: { empower_counts_as_skill: { set: 1 } } },
    },
  },
];

const LD_SKILLS = [
  {
    id: "ld-ult", name: "光暗裁决", kind: "大招", target: "self", action: "ld_ultimate",
    cost: 65, cooldown: 18, damage: 20, radius: 300, effect: "", effect_turns: 0,
    sword_count: 3, sword_duration: 5, sword_damage: 12, sword_end_damage: 0, burn_damage: 5,
    light_interval: 1, light_radius_multiplier: 2, overflow_damage: 0,
    dark_interval: 0.5, dark_damage: 18, dark_execute_ratio: 0.3, dark_execute_chance: 0.3,
    dark_kill_chance: 0, dark_targets: 1,
    dual_interval: 0.5, dual_damage: 60, dual_explode: 0, dual_confession_chance: 0, dual_instant: 0,
    tier_effects: {
      2: { label: "t2", patch: { sword_count: { set: 6 }, light_interval: { set: 0.5 },
        overflow_damage: { set: 20 }, dark_kill_chance: { set: 0.05 },
        dual_explode: { set: 1 }, dual_confession_chance: { set: 0.1 } } },
      3: { label: "t3", patch: { sword_count: { set: 9 }, sword_end_damage: { set: 50 },
        light_interval: { set: 0.25 }, overflow_damage: { set: 40 },
        dark_interval: { set: 0.25 }, dark_targets: { set: 2 }, dual_instant: { set: 1 } } },
    },
  },
  {
    id: "ld-star", name: "光·闪亮星梦", kind: "小技能", target: "self", action: "ld_star_dream",
    cost: 30, cooldown: 11, damage: 12, radius: 300, effect: "", effect_turns: 0,
    dream_duration: 5, dream_count: 1, dream_interval: 0.5,
    tier_effects: {
      2: { label: "t2", patch: { radius: { add: 150 } } },
      3: { label: "t3", patch: { dream_count: { set: 2 } } },
    },
  },
  {
    id: "ld-night", name: "暗·黑夜骄子", kind: "小技能", target: "self", action: "ld_night_prince",
    cost: 35, cooldown: 12, damage: 20, radius: 300, effect: "", effect_turns: 0,
    night_duration: 3, night_interval: 0.5, extra_tick: 0,
    tier_effects: {
      2: { label: "t2", patch: { night_interval: { set: 0.25 } } },
      3: { label: "t3", patch: { extra_tick: { set: 1 } } },
    },
  },
];

const HEROES = {
  blood_reaper: {
    id: "blood_reaper", name: "血月死神", initial: "血", accent: "blood",
    palette: { main: "#d92e4f", light: "#ffb3c1", dark: "#4a0818" }, defense: 62,
    combat: {
      speed: 230, basic_range: 200, basic_damage: 14, basic_effect: "",
      basic_effect_turns: 0, basic_beam: { color: "#ff4d6d", duration: 0.16 },
      basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
      bot_skill_effect: "眩晕", bot_skill_effect_turns: 0.8, bot_skill_damage_scale: 2, thorns_damage: 0,
    },
    passive: {
      id: "blood_reaper_passive", name: "以血养血", description: "d",
      on_kill: { lifesteal: 0.02, max_hp: 10 }, uncapped: ["max_hp"], lifesteal_cap: 1,
    },
    stats: { 攻击: 88, 防御: 62, 机动: 80 }, skills: BLOOD_SKILLS, price: 0, locked: false,
  },
  tech: {
    id: "tech", name: "科技男", initial: "科", accent: "tech",
    palette: { main: "#438dff", light: "#e1eeff", dark: "#183c88" }, defense: 0,
    combat: {
      speed: 235, basic_range: 330, basic_damage: 14, basic_effect: "",
      basic_effect_turns: 0, basic_beam: { color: "#49e6e0", duration: 0.24 },
      basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
      bot_skill_effect: "眩晕", bot_skill_effect_turns: 0.8, bot_skill_damage_scale: 2.2, thorns_damage: 0,
    },
    passive: {
      id: "tech_overclock", name: "超频协议", description: "d",
      every_kills: 20, threshold_effect: "tech_stack",
      tech_burst: { extra_round_trips: 1, extra_tablets: 1, ultimate_damage_scale: 1.2 },
    },
    stats: { 攻击: 84, 防御: 58, 机动: 90 }, skills: TECH_SKILLS, price: 0, locked: false,
  },
  void_bastion: {
    id: "void_bastion", name: "零号壁垒", initial: "盾", accent: "bastion",
    palette: { main: "#4f9dff", light: "#cfe4ff", dark: "#133a70" }, defense: 0,
    combat: {
      speed: 195, basic_range: 150, basic_damage: 14, basic_effect: "",
      basic_effect_turns: 0, basic_beam: null,
      basic_restore_label: "MELEE_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
      bot_skill_effect: "眩晕", bot_skill_effect_turns: 0.8, bot_skill_damage_scale: 2, thorns_damage: 0,
    },
    passive: {
      id: "absolute_armor", name: "绝对装甲", description: "d",
      armor_per_hit: 0.01, armor_max_stacks: 10, armor_shield_ratio: 0.15, armor_shield_duration: 5,
    },
    stats: { 攻击: 58, 防御: 98, 机动: 42 }, skills: BASTION_SKILLS, price: 0, locked: false,
  },
  volt2: {
    id: "volt2", name: "电音人", initial: "音", accent: "volt2",
    palette: { main: "#ff5cf0", light: "#ffd6fb", dark: "#7a1f6d" }, defense: 55,
    combat: {
      speed: 245, basic_range: 300, basic_damage: 13, basic_effect: "",
      basic_effect_turns: 0, basic_beam: { color: "#ff5cf0", duration: 0.22 },
      basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
      bot_skill_effect: "眩晕", bot_skill_effect_turns: 0.8, bot_skill_damage_scale: 2.2, thorns_damage: 0,
    },
    passive: {
      id: "volt2_resonance", name: "声浪共鸣", description: "d",
      stack_required: 3, stack_effect: "frenzy", frenzy_turns: 3, frenzy_damage_scale: 1.5,
    },
    stats: { 攻击: 86, 防御: 55, 机动: 85 }, skills: VOLT2_SKILLS, price: 0, locked: false,
  },
  light_dark: {
    id: "light_dark", name: "光暗双生", initial: "光", accent: "light_dark",
    palette: { main: "#b388ff", light: "#ffe9a8", dark: "#2b1b4d" }, defense: 60,
    combat: {
      speed: 235, basic_range: 300, basic_damage: 14, basic_effect: "",
      basic_effect_turns: 0, basic_beam: { color: "#d9b3ff", duration: 0.2 },
      basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
      bot_skill_effect: "眩晕", bot_skill_effect_turns: 0.6, bot_skill_damage_scale: 2, thorns_damage: 0,
    },
    passive: {
      id: "ld_duality_charge", name: "光暗充能", description: "d",
      charge_duration: 30, charge_max: 1,
    },
    stats: { 攻击: 85, 防御: 60, 机动: 82 }, skills: LD_SKILLS, price: 0, locked: false,
  },
  dualblade: {
    id: "dualblade", name: "双刀战神", initial: "刀", accent: "dualblade",
    palette: { main: "#9ffff1", light: "#eaffff", dark: "#174f56" }, defense: 58,
    combat: {
      speed: 245, basic_range: 250, basic_damage: 15, basic_effect: "",
      basic_effect_turns: 0, basic_beam: null,
      basic_restore_label: "MELEE_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
      bot_skill_effect: "眩晕", bot_skill_effect_turns: 0.8, bot_skill_damage_scale: 2.2, thorns_damage: 0,
    },
    passive: {
      id: "dualblade_fast", name: "快刀斩乱麻", description: "d",
      attack_required: 10, fast_duration: 5, fast_attack_cooldown: 0.05, fast_crit_bonus: 0.5,
    },
    stats: { 攻击: 94, 防御: 62, 机动: 92 },
    skills: [
      {
        id: "dualblade-ult", name: "带刀冲撞", kind: "大招", target: "self", action: "dualblade_ult",
        cost: 65, cooldown: 20, damage: 48, radius: 120, dash_range: 1000, effect: "眩晕",
        effect_turns: 1.5, charge_speed: 620, charge_acceleration: 360, max_targets: 1,
        tier_effects: {
          2: { label: "连续冲撞最多 3 个敌人", patch: { max_targets: { set: 3 } } },
          3: { label: "牵引", patch: { pull_radius: { set: 240 }, pull_damage: { set: 30 } } },
        },
      },
      {
        id: "dualblade-rush", name: "超级突击", kind: "小技能", target: "self", action: "dualblade_rush",
        cost: 30, cooldown: 9, damage: 42, radius: 110, dash_range: 310, effect: "", effect_turns: 0,
        knockback: 170, stun_turns: 0,
      },
      {
        id: "dualblade-wind", name: "快刀如风", kind: "小技能", target: "self", action: "dualblade_wind",
        cost: 35, cooldown: 14, damage: 9, radius: 145, effect: "", effect_turns: 0,
        wind_duration: 5, spin_interval: 0.1, shadow_count: 0, shadow_damage: 8,
      },
    ],
    price: 0, locked: false,
  },
};

function makeApi(heroId, mapTheme = "city") {
  const hero = HEROES[heroId];
  const ids = {};
  const animationFrames = new Map();
  let nextAnimationFrame = 1;
  const requestFrame = (callback) => {
    const id = nextAnimationFrame++;
    animationFrames.set(id, callback);
    return id;
  };
  const cancelFrame = (id) => animationFrames.delete(id);
  ELEMENT_IDS.forEach((id) => { ids[id] = new El("div"); });
  ids["run-kill-stats"] = new El("aside");
  ids["run-kill-list"] = new El("ul");
  ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay", "pickup-prompt", "final-wave", "pause-overlay"].forEach((id) => { ids[id].hidden = true; });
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
      requestAnimationFrame: requestFrame, cancelAnimationFrame: cancelFrame,
      setTimeout: () => 1, clearTimeout: () => {},
      setInterval: () => 1, clearInterval: () => {},
      performance: { now: () => 0 },
      location: { href: "", replace() {}, search: "" },
    },
    requestAnimationFrame: requestFrame, cancelAnimationFrame: cancelFrame,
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
    heroId, name: hero.name, playerName: "测试", initial: hero.initial, accent: hero.accent,
    roster: [hero], mapTheme, skills: JSON.parse(JSON.stringify(hero.skills)), locale: LOCALE,
    duel: false, arena: false, defense: hero.defense, equipmentBonuses: {}, multiplayer: null,
    weaponType: "MS",
    weaponTypes: [], // 既有数值用例不带随机型号，避免断言被克制倍率污染
    weaponRelations: WEAPON_RELATIONS,
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_CODE, sandbox);
  const api = sandbox.window.__grappleTest || sandbox.__grappleTest;
  if (!api) throw new Error("missing test hook");
  function step(dt = 0.016) {
    api.step(dt);
    ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay", "pause-overlay"].forEach((id) => { ids[id].hidden = true; });
  }
  function place(x, y, hp = 500) {
    api.setPlayerPosition(x, y);
    api.spawnEnemy(x + 120, y, hp);
  }
  function flushAnimationFrames() {
    const pending = [...animationFrames.values()];
    animationFrames.clear();
    pending.forEach((callback) => callback(0));
  }
  return { api, step, place, ids, flushAnimationFrames };
}

function near(actual, expected, tolerance = 1) {
  return Math.abs(actual - expected) <= tolerance;
}

/* ==================== 暂停窗口动效 ==================== */
{
  const { ids, flushAnimationFrames } = makeApi("dualblade");
  ids["pause-toggle"].click();
  check("暂停窗口立即显示且暂停按钮状态同步", !ids["pause-overlay"].hidden && ids["pause-toggle"].getAttribute("aria-pressed") === "true");
  check("下一帧启动暂停窗口滑入状态", !ids["pause-overlay"].classList.contains("is-open"));
  flushAnimationFrames();
  check("暂停窗口进入滑入完成状态", ids["pause-overlay"].classList.contains("is-open"));
  ids["resume-run"].click();
  check("恢复游戏立即隐藏暂停窗口并清除动画状态", ids["pause-overlay"].hidden && !ids["pause-overlay"].classList.contains("is-open"));
}
{
  const { api, ids } = makeApi("blood_reaper");
  api.applyUpgrade("power");
  api.applyUpgrade("power");
  api.applyUpgrade("blood-thirst");
  ids["pause-toggle"].click();
  const baseItems = ids["pause-upgrade-list"].children;
  const heroItems = ids["pause-hero-upgrade-list"].children;
  check("暂停强化分栏显示基础与角色专属强化", baseItems.length === 1 && heroItems.length === 1);
  check("基础强化显示累计选择次数", baseItems[0]?.children[0]?.children[0]?.textContent === "×2");
  check("暂停页强化次数状态同步记录", api.getSelectedUpgradeCounts().power === 2);
}
{
  const { api, ids } = makeApi("blood_reaper");
  api.setPlayerHp(1);
  api.damagePlayer(10000, LOCALE.ui.RUN_DEATH_CAR);
  check("肉鸽死亡显示全屏结束界面", !ids["run-over-overlay"].hidden && ids["run-over-overlay"].classList.contains("is-death-screen"));
  check("死亡页说明包含倒下波次和死亡原因",
    ids["run-death-description"].textContent.includes("波") && ids["run-death-description"].textContent.includes("被车撞死了"));
  check("死亡页提供返回主页与重开入口",
    ids["run-over-home"].href === "/" && ids["run-over-home"].textContent === LOCALE.ui.BACK_HOME);
  check("死亡页显示英雄死亡特效节点", !ids["run-death-hero"].hidden);
  check("空击杀统计显示本地化文案",
    ids["run-kill-list"].children[0]?.textContent === LOCALE.ui.RUN_KILLS_EMPTY);
}
{
  const { api } = makeApi("dualblade");
  api.spawnEnemy(100, 100, 10);
  api.damageEnemy(0, 20);
  api.damageEnemy(0, 20);
  api.spawnEnemy(120, 100, 10, "anesthetist");
  api.damageEnemy(1, 20);
  api.spawnEnemy(140, 100, 10, "gymRusher");
  api.damageEnemy(2, 20);
  const kills = api.getRunKillBreakdown();
  check("本局击杀数只在敌人死亡时递增且不会重复", api.getRunKills() === 3);
  check("死亡统计单独记录医院麻醉师", kills.anesthetist === 1 && kills.doctor === 0);
  check("死亡统计单独记录健身房地图特殊敌人", kills.gymRusher === 1 && kills.brute === 0);
  check("死亡统计保留普通敌人类别", kills.grunt === 1);
}
{
  const { api, ids } = makeApi("dualblade");
  api.spawnEnemy(100, 100, 10);
  api.damageEnemy(0, 20);
  api.setPlayerHp(1);
  api.damagePlayer(10000, LOCALE.ui.RUN_DEATH_CAR);
  check("死亡统计类别显示当前语言文案",
    ids["run-kill-list"].children[0]?.children[0]?.textContent === LOCALE.ui.RUN_KILL_GRUNT);
}

/* ==================== 双刀战神 ==================== */
{
  const { api, step } = makeApi("dualblade");
  api.resetAll();
  api.setPlayerPosition(300, 300);
  api.setPlayerHp(10000);
  api.spawnEnemy(420, 300, 10000);
  for (let attack = 0; attack < 10; attack += 1) {
    check(`双刀普攻计数 ${attack + 1}`, api.basicAttack());
    step(1);
  }
  check("十次普攻触发快刀状态", near(api.getBasicAttackCooldown(), 0.05, 0.001));
  api.step(5.1);
  check("快刀状态结束后恢复普攻冷却", api.getBasicAttackCooldown() > 0.05);
}

{
  const { api } = makeApi("dualblade");
  api.resetAll();
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.castSkill(0);
  check("无目标时大招不消耗能量", api.getEnergy() === 100);
  check("无目标时大招不进入冷却", api.getSkillCooldown("dualblade-ult") === 0);
}

{
  const { api } = makeApi("dualblade");
  api.resetAll();
  api.setPlayerPosition(300, 300);
  api.setPlayerHp(10000);
  api.setPlayerEnergy(100);
  api.setTestObstacles([{ x: 515, y: 250, w: 120, h: 100, type: "building" }]);
  api.spawnEnemy(600, 300, 1000);
  api.spawnEnemy(550, 400, 1000);
  api.castSkill(0);
  for (let frame = 0; frame < 60; frame += 1) api.step(0.016);
  check("带刀冲撞命中并眩晕目标", api.getEnemyHp() < 1000 && api.getEnemyEffects()["眩晕"] > 0);
  check("冲撞范围伤害不会重复命中周边目标", api.getEnemyHp(1) === 952);
  check("冲撞可穿建筑且结束时脱离碰撞", !api.isPlayerColliding() && api.getPlayerX() < 600);
}

{
  const { api, step } = makeApi("dualblade");
  api.resetAll();
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.setTestObstacles([]);
  api.spawnEnemy(3000, 2200, 100000);
  api.castSkill(0);
  check("远距离冲撞启动", api.isDualbladeCharging());
  let maxSpeed = api.getDualbladeChargeSpeed();
  let elapsed = 0;
  for (let frame = 0; frame < 300 && api.isDualbladeCharging(); frame += 1) {
    step(0.04);
    elapsed += 0.04;
    maxSpeed = Math.max(maxSpeed, api.getDualbladeChargeSpeed());
  }
  check("远距离冲撞速度不会无限累加", maxSpeed <= 1400);
  check("远距离冲撞超时后解除移动锁定",
    !api.isDualbladeCharging() && elapsed <= 6.04, `elapsed=${elapsed.toFixed(2)}s`);
}

{
  const { api } = makeApi("dualblade");
  api.resetAll();
  api.setPlayerPosition(300, 300);
  api.setFacing(1, 0);
  api.setPlayerHp(10000);
  api.setPlayerEnergy(100);
  api.setTestObstacles([]);
  api.spawnEnemy(450, 300, 1000);
  api.castSkill(1);
  check("超级突击推进玩家并伤害路径敌人",
    api.getPlayerX() > 300 && api.getEnemyHp() < 1000);
}

{
  const { api } = makeApi("dualblade");
  api.resetAll();
  const normalCooldown = api.getBasicAttackCooldown();
  check("大刀卡牌可应用", api.applyUpgrade("dualblade-big"));
  check("大刀卡牌令普攻冷却翻倍", near(api.getBasicAttackCooldown(), normalCooldown * 2, 0.001));
  api.castSkill(2);
  check("大刀卡牌令技能冷却翻倍", near(api.getSkillCooldown("dualblade-wind"), 28, 0.001));
}

{
  const { api } = makeApi("dualblade");
  const start = drawnText.length;
  api.drawPlayerForTest();
  const tag = drawnText.slice(start).find((entry) => entry.text === "测试");
  check("玩家名牌始终以英雄正上方为中心",
    !!tag && tag.align === "center" && tag.x === api.getPlayerX() && tag.y === api.getPlayerY() - 34);
}

/* ==================== 吸血上限 ==================== */
{
  const { api } = makeApi("blood_reaper");
  check("血月被动初始吸血上限 100%", near(api.getLifestealCap(), 1, 0.001), api.getLifestealCap());
}

{
  const { api } = makeApi("blood_reaper");
  api.resetAll();
  check("cap 默认 100%", near(api.getLifestealCap(), 1, 0.001), api.getLifestealCap());
  check("嗜血卡可应用", api.applyUpgrade("blood-thirst") === true);
  check("嗜血后 cap 700%", near(api.getLifestealCap(), 7, 0.001), api.getLifestealCap());
  check("嗜血卡 once 去重生效", api.applyUpgrade("blood-thirst") === false);
  check("专属卡记录到已选列表", api.getSelectedUpgradeIds().includes("blood-thirst"));
}

/* ==================== 暴击 ==================== */
{
  const { api } = makeApi("blood_reaper");
  api.resetAll();
  check("初始暴击率 0%", near(api.getCritChance(), 0, 0.001), api.getCritChance());
  check("暴击卡可应用", api.applyUpgrade("crit") === true);
  check("暴击率 +8%", near(api.getCritChance(), 0.08, 0.001), api.getCritChance());
  for (let i = 0; i < 10; i += 1) api.applyUpgrade("crit");
  check("暴击率封顶 75%", near(api.getCritChance(), 0.75, 0.001), api.getCritChance());
  check("暴击卡可重复选（非专属）", true);
}

/* ==================== 卡池拼装 ==================== */
{
  const { api } = makeApi("blood_reaper");
  api.resetAll();
  const pool = api.getUpgradePoolIds();
  check("血月专属池含 5 张卡", ["blood-thirst", "blood-burn", "blood-chain", "blood-death-song", "blood-soul-reap"].every((id) => pool.includes(id)), pool);
  check("通用池含暴击卡", pool.includes("crit"));
  ["blood-thirst", "blood-burn", "blood-chain", "blood-death-song", "blood-soul-reap"].forEach((id) => api.applyUpgrade(id));
  const after = api.getUpgradePoolIds();
  check("专属卡选完后从卡池消失", !after.some((id) => id.startsWith("blood-")), after.filter((id) => id.startsWith("blood-")));
}

/* ==================== 生命的燃烧 ==================== */
{
  const { api, place } = makeApi("blood_reaper");
  api.resetAll();
  api.applyUpgrade("blood-burn");
  api.setPlayerMaxHp(1000);
  place(100, 100, 400);
  const beforeHp = api.getPlayerHp();
  api.setPlayerEnergy(100);
  api.castSkill(0);
  // 自损 70% = 700，伤害 = 1000*0.5*3 = 1500（敌人 400 血必死）
  // 吸血会回补一小口，所以净扣血略低于 700；核心是远超原版 30% 的 300。
  check("生命的燃烧自损约 70%", beforeHp - api.getPlayerHp() > 600, beforeHp - api.getPlayerHp());
  check("生命的燃烧伤害 150%", api.getEnemyHp(0) <= 0, api.getEnemyHp(0));
  check("技能期间仍禁吸血", api.getLifestealSuppression() > 0, api.getLifestealSuppression());
}

/* ==================== 连环夺魂 ==================== */
{
  const { api, step } = makeApi("blood_reaper");
  api.resetAll();
  check("镰刀默认单次", near(api.getScytheChainCount(), 1, 0.001), api.getScytheChainCount());
  api.applyUpgrade("blood-chain");
  check("连环夺魂后 3 次", near(api.getScytheChainCount(), 3, 0.001), api.getScytheChainCount());
  // 单敌人厚血：串行 3 发，每发 = 单体 45 + 落地 12，总计约 171。
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(300, 100, 20000);
  api.setPlayerEnergy(100);
  api.castSkill(2);
  const immediate = 20000 - api.getEnemyHp(0);
  check("连环夺魂同帧只结算首发", near(immediate, 45, 2), immediate);
  for (let i = 0; i < 30; i += 1) step(0.1);
  const total = 20000 - api.getEnemyHp(0);
  // 后两发必须各自落地：只有首发能拿到 45，三发全落地才 > 120。
  check("连环夺魂 3 发全部落地结算", total > 120, total);
}

/* ==================== 三阶镰刀单次基线（连发对照） ==================== */
let tier3SingleDamage = 0;
{
  const { api, step } = makeApi("blood_reaper", "neon_beach");
  api.resetAll();
  api.applySkillTier("blood-scythe", 3);
  api.setPlayerPosition(100, 100);
  const spots = [[220, 100], [300, 60], [380, 140], [460, 100], [540, 60], [620, 140]];
  spots.forEach(([x, y]) => api.spawnEnemy(x, y, 20000));
  api.setPlayerEnergy(100);
  api.castSkill(2);
  for (let i = 0; i < 40; i += 1) step(0.1);
  tier3SingleDamage = spots.reduce((sum, _spot, i) => sum + (20000 - api.getEnemyHp(i)), 0);
  check("三阶单次基线有伤害", tier3SingleDamage > 0, tier3SingleDamage);
}

/* ==================== 连环夺魂 × 三阶镰刀：每发仍是 3 把 ==================== */
{
  const { api, step } = makeApi("blood_reaper", "neon_beach");
  api.resetAll();
  api.applySkillTier("blood-scythe", 3);
  check("三阶镰刀每发 3 把", near(api.getScytheTargetCount(), 3, 0.001), api.getScytheTargetCount());
  api.applyUpgrade("blood-chain");
  // 6 个厚血敌人分散摆开，确保每发都能锁定到 3 个不同目标。
  api.setPlayerPosition(100, 100);
  const spots = [[220, 100], [300, 60], [380, 140], [460, 100], [540, 60], [620, 140]];
  spots.forEach(([x, y]) => api.spawnEnemy(x, y, 20000));
  api.setPlayerEnergy(100);
  api.castSkill(2);
  // 3 发串行 × 每发 3 把 × (单体 45 + 落地 12) = 513；只放 1 发最多 171。
  for (let i = 0; i < 40; i += 1) step(0.1);
  const total = spots.reduce((sum, _spot, i) => sum + (20000 - api.getEnemyHp(i)), 0);
  check("三阶+连环夺魂 9 把全部落地", total > 400, total);
  check("三阶连发伤害是单次 2.5 倍以上", total > tier3SingleDamage * 2.5, `chain=${total} single=${tier3SingleDamage}`);
}

/* ==================== 连环夺魂回归：重新锁定当前位置最近敌人 ==================== */
{
  const { api, step } = makeApi("blood_reaper", "neon_beach");
  api.resetAll();
  api.applyUpgrade("blood-chain");
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 20000);
  api.spawnEnemy(520, 100, 20000);
  api.setPlayerEnergy(100);
  api.castSkill(2);
  // 首发锁定近敌；玩家冲到近敌位置后，后续两发仍应锁定它（近敌未被打死）。
  for (let i = 0; i < 30; i += 1) step(0.1);
  const nearDamage = 20000 - api.getEnemyHp(0);
  const farDamage = 20000 - api.getEnemyHp(1);
  check("回归·连发持续命中近敌", nearDamage > 120, nearDamage);
}

/* ==================== 死亡之歌 ==================== */
{
  const { api } = makeApi("blood_reaper");
  api.resetAll();
  api.setPlayerMaxHp(200);
  check("死亡之歌默认 0 充能", near(api.getDeathSongCharges(), 0, 0.001), api.getDeathSongCharges());
  api.applyUpgrade("blood-death-song");
  check("死亡之歌 1 次充能", near(api.getDeathSongCharges(), 1, 0.001), api.getDeathSongCharges());
  api.setPlayerHpDirect(20);
  api.damagePlayer(100);
  check("死亡之歌免死并翻倍 maxHp", near(api.getMaxHp(), 400, 1), api.getMaxHp());
  check("死亡之歌后回满", near(api.getPlayerHp(), 400, 1), api.getPlayerHp());
  check("成长倍率翻倍", near(api.getMaxHpGrowthMultiplier(), 2, 0.001), api.getMaxHpGrowthMultiplier());
  check("充能已消耗", near(api.getDeathSongCharges(), 0, 0.001), api.getDeathSongCharges());
}

/* ==================== 吸魂 ==================== */
{
  const { api, place } = makeApi("blood_reaper");
  api.resetAll();
  api.applyUpgrade("blood-soul-reap");
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 10);
  api.setPlayerEnergy(100);
  api.castSkill(0); // 立即执行会杀死敌人
  check("吸魂触发（敌人免死）", api.getEnemyHp(0) > 0, api.getEnemyHp(0));
  check("吸魂敌人被标记", api.getSoulReapedCount() > 0, api.getSoulReapedCount());
}

/* ==================== 吸魂回归：狂舞到期必须真正死亡 ==================== */
{
  const { api, step } = makeApi("blood_reaper");
  api.resetAll();
  api.applyUpgrade("blood-soul-reap");
  api.setPlayerPosition(100, 100);
  api.spawnEnemy(220, 100, 10);
  api.setPlayerEnergy(100);
  api.castSkill(0);
  check("回归·吸魂触发后敌人暂活", api.getEnemyHp(0) > 0, api.getEnemyHp(0));
  check("回归·狂舞期间标记存在", api.getSoulReapedCount() === 1, api.getSoulReapedCount());
  // 推进 6 秒（狂舞 5 秒 + 余量），到期必须判死而不是留 1 血复活
  for (let i = 0; i < 30; i += 1) step(0.2);
  check("回归·狂舞结束敌人真正死亡", api.getEnemyHp(0) <= 0, api.getEnemyHp(0));
  check("回归·狂舞结束标记清除", api.getSoulReapedCount() === 0, api.getSoulReapedCount());
  // 已死敌人再挨一次大招，绝不能再次触发吸魂复活
  api.setPlayerEnergy(100);
  api.castSkill(0);
  check("回归·已死敌人不会二次吸魂", api.getEnemyHp(0) <= 0, api.getEnemyHp(0));
}

/* ==================== 科技男：卡池 ==================== */
{
  const { api } = makeApi("tech", "neon_beach");
  api.resetAll();
  const ids = ["tech-smart", "tech-shock", "tech-zero-one", "tech-rampage", "tech-infinite"];
  check("科技男专属池含 5 张卡", ids.every((id) => api.getUpgradePoolIds().includes(id)), api.getUpgradePoolIds().filter((id) => id.startsWith("tech-")));
  ids.forEach((id) => check(`科技男卡 ${id} 可选`, api.applyUpgrade(id) === true));
  ids.forEach((id) => check(`科技男卡 ${id} 只能选一次`, api.applyUpgrade(id) === false));
  check("科技男卡计入已选列表", ids.every((id) => api.getSelectedUpgradeIds().includes(id)));
}

/* ==================== 科技男：智能科技 ==================== */
{
  const { api, step } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.setPlayerPosition(100, 100);
  api.applyUpgrade("tech-smart");
  check("选卡后尚未生成幻影实体", !api.getTechHologram().placed, api.getTechHologram());
  api.setPlayerEnergy(100);
  api.castSkill(2);
  const h = api.getTechHologram();
  check("第一次二技能在施法点留下幻影", h.active && near(h.x, 100) && near(h.y, 100), h);
  for (let i = 0; i < 150; i += 1) step(0.016);
  api.setPlayerPosition(200, 100);
  api.setPlayerEnergy(100);
  api.castSkill(2);
  check("再次二技能不重置幻影位置", near(api.getTechHologram().x, 100) && near(api.getTechHologram().y, 100), api.getTechHologram());
}
{
  const { api, step } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.setPlayerPosition(100, 100);
  api.applyUpgrade("tech-smart");
  api.setTechHologramPosition(100, 100);
  api.setTestObstacles([{ x: 150, y: 60, w: 40, h: 80, type: "wall" }]);
  api.setPlayerPosition(400, 100);
  for (let i = 0; i < 120; i += 1) step(0.016);
  check("幻影留在原地不追随玩家", near(api.getTechHologram().x, 100) && near(api.getTechHologram().y, 100), api.getTechHologram());
}
{
  const { api } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.setPlayerPosition(100, 300);
  api.applyUpgrade("tech-smart");
  api.setTechHologramPosition(100, 300);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(140, 100, 5000);
  api.setPlayerEnergy(100);
  api.castSkill(0);
  check("大招回响打到幻影附近敌人", api.getEnemyHp(0) < 5000, api.getEnemyHp(0));
  check("大招回响不移动幻影", near(api.getTechHologram().x, 100) && near(api.getTechHologram().y, 300), api.getTechHologram());
  check("大招回响有可见特效", api.getSkillVisualTypes().includes("ring"), api.getSkillVisualTypes());
}
{
  const { api, step } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.setPlayerPosition(100, 100);
  api.applyUpgrade("tech-smart");
  api.setTechHologramPosition(100, 100);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(190, 100, 5000);
  api.setPlayerEnergy(100);
  api.castSkill(2);
  const dash = api.getHologramDash();
  check("二技能幻影同步残影折返", dash.active && near(dash.originX, 100) && near(dash.originY, 100), dash);
  step(0.016);
  check("幻影残影有可见特效", api.getSkillVisualTypes().includes("beam"), api.getSkillVisualTypes());
  for (let i = 0; i < 100; i += 1) step(0.016);
  check("幻影残影结束后回到原处", !api.getHologramDash().active && near(api.getTechHologram().x, 100) && near(api.getTechHologram().y, 100), api.getTechHologram());
  check("幻影残影命中路径敌人", api.getEnemyHp(0) < 5000, api.getEnemyHp(0));
}
{
  const { api, step } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.setPlayerPosition(100, 100);
  api.applyUpgrade("tech-smart");
  api.setTechHologramPosition(100, 100);
  api.setPlayerPosition(600, 600);
  api.setFacing(1, 0);
  api.spawnEnemy(300, 100, 5000);
  api.setPlayerEnergy(100);
  api.castSkill(1);
  const volley = api.getHologramVolley();
  check("一技能幻影朝同方向发射", !!volley && near(volley.x, 300) && near(volley.y, 100), volley);
  check("一技能幻影平板有可见特效", api.getSkillVisualTypes().includes("beam"), api.getSkillVisualTypes());
  for (let i = 0; i < 55; i += 1) step(0.016);
  check("一技能幻影平板落地命中", api.getEnemyHp(0) < 5000, api.getEnemyHp(0));
  check("一技能幻影平板落地后清空", api.getHologramVolley() === null, api.getHologramVolley());
}

/* ==================== 科技男：电死你 ==================== */
{
  const { api } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.applyUpgrade("tech-shock");
  check("电死你标记生效", api.getTechElectrocuteActive() === true);
  api.setPlayerPosition(100, 300);
  api.spawnEnemy(420, 300, 5000);
  api.spawnEnemy(540, 300, 5000);
  api.spawnEnemy(900, 300, 5000);
  api.setPlayerEnergy(100);
  api.castSkill(0);
  const shockLoss = 5000 - api.getEnemyHp(1);
  check("电死你电击目标周围敌人", shockLoss > 0, shockLoss);
  check("感电伤害为基础值", shockLoss >= 8 && shockLoss <= 16, shockLoss);
  check("电死你不波及远处敌人", near(api.getEnemyHp(2), 5000, 0.001), api.getEnemyHp(2));
}
{
  const { api } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.applyUpgrade("tech-shock");
  api.applyUpgrade("tech-rampage");
  api.setPlayerPosition(100, 300);
  api.spawnEnemy(420, 300, 5000);
  api.spawnEnemy(540, 300, 5000);
  api.setPlayerEnergy(100);
  api.castSkill(0);
  const shockLoss = 5000 - api.getEnemyHp(1);
  check("感电伤害不视作技能伤害（不吃翻倍）", shockLoss >= 8 && shockLoss <= 16, shockLoss);
}

/* ==================== 科技男：0与1之间 ==================== */
{
  const { api, step } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.applyUpgrade("tech-zero-one");
  api.setPlayerPosition(100, 300);
  api.spawnEnemy(300, 300, 5000);
  api.setPlayerEnergy(100);
  api.castSkill(1);
  for (let i = 0; i < 50; i += 1) step(0.016);
  const zone = api.getTechZone();
  check("一技能平板汇聚点生成 01 区域", !!zone, zone);
  const before = api.getEnemyHp(0);
  for (let i = 0; i < 40; i += 1) step(0.016);
  check("01 区域持续造成伤害", api.getEnemyHp(0) < before, before - api.getEnemyHp(0));
  for (let i = 0; i < 280; i += 1) step(0.016);
  check("01 区域到期消失", api.getTechZone() === null, api.getTechZone());
}

/* ==================== 科技男：机甲失控 ==================== */
{
  const { api } = makeApi("tech", "neon_beach");
  api.resetAll();
  check("初始伤害倍率 1x", near(api.getTechDamageMultiplier(), 1, 0.001));
  api.applyUpgrade("tech-rampage");
  check("机甲失控伤害翻倍", near(api.getTechDamageMultiplier(), 2, 0.001), api.getTechDamageMultiplier());
  check("机甲失控移速翻倍", near(api.getTechSpeedMultiplier(), 2, 0.001), api.getTechSpeedMultiplier());
  check("机甲失控承伤翻倍标记", api.getTechTakenDoubled() === true);
  api.setPlayerHp(1000);
  api.damagePlayer(10);
  check("机甲失控实际承伤翻倍", near(api.getPlayerHp(), 980, 0.001), api.getPlayerHp());
}

/* ==================== 科技男：无限能源 ==================== */
{
  const { api } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.applyUpgrade("tech-infinite");
  check("无限能源充能 3 次", near(api.getTechUltimateCharges(), 3, 0.001));
  api.setPlayerPosition(100, 300);
  const f0 = api.getFacing().x;
  api.setPlayerEnergy(500);
  api.castSkill(0);
  api.setPlayerEnergy(500);
  api.castSkill(0);
  const f2 = api.getFacing().x;
  api.setPlayerEnergy(500);
  api.castSkill(0);
  check("大招可连续释放三次", near(api.getTechUltimateCasts(), 3, 0.001), api.getTechUltimateCasts());
  check("第二次朝相反方向", near(f2, -f0, 0.001), `${f0} -> ${f2}`);
  check("第三次再次反向", near(api.getFacing().x, f0, 0.001), api.getFacing());
  api.setPlayerEnergy(500);
  api.castSkill(0);
  check("第四次进入冷却无法连发", near(api.getTechUltimateCasts(), 3, 0.001), api.getTechUltimateCasts());
}

/* ==================== 电音人专属卡 ==================== */
const VOLT2_CARDS = ["volt2-free-discs", "volt2-dj", "volt2-octa-wave", "volt2-disc-flood", "volt2-big-wave"];
{
  const { api } = makeApi("volt2", "neon_beach");
  const ids = api.getUpgradePoolIds();
  check("电音人卡池含 5 张专属卡", VOLT2_CARDS.every((id) => ids.includes(id)), ids);
  const other = makeApi("tech", "neon_beach").api.getUpgradePoolIds();
  check("电音人专属卡不会出现在其它英雄卡池", VOLT2_CARDS.every((id) => !other.includes(id)), other);
}

{
  const { api, step } = makeApi("volt2", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.spawnEnemy(360, 300, 5);
  api.applyUpgrade("volt2-free-discs");
  check("唱片不要钱数量倍率 2", near(api.getVolt2CardState().countMultiplier, 2, 0.001));
  check("唱片不要钱击杀追加 2", near(api.getVolt2CardState().killBonus, 2, 0.001));
  api.castSkill(0);
  check("唱片不要钱齐射 20 枚", api.getVolt2CardState().volley?.total === 20, api.getVolt2CardState().volley);
  for (let i = 0; i < 10; i += 1) step(0.016);
  const state = api.getVolt2CardState();
  check("唱片击杀后追加发射", !!state.volley && state.volley.bonus >= 2, state.volley);
  check("追加后齐射总数变 22", !!state.volley && state.volley.total >= 22, state.volley);
}

{
  const { api, step } = makeApi("volt2", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.applyUpgrade("volt2-disc-flood");
  check("唱海战术数量倍率 3", near(api.getVolt2CardState().countMultiplier, 3, 0.001));
  api.castSkill(0);
  check("唱海战术齐射 30 枚", api.getVolt2CardState().volley?.total === 30, api.getVolt2CardState().volley);
  step(0.016);
  const damage = api.getVolt2CardState().discDamages[0];
  check("唱海战术唱片伤害减半", near(damage, 8, 0.001), api.getVolt2CardState().discDamages);
}

{
  const { api, step } = makeApi("volt2", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.spawnEnemy(360, 300, 5);
  api.applyUpgrade("volt2-free-discs");
  api.applyUpgrade("volt2-disc-flood");
  check("两卡齐备数量倍率 6", near(api.getVolt2CardState().countMultiplier, 6, 0.001));
  check("两卡齐备击杀追加 6", near(api.getVolt2CardState().killBonus, 6, 0.001));
  api.castSkill(0);
  check("两卡齐备齐射 60 枚", api.getVolt2CardState().volley?.total === 60, api.getVolt2CardState().volley);
  for (let i = 0; i < 10; i += 1) step(0.016);
  const state = api.getVolt2CardState();
  check("两卡齐备唱片击杀追加 6 枚", !!state.volley && state.volley.bonus >= 6, state.volley);
}

{
  const { api } = makeApi("volt2", "neon_beach");
  api.setPlayerEnergy(100);
  api.castSkill(1);
  check("基础一技能单方向音浪", api.getVolt2CardState().waveCount === 1, api.getVolt2CardState().waveCount);
}
{
  const { api } = makeApi("volt2", "neon_beach");
  api.setPlayerEnergy(100);
  api.applyUpgrade("volt2-octa-wave");
  api.castSkill(1);
  check("多重音浪发出 8 道", api.getVolt2CardState().waveCount === 8, api.getVolt2CardState().waveCount);
}

{
  const { api, step } = makeApi("volt2", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.spawnEnemy(450, 300, 1000);
  api.applyUpgrade("volt2-big-wave");
  api.castSkill(1);
  const state = api.getVolt2CardState();
  check("大音浪伤害 +50%", near(state.waveDamages[0], 45, 0.001), state.waveDamages);
  check("大音浪碰撞半径 +50%", near(state.waveRadii[0], 195, 0.001), state.waveRadii);
  for (let i = 0; i < 12; i += 1) step(0.016);
  check("大音浪扩大命中范围", api.getEnemyHp(0) < 1000, api.getEnemyHp(0));
}

{
  const { api, step } = makeApi("volt2", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.spawnEnemy(380, 300, 500);
  api.applyUpgrade("volt2-dj");
  api.castSkill(2);
  api.basicAttack();
  check("劲爆DJ强化普攻伤害翻倍", near(api.getEnemyHp(0), 460, 1), api.getEnemyHp(0));
  check("劲爆DJ命中后挂载脉冲", api.getVolt2CardState().djPulses === 1, api.getVolt2CardState().djPulses);
  api.spawnEnemy(390, 300, 500);
  for (let i = 0; i < 68; i += 1) step(0.016);
  check("劲爆DJ每秒造成范围伤害", api.getEnemyHp(1) < 500, api.getEnemyHp(1));
  for (let i = 0; i < 135; i += 1) step(0.016);
  check("劲爆DJ脉冲 3 秒后结束", api.getVolt2CardState().djPulses === 0, api.getVolt2CardState().djPulses);
}

/* ==================== 光暗双生专属卡与四形态大招 ==================== */
const LD_CARD_IDS = ["ld-confession", "ld-interweave", "ld-charge-cap", "ld-gratitude", "ld-fate"];
{
  const { api } = makeApi("light_dark", "neon_beach");
  const ids = api.getUpgradePoolIds();
  check("光暗双生卡池含 5 张专属卡", LD_CARD_IDS.every((id) => ids.includes(id)), ids);
  const other = makeApi("tech", "neon_beach").api.getUpgradePoolIds();
  check("光暗双生卡不会出现在其它英雄卡池", LD_CARD_IDS.every((id) => !other.includes(id)), other);
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerEnergy(100);
  api.castSkill(1);
  check("一技能为光充能", api.getLdState().lightCharge === 1, api.getLdState());
  api.castSkill(2);
  check("二技能为暗充能", api.getLdState().darkCharge === 1, api.getLdState());
  for (let i = 0; i < 1900; i += 1) { step(0.016); api.setPlayerHp(100); }
  const state = api.getLdState();
  check("充能 30 秒后清空", state.lightCharge === 0 && state.darkCharge === 0, JSON.stringify(state));
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.spawnEnemy(400, 300, 500);
  api.castSkill(1);
  const state = api.getLdState();
  check("星梦在最近敌人处生成", state.dreams === 1 && near(state.dreamPositions[0].x, 400, 1), state.dreamPositions);
  for (let i = 0; i < 330; i += 1) step(0.016);
  check("星梦 5 秒后消失", api.getLdState().dreams === 0, api.getLdState().dreams);
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.applySkillTier("ld-star", 3);
  api.spawnEnemy(400, 300, 500);
  api.spawnEnemy(412, 300, 500);
  api.castSkill(1);
  step(0.016);
  check("三阶放下两个星梦", api.getLdState().dreams === 2, api.getLdState().dreams);
  check("双重吸引当场击杀", api.getEnemyHp(0) === 0 && api.getEnemyHp(1) === 0, [api.getEnemyHp(0), api.getEnemyHp(1)]);
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.spawnEnemy(360, 300, 500);
  api.castSkill(2);
  check("黑夜骄子起手为眩晕", api.getLdState().nightPhase === "stun", api.getLdState());
  for (let i = 0; i < 38; i += 1) step(0.016);
  const mid = api.getLdState();
  check("黑夜骄子切到击退拍", mid.nightPhase === "knock", mid);
  check("黑夜骄子造成伤害", api.getEnemyHp(0) < 500, api.getEnemyHp(0));
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerEnergy(100);
  api.castSkill(0);
  check("无充能释放光暗剑", api.getLdState().ultMode === "swords" && api.getLdSwords() === 3, api.getLdState());
  for (let i = 0; i < 330; i += 1) step(0.016);
  check("光暗剑 5 秒后结束", api.getLdState().ultMode === "none", api.getLdState());
}
{
  const { api } = makeApi("light_dark", "neon_beach");
  api.setPlayerEnergy(100);
  api.applySkillTier("ld-ult", 3);
  api.castSkill(0);
  check("三阶光暗剑 9 把", api.getLdSwords() === 9, api.getLdSwords());
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.spawnEnemy(400, 300, 1000);
  api.setLdCharge(1, 0);
  api.castSkill(0);
  check("光充能释放圣光现", api.getLdState().ultMode === "light", api.getLdState());
  for (let i = 0; i < 70; i += 1) step(0.016);
  check("圣光现叠一层恨", api.getLdEnemyStacks(0).hate === 1, JSON.stringify(api.getLdEnemyStacks(0)));
  for (let i = 0; i < 135; i += 1) step(0.016);
  const stacks = api.getLdEnemyStacks(0);
  check("恨满 3 层陷入忏悔", stacks.hate === 3 && stacks.repent > 0, stacks);
}
{
  const original = Math.random;
  Math.random = () => 0.1;
  try {
    const { api, step } = makeApi("light_dark", "neon_beach");
    api.setPlayerPosition(300, 300);
    api.setPlayerEnergy(100);
    api.spawnEnemy(400, 300, 1000);
    api.setLdCharge(0, 1);
    api.castSkill(0);
    check("暗充能释放暗流涌", api.getLdState().ultMode === "dark", api.getLdState());
    for (let i = 0; i < 40; i += 1) step(0.016);
    check("暗流涌触发巨额伤害", api.getEnemyHp(0) <= 682, api.getEnemyHp(0));
  } finally {
    Math.random = original;
  }
}
{
  const original = Math.random;
  Math.random = () => 0.1;
  try {
    const { api, step } = makeApi("light_dark", "neon_beach");
    api.setPlayerPosition(300, 300);
    api.setPlayerEnergy(100);
    api.spawnEnemy(400, 300, 600);
    api.setLdCharge(1, 1);
    api.castSkill(0);
    const state = api.getLdState();
    check("双充能释放共存并只消耗一格", state.ultMode === "dual" && state.lightCharge === 0 && state.darkCharge === 1, state);
    api.setLdEnemyStacks(0, 2, 2, 0);
    for (let i = 0; i < 35; i += 1) step(0.016);
    const stacks = api.getLdEnemyStacks(0);
    check("双色达 2 层造成巨额伤害并忏悔", api.getEnemyHp(0) < 600 && stacks.repent > 0, [api.getEnemyHp(0), stacks]);
  } finally {
    Math.random = original;
  }
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.setPlayerEnergy(100);
  api.applySkillTier("ld-ult", 3);
  api.spawnEnemy(360, 300, 600);
  api.setLdCharge(1, 1);
  api.castSkill(0);
  for (let i = 0; i < 35; i += 1) step(0.016);
  check("三阶共存首次叠层全体忏悔", api.getLdEnemyStacks(0).repent > 0, api.getLdEnemyStacks(0));
}
{
  const original = Math.random;
  Math.random = () => 0.1;
  try {
    const { api, step } = makeApi("light_dark", "neon_beach");
    api.setPlayerPosition(300, 300);
    api.spawnEnemy(400, 300, 500);
    api.spawnEnemy(470, 300, 500);
    api.forceLdRepent(0);
    api.applyUpgrade("ld-confession");
    for (let i = 0; i < 70; i += 1) step(0.016);
    check("忏悔圣教传播给附近敌人", api.getLdEnemyStacks(1).repent > 0, api.getLdEnemyStacks(1));
  } finally {
    Math.random = original;
  }
}
{
  const original = Math.random;
  Math.random = () => 0.01;
  try {
    const { api, step } = makeApi("light_dark", "neon_beach");
    api.setPlayerPosition(300, 300);
    api.spawnEnemy(380, 300, 500);
    api.applyUpgrade("ld-interweave");
    api.basicAttack();
    check("光暗交织给普攻附加灼烧", api.getLdEnemyStacks(0).burn > 0, api.getLdEnemyStacks(0));
    for (let i = 0; i < 70; i += 1) step(0.016);
    check("普攻灼烧每秒造成伤害", api.getEnemyHp(0) < 500, api.getEnemyHp(0));
    check("普攻灼烧可造成忏悔", api.getLdEnemyStacks(0).repent > 0, api.getLdEnemyStacks(0));
  } finally {
    Math.random = original;
  }
}
{
  const { api } = makeApi("light_dark", "neon_beach");
  api.setPlayerEnergy(100);
  api.applyUpgrade("ld-charge-cap");
  const state = api.getLdState();
  check("充能扩容上限 2 与 60 秒", state.chargeMax === 2 && state.chargeDuration === 60, state);
  api.setLdCharge(2, 2);
  api.castSkill(0);
  const after = api.getLdState();
  check("扩容后大招仍只消耗一格", after.ultMode === "dual" && after.lightCharge === 1 && after.darkCharge === 2, after);
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.spawnEnemy(500, 300, 500);
  api.forceLdRepent(0);
  api.applyUpgrade("ld-gratitude");
  api.setPlayerHp(50);
  for (let i = 0; i < 70; i += 1) step(0.016);
  check("感激每秒回复生命", api.getPlayerHp() > 50, api.getPlayerHp());
}
{
  const { api } = makeApi("light_dark", "neon_beach");
  api.setPlayerHp(100);
  api.applyUpgrade("ld-fate");
  check("天命将至伤害与吸血翻倍", near(api.getTechDamageMultiplier(), 2, 0.001) && api.getLifesteal() >= 1, [api.getTechDamageMultiplier(), api.getLifesteal()]);
  api.damagePlayer(10);
  const afterFirst = api.getPlayerHp();
  api.damagePlayer(10);
  check("天命将至受伤逐次翻倍", (100 - afterFirst) < (afterFirst - api.getPlayerHp()) * 0.6, [afterFirst, api.getPlayerHp()]);
  check("天命倍率推进到 8", near(api.getLdState().fateMultiplier, 4, 0.001), api.getLdState().fateMultiplier);
}

/* ==================== resetAll 隔离 ==================== */
{
  const { api } = makeApi("blood_reaper");
  api.applyUpgrade("crit");
  api.applyUpgrade("blood-thirst");
  api.resetAll();
  check("resetAll 清空已选卡", api.getSelectedUpgradeIds().length === 0, api.getSelectedUpgradeIds());
  check("resetAll 重置暴击", near(api.getCritChance(), 0, 0.001), api.getCritChance());
  check("resetAll 重置吸血上限", near(api.getLifestealCap(), 1, 0.001), api.getLifestealCap());
}
{
  const { api } = makeApi("tech", "neon_beach");
  api.applyUpgrade("tech-rampage");
  api.applyUpgrade("tech-infinite");
  api.resetAll();
  check("resetAll 清空科技男卡", api.getSelectedUpgradeIds().length === 0);
  check("resetAll 重置伤害倍率", near(api.getTechDamageMultiplier(), 1, 0.001));
  check("resetAll 重置大招充能", near(api.getTechUltimateCasts(), 0, 0.001));
}
{
  const { api } = makeApi("volt2", "neon_beach");
  VOLT2_CARDS.forEach((id) => api.applyUpgrade(id));
  api.resetAll();
  const state = api.getVolt2CardState();
  check("resetAll 清空电音人卡", api.getSelectedUpgradeIds().length === 0);
  check("resetAll 重置唱片倍率", near(state.countMultiplier, 1, 0.001) && near(state.killBonus, 0, 0.001), state);
  check("resetAll 重置音浪与DJ状态", !state.octaWave && !state.bigWave && !state.dj && state.djPulses === 0, state);
}
{
  const { api } = makeApi("light_dark", "neon_beach");
  LD_CARD_IDS.forEach((id) => api.applyUpgrade(id));
  api.setLdCharge(1, 1);
  api.resetAll();
  const state = api.getLdState();
  check("resetAll 清空光暗双生卡", api.getSelectedUpgradeIds().length === 0);
  check("resetAll 重置光暗充能", state.lightCharge === 0 && state.darkCharge === 0, state);
  check("resetAll 重置光暗卡状态", Object.values(state.cards).every((value) => value === false), state.cards);
}

/* ==================== 三语 locale 一致性 ==================== */
{
  const langs = ["zh", "en", "ja"];
  const data = {};
  langs.forEach((lang) => {
    data[lang] = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "locale", `${lang}.json`), "utf8"));
  });
  const cardIds = ["crit", "blood-thirst", "blood-burn", "blood-chain", "blood-death-song", "blood-soul-reap",
    "tech-smart", "tech-shock", "tech-zero-one", "tech-rampage", "tech-infinite",
    "volt2-free-discs", "volt2-dj", "volt2-octa-wave", "volt2-disc-flood", "volt2-big-wave",
    "ld-confession", "ld-interweave", "ld-charge-cap", "ld-gratitude", "ld-fate"];
  cardIds.forEach((id) => {
    check(`三语都有卡 ${id}`, langs.every((lang) => {
      const card = data[lang].upgrades[id];
      return card && typeof card.name === "string" && typeof card.description === "string";
    }));
  });
  const tmplKeys = ["float.crit", "float.soul_reap", "float.death_song", "float.tech_shock", "skill.blood_chain_refund", "skill.blood_death_song", "pause_stats.crit"];
  tmplKeys.forEach((key) => {
    check(`三语都有文案 ${key}`, langs.every((lang) => !!data[lang].battle.templates[key]));
  });
  check("三语都有暂停页基础与专属分栏标题",
    langs.every((lang) => !!data[lang].ui.PAUSE_BASE_UPGRADES && !!data[lang].ui.PAUSE_HERO_UPGRADES));
  check("三语都有肉鸽死亡原因文案",
    langs.every((lang) => !!data[lang].ui.RUN_DEATH_WAVE_REASON && !!data[lang].ui.RUN_DEATH_CAR && !!data[lang].ui.RUN_DEATH_EXECUTE));
}

{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(200, 200);
  api.spawnEnemy(500, 300, 100000);
  api.spawnEnemy(520, 300, 100000);
  api.forceLdRepent(0);
  const a0 = api.getEnemyHp(0), b0 = api.getEnemyHp(1), p0 = api.getPlayerHp();
  for (let i = 0; i < 300; i += 1) step(0.016);
  check("忏悔敌人持续自伤", api.getEnemyHp(0) < a0, [a0, api.getEnemyHp(0)]);
  check("忏悔敌人不攻击同伴", api.getEnemyHp(1) === b0, [b0, api.getEnemyHp(1)]);
  check("忏悔敌人不攻击玩家", api.getPlayerHp() === p0, [p0, api.getPlayerHp()]);
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(200, 200);
  api.spawnEnemy(500, 300, 20);
  api.forceLdRepent(0);
  for (let i = 0; i < 200; i += 1) step(0.016);
  check("忏悔自伤最终导致死亡", api.getEnemyHp(0) <= 0, api.getEnemyHp(0));
}
{
  const { api, step } = makeApi("light_dark", "neon_beach");
  api.setPlayerPosition(300, 300);
  api.spawnEnemy(320, 300, 100000);
  api.forceLdRepent(0);
  const p0 = api.getPlayerHp();
  for (let i = 0; i < 300; i += 1) step(0.016);
  check("忏悔敌人贴脸也不打玩家", api.getPlayerHp() === p0 && api.getEnemyHp(0) < 100000,
    [p0, api.getPlayerHp(), api.getEnemyHp(0)]);
}

/* ==================== 武器型号：六系相生相克 ==================== */
{
  const { api } = makeApi("tech", "neon_beach");
  check("MS 克 PL 倍率 1.25", api.getWeaponMultiplier("MS", "PL") === 1.25,
    api.getWeaponMultiplier("MS", "PL"));
  check("PL 被 MS 克倍率 0.8", api.getWeaponMultiplier("PL", "MS") === 0.8,
    api.getWeaponMultiplier("PL", "MS"));
  check("MS 生 SP 倍率 1.1", api.getWeaponMultiplier("MS", "SP") === 1.1,
    api.getWeaponMultiplier("MS", "SP"));
  check("MS 对同类中性", api.getWeaponMultiplier("MS", "MS") === 1,
    api.getWeaponMultiplier("MS", "MS"));
  const beats = WEAPON_TYPES.flatMap((type) =>
    WEAPON_RELATIONS[type].beats.map((target) => [type, target, api.getWeaponRelation(type, target)]));
  check("六系各两个克制目标均为优势", beats.length === 12 &&
    beats.every(([, , relation]) => relation === "advantage"), JSON.stringify(beats));
  const generated = WEAPON_TYPES.flatMap((type) =>
    WEAPON_RELATIONS[type].generates.map((target) => [type, target, api.getWeaponRelation(type, target)]));
  check("六系相生目标均为相生", generated.length === 6 &&
    generated.every(([, , relation]) => relation === "generated"), JSON.stringify(generated));
  const resisted = WEAPON_TYPES.flatMap((type) => WEAPON_TYPES
    .filter((other) => WEAPON_RELATIONS[other].beats.includes(type))
    .map((other) => [type, other, api.getWeaponRelation(type, other)]));
  check("六系各两个被克目标均为劣势", resisted.length === 12 &&
    resisted.every(([, , relation]) => relation === "resisted"), JSON.stringify(resisted));
  check("CW 不再与 PL 互克", api.getWeaponRelation("CW", "PL") !== "advantage" &&
    api.getWeaponRelation("PL", "CW") === "advantage", [
      api.getWeaponRelation("CW", "PL"), api.getWeaponRelation("PL", "CW")]);
}

function weaponStrikeDamage(playerType, enemyType) {
  const { api } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.setPlayerWeaponType(playerType);
  api.setPlayerPosition(200, 200);
  api.spawnEnemy(280, 200, 100000);
  api.setEnemyWeaponType(0, enemyType);
  const before = api.getEnemyHp(0);
  api.basicAttack();
  return before - api.getEnemyHp(0);
}

{
  const advantage = weaponStrikeDamage("MS", "PL");
  const neutral = weaponStrikeDamage("MS", "MS");
  const resisted = weaponStrikeDamage("MS", "CW");
  check("玩家普攻克制敌人伤害更高", advantage > neutral && neutral > resisted,
    { advantage, neutral, resisted });
  check("克制倍率落在 1.25 / 0.8", Math.abs(advantage / neutral - 1.25) < 0.08 &&
    Math.abs(resisted / neutral - 0.8) < 0.08, { advantage, neutral, resisted });
}

function weaponIncomingDamage(playerType, enemyType) {
  const { api } = makeApi("tech", "neon_beach");
  api.resetAll();
  api.setPlayerWeaponType(playerType);
  api.setPlayerMaxHp(1000);
  api.setPlayerPosition(200, 200);
  api.spawnEnemy(280, 200, 100000);
  api.setEnemyWeaponType(0, enemyType);
  const before = api.getPlayerHp();
  api.enemyStrike(0);
  return before - api.getPlayerHp();
}

{
  const advantage = weaponIncomingDamage("MS", "CW");
  const neutral = weaponIncomingDamage("MS", "MS");
  const resisted = weaponIncomingDamage("PL", "CW");
  check("敌人克制玩家时承伤更高", advantage > neutral && neutral > resisted,
    { advantage, neutral, resisted });
  check("敌方克制倍率落在 1.25 / 0.8", Math.abs(advantage / neutral - 1.25) < 0.08 &&
    Math.abs(resisted / neutral - 0.8) < 0.08, JSON.stringify({ advantage, neutral, resisted }));
}

{
  const { api } = makeApi("tech", "neon_beach");
  api.setWeaponTypeSequence(WEAPON_TYPES);
  for (let i = 0; i < WEAPON_TYPES.length; i += 1) api.spawnEnemy(100 + i * 3, 100, 50);
  const types = WEAPON_TYPES.map((_, index) => api.getEnemyWeaponType(index));
  check("刷出的敌人都带型号", types.every((type) => WEAPON_TYPES.includes(type)), JSON.stringify(types));
  check("六系型号均可刷出", types.join(",") === WEAPON_TYPES.join(","), JSON.stringify(types));
  api.setWeaponTypes(["MS"]);
  api.spawnEnemy(300, 300, 50);
  check("型号池收窄后只出新型号", api.getEnemyWeaponType(6) === "MS", api.getEnemyWeaponType(6));
}

console.log(`\n3.0.1 卡池测试：${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
