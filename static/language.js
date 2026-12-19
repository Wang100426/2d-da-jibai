const SETTINGS_LABELS = { zh: "设置", en: "Settings", ja: "設定" };
const SETTINGS_COPY = {
  zh: {
    title: "设置",
    appearance: "外观",
    glass: "毛玻璃模式",
    glassHint: "为卡片和面板启用半透明模糊效果",
    loadingPage: "加载页面",
    loadingHint: "左右滑动浏览并选择你喜欢的战场入场效果",
    loadingClassic: "经典加载",
    loadingClassicHint: "使用初代战场加载画面",
    loadingCircle: "圆环入场",
    loadingCircleHint: "圆环收缩后扩张，揭开战场",
    loadingRoad: "道路追击",
    loadingRoadHint: "英雄沿道路追击怪物，并在最后冲刺击杀",
    loadingSelected: "选择已保存",
    loadingLocked: "入场特效尚未解锁",
    loadingError: "设置保存失败，请重试",
    shop: "前往商店",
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
    loadingPage: "Loading screen",
    loadingHint: "Swipe horizontally to browse and choose a battlefield entrance",
    loadingClassic: "Classic",
    loadingClassicHint: "Use the original battlefield loading screen",
    loadingCircle: "Circular entry",
    loadingCircleHint: "A shrinking ring expands to reveal the battlefield",
    loadingRoad: "Road Chase",
    loadingRoadHint: "Your hero chases a monster and dashes in for the final hit",
    loadingSelected: "Selection saved",
    loadingLocked: "No entry effects are unlocked yet",
    loadingError: "Could not save this setting. Please try again.",
    shop: "Open shop",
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
    loadingPage: "ロード画面",
    loadingHint: "左右にスワイプして戦場への入場演出を選択",
    loadingClassic: "クラシック",
    loadingClassicHint: "初代の戦場ロード画面を使用",
    loadingCircle: "円形入場",
    loadingCircleHint: "縮んだ円が広がり戦場を表示",
    loadingRoad: "ロードチェイス",
    loadingRoadHint: "英雄が道で怪物を追い、最後に突進して倒す",
    loadingSelected: "選択を保存しました",
    loadingLocked: "入場エフェクトはまだ解放されていません",
    loadingError: "設定を保存できませんでした。再試行してください",
    shop: "ショップへ",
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
settingsStyles.href = "/static/settings.css?v=3.2.0-preview";
document.head.append(settingsStyles);

window.GameLanguage = { set: switchLanguage };
window.GameAppearance = {
  isGlassEnabled: () => document.documentElement.classList.contains("glass-mode"),
  setGlassEnabled: applyGlassMode,
};
window.GameBattleEntryTransition = {
  async load() {
    const response = await fetch("/api/profile");
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.message || "Profile request failed.");
    return {
      unlocked: Boolean(payload.battle_entry_transition_unlocked),
      enabled: Boolean(payload.battle_entry_transition_enabled),
      roadUnlocked: Boolean(payload.battle_entry_road_unlocked),
      selectedEffect: payload.battle_entry_selected_effect,
    };
  },
  async set(enabled) {
    const effect = typeof enabled === "boolean" ? (enabled ? "circle" : "classic") : enabled;
    const response = await fetch("/api/settings/battle-entry-transition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ effect }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.message || "Setting request failed.");
    return {
      unlocked: Boolean(payload.battle_entry_transition_unlocked),
      enabled: Boolean(payload.battle_entry_transition_enabled),
      roadUnlocked: Boolean(payload.battle_entry_road_unlocked),
      selectedEffect: payload.battle_entry_selected_effect,
    };
  },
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
      <h3>${copy.loadingPage}</h3>
      <p class="loading-choice-hint">${copy.loadingHint}</p>
      <div class="loading-choice-list" role="group" aria-label="${copy.loadingPage}">
        <button class="loading-choice" type="button" data-loading-choice="classic" aria-pressed="true">
          <span class="loading-choice-preview loading-preview-classic">
            <img src="/static/game_loading_1.png" alt="">
            <i>${copy.loadingClassic}</i>
          </span>
          <b>${copy.loadingClassic}</b><small>${copy.loadingClassicHint}</small>
        </button>
        <button class="loading-choice" type="button" data-loading-choice="circle" aria-pressed="false" disabled>
          <span class="loading-choice-preview loading-preview-circle">
            <img src="/static/game_loading_1.png" alt="">
            <i class="loading-preview-ring" aria-hidden="true"></i>
            <i class="loading-preview-arc" aria-hidden="true"></i>
            <i class="loading-preview-label">${copy.loadingCircle}</i>
          </span>
          <b>${copy.loadingCircle}</b><small>${copy.loadingCircleHint}</small>
        </button>
        <button class="loading-choice" type="button" data-loading-choice="road" aria-pressed="false" disabled>
          <span class="loading-choice-preview loading-preview-road">
            <img src="/static/game_loading_1.png" alt="">
            <i class="loading-preview-road-lane" aria-hidden="true"></i>
            <i class="loading-preview-road-hero" aria-hidden="true">◆</i>
            <i class="loading-preview-road-enemy" aria-hidden="true">✦</i>
            <i class="loading-preview-label">${copy.loadingRoad}</i>
          </span>
          <b>${copy.loadingRoad}</b><small>${copy.loadingRoadHint}</small>
        </button>
      </div>
      <p class="loading-choice-status" id="game-loading-choice-status"
         data-selected-hint="${copy.loadingSelected}" data-locked-hint="${copy.loadingLocked}"
         data-error-hint="${copy.loadingError}">${copy.loadingLocked}</p>
      <a class="settings-shop-link" id="game-loading-choice-shop-link" href="/shop#effects">${copy.shop} ›</a>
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

  const loadingChoices = Array.from(dialog.querySelectorAll("[data-loading-choice]"));
  const loadingStatus = dialog.querySelector("#game-loading-choice-status");
  const loadingShopLink = dialog.querySelector("#game-loading-choice-shop-link");
  let transitionOwned = false;
  let roadTransitionOwned = false;
  let selectedEffect = "classic";
  let savingChoice = false;
  const renderLoadingChoices = (statusText) => {
    const anyEffectOwned = transitionOwned || roadTransitionOwned;
    loadingChoices.forEach((choice) => {
      const effect = choice.dataset.loadingChoice;
      const selected = effect === selectedEffect;
      const owned = effect === "classic" || (effect === "circle" && transitionOwned) || (effect === "road" && roadTransitionOwned);
      choice.disabled = savingChoice || !owned;
      choice.setAttribute("aria-pressed", String(selected));
      choice.classList.toggle("selected", selected);
    });
    loadingStatus.textContent = statusText || (anyEffectOwned ? copy.loadingSelected : copy.loadingLocked);
    loadingShopLink.hidden = anyEffectOwned;
  };
  window.GameBattleEntryTransition.load().then((state) => {
    transitionOwned = state.unlocked;
    roadTransitionOwned = state.roadUnlocked;
    selectedEffect = state.selectedEffect || (state.enabled ? "circle" : "classic");
    renderLoadingChoices();
  }).catch((error) => {
    transitionOwned = false;
    roadTransitionOwned = false;
    selectedEffect = "classic";
    renderLoadingChoices(copy.loadingError);
    console.warn("Could not load the battle entry transition setting.", error);
  });
  loadingChoices.forEach((choice) => {
    choice.addEventListener("click", () => {
      const requested = choice.dataset.loadingChoice;
      const owned = requested === "classic" || (requested === "circle" && transitionOwned) || (requested === "road" && roadTransitionOwned);
      if (savingChoice || requested === selectedEffect || !owned) return;
      const previous = selectedEffect;
      savingChoice = true;
      renderLoadingChoices();
      window.GameBattleEntryTransition.set(requested).then((state) => {
        transitionOwned = state.unlocked;
        roadTransitionOwned = state.roadUnlocked;
        selectedEffect = state.selectedEffect || (state.enabled ? "circle" : "classic");
        savingChoice = false;
        renderLoadingChoices();
      }).catch((error) => {
        selectedEffect = previous;
        savingChoice = false;
        renderLoadingChoices(copy.loadingError);
        console.warn("Could not save the battle entry transition setting.", error);
      });
    });
  });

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
