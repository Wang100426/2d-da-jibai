"use strict";
function requireSelectionElement(id) {
    const element = document.getElementById(id);
    if (!(element instanceof HTMLElement))
        throw new Error(`Missing hero selection element: ${id}`);
    return element;
}
const heroes = window.HERO_SELECTION || [];
if (!heroes.length)
    throw new Error("Hero selection data was not provided by the Flask page.");
const rawGameMode = window.GAME_MODE;
const gameMode = rawGameMode === "duel" || rawGameMode === "training" ? rawGameMode : "rogue";
const tierLabels = window.SELECT_TIER_LABELS || {};
const choices = [...document.querySelectorAll("[data-hero-id]")];
const portrait = requireSelectionElement("detail-portrait");
const initial = requireSelectionElement("detail-initial");
const heroClass = requireSelectionElement("detail-class");
const weaponBadge = document.getElementById("detail-weapon");
const weaponGuideCards = [...document.querySelectorAll("[data-weapon-guide]")];
const weaponTypeNames = window.WEAPON_TYPES || {};
const heroName = requireSelectionElement("detail-name");
const tagline = requireSelectionElement("detail-tagline");
const stats = requireSelectionElement("detail-stats");
const skills = requireSelectionElement("detail-skill-list");
const detailCopy = requireSelectionElement("detail-copy");
const passive = requireSelectionElement("detail-passive");
const passiveName = requireSelectionElement("detail-passive-name");
const passiveDesc = requireSelectionElement("detail-passive-desc");
const indexLabel = requireSelectionElement("detail-index");
const selectedName = requireSelectionElement("selected-name");
const enterBattle = requireSelectionElement("enter-battle");
const enterShop = requireSelectionElement("enter-shop");
const entryFade = document.getElementById("select-entry-fade");
let enteringBattle = false;
const lockedBanner = requireSelectionElement("detail-locked");
const lockedPrice = requireSelectionElement("detail-locked-price");
const voiceButton = requireSelectionElement("voice-play");
const voiceLabel = requireSelectionElement("voice-label");
const voicePlayLabel = voiceButton.dataset.playLabel || "试听语音";
const voiceStopLabel = voiceButton.dataset.stopLabel || "停止播放";
const gameAudio = window.GameAudio;
const selectBgmSrc = "/static/music/song-electro-guitar.wav";
/** 当前正在播放的语音；同一时间只允许一条。 */
let voiceAudio = null;
let voiceHeroId = "";
let activeHeroId = "";
function resetVoiceButton() {
    voiceButton.classList.remove("playing");
    voiceLabel.textContent = voicePlayLabel;
}
function stopVoice() {
    if (gameAudio)
        gameAudio.stop();
    if (voiceAudio) {
        voiceAudio.pause();
        voiceAudio.currentTime = 0;
        voiceAudio = null;
    }
    resetVoiceButton();
}
/** 播放某个英雄的展示语音（自动停掉上一条）。 */
function playVoice(hero) {
    if (!hero.voice)
        return;
    // 静音时直接不播，也不进播放态
    if (gameAudio && gameAudio.isMuted()) {
        voiceHeroId = "";
        stopVoice();
        return;
    }
    voiceHeroId = hero.id;
    const url = `/static/voices/${encodeURIComponent(hero.voice)}`;
    const audio = gameAudio ? gameAudio.play(url) : new Audio(url);
    if (!audio) {
        voiceHeroId = "";
        resetVoiceButton();
        return;
    }
    voiceAudio = audio;
    audio.addEventListener("ended", () => {
        if (voiceAudio === audio) {
            voiceAudio = null;
            voiceHeroId = "";
            resetVoiceButton();
        }
    });
    audio.addEventListener("error", () => {
        if (voiceAudio === audio)
            stopVoice();
    });
    voiceButton.classList.add("playing");
    voiceLabel.textContent = voiceStopLabel;
    if (!gameAudio) {
        // 没有全局音频层时自己播；被浏览器拒绝就静默回退
        const started = audio.play();
        if (started && typeof started.catch === "function") {
            void started.catch(() => stopVoice());
        }
    }
}
function toggleVoice(hero) {
    if (!hero.voice)
        return;
    // 正在播同一个英雄的语音 → 再点一次就是停止
    if (voiceHeroId === hero.id && voiceAudio && !voiceAudio.paused) {
        stopVoice();
        voiceHeroId = "";
        return;
    }
    playVoice(hero);
}
function renderStats(hero) {
    // 坐标由后端 radar_geometry 生成，前端只做渲染，跟选人页/商店页的 Jinja 宏完全一致。
    const { radar } = hero;
    const parts = [
        '<svg class="radar-chart" viewBox="0 0 180 180" role="img">',
        `<title>${hero.name}</title>`,
    ];
    radar.grid.forEach((points) => parts.push(`<polygon class="radar-grid" points="${points}"></polygon>`));
    radar.axes.forEach((axis) => parts.push(`<line class="radar-axis" x1="${axis.x1}" y1="${axis.y1}" x2="${axis.x2}" y2="${axis.y2}"></line>`));
    parts.push(`<polygon class="radar-shape" points="${radar.polygon}"></polygon>`);
    radar.labels.forEach((item) => parts.push(`<text class="radar-label" x="${item.x}" y="${item.y}" text-anchor="${item.anchor}">${item.label} ${item.value}</text>`));
    parts.push("</svg>");
    stats.innerHTML = parts.join("");
}
function renderSkills(hero) {
    skills.replaceChildren();
    hero.skills.forEach((skill, index) => {
        const row = document.createElement("article");
        row.className = "detail-skill";
        const key = document.createElement("kbd");
        key.textContent = ["Q", "E", "R"][index] || String(index + 1);
        const copy = document.createElement("div");
        const name = document.createElement("b");
        name.textContent = skill.name;
        const description = document.createElement("small");
        description.textContent = skill.detail_description || skill.description;
        copy.append(name, description);
        // 升阶预览：2 阶 / 3 阶各一行，文案由后端按当前语言翻译好。
        const tiers = Object.entries(skill.tier_effects || {}).sort(([a], [b]) => Number(a) - Number(b));
        if (tiers.length) {
            const list = document.createElement("ul");
            list.className = "skill-tiers";
            tiers.forEach(([tier, effect]) => {
                const item = document.createElement("li");
                const tag = document.createElement("em");
                tag.textContent = tierLabels[tier] || tier;
                const text = document.createElement("span");
                text.textContent = effect.label;
                item.append(tag, text);
                list.append(item);
            });
            copy.append(list);
        }
        const cooldown = document.createElement("span");
        cooldown.textContent = `${skill.cost} EN / ${skill.cooldown}s`;
        row.append(key, copy, cooldown);
        skills.append(row);
    });
}
function applyPalette(element, palette) {
    element.style.setProperty("--hero-main", palette.main);
    element.style.setProperty("--hero-light", palette.light);
    element.style.setProperty("--hero-dark", palette.dark);
}
const finisherOptions = window.FINISHER_LIST || [];
const finisherLabels = window.FINISHER_LABELS ||
    { title: "", none: "", ready: "", cd: "", calls: {} };
const finisherPick = document.getElementById("finisher-pick");
const finisherModal = document.getElementById("finisher-modal");
const finisherModalGrid = document.getElementById("finisher-modal-grid");
const finisherName = finisherPick?.querySelector("[data-finisher-name]") || null;
const FINISHER_STORAGE_KEY = "dajibai_finisher";
let selectedFinisher = "";
function loadSelectedFinisher() {
    let stored = "";
    try {
        stored = localStorage.getItem(FINISHER_STORAGE_KEY) || "";
    }
    catch { /* 隐私模式 */ }
    selectedFinisher = finisherOptions.some((item) => item.id === stored) ? stored : "";
}
function persistSelectedFinisher() {
    try {
        localStorage.setItem(FINISHER_STORAGE_KEY, selectedFinisher);
    }
    catch { /* 隐私模式 */ }
}
function refreshFinisherButton() {
    if (!finisherName)
        return;
    const chosen = finisherOptions.find((item) => item.id === selectedFinisher);
    finisherName.textContent = chosen ? chosen.name : finisherLabels.none;
    finisherPick?.classList.toggle("has-finisher", !!chosen);
    finisherModalGrid?.querySelectorAll(".finisher-option").forEach((option) => {
        option.classList.toggle("selected", option.dataset.finisherId === selectedFinisher);
    });
}
function openFinisherModal(open) {
    if (!finisherModal || !finisherPick)
        return;
    finisherModal.hidden = !open;
    finisherPick.setAttribute("aria-expanded", String(open));
    if (open)
        refreshFinisherButton();
}
function bindFinisher() {
    if (!finisherPick || !finisherModal)
        return;
    loadSelectedFinisher();
    refreshFinisherButton();
    finisherPick.addEventListener("click", () => openFinisherModal(finisherModal.hidden));
    finisherModal.querySelectorAll("[data-finisher-close]").forEach((node) => {
        node.addEventListener("click", () => openFinisherModal(false));
    });
    finisherModalGrid?.querySelectorAll(".finisher-option").forEach((option) => {
        option.addEventListener("click", () => {
            selectedFinisher = option.dataset.finisherId || "";
            persistSelectedFinisher();
            refreshFinisherButton();
            updateEnterUrl(activeHeroId);
            openFinisherModal(false);
        });
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !finisherModal.hidden)
            openFinisherModal(false);
    });
}
function updateEnterUrl(heroId) {
    const hero = heroes.find((item) => item.id === heroId);
    if (!hero || !enterBattle)
        return;
    const parts = [`hero=${encodeURIComponent(hero.id)}`];
    if (gameMode === "duel" || gameMode === "training")
        parts.push(`mode=${gameMode}`);
    if (selectedFinisher)
        parts.push(`finisher=${encodeURIComponent(selectedFinisher)}`);
    enterBattle.href = `/battle?${parts.join("&")}`;
}
function selectHero(heroId, autoPlayVoice = false) {
    const index = heroes.findIndex((hero) => hero.id === heroId);
    const hero = heroes[index];
    if (!hero)
        return;
    // 切英雄先掐掉上一条语音，别让两段叠在一起
    stopVoice();
    voiceHeroId = "";
    activeHeroId = hero.id;
    choices.forEach((choice) => {
        const selected = choice.dataset.heroId === hero.id;
        choice.classList.toggle("selected", selected);
        choice.setAttribute("aria-pressed", String(selected));
        choice.tabIndex = selected ? 0 : -1;
    });
    portrait.className = `detail-portrait ${hero.accent}`;
    applyPalette(portrait, hero.palette);
    applyPalette(passive, hero.palette);
    passiveName.textContent = hero.passive.name;
    passiveDesc.textContent = hero.passive.description;
    initial.textContent = hero.initial;
    heroClass.textContent = hero.class_name;
    const weaponCode = hero.weapon_type || "MS";
    weaponGuideCards.forEach((card) => {
        card.classList.toggle("active", card.dataset.weaponGuide === weaponCode);
    });
    if (weaponBadge) {
        const code = weaponCode;
        const info = weaponTypeNames[code];
        weaponBadge.textContent = `${code} · ${info?.name || code}`;
        weaponBadge.title = info?.description || "";
        weaponBadge.style.setProperty("--weapon-color", info?.color || "#49e6e0");
    }
    heroName.textContent = hero.name;
    tagline.textContent = hero.tagline;
    indexLabel.textContent = `${String(index + 1).padStart(2, "0")} / ${String(heroes.length).padStart(2, "0")}`;
    selectedName.textContent = hero.name;
    updateEnterUrl(hero.id);
    // 未解锁的英雄：详情照常能看，但入场按钮换成「前往商店」。
    const locked = hero.locked === true && gameMode !== "training";
    lockedBanner.hidden = !locked;
    lockedPrice.textContent = String(hero.price);
    enterBattle.hidden = locked;
    enterShop.hidden = !locked;
    renderStats(hero);
    renderSkills(hero);
    // 详情栏整栏滚动，切英雄必须回到顶部，否则一进来停在半截技能列表
    detailCopy.scrollTop = 0;
    // 只有配了语音的英雄才显示试听按钮
    voiceButton.hidden = !hero.voice;
    // 点侧栏选英雄 = 用户手势，直接放语音；首屏进入不自动播（会被浏览器拦，也容易吓人）
    if (autoPlayVoice && hero.voice)
        playVoice(hero);
}
choices.forEach((choice) => {
    choice.addEventListener("click", () => selectHero(choice.dataset.heroId || "", true));
});
const roster = document.querySelector(".hero-roster");
roster?.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey)
        return;
    const activeChoice = event.target instanceof Element
        ? event.target.closest("[data-hero-id]")
        : null;
    if (!activeChoice)
        return;
    const currentIndex = choices.indexOf(activeChoice);
    if (currentIndex < 0)
        return;
    let nextIndex = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight")
        nextIndex = Math.min(choices.length - 1, currentIndex + 1);
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft")
        nextIndex = Math.max(0, currentIndex - 1);
    else if (event.key === "Home")
        nextIndex = 0;
    else if (event.key === "End")
        nextIndex = choices.length - 1;
    if (nextIndex === null)
        return;
    event.preventDefault();
    const nextChoice = choices[nextIndex];
    nextChoice.focus();
    selectHero(nextChoice.dataset.heroId || "");
    nextChoice.scrollIntoView({ block: "nearest" });
});
voiceButton.addEventListener("click", () => {
    const hero = heroes.find((item) => item.id === activeHeroId);
    if (hero)
        toggleVoice(hero);
});
enterBattle.addEventListener("click", (event) => {
    if (enteringBattle || enterBattle.hidden)
        return;
    event.preventDefault();
    enteringBattle = true;
    enterBattle.classList.add("select-enter-leave");
    gameAudio?.play("/static/audio-enter-clear-combo.mp3");
    window.setTimeout(() => entryFade?.classList.add("active"), 170);
    window.setTimeout(() => {
        window.location.assign(enterBattle.href);
    }, 620);
});
// 页面切到后台时停掉，别在别的标签页里继续放
document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        stopVoice();
        if (gameAudio)
            gameAudio.pauseBgm();
    }
    else if (gameAudio) {
        gameAudio.resumeBgm();
    }
});
// 全局静音（或别处主动停播）时，把试听按钮一起复位
document.addEventListener("gameaudio:stop", () => {
    voiceAudio = null;
    voiceHeroId = "";
    resetVoiceButton();
});
bindFinisher();
selectHero(choices.find((choice) => choice.classList.contains("selected"))?.dataset.heroId || heroes[0].id);
// 背景音乐走独立通道，试听语音不会把它顶掉；静音/音量仍由右上角总开关统一控制。
if (gameAudio) {
    gameAudio.playBgm(selectBgmSrc);
    // 浏览器可能拒绝无手势自动播放，首次交互时补启动一次。
    const unlockBgm = () => {
        if (!gameAudio.isBgmPlaying())
            gameAudio.resumeBgm();
        document.removeEventListener("pointerdown", unlockBgm);
        document.removeEventListener("keydown", unlockBgm);
        document.removeEventListener("click", unlockBgm);
    };
    document.addEventListener("pointerdown", unlockBgm);
    document.addEventListener("keydown", unlockBgm);
    document.addEventListener("click", unlockBgm);
}
