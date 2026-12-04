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
const gameMode = window.GAME_MODE === "duel" ? "duel" : "rogue";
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
const lockedBanner = requireSelectionElement("detail-locked");
const lockedPrice = requireSelectionElement("detail-locked-price");
const voiceButton = requireSelectionElement("voice-play");
const voiceLabel = requireSelectionElement("voice-label");
const voicePlayLabel = voiceButton.dataset.playLabel || "试听语音";
const voiceStopLabel = voiceButton.dataset.stopLabel || "停止播放";
const gameAudio = window.GameAudio;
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
    enterBattle.href = `/battle?hero=${encodeURIComponent(hero.id)}${gameMode === "duel" ? "&mode=duel" : ""}`;
    // 未解锁的英雄：详情照常能看，但入场按钮换成「前往商店」。
    const locked = hero.locked === true;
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
voiceButton.addEventListener("click", () => {
    const hero = heroes.find((item) => item.id === activeHeroId);
    if (hero)
        toggleVoice(hero);
});
// 页面切到后台时停掉，别在别的标签页里继续放
document.addEventListener("visibilitychange", () => {
    if (document.hidden)
        stopVoice();
});
// 全局静音（或别处主动停播）时，把试听按钮一起复位
document.addEventListener("gameaudio:stop", () => {
    voiceAudio = null;
    voiceHeroId = "";
    resetVoiceButton();
});
selectHero(choices.find((choice) => choice.classList.contains("selected"))?.dataset.heroId || heroes[0].id);
