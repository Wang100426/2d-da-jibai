const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

class Element {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.hidden = false;
    this.attributes = {};
    this.listeners = {};
    this.classes = new Set();
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
      toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name),
    };
  }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  querySelector(selector) { return this.queries[selector] || null; }
  querySelectorAll() { return []; }
}
class ButtonElement extends Element {}

const roadBuyButton = new ButtonElement();
const roadLockedLabel = new Element();
const roadOwnedLabel = new Element();
const roadTransitionCard = new Element({ price: "1500" });
roadTransitionCard.queries = {
  "[data-transition-locked]": roadLockedLabel,
  "[data-transition-owned]": roadOwnedLabel,
  "[data-transition-buy]": roadBuyButton,
};

const heroTab = new Element({ shopTab: "heroes" });
const effectsTab = new Element({ shopTab: "effects" });
const heroPage = new Element({ shopPage: "heroes" });
const effectsPage = new Element({ shopPage: "effects" });
effectsPage.hidden = true;
const body = new Element();
const toast = new Element();
const documentStub = {
  body,
  querySelectorAll(selector) {
    if (selector === "[data-coin-balance]" || selector === "[data-shop-card]") return [];
    if (selector === "[data-shop-tab]") return [heroTab, effectsTab];
    if (selector === "[data-shop-page]") return [heroPage, effectsPage];
    return [];
  },
  querySelector(selector) {
    if (selector === "[data-road-transition-shop-card]") return roadTransitionCard;
    return null;
  },
  getElementById(id) { return id === "shop-toast" ? toast : null; },
};
const sandbox = {
  document: documentStub,
  window: {
    SHOP_STATE: { coins: 1500, infinite_coins: false, unlocked_heroes: [], battle_entry_transition_unlocked: false, battle_entry_road_unlocked: false },
    SHOP_STRINGS: { buy: "BUY", purchased: "Purchased", road_transition_name: "Road Chase" },
    location: { hash: "" },
    clearTimeout() {},
    setTimeout() { return 1; },
  },
  HTMLButtonElement: ButtonElement,
  fetch: async (url) => {
    sandbox.lastPurchaseUrl = url;
    return {
      json: async () => ({
        ok: true,
        coins: 0,
        infinite_coins: false,
        battle_entry_road_unlocked: true,
      }),
    };
  },
  console,
};

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "static", "shop.js"), "utf8"), sandbox);

if (heroPage.hidden || !effectsPage.hidden || heroTab.attributes["aria-pressed"] !== "true") {
  throw new Error("The shop should open on the heroes page.");
}
effectsTab.listeners.click();
if (!heroPage.hidden || effectsPage.hidden || effectsTab.attributes["aria-pressed"] !== "true") {
  throw new Error("The effects tab should show the loading effects page.");
}
heroTab.listeners.click();
if (heroPage.hidden || !effectsPage.hidden || heroTab.attributes["aria-pressed"] !== "true") {
  throw new Error("The heroes tab should switch back to the hero page.");
}

console.log("Shop tab navigation: 3 checks passed");

async function verifyRoadEffectPurchase() {
  roadBuyButton.listeners.click({ currentTarget: roadBuyButton });
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (sandbox.lastPurchaseUrl !== "/api/shop/buy-road-transition") {
    throw new Error("Road effect purchase should use its dedicated endpoint.");
  }
  if (!roadTransitionCard.classList.contains("owned") || !roadBuyButton.hidden || roadOwnedLabel.hidden) {
    throw new Error("A successful road effect purchase should refresh its card state.");
  }
  console.log("Road effect purchase: 2 checks passed");
}

verifyRoadEffectPurchase().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
