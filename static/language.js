const SETTINGS_LABELS = { zh: "设置", en: "Settings", ja: "設定" };
const GLASS_STORAGE_KEY = "2d-da-jibai-glass";

function currentLanguage() {
  const declared = (document.documentElement.lang || "zh").toLowerCase();
  if (declared.startsWith("en")) return "en";
  if (declared.startsWith("ja")) return "ja";
  return "zh";
}

function switchLanguage(code) {
  if (!["zh", "en", "ja"].includes(code)) return;
  document.cookie = `lang=${code}; Path=/; Max-Age=31536000; SameSite=Lax`;
  const target = new URL(window.location.href);
  target.searchParams.delete("lang");
  window.location.assign(target.toString());
}

function applyGlassMode(enabled) {
  document.documentElement.classList.toggle("glass-mode", enabled);
  try {
    localStorage.setItem(GLASS_STORAGE_KEY, enabled ? "1" : "0");
  } catch (error) {
    console.warn("Could not save the glass mode preference.", error);
  }
}

try {
  applyGlassMode(localStorage.getItem(GLASS_STORAGE_KEY) !== "0");
} catch (error) {
  document.documentElement.classList.add("glass-mode");
}

window.GameLanguage = { set: switchLanguage };
window.GameAppearance = {
  isGlassEnabled: () => document.documentElement.classList.contains("glass-mode"),
  setGlassEnabled: applyGlassMode,
};

document.querySelectorAll("[data-language-switch]").forEach((root) => {
  const link = document.createElement("a");
  link.href = "/settings";
  link.className = "language-switch-current settings-link";
  link.setAttribute("aria-label", SETTINGS_LABELS[currentLanguage()]);

  const mark = document.createElement("span");
  mark.className = "language-switch-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = "⚙";
  const label = document.createElement("span");
  label.className = "language-switch-label";
  label.textContent = SETTINGS_LABELS[currentLanguage()];
  link.append(mark, label);
  root.append(link);
});
