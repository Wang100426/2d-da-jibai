/**
 * 英雄说话气泡回归测试。
 *
 * 用 DOM stub 真跑 static/app.js，校验按人设的台词库加载、逐字输出、
 * 交互触发（普攻 / 技能 / 击杀 / 待机）、冷却防刷屏、死亡界面逐字台词。
 *
 * 跑法：node tests/hero_speech.test.cjs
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
const APP_CODE = fs.readFileSync(path.join(ROOT, "static", "app.js"), "utf8");
const PACKAGES = {
  zh: JSON.parse(fs.readFileSync(path.join(ROOT, "locale", "zh.json"), "utf8")),
  en: JSON.parse(fs.readFileSync(path.join(ROOT, "locale", "en.json"), "utf8")),
  ja: JSON.parse(fs.readFileSync(path.join(ROOT, "locale", "ja.json"), "utf8")),
};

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
    this.style = { setProperty() {} };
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
  "pickup-key", "pickup-label", "pickup-prompt", "retry-run", "run-level", "run-over-overlay", "run-over-title", "run-over-description", "run-death-description", "run-death-quote", "run-over-home", "shield-bar",
  "skill-exp-bar", "skill-exp-label", "skill-upgrade-choices", "skill-upgrade-overlay",
  "skill-upgrade-subtitle", "skill-upgrade-title", "touch-mode-toggle", "upgrade-choices",
  "upgrade-detail", "skill-upgrade-detail", "duel-upgrade-detail",
  "upgrade-overlay", "wave-subtitle", "wave-title",
];

function makeApi(heroId, lang = "zh") {
  const ids = {};
  ELEMENT_IDS.forEach((id) => { ids[id] = new El("div"); });
  ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay", "pickup-prompt", "final-wave"].forEach((id) => { ids[id].hidden = true; });
  ids.world = makeCanvas();
  ids.minimap = makeCanvas();
  const skills = [0, 1, 2].map((index) => ({
    id: `probe-skill-${index}`, name: `测试技能${index}`, kind: index === 0 ? "大招" : "小技能",
    target: "self", action: "none", cost: 10, cooldown: 1, damage: 0, radius: 0,
    effect: "", effect_turns: 0,
  }));
  const skillButtons = skills.map((skill) => {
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
    querySelectorAll: (s) => (s === ".map-skill[data-skill]" ? skillButtons : []),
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
  const pack = PACKAGES[lang];
  const heroData = pack.heroes[heroId];
  const passiveByHero = {
    band_girl: { id: "band_rock_roll", name: "Rock'n Roll!", description: "d", max_stacks: 100, full_stack_bonus: 5 },
    candy_girl: { id: "candy_girl_sugar", name: "爱吃糖", description: "d", every_kills: 10 },
    it_teacher: { id: "it_payback", name: "礼尚往来", description: "d", shards_per_stack: 5 },
  };
  const hero = {
    id: heroId, name: heroData.name, initial: heroData.initial, accent: heroId,
    palette: { main: "#ff5c7c", light: "#ffd1dc", dark: "#8b1e3f" }, defense: 55,
    combat: {
      speed: 232, basic_range: 250, basic_damage: 18, basic_effect: "", basic_effect_turns: 0,
      basic_beam: { color: "#ff8fa3", duration: 0.2 },
      basic_restore_label: "RANGED_RESTORE", basic_hit_message: "命中，造成 {damage} 点伤害。",
      bot_skill_effect: "", bot_skill_effect_turns: 0, bot_skill_damage_scale: 1.8, thorns_damage: 0,
    },
    passive: passiveByHero[heroId] || { id: "probe_passive", name: "被动", description: "d" },
    stats: heroData.stats, skills, price: 0, locked: false,
  };
  sandbox.window.MAP_CONFIG = {
    heroId: hero.id, name: hero.name, playerName: "测试", initial: hero.initial, accent: hero.accent,
    roster: [hero], mapTheme: "city", skills, locale: pack,
    duel: false, arena: false, defense: hero.defense, equipmentBonuses: {}, multiplayer: null,
    finisherId: "", finisher: {},
    finisherLabels: { ready: "就绪", cd: "冷却 {s}s", call: "击败技！" },
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_CODE, sandbox);
  const raw = sandbox.window.__grappleTest || sandbox.__grappleTest;
  if (!raw) throw new Error("missing test hook");
  const api = new Proxy(raw, {
    get(target, prop) {
      const value = target[prop];
      if (typeof value !== "function") return value;
      return (...args) => {
        const result = value.apply(target, args);
        ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay"].forEach((id) => { ids[id].hidden = true; });
        return result;
      };
    },
  });
  function stepFor(seconds, dt = 0.05) {
    const frames = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < frames; i += 1) api.step(dt);
    ["upgrade-overlay", "skill-upgrade-overlay", "run-over-overlay"].forEach((id) => { ids[id].hidden = true; });
  }
  return { api, step: stepFor, ids, pack };
}

function runTests() {
/* ==================== 逐字输出与冷却 ==================== */
{
  const { api, step } = makeApi("band_girl", "zh");
  api.resetAll();
  api.clearHeroSpeech();
  const lines = PACKAGES.zh.hero_lines.band_girl.skill;
  check("气泡·触发技能台词取自对应英雄台词库",
    api.triggerHeroSpeech("skill") === true && lines.includes(api.getHeroSpeech().text),
    JSON.stringify(api.getHeroSpeech()));
  check("气泡·刚触发时逐字进度为 0", api.getHeroSpeech().revealed === 0 && api.getHeroSpeech().shown === "");
  step(0.2);
  const mid = api.getHeroSpeech();
  check("气泡·逐字推进且显示内容为完整台词前缀",
    mid.revealed > 0 && mid.revealed < mid.total && mid.text.startsWith(mid.shown),
    JSON.stringify(mid));
  api.drawHeroSpeechBubble();
  check("气泡·绘制不抛错", true);
  check("气泡·显示期间不会被其它台词打断", api.triggerHeroSpeech("attack") === false);
  step(3);
  const full = api.getHeroSpeech();
  check("气泡·逐字完成后全文可见", full.revealed === full.total && full.shown === full.text,
    JSON.stringify(full));
  const advance = (seconds, dt = 0.05) => {
    for (let i = 0; i < Math.round(seconds / dt); i += 1) api.advanceHeroSpeech(dt);
  };
  advance(2.6);
  check("气泡·停留后自动淡出清空", api.getHeroSpeech().text === "");
  check("气泡·冷却结束后按轮播取下一句", api.triggerHeroSpeech("skill") === true &&
    api.getHeroSpeech().text === lines[1], JSON.stringify(api.getHeroSpeech()));
  advance(3.3);
  check("气泡·淡出后冷却未结束时不会立刻再冒话", api.getHeroSpeech().text === "" &&
    api.triggerHeroSpeech("idle") === false, JSON.stringify(api.getHeroSpeech()));
  advance(1.5);
  check("气泡·冷却结束后可再次触发", api.triggerHeroSpeech("skill") === true &&
    api.getHeroSpeech().text === lines[0]);
}

/* ==================== 交互触发：普攻 / 技能 / 击杀 / 待机 ==================== */
{
  const { api, step } = makeApi("candy_girl", "zh");
  api.resetAll();
  api.clearHeroSpeech();
  api.setPlayerHpDirect(9999);
  api.setPlayerEnergy(999);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(700, 600, 1000);
  check("气泡·普攻命中触发 attack 台词",
    api.basicAttack() === true && api.getHeroSpeech().kind === "attack" &&
    PACKAGES.zh.hero_lines.candy_girl.attack.includes(api.getHeroSpeech().text),
    JSON.stringify(api.getHeroSpeech()));
  api.clearHeroSpeech();
  api.setPlayerEnergy(999);
  const skills = PACKAGES.zh.hero_lines.candy_girl.skill;
  api.castSkill(1);
  check("气泡·施放技能触发 skill 台词",
    api.getHeroSpeech().kind === "skill" && skills.includes(api.getHeroSpeech().text),
    JSON.stringify(api.getHeroSpeech()));
  api.clearHeroSpeech();
  api.setPlayerHpDirect(9999);
  api.updateHeroSpeechIdle(12);
  check("气泡·待机一段时间触发 idle 台词",
    api.getHeroSpeech().kind === "idle" &&
    PACKAGES.zh.hero_lines.candy_girl.idle.includes(api.getHeroSpeech().text),
    JSON.stringify(api.getHeroSpeech()));
}

/* ==================== 击杀优先级 ==================== */
{
  const { api, step } = makeApi("candy_girl", "zh");
  api.resetAll();
  api.clearHeroSpeech();
  api.setPlayerHpDirect(9999);
  api.setPlayerPosition(600, 600);
  api.spawnEnemy(660, 600, 1);
  api.basicAttack();
  step(0.4);
  check("气泡·击杀优先显示 kill 台词",
    api.getHeroSpeech().kind === "kill" &&
    PACKAGES.zh.hero_lines.candy_girl.kill.includes(api.getHeroSpeech().text),
    JSON.stringify(api.getHeroSpeech()));
}

/* ==================== 死亡界面逐字台词 ==================== */
{
  const { api, ids } = makeApi("it_teacher", "zh");
  api.resetAll();
  api.clearHeroSpeech();
  ids["run-death-quote"].hidden = true;
  api.startHeroDeathQuote();
  const speech = api.getHeroSpeech();
  check("死亡台词·取自英雄死亡台词并在界面显示",
    ids["run-death-quote"].hidden === false &&
    PACKAGES.zh.hero_lines.it_teacher.death.includes(speech.deathText) &&
    speech.deathShown === "", JSON.stringify(speech));
  api.advanceHeroSpeech(0.25);
  const typing = api.getHeroSpeech();
  check("死亡台词·逐字输出并带输入光标",
    typing.deathRevealed > 0 && typing.deathRevealed < typing.deathTotal &&
    typing.deathShown === typing.deathText.slice(0, typing.deathRevealed) + "▍",
    JSON.stringify(typing));
  api.advanceHeroSpeech(4);
  const done = api.getHeroSpeech();
  check("死亡台词·输出完成后全文常驻且无光标",
    done.deathRevealed === done.deathTotal && done.deathShown === done.deathText &&
    !done.deathShown.includes("▍"), JSON.stringify(done));
}

/* ==================== 三语台词按当前语言显示 ==================== */
{
  for (const lang of ["en", "ja"]) {
    const { api } = makeApi("band_girl", lang);
    api.clearHeroSpeech();
    api.triggerHeroSpeech("idle");
    const text = api.getHeroSpeech().text;
    check(`气泡·${lang.toUpperCase()} 语言包台词生效`,
      PACKAGES[lang].hero_lines.band_girl.idle.includes(text) &&
      !PACKAGES.zh.hero_lines.band_girl.idle.includes(text), text);
  }
}
}

runTests();
console.log(`\n英雄说话气泡测试：${passed} 通过，${failed} 失败`);
if (failed > 0) process.exit(1);
