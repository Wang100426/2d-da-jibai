(function () {
  "use strict";

  interface TechStat {
    label: string;
    format: "flat" | "percent" | "decimal";
  }
  interface TechReq {
    node: string;
    level: number;
  }
  interface TechNodeDef {
    id: string;
    branch: string;
    tier: number;
    layer: number;
    max_level: number;
    costs: number[];
    per_level: Record<string, number>;
    reqs: TechReq[];
    junction: string[] | null;
    x: number;
    y: number;
    name: string;
    glyph: string;
    desc: string;
    special?: string;
    multiplier?: number;
  }
  interface TechLayer {
    id: number;
    name: string;
    desc: string;
    color: string;
    core_id: string;
    unlock: { node: string; level: number } | null;
    unlocked: boolean;
  }
  interface TechBranch {
    id: string;
    color: string;
    angle: number;
    name: string;
    desc: string;
  }
  interface TechCanvas {
    width: number;
    height: number;
    cx: number;
    cy: number;
  }
  interface TechState {
    coins: number;
    infinite_coins: boolean;
    levels: Record<string, number>;
    bonuses: Record<string, number>;
    branches: TechBranch[];
    layers: TechLayer[];
    nodes: TechNodeDef[];
    stats: Record<string, TechStat>;
    canvas: TechCanvas;
    core_id: string;
    core_multiplier: number;
  }
  interface TechStrings {
    level: string;
    current: string;
    next: string;
    maxed: string;
    locked: string;
    prereq: string;
    upgrade: string;
    total_bonus: string;
    no_bonus: string;
    select_hint: string;
    upgrade_ok: string;
    poor: string;
    locked_toast: string;
    maxed_toast: string;
    failed: string;
    core_effect: string;
    junction: string;
    owned: string;
    layer_locked_toast: string;
    layer_unlocked: string;
    layer_locked_tab: string;
    tiers: Record<string, string>;
  }

  const state = (window as unknown as { TECH_STATE: TechState }).TECH_STATE;
  const strings = (window as unknown as { TECH_STRINGS: TechStrings }).TECH_STRINGS;
  if (!state || !strings) return;

  const canvasWrap = document.querySelector<HTMLDivElement>("#tech-canvas-wrap");
  const stage = document.querySelector<HTMLDivElement>("#tech-stage");
  const canvas = document.querySelector<HTMLDivElement>("#tech-canvas");
  const linkLayer = document.querySelector<SVGSVGElement>("#tech-links");
  const nodeLayer = document.querySelector<HTMLDivElement>("#tech-nodes");
  const detailPanel = document.querySelector<HTMLElement>("#tech-detail");
  const summaryPanel = document.querySelector<HTMLDivElement>("#tech-summary");
  const toast = document.querySelector<HTMLDivElement>("#tech-toast");
  const layerSwitch = document.querySelector<HTMLElement>("#tech-layer-switch");
  const coinBalances = document.querySelectorAll<HTMLElement>("[data-coin-balance]");
  if (!stage || !canvas || !linkLayer || !nodeLayer || !detailPanel || !summaryPanel) return;
  const stageEl: HTMLDivElement = stage;
  const canvasEl: HTMLDivElement = canvas;
  const linkEl: SVGSVGElement = linkLayer;
  const nodeEl: HTMLDivElement = nodeLayer;
  const detailEl: HTMLElement = detailPanel;
  const summaryEl: HTMLDivElement = summaryPanel;
  const layerSwitchEl: HTMLElement | null = layerSwitch;

  const nodeById = new Map<string, TechNodeDef>(state.nodes.map((node) => [node.id, node]));
  const branchById = new Map<string, TechBranch>(state.branches.map((branch) => [branch.id, branch]));
  const layers: TechLayer[] = Array.isArray(state.layers) ? state.layers : [];

  let activeLayer = layers.length ? layers[0].id : 1;
  let selectedId = "";
  let busy = false;
  let lastUpgraded: string | null = null;
  let toastTimer = 0;

  function layerNodes(layerId: number): TechNodeDef[] {
    return state.nodes.filter((node) => (node.layer || 1) === layerId);
  }

  function layerInfo(layerId: number): TechLayer | undefined {
    return layers.find((layer) => layer.id === layerId);
  }

  function isLayerUnlocked(layerId: number): boolean {
    const layer = layerInfo(layerId);
    if (!layer) return layerId === 1;
    if (!layer.unlock) return true;
    return levelOf(layer.unlock.node) >= layer.unlock.level;
  }

  function selectFirstNode(layerId: number): void {
    const nodes = layerNodes(layerId);
    selectedId = nodes.length ? nodes[0].id : "";
  }
  selectFirstNode(activeLayer);

  function make<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
  ): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function trimNumber(value: number): string {
    return (Math.round(value * 100) / 100).toString();
  }

  function formatValue(key: string, value: number): string {
    const stat = state.stats[key];
    const format = stat ? stat.format : "flat";
    if (Math.abs(value) < 1e-9) return "0";
    const sign = value > 0 ? "+" : "−";
    const abs = Math.abs(value);
    if (format === "percent") return `${sign}${trimNumber(abs * 100)}%`;
    if (format === "decimal") return `${sign}${trimNumber(abs)}`;
    return `${sign}${Math.round(abs)}`;
  }

  function statLabel(key: string): string {
    return state.stats[key]?.label || key;
  }

  function levelOf(nodeId: string): number {
    return state.levels[nodeId] || 0;
  }

  function missingReqs(node: TechNodeDef): TechReq[] {
    return node.reqs.filter((req) => levelOf(req.node) < req.level);
  }

  function isMaxed(node: TechNodeDef): boolean {
    return levelOf(node.id) >= node.max_level;
  }

  function nextCost(node: TechNodeDef): number | null {
    if (isMaxed(node)) return null;
    const cost = node.costs[levelOf(node.id)];
    return typeof cost === "number" ? cost : null;
  }

  function branchColor(node: TechNodeDef): string {
    return branchById.get(node.branch)?.color || "#49e6e0";
  }

  function showToast(message: string, type: "success" | "warning" | "error" = "success"): void {
    if (!toast) return;
    toast.textContent = message;
    toast.className = `tech-toast is-visible is-${type}`;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      if (toast) toast.className = "tech-toast";
    }, 2400);
  }

  function reasonText(reason?: string): string {
    if (reason === "poor") return strings.poor;
    if (reason === "locked") return strings.locked_toast;
    if (reason === "maxed") return strings.maxed_toast;
    return strings.failed;
  }

  function updateCoins(): void {
    const text = state.infinite_coins ? "∞" : state.coins.toLocaleString();
    coinBalances.forEach((element) => {
      element.textContent = text;
    });
  }

  function fitCanvas(): void {
    if (!canvasWrap) return;
    const rect = canvasWrap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const availableWidth = Math.max(200, rect.width - 24);
    const availableHeight = Math.max(200, rect.height - 24);
    const scale = Math.max(
      0.62,
      Math.min(availableWidth / state.canvas.width, availableHeight / state.canvas.height),
    );
    stageEl.style.width = `${Math.round(state.canvas.width * scale)}px`;
    stageEl.style.height = `${Math.round(state.canvas.height * scale)}px`;
    canvasEl.style.transform = `scale(${scale})`;
  }

  function renderLinks(): void {
    linkEl.replaceChildren();
    const visible = layerNodes(activeLayer);
    const visibleIds = new Set(visible.map((node) => node.id));
    visible.forEach((node) => {
      node.reqs.forEach((req) => {
        const source = nodeById.get(req.node);
        if (!source || !visibleIds.has(source.id)) return;
        // 同系 tier1 → tier3 与链式连线完全重合，跳过重复线
        if (node.tier === 3 && source.tier === 1 && source.branch === node.branch) return;
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(source.x));
        line.setAttribute("y1", String(source.y));
        line.setAttribute("x2", String(node.x));
        line.setAttribute("y2", String(node.y));
        line.setAttribute("class", "tech-link");
        if (levelOf(req.node) >= req.level) {
          line.classList.add("is-lit");
          line.style.setProperty("--edge-color", branchColor(node));
        }
        linkEl.appendChild(line);
      });
    });
  }

  function renderLayerSwitch(): void {
    if (!layerSwitchEl) return;
    layerSwitchEl.replaceChildren();
    layers.forEach((layer) => {
      const unlocked = isLayerUnlocked(layer.id);
      const tab = make("button", "tech-layer-tab");
      tab.type = "button";
      tab.dataset.layer = String(layer.id);
      tab.title = layer.desc || layer.name;
      tab.setAttribute("aria-pressed", String(layer.id === activeLayer));
      if (layer.id === activeLayer) tab.classList.add("is-active");
      if (!unlocked) tab.classList.add("is-locked");
      if (layer.id > 1) tab.classList.add("is-ascendant");
      if (layer.id >= 3) tab.classList.add("is-transcendent");
      tab.appendChild(make("span", "tech-layer-label", layer.name));
      if (!unlocked) tab.appendChild(make("span", "tech-layer-lock", strings.layer_locked_tab));
      tab.addEventListener("click", () => switchLayer(layer.id));
      layerSwitchEl.appendChild(tab);
    });
  }

  function layerLockedMessage(layerId: number): string {
    const layer = layerInfo(layerId);
    const prereq = layer && layer.unlock ? nodeById.get(layer.unlock.node) : undefined;
    return strings.layer_locked_toast.replace("{node}", prereq ? prereq.name : "");
  }

  function switchLayer(layerId: number): void {
    if (!isLayerUnlocked(layerId)) {
      showToast(layerLockedMessage(layerId), "warning");
      return;
    }
    if (layerId === activeLayer) return;
    activeLayer = layerId;
    selectFirstNode(layerId);
    renderAll();
  }

  function buildNode(node: TechNodeDef): HTMLButtonElement {
    const level = levelOf(node.id);
    const maxed = level >= node.max_level;
    const locked = missingReqs(node).length > 0;
    const cost = nextCost(node);
    const poor = !locked && !maxed && cost !== null && !state.infinite_coins && state.coins < cost;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "tech-node";
    button.dataset.node = node.id;
    button.title = node.desc;
    button.style.left = `${node.x}px`;
    button.style.top = `${node.y}px`;
    button.style.setProperty("--branch", branchColor(node));
    if (node.junction) {
      button.classList.add("is-junction");
      const first = branchById.get(node.junction[0] || "");
      const second = branchById.get(node.junction[1] || "");
      if (first) button.style.setProperty("--branch", first.color);
      button.style.setProperty("--branch2", (second || first)?.color || branchColor(node));
    }
    if (node.tier === 5) button.classList.add("is-core");
    if (locked) button.classList.add("is-locked");
    else if (maxed) button.classList.add("is-maxed");
    else if (poor) button.classList.add("is-poor");
    else button.classList.add("is-available");
    if (node.id === selectedId) button.classList.add("is-selected");
    if (node.id === lastUpgraded) button.classList.add("is-just-upgraded");

    const orb = document.createElement("span");
    orb.className = "tech-node-orb";
    const glyph = document.createElement("i");
    glyph.className = "tech-node-glyph";
    glyph.textContent = node.glyph;
    orb.appendChild(glyph);

    const levelBadge = document.createElement("span");
    levelBadge.className = "tech-node-level";
    levelBadge.textContent = `${level}/${node.max_level}`;

    const name = document.createElement("b");
    name.className = "tech-node-name";
    name.textContent = node.name;

    button.append(orb, levelBadge, name);
    button.addEventListener("click", () => {
      selectedId = node.id;
      renderAll();
    });
    return button;
  }

  function effectRow(label: string, current: string, next: string | null): HTMLElement {
    const row = make("div", "tech-effect-row");
    row.appendChild(make("span", "tech-effect-name", label));
    row.appendChild(make("span", "tech-effect-current", current));
    if (next !== null) {
      row.appendChild(make("span", "tech-effect-arrow", "→"));
      row.appendChild(make("span", "tech-effect-next", next));
    }
    return row;
  }

  function renderDetail(): void {
    detailEl.replaceChildren();
    const node = nodeById.get(selectedId);
    if (!node) {
      detailEl.appendChild(make("p", "tech-detail-hint", strings.select_hint));
      return;
    }
    const level = levelOf(node.id);
    const maxed = level >= node.max_level;
    const locked = missingReqs(node).length > 0;
    const cost = nextCost(node);
    const poor = !locked && !maxed && cost !== null && !state.infinite_coins && state.coins < cost;

    const head = make("div", "tech-detail-head");
    const chips = make("div", "tech-detail-chips");
    if (node.junction) {
      node.junction.forEach((branchId, index) => {
        const branch = branchById.get(branchId);
        if (!branch) return;
        if (index > 0) chips.appendChild(make("span", "tech-chip-x", "×"));
        const chip = make("span", "tech-branch-chip", branch.name);
        chip.style.setProperty("--chip-color", branch.color);
        chips.appendChild(chip);
      });
    } else {
      const branch = branchById.get(node.branch);
      const chip = make("span", "tech-branch-chip", branch ? branch.name : node.branch);
      chip.style.setProperty("--chip-color", branch ? branch.color : "#ffe45c");
      chips.appendChild(chip);
    }
    const tierChip = make("span", "tech-tier-chip", strings.tiers[String(node.tier)] || "");
    head.append(chips, tierChip);
    detailEl.appendChild(head);

    detailEl.appendChild(make("h2", "tech-detail-name", node.name));
    if (node.desc) detailEl.appendChild(make("p", "tech-detail-desc", node.desc));

    const levelBox = make("div", "tech-level-box");
    levelBox.appendChild(make("span", "tech-section-label", strings.level));
    const track = make("div", "tech-level-track");
    for (let index = 0; index < node.max_level; index += 1) {
      const pip = make("i", `tech-level-pip${index < level ? " is-filled" : ""}`);
      pip.style.setProperty("--branch", branchColor(node));
      track.appendChild(pip);
    }
    levelBox.appendChild(track);
    levelBox.appendChild(make("b", "tech-level-text", `Lv.${level}/${node.max_level}`));
    detailEl.appendChild(levelBox);

    const effectList = make("div", "tech-effect-list");
    const effectHead = make("div", "tech-effect-row tech-effect-head");
    effectHead.appendChild(make("span", "tech-effect-name", ""));
    effectHead.appendChild(make("span", "tech-effect-current", strings.current));
    effectHead.appendChild(make("span", "tech-effect-arrow", ""));
    effectHead.appendChild(make("span", "tech-effect-next", maxed ? strings.maxed : strings.next));
    effectList.appendChild(effectHead);
    if (node.special === "core_multiplier") {
      const multiplier = typeof node.multiplier === "number" ? node.multiplier : state.core_multiplier;
      const current = level > 0 ? formatValue("damage_multiplier", multiplier - 1) : "0";
      const next = maxed ? null : formatValue("damage_multiplier", multiplier - 1);
      effectList.appendChild(effectRow(strings.core_effect, current, next));
    } else {
      Object.keys(node.per_level).forEach((key) => {
        const perLevel = node.per_level[key];
        const current = formatValue(key, perLevel * level);
        const next = maxed ? null : formatValue(key, perLevel * (level + 1));
        effectList.appendChild(effectRow(statLabel(key), current, next));
      });
    }
    detailEl.appendChild(effectList);

    if (node.reqs.length) {
      const reqBox = make("div", "tech-req-box");
      reqBox.appendChild(make("span", "tech-section-label", strings.prereq));
      node.reqs.forEach((req) => {
        const reqNode = nodeById.get(req.node);
        const have = levelOf(req.node);
        const ok = have >= req.level;
        const row = make("div", `tech-req${ok ? " is-ok" : " is-missing"}`);
        row.appendChild(make("span", "tech-req-name", reqNode ? reqNode.name : req.node));
        row.appendChild(make("b", "tech-req-value", `${have}/${req.level}`));
        reqBox.appendChild(row);
      });
      detailEl.appendChild(reqBox);
    }

    const action = make("div", "tech-action");
    if (maxed) {
      action.appendChild(make("div", "tech-maxed-badge", strings.maxed));
    } else {
      const price = make("div", `tech-price${poor ? " is-poor" : ""}`);
      price.appendChild(make("span", "tech-price-label", strings.next));
      price.appendChild(make("b", "tech-price-value", `◈ ${cost ?? 0}`));
      const button = make("button", "tech-upgrade-button", strings.upgrade);
      button.type = "button";
      button.disabled = locked || busy;
      if (locked) button.textContent = strings.locked;
      if (poor) button.classList.add("is-poor");
      button.addEventListener("click", () => {
        void requestUpgrade();
      });
      action.append(price, button);
    }
    detailEl.appendChild(action);
  }

  function renderSummary(): void {
    summaryEl.replaceChildren();
    const keys = Object.keys(state.bonuses).filter((key) => Math.abs(state.bonuses[key]) > 1e-9);
    if (!keys.length) {
      summaryEl.appendChild(make("p", "tech-summary-empty", strings.no_bonus));
      return;
    }
    keys.forEach((key) => {
      const cell = make("div", "tech-summary-item");
      cell.appendChild(make("span", "tech-summary-label", statLabel(key)));
      cell.appendChild(make("b", "tech-summary-value", formatValue(key, state.bonuses[key])));
      summaryEl.appendChild(cell);
    });
  }

  function renderAll(): void {
    updateCoins();
    renderLayerSwitch();
    canvasEl.classList.toggle("is-layer-2", activeLayer === 2);
    canvasEl.classList.toggle("is-layer-3", activeLayer === 3);
    renderLinks();
    nodeEl.replaceChildren(...layerNodes(activeLayer).map((node) => buildNode(node)));
    renderDetail();
    renderSummary();
    fitCanvas();
  }

  async function requestUpgrade(): Promise<void> {
    if (busy) return;
    const node = nodeById.get(selectedId);
    if (!node) return;
    if (isMaxed(node)) {
      showToast(strings.maxed_toast, "warning");
      return;
    }
    if (missingReqs(node).length) {
      showToast(strings.locked_toast, "error");
      return;
    }
    const cost = nextCost(node);
    if (cost !== null && !state.infinite_coins && state.coins < cost) {
      showToast(strings.poor, "error");
      return;
    }
    busy = true;
    renderDetail();
    const lockedLayersBefore = layers.filter((layer) => !isLayerUnlocked(layer.id)).map((layer) => layer.id);
    try {
      const response = await fetch("/api/tech/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ node_id: node.id }),
      });
      const data = await response.json() as {
        ok?: boolean;
        reason?: string;
        coins?: number;
        infinite_coins?: boolean;
        levels?: Record<string, number>;
        bonuses?: Record<string, number>;
        level?: number;
      };
      busy = false;
      if (data.levels) state.levels = data.levels;
      if (typeof data.coins === "number") state.coins = data.coins;
      if (typeof data.infinite_coins === "boolean") state.infinite_coins = data.infinite_coins;
      if (data.ok) {
        if (data.bonuses) state.bonuses = data.bonuses;
        lastUpgraded = node.id;
        const newlyUnlocked = lockedLayersBefore.filter((layerId) => isLayerUnlocked(layerId));
        if (newlyUnlocked.length) {
          activeLayer = newlyUnlocked[newlyUnlocked.length - 1];
          selectFirstNode(activeLayer);
        }
        renderAll();
        if (newlyUnlocked.length) {
          const unlockedLayer = layerInfo(newlyUnlocked[newlyUnlocked.length - 1]);
          showToast(
            strings.layer_unlocked.replace("{layer}", unlockedLayer ? unlockedLayer.name : ""),
            "success",
          );
        } else {
          showToast(
            strings.upgrade_ok
              .replace("{name}", node.name)
              .replace("{level}", String(data.level ?? levelOf(node.id))),
            "success",
          );
        }
        window.setTimeout(() => {
          if (lastUpgraded === node.id) lastUpgraded = null;
        }, 700);
      } else {
        renderAll();
        showToast(reasonText(data.reason), "error");
      }
    } catch {
      busy = false;
      renderAll();
      showToast(strings.failed, "error");
    }
  }

  window.addEventListener("resize", fitCanvas);
  renderAll();
})();
