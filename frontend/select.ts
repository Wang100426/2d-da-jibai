interface HeroPalette {
  main: string;
  light: string;
  dark: string;
}

interface SelectionSkill {
  id: string;
  name: string;
  description: string;
  detail_description?: string;
  kind: string;
  cost: number;
  cooldown: number;
  /** 2 阶 / 3 阶预览，label 已在后端按当前语言翻译。 */
  tier_effects?: Record<string, { label: string }>;
}

interface RadarData {
  grid: string[];
  axes: { x1: number; y1: number; x2: number; y2: number }[];
  polygon: string;
  labels: { label: string; value: number; x: number; y: number; anchor: string }[];
}

interface SelectionHero {
  id: string;
  /** 武器型号代码：由后端 HEROES.weapon_type 下发。 */
  weapon_type?: string;
  name: string;
  class_name: string;
  tagline: string;
  initial: string;
  accent: string;
  palette: HeroPalette;
  passive: { name: string; description: string };
  stats: Record<string, number>;
  radar: RadarData;
  skills: SelectionSkill[];
  price: number;
  locked: boolean;
  /** 展示语音的文件名（相对 static/voices/）；没有就留空。 */
  voice?: string;
}

function requireSelectionElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!(element instanceof HTMLElement)) throw new Error(`Missing hero selection element: ${id}`);
  return element as T;
}

const heroes: SelectionHero[] = (window as Window & Partial<{ HERO_SELECTION: SelectionHero[] }>).HERO_SELECTION || [];
if (!heroes.length) throw new Error("Hero selection data was not provided by the Flask page.");
const rawGameMode = (window as Window & Partial<{ GAME_MODE: string }>).GAME_MODE;
const gameMode = rawGameMode === "duel" || rawGameMode === "training" ? rawGameMode : "rogue";
const tierLabels: Record<string, string> =
  (window as Window & Partial<{ SELECT_TIER_LABELS: Record<string, string> }>).SELECT_TIER_LABELS || {};

const choices = [...document.querySelectorAll<HTMLButtonElement>("[data-hero-id]")];
const portrait = requireSelectionElement<HTMLDivElement>("detail-portrait");
const initial = requireSelectionElement<HTMLElement>("detail-initial");
const heroClass = requireSelectionElement<HTMLElement>("detail-class");
const weaponBadge = document.getElementById("detail-weapon");
const weaponGuideCards = [...document.querySelectorAll<HTMLElement>("[data-weapon-guide]")];
const weaponTypeNames = (window as Window & Partial<{
  WEAPON_TYPES: Record<string, { name: string; description: string; color: string }>;
}>).WEAPON_TYPES || {};
const heroName = requireSelectionElement<HTMLElement>("detail-name");
const tagline = requireSelectionElement<HTMLElement>("detail-tagline");
const stats = requireSelectionElement<HTMLDivElement>("detail-stats");
const skills = requireSelectionElement<HTMLDivElement>("detail-skill-list");
const detailCopy = requireSelectionElement<HTMLDivElement>("detail-copy");
const passive = requireSelectionElement<HTMLDivElement>("detail-passive");
const passiveName = requireSelectionElement<HTMLElement>("detail-passive-name");
const passiveDesc = requireSelectionElement<HTMLElement>("detail-passive-desc");
const indexLabel = requireSelectionElement<HTMLElement>("detail-index");
const selectedName = requireSelectionElement<HTMLElement>("selected-name");
const enterBattle = requireSelectionElement<HTMLAnchorElement>("enter-battle");
const enterShop = requireSelectionElement<HTMLAnchorElement>("enter-shop");
const entryFade = document.getElementById("select-entry-fade") as HTMLDivElement | null;
let enteringBattle = false;
const lockedBanner = requireSelectionElement<HTMLDivElement>("detail-locked");
const lockedPrice = requireSelectionElement<HTMLElement>("detail-locked-price");
const voiceButton = requireSelectionElement<HTMLButtonElement>("voice-play");
const voiceLabel = requireSelectionElement<HTMLElement>("voice-label");

const voicePlayLabel = voiceButton.dataset.playLabel || "试听语音";
const voiceStopLabel = voiceButton.dataset.stopLabel || "停止播放";
/** 全局音频开关（static/audio.js）；没加载到时退化成自己 new Audio。 */
interface GameAudioApi {
  play(src: string): HTMLAudioElement | null;
  stop(): void;
  setMuted?(muted: boolean): void;
  getVolume?(): number;
  setVolume?(volume: number): number;
  isMuted(): boolean;
  playBgm(src: string): HTMLAudioElement | null;
  resumeBgm(): void;
  pauseBgm(): void;
  isBgmPlaying(): boolean;
}
const gameAudio = (window as Window & Partial<{ GameAudio: GameAudioApi }>).GameAudio;
const selectBgmSrc = "/static/music/song-electro-guitar.wav";
/** 当前正在播放的语音；同一时间只允许一条。 */
let voiceAudio: HTMLAudioElement | null = null;
let voiceHeroId = "";
let activeHeroId = "";

function resetVoiceButton(): void {
  voiceButton.classList.remove("playing");
  voiceLabel.textContent = voicePlayLabel;
}

function stopVoice(): void {
  if (gameAudio) gameAudio.stop();
  if (voiceAudio) {
    voiceAudio.pause();
    voiceAudio.currentTime = 0;
    voiceAudio = null;
  }
  resetVoiceButton();
}

/** 播放某个英雄的展示语音（自动停掉上一条）。 */
function playVoice(hero: SelectionHero): void {
  if (!hero.voice) return;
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
    if (voiceAudio === audio) stopVoice();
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

function toggleVoice(hero: SelectionHero): void {
  if (!hero.voice) return;
  // 正在播同一个英雄的语音 → 再点一次就是停止
  if (voiceHeroId === hero.id && voiceAudio && !voiceAudio.paused) {
    stopVoice();
    voiceHeroId = "";
    return;
  }
  playVoice(hero);
}

function renderStats(hero: SelectionHero): void {
  // 坐标由后端 radar_geometry 生成，前端只做渲染，跟选人页/商店页的 Jinja 宏完全一致。
  const { radar } = hero;
  const parts: string[] = [
    '<svg class="radar-chart" viewBox="0 0 180 180" role="img">',
    `<title>${hero.name}</title>`,
  ];
  radar.grid.forEach((points) => parts.push(`<polygon class="radar-grid" points="${points}"></polygon>`));
  radar.axes.forEach((axis) => parts.push(
    `<line class="radar-axis" x1="${axis.x1}" y1="${axis.y1}" x2="${axis.x2}" y2="${axis.y2}"></line>`));
  parts.push(`<polygon class="radar-shape" points="${radar.polygon}"></polygon>`);
  radar.labels.forEach((item) => parts.push(
    `<text class="radar-label" x="${item.x}" y="${item.y}" text-anchor="${item.anchor}">${item.label} ${item.value}</text>`));
  parts.push("</svg>");
  stats.innerHTML = parts.join("");
}

function renderSkills(hero: SelectionHero): void {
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
    const tiers = Object.entries(skill.tier_effects || {}).sort(
      ([a], [b]) => Number(a) - Number(b),
    );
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

function applyPalette(element: HTMLElement, palette: HeroPalette): void {
  element.style.setProperty("--hero-main", palette.main);
  element.style.setProperty("--hero-light", palette.light);
  element.style.setProperty("--hero-dark", palette.dark);
}

/* ---------- 击败技选择 ---------- */
interface FinisherOption {
  id: string;
  name: string;
  description: string;
  call: string;
  cooldown: number;
}
interface FinisherLabels {
  title: string;
  none: string;
  ready: string;
  cd: string;
  calls: Record<string, string>;
}
const finisherOptions: FinisherOption[] =
  (window as Window & Partial<{ FINISHER_LIST: FinisherOption[] }>).FINISHER_LIST || [];
const finisherLabels: FinisherLabels =
  (window as Window & Partial<{ FINISHER_LABELS: FinisherLabels }>).FINISHER_LABELS ||
  { title: "", none: "", ready: "", cd: "", calls: {} };
const finisherPick = document.getElementById("finisher-pick") as HTMLButtonElement | null;
const finisherModal = document.getElementById("finisher-modal") as HTMLDivElement | null;
const finisherModalGrid = document.getElementById("finisher-modal-grid") as HTMLDivElement | null;
const finisherName = finisherPick?.querySelector<HTMLElement>("[data-finisher-name]") || null;
const FINISHER_STORAGE_KEY = "dajibai_finisher";
let selectedFinisher = "";

function loadSelectedFinisher(): void {
  let stored = "";
  try { stored = localStorage.getItem(FINISHER_STORAGE_KEY) || ""; } catch { /* 隐私模式 */ }
  selectedFinisher = finisherOptions.some((item) => item.id === stored) ? stored : "";
}

function persistSelectedFinisher(): void {
  try { localStorage.setItem(FINISHER_STORAGE_KEY, selectedFinisher); } catch { /* 隐私模式 */ }
}

function refreshFinisherButton(): void {
  if (!finisherName) return;
  const chosen = finisherOptions.find((item) => item.id === selectedFinisher);
  finisherName.textContent = chosen ? chosen.name : finisherLabels.none;
  finisherPick?.classList.toggle("has-finisher", !!chosen);
  finisherModalGrid?.querySelectorAll<HTMLButtonElement>(".finisher-option").forEach((option) => {
    option.classList.toggle("selected", option.dataset.finisherId === selectedFinisher);
  });
}

function openFinisherModal(open: boolean): void {
  if (!finisherModal || !finisherPick) return;
  finisherModal.hidden = !open;
  finisherPick.setAttribute("aria-expanded", String(open));
  if (open) refreshFinisherButton();
}

function bindFinisher(): void {
  if (!finisherPick || !finisherModal) return;
  loadSelectedFinisher();
  refreshFinisherButton();
  finisherPick.addEventListener("click", () => openFinisherModal(finisherModal.hidden));
  finisherModal.querySelectorAll<HTMLElement>("[data-finisher-close]").forEach((node) => {
    node.addEventListener("click", () => openFinisherModal(false));
  });
  finisherModalGrid?.querySelectorAll<HTMLButtonElement>(".finisher-option").forEach((option) => {
    option.addEventListener("click", () => {
      selectedFinisher = option.dataset.finisherId || "";
      persistSelectedFinisher();
      refreshFinisherButton();
      updateEnterUrl(activeHeroId);
      openFinisherModal(false);
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !finisherModal.hidden) openFinisherModal(false);
  });
}

function updateEnterUrl(heroId: string): void {
  const hero = heroes.find((item) => item.id === heroId);
  if (!hero || !enterBattle) return;
  const parts = [`hero=${encodeURIComponent(hero.id)}`];
  if (gameMode === "duel" || gameMode === "training") parts.push(`mode=${gameMode}`);
  if (selectedFinisher) parts.push(`finisher=${encodeURIComponent(selectedFinisher)}`);
  enterBattle.href = `/battle?${parts.join("&")}`;
}

function selectHero(heroId: string, autoPlayVoice = false): void {
  const index = heroes.findIndex((hero) => hero.id === heroId);
  const hero = heroes[index];
  if (!hero) return;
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
  if (autoPlayVoice && hero.voice) playVoice(hero);
}

choices.forEach((choice) => {
  choice.addEventListener("click", () => selectHero(choice.dataset.heroId || "", true));
});

const roster = document.querySelector<HTMLElement>(".hero-roster");
roster?.addEventListener("keydown", (event: KeyboardEvent) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const activeChoice = event.target instanceof Element
    ? event.target.closest<HTMLButtonElement>("[data-hero-id]")
    : null;
  if (!activeChoice) return;
  const currentIndex = choices.indexOf(activeChoice);
  if (currentIndex < 0) return;
  let nextIndex: number | null = null;
  if (event.key === "ArrowDown" || event.key === "ArrowRight") nextIndex = Math.min(choices.length - 1, currentIndex + 1);
  else if (event.key === "ArrowUp" || event.key === "ArrowLeft") nextIndex = Math.max(0, currentIndex - 1);
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = choices.length - 1;
  if (nextIndex === null) return;
  event.preventDefault();
  const nextChoice = choices[nextIndex];
  nextChoice.focus();
  selectHero(nextChoice.dataset.heroId || "");
  nextChoice.scrollIntoView({ block: "nearest" });
});

voiceButton.addEventListener("click", () => {
  const hero = heroes.find((item) => item.id === activeHeroId);
  if (hero) toggleVoice(hero);
});

enterBattle.addEventListener("click", (event) => {
  if (enteringBattle || enterBattle.hidden) return;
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
    if (gameAudio) gameAudio.pauseBgm();
  } else if (gameAudio) {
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
  const unlockBgm = (): void => {
    if (!gameAudio.isBgmPlaying()) gameAudio.resumeBgm();
    document.removeEventListener("pointerdown", unlockBgm);
    document.removeEventListener("keydown", unlockBgm);
    document.removeEventListener("click", unlockBgm);
  };
  document.addEventListener("pointerdown", unlockBgm);
  document.addEventListener("keydown", unlockBgm);
  document.addEventListener("click", unlockBgm);
}
