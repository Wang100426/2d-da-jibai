const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

let passed = 0;
function check(name, ok) {
  if (!ok) {
    console.error(`FAIL  ${name}`);
    process.exitCode = 1;
    return;
  }
  passed += 1;
  console.log(`PASS  ${name}`);
}

class Element {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.attributes = {};
    this.queries = {};
    this.open = false;
    this._classes = new Set();
    this.classList = {
      add: (value) => this._classes.add(value),
      remove: (value) => this._classes.delete(value),
      toggle: (value, enabled) => (enabled ? this._classes.add(value) : this._classes.delete(value)),
      contains: (value) => this._classes.has(value),
    };
  }
  append(...children) { this.children.push(...children); }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  querySelector(selector) { return this.queries[selector] || null; }
  showModal() { this.open = true; }
  close() { this.open = false; }
}

const store = {};
const html = new Element();
html.lang = "zh-CN";
const root = new Element();
let settingsDialog;
const location = {
  href: "http://game.local/settings?lang=ja&from=home",
  assigned: "",
  assign(value) { this.assigned = value; },
};
const documentStub = {
  documentElement: html,
  head: new Element(),
  body: new Element(),
  cookie: "",
  querySelectorAll: (selector) => selector === "[data-language-switch]" ? [root] : [],
  createElement: (tagName) => {
    const element = new Element();
    element.tagName = tagName;
    if (tagName === "dialog") {
      settingsDialog = element;
      element.queries["#game-glass-mode-toggle"] = new Element();
      element.queries["#game-volume-range"] = new Element();
      element.queries["#game-volume-value"] = new Element();
      element.queries["#game-language-select"] = new Element();
      element.queries[".game-settings-close"] = new Element();
    }
    return element;
  },
};
const languageSandbox = {
  document: documentStub,
  window: { location },
  localStorage: {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
  },
  URL, console, String, Object, Array,
};
languageSandbox.window.GameAppearance = undefined;
vm.createContext(languageSandbox);
vm.runInContext(fs.readFileSync(path.join("static", "language.js"), "utf8"), languageSandbox);

check("首次访问默认启用毛玻璃", html.classList.contains("glass-mode"));
check("全局毛玻璃样式在页面样式之后加载",
  documentStub.head.children[0].href === "/static/glass.css?v=3.1.0.1");
const glassCss = fs.readFileSync(path.join("static", "glass.css"), "utf8");
check("毛玻璃规则覆盖主页顶栏、用户名和出门选择框",
  [".home-topbar", ".home-identity", ".destination-panel", ".destination-choice"].every((selector) => glassCss.includes(selector)));
check("毛玻璃规则覆盖战斗技能、血量卡和暂停遮罩",
  [".map-skill", ".map-vitals", ".pause-overlay", ".pause-panel"].every((selector) => glassCss.includes(selector)));
check("顶部入口改为不触发页面导航的设置按钮", root.children[0].tagName === "button" && !root.children[0].href);
check("设置入口按当前语言显示", root.children[0].children[1].textContent === "设置");
languageSandbox.window.GameAppearance.setGlassEnabled(false);
check("关闭毛玻璃后立即移除样式状态", !html.classList.contains("glass-mode"));
check("毛玻璃偏好写入本地存储", store["2d-da-jibai-glass"] === "0");
languageSandbox.window.GameLanguage.set("en");
check("切换语言写入语言 Cookie", documentStub.cookie.includes("lang=en"));
check("切换语言不会刷新或跳转当前页面", location.assigned === "");

const glassToggle = new Element();
const volumeRange = new Element();
volumeRange.value = "75";
const volumeValue = new Element();
const languageSelect = new Element();
languageSelect.dataset.currentLanguage = "ja";
const elements = {
  "glass-mode-toggle": glassToggle,
  "volume-range": volumeRange,
  "volume-value": volumeValue,
  "language-select": languageSelect,
};
let volume = 0.42;
let appearance = true;
let selectedLanguage = "";
languageSandbox.document.getElementById = (id) => elements[id] || null;
languageSandbox.window.GameAudio = {
  getVolume: () => volume,
  setVolume: (value) => { volume = value; return volume; },
};
languageSandbox.window.GameAppearance = {
  isGlassEnabled: () => appearance,
  setGlassEnabled: (value) => { appearance = value; },
};
languageSandbox.window.GameLanguage = { set: (value) => { selectedLanguage = value; } };
vm.runInContext(fs.readFileSync(path.join("static", "settings.js"), "utf8"), languageSandbox);

root.children[0].listeners.click();
check("设置按钮打开当前页原生弹窗", settingsDialog.open === true);
check("设置弹窗未改变当前页面地址", location.assigned === "");
settingsDialog.queries[".game-settings-close"].listeners.click();
check("关闭按钮仅关闭弹窗", settingsDialog.open === false && location.assigned === "");
root.children[0].listeners.click();
settingsDialog.listeners.click({ target: settingsDialog });
check("点击弹窗遮罩关闭设置", settingsDialog.open === false);
const dialogGlassToggle = settingsDialog.queries["#game-glass-mode-toggle"];
dialogGlassToggle.checked = false;
dialogGlassToggle.listeners.change();
check("弹窗开关即时切换毛玻璃", appearance === false);
const dialogVolumeRange = settingsDialog.queries["#game-volume-range"];
dialogVolumeRange.value = "61";
dialogVolumeRange.listeners.input();
check("弹窗音量控制更新全局音量", volume === 0.61);
const dialogLanguageSelect = settingsDialog.queries["#game-language-select"];
dialogLanguageSelect.value = "ja";
dialogLanguageSelect.listeners.change();
check("弹窗语言选择不触发页面导航", selectedLanguage === "ja" && location.assigned === "");

check("设置页音量滑块恢复保存值", volumeRange.value === "42");
check("设置页音量百分比同步", volumeValue.textContent === "42%");
check("设置页毛玻璃开关恢复保存值", glassToggle.checked === true);
glassToggle.checked = false;
glassToggle.listeners.change();
check("设置页开关可关闭毛玻璃", appearance === false);
volumeRange.value = "63";
volumeRange.listeners.input();
check("拖动音量滑块更新音量", volume === 0.63 && volumeValue.textContent === "63%");
languageSelect.listeners.change.call(languageSelect);
check("设置页语言选择调用切换操作", selectedLanguage === "ja");

console.log(`\n${passed} checks passed`);
