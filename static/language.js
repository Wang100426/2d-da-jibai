const SETTINGS_LABELS = { zh: "设置", en: "Settings", ja: "設定" };
const SETTINGS_COPY = {
  zh: {
    title: "设置",
    appearance: "外观",
    glass: "毛玻璃模式",
    glassHint: "为卡片和面板启用半透明模糊效果",
    audio: "声音",
    volume: "音量",
    language: "语言",
    languageHint: "更改将在下次页面跳转时生效",
    close: "关闭设置",
  },
  en: {
    title: "Settings",
    appearance: "Appearance",
    glass: "Glass mode",
    glassHint: "Use translucent blur on cards and panels",
    audio: "Audio",
    volume: "Volume",
    language: "Language",
    languageHint: "Changes take effect on the next page navigation",
    close: "Close settings",
  },
  ja: {
    title: "設定",
    appearance: "外観",
    glass: "すりガラスモード",
    glassHint: "カードとパネルに半透明のぼかしを適用",
    audio: "サウンド",
    volume: "音量",
    language: "言語",
    languageHint: "変更は次のページ移動時に反映されます",
    close: "設定を閉じる",
  },
};
const GLASS_STORAGE_KEY = "2d-da-jibai-glass";
const VOLUME_STORAGE_KEY = "2d-da-jibai-volume";

function currentLanguage() {
  const declared = (document.documentElement.lang || "zh").toLowerCase();
  if (declared.startsWith("en")) return "en";
  if (declared.startsWith("ja")) return "ja";
  return "zh";
}

function switchLanguage(code) {
  if (!["zh", "en", "ja"].includes(code)) return;
  document.cookie = `lang=${code}; Path=/; Max-Age=31536000; SameSite=Lax`;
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

const glassStyles = document.createElement("link");
glassStyles.rel = "stylesheet";
glassStyles.href = "/static/glass.css?v=3.1.0.1";
document.head.append(glassStyles);

const settingsStyles = document.createElement("link");
settingsStyles.rel = "stylesheet";
settingsStyles.href = "/static/settings.css?v=3.1.0";
document.head.append(settingsStyles);

window.GameLanguage = { set: switchLanguage };
window.GameAppearance = {
  isGlassEnabled: () => document.documentElement.classList.contains("glass-mode"),
  setGlassEnabled: applyGlassMode,
};

function addSettingsDialog() {
  const dialog = document.createElement("dialog");
  dialog.className = "game-settings-dialog";
  dialog.setAttribute("aria-labelledby", "game-settings-title");
  const copy = SETTINGS_COPY[currentLanguage()];
  dialog.innerHTML = `
    <div class="game-settings-header">
      <h2 id="game-settings-title">${copy.title}</h2>
      <button class="game-settings-close" type="button" aria-label="${copy.close}">×</button>
    </div>
    <section class="game-settings-section">
      <h3>${copy.appearance}</h3>
      <label class="setting-row" for="game-glass-mode-toggle">
        <span><b>${copy.glass}</b><small>${copy.glassHint}</small></span>
        <input id="game-glass-mode-toggle" type="checkbox" role="switch">
      </label>
    </section>
    <section class="game-settings-section">
      <h3>${copy.audio}</h3>
      <label class="setting-row volume-row" for="game-volume-range">
        <span><b>${copy.volume}</b><small id="game-volume-value">75%</small></span>
        <input id="game-volume-range" type="range" min="0" max="100" step="1" value="75">
      </label>
    </section>
    <section class="game-settings-section">
      <h3>${copy.language}</h3>
      <label class="setting-row language-row" for="game-language-select">
        <span><b>${copy.language}</b><small>${copy.languageHint}</small></span>
        <select id="game-language-select">
          <option value="zh">简体中文</option>
          <option value="en">English</option>
          <option value="ja">日本語</option>
        </select>
      </label>
    </section>`;
  document.body.append(dialog);

  const glassToggle = dialog.querySelector("#game-glass-mode-toggle");
  glassToggle.checked = window.GameAppearance.isGlassEnabled();
  glassToggle.addEventListener("change", () => window.GameAppearance.setGlassEnabled(glassToggle.checked));

  const volumeRange = dialog.querySelector("#game-volume-range");
  const volumeValue = dialog.querySelector("#game-volume-value");
  let savedVolume = 0.75;
  try {
    const stored = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (stored !== null && Number.isFinite(Number(stored))) {
      savedVolume = Math.max(0, Math.min(1, Number(stored)));
    }
  } catch (error) {
    console.warn("Could not read the audio volume preference.", error);
  }
  if (window.GameAudio) savedVolume = window.GameAudio.getVolume();
  const displayVolume = (value) => {
    const percentage = Math.round(value * 100);
    volumeRange.value = String(percentage);
    volumeValue.textContent = `${percentage}%`;
  };
  displayVolume(savedVolume);
  volumeRange.addEventListener("input", () => {
    const volume = Number(volumeRange.value) / 100;
    if (window.GameAudio) {
      displayVolume(window.GameAudio.setVolume(volume));
      return;
    }
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
      displayVolume(volume);
    } catch (error) {
      console.warn("Could not save the audio volume preference.", error);
    }
  });

  const languageSelect = dialog.querySelector("#game-language-select");
  languageSelect.value = currentLanguage();
  languageSelect.addEventListener("change", () => window.GameLanguage.set(languageSelect.value));

  dialog.querySelector(".game-settings-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  return dialog;
}

let settingsDialog;
document.querySelectorAll("[data-language-switch]").forEach((root) => {
  const link = document.createElement("button");
  link.type = "button";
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
  link.addEventListener("click", () => {
    if (!settingsDialog) settingsDialog = addSettingsDialog();
    settingsDialog.showModal();
  });
  root.append(link);
});
