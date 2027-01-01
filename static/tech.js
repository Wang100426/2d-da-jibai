"use strict";
(function () {
    "use strict";
    const state = window.TECH_STATE;
    const strings = window.TECH_STRINGS;
    if (!state || !strings)
        return;
    const canvasWrap = document.querySelector("#tech-canvas-wrap");
    const stage = document.querySelector("#tech-stage");
    const canvas = document.querySelector("#tech-canvas");
    const linkLayer = document.querySelector("#tech-links");
    const nodeLayer = document.querySelector("#tech-nodes");
    const detailPanel = document.querySelector("#tech-detail");
    const summaryPanel = document.querySelector("#tech-summary");
    const toast = document.querySelector("#tech-toast");
    const layerSwitch = document.querySelector("#tech-layer-switch");
    const coinBalances = document.querySelectorAll("[data-coin-balance]");
    if (!stage || !canvas || !linkLayer || !nodeLayer || !detailPanel || !summaryPanel)
        return;
    const stageEl = stage;
    const canvasEl = canvas;
    const linkEl = linkLayer;
    const nodeEl = nodeLayer;
    const detailEl = detailPanel;
    const summaryEl = summaryPanel;
    const layerSwitchEl = layerSwitch;
    const nodeById = new Map(state.nodes.map((node) => [node.id, node]));
    const branchById = new Map(state.branches.map((branch) => [branch.id, branch]));
    const layers = Array.isArray(state.layers) ? state.layers : [];
    let activeLayer = layers.length ? layers[0].id : 1;
    let selectedId = "";
    let busy = false;
    let lastUpgraded = null;
    let toastTimer = 0;
    function layerNodes(layerId) {
        return state.nodes.filter((node) => (node.layer || 1) === layerId);
    }
    function layerInfo(layerId) {
        return layers.find((layer) => layer.id === layerId);
    }
    function isLayerUnlocked(layerId) {
        const layer = layerInfo(layerId);
        if (!layer)
            return layerId === 1;
        if (!layer.unlock)
            return true;
        return levelOf(layer.unlock.node) >= layer.unlock.level;
    }
    function selectFirstNode(layerId) {
        const nodes = layerNodes(layerId);
        selectedId = nodes.length ? nodes[0].id : "";
    }
    selectFirstNode(activeLayer);
    function make(tag, className, text) {
        const element = document.createElement(tag);
        if (className)
            element.className = className;
        if (text !== undefined)
            element.textContent = text;
        return element;
    }
    function trimNumber(value) {
        return (Math.round(value * 100) / 100).toString();
    }
    function formatValue(key, value) {
        const stat = state.stats[key];
        const format = stat ? stat.format : "flat";
        if (Math.abs(value) < 1e-9)
            return "0";
        const sign = value > 0 ? "+" : "−";
        const abs = Math.abs(value);
        if (format === "percent")
            return `${sign}${trimNumber(abs * 100)}%`;
        if (format === "decimal")
            return `${sign}${trimNumber(abs)}`;
        return `${sign}${Math.round(abs)}`;
    }
    function statLabel(key) {
        return state.stats[key]?.label || key;
    }
    function levelOf(nodeId) {
        return state.levels[nodeId] || 0;
    }
    function missingReqs(node) {
        return node.reqs.filter((req) => levelOf(req.node) < req.level);
    }
    function isMaxed(node) {
        return levelOf(node.id) >= node.max_level;
    }
    function nextCost(node) {
        if (isMaxed(node))
            return null;
        const cost = node.costs[levelOf(node.id)];
        return typeof cost === "number" ? cost : null;
    }
    function branchColor(node) {
        return branchById.get(node.branch)?.color || "#49e6e0";
    }
    function showToast(message, type = "success") {
        if (!toast)
            return;
        toast.textContent = message;
        toast.className = `tech-toast is-visible is-${type}`;
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => {
            if (toast)
                toast.className = "tech-toast";
        }, 2400);
    }
    function reasonText(reason) {
        if (reason === "poor")
            return strings.poor;
        if (reason === "locked")
            return strings.locked_toast;
        if (reason === "maxed")
            return strings.maxed_toast;
        return strings.failed;
    }
    function updateCoins() {
        const text = state.infinite_coins ? "∞" : state.coins.toLocaleString();
        coinBalances.forEach((element) => {
            element.textContent = text;
        });
    }
    function fitCanvas() {
        if (!canvasWrap)
            return;
        const rect = canvasWrap.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0)
            return;
        const availableWidth = Math.max(200, rect.width - 24);
        const availableHeight = Math.max(200, rect.height - 24);
        const scale = Math.max(0.62, Math.min(availableWidth / state.canvas.width, availableHeight / state.canvas.height));
        stageEl.style.width = `${Math.round(state.canvas.width * scale)}px`;
        stageEl.style.height = `${Math.round(state.canvas.height * scale)}px`;
        canvasEl.style.transform = `scale(${scale})`;
    }
    function renderLinks() {
        linkEl.replaceChildren();
        const visible = layerNodes(activeLayer);
        const visibleIds = new Set(visible.map((node) => node.id));
        visible.forEach((node) => {
            node.reqs.forEach((req) => {
                const source = nodeById.get(req.node);
                if (!source || !visibleIds.has(source.id))
                    return;
                // 同系 tier1 → tier3 与链式连线完全重合，跳过重复线
                if (node.tier === 3 && source.tier === 1 && source.branch === node.branch)
                    return;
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
    function renderLayerSwitch() {
        if (!layerSwitchEl)
            return;
        layerSwitchEl.replaceChildren();
        layers.forEach((layer) => {
            const unlocked = isLayerUnlocked(layer.id);
            const tab = make("button", "tech-layer-tab");
            tab.type = "button";
            tab.dataset.layer = String(layer.id);
            tab.title = layer.desc || layer.name;
            tab.setAttribute("aria-pressed", String(layer.id === activeLayer));
            if (layer.id === activeLayer)
                tab.classList.add("is-active");
            if (!unlocked)
                tab.classList.add("is-locked");
            if (layer.id > 1)
                tab.classList.add("is-ascendant");
            if (layer.id >= 3)
                tab.classList.add("is-transcendent");
            tab.appendChild(make("span", "tech-layer-label", layer.name));
            if (!unlocked)
                tab.appendChild(make("span", "tech-layer-lock", strings.layer_locked_tab));
            tab.addEventListener("click", () => switchLayer(layer.id));
            layerSwitchEl.appendChild(tab);
        });
    }
    function layerLockedMessage(layerId) {
        const layer = layerInfo(layerId);
        const prereq = layer && layer.unlock ? nodeById.get(layer.unlock.node) : undefined;
        return strings.layer_locked_toast.replace("{node}", prereq ? prereq.name : "");
    }
    function switchLayer(layerId) {
        if (!isLayerUnlocked(layerId)) {
            showToast(layerLockedMessage(layerId), "warning");
            return;
        }
        if (layerId === activeLayer)
            return;
        activeLayer = layerId;
        selectFirstNode(layerId);
        renderAll();
    }
    function buildNode(node) {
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
            if (first)
                button.style.setProperty("--branch", first.color);
            button.style.setProperty("--branch2", (second || first)?.color || branchColor(node));
        }
        if (node.tier === 5)
            button.classList.add("is-core");
        if (locked)
            button.classList.add("is-locked");
        else if (maxed)
            button.classList.add("is-maxed");
        else if (poor)
            button.classList.add("is-poor");
        else
            button.classList.add("is-available");
        if (node.id === selectedId)
            button.classList.add("is-selected");
        if (node.id === lastUpgraded)
            button.classList.add("is-just-upgraded");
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
    function effectRow(label, current, next) {
        const row = make("div", "tech-effect-row");
        row.appendChild(make("span", "tech-effect-name", label));
        row.appendChild(make("span", "tech-effect-current", current));
        if (next !== null) {
            row.appendChild(make("span", "tech-effect-arrow", "→"));
            row.appendChild(make("span", "tech-effect-next", next));
        }
        return row;
    }
    function renderDetail() {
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
                if (!branch)
                    return;
                if (index > 0)
                    chips.appendChild(make("span", "tech-chip-x", "×"));
                const chip = make("span", "tech-branch-chip", branch.name);
                chip.style.setProperty("--chip-color", branch.color);
                chips.appendChild(chip);
            });
        }
        else {
            const branch = branchById.get(node.branch);
            const chip = make("span", "tech-branch-chip", branch ? branch.name : node.branch);
            chip.style.setProperty("--chip-color", branch ? branch.color : "#ffe45c");
            chips.appendChild(chip);
        }
        const tierChip = make("span", "tech-tier-chip", strings.tiers[String(node.tier)] || "");
        head.append(chips, tierChip);
        detailEl.appendChild(head);
        detailEl.appendChild(make("h2", "tech-detail-name", node.name));
        if (node.desc)
            detailEl.appendChild(make("p", "tech-detail-desc", node.desc));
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
        }
        else {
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
        }
        else {
            const price = make("div", `tech-price${poor ? " is-poor" : ""}`);
            price.appendChild(make("span", "tech-price-label", strings.next));
            price.appendChild(make("b", "tech-price-value", `◈ ${cost ?? 0}`));
            const button = make("button", "tech-upgrade-button", strings.upgrade);
            button.type = "button";
            button.disabled = locked || busy;
            if (locked)
                button.textContent = strings.locked;
            if (poor)
                button.classList.add("is-poor");
            button.addEventListener("click", () => {
                void requestUpgrade();
            });
            action.append(price, button);
        }
        detailEl.appendChild(action);
    }
    function renderSummary() {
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
    function renderAll() {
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
    async function requestUpgrade() {
        if (busy)
            return;
        const node = nodeById.get(selectedId);
        if (!node)
            return;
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
            const data = await response.json();
            busy = false;
            if (data.levels)
                state.levels = data.levels;
            if (typeof data.coins === "number")
                state.coins = data.coins;
            if (typeof data.infinite_coins === "boolean")
                state.infinite_coins = data.infinite_coins;
            if (data.ok) {
                if (data.bonuses)
                    state.bonuses = data.bonuses;
                lastUpgraded = node.id;
                const newlyUnlocked = lockedLayersBefore.filter((layerId) => isLayerUnlocked(layerId));
                if (newlyUnlocked.length) {
                    activeLayer = newlyUnlocked[newlyUnlocked.length - 1];
                    selectFirstNode(activeLayer);
                }
                renderAll();
                if (newlyUnlocked.length) {
                    const unlockedLayer = layerInfo(newlyUnlocked[newlyUnlocked.length - 1]);
                    showToast(strings.layer_unlocked.replace("{layer}", unlockedLayer ? unlockedLayer.name : ""), "success");
                }
                else {
                    showToast(strings.upgrade_ok
                        .replace("{name}", node.name)
                        .replace("{level}", String(data.level ?? levelOf(node.id))), "success");
                }
                window.setTimeout(() => {
                    if (lastUpgraded === node.id)
                        lastUpgraded = null;
                }, 700);
            }
            else {
                renderAll();
                showToast(reasonText(data.reason), "error");
            }
        }
        catch {
            busy = false;
            renderAll();
            showToast(strings.failed, "error");
        }
    }
    window.addEventListener("resize", fitCanvas);
    renderAll();
})();
