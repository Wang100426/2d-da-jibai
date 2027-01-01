"use strict";
/**
 * 战斗场地几何：把「这张图多大、玩家从哪出生、有没有建筑/道路、补给在哪」
 * 收敛成一个纯函数，`map.ts` 只做消费。
 *
 * 为什么要单独一份：
 * - 人机对抗与剧情战斗共用 1V1 竞技场（1400×900），但两者是不同入口，
 *   以前靠散落在 `map.ts` 里的 `config.duel ? ... : ...` 判断，容易漏；
 * - 纯函数能在 Node 里直接测，不需要浏览器或 Canvas。
 *
 * 注意：这里只决定**空间与静态物件**。敌人出生点带随机性，仍在 map.ts 里算。
 */
const ARENA_SIZE = { width: 1400, height: 900 };
const ARENA_SPAWN = { x: 430, y: 450 };
const NORMAL_SIZE = { width: 3200, height: 2400 };
/** 竞技场只留两个贴边补给，逼玩家跑位。 */
const ARENA_SUPPLIES = [
    { x: 1120, y: 220, type: "health" },
    { x: 250, y: 680, type: "energy" },
];
const NORMAL_SUPPLIES = [
    { x: 1180, y: 700, type: "health" },
    { x: 2040, y: 1450, type: "energy" },
    { x: 2720, y: 720, type: "health" },
    { x: 1540, y: 1370, type: "energy" },
    { x: 250, y: 1300, type: "health" },
    { x: 2970, y: 1510, type: "energy" },
];
function resolveBattleSpace(input = {}) {
    const arenaMode = Boolean(input.duel || input.arena);
    if (arenaMode) {
        return {
            arenaMode: true,
            width: ARENA_SIZE.width,
            height: ARENA_SIZE.height,
            spawnX: ARENA_SPAWN.x,
            spawnY: ARENA_SPAWN.y,
            // 人机对抗不刷补给；剧情竞技场保留两个，否则多波战斗没有回复手段
            supplies: input.duel ? [] : ARENA_SUPPLIES.map((supply) => ({ ...supply })),
            staticObstacles: false,
            roads: false,
        };
    }
    const theme = input.mapTheme || "city";
    return {
        arenaMode: false,
        width: NORMAL_SIZE.width,
        height: NORMAL_SIZE.height,
        spawnX: theme === "airport" ? 1840 : 1600,
        spawnY: theme === "airport" ? 1300 : 1200,
        supplies: NORMAL_SUPPLIES.map((supply) => ({ ...supply })),
        staticObstacles: true,
        roads: !["airport", "station", "ancient_town", "windy_valley", "neon_beach"].includes(theme),
    };
}
/**
 * 剧情战斗的波次配置：只放**纯数据与纯函数**。
 *
 * 为什么单独一个文件：
 * - `map.ts` 是整页战斗脚本，无法在 Node 里直接跑；把「波次展开 / 敌人数值 /
 *   技能归一化」抽成不依赖 DOM 的纯函数，才能写真正的单测。
 * - 数值只来自 `story_script.py` 的结构化 waves，文案（波次名、技能名）由
 *   `localized_chapter()` 从 `locale/*.json` 合并进来，这里只做兜底。
 *
 * 编译：`tsconfig.json` 把它和 `map.ts` 一起打进 `static/app.js`；
 * `tsconfig.story-wave.json` 单独输出 `build/story_wave.js` 供测试使用。
 */
/** 上限用于挡住手改/脏数据：单波最多 8 只一组、合计 24 只。 */
const STORY_WAVE_LIMITS = {
    maxPerGroup: 8,
    maxUnitsPerWave: 24,
    maxWaves: 12,
    minHp: 30,
    maxHp: 6000,
    minAttack: 3,
    maxAttack: 150,
    minSpeed: 26,
    maxSpeed: 120,
    minCooldown: 2,
    maxCooldown: 60,
    minRadius: 60,
    maxRadius: 420,
    minArmor: 0,
    maxArmor: 0.6,
};
const STORY_ENEMY_BASE = {
    grunt: { hp: 95, speed: 54, attackFactor: 0.75 },
    runner: { hp: 66, speed: 84, attackFactor: 0.6 },
    brute: { hp: 145, speed: 44, attackFactor: 1.0 },
};
function storyClamp(value, fallback, min, max) {
    const number = typeof value === "number" ? value : Number(value);
    const safe = Number.isFinite(number) ? number : fallback;
    return Math.min(max, Math.max(min, safe));
}
/** 没有显式 kind 时按英雄轮廓推断：厚甲近战→重装，远程→杂兵，其余→快速。 */
function storyEnemyKind(spec, hero) {
    if (spec.kind === "grunt" || spec.kind === "runner" || spec.kind === "brute")
        return spec.kind;
    const defense = hero?.defense ?? 0;
    const range = hero?.basic_range ?? 120;
    if (defense >= 80)
        return "brute";
    if (range >= 200)
        return "grunt";
    if (range >= 150)
        return "runner";
    return "brute";
}
/** 敌人面板：基础值 × 波次倍率，并夹在安全范围内。 */
function storyEnemyStats(spec, hero) {
    const kind = storyEnemyKind(spec, hero);
    const base = STORY_ENEMY_BASE[kind];
    const hpScale = storyClamp(spec.hp_scale, 1, 0.2, 8);
    const damageScale = storyClamp(spec.damage_scale, 1, 0.2, 5);
    const speedScale = storyClamp(spec.speed_scale, 1, 0.4, 2.5);
    const basicDamage = storyClamp(hero?.basic_damage, 12, 1, 100);
    return {
        kind,
        hp: Math.round(storyClamp(base.hp * hpScale, base.hp, STORY_WAVE_LIMITS.minHp, STORY_WAVE_LIMITS.maxHp)),
        attack: Math.round(storyClamp(basicDamage * base.attackFactor * damageScale, basicDamage, STORY_WAVE_LIMITS.minAttack, STORY_WAVE_LIMITS.maxAttack)),
        speed: Math.round(storyClamp(base.speed * speedScale, base.speed, STORY_WAVE_LIMITS.minSpeed, STORY_WAVE_LIMITS.maxSpeed)),
        armor: storyClamp(spec.armor, 0, STORY_WAVE_LIMITS.minArmor, STORY_WAVE_LIMITS.maxArmor),
    };
}
/**
 * 把一波里的「英雄 ×N」展开成逐只的生成队列。
 * 非法条目直接跳过，不抛错：剧情配置写错不该让整场战斗白屏。
 */
function expandStoryWave(wave) {
    const queue = [];
    const enemies = Array.isArray(wave?.enemies) ? wave.enemies : [];
    enemies.forEach((spec) => {
        if (!spec || typeof spec.hero !== "string" || !spec.hero)
            return;
        const count = Math.round(storyClamp(spec.count, 1, 1, STORY_WAVE_LIMITS.maxPerGroup));
        for (let i = 0; i < count; i += 1) {
            if (queue.length >= STORY_WAVE_LIMITS.maxUnitsPerWave)
                return;
            queue.push({ ...spec, count: 1 });
        }
    });
    return queue;
}
/** 实际生效的波次数：以真实波次为准，声明值只作为无波次配置时的兜底。 */
function storyWaveTarget(waves, declared) {
    const list = Array.isArray(waves) ? waves.filter((wave) => Array.isArray(wave?.enemies)) : [];
    if (list.length > 0)
        return Math.min(list.length, STORY_WAVE_LIMITS.maxWaves);
    return Math.max(1, Math.min(STORY_WAVE_LIMITS.maxWaves, Math.round(storyClamp(declared, 1, 1, 99))));
}
/** 取第 index 波（1 起），越界时回落到最后一波。 */
function storyWaveAt(waves, index) {
    if (!Array.isArray(waves) || waves.length === 0)
        return null;
    const position = Math.min(waves.length, Math.max(1, Math.round(index))) - 1;
    return waves[position] || null;
}
/** 技能归一化：缺省值、负值、离谱数值都在这里被夹住。 */
function normalizeStorySkill(skill) {
    return {
        name: typeof skill?.name === "string" && skill.name ? skill.name : "",
        damage: Math.round(storyClamp(skill?.damage, 0, 0, 200)),
        cooldown: storyClamp(skill?.cooldown, 8, STORY_WAVE_LIMITS.minCooldown, STORY_WAVE_LIMITS.maxCooldown),
        radius: storyClamp(skill?.radius, 150, STORY_WAVE_LIMITS.minRadius, STORY_WAVE_LIMITS.maxRadius),
        effect: typeof skill?.effect === "string" ? skill.effect : "",
        effectTurns: storyClamp(skill?.effect_turns, 0, 0, 10),
    };
}
/** 第 index 只敌人拿到的技能（多技能时轮转）。 */
function storySkillFor(wave, index) {
    const skills = Array.isArray(wave?.skills) ? wave.skills.filter(Boolean) : [];
    if (skills.length === 0)
        return null;
    return skills[Math.abs(Math.round(index)) % skills.length] || null;
}
/** 场地的周期伤害配置；缺字段或数值非法视为没有场地效果。 */
function normalizeStoryHazard(hazard) {
    if (!hazard)
        return null;
    const interval = storyClamp(hazard.interval, 0, 0, 120);
    const damage = storyClamp(hazard.damage, 0, 0, 200);
    if (interval <= 0 || damage <= 0)
        return null;
    return {
        interval,
        damage: Math.round(damage),
        effect: typeof hazard.effect === "string" ? hazard.effect : "",
        effect_turns: storyClamp(hazard.effect_turns, 0, 0, 10),
    };
}
/**
 * 飞索超人的空间判定：把「建筑顶部在哪」「飞索射线会打中什么」收敛成纯函数，
 * `map.ts` 只做消费和状态推进。
 *
 * 为什么要单独一份：
 * - 「站在建筑上方」需要一套独立的坐标语义（屋顶平台 = 建筑矩形覆盖的区域），
 *   和地面碰撞（`blockedByRects` 用圆心距离）是两套逻辑，混在一起容易算错；
 * - 纯函数能在 Node 里直接测，不用浏览器或 Canvas。
 *
 * 坐标系说明：地图是俯视 2D。建筑是矩形 `(x, y, w, h)`，
 * 「建筑上方」= 玩家脚部落在建筑矩形覆盖的屋顶区域内。
 */
/** 地图尺寸，与 `battle_space.ts` 的 NORMAL_SIZE 保持一致。 */
const MAP_WIDTH = 3200;
const MAP_HEIGHT = 2400;
/** 射线与矩形（建筑）相交：返回进入点，用于判断「先打到建筑还是先打到敌人」。 */
function rayRectEntry(originX, originY, dirX, dirY, rect) {
    // 用 slab 法求射线与矩形的最近交点参数 t（0 表示起点在矩形内）。
    let tMin = 0;
    let tMax = Number.POSITIVE_INFINITY;
    const axes = [
        [originX, dirX, rect.x, rect.x + rect.w],
        [originY, dirY, rect.y, rect.y + rect.h],
    ];
    for (const [origin, dir, min, max] of axes) {
        if (Math.abs(dir) < 1e-9) {
            // 与该轴平行：起点必须已经在范围内，否则不相交。
            if (origin < min || origin > max)
                return undefined;
            continue;
        }
        let t1 = (min - origin) / dir;
        let t2 = (max - origin) / dir;
        if (t1 > t2)
            [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax)
            return undefined;
    }
    if (tMax < 0)
        return undefined;
    return tMin;
}
/** 射线与圆的最近交点距离（未命中返回 undefined）。 */
function rayCircleEntry(originX, originY, dirX, dirY, target) {
    const toX = target.x - originX;
    const toY = target.y - originY;
    const projection = toX * dirX + toY * dirY;
    // 目标在射线反方向 —— 不命中。
    if (projection < 0)
        return undefined;
    const perpendicularSq = toX * toX + toY * toY - projection * projection;
    const radiusSq = target.radius * target.radius;
    if (perpendicularSq > radiusSq)
        return undefined;
    const half = Math.sqrt(Math.max(0, radiusSq - perpendicularSq));
    const entry = Math.max(0, projection - half);
    return entry;
}
/**
 * 沿方向发射飞索，返回最先命中的目标。
 *
 * @param onlyStructure 3 阶：只锁定建筑与地图边缘，穿透敌人。
 */
function castGrappleRay(originX, originY, dirX, dirY, range, obstacles, targets, onlyStructure = false, mapWidth = MAP_WIDTH, mapHeight = MAP_HEIGHT) {
    const length = Math.hypot(dirX, dirY);
    if (!length)
        return undefined;
    const unitX = dirX / length;
    const unitY = dirY / length;
    let best;
    // 建筑：取进入点最近的矩形。
    obstacles.forEach((obstacle) => {
        const entry = rayRectEntry(originX, originY, unitX, unitY, obstacle);
        if (entry === undefined || entry > range)
            return;
        if (best && best.distance <= entry)
            return;
        best = {
            kind: "building",
            x: originX + unitX * entry,
            y: originY + unitY * entry,
            obstacle: { x: obstacle.x, y: obstacle.y, w: obstacle.w, h: obstacle.h },
            distance: entry,
        };
    });
    // 敌方英雄：取进入点最近的圆。
    if (!onlyStructure) {
        targets.forEach((target) => {
            const entry = rayCircleEntry(originX, originY, unitX, unitY, target);
            if (entry === undefined || entry > range)
                return;
            if (best && best.distance <= entry)
                return;
            best = {
                kind: "enemy",
                x: target.x,
                y: target.y,
                targetId: target.id,
                distance: entry,
            };
        });
    }
    // 地图边缘：与命中物的距离比较，取先到者。
    //
    // 注意要算「射线真正撞到边界」的距离，而不是「到某条边界线的垂距」：
    // 起点贴边时垂距会是 0（把建筑命中吃掉），而斜射时先撞到的是
    // 四条边里最近的那条。所以这里对四条边分别求交，再取最小。
    //
    // 每条边只考虑射线「朝它去」的方向：朝右射时左边界在身后，不算命中；
    // 但起点正好贴着左边界且朝外射时，仍然算命中（距离 0）。
    let edgeDistance = Number.POSITIVE_INFINITY;
    const edges = [
        // [起点轴值, 方向, 边界值, 是否竖直边, 允许的射线方向符号]
        [originX, unitX, 0, false, -1],
        [originX, unitX, mapWidth, false, 1],
        [originY, unitY, 0, true, -1],
        [originY, unitY, mapHeight, true, 1],
    ];
    edges.forEach(([origin, dir, boundary, isVertical, allowedSign]) => {
        if (Math.abs(dir) < 1e-9)
            return;
        // 射线必须朝着这条边去，否则它在射线身后。
        if (Math.sign(dir) !== allowedSign)
            return;
        const distance = (boundary - origin) / dir;
        // distance == 0 表示起点本来就贴在这条边界上且朝外射 —— 算命中边缘。
        if (distance < -1e-9)
            return;
        // 斜射时还要确认交点落在那条边的有效范围内，否则会算出边界外的点。
        if (isVertical) {
            const cross = originY + unitY * distance;
            if (cross < -1e-9 || cross > mapHeight + 1e-9)
                return;
        }
        else {
            const cross = originX + unitX * distance;
            if (cross < -1e-9 || cross > mapWidth + 1e-9)
                return;
        }
        edgeDistance = Math.min(edgeDistance, Math.max(0, distance));
    });
    if (edgeDistance <= range) {
        if (!best || edgeDistance < best.distance) {
            best = {
                kind: "edge",
                x: originX + unitX * edgeDistance,
                y: originY + unitY * edgeDistance,
                distance: edgeDistance,
            };
        }
    }
    return best;
}
/**
 * Keep ground hooks from ending inside a building or beyond the map boundary.
 * Rooftop transfers still use the building hit point and are clamped to the roof
 * by the battle state machine.
 */
function resolveGrappleLanding(originX, originY, hit, playerRadius, mapWidth = MAP_WIDTH, mapHeight = MAP_HEIGHT) {
    let x = hit.x;
    let y = hit.y;
    if (hit.kind === "building" && hit.obstacle) {
        const distance = Math.hypot(x - originX, y - originY) || 1;
        const inset = playerRadius + 2;
        x -= (x - originX) / distance * inset;
        y -= (y - originY) / distance * inset;
    }
    return {
        x: Math.max(playerRadius + 2, Math.min(mapWidth - playerRadius - 2, x)),
        y: Math.max(playerRadius + 2, Math.min(mapHeight - playerRadius - 2, y)),
    };
}
/**
 * 找到玩家脚下的建筑屋顶（用于判定「是否站在建筑上方」）。
 *
 * 判定条件：建筑矩形覆盖玩家脚部位置；容差用于允许落点轻微越过边缘。
 */
function findRooftopUnder(x, footY, obstacles, tolerance = 6) {
    let best;
    let bestDistance = Number.POSITIVE_INFINITY;
    obstacles.forEach((obstacle) => {
        if (obstacle.type !== "building")
            return;
        if (x < obstacle.x - 2 || x > obstacle.x + obstacle.w + 2)
            return;
        const distance = Math.max(obstacle.y - footY, footY - (obstacle.y + obstacle.h), 0);
        if (distance > tolerance)
            return;
        if (distance < bestDistance) {
            bestDistance = distance;
            best = { x: obstacle.x, y: obstacle.y, w: obstacle.w, h: obstacle.h };
        }
    });
    return best;
}
/** 被动的每层时间：每 2 秒 +1 层。 */
const STACK_INTERVAL = 2;
/** 回到地面后保留层数的宽限期：3 秒。 */
const GROUND_GRACE = 3;
/**
 * 推进飞索超人的被动（一帧）。
 *
 * 规则：
 * - 在建筑上时每 2 秒 +1 层（无上限）；
 * - 回到地面时保留层数 3 秒，期间回到建筑上会**保留一半层数**；
 * - 在建筑之间跳跃（不落地）层数不变 —— 所以只有「真正落到地面」才扣层数。
 */
function advanceGrapplePassive(state, dt, onRooftop) {
    let stacksChanged = false;
    let halved = false;
    // 从建筑落到地面：启动宽限期（层数保留 3 秒）。
    if (state.onRooftop && !onRooftop) {
        state.groundGrace = GROUND_GRACE;
    }
    if (onRooftop) {
        // 从地面回到建筑：按规则保留一半层数。
        if (state.groundGrace > 0) {
            state.stacks = Math.floor(state.stacks / 2);
            state.groundGrace = 0;
            halved = true;
            stacksChanged = true;
        }
        state.stackTimer += dt;
        while (state.stackTimer >= STACK_INTERVAL) {
            state.stackTimer -= STACK_INTERVAL;
            state.stacks += 1;
            stacksChanged = true;
        }
    }
    else if (state.stacks > 0) {
        // 回到地面：宽限期内层数保留，超时清空。
        if (state.groundGrace > 0) {
            state.groundGrace = Math.max(0, state.groundGrace - dt);
            if (state.groundGrace <= 0) {
                state.stacks = 0;
                state.stackTimer = 0;
                stacksChanged = true;
            }
        }
    }
    state.onRooftop = onRooftop;
    return { stacksChanged, halved };
}
/** 能量恢复速度倍率：每层 +10%。 */
function grappleEnergyRegenScale(stacks) {
    if (stacks <= 0)
        return 1;
    return 1 + stacks * 0.1;
}
/**
 * 飞索·移的充能推进（一帧）。
 *
 * @param charges 当前充能次数（会被就地修改）。
 */
function advanceGrappleCharges(charges, timer, dt, maxCharges, rechargeSeconds) {
    if (charges >= maxCharges)
        return { charges, timer: 0 };
    const nextTimer = timer + dt;
    if (nextTimer >= rechargeSeconds) {
        return { charges: Math.min(maxCharges, charges + 1), timer: nextTimer - rechargeSeconds };
    }
    return { charges, timer: nextTimer };
}
/**
 * 把点夹到建筑边缘（用于「在建筑上就拉到建筑边缘」）。
 *
 * 边缘 = 屋顶矩形的四条边里离给定点最近的那条；返回落在边上的点。
 *
 * 距离必须是「点到**边段**」的真实距离（含沿边方向的偏移），
 * 只算垂距会让矩形外侧的角点判错边，夹出来的位置也是错的。
 */
function clampToBuildingEdge(pointX, pointY, rect) {
    /** 点到轴对齐线段的最短距离，以及线段上最近的那个点。 */
    const nearestOnSegment = (fixed, isVertical, segmentStart, segmentEnd) => {
        if (isVertical) {
            // 竖直边：x 固定，y 在 [segmentStart, segmentEnd] 内
            const y = Math.max(segmentStart, Math.min(pointY, segmentEnd));
            return { d: Math.hypot(pointX - fixed, pointY - y), x: fixed, y };
        }
        // 水平边：y 固定，x 在 [segmentStart, segmentEnd] 内
        const x = Math.max(segmentStart, Math.min(pointX, segmentEnd));
        return { d: Math.hypot(pointX - x, pointY - fixed), x, y: fixed };
    };
    const candidates = [
        nearestOnSegment(rect.y, false, rect.x, rect.x + rect.w),
        nearestOnSegment(rect.y + rect.h, false, rect.x, rect.x + rect.w),
        nearestOnSegment(rect.x, true, rect.y, rect.y + rect.h),
        nearestOnSegment(rect.x + rect.w, true, rect.y, rect.y + rect.h),
    ];
    candidates.sort((left, right) => left.d - right.d);
    return { x: candidates[0].x, y: candidates[0].y };
}
/**
 * 静态建筑/路障的随机布局：把「建筑不能压道路、不能压出生点、不能互相重叠」
 * 收敛成纯函数，`map.ts` 只负责传入主题配置和消费结果。
 *
 * 为什么要单独一份：
 * - 2.8.2 之前的 fallback 从 (70,70) 全栅格扫描起步，多个找不到位置的建筑
 *   会被塞进同一个左上角格子并互相重叠 —— 必须能在 Node 里直接测这种几何问题；
 * - 随机源可注入，测试里用固定 seed 就能复现任意一次布局。
 *
 * 判定顺序（每个建筑独立）：
 * 1. 48 次随机抖动：在设计位置附近找第一个安全点；
 * 2. 从设计位置向外的螺旋网格搜索：找离设计位置最近的安全点；
 * 3. 保底回退设计坐标：最差也只是压到路/出生点，绝不堆叠到左上角。
 */
/** 地图边缘留白，与旧逻辑一致。 */
const OBSTACLE_LAYOUT_MARGIN = 70;
/** 建筑之间的最小缝隙，避免贴边看起来像堆叠。 */
const OBSTACLE_LAYOUT_GAP = 16;
/** 螺旋搜索的网格步长。 */
const OBSTACLE_LAYOUT_STEP = 60;
/** 默认出生点保护区域（出生点 (1600,1200) 周围 ±60）。 */
const DEFAULT_SPAWN_RECT = { x: 1570, y: 1170, w: 60, h: 60 };
function obstacleRectsOverlap(a, b, gap = 0) {
    return a.x - gap < b.x + b.w
        && a.x + a.w + gap > b.x
        && a.y - gap < b.y + b.h
        && a.y + a.h + gap > b.y;
}
function clampLayout(value, low, high) {
    return Math.max(low, Math.min(high, value));
}
/**
 * 从设计位置向外按正方形环搜索最近的安全点。
 * 这样建筑会留在它原本被设计的区域，而不是全跑到地图左上角。
 */
function searchNearDesign(item, config, minX, minY, maxX, maxY, isSafe) {
    const baseX = clampLayout(item.x, minX, maxX);
    const baseY = clampLayout(item.y, minY, maxY);
    const maxRing = Math.ceil(Math.max(config.width, config.height) / OBSTACLE_LAYOUT_STEP);
    for (let ring = 0; ring <= maxRing; ring += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
            for (let dy = -ring; dy <= ring; dy += 1) {
                // 只走当前正方形环的边，避免重复扫描内圈
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring)
                    continue;
                const x = clampLayout(baseX + dx * OBSTACLE_LAYOUT_STEP, minX, maxX);
                const y = clampLayout(baseY + dy * OBSTACLE_LAYOUT_STEP, minY, maxY);
                if (isSafe(x, y))
                    return { x, y };
            }
        }
    }
    return undefined;
}
/**
 * 给一组建筑/路障计算随机布局。返回新数组，不修改入参。
 */
function randomizeObstacleLayout(source, config) {
    const random = config.random || Math.random;
    const spawnRect = config.spawnRect || DEFAULT_SPAWN_RECT;
    const layout = [];
    source.forEach((item) => {
        // 机场布局是围绕跑道手工调过的，抖动会重新侵占跑道，原样保留。
        if (config.mapTheme === "airport") {
            layout.push({ ...item });
            return;
        }
        const jitter = item.type === "building" ? 76 : 48;
        const minX = OBSTACLE_LAYOUT_MARGIN;
        const minY = OBSTACLE_LAYOUT_MARGIN;
        const maxX = Math.max(minX, config.width - item.w - OBSTACLE_LAYOUT_MARGIN);
        const maxY = Math.max(minY, config.height - item.h - OBSTACLE_LAYOUT_MARGIN);
        // 硬约束：不压出生点、不和已放好的建筑重叠。任何情况下都不能破。
        const isHardSafe = (x, y) => {
            const rect = { x, y, w: item.w, h: item.h };
            if (obstacleRectsOverlap(rect, spawnRect))
                return false;
            return !layout.some((placed) => obstacleRectsOverlap(rect, placed, OBSTACLE_LAYOUT_GAP));
        };
        // 软约束：建筑尽量不压道路。路障本来就是摆在路上的，不检查。
        // 医院地图的道路把地图切成窄条，680×350 的大建筑在净空里放不下，
        // 若把「不压路」当硬约束会逼它回退堆叠——所以找不到位置时只放宽这一条。
        const isStrictSafe = (x, y) => {
            if (!isHardSafe(x, y))
                return false;
            if (item.type !== "building")
                return true;
            return !config.roads.some((road) => obstacleRectsOverlap({ x, y, w: item.w, h: item.h }, road));
        };
        let position;
        for (let attempt = 0; attempt < 48; attempt += 1) {
            const x = clampLayout(item.x + (random() * 2 - 1) * jitter, minX, maxX);
            const y = clampLayout(item.y + (random() * 2 - 1) * jitter, minY, maxY);
            if (isStrictSafe(x, y)) {
                position = { x, y };
                break;
            }
        }
        if (!position) {
            position = searchNearDesign(item, config, minX, minY, maxX, maxY, isStrictSafe);
        }
        if (!position) {
            position = searchNearDesign(item, config, minX, minY, maxX, maxY, isHardSafe);
        }
        // 保底：留在设计位置。最差压到道路，但绝不和别的建筑叠在左上角。
        const finalX = position ? position.x : clampLayout(item.x, minX, maxX);
        const finalY = position ? position.y : clampLayout(item.y, minY, maxY);
        layout.push({ ...item, x: finalX, y: finalY });
    });
    return layout;
}
function requireElement(selector) {
    const element = document.querySelector(selector);
    if (!element)
        throw new Error(`Required map element was not found: ${selector}`);
    return element;
}
function requireContext(canvas) {
    const context = canvas.getContext("2d");
    if (!context)
        throw new Error(`Unable to create 2D canvas context: ${canvas.id}`);
    return context;
}
function getMapConfig() {
    const mapConfig = window.MAP_CONFIG;
    if (!mapConfig)
        throw new Error("Map configuration was not provided by the Flask page.");
    return mapConfig;
}
const world = requireElement("#world");
let context = requireContext(world);
const minimap = requireElement("#minimap");
const miniContext = requireContext(minimap);
const config = getMapConfig();
/** 技能数值初始快照：测试钩子 resetAll 用它还原升阶/小升级对 skill 的就地修改。 */
const baseSkillNumbers = new Map(config.skills.map((skill) => [
    skill.id,
    Object.fromEntries(Object.entries(skill).filter(([, value]) => typeof value === "number")),
]));
const locale = config.locale;
const onlineDuel = config.multiplayer?.mode === "duel";
const trainingMode = config.training === true;
const duelArena = config.duel || onlineDuel;
const storyBattle = window.STORY_BATTLE || null;
/** 剧情波次：非空时整场战斗按剧本刷怪，不再走肉鸽随机。 */
const storyWaves = storyBattle && Array.isArray(storyBattle.waves) ? storyBattle.waves : [];
const storyBattleTarget = storyBattle ? storyWaveTarget(storyWaves, storyBattle.target_waves) : 0;
let storyBattleDone = false;
/** 源语言是中文（zh）；en / ja 等目标语言都需要跑 patterns + phrases 片段替换。 */
const translateByPattern = locale.code !== "zh";
const tx = (source) => localizeBattleText(source);
/**
 * 参数化文案。key 指向 battle.templates，参数按 {name} 占位符替换。
 * 旧的片段替换（phrases/messages）无法处理带数字的整句，会产出
 * “受到damage降低”这类中英混排，因此战斗提示一律走模板。
 */
function t(key, params = {}) {
    const template = locale.battle.templates[key] || locale.battle.messages[key] || key;
    return template.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match);
}
/**
 * 片段替换必须“长键优先”：服务端 tojson 会按键名排序，若短键先跑，
 * 会把 “眩晕中无法行动” 提前拆成 “眩晕”+“中无法行动” 而漏译整句。
 * phrases 与 messages 合并成同一轮，整句优先于片段（否则 “小强化” 会先
 * 把 “…一项小强化。” 拆散，导致整句规则再也匹配不到）。
 */
const byLengthDesc = (a, b) => b[0].length - a[0].length;
const battleFragmentEntries = (translateByPattern
    ? [...Object.entries(locale.battle.phrases), ...Object.entries(locale.battle.messages)]
    : Object.entries(locale.battle.messages)).sort(byLengthDesc);
function localizeBattleText(value) {
    let text = value;
    if (translateByPattern) {
        for (const [pattern, replacement] of locale.battle.patterns) {
            text = text.replace(new RegExp(pattern), replacement);
        }
    }
    for (const [source, translation] of battleFragmentEntries) {
        text = text.replaceAll(source, translation);
    }
    return text;
}
const colors = {};
config.roster.forEach((hero) => { colors[hero.accent] = hero.palette; });
const rosterById = new Map(config.roster.map((hero) => [hero.id, hero]));
const WEAPON_TYPE_FALLBACK = ["MS", "PL", "CW", "SP", "LD", "TC"];
/** 后端下发权威表；旧版单目标配置也兼容，但新表每系克 2 / 被克 2 / 相生 1。 */
const WEAPON_RELATIONS_FALLBACK = {
    MS: { generates: ["SP"], beats: ["PL", "LD"] },
    PL: { generates: ["LD"], beats: ["CW", "SP"] },
    CW: { generates: ["TC"], beats: ["MS", "LD"] },
    SP: { generates: ["MS"], beats: ["CW", "TC"] },
    LD: { generates: ["PL"], beats: ["SP", "TC"] },
    TC: { generates: ["CW"], beats: ["MS", "PL"] },
};
function relationTargets(value) {
    if (!value)
        return [];
    return Array.isArray(value) ? value : [value];
}
const WEAPON_MULTIPLIER = {
    advantage: 1.25,
    resisted: 0.8,
    generated: 1.1,
    neutral: 1,
};
let playerWeaponType = config.weaponType || rosterById.get(config.heroId)?.weaponType || "MS";
let weaponFxCooldown = 0;
/** 测试钩子：固定型号序列，避免随机断言偶发红。 */
let weaponTypeSequence;
let weaponTypeSequenceIndex = 0;
/* 击败技运行时状态。 */
const finisherConfig = config.finisherId ? config.finisher : undefined;
let finisherCooldown = 0;
let adrenalineRemaining = 0;
let adrenalineBank = 0;
function weaponRelationMap() {
    return config.weaponRelations || WEAPON_RELATIONS_FALLBACK;
}
function rollWeaponType() {
    if (weaponTypeSequence?.length) {
        const type = weaponTypeSequence[weaponTypeSequenceIndex % weaponTypeSequence.length];
        weaponTypeSequenceIndex += 1;
        return type;
    }
    const pool = config.weaponTypes || [];
    if (!pool.length)
        return undefined;
    return pool[Math.floor(Math.random() * pool.length)];
}
function weaponMatch(attacker, defender) {
    const relations = weaponRelationMap();
    const from = attacker && relations[attacker] ? attacker : "";
    const to = defender && relations[defender] ? defender : "";
    if (!from || !to)
        return { multiplier: 1, relation: "neutral" };
    if (relationTargets(relations[from].beats).includes(to)) {
        return { multiplier: WEAPON_MULTIPLIER.advantage, relation: "advantage" };
    }
    if (relationTargets(relations[to].beats).includes(from)) {
        return { multiplier: WEAPON_MULTIPLIER.resisted, relation: "resisted" };
    }
    if (relationTargets(relations[from].generates).includes(to) ||
        relationTargets(relations[to].generates).includes(from)) {
        return { multiplier: WEAPON_MULTIPLIER.generated, relation: "generated" };
    }
    return { multiplier: 1, relation: "neutral" };
}
function showWeaponFx(relation, x, y) {
    if (relation === "neutral" || weaponFxCooldown > 0)
        return;
    const keys = {
        advantage: "float.weapon_advantage",
        resisted: "float.weapon_resisted",
        generated: "float.weapon_generated",
    };
    const colors = {
        advantage: "#ffd166",
        resisted: "#8c9aff",
        generated: "#8bd450",
    };
    const key = keys[relation];
    addFloatingText(x, y, t(key), colors[relation]);
    weaponFxCooldown = 0.35;
}
const heroCombat = rosterById.get(config.heroId)?.combat || config.roster[0].combat;
const heroColors = rosterById.get(config.heroId)?.palette || colors[config.accent] || colors.pink;
function rosterPalette(heroId) {
    return rosterById.get(heroId)?.palette || heroColors;
}
function rosterCombat(heroId) {
    return rosterById.get(heroId)?.combat || heroCombat;
}
const mapTheme = config.mapTheme;
/** 1V1 竞技场：人机对抗与剧情战斗共用的小地图（只有配色沿用 city）。 */
const arena = Boolean(config.arena);
/**
 * 局域网联机目前只有协作肉鸽，`remotePlayers` 里全是队友。
 * 队友之间不结算伤害：所有 PvP 目标收集与攻击上报都走这个开关。
 * （人机对抗的对手是本地 AI，不经过 remotePlayers。）
 */
const friendlyFire = onlineDuel;
/** 地图尺寸 / 出生点 / 补给 / 静态物件全部由纯函数决定，方便单测。 */
const battleSpace = resolveBattleSpace({ duel: duelArena, arena, mapTheme });
const map = { width: battleSpace.width, height: battleSpace.height };
// Keep static geometry off the per-frame path; actors and map events remain dynamic.
let staticMapLayer;
const techBonuses = config.techBonuses || {};
/**
 * 「无敌」剩余时间（秒）。0 表示没有无敌。
 *
 * 无敌是一个**正面状态**，所以和眩晕、减速这些负面状态一样放在
 * `statusEffects` 里 —— 这样它能自动出现在角色周围的倒计时环上，
 * 不需要单独画一层特效。
 */
let invulnerableTimer = 0;
const player = {
    x: config.multiplayer?.x ?? battleSpace.spawnX,
    y: config.multiplayer?.y ?? battleSpace.spawnY,
    radius: 19,
    speed: heroCombat.speed + (techBonuses.speed || 0),
    /** 无敌状态：读写统一走 `invulnerableTimer`，保证状态环能同步显示。 */
    get invulnerable() {
        return invulnerableTimer > 0;
    },
    set invulnerable(value) {
        if (value) {
            // 没有明确时长时给一个短窗口，保证状态环至少亮一下。
            if (invulnerableTimer <= 0)
                invulnerableTimer = 0.35;
        }
        else {
            invulnerableTimer = 0;
        }
    },
};
const MOVE_ACCELERATION = 920;
const MOVE_BRAKING = 1380;
const CAMERA_SMOOTHING = 10;
const CAMERA_LOOK_AHEAD = 0.12;
const movementVelocity = { x: 0, y: 0 };
let attackMotionRemaining = 0;
let skillMotionRemaining = 0;
let damageFlashRemaining = 0;
let attackMotionAngle = 0;
let skillMotionAngle = 0;
function clampCameraOffset(position, viewport, mapSize) {
    return Math.max(0, Math.min(mapSize - viewport, position - viewport / 2));
}
const camera = {
    x: clampCameraOffset(player.x, window.innerWidth, map.width),
    y: clampCameraOffset(player.y, window.innerHeight, map.height),
};
const facing = { x: 1, y: 0 };
const playerState = {
    hp: config.multiplayer?.hp ?? 100 + (techBonuses.max_hp || 0),
    maxHp: config.multiplayer?.max_hp ?? 100 + (techBonuses.max_hp || 0),
    shield: config.multiplayer?.shield ?? 0,
    energy: config.multiplayer?.energy ?? 100 + (techBonuses.max_energy || 0),
    maxEnergy: config.multiplayer?.max_energy ?? 100 + (techBonuses.max_energy || 0),
    damageMultiplier: 1 + (techBonuses.damage_multiplier || 0),
    attackSpeed: 2 + (techBonuses.attack_speed || 0),
    damageReduction: Math.min(0.6, config.defense / 250 + (techBonuses.damage_reduction || 0)),
    energyRegen: 1.5 + (techBonuses.energy_regen || 0),
    cooldownReduction: techBonuses.cooldown_reduction || 0,
    lifesteal: techBonuses.lifesteal || 0,
    dodgeChance: techBonuses.dodge_chance || 0,
    thornDamageMultiplier: 0.45,
    thornReturnDamage: 12,
    /** 被动累计的普攻范围加成（luna 每次击杀 +5，无上限）。 */
    passiveRangeBonus: 0,
    /** 科技树提供的攻击加成，加到普攻基础伤害上（字段名沿用旧名，避免大面积重命名）。 */
    equipmentAttackBonus: techBonuses.attack || 0,
    /** 波次强化卡与科技树：暴击率与暴击倍率。 */
    critChance: techBonuses.crit_chance || 0,
    critMultiplier: 2,
};
const heroPassive = rosterById.get(config.heroId)?.passive || {
    id: "none",
    name: "",
    description: "",
};
/** 被动的逐级触发计数。 */
const passiveState = {
    kills: 0,
    basicAttacks: 0,
    frenzyKills: 0,
    minionKills: 0,
    /** 达到被动阈值时授予的强化窗口，下一次对应技能会获得额外效果。 */
    burstReady: false,
    /** 弦音不绝：十面埋伏每次额外召唤的小兵数量，可叠加。 */
    minionBonus: 0,
    /** 超频协议：永久层数，每击杀 20 次 +1，每次施放都生效。 */
    techBonus: 0,
};
/** 超频协议当前层数；非科技男或未配置时为 0。 */
function techStacks() {
    return heroPassive.threshold_effect === "tech_stack" ? passiveState.techBonus : 0;
}
function passiveUncapped(stat) {
    return (heroPassive.uncapped || []).includes(stat);
}
/**
 * 被动配置里的属性名 → playerState 字段名。
 * 配置用 snake_case（与 app.py 的 HEROES 保持一致），运行时字段是 camelCase，
 * 这里显式映射，避免两边命名漂移导致加成写到不存在的字段上。
 */
/* WB3:capconst */
const LIFESTEAL_BASE_CAP = 0.6;
/** 卡牌可动态抬高吸血上限（血月死神·嗜血 → 700%）。 */
let lifestealCapOverride;
const PASSIVE_STAT_FIELDS = {
    attack_speed: "attackSpeed",
    lifesteal: "lifesteal",
    basic_range: "basicRange",
    damage: "damageBonus",
    dodge: "dodgeChance",
    max_hp: "maxHp",
    /* WB3:maxhp */
};
function addPassiveStat(stat, amount) {
    if (stat === "basic_range") {
        playerState.passiveRangeBonus += amount;
        return;
    }
    // 血月死神：永久最大生命值不设上限，并同步补充等量当前生命。
    if (stat === "max_hp") {
        const grown = amount * maxHpGrowthMultiplier;
        playerState.maxHp += grown;
        if (amount > 0)
            playerState.hp = Math.min(playerState.maxHp, playerState.hp + grown);
        return;
    }
    const field = PASSIVE_STAT_FIELDS[stat];
    if (!field)
        return;
    const mutable = playerState;
    // 吸血成长必须受上限约束：此前这里裸加，击杀 100 次就 200% 吸血。
    if (stat === "lifesteal") {
        mutable[field] = Math.min(getLifestealCap(), (mutable[field] || 0) + amount);
        return;
    }
    mutable[field] = (mutable[field] || 0) + amount;
}
// 篮球少年：弹夹系统必须在被动初始化前声明
let bballMagazine = 10;
let bballMagazineMax = 10;
let bballReloadTimer = 0;
let bballInfiniteAmmo = false;
let bballShooterTimer = 0;
let bballShooterFireRate = 5;
let bballIgnoreRange = false;
// 苔藓守卫的初始吸血等开局即生效的被动数值
// 必须放在 PASSIVE_STAT_FIELDS / addPassiveStat 之后，否则 const 处于
// 暂时性死区（TDZ），moss 这类带 init 被动的英雄会在加载时就抛错。
Object.entries(heroPassive.init || {}).forEach(([stat, amount]) => {
    addPassiveStat(stat, amount);
});
// 篮球少年：根据被动初始化弹夹容量
if (heroPassive.id === "bball_magazine") {
    bballMagazineMax = heroPassive.magazine_size || 10;
    bballMagazine = bballMagazineMax;
}
let empoweredAttack = false;
/** 电音人强化普攻：本次普攻的技能实例编号，用于被动层数去重。 */
let empoweredCastId = 0;
/** 该次强化普攻是否计入被动层数（3 阶开启）。 */
let empoweredCountsAsSkill = false;
/** 该次强化普攻附加的狂舞时长。 */
let empoweredFrenzyTurns = 0;
/* ---------- 江湖客（jianghu） ---------- */
let jianghuDashSerial = 0;
/** 侠客行：进行中的位移链。 */
let jianghuDash;
/** 剑雨：飞行中与落地后仍在结算的剑气波。 */
let jianghuRains = [];
let jianghuRainSerial = 0;
/* ---------- 滑板小子（skater） ---------- */
/** 当前移速加成倍数（被动每次普攻 +0.5%，永久叠加）。 */
let skaterSpeedMultiplier = 1;
/** 滑板能飞状态。 */
let skaterFlight;
let skaterBoomerang;
let wave = 0;
let waveState = "starting";
let enemiesToSpawn = 0;
let spawnTimer = 0;
let breakTimer = 1.5;
let randomEventTimer = 24 + Math.random() * 10;
/* 剧情战斗的逐波状态：当前波待生成队列、当前波技能与场地效果。 */
let storySpawnQueue = [];
let storyWaveSkills = [];
let storyWaveHazard = null;
let storyHazardTimer = 0;
let storySpawnSerial = 0;
let randomEventWarning = 0;
const trafficCars = [];
const harpFields = [];
let yearEndDinner;
let yearEndDinnerTimer = 24 + Math.random() * 12;
let tornadoPlayerLift;
const valleyTornadoes = mapTheme === "windy_valley"
    ? [
        { x: 650, y: 1200, directionX: 0.8, directionY: 0.6, speed: 110, phase: 0 },
        { x: 1600, y: 700, directionX: -0.7, directionY: 0.7, speed: 125, phase: 2 },
        { x: 2550, y: 1300, directionX: -0.8, directionY: -0.6, speed: 140, phase: 4 },
    ]
    : [];
const gymRushers = [];
const airportPlanes = [];
const pipaMinions = [];
let airportFlightTimer = 20 + Math.random() * 12;
let airportFlightsTarget = 0;
let airportTakeoffsScheduled = 0;
let airportLandingsScheduled = 0;
let airportNextFlightTakeoff = true;
let eventSerial = 0;
let schoolClassTimer = 32 + Math.random() * 12;
let schoolClassDuration = 0;
const eventVolleyQueue = [];
let eventVolleyActive = false;
let eventTrafficSpawned = 0;
function eventWave() {
    return Math.max(1, wave);
}
function eventIntensity() {
    return 1 + (eventWave() - 1) * 0.3;
}
function eventVolleyCount() {
    return Math.min(6, 2 + Math.floor(eventWave() / 2));
}
function eventVolleyGap() {
    return Math.max(0.35, 0.95 - eventWave() * 0.06);
}
function eventBaseInterval() {
    return Math.max(9, 32 - (eventWave() - 1) * 2.4);
}
function eventWarningDuration() {
    return Math.max(1.2, 3.5 - (eventWave() - 1) * 0.18);
}
function queueEventVolley(delay, run) {
    eventVolleyQueue.push({ delay, run });
    eventVolleyActive = true;
}
function updateEventVolleyQueue(dt) {
    for (const volley of eventVolleyQueue)
        volley.delay -= dt;
    while (eventVolleyQueue.length) {
        let nextIndex = -1;
        for (let index = 0; index < eventVolleyQueue.length; index += 1) {
            if (eventVolleyQueue[index].delay > 0)
                continue;
            if (nextIndex < 0 || eventVolleyQueue[index].delay < eventVolleyQueue[nextIndex].delay)
                nextIndex = index;
        }
        if (nextIndex < 0)
            break;
        const [volley] = eventVolleyQueue.splice(nextIndex, 1);
        volley.run();
    }
    eventVolleyActive = eventVolleyQueue.length > 0;
}
/* ---------- 霓虹火车站：5 条铁轨 / 6 个站台的列车排班 ---------- */
const stationTrackCount = 5;
const stationPlatformCount = 6;
const stationHallHeight = 300;
const stationPlatformHeight = 250;
const stationTrackHeight = 95;
function buildStationBands() {
    const platform = [];
    const track = [];
    let y = stationHallHeight;
    for (let index = 0; index < stationPlatformCount; index += 1) {
        platform.push({ y, h: stationPlatformHeight });
        y += stationPlatformHeight;
        if (index < stationTrackCount) {
            track.push({ y, h: stationTrackHeight });
            y += stationTrackHeight;
        }
    }
    return { platform, track };
}
const stationLayout = buildStationBands();
const stationTracks = Array.from({ length: stationTrackCount }, (_, index) => ({
    train: null,
    nextArrival: 6 + Math.random() * 12 + index * 3.5,
    stopX: 520,
}));
/* ---------- 樱花少女：夏日祭 / 樱花风暴 / 樱花之歌 ---------- */
let sakuraCastSerial = 0;
let sakuraFestival;
const sakuraStorms = [];
let sakuraSong;
let pipaFrenzyAttackTimer = 0;
const anesthetizedTargets = new Set();
let runLevel = 1;
let skillExperience = 0;
let skillExperienceLevel = 1;
let skillExperienceThreshold = 60;
let pendingSkillChoices = 0;
let runEnded = false;
let trainingDamageTotal = 0;
let trainingDummySerial = 0;
let trainingAiEnabled = true;
let trainingInfiniteCooldown = false;
let trainingDamageLabel = null;
let deathEffectStartedAt = 0;
let duelRound = 1;
let duelPlayerScore = 0;
let duelBotScore = 0;
let duelRoundActive = true;
let duelBreakRemaining = 0;
let duelUpgradePicked = false;
let duelUpgradeChoicesCurrent = [];
let duelSelectedChoice = null;
let basicAttackTimer = 0;
/** 触控/鼠标按住普攻键时为 true，与按住空格等价。 */
let basicAttackHeld = false;
/** 挥空后的短暂等待，避免连续普攻时每帧重复弹出「未命中」。 */
let swingWaitTimer = 0;
const BASIC_SWING_RETRY_DELAY = 0.35;
const keys = new Set();
const touchKeys = new Set();
/** 虚拟摇杆输出的模拟量方向（长度 ≤ 1）。 */
const joystickVector = { x: 0, y: 0 };
let joystickActive = false;
const skillCooldowns = new Map();
/** 记录每次冷却的峰值，供触屏模式环形冷却进度条归一化。 */
const skillCooldownTotals = new Map();
const skillProgress = new Map(config.skills.map((skill) => [skill.id, { tier: 1, minorUpgrades: 0 }]));
const statusEffects = {};
/* WB3:states */
/** 技能级吸血抑制剩余秒数（血月死神·立即执行期间吸血不生效）。 */
let lifestealSuppressionTimer = 0;
let bloodMoonField = null;
let bloodScythes = [];
let bloodScytheDash = null;
/** 零号壁垒·绝对装甲：受击充能层数。 */
let armorCharges = 0;
let steelDomain = null;
let magRailCharge = null;
let lastStand = null;
/** 友方减伤光环强度（联机队友受益，单机无友方受伤目标）。 */
let allyDamageReduction = 0;
/* ---------- 飞索超人 ---------- */
/** 当前飞索（E）的状态机；不在飞行时为 undefined。 */
let grappleHook;
/** 当前飞索·移（R）的空中阶段；落地后清空。 */
let grappleLeap;
/** 当前万重飞索（Q）的牵引状态。 */
let grappleMyriad;
/** 飞索·移的剩余充能次数。 */
let grappleLeapCharges = 0;
/** 飞索·移充能恢复计时。 */
let grappleLeapRechargeTimer = 0;
/** 飞索·移的最大充能次数（升阶会改）。 */
let grappleLeapChargeMax = 5;
// 飞索超人：初始化飞索·移的充能次数
if (isGrappleHero()) {
    const leapSkill = grappleSkill("grapple_leap");
    grappleLeapChargeMax = leapSkill?.leap_charges || 5;
    grappleLeapCharges = grappleLeapChargeMax;
}
/** 玩家当前是否站在建筑上方。 */
let grappleOnRooftop = false;
/** 当前所站建筑的矩形（在建筑上时有效）。 */
let grappleRooftopRect;
/** 被动状态：层数、累积计时、宽限期计时（在建筑上与否）。 */
const grapplePassiveState = {
    stacks: 0,
    stackTimer: 0,
    groundGrace: 0,
    onRooftop: false,
};
/** 被动：能量恢复加速的层数（每 2 秒 +1 层，无上限）。 */
let grappleEnergyStacks = 0;
const statusEffectMaxDurations = new WeakMap();
let starEnergy = 0;
let starEmpowered = false;
let starGuardCharges = 0;
const starCages = [];
const starSuppressionRings = [];
let dualToneForm = "guqin";
let dualToneUltimateRemaining = 0;
let dualToneLink;
let dualToneWaves;
let dualTonePlay;
let dualToneGlobalSong;
let dualToneFormPulseTimer = 0;
const enemies = [];
const supplies = battleSpace.supplies.map((supply) => ({ ...supply, collected: false }));
const floatingTexts = [];
const skillVisuals = [];
const impactParticles = [];
const tabletProjectiles = [];
let tabletVolley;
/** 超频协议为本次平板齐射提供的额外击退距离。 */
let tabletExtraKnockback = 0;
/** 音浪冲击的飞行体队列。 */
const soundWaves = [];
/** 碟片风暴的追踪唱片队列。 */
const homingDiscs = [];
/** 碟片风暴的发射节流状态。 */
let discVolley;
const skillButtons = [...document.querySelectorAll(".map-skill[data-skill]")];
const touchModeToggle = requireElement("#touch-mode-toggle");
const toast = requireElement("#map-toast");
const pickupPrompt = requireElement("#pickup-prompt");
const pickupKey = requireElement("#pickup-key");
const pickupLabel = requireElement("#pickup-label");
const basicAttackButton = requireElement("#basic-attack");
const hpBar = requireElement("#hp-bar");
const shieldBar = requireElement("#shield-bar");
const energyBar = requireElement("#energy-bar");
const hpLabel = requireElement("#hp-label");
const energyLabel = requireElement("#energy-label");
const lootCountLabel = requireElement("#loot-count");
const combatTraitsLabel = requireElement("#combat-traits");
const skillExperienceBar = requireElement("#skill-exp-bar");
const skillExperienceLabel = requireElement("#skill-exp-label");
const peerList = requireElement("#peer-list");
const mapMode = requireElement("#map-mode");
const mapTransition = document.querySelector("#map-transition");
const mapTransitionStartedAt = performance.now();
let mapTransitionComplete = !mapTransition;
let mapTransitionLeaving = false;
let mapTransitionFallbackTimer = 0;
const battleCallChip = document.getElementById("battle-call-chip");
const battleCallName = document.getElementById("battle-call-name");
const battleCallArgument = document.getElementById("battle-call-argument");
const battleCallTimer = document.getElementById("battle-call-timer");
const battleCallFill = document.getElementById("battle-call-fill");
const battleCallRetry = document.getElementById("battle-call-retry");
const pageLanguage = document.documentElement?.lang || "";
const battleCallCopy = pageLanguage.startsWith("en")
    ? { arena: "arena", server: "server", rendering: "Rendering arena", connecting: "Connecting to arena", ready: "Arena ready", failed: "Failed", retry: "Retry" }
    : pageLanguage.startsWith("ja")
        ? { arena: "戦場", server: "接続", rendering: "戦場を描画中", connecting: "戦場に接続中", ready: "戦場の準備完了", failed: "失敗", retry: "再試行" }
        : { arena: "战场", server: "连接", rendering: "正在渲染战场", connecting: "正在连接战场", ready: "战场已就绪", failed: "失败", retry: "重试" };
let battleCallRetryAction = null;
let battleCallStartedAt = 0;
let battleCallTimerInterval = 0;
let battleCallHideTimer = 0;
function formatCallDuration(milliseconds) {
    return milliseconds < 10000
        ? `${Math.round(milliseconds)} ms`
        : `${(milliseconds / 1000).toFixed(1)} s`;
}
function updateBattleCallChip(status, argument, retry) {
    if (!battleCallChip)
        return;
    window.clearTimeout(battleCallHideTimer);
    battleCallChip.hidden = false;
    battleCallChip.dataset.status = status;
    battleCallChip.setAttribute("aria-busy", String(status === "running"));
    if (battleCallName)
        battleCallName.textContent = config.multiplayer ? battleCallCopy.server : battleCallCopy.arena;
    if (battleCallArgument) {
        battleCallArgument.textContent = argument;
        battleCallArgument.setAttribute("title", argument);
    }
    if (battleCallRetry) {
        battleCallRetry.hidden = status !== "error";
        battleCallRetry.setAttribute("aria-label", battleCallCopy.retry);
    }
    battleCallRetryAction = retry || null;
    if (status === "running") {
        battleCallStartedAt = performance.now();
        window.clearInterval(battleCallTimerInterval);
        if (battleCallTimer)
            battleCallTimer.textContent = "0 ms";
        if (battleCallFill) {
            battleCallFill.style.transition = "none";
            battleCallFill.style.transform = "scaleX(0)";
            void battleCallFill.getBoundingClientRect();
            const expected = config.multiplayer ? 2500 : Math.max(500, 5070 - (performance.now() - mapTransitionStartedAt));
            battleCallChip.style.setProperty("--cc-expected", `${expected}ms`);
            window.requestAnimationFrame(() => {
                if (battleCallChip.dataset.status !== "running" || !battleCallFill)
                    return;
                battleCallFill.style.transition = `transform ${expected}ms linear`;
                battleCallFill.style.transform = "scaleX(.9)";
            });
        }
        battleCallTimerInterval = window.setInterval(() => {
            if (battleCallTimer)
                battleCallTimer.textContent = formatCallDuration(performance.now() - battleCallStartedAt);
        }, 100);
        return;
    }
    window.clearInterval(battleCallTimerInterval);
    if (battleCallTimer && battleCallStartedAt) {
        battleCallTimer.textContent = formatCallDuration(performance.now() - battleCallStartedAt);
    }
    if (status === "done") {
        if (battleCallFill)
            battleCallFill.style.transform = "scaleX(1)";
        if (mapTransitionComplete) {
            battleCallHideTimer = window.setTimeout(() => {
                if (battleCallChip?.dataset.status === "done")
                    battleCallChip.hidden = true;
            }, 1100);
        }
    }
}
function showBattleCallError(message, retry) {
    updateBattleCallChip("error", `${battleCallCopy.failed}: ${message}`, retry);
}
battleCallRetry?.addEventListener("click", () => battleCallRetryAction?.());
window.addEventListener("error", (event) => {
    const message = event.message || "JavaScript error";
    showBattleCallError(message, () => window.location.reload());
});
window.addEventListener("unhandledrejection", (event) => {
    const message = event.reason instanceof Error ? event.reason.message : String(event.reason || "Promise rejected");
    showBattleCallError(message, () => window.location.reload());
});
if (config.multiplayer) {
    updateBattleCallChip("running", battleCallCopy.connecting);
}
else {
    updateBattleCallChip("running", battleCallCopy.rendering);
}
if (!config.multiplayer && mapTransitionComplete) {
    updateBattleCallChip("done", battleCallCopy.ready);
}
function finishMapTransition() {
    if (mapTransitionComplete || !mapTransition)
        return;
    window.clearTimeout(mapTransitionFallbackTimer);
    mapTransition.hidden = true;
    mapTransitionComplete = true;
    if (!config.multiplayer && battleCallChip?.dataset.status === "running") {
        updateBattleCallChip("done", battleCallCopy.ready);
    }
    else if (battleCallChip?.dataset.status === "done") {
        battleCallHideTimer = window.setTimeout(() => {
            if (battleCallChip?.dataset.status === "done")
                battleCallChip.hidden = true;
        }, 1100);
    }
}
mapTransition?.addEventListener("animationend", (event) => {
    if (event.target === mapTransition && event.animationName === "map-transition-out") {
        finishMapTransition();
    }
});
const waveTitle = requireElement("#wave-title");
const waveSubtitle = requireElement("#wave-subtitle");
const upgradeOverlay = requireElement("#upgrade-overlay");
const upgradeChoices = requireElement("#upgrade-choices");
const upgradeDetail = requireElement("#upgrade-detail");
const skillUpgradeOverlay = requireElement("#skill-upgrade-overlay");
const skillUpgradeChoices = requireElement("#skill-upgrade-choices");
const skillUpgradeDetail = requireElement("#skill-upgrade-detail");
const skillUpgradeTitle = requireElement("#skill-upgrade-title");
const skillUpgradeSubtitle = requireElement("#skill-upgrade-subtitle");
const pauseOverlay = document.querySelector("#pause-overlay");
const pauseToggle = document.querySelector("#pause-toggle");
const pauseStats = document.querySelector("#pause-stats");
const pauseUpgradeList = document.querySelector("#pause-upgrade-list");
const pauseHeroUpgradeList = document.querySelector("#pause-hero-upgrade-list");
const pauseUpgradeSection = document.querySelector("#pause-upgrade-section");
const resumeRunButton = document.querySelector("#resume-run");
let pauseAnimationFrame = 0;
const runLevelLabel = requireElement("#run-level");
const runOverOverlay = requireElement("#run-over-overlay");
const runOverTitle = requireElement("#run-over-title");
const runOverDescription = requireElement("#run-over-description");
const runDeathDescription = requireElement("#run-death-description");
const runOverHome = requireElement("#run-over-home");
const finalWaveLabel = requireElement("#final-wave");
const runOverCoins = document.querySelector("#run-over-coins");
const runKillStats = document.querySelector("#run-kill-stats");
const runKillList = document.querySelector("#run-kill-list");
const retryRunButton = requireElement("#retry-run");
const trainingAiToggle = document.querySelector("#training-ai-toggle");
const trainingCooldownToggle = document.querySelector("#training-cooldown-toggle");
const trainingDummyAdd = document.querySelector("#training-dummy-add");
const trainingUpgrade = document.querySelector("#training-upgrade");
const trainingSuicide = document.querySelector("#training-suicide");
trainingDamageLabel = document.querySelector("#training-damage-label");
if (trainingMode) {
    spawnTrainingDummy();
    const trainingAiAdd = document.querySelector("#training-ai-add");
    trainingAiAdd?.addEventListener("click", () => spawnTrainingAi(player.x + 320, player.y));
    trainingAiToggle?.addEventListener("click", () => {
        trainingAiEnabled = !trainingAiEnabled;
        trainingAiToggle.textContent = trainingAiEnabled ? (locale.ui.TRAINING_AI_ON || "AI：开启") : (locale.ui.TRAINING_AI_OFF || "AI：关闭");
    });
    trainingCooldownToggle?.addEventListener("click", () => {
        trainingInfiniteCooldown = !trainingInfiniteCooldown;
        trainingCooldownToggle.textContent = trainingInfiniteCooldown
            ? (locale.ui.TRAINING_COOLDOWN_ON || "无限冷却：开启")
            : (locale.ui.TRAINING_COOLDOWN_OFF || "无限冷却：关闭");
        if (trainingInfiniteCooldown) {
            basicAttackTimer = 0;
            skillCooldowns.clear();
            updateHud();
        }
    });
    trainingDummyAdd?.addEventListener("click", () => spawnTrainingDummy(player.x + 180, player.y));
    trainingUpgrade?.addEventListener("click", () => {
        const choices = getAvailableUpgrades();
        upgradeChoices.replaceChildren();
        choices.forEach((choice) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "upgrade-choice";
            const name = document.createElement("b");
            name.textContent = choice.name;
            const description = document.createElement("span");
            description.textContent = choice.description;
            button.append(name, description);
            button.addEventListener("click", () => {
                pickUpgrade(choice);
                runLevel += 1;
                runLevelLabel.textContent = `Lv.${String(runLevel).padStart(2, "0")}`;
                upgradeOverlay.hidden = true;
                updateHud();
            });
            upgradeChoices.append(button);
        });
        upgradeOverlay.hidden = choices.length === 0;
    });
    trainingSuicide?.addEventListener("click", () => {
        if (runEnded)
            return;
        playerState.hp = 0;
        updateHud();
        finishRun(locale.ui.TRAINING_SUICIDE_CAUSE || "训练场自杀测试");
    });
}
const duelUpgradeOverlay = document.querySelector("#duel-upgrade-overlay");
const duelUpgradeTitle = document.querySelector("#duel-upgrade-title");
const duelUpgradeSubtitle = document.querySelector("#duel-upgrade-subtitle");
const duelUpgradeChoices = document.querySelector("#duel-upgrade-choices");
const duelUpgradeDetail = document.querySelector("#duel-upgrade-detail");
const duelCountdown = document.querySelector("#duel-countdown");
const duelOpponentName = document.querySelector("#duel-opponent-name");
const duelOpponentHp = document.querySelector("#duel-opponent-hp");
const duelOpponentVitals = document.querySelector("#duel-opponent-vitals");
let lootCollected = 0;
let toastTimer = 0;
let nearestSupply;
let lastHudEnergy = -1;
let afterimage;
let afterimageDash;
let syncPending = false;
let syncErrorShown = false;
let lastSync = 0;
let attackSequence = 0;
const pendingPvpAttacks = [];
const remotePlayers = new Map();
function hasPlayerEffect(effect) {
    return (statusEffects[effect] || 0) > 0;
}
function enemySlowMultiplier(enemy, regularSlowMultiplier = 0.45) {
    const normalSlow = enemy.effects["强力减速"] ? 0.4
        : enemy.effects["减速"] ? regularSlowMultiplier : 1;
    const starSlow = enemy.effects["星之压抑减速"] ? 0.6
        : enemy.effects["星环减速"] ? 0.7 : 1;
    const dualToneRatio = [25, 35, 60, 90].reduce((strongest, ratio) => enemy.effects[`双音减速${ratio}`] ? Math.max(strongest, ratio / 100) : strongest, 0);
    const ratioSlow = [20, 33, 50].reduce((strongest, ratio) => enemy.effects[`比例减速${ratio}`] ? Math.max(strongest, ratio / 100) : strongest, 0);
    const haste = enemy.effects["年夜饭加速"] > 0 ? 1.2 : 1;
    const hateSlow = 1 - Math.min(3, enemy.hateStacks || 0) * 0.1;
    return Math.min(normalSlow, starSlow, 1 - dualToneRatio, 1 - ratioSlow) * haste * hateSlow;
}
/** 最后防线：敌方攻击速度按固定比例削弱（30%）。 */
function enemyAttackSpeedMultiplier(enemy) {
    return enemy.effects["防线攻速削弱"] ? 1 - (lastStand?.skill.enemy_attack_speed_reduction || 0.3) : 1;
}
/* WB3:slowratio */
function applyDualToneSlow(enemy, ratio, duration) {
    const effect = `双音减速${Math.round(ratio * 100)}`;
    enemy.effects[effect] = Math.max(enemy.effects[effect] || 0, duration);
}
function playerMovementLocked() {
    return hasPlayerEffect("眩晕") || hasPlayerEffect("禁锢") || hasPlayerEffect("狂舞") ||
        !!dualTonePlay || !!dualbladeCharge || bandUltRemaining > 0;
}
function terrainMovementMultiplier(x, y) {
    if (mapTheme !== "neon_beach")
        return 1;
    if (y >= 1660)
        return 0.8;
    if (y >= 1350)
        return 1.2;
    return 1;
}
function terrainAttackSpeedMultiplier(x, y) {
    if (mapTheme !== "neon_beach")
        return 1;
    if (y >= 1660)
        return 0.8;
    if (y >= 1350)
        return 1.2;
    return 1;
}
function mapThemeName() {
    const keys = {
        city: "MAP_CITY",
        hospital: "MAP_HOSPITAL",
        music: "MAP_MUSIC",
        gym: "MAP_GYM",
        airport: "MAP_AIRPORT",
        station: "MAP_STATION",
        school: "MAP_SCHOOL",
        ancient_town: "MAP_ANCIENT_TOWN",
        windy_valley: "MAP_WINDY_VALLEY",
        neon_beach: "MAP_NEON_BEACH",
    };
    return t(keys[mapTheme]);
}
function playerActionsLocked() {
    return hasPlayerEffect("眩晕") || hasPlayerEffect("狂舞") || !!dualbladeCharge || !!itDash;
}
function frenzyAttackSpeedMultiplier() {
    const bonus = config.skills.reduce((total, skill) => total + (skill.frenzy_attack_speed_bonus || 0), 0);
    return 1 + bonus;
}
function updateDuelBotFrenzy(bot, dt) {
    bot.attackTimer = Math.max(0, bot.attackTimer - dt * frenzyAttackSpeedMultiplier());
    if (bot.attackTimer > 0)
        return;
    bot.attackTimer = 0.65;
    // 狂舞状态下失控的 AI 会互相残杀，计入琵琶女的「狂舞击杀」
    damageEnemyByNpc(bot, bot.attack, "frenzy");
}
function updatePipaMinions(dt) {
    for (let index = pipaMinions.length - 1; index >= 0; index -= 1) {
        const minion = pipaMinions[index];
        if (minion.hp <= 0) {
            pipaMinions.splice(index, 1);
            continue;
        }
        minion.attackTimer = Math.max(0, minion.attackTimer - dt * (schoolClassDuration > 0 ? 0.5 : 1));
        const target = enemies
            .filter((enemy) => enemy.hp > 0)
            .sort((left, right) => Math.hypot(left.x - minion.x, left.y - minion.y) -
            Math.hypot(right.x - minion.x, right.y - minion.y))[0];
        if (!target)
            continue;
        const distance = Math.hypot(target.x - minion.x, target.y - minion.y);
        const combatTarget = {
            id: target.id || `enemy-${enemies.indexOf(target)}`,
            x: target.x,
            y: target.y,
            player: false,
            unit: target,
        };
        if (distance > 42) {
            const classSlow = schoolClassDuration > 0 ? 0.4 : 1;
            moveEnemyToward(minion, combatTarget, minion.speed * classSlow * dt, dt);
        }
        else if (minion.attackTimer === 0) {
            minion.attackTimer = 1.1;
            // source 标记用于琵琶女被动的「小兵击杀」计数
            damageEnemyByNpc(target, minion.attack, "minion");
        }
    }
}
function queuePvpSelfAttack() {
    if (!config.multiplayer || !hasPlayerEffect("狂舞"))
        return;
    pendingPvpAttacks.push({
        id: `${config.multiplayer.player_id}-${Date.now()}-${attackSequence++}`,
        kind: "basic",
        target_ids: [config.multiplayer.player_id],
    });
}
function drawStarFields() {
    const drawField = (x, y, radius, remaining, duration, color) => {
        const progress = Math.max(0, Math.min(1, remaining / duration));
        context.save();
        context.strokeStyle = color;
        context.shadowColor = color;
        context.shadowBlur = 16;
        context.lineWidth = 3;
        context.setLineDash([12, 8]);
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.stroke();
        context.setLineDash([]);
        context.lineWidth = 5;
        context.beginPath();
        context.arc(x, y, radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        context.stroke();
        context.restore();
    };
    starCages.forEach((cage) => drawField(cage.x, cage.y, cage.radius, cage.remaining, cage.skill.cage_duration || 5, "#8bdcff"));
    starSuppressionRings.forEach((ring) => drawField(ring.x, ring.y, ring.radius, ring.remaining, ring.skill.suppression_delay || 2.5, "#bda5ff"));
}
function showControlBlocked(action) {
    const reason = hasPlayerEffect("眩晕")
        ? tx("眩晕中无法行动")
        : hasPlayerEffect("狂舞") ? tx("狂舞中无法行动") : tx("禁锢中无法移动");
    showToast(tx(t("combat.action_blocked", { action, reason })), "warning");
}
const cityObstacles = [
    { x: 360, y: 300, w: 360, h: 230, type: "building", name: "废弃商场" },
    { x: 980, y: 250, w: 260, h: 330, type: "building", name: "旧城区" },
    { x: 1790, y: 310, w: 440, h: 220, type: "building", name: "信号塔基站" },
    { x: 2600, y: 280, w: 300, h: 360, type: "building", name: "物流中心" },
    { x: 220, y: 850, w: 280, h: 340, type: "building", name: "地铁入口" },
    { x: 760, y: 920, w: 360, h: 250, type: "building", name: "地下车库" },
    { x: 1410, y: 790, w: 350, h: 390, type: "building", name: "中央枢纽" },
    { x: 2200, y: 900, w: 410, h: 240, type: "building", name: "维修厂" },
    { x: 2840, y: 970, w: 220, h: 390, type: "building", name: "高墙区" },
    { x: 400, y: 1580, w: 440, h: 280, type: "building", name: "旧体育馆" },
    { x: 1110, y: 1690, w: 300, h: 390, type: "building", name: "变电站" },
    { x: 1810, y: 1580, w: 440, h: 300, type: "building", name: "废弃工厂" },
    { x: 2550, y: 1660, w: 390, h: 280, type: "building", name: "货运仓库" },
    { x: 820, y: 650, w: 110, h: 38, type: "barrier", name: "路障" },
    { x: 1270, y: 1330, w: 150, h: 40, type: "barrier", name: "路障" },
    { x: 1960, y: 690, w: 42, h: 140, type: "barrier", name: "路障" },
    { x: 2500, y: 1320, w: 120, h: 42, type: "barrier", name: "路障" },
    { x: 920, y: 1450, w: 44, h: 130, type: "barrier", name: "路障" },
    { x: 2340, y: 2060, w: 150, h: 38, type: "barrier", name: "路障" },
];
const hospitalObstacles = [
    { x: 220, y: 240, w: 520, h: 290, type: "building", name: "急诊中心" },
    { x: 1040, y: 210, w: 430, h: 350, type: "building", name: "手术中心" },
    { x: 2220, y: 230, w: 720, h: 300, type: "building", name: "住院大楼" },
    { x: 250, y: 900, w: 410, h: 330, type: "building", name: "影像科" },
    { x: 930, y: 900, w: 360, h: 260, type: "building", name: "检验科" },
    { x: 2180, y: 900, w: 720, h: 330, type: "building", name: "康复中心" },
    { x: 260, y: 1700, w: 540, h: 310, type: "building", name: "药剂科" },
    { x: 1120, y: 1740, w: 440, h: 300, type: "building", name: "重症监护室" },
    { x: 2220, y: 1690, w: 680, h: 350, type: "building", name: "研究病区" },
    { x: 740, y: 480, w: 180, h: 150, type: "building", name: "护士站" },
    { x: 1830, y: 480, w: 190, h: 180, type: "building", name: "配药室" },
    { x: 690, y: 1390, w: 190, h: 160, type: "building", name: "隔离病房" },
    { x: 1880, y: 1380, w: 210, h: 170, type: "building", name: "急救室" },
    { x: 820, y: 680, w: 90, h: 34, type: "barrier", name: "隔离带" },
    { x: 1320, y: 760, w: 120, h: 34, type: "barrier", name: "隔离带" },
    { x: 2290, y: 680, w: 90, h: 34, type: "barrier", name: "隔离带" },
    { x: 1050, y: 1450, w: 34, h: 110, type: "barrier", name: "隔离带" },
    { x: 2350, y: 1450, w: 34, h: 110, type: "barrier", name: "隔离带" },
];
const musicObstacles = [
    { x: 260, y: 250, w: 540, h: 300, type: "building", name: "琴工厂" },
    { x: 1090, y: 230, w: 420, h: 350, type: "building", name: "赛博琴行" },
    { x: 2240, y: 260, w: 650, h: 290, type: "building", name: "电子琴研究所" },
    { x: 250, y: 900, w: 430, h: 340, type: "building", name: "合成器工坊" },
    { x: 2170, y: 900, w: 700, h: 340, type: "building", name: "交响乐厅" },
    { x: 310, y: 1710, w: 540, h: 300, type: "building", name: "音源仓库" },
    { x: 2220, y: 1690, w: 680, h: 350, type: "building", name: "声学实验室" },
    { x: 790, y: 620, w: 190, h: 145, type: "building", name: "调音室" },
    { x: 1770, y: 600, w: 220, h: 170, type: "building", name: "黑胶唱片厂" },
    { x: 930, y: 1450, w: 210, h: 165, type: "building", name: "节拍器工厂" },
    { x: 1810, y: 1430, w: 205, h: 175, type: "building", name: "琴弦加工厂" },
    { x: 1110, y: 830, w: 46, h: 145, type: "barrier", name: "隔音墙" },
    { x: 2110, y: 1290, w: 145, h: 42, type: "barrier", name: "隔音墙" },
];
const gymObstacles = [
    { x: 280, y: 260, w: 600, h: 340, type: "building", name: "铁拳健身馆" },
    { x: 2200, y: 260, w: 700, h: 330, type: "building", name: "力量训练中心" },
    { x: 240, y: 1690, w: 620, h: 350, type: "building", name: "肌肉工厂" },
    { x: 2220, y: 1690, w: 680, h: 350, type: "building", name: "赛博拳击馆" },
    { x: 950, y: 360, w: 300, h: 240, type: "building", name: "蛋白质补给站" },
    { x: 1830, y: 360, w: 300, h: 240, type: "building", name: "重训器械库" },
    { x: 960, y: 1780, w: 310, h: 230, type: "building", name: "极限举重馆" },
    { x: 1830, y: 1780, w: 310, h: 230, type: "building", name: "格斗擂台" },
    { x: 830, y: 790, w: 145, h: 42, type: "barrier", name: "训练围栏" },
    { x: 2160, y: 790, w: 145, h: 42, type: "barrier", name: "训练围栏" },
    { x: 830, y: 1420, w: 145, h: 42, type: "barrier", name: "训练围栏" },
    { x: 2160, y: 1420, w: 145, h: 42, type: "barrier", name: "训练围栏" },
];
const schoolObstacles = [
    { x: 270, y: 250, w: 560, h: 310, type: "building", name: "教学楼 A" },
    { x: 2210, y: 250, w: 690, h: 320, type: "building", name: "教学楼 B" },
    { x: 300, y: 1710, w: 560, h: 300, type: "building", name: "实验楼" },
    { x: 2220, y: 1690, w: 650, h: 330, type: "building", name: "体育馆" },
    { x: 930, y: 320, w: 300, h: 235, type: "building", name: "图书馆" },
    { x: 1830, y: 320, w: 300, h: 235, type: "building", name: "食堂" },
    { x: 960, y: 1790, w: 310, h: 220, type: "building", name: "社团活动中心" },
    { x: 1830, y: 1790, w: 310, h: 220, type: "building", name: "学生宿舍" },
    { x: 1410, y: 700, w: 380, h: 270, type: "building", name: "办公室" },
    { x: 830, y: 790, w: 150, h: 38, type: "barrier", name: "校园护栏" },
    { x: 2170, y: 790, w: 150, h: 38, type: "barrier", name: "校园护栏" },
    { x: 830, y: 1430, w: 150, h: 38, type: "barrier", name: "校园护栏" },
    { x: 2170, y: 1430, w: 150, h: 38, type: "barrier", name: "校园护栏" },
];
const airportObstacles = [
    { x: 970, y: 300, w: 430, h: 250, type: "building", name: "航站楼" },
    { x: 260, y: 310, w: 410, h: 250, type: "building", name: "货运中心" },
    { x: 1980, y: 100, w: 440, h: 250, type: "building", name: "机库 A" },
    { x: 260, y: 1810, w: 420, h: 250, type: "building", name: "维修机库" },
    { x: 2470, y: 1810, w: 430, h: 250, type: "building", name: "机库 B" },
    { x: 2310, y: 790, w: 300, h: 210, type: "building", name: "空管塔台" },
    { x: 560, y: 1450, w: 360, h: 230, type: "building", name: "行李分拣中心" },
    { x: 1750, y: 330, w: 175, h: 130, type: "building", name: "机场消防站" },
];
const ancientTownObstacles = [
    { x: 250, y: 260, w: 560, h: 330, type: "building", name: "牌楼街" },
    { x: 2350, y: 260, w: 600, h: 330, type: "building", name: "茶坊" },
    { x: 250, y: 1780, w: 580, h: 340, type: "building", name: "客栈" },
    { x: 2370, y: 1780, w: 580, h: 340, type: "building", name: "戏台" },
    { x: 1000, y: 320, w: 390, h: 260, type: "building", name: "染坊" },
    { x: 1810, y: 320, w: 390, h: 260, type: "building", name: "药铺" },
    { x: 960, y: 1800, w: 420, h: 250, type: "building", name: "米行" },
    { x: 1820, y: 1800, w: 420, h: 250, type: "building", name: "灯坊" },
    { x: 780, y: 900, w: 170, h: 52, type: "barrier", name: "石桥" },
    { x: 2210, y: 1420, w: 170, h: 52, type: "barrier", name: "石桥" },
];
const windyValleyObstacles = [
    { x: 250, y: 260, w: 520, h: 300, type: "building", name: "风蚀岩壁" },
    { x: 2440, y: 280, w: 520, h: 310, type: "building", name: "断崖" },
    { x: 270, y: 1800, w: 540, h: 300, type: "building", name: "峡谷巨石" },
    { x: 2400, y: 1790, w: 560, h: 320, type: "building", name: "山脊" },
    { x: 1020, y: 350, w: 300, h: 220, type: "building", name: "风化石柱" },
    { x: 1900, y: 1750, w: 300, h: 250, type: "building", name: "风化石柱" },
    { x: 830, y: 780, w: 210, h: 56, type: "barrier", name: "碎石带" },
    { x: 2150, y: 1480, w: 220, h: 56, type: "barrier", name: "碎石带" },
    { x: 1450, y: 480, w: 70, h: 220, type: "barrier", name: "岩柱" },
    { x: 1690, y: 1740, w: 70, h: 220, type: "barrier", name: "岩柱" },
];
const neonBeachObstacles = [
    { x: 250, y: 250, w: 580, h: 320, type: "building", name: "海滨旅店" },
    { x: 2360, y: 250, w: 590, h: 320, type: "building", name: "霓虹码头" },
    { x: 280, y: 850, w: 520, h: 300, type: "building", name: "冲浪俱乐部" },
    { x: 2390, y: 850, w: 520, h: 300, type: "building", name: "海鲜市场" },
    { x: 1030, y: 340, w: 370, h: 240, type: "building", name: "海岸观景台" },
    { x: 1800, y: 340, w: 370, h: 240, type: "building", name: "潮汐研究所" },
    { x: 930, y: 900, w: 180, h: 46, type: "barrier", name: "木栈道" },
    { x: 2110, y: 1190, w: 190, h: 46, type: "barrier", name: "木栈道" },
];
const stationObstacles = [
    { x: 0, y: 0, w: 3200, h: 300, type: "building", name: "候车厅" },
    { x: 210, y: 2292, w: 340, h: 96, type: "building", name: "小卖部" },
    { x: 2650, y: 2292, w: 340, h: 96, type: "building", name: "检票口" },
];
const airportApron = { x: map.width / 2, y: map.height / 2 };
const airportRunways = [
    [0, -1], [Math.SQRT1_2, -Math.SQRT1_2], [1, 0], [Math.SQRT1_2, Math.SQRT1_2],
    [0, 1], [-Math.SQRT1_2, Math.SQRT1_2], [-1, 0], [-Math.SQRT1_2, -Math.SQRT1_2],
].map(([x, y]) => {
    const distanceX = x === 0 ? Infinity : (map.width / 2 - 60) / Math.abs(x);
    const distanceY = y === 0 ? Infinity : (map.height / 2 - 60) / Math.abs(y);
    const distance = Math.min(distanceX, distanceY);
    return {
        x: airportApron.x,
        y: airportApron.y,
        endX: airportApron.x + x * distance,
        endY: airportApron.y + y * distance,
    };
});
const roads = !battleSpace.roads ? [] : mapTheme === "hospital"
    ? [
        { x: 0, y: 660 + Math.random() * 45, w: map.width, h: 150 },
        { x: 0, y: 1430 + Math.random() * 45, w: map.width, h: 155 },
        { x: 810 + Math.random() * 40, y: 0, w: 150, h: map.height },
        { x: 1550 + Math.random() * 40, y: 0, w: 165, h: map.height },
        { x: 2320 + Math.random() * 40, y: 0, w: 150, h: map.height },
    ]
    : [
        { x: 0, y: 620 + Math.random() * 70, w: map.width, h: 110 },
        { x: 0, y: 1340 + Math.random() * 70, w: map.width, h: 120 },
        { x: 750 + Math.random() * 80, y: 0, w: 100, h: map.height },
        { x: 1260 + Math.random() * 80, y: 0, w: 105, h: map.height },
        { x: 2240 + Math.random() * 80, y: 0, w: 115, h: map.height },
    ];
const obstacleLayoutConfig = {
    mapTheme,
    width: map.width,
    height: map.height,
    roads,
};
function layoutObstacles(source) {
    return randomizeObstacleLayout(source, obstacleLayoutConfig);
}
const obstacles = !battleSpace.staticObstacles
    ? []
    : mapTheme === "station"
        ? stationObstacles
        : mapTheme === "ancient_town"
            ? layoutObstacles(ancientTownObstacles)
            : mapTheme === "windy_valley"
                ? layoutObstacles(windyValleyObstacles)
                : mapTheme === "neon_beach"
                    ? layoutObstacles(neonBeachObstacles)
                    : layoutObstacles(mapTheme === "hospital" ? hospitalObstacles
                        : mapTheme === "music" ? musicObstacles
                            : mapTheme === "gym" ? gymObstacles
                                : mapTheme === "airport" ? airportObstacles
                                    : mapTheme === "school" ? schoolObstacles
                                        : cityObstacles);
const upgradePool = [
    {
        id: "attack-speed",
        name: locale.upgrades["attack-speed"].name,
        description: locale.upgrades["attack-speed"].description,
        available: () => playerState.attackSpeed < ATTACK_SPEED_BASE_CAP,
        apply: () => { playerState.attackSpeed = Math.min(ATTACK_SPEED_BASE_CAP, playerState.attackSpeed + 0.25); },
    },
    {
        id: "crit",
        name: locale.upgrades.crit.name,
        description: locale.upgrades.crit.description,
        available: () => playerState.critChance < 0.75,
        apply: () => { playerState.critChance = Math.min(0.75, playerState.critChance + 0.08); },
    },
    {
        id: "armor",
        name: locale.upgrades.armor.name,
        description: locale.upgrades.armor.description,
        available: () => playerState.damageReduction < 0.6,
        apply: () => { playerState.damageReduction = Math.min(0.6, playerState.damageReduction + 0.08); },
    },
    {
        id: "power",
        name: locale.upgrades.power.name,
        description: locale.upgrades.power.description,
        apply: () => { playerState.damageMultiplier += 0.2; },
    },
    {
        id: "lifesteal",
        name: locale.upgrades.lifesteal.name,
        description: locale.upgrades.lifesteal.description,
        available: () => playerState.lifesteal < getLifestealCap(),
        apply: () => { playerState.lifesteal = Math.min(getLifestealCap(), playerState.lifesteal + 0.1); },
    },
    {
        id: "dodge",
        name: locale.upgrades.dodge.name,
        description: locale.upgrades.dodge.description,
        available: () => playerState.dodgeChance < 0.6,
        apply: () => { playerState.dodgeChance = Math.min(0.6, playerState.dodgeChance + 0.08); },
    },
    {
        id: "vitality",
        name: locale.upgrades.vitality.name,
        description: locale.upgrades.vitality.description,
        apply: () => {
            playerState.maxHp += 25;
            playerState.hp = Math.min(playerState.maxHp, playerState.hp + 25);
        },
    },
    {
        id: "reactor",
        name: locale.upgrades.reactor.name,
        description: locale.upgrades.reactor.description,
        apply: () => { playerState.energyRegen += 0.75; },
    },
    {
        id: "fleet",
        name: locale.upgrades.fleet.name,
        description: locale.upgrades.fleet.description,
        apply: () => { player.speed *= 1.12; },
    },
    {
        id: "medkit",
        name: locale.upgrades.medkit.name,
        description: locale.upgrades.medkit.description,
        apply: () => { playerState.hp = Math.min(playerState.maxHp, playerState.hp + 35); },
    },
    {
        id: "coolant",
        name: locale.upgrades.coolant.name,
        description: locale.upgrades.coolant.description,
        apply: () => {
            skillCooldowns.forEach((remaining, id) => skillCooldowns.set(id, Math.max(0, remaining - 2)));
        },
    },
    {
        id: "cooldown",
        name: locale.upgrades.cooldown.name,
        description: locale.upgrades.cooldown.description,
        available: () => playerState.cooldownReduction < 0.4,
        apply: () => {
            playerState.cooldownReduction = Math.min(0.4, playerState.cooldownReduction + 0.08);
        },
    },
];
/** 血月死神专属卡：嗜血 / 生命的燃烧 / 连环夺魂 / 死亡之歌 / 吸魂。 */
const heroUpgradePool = {
    blood_reaper: [
        {
            id: "blood-thirst",
            name: locale.upgrades["blood-thirst"].name,
            description: locale.upgrades["blood-thirst"].description,
            once: true,
            heroId: "blood_reaper",
            apply: () => { lifestealCapOverride = 7; },
        },
        {
            id: "blood-burn",
            name: locale.upgrades["blood-burn"].name,
            description: locale.upgrades["blood-burn"].description,
            once: true,
            heroId: "blood_reaper",
            apply: () => { bloodExecuteCostRatio = 0.7; bloodExecuteRatioScale = 3; },
        },
        {
            id: "blood-chain",
            name: locale.upgrades["blood-chain"].name,
            description: locale.upgrades["blood-chain"].description,
            once: true,
            heroId: "blood_reaper",
            apply: () => { bloodScytheChainCount = 3; },
        },
        {
            id: "blood-death-song",
            name: locale.upgrades["blood-death-song"].name,
            description: locale.upgrades["blood-death-song"].description,
            once: true,
            heroId: "blood_reaper",
            apply: () => { deathSongCharges = 1; },
        },
        {
            id: "blood-soul-reap",
            name: locale.upgrades["blood-soul-reap"].name,
            description: locale.upgrades["blood-soul-reap"].description,
            once: true,
            heroId: "blood_reaper",
            apply: () => { soulReapActive = true; },
        },
    ],
    /** 科技男专属卡：智能科技 / 电死你 / 0与1之间 / 机甲失控 / 无限能源。 */
    tech: [
        {
            id: "tech-smart",
            name: locale.upgrades["tech-smart"].name,
            description: locale.upgrades["tech-smart"].description,
            once: true,
            heroId: "tech",
            // 幻影由第一次二技能留下，之后固定不动。
            apply: () => { techHologramActive = true; },
        },
        {
            id: "tech-shock",
            name: locale.upgrades["tech-shock"].name,
            description: locale.upgrades["tech-shock"].description,
            once: true,
            heroId: "tech",
            apply: () => { techElectrocuteActive = true; },
        },
        {
            id: "tech-zero-one",
            name: locale.upgrades["tech-zero-one"].name,
            description: locale.upgrades["tech-zero-one"].description,
            once: true,
            heroId: "tech",
            apply: () => { techZoneActive = true; },
        },
        {
            id: "tech-rampage",
            name: locale.upgrades["tech-rampage"].name,
            description: locale.upgrades["tech-rampage"].description,
            once: true,
            heroId: "tech",
            apply: () => {
                playerState.damageMultiplier += 1;
                techDamageTakenDoubled = true;
            },
        },
        {
            id: "tech-infinite",
            name: locale.upgrades["tech-infinite"].name,
            description: locale.upgrades["tech-infinite"].description,
            once: true,
            heroId: "tech",
            apply: () => { techUltimateCharges = 3; },
        },
    ],
    /** 电音人专属卡：唱片不要钱 / 劲爆DJ / 多重音浪 / 唱海战术 / 大音浪。 */
    volt2: [
        {
            id: "volt2-free-discs",
            name: locale.upgrades["volt2-free-discs"].name,
            description: locale.upgrades["volt2-free-discs"].description,
            once: true,
            heroId: "volt2",
            apply: () => { volt2FreeDiscs = true; },
        },
        {
            id: "volt2-dj",
            name: locale.upgrades["volt2-dj"].name,
            description: locale.upgrades["volt2-dj"].description,
            once: true,
            heroId: "volt2",
            apply: () => { volt2DjActive = true; },
        },
        {
            id: "volt2-octa-wave",
            name: locale.upgrades["volt2-octa-wave"].name,
            description: locale.upgrades["volt2-octa-wave"].description,
            once: true,
            heroId: "volt2",
            apply: () => { volt2OctaWave = true; },
        },
        {
            id: "volt2-disc-flood",
            name: locale.upgrades["volt2-disc-flood"].name,
            description: locale.upgrades["volt2-disc-flood"].description,
            once: true,
            heroId: "volt2",
            apply: () => { volt2DiscFlood = true; },
        },
        {
            id: "volt2-big-wave",
            name: locale.upgrades["volt2-big-wave"].name,
            description: locale.upgrades["volt2-big-wave"].description,
            once: true,
            heroId: "volt2",
            apply: () => { volt2BigWave = true; },
        },
    ],
    /** 光暗双生专属卡：忏悔圣教 / 光暗交织 / 充能扩容 / 感激 / 天命将至。 */
    light_dark: [
        {
            id: "ld-confession",
            name: locale.upgrades["ld-confession"].name,
            description: locale.upgrades["ld-confession"].description,
            once: true,
            heroId: "light_dark",
            apply: () => { ldConfessionSpread = true; },
        },
        {
            id: "ld-interweave",
            name: locale.upgrades["ld-interweave"].name,
            description: locale.upgrades["ld-interweave"].description,
            once: true,
            heroId: "light_dark",
            apply: () => { ldInterweave = true; },
        },
        {
            id: "ld-charge-cap",
            name: locale.upgrades["ld-charge-cap"].name,
            description: locale.upgrades["ld-charge-cap"].description,
            once: true,
            heroId: "light_dark",
            apply: () => {
                ldChargeExpand = true;
                ldChargeMax = 2;
                ldChargeDuration = 60;
                if (ldLightCharge > 0)
                    ldLightChargeTimer = 60;
                if (ldDarkCharge > 0)
                    ldDarkChargeTimer = 60;
            },
        },
        {
            id: "ld-gratitude",
            name: locale.upgrades["ld-gratitude"].name,
            description: locale.upgrades["ld-gratitude"].description,
            once: true,
            heroId: "light_dark",
            apply: () => { ldGratitude = true; },
        },
        {
            id: "ld-fate",
            name: locale.upgrades["ld-fate"].name,
            description: locale.upgrades["ld-fate"].description,
            once: true,
            heroId: "light_dark",
            apply: () => {
                ldFateActive = true;
                playerState.damageMultiplier *= 2;
                // 基础吸血为 0 时翻倍仍是 0，给 100% 保底，否则这张卡的一半效果不存在。
                playerState.lifesteal = Math.min(2, Math.max(1, playerState.lifesteal * 2));
                lifestealCapOverride = Math.max(lifestealCapOverride || 0, playerState.lifesteal);
            },
        },
    ],
    it_teacher: [
        {
            id: "it-fly-away",
            name: locale.upgrades["it-fly-away"].name,
            description: locale.upgrades["it-fly-away"].description,
            once: true, heroId: "it_teacher",
            apply: () => { itFlyAway = true; },
        },
        {
            id: "it-taciturn",
            name: locale.upgrades["it-taciturn"].name,
            description: locale.upgrades["it-taciturn"].description,
            once: true, heroId: "it_teacher",
            apply: () => { itTaciturn = true; },
        },
        {
            id: "it-tailwind",
            name: locale.upgrades["it-tailwind"].name,
            description: locale.upgrades["it-tailwind"].description,
            once: true, heroId: "it_teacher",
            apply: () => { itTailwind = true; },
        },
        {
            id: "it-super-counter",
            name: locale.upgrades["it-super-counter"].name,
            description: locale.upgrades["it-super-counter"].description,
            once: true, heroId: "it_teacher",
            apply: () => { itSuperCounter = true; },
        },
        {
            id: "it-gratitude",
            name: locale.upgrades["it-gratitude"].name,
            description: locale.upgrades["it-gratitude"].description,
            once: true, heroId: "it_teacher",
            apply: () => { itGratitude = true; },
        },
    ],
    /** 糖果女孩专属卡：超级爱吃糖 / 糖糖糖糖糖 / 炸弹大惊喜 / 超大棒棒糖 / 爱吃棉花糖。 */
    candy_girl: [
        {
            id: "candy-super-sugar",
            name: locale.upgrades["candy-super-sugar"].name,
            description: locale.upgrades["candy-super-sugar"].description,
            once: true, heroId: "candy_girl",
            apply: () => { candySuperSugar = true; },
        },
        {
            id: "candy-candy-candy",
            name: locale.upgrades["candy-candy-candy"].name,
            description: locale.upgrades["candy-candy-candy"].description,
            once: true, heroId: "candy_girl",
            apply: () => { candyRapidFire = true; },
        },
        {
            id: "candy-bomb-surprise",
            name: locale.upgrades["candy-bomb-surprise"].name,
            description: locale.upgrades["candy-bomb-surprise"].description,
            once: true, heroId: "candy_girl",
            apply: () => { candyBombSurprise = true; },
        },
        {
            id: "candy-super-lollipop",
            name: locale.upgrades["candy-super-lollipop"].name,
            description: locale.upgrades["candy-super-lollipop"].description,
            once: true, heroId: "candy_girl",
            apply: () => { candySuperLollipop = true; },
        },
        {
            id: "candy-marshmallow",
            name: locale.upgrades["candy-marshmallow"].name,
            description: locale.upgrades["candy-marshmallow"].description,
            once: true, heroId: "candy_girl",
            apply: () => { candyMarshmallowCard = true; },
        },
    ],
    dualblade: [
        {
            id: "dualblade-cyclone",
            name: locale.upgrades["dualblade-cyclone"].name,
            description: locale.upgrades["dualblade-cyclone"].description,
            once: true,
            heroId: "dualblade",
            apply: () => { dualbladeCyclone = true; },
        },
        {
            id: "dualblade-wound",
            name: locale.upgrades["dualblade-wound"].name,
            description: locale.upgrades["dualblade-wound"].description,
            once: true,
            heroId: "dualblade",
            apply: () => { dualbladeWound = true; },
        },
        {
            id: "dualblade-big",
            name: locale.upgrades["dualblade-big"].name,
            description: locale.upgrades["dualblade-big"].description,
            once: true,
            heroId: "dualblade",
            apply: () => {
                dualbladeBig = true;
                playerState.damageMultiplier += 2;
            },
        },
        {
            id: "dualblade-arrow",
            name: locale.upgrades["dualblade-arrow"].name,
            description: locale.upgrades["dualblade-arrow"].description,
            once: true,
            heroId: "dualblade",
            apply: () => { dualbladeArrow = true; },
        },
        {
            id: "dualblade-soul",
            name: locale.upgrades["dualblade-soul"].name,
            description: locale.upgrades["dualblade-soul"].description,
            once: true,
            heroId: "dualblade",
            apply: () => { dualbladeSoul = true; },
        },
    ],
};
/** 本局已选的专属卡（每张只能选一次）。 */
const selectedUpgradeIds = new Set();
const selectedUpgradeCounts = new Map();
/** 血月死神卡牌驱动的技能覆写值。 */
let bloodExecuteCostRatio;
let bloodExecuteRatioScale = 1;
let bloodScytheChainCount = 1;
let deathSongCharges = 0;
let soulReapActive = false;
/** 死亡之歌触发后：所有最大生命值成长永久翻倍。 */
let maxHpGrowthMultiplier = 1;
/** 科技男专属卡：全息幻影 / 感电 / 01 领域 / 机甲失控 / 无限能源 */
let techHologramActive = false;
let techHologram;
let techElectrocuteActive = false;
let techZoneActive = false;
let techDamageTakenDoubled = false;
let techZone;
let techUltimateCharges = 0;
let techUltimateCasts = 0;
/** 电音人专属卡：唱片不要钱 / 劲爆DJ / 多重音浪 / 唱海战术 / 大音浪。 */
let volt2FreeDiscs = false;
let volt2DjActive = false;
let volt2OctaWave = false;
let volt2DiscFlood = false;
let volt2BigWave = false;
const djPulses = [];
/** 两张唱片卡的发射数量倍率可叠乘：2 × 3 = 6。 */
function volt2DiscCountMultiplier() {
    return (volt2FreeDiscs ? 2 : 1) * (volt2DiscFlood ? 3 : 1);
}
/** 击杀追加数量跟随唱海战术同步翻 3 倍：2 → 6。 */
function volt2DiscKillBonus() {
    return volt2FreeDiscs ? (volt2DiscFlood ? 6 : 2) : 0;
}
const dualbladeProjectiles = [];
const dualbladeShadows = [];
const DUALBLADE_CHARGE_MAX_SPEED = 1400;
let dualbladeCharge;
let dualbladeSpin;
let dualbladeFastTimer = 0;
let dualbladeAttackCount = 0;
let dualbladeCycloneAttacks = 0;
let dualbladeSoulBlades = 0;
let dualbladeSoulTimer = 0;
let dualbladeWindTimer = 0;
let dualbladeNextSpin = false;
let dualbladeCyclone = false;
let dualbladeWound = false;
let dualbladeBig = false;
let dualbladeArrow = false;
let dualbladeSoul = false;
const paybackShards = [];
let paybackShardTotal = 0;
let superCounterStacks = 0;
/** IT老师专属卡状态。 */
let itFlyAway = false;
let itTaciturn = false;
let itStoredSkillDamage = 0;
let itTaciturnBasicResolving = false;
let itTailwind = false;
let itTailwindKills = 0;
let itTailwindFlights = 0;
let itSuperCounter = false;
let itGratitude = false;
let itSkillCapture = false;
let superThrow;
let itDash;
let itTakeoff;
let ldLightCharge = 0;
let ldDarkCharge = 0;
let ldLightChargeTimer = 0;
let ldDarkChargeTimer = 0;
let ldChargeMax = 1;
let ldChargeDuration = 30;
let ldConfessionSpread = false;
let ldInterweave = false;
let ldChargeExpand = false;
let ldGratitude = false;
let ldFateActive = false;
let ldFateMultiplier = 1;
let ldEffectTimer = 0;
const starDreams = [];
/* ---------- 糖果女孩 ---------- */
/** 糖果女孩的糖弹、糖果等场上状态。 */
const candyBombs = [];
const candyFrosts = [];
const candyLures = [];
const candyMarshmallows = [];
/** 同一次施法的糖弹落点：用于判断某个敌人被几枚糖弹同时波及。 */
const candyBombCasts = new Map();
let candySpin;
/** 场上没有敌人时，被动改为标记下一个出现的敌人。 */
let candyPendingMark = false;
/** 糖糖糖糖糖：按住 Q 持续发射毒糖果。 */
let candyRapidFire = false;
let candyRapidActive = false;
let candyRapidTimer = 0;
let candyRapidElapsed = 0;
/** 超级爱吃糖：每次标记 3 个敌人。 */
let candySuperSugar = false;
/** 炸弹大惊喜：糖弹爆炸处额外留下带毒的糖果。 */
let candyBombSurprise = false;
/** 超大棒棒糖：旋转击退范围大幅提升。 */
let candySuperLollipop = false;
/** 爱吃棉花糖：敌人死亡后留下棉花糖区域。 */
let candyMarshmallowCard = false;
/* ---------- 乐队少女 ---------- */
/** Rock'n Roll! 当前层数（满层额外效果由 bandEffectiveStacks 计算）。 */
let bandStacks = 0;
let bandLastHitTimer = 0;
let bandDecayAccum = 0;
/** 热烈弹唱：锁定层数并加移速的剩余时长，以及施放前的层数快照。 */
let bandLockTimer = 0;
let bandShowSpeedBonus = 0;
let bandShowPriorStacks = 0;
/** 每次攻击动作的唯一编号，保证一次攻击的多目标命中只叠 1 层。 */
let bandAttackToken = 0;
let bandStackedToken = -1;
/** 雷霆和弦：剩余强化普攻次数与其技能配置。 */
let bandEnhancedCharges = 0;
let bandChordSkill;
/** 乐队集合：在场乐手与总剩余时长。 */
let bandMembers = [];
let bandUltRemaining = 0;
let nightPrince;
let ldUltimate;
let hologramDash;
let hologramVolley;
function getAvailableUpgrades(excludeCoolant = false) {
    const pool = [...upgradePool, ...(heroUpgradePool[config.heroId] || [])];
    return pool.filter((choice) => (!excludeCoolant || choice.id !== "coolant") &&
        !(choice.once && selectedUpgradeIds.has(choice.id)) &&
        (!choice.available || choice.available()));
}
function pickUpgrade(choice) {
    choice.apply();
    selectedUpgradeCounts.set(choice.id, (selectedUpgradeCounts.get(choice.id) || 0) + 1);
    if (choice.once)
        selectedUpgradeIds.add(choice.id);
}
function updateWaveHud() {
    if (config.duel) {
        updateDuelHud();
        return;
    }
    if (onlineDuel)
        return;
    const displayWave = waveState === "starting" ? wave + 1 : wave;
    if (storyWaves.length > 0) {
        const spec = storyWaveAt(storyWaves, displayWave);
        const label = spec?.label || `第 ${displayWave} 波`;
        const stateText = waveState === "active" ? "交战中" : waveState === "upgrade" ? "波次完成" : "集结中";
        const title = `${label} · ${Math.min(displayWave, storyBattleTarget)}/${storyBattleTarget} · ${stateText}`;
        if (waveTitle.textContent !== title)
            waveTitle.textContent = localizeBattleText(title);
        if (waveState === "active") {
            const alive = enemies.filter((enemy) => enemy.hp > 0).length;
            const counts = enemiesToSpawn > 0
                ? tx(t("wave.on_field", { alive, incoming: enemiesToSpawn }))
                : tx(t("wave.remaining", { alive }));
            const detail = spec?.note || spec?.event || "";
            const subtitle = detail ? `${detail} · ${counts}` : counts;
            if (waveSubtitle.textContent !== subtitle)
                waveSubtitle.textContent = localizeBattleText(subtitle);
        }
        else {
            const subtitle = spec?.note || tx("敌人即将出现");
            if (waveSubtitle.textContent !== subtitle)
                waveSubtitle.textContent = localizeBattleText(subtitle);
        }
        return;
    }
    const title = `第 ${displayWave} 波 · ${waveState === "active" ? "交战中" : waveState === "upgrade" ? "波次完成" : "集结中"}`;
    if (waveTitle.textContent !== title)
        waveTitle.textContent = localizeBattleText(title);
    if (waveState === "active") {
        const alive = enemies.filter((enemy) => enemy.hp > 0).length;
        const subtitle = enemiesToSpawn > 0
            ? tx(t("wave.on_field", { alive, incoming: enemiesToSpawn }))
            : tx(t("wave.remaining", { alive }));
        if (waveSubtitle.textContent !== subtitle)
            waveSubtitle.textContent = localizeBattleText(subtitle);
    }
    else {
        const subtitle = waveState === "upgrade" ? tx("选择强化，准备下一波") : tx("敌人即将出现");
        if (waveSubtitle.textContent !== subtitle)
            waveSubtitle.textContent = localizeBattleText(subtitle);
    }
}
function updateDuelHud() {
    const title = localizeBattleText(`你 ${duelPlayerScore} : ${duelBotScore} AI · 第 ${duelRound} 回合`);
    if (waveTitle.textContent !== title)
        waveTitle.textContent = title;
    const subtitle = duelRoundActive
        ? tx("先赢下 4 分获得胜利")
        : tx(t("duel.next_round_in", { seconds: Math.max(0, Math.ceil(duelBreakRemaining)) }));
    if (waveSubtitle.textContent !== subtitle)
        waveSubtitle.textContent = localizeBattleText(subtitle);
    const bot = enemies.find((enemy) => enemy.duelBot);
    if (bot) {
        if (duelOpponentName && duelOpponentName.textContent !== bot.name)
            duelOpponentName.textContent = bot.name || tx("AI 对手");
        if (duelOpponentHp)
            duelOpponentHp.style.width = `${Math.max(0, bot.hp / bot.maxHp * 100)}%`;
        if (duelOpponentVitals)
            duelOpponentVitals.textContent = `${Math.ceil(Math.max(0, bot.hp))} / ${bot.maxHp}`;
    }
}
function isSpawnPositionClear(x, y) {
    if (Math.hypot(x - player.x, y - player.y) < 290)
        return false;
    if (x < 35 || y < 35 || x > map.width - 35 || y > map.height - 35)
        return false;
    return !obstacles.some((item) => x > item.x - 40 && x < item.x + item.w + 40 &&
        y > item.y - 40 && y < item.y + item.h + 40);
}
function createDuelBot() {
    const candidates = config.roster.filter((hero) => hero.id !== config.heroId);
    const bot = candidates[Math.floor(Math.random() * candidates.length)] || config.roster[0];
    const maxHp = 125 + (duelRound - 1) * 18;
    return {
        x: map.width / 2 + 220,
        y: map.height / 2,
        hp: maxHp,
        maxHp,
        attackTimer: 0.5,
        attack: 10 + duelRound * 1.5,
        speed: 182 + Math.min(duelRound - 1, 4) * 8,
        kind: "grunt",
        poisonDamage: 0,
        poisonTimer: 0,
        effects: {},
        experienceAwarded: true,
        duelBot: true,
        heroId: bot.id,
        accent: bot.accent,
        initial: bot.initial,
        name: bot.name,
        skillTimer: 2.5,
        defenseReduction: Math.min(0.38, bot.defense / 250 + (duelRound - 1) * 0.015),
    };
}
function startDuelRound() {
    enemies.splice(0, enemies.length, createDuelBot());
    player.x = map.width / 2 - 220;
    player.y = map.height / 2;
    playerState.hp = playerState.maxHp;
    playerState.energy = playerState.maxEnergy;
    playerState.shield = 0;
    basicAttackTimer = 0;
    attackMotionRemaining = 0;
    skillMotionRemaining = 0;
    damageFlashRemaining = 0;
    empoweredAttack = false;
    Object.keys(statusEffects).forEach((effect) => delete statusEffects[effect]);
    skillCooldowns.clear();
    afterimage = undefined;
    afterimageDash = undefined;
    skillVisuals.splice(0);
    impactParticles.splice(0);
    floatingTexts.splice(0);
    tabletProjectiles.splice(0);
    tabletVolley = undefined;
    duelRoundActive = true;
    duelBreakRemaining = 0;
    duelUpgradePicked = false;
    if (duelUpgradeOverlay)
        duelUpgradeOverlay.hidden = true;
    keys.clear();
    touchKeys.clear();
    updateHud();
    updateDuelHud();
}
function spawnTrainingDummy(x = player.x + 180, y = player.y) {
    const point = clampToMap(x, y);
    enemies.push({
        id: `training-dummy-${++trainingDummySerial}`,
        x: point.x, y: point.y, hp: 999999, maxHp: 999999,
        attackTimer: 999999, attack: 0, speed: 0, kind: "dummy",
        weaponType: config.weaponType, poisonDamage: 0, poisonTimer: 0, effects: {},
        experienceAwarded: true, trainingDummy: true, damageTaken: 0,
    });
}
function spawnTrainingAi(x = player.x + 320, y = player.y) {
    const point = clampToMap(x, y);
    enemies.push({
        id: `training-ai-${++trainingDummySerial}`,
        x: point.x, y: point.y, hp: 120, maxHp: 120, attackTimer: 0,
        attack: 8, speed: 48, kind: "grunt", weaponType: rollWeaponType(),
        poisonDamage: 0, poisonTimer: 0, effects: {}, experienceAwarded: false,
    });
}
function spawnEnemyForWave() {
    if (storyWaves.length > 0) {
        spawnStoryEnemy();
        return;
    }
    const { x, y } = pickSpawnPoint();
    const roll = Math.random();
    const kind = wave >= 3 && roll > 0.78 ? "brute" : wave >= 2 && roll > 0.5 ? "runner" : "grunt";
    // 血量成长：线性斜率 0.16 → 0.2，再加二次项，波数越往后压力越大。
    const waveStep = wave - 1;
    const hpScale = 1 + waveStep * 0.2 + waveStep * waveStep * 0.02;
    const base = kind === "brute" ? { hp: 150, attack: 13, speed: 34 } : kind === "runner" ? { hp: 62, attack: 7, speed: 88 } : { hp: 88, attack: 9, speed: 54 };
    enemies.push({
        id: `enemy-${++eventSerial}`,
        x, y,
        hp: Math.round(base.hp * hpScale),
        maxHp: Math.round(base.hp * hpScale),
        attackTimer: 0,
        attack: Math.round(base.attack * (1 + (wave - 1) * 0.08)),
        speed: base.speed,
        kind,
        weaponType: rollWeaponType(),
        poisonDamage: 0,
        poisonTimer: 0,
        effects: {},
        experienceAwarded: false,
    });
}
/* ---------- Boss：第 5 波首现，之后每 3 波一只，血厚、伤害高、移速很慢，击败给大量技能经验 ---------- */
const BOSS_FIRST_WAVE = 5;
const BOSS_WAVE_INTERVAL = 3;
const BOSS_BASE = { hp: 3000, attack: 46, speed: 20 };
const BOSS_ATTACK_INTERVAL = 1.9;
const BOSS_ATTACK_RANGE = 92;
const BOSS_EXPERIENCE = 420;
const BOSS_RADIUS = 44;
function spawnBossForWave() {
    const { x, y } = pickSpawnPoint(BOSS_RADIUS);
    const waveStep = wave - 1;
    // Boss 血量成长比小怪陡得多（二次项 0.05 vs 普通怪 0.02），越往后越像一堵墙。
    const hpScale = 1 + waveStep * 0.24 + waveStep * waveStep * 0.05;
    const maxHp = Math.round(BOSS_BASE.hp * hpScale);
    enemies.push({
        id: `boss-${++eventSerial}`,
        x, y,
        hp: maxHp,
        maxHp,
        attackTimer: 0,
        attack: Math.round(BOSS_BASE.attack * (1 + (wave - 1) * 0.08)),
        speed: BOSS_BASE.speed,
        kind: "boss",
        weaponType: rollWeaponType(),
        poisonDamage: 0,
        poisonTimer: 0,
        effects: {},
        experienceAwarded: false,
    });
}
/** 敌人受击 / 碰撞半径：Boss 体型最大。 */
function enemyBodyRadius(enemy) {
    if (enemy.anesthetist)
        return 19;
    if (enemy.kind === "boss")
        return BOSS_RADIUS;
    if (enemy.kind === "brute")
        return 25;
    if (enemy.kind === "runner")
        return 14;
    if (enemy.kind === "doctor")
        return 18;
    return 20;
}
/** 刷怪点：离玩家够远、避开障碍，也尽量不叠在已有敌人身上。 */
function spawnPointClear(x, y, clearance = 0) {
    if (!isSpawnPositionClear(x, y))
        return false;
    return !enemies.some((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - x, enemy.y - y) < 70 + clearance);
}
function clampToMap(x, y) {
    return {
        x: Math.max(35, Math.min(map.width - 35, x)),
        y: Math.max(35, Math.min(map.height - 35, y)),
    };
}
function pickSpawnPoint(clearance = 0) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
        const angle = Math.random() * Math.PI * 2;
        const distance = 340 + Math.random() * 260;
        const candidate = clampToMap(player.x + Math.cos(angle) * distance, player.y + Math.sin(angle) * distance);
        if (spawnPointClear(candidate.x, candidate.y, clearance))
            return candidate;
    }
    // 兜底：绕玩家八个方向找一个能站的点。**绝不返回玩家坐标**——
    // 旧实现兜底就是 player.x / player.y，一旦刷怪失败敌人会直接叠在玩家身上。
    for (let step = 0; step < 8; step += 1) {
        const angle = (Math.PI * 2 * step) / 8 + Math.PI / 8;
        const candidate = clampToMap(player.x + Math.cos(angle) * 320, player.y + Math.sin(angle) * 320);
        if (spawnPointClear(candidate.x, candidate.y, clearance))
            return candidate;
    }
    return clampToMap(player.x + 320, player.y);
}
/**
 * 剧情敌人：按剧本指定的英雄 + 倍率生成。
 * 外观走英雄配色与头像字（和玩家同一套 roster），数值走 story_wave.ts。
 */
function spawnStoryEnemy() {
    const spec = storySpawnQueue.shift();
    if (!spec)
        return;
    const { x, y } = pickSpawnPoint();
    const entry = rosterById.get(spec.hero);
    const stats = storyEnemyStats(spec, entry ? { ...entry.combat, defense: entry.defense } : undefined);
    const serial = storySpawnSerial;
    storySpawnSerial += 1;
    const skills = storyWaveSkills.slice();
    enemies.push({
        id: `story-enemy-${++eventSerial}`,
        x, y,
        hp: stats.hp,
        maxHp: stats.hp,
        attackTimer: 0,
        attack: stats.attack,
        speed: stats.speed,
        kind: stats.kind,
        weaponType: entry?.weaponType || rollWeaponType(),
        poisonDamage: 0,
        poisonTimer: 0,
        effects: {},
        experienceAwarded: false,
        storyUnit: true,
        heroId: spec.hero,
        accent: entry?.accent,
        initial: entry?.initial || "?",
        name: entry?.name || spec.hero,
        defenseReduction: stats.armor,
        storySkills: skills,
        storySkillIndex: serial,
        // 开局错开首次施法，避免同一帧整波同时放技能
        skillTimer: 2.5 + (serial % Math.max(1, skills.length)) * 1.2,
    });
}
function syncValleyTornadoesForWave() {
    if (mapTheme !== "windy_valley")
        return;
    const target = Math.min(8, 3 + Math.floor((eventWave() - 1) / 3));
    while (valleyTornadoes.length < target) {
        const index = valleyTornadoes.length;
        valleyTornadoes.push({
            x: 400 + ((index * 617) % (map.width - 800)),
            y: 300 + ((index * 431) % (map.height - 600)),
            directionX: index % 2 === 0 ? 0.75 : -0.75,
            directionY: index % 3 === 0 ? 0.65 : -0.65,
            speed: 110,
            phase: index * 1.4,
        });
    }
}
function startWave() {
    wave += 1;
    waveState = "active";
    syncValleyTornadoesForWave();
    if (storyWaves.length > 0) {
        // 剧情战斗：按剧本生成这一波的敌人，不参与肉鸽的波次成长
        if (wave > storyBattleTarget) {
            finishStoryBattle("win");
            return;
        }
        const spec = storyWaveAt(storyWaves, wave) || {};
        storySpawnQueue = expandStoryWave(spec);
        storyWaveSkills = Array.isArray(spec.skills) ? spec.skills.slice() : [];
        storyWaveHazard = normalizeStoryHazard(spec.hazard);
        storyHazardTimer = storyWaveHazard ? storyWaveHazard.interval : 0;
        storySpawnSerial = 0;
        enemiesToSpawn = storySpawnQueue.length;
        spawnTimer = 0.5;
        updateWaveHud();
        const label = spec.label || `第 ${wave} 波`;
        if (spec.event)
            showToast(`${label} · ${spec.event}`, "warning");
        else
            showToast(label, "warning");
        return;
    }
    if (mapTheme === "airport")
        scheduleAirportFlightsForWave();
    // 数量成长：二次曲线且不设上限，波数越深人越多。
    enemiesToSpawn = 4 + wave * 2 + Math.floor((wave * wave) / 6);
    // 第 5 波起每 3 波追加一只 Boss：不占小怪名额，击败给大量技能经验。
    const bossWave = wave >= BOSS_FIRST_WAVE && (wave - BOSS_FIRST_WAVE) % BOSS_WAVE_INTERVAL === 0;
    if (bossWave)
        spawnBossForWave();
    spawnTimer = 0.3;
    updateWaveHud();
    showToast(tx(t(bossWave ? "event.boss_arrives" : "wave.incoming", { wave })), "warning");
}
function playUpgradeChoiceSound() {
    battleAudio?.play("/static/audio-upgrade-bonus.mp3");
}
/* ── 升级工作台：沙盒试算 + 全属性 / 技能数值差异渲染 ──
 * 预览时先捕获状态快照，临时执行真实的 apply，再完整还原；
 * 玩家看到的「当前 → 升级后」与实际确认后的结果完全一致，
 * 且预览绝不污染战斗状态。
 */
const tu = (key) => locale.ui[key] || key;
const fmtInt = (v) => String(Math.round(v));
const fmtPct = (v) => `${Math.round(v * 100)}%`;
const fmtMult = (v) => `×${v.toFixed(2)}`;
const fmtDec1 = (v) => String(Math.round(v * 10) / 10);
const fmtDec2 = (v) => String(Math.round(v * 100) / 100);
const UPGRADE_BOOL_FLAGS = [
    { name: "candyBombSurprise", get: () => candyBombSurprise, set: (v) => { candyBombSurprise = v; } },
    { name: "candyMarshmallowCard", get: () => candyMarshmallowCard, set: (v) => { candyMarshmallowCard = v; } },
    { name: "candyRapidFire", get: () => candyRapidFire, set: (v) => { candyRapidFire = v; } },
    { name: "candySuperLollipop", get: () => candySuperLollipop, set: (v) => { candySuperLollipop = v; } },
    { name: "candySuperSugar", get: () => candySuperSugar, set: (v) => { candySuperSugar = v; } },
    { name: "dualbladeArrow", get: () => dualbladeArrow, set: (v) => { dualbladeArrow = v; } },
    { name: "dualbladeBig", get: () => dualbladeBig, set: (v) => { dualbladeBig = v; } },
    { name: "dualbladeCyclone", get: () => dualbladeCyclone, set: (v) => { dualbladeCyclone = v; } },
    { name: "dualbladeSoul", get: () => dualbladeSoul, set: (v) => { dualbladeSoul = v; } },
    { name: "dualbladeWound", get: () => dualbladeWound, set: (v) => { dualbladeWound = v; } },
    { name: "itFlyAway", get: () => itFlyAway, set: (v) => { itFlyAway = v; } },
    { name: "itGratitude", get: () => itGratitude, set: (v) => { itGratitude = v; } },
    { name: "itSuperCounter", get: () => itSuperCounter, set: (v) => { itSuperCounter = v; } },
    { name: "itTaciturn", get: () => itTaciturn, set: (v) => { itTaciturn = v; } },
    { name: "itTailwind", get: () => itTailwind, set: (v) => { itTailwind = v; } },
    { name: "ldChargeExpand", get: () => ldChargeExpand, set: (v) => { ldChargeExpand = v; } },
    { name: "ldConfessionSpread", get: () => ldConfessionSpread, set: (v) => { ldConfessionSpread = v; } },
    { name: "ldFateActive", get: () => ldFateActive, set: (v) => { ldFateActive = v; } },
    { name: "ldGratitude", get: () => ldGratitude, set: (v) => { ldGratitude = v; } },
    { name: "ldInterweave", get: () => ldInterweave, set: (v) => { ldInterweave = v; } },
    { name: "soulReapActive", get: () => soulReapActive, set: (v) => { soulReapActive = v; } },
    { name: "techDamageTakenDoubled", get: () => techDamageTakenDoubled, set: (v) => { techDamageTakenDoubled = v; } },
    { name: "techElectrocuteActive", get: () => techElectrocuteActive, set: (v) => { techElectrocuteActive = v; } },
    { name: "techHologramActive", get: () => techHologramActive, set: (v) => { techHologramActive = v; } },
    { name: "techZoneActive", get: () => techZoneActive, set: (v) => { techZoneActive = v; } },
    { name: "volt2BigWave", get: () => volt2BigWave, set: (v) => { volt2BigWave = v; } },
    { name: "volt2DiscFlood", get: () => volt2DiscFlood, set: (v) => { volt2DiscFlood = v; } },
    { name: "volt2DjActive", get: () => volt2DjActive, set: (v) => { volt2DjActive = v; } },
    { name: "volt2FreeDiscs", get: () => volt2FreeDiscs, set: (v) => { volt2FreeDiscs = v; } },
    { name: "volt2OctaWave", get: () => volt2OctaWave, set: (v) => { volt2OctaWave = v; } },
];
const UPGRADE_NUM_FLAGS = [
    { name: "bloodExecuteCostRatio", get: () => bloodExecuteCostRatio, set: (v) => { bloodExecuteCostRatio = v; } },
    { name: "bloodExecuteRatioScale", get: () => bloodExecuteRatioScale, set: (v) => { bloodExecuteRatioScale = v ?? 1; } },
    { name: "bloodScytheChainCount", get: () => bloodScytheChainCount, set: (v) => { bloodScytheChainCount = v ?? 1; } },
    { name: "deathSongCharges", get: () => deathSongCharges, set: (v) => { deathSongCharges = v ?? 0; } },
    { name: "ldChargeDuration", get: () => ldChargeDuration, set: (v) => { ldChargeDuration = v ?? 30; } },
    { name: "ldChargeMax", get: () => ldChargeMax, set: (v) => { ldChargeMax = v ?? 1; } },
    { name: "ldDarkChargeTimer", get: () => ldDarkChargeTimer, set: (v) => { ldDarkChargeTimer = v ?? 0; } },
    { name: "ldLightChargeTimer", get: () => ldLightChargeTimer, set: (v) => { ldLightChargeTimer = v ?? 0; } },
    { name: "lifestealCapOverride", get: () => lifestealCapOverride, set: (v) => { lifestealCapOverride = v; } },
    { name: "techUltimateCharges", get: () => techUltimateCharges, set: (v) => { techUltimateCharges = v ?? 0; } },
];
const UPGRADE_FLAG_LABELS = {
    bloodExecuteCostRatio: "FLAG_BLOOD_EXECUTE_COST",
    bloodExecuteRatioScale: "FLAG_BLOOD_EXECUTE_SCALE",
    bloodScytheChainCount: "FLAG_BLOOD_CHAIN",
    deathSongCharges: "FLAG_DEATH_SONG",
    ldChargeMax: "FLAG_LD_CHARGE_MAX",
    ldChargeDuration: "FLAG_LD_CHARGE_DURATION",
    lifestealCapOverride: "STAT_LIFESTEAL_CAP",
    techUltimateCharges: "FLAG_TECH_ULT_CHARGES",
};
/** 升阶 patch 中常见字段的可读标签。 */
const TIER_FIELD_LABELS = {
    damage: "FLAG_DAMAGE",
    radius: "FLAG_RADIUS",
    cooldown: "FLAG_COOLDOWN",
    effect_turns: "FLAG_DURATION",
    duration: "FLAG_DURATION",
    empower_count: "FLAG_COUNT",
    empower_count_max: "FLAG_COUNT",
    rush_count: "FLAG_COUNT",
    blast_count: "FLAG_COUNT",
    bomb_count: "FLAG_COUNT",
    max_targets: "FLAG_COUNT",
    target_count: "FLAG_COUNT",
    suppression_bursts: "FLAG_COUNT",
    dash_count: "FLAG_COUNT",
    stack_gain: "FLAG_COUNT",
    grab_max: "FLAG_COUNT",
    leap_charges: "FLAG_COUNT",
    shadow_count: "FLAG_COUNT",
    dream_count: "FLAG_COUNT",
};
const OVERVIEW_PLAYER_KEYS = new Set([
    "maxHp", "hp", "maxEnergy", "damageMultiplier", "attackSpeed", "critChance",
    "critMultiplier", "damageReduction", "lifesteal", "dodgeChance", "energyRegen",
    "cooldownReduction", "passiveRangeBonus", "equipmentAttackBonus",
]);
const OVERVIEW_STATS = [
    { label: "STAT_MAX_HP", read: (s) => s.player.maxHp, format: fmtInt },
    { label: "STAT_HP", read: (s) => s.player.hp, format: fmtInt },
    { label: "STAT_MAX_ENERGY", read: (s) => s.player.maxEnergy, format: fmtInt },
    { label: "STAT_SPEED", read: (s) => s.speed, format: fmtInt },
    { label: "STAT_DAMAGE_MULT", read: (s) => s.player.damageMultiplier, format: fmtMult },
    { label: "STAT_ATTACK_SPEED", read: (s) => s.player.attackSpeed, format: fmtDec2 },
    { label: "STAT_CRIT_CHANCE", read: (s) => s.player.critChance, format: fmtPct },
    { label: "STAT_CRIT_MULT", read: (s) => s.player.critMultiplier, format: fmtMult },
    { label: "STAT_DAMAGE_REDUCTION", read: (s) => s.player.damageReduction, format: fmtPct },
    { label: "STAT_LIFESTEAL", read: (s) => s.player.lifesteal, format: fmtPct },
    { label: "STAT_DODGE", read: (s) => s.player.dodgeChance, format: fmtPct },
    { label: "STAT_ENERGY_REGEN", read: (s) => s.player.energyRegen, format: fmtDec2 },
    { label: "STAT_COOLDOWN_REDUCTION", read: (s) => s.player.cooldownReduction, format: fmtPct },
    { label: "STAT_BASIC_RANGE", read: (s) => s.player.passiveRangeBonus, format: fmtInt },
    { label: "STAT_BASIC_DAMAGE", read: (s) => s.player.equipmentAttackBonus, format: fmtInt },
];
const SKILL_METRICS = [
    { label: "STAT_SKILL_DAMAGE", key: "damage", format: fmtInt },
    { label: "STAT_SKILL_RADIUS", key: "radius", format: fmtInt },
    { label: "STAT_SKILL_COOLDOWN", key: "cooldown", format: fmtDec1 },
    { label: "STAT_EFFECT_TURNS", key: "effect_turns", format: fmtDec1 },
    { label: "STAT_DASH_RANGE", key: "dash_range", format: fmtInt },
    { label: "STAT_SHIELD", key: "shield", format: fmtInt },
];
function captureUpgradeSnapshot() {
    return {
        player: { ...playerState },
        skills: new Map(config.skills.map((skill) => [
            skill.id,
            Object.fromEntries(Object.entries(skill).filter(([, v]) => typeof v === "number")),
        ])),
        boolFlags: UPGRADE_BOOL_FLAGS.map((flag) => flag.get()),
        numFlags: UPGRADE_NUM_FLAGS.map((flag) => flag.get()),
        speed: player.speed,
        cooldowns: new Map(skillCooldowns),
    };
}
function restoreUpgradeSnapshot(snap) {
    Object.assign(playerState, snap.player);
    snap.skills.forEach((numbers, id) => {
        const skill = config.skills.find((item) => item.id === id);
        if (skill)
            Object.assign(skill, numbers);
    });
    UPGRADE_BOOL_FLAGS.forEach((flag, index) => flag.set(snap.boolFlags[index]));
    UPGRADE_NUM_FLAGS.forEach((flag, index) => flag.set(snap.numFlags[index]));
    player.speed = snap.speed;
    skillCooldowns.clear();
    snap.cooldowns.forEach((value, id) => skillCooldowns.set(id, value));
}
function previewUpgradeEffect(apply, description) {
    const before = captureUpgradeSnapshot();
    apply();
    const after = captureUpgradeSnapshot();
    restoreUpgradeSnapshot(before);
    const boostLines = [];
    const numFlags = UPGRADE_NUM_FLAGS.map((flag, index) => ({ flag, before: before.numFlags[index], after: after.numFlags[index] }));
    numFlags.forEach(({ flag, before: oldValue, after: newValue }) => {
        if (oldValue === newValue || newValue === undefined)
            return;
        const labelKey = UPGRADE_FLAG_LABELS[flag.name];
        if (!labelKey)
            return;
        const format = labelKey === "STAT_LIFESTEAL_CAP" || labelKey === "FLAG_BLOOD_EXECUTE_COST"
            ? fmtPct : labelKey === "FLAG_BLOOD_EXECUTE_SCALE" ? fmtMult : fmtInt;
        const left = oldValue === undefined ? "—" : format(oldValue);
        boostLines.push(`${tu(labelKey)}：${left} → ${format(newValue)}`);
    });
    config.skills.forEach((skill) => {
        const prev = before.skills.get(skill.id);
        const next = after.skills.get(skill.id);
        if (!prev || !next)
            return;
        SKILL_METRICS.forEach((metric) => {
            if (prev[metric.key] === next[metric.key])
                return;
            const oldValue = prev[metric.key];
            const newValue = next[metric.key];
            if (oldValue === undefined || newValue === undefined)
                return;
            boostLines.push(`${skill.name} · ${tu(metric.label)}：${metric.format(oldValue)} → ${metric.format(newValue)}`);
        });
    });
    Object.entries(after.player).forEach(([key, newValue]) => {
        const oldValue = before.player[key];
        if (oldValue === newValue || oldValue === undefined || newValue === undefined)
            return;
        if (OVERVIEW_PLAYER_KEYS.has(key))
            return;
        boostLines.push(`${key}：${fmtDec2(oldValue)} → ${fmtDec2(newValue)}`);
    });
    return { before, after, description, boostLines, tierDiffLines: [] };
}
function createDetailHead(title, subtitle) {
    const head = document.createElement("div");
    head.className = "upgrade-detail-head";
    const h3 = document.createElement("h3");
    h3.textContent = title;
    const span = document.createElement("span");
    span.textContent = subtitle;
    head.append(h3, span);
    return head;
}
function appendDetailHint(detail, text) {
    const hint = document.createElement("p");
    hint.className = "upgrade-detail-hint";
    hint.textContent = text;
    detail.append(hint);
}
function appendStatGrid(detail, preview) {
    const grid = document.createElement("div");
    grid.className = "upgrade-stat-grid";
    OVERVIEW_STATS.forEach((stat) => {
        const before = stat.read(preview.before);
        const after = stat.read(preview.after);
        const changed = before !== after;
        const row = document.createElement("div");
        row.className = changed ? "upgrade-stat buffed" : "upgrade-stat";
        const label = document.createElement("span");
        label.className = "stat-label";
        label.textContent = tu(stat.label);
        const value = document.createElement("span");
        value.className = "stat-value";
        value.textContent = changed
            ? `${stat.format(before)} → ${stat.format(after)}`
            : stat.format(before);
        row.append(label, value);
        grid.append(row);
    });
    detail.append(grid);
}
function appendChangeList(detail, title, lines, buffed = true) {
    if (!lines.length)
        return;
    const section = document.createElement("div");
    section.className = "upgrade-detail-section";
    const h4 = document.createElement("h4");
    h4.textContent = title;
    const list = document.createElement("ul");
    list.className = "upgrade-change-list";
    lines.forEach((line) => {
        const item = document.createElement("li");
        item.className = buffed ? "upgrade-change buffed" : "upgrade-change";
        const text = document.createElement("span");
        text.textContent = line;
        item.append(text);
        list.append(item);
    });
    section.append(h4, list);
    detail.append(section);
}
function renderUpgradeOverview(detail, preview, confirmed = false) {
    detail.replaceChildren();
    detail.append(createDetailHead(tu("UPGRADE_OVERVIEW"), preview ? preview.description : tu("UPGRADE_NO_PREVIEW")));
    appendDetailHint(detail, confirmed ? tu("UPGRADE_CONFIRM_HINT") : tu("UPGRADE_SELECT_HINT"));
    appendStatGrid(detail, preview || {
        before: captureUpgradeSnapshot(),
        after: captureUpgradeSnapshot(),
        description: "",
        boostLines: [],
        tierDiffLines: [],
    });
    if (!preview)
        return;
    const boostLines = [tx(preview.description), ...preview.boostLines];
    appendChangeList(detail, tu("UPGRADE_SKILL_BOOST"), boostLines);
}
function renderSkillOverview(detail, skill, progress, preview, confirmed = false) {
    detail.replaceChildren();
    const requirement = smallUpgradeRequirement(progress.tier);
    detail.append(createDetailHead(`${skill.name} · ${progress.tier} 阶`, requirement > 0 ? `${tu("STAT_MINOR_UPGRADES")} ${progress.minorUpgrades}/${requirement}` : `${tu("STAT_TIER")} 3`));
    appendDetailHint(detail, confirmed ? tu("UPGRADE_CONFIRM_HINT") : tu("UPGRADE_SELECT_HINT"));
    const before = preview ? preview.before : captureUpgradeSnapshot();
    const after = preview ? preview.after : before;
    const skillBefore = before.skills.get(skill.id) || {};
    const skillAfter = after.skills.get(skill.id) || {};
    const grid = document.createElement("div");
    grid.className = "upgrade-stat-grid";
    SKILL_METRICS.forEach((metric) => {
        const oldValue = skillBefore[metric.key];
        const newValue = skillAfter[metric.key];
        const changed = oldValue !== newValue;
        const row = document.createElement("div");
        row.className = changed ? "upgrade-stat buffed" : "upgrade-stat";
        const label = document.createElement("span");
        label.className = "stat-label";
        label.textContent = tu(metric.label);
        const value = document.createElement("span");
        value.className = "stat-value";
        value.textContent = oldValue === undefined && newValue === undefined
            ? "—"
            : changed && oldValue !== undefined && newValue !== undefined
                ? `${metric.format(oldValue)} → ${metric.format(newValue)}`
                : metric.format(newValue ?? oldValue ?? 0);
        row.append(label, value);
        grid.append(row);
    });
    detail.append(grid);
    if (!preview)
        return;
    appendChangeList(detail, tu("UPGRADE_SKILL_BOOST"), [tx(preview.description), ...preview.boostLines]);
    if (preview.tierDescription) {
        const section = document.createElement("div");
        section.className = "upgrade-detail-section";
        const h4 = document.createElement("h4");
        h4.textContent = tu("UPGRADE_TIER_CHANGE");
        const box = document.createElement("div");
        box.className = "upgrade-tier-diff";
        const current = document.createElement("div");
        current.className = "tier-line";
        current.textContent = `${tu("UPGRADE_BEFORE")}：${preview.tierDescription.before}`;
        const next = document.createElement("div");
        next.className = "tier-line";
        next.textContent = `${tu("UPGRADE_AFTER")}：${preview.tierDescription.after}`;
        box.append(current, next);
        preview.tierDiffLines.forEach((line) => {
            const row = document.createElement("div");
            row.className = "tier-line";
            row.textContent = `· ${line}`;
            box.append(row);
        });
        section.append(h4, box);
        detail.append(section);
    }
}
function buildSkillUpgradePreview(skill, progress) {
    const requirement = smallUpgradeRequirement(progress.tier);
    const willTier = requirement > 0 && progress.minorUpgrades + 1 >= requirement;
    const nextTier = willTier ? (progress.tier === 1 ? 2 : 3) : null;
    const tierEffect = nextTier ? skill.tier_effects?.[String(nextTier)] : undefined;
    const tierLabel = nextTier ? describeSkillTierEffect(skill, nextTier) : "";
    const description = describeSmallSkillUpgrade(skill, progress);
    const preview = previewUpgradeEffect(() => {
        applySmallSkillUpgrade(skill, progress);
        if (nextTier)
            applySkillTierEffect(skill, nextTier);
    }, description);
    if (willTier && nextTier) {
        preview.tierDescription = {
            before: localizeBattleText(skill.description || ""),
            after: localizeBattleText(tierLabel),
        };
        const beforeSkill = preview.before.skills.get(skill.id) || {};
        const afterSkill = preview.after.skills.get(skill.id) || {};
        preview.tierDiffLines.push(`${tu("STAT_TIER")}：${progress.tier} → ${nextTier}`);
        Object.entries(tierEffect?.patch || {}).forEach(([key, operation]) => {
            const labelKey = TIER_FIELD_LABELS[key];
            if (!labelKey)
                return;
            const oldValue = beforeSkill[key] ?? operation.base ?? (labelKey === "FLAG_COUNT" ? 1 : 0);
            const newValue = afterSkill[key] ?? oldValue;
            if (oldValue === newValue)
                return;
            const format = labelKey === "FLAG_COOLDOWN" || labelKey === "FLAG_DURATION" ? fmtDec1 : fmtInt;
            preview.tierDiffLines.push(`${tu(labelKey)}：${format(oldValue)} → ${format(newValue)}`);
        });
        Object.entries(tierEffect?.player_patch || {}).forEach(([key, operation]) => {
            const oldValue = preview.before.player[key] ?? operation.base ?? 0;
            const newValue = preview.after.player[key] ?? oldValue;
            if (oldValue === newValue)
                return;
            preview.tierDiffLines.push(`${key}：${fmtDec2(oldValue)} → ${fmtDec2(newValue)}`);
        });
    }
    return preview;
}
/** 两阶段确认：第一次点选只预览，再点同一项才真正升级。 */
function bindUpgradeSelection(container, button, onPreview, onConfirm) {
    button.addEventListener("click", () => {
        if (container.classList.contains("upgrade-choice-locked"))
            return;
        const active = Array.from(container.querySelectorAll("button"))
            .find((item) => item.classList.contains("is-selected"));
        if (active !== button) {
            container.classList.add("has-selection");
            container.querySelectorAll("button").forEach((item) => {
                item.classList.toggle("is-selected", item === button);
                const confirm = item.querySelector(".upgrade-choice-confirm");
                if (confirm)
                    confirm.hidden = item !== button;
            });
            onPreview();
            return;
        }
        animateUpgradeChoice(container, button);
        onConfirm();
    });
}
function resetUpgradeChoices(container) {
    container.classList.remove("upgrade-choice-locked", "has-selection");
    container.querySelectorAll("button").forEach((item) => {
        item.disabled = false;
        item.classList.remove("upgrade-choice-selected", "upgrade-choice-rejected", "is-selected");
        const confirm = item.querySelector(".upgrade-choice-confirm");
        if (confirm)
            confirm.hidden = true;
    });
}
function animateUpgradeChoice(container, selected) {
    container.classList.add("upgrade-choice-locked");
    container.querySelectorAll("button").forEach((item) => {
        item.disabled = true;
        item.classList.toggle("upgrade-choice-selected", item === selected);
        item.classList.toggle("upgrade-choice-rejected", item !== selected);
    });
    playUpgradeChoiceSound();
}
function createUpgradeCard(choice) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "upgrade-choice";
    const name = document.createElement("b");
    name.textContent = choice.name;
    if (choice.once) {
        const tag = document.createElement("i");
        tag.className = "upgrade-choice-tag";
        tag.textContent = tu("UPGRADE_CARD_TAG");
        name.append(tag);
    }
    const description = document.createElement("span");
    description.textContent = choice.description;
    const confirm = document.createElement("span");
    confirm.className = "upgrade-choice-confirm";
    confirm.textContent = tu("UPGRADE_CONFIRM_HINT");
    confirm.hidden = true;
    button.append(name, description, confirm);
    return button;
}
function showWaveUpgrade() {
    resetUpgradeChoices(upgradeChoices);
    waveState = "upgrade";
    updateWaveHud();
    const choices = getAvailableUpgrades()
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
    upgradeChoices.replaceChildren();
    renderUpgradeOverview(upgradeDetail, null);
    choices.forEach((choice) => {
        const button = createUpgradeCard(choice);
        let preview = null;
        bindUpgradeSelection(upgradeChoices, button, () => {
            preview = previewUpgradeEffect(choice.apply, choice.description);
            renderUpgradeOverview(upgradeDetail, preview);
        }, () => {
            animateUpgradeChoice(upgradeChoices, button);
            pickUpgrade(choice);
            renderUpgradeOverview(upgradeDetail, preview, true);
            runLevel += 1;
            runLevelLabel.textContent = `Lv.${String(runLevel).padStart(2, "0")}`;
            playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + 25);
            window.setTimeout(() => { upgradeOverlay.hidden = true; }, 360);
            updateHud();
            showToast(tx(t("upgrade.wave_chosen", { name: choice.name })));
            waveState = "starting";
            breakTimer = 2;
            updateWaveHud();
        });
        upgradeChoices.append(button);
    });
    upgradeOverlay.hidden = false;
}
function updateWaveSpawner(dt) {
    if (duelArena || trainingMode)
        return;
    if (waveState === "starting") {
        breakTimer -= dt;
        if (breakTimer <= 0)
            startWave();
        return;
    }
    if (waveState !== "active")
        return;
    // 剧情战斗的场地效果：按波次配置周期扣血（例如配电柜过载、冷却液泄漏）
    if (storyWaves.length > 0 && storyWaveHazard) {
        storyHazardTimer -= dt;
        if (storyHazardTimer <= 0) {
            storyHazardTimer = storyWaveHazard.interval;
            if (applyPlayerDamage(storyWaveHazard.damage)) {
                addFloatingText(player.x, player.y - 58, tx("场地"), "#ffb37a");
                if (storyWaveHazard.effect) {
                    applyStoryEffect(storyWaveHazard.effect, storyWaveHazard.effect_turns || 0);
                }
            }
            if (runEnded)
                return;
        }
    }
    spawnTimer -= dt;
    if (enemiesToSpawn > 0 && spawnTimer <= 0) {
        spawnEnemyForWave();
        enemiesToSpawn -= 1;
        spawnTimer = Math.max(0.45, 1.25 - wave * 0.035);
    }
    if (enemiesToSpawn === 0 && enemies.every((enemy) => enemy.anesthetist || enemy.hp <= 0)) {
        if (storyBattle) {
            if (wave >= storyBattleTarget) {
                finishStoryBattle("win");
                return;
            }
            // 剧情战斗不给肉鸽强化：清场后短暂间歇，直接进下一波
            waveState = "starting";
            breakTimer = 2.2;
            updateWaveHud();
            return;
        }
        showWaveUpgrade();
    }
    updateWaveHud();
}
function resize() {
    const ratio = window.devicePixelRatio || 1;
    world.width = Math.floor(window.innerWidth * ratio);
    world.height = Math.floor(window.innerHeight * ratio);
    world.style.width = `${window.innerWidth}px`;
    world.style.height = `${window.innerHeight}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    minimap.width = 180;
    minimap.height = 132;
}
function showToast(message, kind = "success") {
    toast.textContent = localizeBattleText(message);
    toast.classList.toggle("warning", kind === "warning");
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2200);
}
/** 剧情战斗的负面效果（敌方技能 / 场地效果共用）。 */
function applyStoryEffect(effect, turns, source) {
    if (!effect)
        return;
    const seconds = Math.max(0.3, Math.min(10, turns || 1));
    if (effect === "眩晕" || effect === "禁锢") {
        statusEffects[effect] = Math.max(statusEffects[effect] || 0, seconds);
        addFloatingText(player.x, player.y - 52, effect, "#ffd166");
        return;
    }
    if (effect === "减速" || effect === "强力减速") {
        statusEffects[effect] = Math.max(statusEffects[effect] || 0, seconds);
        addFloatingText(player.x, player.y - 52, effect, "#8c9aff");
        return;
    }
    if (effect === "击退") {
        if (hasPlayerEffect("最后防线"))
            return;
        const originX = source?.x ?? player.x - facing.x * 40;
        /* WB3:knockbackimmune */
        const originY = source?.y ?? player.y - facing.y * 40;
        const dx = player.x - originX;
        const dy = player.y - originY;
        const length = Math.hypot(dx, dy) || 1;
        const push = Math.min(90, 26 + seconds * 60);
        player.x = Math.max(30, Math.min(map.width - 30, player.x + (dx / length) * push));
        player.y = Math.max(30, Math.min(map.height - 30, player.y + (dy / length) * push));
        addFloatingText(player.x, player.y - 52, effect, "#ffb37a");
    }
}
/**
 * 敌方剧情技能：玩家进入射程才真正释放；不在射程只做短间隔重试，
 * 不会白吃一次完整冷却。
 */
function updateStoryEnemySkill(enemy, dt) {
    const skills = enemy.storySkills;
    if (!skills || skills.length === 0 || runEnded || skillIsPaused())
        return;
    if ((enemy.effects["眩晕"] || 0) > 0)
        return;
    enemy.skillTimer = Math.max(0, (enemy.skillTimer ?? 0) - dt);
    if (enemy.skillTimer > 0)
        return;
    const index = Math.abs(enemy.storySkillIndex || 0) % skills.length;
    enemy.storySkillIndex = index + 1;
    const skill = normalizeStorySkill(skills[index]);
    const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    if (distance > skill.radius) {
        enemy.skillTimer = 0.6;
        return;
    }
    enemy.skillTimer = skill.cooldown;
    let damage = skill.damage;
    if (skill.effect === "斩杀") {
        // 残血时伤害递增，对应「对残血目标有极高斩杀概率」
        const missing = 1 - playerState.hp / Math.max(1, playerState.maxHp);
        damage = Math.round(damage * (1 + missing * 2));
    }
    skillVisuals.push({
        type: "beam", x: enemy.x, y: enemy.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.24, color: "#ff8a5c",
    });
    if (skill.name) {
        addFloatingText(enemy.x, enemy.y - 50, skill.name, "#ffd166");
        showToast(`${enemy.name || ""} · ${skill.name}`, "warning");
    }
    if (!applyPlayerDamage(damage, enemy))
        return;
    if (skill.effect)
        applyStoryEffect(skill.effect, skill.effectTurns, enemy);
}
/** 剧情战斗结束：带结果跳回剧情页，由剧情引擎决定下一节点。 */
function finishStoryBattle(result) {
    if (!storyBattle || storyBattleDone)
        return;
    storyBattleDone = true;
    runEnded = true;
    keys.clear();
    touchKeys.clear();
    const separator = storyBattle.return_url.includes("?") ? "&" : "?";
    const target = `${storyBattle.return_url}${separator}result=${result}&waves=${wave}`;
    showToast(result === "win" ? tx("战斗胜利") : tx("战斗失败"), result === "win" ? "success" : "warning");
    // 用 replace：避免战斗页留在历史记录里，按浏览器返回又回到战斗并重复判胜负
    window.setTimeout(() => {
        window.location.replace(target);
    }, 260);
}
function finishRun(deathCause) {
    // 死亡之歌：消耗一次充能后免死，最大生命值当前值与后续增长都永久翻倍。
    if (deathSongCharges > 0 && !runEnded) {
        deathSongCharges -= 1;
        maxHpGrowthMultiplier *= 2;
        const newMax = Math.round(playerState.maxHp * 2);
        const heal = newMax - playerState.maxHp;
        playerState.maxHp = newMax;
        playerState.hp = newMax;
        playerState.shield = 0;
        lifestealSuppressionTimer = 0;
        addFloatingText(player.x, player.y - 60, t("float.death_song"), "#ffd75e");
        showToast(t("skill.blood_death_song", { maxHp: newMax }), "warning");
        updateHud();
        return;
    }
    if (onlineDuel) {
        finishOnlineDuel(false);
        return;
    }
    if (config.duel) {
        finishDuelRound(false);
        return;
    }
    if (storyBattle) {
        // 剧情战斗不打肉鸽结算，胜负交给剧情进度
        finishStoryBattle("lose");
        return;
    }
    runEnded = true;
    keys.clear();
    touchKeys.clear();
    deathEffectStartedAt = performance.now();
    finalWaveLabel.textContent = String(wave);
    waveSubtitle.textContent = tx("探索者已被击败");
    runOverTitle.textContent = locale.ui.RUN_ENDED || "游戏结束";
    runOverDescription.hidden = true;
    runDeathDescription.textContent = (locale.ui.RUN_DEATH_WAVE_REASON || "你在第{wave}波，{cause}")
        .replace("{wave}", String(wave))
        .replace("{cause}", deathCause || locale.ui.RUN_DEATH_MAP || "被场地效果击败了");
    runDeathDescription.hidden = false;
    renderRunKillBreakdown();
    runOverHome.href = "/";
    runOverHome.textContent = locale.ui.BACK_HOME || "返回首页";
    runOverOverlay.classList.add("is-death-screen");
    startHeroDeathQuote();
    runOverOverlay.hidden = false;
    settleRunCoins();
}
/* ---------- 1.7.0：单机肉鸽金币结算 ---------- */
/** 本局编号：阵亡结算与中途退出结算共用，服务端按编号去重，不会二次发币。 */
const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
/** 本局累计击杀数：金币 = 到达波次 × 10 + 击杀 × 1（上限由服务端限制）。 */
let runKills = 0;
const runKillBreakdown = {
    grunt: 0,
    runner: 0,
    brute: 0,
    doctor: 0,
    anesthetist: 0,
    gymRusher: 0,
    boss: 0,
};
let coinsSettled = false;
/** 人机对抗、联机与剧情战斗都不结算肉鸽金币（剧情奖励走 /api/story/reward）。 */
function coinSettlementEnabled() {
    return !config.duel && !config.multiplayer && !storyBattle && !trainingMode;
}
function renderRunKillBreakdown() {
    if (!runKillStats || !runKillList)
        return;
    const labelKeys = {
        grunt: "RUN_KILL_GRUNT",
        runner: "RUN_KILL_RUNNER",
        brute: "RUN_KILL_BRUTE",
        doctor: "RUN_KILL_DOCTOR",
        anesthetist: "RUN_KILL_ANESTHETIST",
        gymRusher: "RUN_KILL_GYM_RUSHER",
        boss: "RUN_KILL_BOSS",
    };
    runKillList.replaceChildren();
    const entries = Object.entries(runKillBreakdown);
    const killed = entries.filter(([, count]) => count > 0);
    if (!killed.length) {
        const empty = document.createElement("li");
        empty.className = "run-kill-empty";
        empty.textContent = locale.ui.RUN_KILLS_EMPTY || "本局没有击杀怪物";
        runKillList.append(empty);
    }
    else {
        killed.forEach(([category, count]) => {
            const row = document.createElement("li");
            const label = document.createElement("span");
            const value = document.createElement("b");
            label.textContent = locale.ui[labelKeys[category]] || category;
            value.textContent = String(count);
            row.append(label, value);
            runKillList.append(row);
        });
    }
    runKillStats.hidden = false;
}
function finishOnlineDuel(won) {
    if (!onlineDuel || runEnded)
        return;
    runEnded = true;
    keys.clear();
    touchKeys.clear();
    basicAttackHeld = false;
    const multiplayer = config.multiplayer;
    if (multiplayer) {
        void fetch(`/api/mp/rooms/${encodeURIComponent(multiplayer.room_id)}/leave`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ player_id: multiplayer.player_id }),
        }).then(async (response) => {
            const result = await response.json();
            if (!response.ok || !result.ok)
                throw new Error(result.error || "离开联机房间失败。");
        }).catch((error) => {
            console.warn("Could not leave the completed online duel room.", error);
        });
    }
    try {
        localStorage.removeItem("2d-da-jibai-lobby");
    }
    catch (error) {
        console.warn("Could not clear the completed online duel session.", error);
    }
    const title = document.querySelector("#run-over-title");
    const description = document.querySelector("#run-over-description");
    if (title)
        title.textContent = locale.ui[won ? "MP_PVP_WIN" : "MP_PVP_LOSS"] || (won ? "胜利" : "失败");
    if (description)
        description.textContent = locale.ui[won ? "MP_PVP_WIN_HINT" : "MP_PVP_LOSS_HINT"] || "";
    retryRunButton.textContent = locale.ui.MP_BACK_LOBBY || "返回联机大厅";
    if (!won)
        startHeroDeathQuote();
    runOverOverlay.hidden = false;
}
function showRunCoins(payload) {
    if (!runOverCoins)
        return;
    const gained = Math.max(0, Math.round(Number(payload.gained) || 0));
    if (gained <= 0) {
        runOverCoins.textContent = t("reward.run_empty");
    }
    else if (payload.infinite_coins) {
        runOverCoins.textContent = t("reward.run_infinite", { coins: gained });
    }
    else {
        runOverCoins.textContent = t("reward.run_gain", {
            coins: gained,
            total: Math.round(Number(payload.coins) || 0),
        });
    }
    runOverCoins.hidden = false;
}
/**
 * 结算本局金币。
 * @param leaving 页面即将跳转或关闭，用 sendBeacon 保证请求能发出去
 */
function settleRunCoins(leaving = false) {
    if (!coinSettlementEnabled() || coinsSettled)
        return;
    coinsSettled = true;
    const body = JSON.stringify({ run_id: runId, wave, kills: runKills });
    if (leaving && typeof navigator.sendBeacon === "function") {
        try {
            if (navigator.sendBeacon("/api/run/settle", new Blob([body], { type: "application/json" })))
                return;
        }
        catch {
            /* sendBeacon 不可用时退回 fetch */
        }
    }
    void fetch("/api/run/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
    }).then((response) => response.json()).then((payload) => {
        if (payload && payload.ok)
            showRunCoins(payload);
    }).catch(() => {
        /* 结算失败不影响本局游戏 */
    });
}
/** 中途退出（点返回按钮或关闭页面）也要结算本局金币。 */
function bindCoinSettlement() {
    if (!coinSettlementEnabled())
        return;
    document.addEventListener("click", (event) => {
        const target = event.target;
        if (target instanceof Element && target.closest("a[href]"))
            settleRunCoins(true);
    }, true);
    window.addEventListener("pagehide", () => settleRunCoins(true));
}
function finishDuelRound(playerWon) {
    if (!config.duel || !duelRoundActive || runEnded)
        return;
    duelRoundActive = false;
    if (playerWon)
        duelPlayerScore += 1;
    else
        duelBotScore += 1;
    keys.clear();
    touchKeys.clear();
    basicAttackTimer = 0;
    updateDuelHud();
    if (duelPlayerScore >= 4 || duelBotScore >= 4) {
        runEnded = true;
        if (duelUpgradeOverlay)
            duelUpgradeOverlay.hidden = true;
        const won = duelPlayerScore >= 4;
        const title = document.querySelector("#run-over-title");
        const description = document.querySelector("#run-over-description");
        if (title)
            title.textContent = won ? tx("竞技胜利") : tx("挑战失败");
        if (description)
            description.textContent = t(won ? "duel.final_win" : "duel.final_loss", { score: duelPlayerScore, opponent: duelBotScore });
        retryRunButton.textContent = tx("再战一局");
        if (!won)
            startHeroDeathQuote();
        runOverOverlay.hidden = false;
        return;
    }
    showDuelUpgrade();
}
function showDuelUpgrade() {
    if (duelUpgradeChoices)
        resetUpgradeChoices(duelUpgradeChoices);
    if (!duelUpgradeOverlay || !duelUpgradeChoices || !duelUpgradeTitle || !duelUpgradeSubtitle || !duelCountdown) {
        throw new Error("Duel upgrade interface is missing from the battle page.");
    }
    duelBreakRemaining = 10;
    duelUpgradePicked = false;
    duelSelectedChoice = null;
    duelUpgradeTitle.textContent = tx(t("duel.round_over", { round: duelRound }));
    duelUpgradeSubtitle.textContent = tx("选择一项强化，十秒后自动开始下一回合。");
    duelUpgradeChoicesCurrent = getAvailableUpgrades(true)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
    duelUpgradeChoices.replaceChildren();
    if (duelUpgradeDetail)
        renderUpgradeOverview(duelUpgradeDetail, null);
    duelUpgradeChoicesCurrent.forEach((choice) => {
        const button = createUpgradeCard(choice);
        let preview = null;
        bindUpgradeSelection(duelUpgradeChoices, button, () => {
            duelSelectedChoice = choice;
            preview = previewUpgradeEffect(choice.apply, choice.description);
            if (duelUpgradeDetail)
                renderUpgradeOverview(duelUpgradeDetail, preview);
        }, () => {
            if (duelUpgradePicked || duelRoundActive)
                return;
            animateUpgradeChoice(duelUpgradeChoices, button);
            pickUpgrade(choice);
            duelUpgradePicked = true;
            duelSelectedChoice = null;
            if (duelUpgradeDetail)
                renderUpgradeOverview(duelUpgradeDetail, preview, true);
            duelUpgradeSubtitle.textContent = tx(t("duel.upgrade_chosen", { name: choice.name }));
            window.setTimeout(() => { duelUpgradeOverlay.hidden = true; }, 360);
            updateHud();
        });
        duelUpgradeChoices.append(button);
    });
    duelUpgradeOverlay.hidden = false;
    updateDuelHud();
}
function updateDuelBreak(dt) {
    if (!config.duel || duelRoundActive || runEnded || duelBreakRemaining <= 0)
        return;
    duelBreakRemaining = Math.max(0, duelBreakRemaining - dt);
    if (duelCountdown)
        duelCountdown.textContent = String(Math.ceil(duelBreakRemaining));
    if (duelBreakRemaining === 0) {
        if (!duelUpgradePicked && duelUpgradeChoicesCurrent.length) {
            const fallback = duelSelectedChoice || duelUpgradeChoicesCurrent[Math.floor(Math.random() * duelUpgradeChoicesCurrent.length)];
            pickUpgrade(fallback);
        }
        duelSelectedChoice = null;
        duelRound += 1;
        startDuelRound();
    }
    updateDuelHud();
}
function updateHud() {
    const energy = Math.floor(playerState.energy);
    const hp = Math.max(0, Math.floor(playerState.hp));
    const shield = Math.max(0, Math.floor(playerState.shield));
    const displayedMaxHp = playerState.maxHp + shield;
    hpBar.style.width = `${hp / displayedMaxHp * 100}%`;
    shieldBar.style.left = `${hp / displayedMaxHp * 100}%`;
    shieldBar.style.width = `${shield / displayedMaxHp * 100}%`;
    energyBar.style.width = `${energy / playerState.maxEnergy * 100}%`;
    hpLabel.textContent = shield > 0
        ? `${hp} + ${shield} / ${playerState.maxHp}`
        : `${hp} / ${playerState.maxHp}`;
    if (energy !== lastHudEnergy) {
        energyLabel.textContent = `${energy} / ${playerState.maxEnergy}`;
        lastHudEnergy = energy;
    }
    lootCountLabel.textContent = `${lootCollected}`;
    const traits = t("hud.traits", {
        speed: playerState.attackSpeed.toFixed(1),
        defense: Math.round(playerState.damageReduction * 100),
        lifesteal: Math.round(playerState.lifesteal * 100),
        dodge: Math.round(playerState.dodgeChance * 100),
    });
    const formName = locale.heroes[config.heroId]?.forms?.[dualToneForm];
    combatTraitsLabel.textContent = isDualToneHero() && formName
        ? `${traits} · ${t("dual_tone.form_label", { form: formName })}`
        : traits;
    skillExperienceBar.style.width = `${skillExperience / skillExperienceThreshold * 100}%`;
    skillExperienceLabel.textContent = `Lv.${skillExperienceLevel} · ${skillExperience} / ${skillExperienceThreshold}`;
    skillButtons.forEach((button, index) => {
        const skill = config.skills[index];
        const progress = skill ? skillProgress.get(skill.id) : undefined;
        const rankLabel = button.querySelector(".skill-rank");
        if (!skill || !progress || !rankLabel)
            return;
        const required = progress.tier === 1 ? 3 : progress.tier === 2 ? 4 : 0;
        rankLabel.textContent = required
            ? tx(t("skill.rank_progress", { tier: progress.tier, current: progress.minorUpgrades, required }))
            : t("skill.rank_full");
    });
    const basicCooldown = basicAttackButton.querySelector(".skill-cooldown");
    if (basicCooldown) {
        basicCooldown.textContent = basicAttackTimer > 0 ? `${basicAttackTimer.toFixed(1)}s` : "";
    }
    const basicDescription = basicAttackButton.querySelector("small");
    if (basicDescription) {
        const rate = getEffectiveAttackSpeed();
        const label = tx(duelArena ? t("basic.rate_duel", { rate: rate.toFixed(1) }) : t("basic.rate_rogue", { rate: rate.toFixed(1) }));
        if (basicDescription.textContent !== label)
            basicDescription.textContent = label;
    }
}
const ATTACK_SPEED_BASE_CAP = 3.5;
function getLifestealCap() {
    if (lifestealCapOverride !== undefined)
        return lifestealCapOverride;
    if (heroPassive.lifesteal_cap !== undefined)
        return heroPassive.lifesteal_cap;
    return passiveUncapped("lifesteal") ? Infinity : LIFESTEAL_BASE_CAP;
}
/* WB3:lifestealcap */
function getAttackSpeedCap() {
    return passiveUncapped("attack_speed") ? Infinity : ATTACK_SPEED_BASE_CAP;
}
function getEffectiveAttackSpeed() {
    const haste = (statusEffects["加速"] || 0) > 0 || (statusEffects["攻速加成"] || 0) > 0;
    return Math.min(getAttackSpeedCap(), playerState.attackSpeed * (haste ? 1.3 : 1)) *
        bandAttackSpeedMultiplier() *
        adrenalineAttackSpeedMultiplier() * (schoolClassDuration > 0 ? 0.5 : 1);
}
function getBasicAttackCooldown() {
    if (heroPassive.id === "dualblade_fast" && dualbladeFastTimer > 0) {
        return (heroPassive.fast_attack_cooldown || 0.05) * (dualbladeBig ? 2 : 1);
    }
    // 篮球少年：普攻攻速改为篮球射速
    if (heroPassive.id === "bball_magazine") {
        const fireRate = bballShooterTimer > 0 ? bballShooterFireRate : (heroPassive.fire_rate || 5);
        return (1 / fireRate) * (dualbladeBig ? 2 : 1);
    }
    return (1 / getEffectiveAttackSpeed()) * (dualbladeBig ? 2 : 1);
}
function skillIsPaused() {
    return !skillUpgradeOverlay.hidden || !upgradeOverlay.hidden ||
        !!duelUpgradeOverlay && !duelUpgradeOverlay.hidden ||
        !!pauseOverlay && !pauseOverlay.hidden;
}
function togglePause() {
    if (config.multiplayer || config.duel || runEnded || !pauseOverlay)
        return;
    if (!pauseOverlay.hidden) {
        if (pauseAnimationFrame)
            cancelAnimationFrame(pauseAnimationFrame);
        pauseAnimationFrame = 0;
        pauseOverlay.classList.remove("is-open");
        pauseOverlay.hidden = true;
        pauseToggle?.setAttribute("aria-pressed", "false");
        keys.clear();
        touchKeys.clear();
        return;
    }
    if (!skillUpgradeOverlay.hidden || !upgradeOverlay.hidden)
        return;
    renderPauseStats();
    pauseOverlay.classList.remove("is-open");
    pauseOverlay.hidden = false;
    pauseAnimationFrame = requestAnimationFrame(() => {
        pauseAnimationFrame = 0;
        if (pauseOverlay && !pauseOverlay.hidden)
            pauseOverlay.classList.add("is-open");
    });
    pauseToggle?.setAttribute("aria-pressed", "true");
    keys.clear();
    touchKeys.clear();
}
/** 暂停面板的战况与属性总览（1.7.5）。 */
function renderPauseStats() {
    if (!pauseStats)
        return;
    const rows = [
        [t("pause_stats.wave"), String(wave)],
        [t("pause_stats.kills"), String(runKills)],
        [t("pause_stats.passive_kills"), String(passiveState.kills)],
        [t("pause_stats.damage"), `${Math.round(playerState.damageMultiplier * 100)}%`],
        [t("pause_stats.attack_speed"), `${playerState.attackSpeed.toFixed(1)} /s`],
        [t("pause_stats.defense"), `${Math.round(playerState.damageReduction * 100)}%`],
        [t("pause_stats.lifesteal"), `${Math.round(playerState.lifesteal * 100)}%`],
        [t("pause_stats.dodge"), `${Math.round(playerState.dodgeChance * 100)}%`],
        [t("pause_stats.crit"), `${Math.round(playerState.critChance * 100)}%`],
        [t("pause_stats.range"), String(heroCombat.basic_range + playerState.passiveRangeBonus)],
        [t("pause_stats.energy_regen"), `${playerState.energyRegen.toFixed(1)} /s`],
        [t("pause_stats.supplies"), String(lootCollected)],
        [t("pause_stats.tech_attack"), `+${playerState.equipmentAttackBonus}`],
    ];
    pauseStats.replaceChildren(...rows.map(([label, value]) => {
        const item = document.createElement("div");
        item.className = "pause-stat";
        const dt = document.createElement("dt");
        dt.textContent = label;
        const dd = document.createElement("dd");
        dd.textContent = value;
        item.append(dt, dd);
        return item;
    }));
    if (pauseUpgradeList) {
        const allChoices = [...upgradePool, ...(heroUpgradePool[config.heroId] || [])];
        const picked = [...selectedUpgradeCounts.entries()]
            .map(([id, count]) => ({
            card: allChoices.find((choice) => choice.id === id),
            count,
        }))
            .filter((entry) => !!entry.card);
        const renderChoices = (entries, list) => {
            if (!list)
                return;
            list.replaceChildren(...entries.map(({ card, count }) => {
                const item = document.createElement("div");
                item.className = "pause-upgrade-item";
                const name = document.createElement("b");
                name.textContent = card.name;
                const countLabel = document.createElement("i");
                countLabel.className = "pause-upgrade-count";
                countLabel.textContent = `×${count}`;
                name.append(countLabel);
                const desc = document.createElement("span");
                desc.textContent = card.description;
                item.append(name, desc);
                return item;
            }));
        };
        renderChoices(picked.filter(({ card }) => !card.heroId), pauseUpgradeList);
        renderChoices(picked.filter(({ card }) => !!card.heroId), pauseHeroUpgradeList);
        if (pauseUpgradeSection)
            pauseUpgradeSection.hidden = picked.length === 0;
    }
}
function grantSkillExperience(amount, x, y) {
    skillExperience += amount;
    addFloatingText(x, y - 42, t("float.skill_exp", { amount }), "#ffe45c");
    while (skillExperience >= skillExperienceThreshold) {
        skillExperience -= skillExperienceThreshold;
        skillExperienceLevel += 1;
        pendingSkillChoices += 1;
        skillExperienceThreshold += 30;
    }
    updateHud();
    if (pendingSkillChoices > 0 && skillUpgradeOverlay.hidden)
        showSkillUpgrade();
}
function smallUpgradeRequirement(tier) {
    return tier === 1 ? 3 : tier === 2 ? 4 : 0;
}
function describeSmallSkillUpgrade(skill, progress) {
    const stage = progress.minorUpgrades % 3;
    if (stage === 0 && skill.damage > 0)
        return "伤害小幅提升";
    if (stage === 1 && skill.radius !== undefined)
        return "作用范围 +12";
    if (stage === 2 && skill.effect_turns > 0)
        return "效果持续时间 +0.5 秒";
    if (skill.dash_range !== undefined && stage !== 2)
        return "技能距离 +15";
    if (skill.shield !== undefined)
        return "护盾值 +5";
    return "技能冷却 -0.4 秒";
}
function describeSkillTierEffect(skill, tier) {
    return skill.tier_effects?.[String(tier)]?.label || "解锁新的技能效果";
}
function applyTierPatch(patch, read, write) {
    if (!patch)
        return;
    Object.entries(patch).forEach(([key, operation]) => {
        const current = read(key) ?? operation.base ?? 0;
        if (operation.set !== undefined) {
            write(key, operation.set);
            return;
        }
        if (operation.scale !== undefined) {
            const scaled = current * operation.scale;
            write(key, operation.round === false ? Math.round(scaled * 100) / 100 : Math.round(scaled));
            return;
        }
        if (operation.add !== undefined)
            write(key, current + operation.add);
    });
}
function applySkillTierEffect(skill, tier) {
    const tierEffect = skill.tier_effects?.[String(tier)];
    const mutableSkill = skill;
    const mutablePlayer = playerState;
    applyTierPatch(tierEffect?.patch, (key) => typeof mutableSkill[key] === "number" ? mutableSkill[key] : undefined, (key, value) => { mutableSkill[key] = value; });
    applyTierPatch(tierEffect?.player_patch, (key) => typeof mutablePlayer[key] === "number" ? mutablePlayer[key] : undefined, (key, value) => { mutablePlayer[key] = value; });
    return tierEffect?.label || "技能效果强化";
}
function applySmallSkillUpgrade(skill, progress) {
    const stage = progress.minorUpgrades % 3;
    if (stage === 0 && skill.damage > 0) {
        const bonus = Math.max(2, Math.round(skill.damage * 0.08));
        skill.damage += bonus;
        return `伤害 +${bonus}`;
    }
    if (stage === 1 && skill.radius !== undefined) {
        skill.radius += 12;
        return "作用范围 +12";
    }
    if (stage === 2 && skill.effect_turns > 0) {
        skill.effect_turns += 0.5;
        return "效果持续时间 +0.5 秒";
    }
    if (skill.dash_range !== undefined && stage !== 2) {
        skill.dash_range += 15;
        return "技能距离 +15";
    }
    if (skill.shield !== undefined) {
        skill.shield += 5;
        return "护盾值 +5";
    }
    skill.cooldown = Math.max(2, skill.cooldown - 0.4);
    return "技能冷却 -0.4 秒";
}
function showSkillUpgrade() {
    resetUpgradeChoices(skillUpgradeChoices);
    keys.clear();
    touchKeys.clear();
    skillUpgradeTitle.textContent = tx(t("skill.upgrade_title", { level: skillExperienceLevel }));
    skillUpgradeSubtitle.textContent = tx(t("skill.upgrade_help", { count: pendingSkillChoices }));
    skillUpgradeChoices.replaceChildren();
    const firstSkill = config.skills.find((item) => skillProgress.has(item.id)) || config.skills[0];
    const firstProgress = firstSkill
        ? skillProgress.get(firstSkill.id) || { tier: 1, minorUpgrades: 0 }
        : { tier: 1, minorUpgrades: 0 };
    if (firstSkill)
        renderSkillOverview(skillUpgradeDetail, firstSkill, firstProgress, null);
    config.skills.forEach((skill) => {
        const progress = skillProgress.get(skill.id);
        if (!progress)
            return;
        const requirement = smallUpgradeRequirement(progress.tier);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "upgrade-choice skill-upgrade-choice";
        const title = document.createElement("b");
        title.textContent = `${skill.name} · ${progress.tier} 阶`;
        const description = document.createElement("span");
        description.textContent = localizeBattleText(requirement
            ? progress.minorUpgrades + 1 >= requirement
                ? `小强化：${describeSmallSkillUpgrade(skill, progress)}。本次升阶将解锁：${describeSkillTierEffect(skill, (progress.tier + 1))}。`
                : `小强化：${describeSmallSkillUpgrade(skill, progress)}（${progress.minorUpgrades + 1}/${requirement}），逐步解锁新的技能效果。`
            : "技能已达 3 阶；本次继续获得一项小强化。");
        const confirm = document.createElement("span");
        confirm.className = "upgrade-choice-confirm";
        confirm.textContent = tu("UPGRADE_CONFIRM_HINT");
        confirm.hidden = true;
        button.append(title, description, confirm);
        let preview = null;
        bindUpgradeSelection(skillUpgradeChoices, button, () => {
            preview = buildSkillUpgradePreview(skill, progress);
            renderSkillOverview(skillUpgradeDetail, skill, progress, preview);
        }, () => {
            animateUpgradeChoice(skillUpgradeChoices, button);
            const improvement = applySmallSkillUpgrade(skill, progress);
            let message = `${skill.name}：${improvement}`;
            if (requirement > 0) {
                progress.minorUpgrades += 1;
                if (progress.minorUpgrades >= requirement) {
                    const newTier = progress.tier === 1 ? 2 : 3;
                    progress.tier = newTier;
                    progress.minorUpgrades = 0;
                    const tierEffect = applySkillTierEffect(skill, newTier);
                    message += `；升至 ${progress.tier} 阶，解锁：${tierEffect}`;
                }
            }
            renderSkillOverview(skillUpgradeDetail, skill, progress, preview, true);
            pendingSkillChoices = Math.max(0, pendingSkillChoices - 1);
            updateHud();
            window.setTimeout(() => {
                if (pendingSkillChoices > 0) {
                    showSkillUpgrade();
                }
                else {
                    skillUpgradeOverlay.hidden = true;
                    showToast(tx(t("skill.upgrade_done", { message })));
                }
            }, 360);
        });
        skillUpgradeChoices.append(button);
    });
    skillUpgradeOverlay.hidden = false;
}
window.addEventListener("resize", resize);
resize();
function roundedRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
}
function drawMapBase() {
    context.fillStyle = mapTheme === "hospital" ? "#17232e"
        : mapTheme === "music" ? "#191426"
            : mapTheme === "gym" ? "#1d171b"
                : mapTheme === "airport" ? "#15202a"
                    : mapTheme === "station" ? "#0e1720"
                        : mapTheme === "school" ? "#172321"
                            : mapTheme === "ancient_town" ? "#281c1a"
                                : mapTheme === "windy_valley" ? "#1b2926"
                                    : mapTheme === "neon_beach" ? "#142631" : "#111827";
    context.fillRect(0, 0, map.width, map.height);
    context.strokeStyle = mapTheme === "hospital" ? "#29404a"
        : mapTheme === "music" ? "#37294a"
            : mapTheme === "gym" ? "#443331"
                : mapTheme === "airport" ? "#263c50"
                    : mapTheme === "station" ? "#1d2f3d"
                        : mapTheme === "school" ? "#30463d"
                            : mapTheme === "ancient_town" ? "#493438"
                                : mapTheme === "windy_valley" ? "#354640"
                                    : mapTheme === "neon_beach" ? "#285064" : "#20303a";
    context.lineWidth = 1;
    for (let x = 0; x <= map.width; x += 64) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, map.height);
        context.stroke();
    }
    for (let y = 0; y <= map.height; y += 64) {
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(map.width, y);
        context.stroke();
    }
    if (mapTheme === "airport")
        drawAirportRunways();
    if (mapTheme === "station")
        drawStationTracks();
    if (!duelArena)
        roads.forEach((road) => {
            context.fillStyle = mapTheme === "hospital" ? "#22333a"
                : mapTheme === "music" ? "#292039"
                    : mapTheme === "gym" ? "#302528"
                        : mapTheme === "school" ? "#263034" : "#1a2530";
            context.fillRect(road.x, road.y, road.w, road.h);
            context.strokeStyle = mapTheme === "hospital" ? "#52777b"
                : mapTheme === "music" ? "#755386"
                    : mapTheme === "gym" ? "#76504b"
                        : mapTheme === "school" ? "#60705d" : "#34434b";
            context.setLineDash([18, 20]);
            context.lineWidth = 2;
            context.beginPath();
            if (road.w > road.h) {
                context.moveTo(road.x, road.y + road.h / 2);
                context.lineTo(road.x + road.w, road.y + road.h / 2);
            }
            else {
                context.moveTo(road.x + road.w / 2, road.y);
                context.lineTo(road.x + road.w / 2, road.y + road.h);
            }
            context.stroke();
            context.setLineDash([]);
        });
    if (mapTheme === "neon_beach") {
        context.fillStyle = "#d7b979";
        context.fillRect(0, 1350, map.width, 310);
        context.fillStyle = "#dff0c0";
        context.fillRect(0, 1638, map.width, 26);
        context.fillStyle = "#17617a";
        context.fillRect(0, 1660, map.width, map.height - 1660);
        context.strokeStyle = "#65c8c0";
        context.lineWidth = 3;
        for (let y = 1690; y < map.height; y += 72) {
            context.beginPath();
            for (let x = 0; x <= map.width; x += 32) {
                const waveY = y + Math.sin(x / 88 + y / 30) * 7;
                if (x === 0)
                    context.moveTo(x, waveY);
                else
                    context.lineTo(x, waveY);
            }
            context.stroke();
        }
    }
    if (duelArena || arena) {
        context.save();
        context.strokeStyle = "#49e6e055";
        context.lineWidth = 5;
        context.beginPath();
        context.ellipse(map.width / 2, map.height / 2, 420, 280, 0, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = "#ff4fa344";
        context.lineWidth = 2;
        context.beginPath();
        context.ellipse(map.width / 2, map.height / 2, 340, 220, 0, 0, Math.PI * 2);
        context.stroke();
        context.restore();
    }
    if (!duelArena)
        obstacles.forEach((obstacle, index) => {
            if (obstacle.type === "barrier") {
                roundedRect(context, obstacle.x, obstacle.y, obstacle.w, obstacle.h, 7);
                context.fillStyle = "#bf526d";
                context.fill();
                context.strokeStyle = "#ff8b9d";
                context.lineWidth = 3;
                context.stroke();
                context.fillStyle = "#ffd3a2";
                for (let i = 8; i < obstacle.w; i += 28) {
                    context.fillRect(obstacle.x + i, obstacle.y + 5, 8, Math.max(4, obstacle.h - 10));
                }
                return;
            }
            roundedRect(context, obstacle.x, obstacle.y, obstacle.w, obstacle.h, 12);
            context.fillStyle = mapTheme === "hospital" ? "#354651"
                : mapTheme === "music" ? "#443653"
                    : mapTheme === "gym" ? "#4a3839"
                        : mapTheme === "airport" ? "#3a4b5a"
                            : mapTheme === "station" ? "#2b3d4d"
                                : mapTheme === "school" ? "#35463f"
                                    : mapTheme === "ancient_town" ? "#633e37"
                                        : mapTheme === "windy_valley" ? "#4b5146"
                                            : mapTheme === "neon_beach" ? "#355565" : "#252d3c";
            context.fill();
            context.strokeStyle = mapTheme === "hospital" ? "#70a2a5"
                : mapTheme === "music" ? "#b47dcb"
                    : mapTheme === "gym" ? "#c26d58"
                        : mapTheme === "airport" ? "#93adbe"
                            : mapTheme === "station" ? "#7fa3bd"
                                : mapTheme === "school" ? "#a5c27d"
                                    : mapTheme === "ancient_town" ? "#d99b59"
                                        : mapTheme === "windy_valley" ? "#a7bd8a"
                                            : mapTheme === "neon_beach" ? "#5ce0d4" : "#465365";
            context.lineWidth = 4;
            context.stroke();
            context.fillStyle = mapTheme === "hospital" ? "#45616b"
                : mapTheme === "music" ? "#644b74"
                    : mapTheme === "gym" ? "#654745"
                        : mapTheme === "airport" ? "#506579"
                            : mapTheme === "station" ? "#3d5468"
                                : mapTheme === "school" ? "#4a5b4c"
                                    : mapTheme === "ancient_town" ? "#815044"
                                        : mapTheme === "windy_valley" ? "#626657"
                                            : mapTheme === "neon_beach" ? "#426879" : "#313c4d";
            context.fillRect(obstacle.x + 12, obstacle.y + 12, obstacle.w - 24, 28);
            context.fillStyle = mapTheme === "hospital" ? "#d3eff0"
                : mapTheme === "music" ? "#f0d8ff"
                    : mapTheme === "gym" ? "#ffe1cf"
                        : mapTheme === "airport" ? "#e0efff"
                            : mapTheme === "station" ? "#dcecf8"
                                : mapTheme === "school" ? "#e5f1cf" : "#738091";
            context.font = "13px sans-serif";
            context.fillText(locale.battle.obstacles[obstacle.name] || obstacle.name, obstacle.x + 22, obstacle.y + 31);
            context.strokeStyle = mapTheme === "hospital"
                ? index % 2 ? "#4f8988" : "#5680a0"
                : mapTheme === "music"
                    ? index % 2 ? "#8855a0" : "#b06b9c"
                    : mapTheme === "gym"
                        ? index % 2 ? "#9c5049" : "#7c5b47"
                        : mapTheme === "ancient_town"
                            ? index % 2 ? "#bc654a" : "#e2a35a"
                            : mapTheme === "windy_valley"
                                ? index % 2 ? "#6d7565" : "#9bab7d"
                                : mapTheme === "neon_beach"
                                    ? index % 2 ? "#42a7ae" : "#ff9c79"
                                    : mapTheme === "airport"
                                        ? index % 2 ? "#5d819c" : "#7e9cae"
                                        : mapTheme === "school"
                                            ? index % 2 ? "#77885b" : "#526d61"
                                            : index % 2 ? "#31585a" : "#4c3e65";
            context.lineWidth = 2;
            for (let x = obstacle.x + 25; x < obstacle.x + obstacle.w - 20; x += 54) {
                context.beginPath();
                context.moveTo(x, obstacle.y + 58);
                context.lineTo(x, obstacle.y + obstacle.h - 20);
                context.stroke();
            }
            for (let y = obstacle.y + 72; y < obstacle.y + obstacle.h - 16; y += 58) {
                context.beginPath();
                context.moveTo(obstacle.x + 20, y);
                context.lineTo(obstacle.x + obstacle.w - 20, y);
                context.stroke();
            }
            context.fillStyle = "#121923";
            context.fillRect(obstacle.x + obstacle.w / 2 - 18, obstacle.y + obstacle.h - 20, 36, 20);
            if (mapTheme === "ancient_town") {
                context.fillStyle = "#a44738";
                context.fillRect(obstacle.x + 18, obstacle.y + 44, obstacle.w - 36, 8);
                context.fillStyle = "#ffd27a";
                context.fillRect(obstacle.x + obstacle.w - 30, obstacle.y + 20, 5, 12);
            }
            if (mapTheme === "hospital") {
                context.fillStyle = "#9ef6ed";
                context.fillRect(obstacle.x + obstacle.w - 42, obstacle.y + 17, 4, 18);
                context.fillRect(obstacle.x + obstacle.w - 49, obstacle.y + 24, 18, 4);
            }
        });
    context.strokeStyle = "#49e6e0";
    context.lineWidth = 8;
    context.strokeRect(4, 4, map.width - 8, map.height - 8);
}
function drawMap() {
    if (!staticMapLayer) {
        const layer = document.createElement("canvas");
        layer.width = map.width;
        layer.height = map.height;
        const layerContext = layer.getContext("2d");
        if (!layerContext)
            throw new Error("Unable to create the static map canvas.");
        const screenContext = context;
        staticMapLayer = layer;
        context = layerContext;
        try {
            drawMapBase();
        }
        catch (error) {
            staticMapLayer = undefined;
            throw error;
        }
        finally {
            context = screenContext;
        }
    }
    const sourceWidth = Math.min(window.innerWidth, map.width - camera.x);
    const sourceHeight = Math.min(window.innerHeight, map.height - camera.y);
    context.drawImage(staticMapLayer, camera.x, camera.y, sourceWidth, sourceHeight, camera.x, camera.y, sourceWidth, sourceHeight);
    if ((randomEventWarning > 0 || eventVolleyActive) && mapTheme === "city") {
        const blink = Math.floor(performance.now() / 200) % 2 ? "#7a2938aa" : "#1a2530";
        context.fillStyle = blink;
        roads.forEach((road) => context.fillRect(road.x, road.y, road.w, road.h));
    }
    if (mapTheme === "airport")
        drawAirportTerminalSign();
    if (mapTheme === "school")
        drawSchoolOfficeSign();
    if (mapTheme === "station") {
        drawStationBoard();
        drawStationPlatformSigns();
        stationTracks.forEach((state) => {
            if (state.train)
                drawStationTrain(state.train);
        });
    }
    drawSakuraEffects();
    trafficCars.forEach(drawTrafficCar);
    harpFields.forEach(drawHarpField);
    gymRushers.forEach(drawGymRusher);
    airportPlanes.forEach(drawAirportPlane);
    if (yearEndDinner)
        drawYearEndDinner();
    valleyTornadoes.forEach(drawValleyTornado);
    supplies.forEach((supply) => {
        if (!supply.collected)
            drawSupply(supply);
    });
    enemies.filter((enemy) => !enemy.gymRusher).forEach(drawEnemy);
    pipaMinions.forEach(drawPipaMinion);
    drawFloatingTexts();
}
function drawWrappedCandy(x, y, size, rotation, alpha = 1) {
    context.save();
    context.translate(x, y);
    context.rotate(rotation);
    context.globalAlpha = alpha;
    context.shadowColor = "#ff75b7";
    context.shadowBlur = size * 0.8;
    context.fillStyle = "#ff72b5";
    context.beginPath();
    context.moveTo(-size * 0.48, -size * 0.3);
    context.lineTo(-size, -size * 0.58);
    context.lineTo(-size * 0.86, 0);
    context.lineTo(-size, size * 0.58);
    context.lineTo(-size * 0.48, size * 0.3);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(size * 0.48, -size * 0.3);
    context.lineTo(size, -size * 0.58);
    context.lineTo(size * 0.86, 0);
    context.lineTo(size, size * 0.58);
    context.lineTo(size * 0.48, size * 0.3);
    context.closePath();
    context.fill();
    context.fillStyle = "#ffd6ec";
    context.beginPath();
    context.ellipse(0, 0, size * 0.62, size * 0.42, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#ff8fc7";
    context.lineWidth = Math.max(1, size * 0.12);
    context.beginPath();
    context.moveTo(-size * 0.28, -size * 0.3);
    context.lineTo(-size * 0.08, size * 0.3);
    context.moveTo(size * 0.1, -size * 0.3);
    context.lineTo(size * 0.3, size * 0.3);
    context.stroke();
    context.restore();
}
function drawPaybackShard(x, y, size, rotation, alpha = 1) {
    context.save();
    context.translate(x, y);
    context.rotate(rotation);
    context.globalAlpha = alpha;
    context.shadowColor = "#ffb52e";
    context.shadowBlur = 12;
    context.fillStyle = "#f7b32b";
    context.beginPath();
    context.moveTo(0, -size);
    context.lineTo(size * 0.72, 0);
    context.lineTo(0, size);
    context.lineTo(-size * 0.72, 0);
    context.closePath();
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = "#fff2c7";
    context.lineWidth = 1.4;
    context.beginPath();
    context.moveTo(0, -size * 0.58);
    context.lineTo(0, size * 0.58);
    context.moveTo(-size * 0.38, 0);
    context.lineTo(size * 0.38, 0);
    context.stroke();
    context.restore();
}
function drawWorldEffects() {
    const animationTime = performance.now() / 1000;
    if (heroPassive.id === "it_payback") {
        // 碎片：切面晶体，临近消失时闪烁。
        paybackShards.forEach((shard) => {
            const fading = shard.remaining < 4 && Math.sin(animationTime * 14) < 0;
            if (fading)
                return;
            const shimmer = 0.72 + Math.sin(animationTime * 5 + shard.x * 0.03) * 0.18;
            drawPaybackShard(shard.x, shard.y, 8, Math.PI / 4 + animationTime * 1.6, shimmer);
        });
        if (superThrow) {
            context.save();
            context.globalAlpha = 0.5;
            context.strokeStyle = "#ff8a3d";
            context.shadowColor = "#ff8a3d";
            context.shadowBlur = 16;
            context.lineWidth = 4;
            context.beginPath();
            context.arc(player.x, player.y - 20, 46 + Math.sin(animationTime * 22) * 6, 0, Math.PI * 2);
            context.stroke();
            context.restore();
        }
        if (itDash) {
            context.save();
            context.globalAlpha = 0.7;
            context.strokeStyle = "#f7b32b";
            context.shadowColor = "#f7b32b";
            context.shadowBlur = 20;
            context.lineWidth = 5;
            context.beginPath();
            context.arc(player.x, player.y, 40 + Math.sin(animationTime * 26) * 5, 0, Math.PI * 2);
            context.stroke();
            context.restore();
        }
        if (itTakeoff) {
            const pulse = 0.5 + Math.sin(animationTime * 9) * 0.5;
            context.save();
            context.globalAlpha = 0.16 + pulse * 0.12;
            context.fillStyle = "#ffb52e";
            context.beginPath();
            context.arc(player.x, player.y, 40 + pulse * 7, 0, Math.PI * 2);
            context.fill();
            context.globalAlpha = 0.45 + pulse * 0.2;
            context.strokeStyle = "#f7b32b";
            context.shadowColor = "#ff8a3d";
            context.shadowBlur = 22;
            context.lineWidth = 6;
            context.beginPath();
            context.arc(player.x, player.y, (itTakeoff.skill.radius || 170) * 0.9, 0, Math.PI * 2);
            context.stroke();
            context.globalAlpha = 0.62;
            context.lineWidth = 2;
            for (let ray = 0; ray < 8; ray += 1) {
                const angle = animationTime * 0.8 + ray * Math.PI / 4;
                const inner = 28 + pulse * 10;
                context.beginPath();
                context.moveTo(player.x + Math.cos(angle) * inner, player.y + Math.sin(angle) * inner);
                context.lineTo(player.x + Math.cos(angle) * (inner + 12), player.y + Math.sin(angle) * (inner + 12));
                context.stroke();
            }
            context.restore();
        }
    }
    if (heroPassive.id === "dualblade_fast") {
        context.save();
        if (dualbladeCharge) {
            context.globalAlpha = 0.65;
            context.strokeStyle = "#9ffff1";
            context.shadowColor = "#9ffff1";
            context.shadowBlur = 18;
            context.lineWidth = 5;
            context.beginPath();
            context.arc(player.x, player.y, 37 + Math.sin(animationTime * 28) * 5, 0, Math.PI * 2);
            context.stroke();
        }
        if (dualbladeSpin && dualbladeSpin.remaining > 0) {
            const progress = 1 - dualbladeSpin.remaining / dualbladeSpin.duration;
            const angle = progress * dualbladeSpin.rotations * Math.PI * 2;
            context.globalAlpha = 0.9;
            context.strokeStyle = "#9ffff1";
            context.shadowColor = "#9ffff1";
            context.shadowBlur = 14;
            context.lineWidth = 3;
            context.beginPath();
            context.arc(player.x, player.y, dualbladeSpin.radius, angle, angle + Math.PI * 1.25);
            context.stroke();
            for (let index = 0; index < 2; index += 1) {
                const bladeAngle = angle + index * Math.PI;
                const x = player.x + Math.cos(bladeAngle) * dualbladeSpin.radius;
                const y = player.y + Math.sin(bladeAngle) * dualbladeSpin.radius;
                context.save();
                context.translate(x, y);
                context.rotate(bladeAngle + Math.PI / 2);
                context.fillStyle = "#eaffff";
                context.beginPath();
                context.moveTo(0, -20);
                context.lineTo(6, 8);
                context.lineTo(0, 15);
                context.lineTo(-6, 8);
                context.closePath();
                context.fill();
                context.restore();
            }
        }
        dualbladeProjectiles.forEach((projectile) => {
            const angle = Math.atan2(projectile.target.y - projectile.startY, projectile.target.x - projectile.startX);
            context.save();
            context.translate(projectile.x, projectile.y);
            context.rotate(angle + (projectile.lane < 0 ? -0.08 : 0.08));
            context.globalAlpha = 0.9;
            context.fillStyle = "#efffff";
            context.shadowColor = "#9ffff1";
            context.shadowBlur = 12;
            context.beginPath();
            context.moveTo(13, 0);
            context.lineTo(-7, 5);
            context.lineTo(-2, 0);
            context.lineTo(-7, -5);
            context.closePath();
            context.fill();
            context.restore();
        });
        dualbladeShadows.forEach((shadow) => {
            context.save();
            context.translate(shadow.x, shadow.y);
            context.rotate(shadow.angle);
            context.globalAlpha = 0.45;
            context.fillStyle = "#a9fff5";
            context.shadowColor = "#9ffff1";
            context.shadowBlur = 12;
            context.beginPath();
            context.moveTo(0, -18);
            context.lineTo(7, 12);
            context.lineTo(0, 7);
            context.lineTo(-7, 12);
            context.closePath();
            context.fill();
            context.restore();
        });
        if (dualbladeSoulBlades > 0) {
            context.save();
            context.translate(player.x, player.y);
            context.rotate(animationTime * 2.4);
            context.globalAlpha = 0.85;
            context.fillStyle = "#d8fff8";
            context.shadowColor = "#9ffff1";
            context.shadowBlur = 14;
            for (let index = 0; index < dualbladeSoulBlades; index += 1) {
                context.save();
                context.rotate(index * Math.PI * 2 / dualbladeSoulBlades);
                context.translate(58, 0);
                context.rotate(Math.PI / 2);
                context.beginPath();
                context.moveTo(0, -10);
                context.lineTo(4, 5);
                context.lineTo(0, 10);
                context.lineTo(-4, 5);
                context.closePath();
                context.fill();
                context.restore();
            }
            context.restore();
        }
        context.restore();
    }
    if (ldLightCharge > 0 || ldDarkCharge > 0) {
        context.save();
        context.translate(player.x, player.y);
        for (const charge of [
            { count: ldLightCharge, color: "#ffe9a8", offset: 0 },
            { count: ldDarkCharge, color: "#b388ff", offset: Math.PI },
        ]) {
            for (let index = 0; index < charge.count; index += 1) {
                const angle = animationTime * 1.8 + charge.offset + index * Math.PI * 2 / Math.max(1, charge.count);
                const radius = 31 + Math.sin(animationTime * 3 + index) * 3;
                const x = Math.cos(angle) * radius;
                const y = Math.sin(angle) * radius;
                context.globalAlpha = 0.55 + 0.35 * Math.sin(animationTime * 4 + index);
                context.shadowColor = charge.color;
                context.shadowBlur = 14;
                context.fillStyle = charge.color;
                context.beginPath();
                context.arc(x, y, 4 + Math.sin(animationTime * 5 + index) * 1.2, 0, Math.PI * 2);
                context.fill();
            }
        }
        context.globalAlpha = 0.55;
        context.shadowBlur = 0;
        context.lineWidth = 2;
        context.setLineDash([5, 7]);
        context.strokeStyle = "#ffe9a8";
        if (ldLightCharge > 0) {
            context.beginPath();
            context.arc(0, 0, 37, animationTime * 0.6, animationTime * 0.6 + Math.PI * 1.15);
            context.stroke();
        }
        context.strokeStyle = "#b388ff";
        if (ldDarkCharge > 0) {
            context.beginPath();
            context.arc(0, 0, 42, -animationTime * 0.7, -animationTime * 0.7 + Math.PI * 1.15);
            context.stroke();
        }
        context.restore();
    }
    if (ldUltimate?.mode === "swords") {
        const swords = ldUltimate.swords;
        context.save();
        context.translate(player.x, player.y);
        context.rotate(swords.angle * 0.35);
        context.shadowColor = "#d9b3ff";
        context.shadowBlur = 18;
        for (let index = 0; index < swords.count; index += 1) {
            const angle = index * Math.PI * 2 / swords.count;
            const orbit = 72 + Math.sin(animationTime * 5 + angle) * 9;
            context.beginPath();
            context.rotate(angle);
            context.translate(orbit, 0);
            context.rotate(animationTime * 1.5 + angle);
            context.fillStyle = "#f4e8ff";
            context.strokeStyle = "#b388ff";
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(-4, 14);
            context.lineTo(-5, -12);
            context.lineTo(0, -26);
            context.lineTo(5, -12);
            context.lineTo(4, 14);
            context.closePath();
            context.fill();
            context.stroke();
            context.strokeStyle = "#fff";
            context.lineWidth = 1;
            context.beginPath();
            context.moveTo(0, -20);
            context.lineTo(0, 8);
            context.stroke();
            context.rotate(-animationTime * 1.5 - angle);
            context.translate(-orbit, 0);
            context.rotate(-angle);
        }
        context.rotate(-swords.angle * 0.35);
        context.globalAlpha = 0.3;
        context.strokeStyle = "#d9b3ff";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(0, 0, 52 + Math.sin(animationTime * 4) * 4, 0, Math.PI * 2);
        context.stroke();
        context.restore();
    }
    if (ldUltimate && ldUltimate.mode !== "swords") {
        context.save();
        context.translate(player.x, player.y);
        if (ldUltimate.mode === "light") {
            const pulse = 0.5 + 0.5 * Math.sin(animationTime * 5);
            const radius = ldUltimate.holy.radius;
            context.globalAlpha = 0.1 + pulse * 0.06;
            context.fillStyle = "#ffe9a8";
            context.beginPath();
            context.arc(0, 0, radius, 0, Math.PI * 2);
            context.fill();
            context.globalAlpha = 0.55 + pulse * 0.2;
            context.strokeStyle = "#ffe9a8";
            context.shadowColor = "#fff2b0";
            context.shadowBlur = 18;
            context.lineWidth = 3;
            context.beginPath();
            context.arc(0, 0, radius * (0.97 + pulse * 0.03), 0, Math.PI * 2);
            context.stroke();
            context.setLineDash([10, 14]);
            context.lineWidth = 2;
            context.beginPath();
            context.arc(0, 0, radius * 0.82, -animationTime * 0.5, -animationTime * 0.5 + Math.PI * 1.5);
            context.stroke();
            context.setLineDash([]);
            for (let index = 0; index < 8; index += 1) {
                const angle = animationTime * 0.7 + index * Math.PI / 4;
                const inner = radius * 0.76;
                const outer = radius * (0.82 + pulse * 0.05);
                context.globalAlpha = 0.45 + pulse * 0.3;
                context.beginPath();
                context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
                context.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
                context.stroke();
            }
        }
        else if (ldUltimate.mode === "dark") {
            const pulse = 0.5 + 0.5 * Math.sin(animationTime * 6);
            const radius = 130 + pulse * 18;
            context.globalAlpha = 0.16 + pulse * 0.08;
            context.fillStyle = "#2b174d";
            context.beginPath();
            context.arc(0, 0, radius, 0, Math.PI * 2);
            context.fill();
            context.globalAlpha = 0.75;
            context.strokeStyle = "#b388ff";
            context.shadowColor = "#8c5bff";
            context.shadowBlur = 20;
            context.lineWidth = 3;
            context.beginPath();
            context.arc(0, 0, radius, animationTime * 0.9, animationTime * 0.9 + Math.PI * 1.55);
            context.stroke();
            context.strokeStyle = "#3b2465";
            context.lineWidth = 7;
            context.beginPath();
            context.arc(0, 0, radius * 0.7, -animationTime * 1.2, -animationTime * 1.2 + Math.PI * 1.2);
            context.stroke();
            context.globalAlpha = 0.8;
            context.fillStyle = "#e4d1ff";
            context.font = "700 20px system-ui";
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText("✦", 0, 0);
        }
        else {
            const pulse = 0.5 + 0.5 * Math.sin(animationTime * 7);
            context.globalAlpha = 0.12 + pulse * 0.08;
            context.fillStyle = "#fff";
            context.beginPath();
            context.arc(0, 0, 160 + pulse * 14, 0, Math.PI * 2);
            context.fill();
            for (const aura of [
                { color: "#ffe9a8", direction: 1 },
                { color: "#b388ff", direction: -1 },
            ]) {
                context.globalAlpha = 0.75;
                context.strokeStyle = aura.color;
                context.shadowColor = aura.color;
                context.shadowBlur = 18;
                context.lineWidth = 4;
                context.beginPath();
                context.arc(0, 0, 150 + pulse * 14, animationTime * aura.direction, animationTime * aura.direction + Math.PI * 0.88);
                context.stroke();
                context.globalAlpha = 0.45;
                context.lineWidth = 2;
                context.beginPath();
                context.arc(0, 0, 105, -animationTime * aura.direction, -animationTime * aura.direction + Math.PI * 0.65);
                context.stroke();
            }
            context.globalAlpha = 0.65;
            context.strokeStyle = "#fff";
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(-42, 0);
            context.lineTo(42, 0);
            context.moveTo(0, -42);
            context.lineTo(0, 42);
            context.stroke();
        }
        context.restore();
    }
    if (nightPrince) {
        const pulse = 0.5 + 0.5 * Math.sin(animationTime * 10);
        context.save();
        context.translate(player.x, player.y);
        context.globalAlpha = nightPrince.stunPhase ? 0.45 + pulse * 0.25 : 0.4 + pulse * 0.2;
        context.strokeStyle = nightPrince.stunPhase ? "#c9a7ff" : "#3b2465";
        context.shadowColor = nightPrince.stunPhase ? "#b388ff" : "#24123f";
        context.shadowBlur = 16;
        context.lineWidth = nightPrince.stunPhase ? 4 : 7;
        context.beginPath();
        context.arc(0, 0, nightPrince.radius * (0.98 + pulse * 0.02), animationTime * 0.4, animationTime * 0.4 + Math.PI * (nightPrince.stunPhase ? 1.6 : 1.1));
        context.stroke();
        context.globalAlpha = 0.35;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(0, 0, nightPrince.radius * 0.9, -animationTime * 0.55, -animationTime * 0.55 + Math.PI * (nightPrince.stunPhase ? 1.1 : 1.5));
        context.stroke();
        context.restore();
    }
    starDreams.forEach((dream) => {
        const pulse = 0.5 + 0.5 * Math.sin(animationTime * 5);
        context.save();
        context.translate(dream.x, dream.y);
        context.globalAlpha = 0.08 + pulse * 0.06;
        context.fillStyle = "#ffe9a8";
        context.beginPath();
        context.arc(0, 0, dream.radius, 0, Math.PI * 2);
        context.fill();
        context.globalAlpha = 0.45 + pulse * 0.25;
        context.strokeStyle = "#ffe9a8";
        context.shadowColor = "#fff2b0";
        context.shadowBlur = 16;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(0, 0, dream.radius * (0.93 + pulse * 0.04), animationTime * 0.3, animationTime * 0.3 + Math.PI * 1.6);
        context.stroke();
        context.setLineDash([8, 12]);
        context.beginPath();
        context.arc(0, 0, dream.radius * 0.82, -animationTime * 0.45, -animationTime * 0.45 + Math.PI * 1.2);
        context.stroke();
        context.setLineDash([]);
        context.globalAlpha = 0.9;
        context.fillStyle = "#fff6c8";
        context.font = `700 ${24 + pulse * 5}px system-ui`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText("✦", 0, 0);
        for (let index = 0; index < 4; index += 1) {
            const angle = animationTime * (index % 2 ? -0.8 : 0.8) + index * Math.PI / 2;
            const orbit = dream.radius * (0.25 + 0.05 * Math.sin(animationTime * 3 + index));
            context.globalAlpha = 0.65;
            context.beginPath();
            context.arc(Math.cos(angle) * orbit, Math.sin(angle) * orbit, 3, 0, Math.PI * 2);
            context.fill();
        }
        context.restore();
    });
    // 糖果女孩：糖弹飞行、糖霜、诱饵糖果、被标记的敌人与棒棒糖旋转。
    candyBombs.forEach((bomb) => {
        const progress = Math.max(0, Math.min(1, bomb.timer / Math.max(0.01, bomb.delay)));
        const arc = Math.sin(progress * Math.PI) * Math.min(90, Math.hypot(bomb.targetX - bomb.x, bomb.targetY - bomb.y) * 0.2);
        const x = bomb.x + (bomb.targetX - bomb.x) * progress;
        const y = bomb.y + (bomb.targetY - bomb.y) * progress - arc;
        context.save();
        context.globalAlpha = 0.2 + progress * 0.35;
        context.strokeStyle = "#ffd6ec";
        context.shadowColor = "#ff75b7";
        context.shadowBlur = 12;
        context.lineWidth = 2 + progress * 2;
        context.beginPath();
        context.moveTo(bomb.x, bomb.y);
        context.quadraticCurveTo((bomb.x + x) / 2, (bomb.y + y) / 2 - 12, x, y);
        context.stroke();
        context.restore();
        drawWrappedCandy(x, y, 10 + Math.sin(progress * Math.PI) * 3, progress * Math.PI * 5);
        context.save();
        context.globalAlpha = 0.3 * (1 - progress);
        context.fillStyle = "#ff9ecb";
        context.beginPath();
        context.ellipse(x, y + arc + 12, 9 + progress * 3, 3, 0, 0, Math.PI * 2);
        context.fill();
        context.restore();
    });
    candyFrosts.forEach((frost) => {
        const pulse = 0.5 + 0.5 * Math.sin(animationTime * 3);
        context.save();
        context.globalAlpha = 0.1 + pulse * 0.05;
        context.fillStyle = "#ffd6ec";
        context.beginPath();
        context.arc(frost.x, frost.y, frost.radius, 0, Math.PI * 2);
        context.fill();
        context.globalAlpha = 0.4 + pulse * 0.2;
        context.strokeStyle = "#ff9ecb";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(frost.x, frost.y, frost.radius * 0.95, 0, Math.PI * 2);
        context.stroke();
        context.globalAlpha = 0.36 + pulse * 0.2;
        context.fillStyle = "#fff4fb";
        for (let flake = 0; flake < 8; flake += 1) {
            const angle = animationTime * 0.18 + flake * Math.PI / 4;
            const radius = frost.radius * (0.32 + (flake % 3) * 0.2);
            const x = frost.x + Math.cos(angle) * radius;
            const y = frost.y + Math.sin(angle) * radius * 0.72;
            context.beginPath();
            context.arc(x, y, 1.5 + pulse, 0, Math.PI * 2);
            context.fill();
        }
        context.restore();
    });
    candyLures.forEach((lure) => {
        const pulse = 0.5 + 0.5 * Math.sin(animationTime * 5 + lure.x);
        const bob = Math.sin(animationTime * 3 + lure.y) * 4;
        drawWrappedCandy(lure.x, lure.y - 7 + bob, 11 + pulse * 2, animationTime * 0.7);
        context.save();
        context.globalAlpha = 0.32 + pulse * 0.12;
        context.strokeStyle = "#ffd6ec";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(lure.x, lure.y, lure.radius * 0.9, animationTime * 0.4, animationTime * 0.4 + Math.PI * 1.4);
        context.stroke();
        context.globalAlpha = 0.65;
        context.strokeStyle = "#ff9ecb";
        context.lineWidth = 1.5;
        context.beginPath();
        context.arc(lure.x, lure.y - 7 + bob, 18 + pulse * 3, -animationTime, -animationTime + Math.PI * 1.1);
        context.stroke();
        context.restore();
    });
    candyMarshmallows.forEach((patch) => {
        context.save();
        context.globalAlpha = 0.2;
        context.fillStyle = "#ffffff";
        context.beginPath();
        context.arc(patch.x, patch.y, patch.radius, 0, Math.PI * 2);
        context.fill();
        context.restore();
    });
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || !enemy.candyMarked)
            return;
        const pulse = 0.5 + 0.5 * Math.sin(animationTime * 6);
        drawWrappedCandy(enemy.x, enemy.y - 30 - pulse * 2, 8 + pulse, animationTime * 0.8, 0.85 + pulse * 0.15);
        context.save();
        context.globalAlpha = 0.5;
        context.strokeStyle = "#ffd6ec";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(enemy.x, enemy.y - 30 - pulse * 2, 15 + pulse * 2, 0, Math.PI * 2);
        context.stroke();
        context.restore();
    });
    if (candySpin) {
        const spin = candySpin;
        context.save();
        context.translate(player.x, player.y);
        context.rotate(spin.angle);
        context.globalAlpha = 0.85;
        context.strokeStyle = "#ffd6ec";
        context.lineWidth = 5;
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(spin.radius * 0.72, 0);
        context.stroke();
        context.globalAlpha = 0.28;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(0, 0, spin.radius * 0.72, -0.5, 0.55);
        context.stroke();
        context.globalAlpha = 0.9;
        context.fillStyle = "#ff7ab8";
        context.beginPath();
        context.arc(spin.radius * 0.72, 0, 17, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#ffd6ec";
        context.beginPath();
        context.arc(spin.radius * 0.72, 0, 12, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = "#ff7ab8";
        context.lineWidth = 2.5;
        context.beginPath();
        context.arc(spin.radius * 0.72, 0, 7, animationTime * 3, animationTime * 3 + Math.PI * 1.3);
        context.stroke();
        context.restore();
    }
    // 乐队少女：乐队集合的舞台与四位乐手
    if (bandMembers.length) {
        const pulse = 0.5 + 0.5 * Math.sin(animationTime * 8);
        context.save();
        context.globalAlpha = 0.14 + pulse * 0.05;
        context.fillStyle = "#ff5c7c";
        context.beginPath();
        context.arc(player.x, player.y, 250, 0, Math.PI * 2);
        context.fill();
        context.globalAlpha = 0.55;
        context.strokeStyle = "#ff8fa3";
        context.lineWidth = 2;
        context.setLineDash([10, 8]);
        context.beginPath();
        context.arc(player.x, player.y, 250, animationTime * 0.5, animationTime * 0.5 + Math.PI * 1.8);
        context.stroke();
        context.setLineDash([]);
        const memberStyle = {
            bass: { color: "#8be9ff", glyph: "B" },
            drum: { color: "#ffb84d", glyph: "D" },
            key: { color: "#9cff65", glyph: "K" },
            vocal: { color: "#ff5c7c", glyph: "V" },
        };
        bandMembers.forEach((member) => {
            const style = memberStyle[member.role];
            const bob = Math.sin(animationTime * 7 + member.x) * 3;
            context.globalAlpha = 0.9;
            context.fillStyle = "#1a1020";
            context.strokeStyle = style.color;
            context.shadowColor = style.color;
            context.shadowBlur = 14;
            context.lineWidth = 2.5;
            context.beginPath();
            context.arc(member.x, member.y + bob, 18, 0, Math.PI * 2);
            context.fill();
            context.stroke();
            context.shadowBlur = 0;
            context.fillStyle = style.color;
            context.font = "900 16px 'Chakra Petch', system-ui";
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText(style.glyph, member.x, member.y + bob);
        });
        context.restore();
    }
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || (enemy.effects["忏悔"] || 0) <= 0)
            return;
        context.save();
        context.strokeStyle = "#fff2b0";
        context.globalAlpha = 0.7;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(enemy.x, enemy.y, 30, 0, Math.PI * 2);
        context.stroke();
        context.restore();
    });
    if (techZone) {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 180);
        context.save();
        context.globalAlpha = 0.16 + pulse * 0.12;
        context.fillStyle = "#38bdf8";
        context.beginPath();
        context.arc(techZone.x, techZone.y, techZone.radius, 0, Math.PI * 2);
        context.fill();
        context.globalAlpha = 0.85;
        context.fillStyle = "#7df9ff";
        context.font = "700 26px system-ui";
        context.textAlign = "center";
        context.fillText("0 / 1", techZone.x, techZone.y - 8);
        context.restore();
    }
    if (techHologramActive && techHologram) {
        context.save();
        context.globalAlpha = 0.55;
        context.shadowColor = "#7df9ff";
        context.shadowBlur = 14;
        context.strokeStyle = "#7df9ff";
        context.lineWidth = 3;
        context.beginPath();
        context.arc(techHologram.x, techHologram.y, player.radius + 4, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = "#d8fbff";
        context.font = "700 18px system-ui";
        context.textAlign = "center";
        context.fillText("01", techHologram.x, techHologram.y + 6);
        context.restore();
    }
    impactParticles.forEach((particle) => {
        context.save();
        context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
        context.shadowColor = particle.color;
        context.shadowBlur = 9;
        context.fillStyle = particle.color;
        context.beginPath();
        context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        context.fill();
        context.restore();
    });
    tabletProjectiles.forEach((tablet) => {
        const progress = Math.min(1, tablet.age / tablet.duration);
        const spread = (1 - progress) * tablet.lane * 38;
        const x = tablet.startX + (tablet.targetX - tablet.startX) * progress + spread * -tablet.directionY;
        const y = tablet.startY + (tablet.targetY - tablet.startY) * progress + spread * tablet.directionX;
        context.save();
        context.globalAlpha = 0.24 * (1 - progress * 0.35);
        context.strokeStyle = "#438dff";
        context.shadowColor = "#438dff";
        context.shadowBlur = 16;
        context.lineWidth = 9;
        context.beginPath();
        context.moveTo(x - tablet.directionX * 34, y - tablet.directionY * 34);
        context.lineTo(x, y);
        context.stroke();
        context.globalAlpha = 1;
        context.translate(x, y);
        context.rotate(Math.atan2(tablet.directionY, tablet.directionX) + Math.PI / 2);
        context.shadowColor = "#438dff";
        context.shadowBlur = 22;
        context.fillStyle = "#101a36";
        context.strokeStyle = "#73b4ff";
        context.lineWidth = 2.5;
        context.beginPath();
        context.roundRect(-12, -19, 24, 38, 5);
        context.fill();
        context.stroke();
        const screen = context.createLinearGradient(-8, -12, 8, 12);
        screen.addColorStop(0, "#b7e3ff");
        screen.addColorStop(0.42, "#438dff");
        screen.addColorStop(1, "#172e72");
        context.shadowBlur = 10;
        context.fillStyle = screen;
        context.beginPath();
        context.roundRect(-8, -13, 16, 26, 3);
        context.fill();
        context.shadowBlur = 0;
        context.fillStyle = "#ffffff";
        context.globalAlpha = 0.8;
        context.fillRect(-5, -8, 8, 1.5);
        context.fillStyle = "#8fd3ff";
        context.fillRect(-5, -4, 10, 1);
        context.fillRect(-5, 0, 7, 1);
        context.globalAlpha = 1;
        context.fillStyle = "#d6efff";
        context.beginPath();
        context.arc(0, 16, 1.4, 0, Math.PI * 2);
        context.fill();
        context.restore();
    });
    if (afterimage && afterimage.age < afterimage.duration) {
        context.save();
        context.globalAlpha = 0.68 * (1 - afterimage.age / afterimage.duration);
        context.shadowColor = "#49e6e0";
        context.shadowBlur = 24;
        context.strokeStyle = "#baffff";
        context.fillStyle = "#49e6e055";
        context.lineWidth = 3;
        context.beginPath();
        context.arc(afterimage.x, afterimage.y, player.radius + 4, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.fillStyle = "#d4fffb";
        context.font = "bold 18px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(config.initial, afterimage.x, afterimage.y);
        context.restore();
    }
}
function drawAirportRunways() {
    context.save();
    airportRunways.forEach((runway, index) => {
        context.strokeStyle = "#334654";
        context.lineWidth = 78;
        context.beginPath();
        context.moveTo(runway.x, runway.y);
        context.lineTo(runway.endX, runway.endY);
        context.stroke();
        context.strokeStyle = "#8ea6a9";
        context.lineWidth = 2;
        context.setLineDash([34, 28]);
        context.beginPath();
        context.moveTo(runway.x, runway.y);
        context.lineTo(runway.endX, runway.endY);
        context.stroke();
        context.setLineDash([]);
        const dx = runway.endX - runway.x;
        const dy = runway.endY - runway.y;
        const length = Math.hypot(dx, dy);
        const ux = dx / length;
        const uy = dy / length;
        const px = -uy * 25;
        const py = ux * 25;
        for (let mark = 1; mark <= 4; mark += 1) {
            const t = mark / 5;
            const x = runway.x + dx * t;
            const y = runway.y + dy * t;
            context.strokeStyle = "#dce7dc";
            context.lineWidth = 3;
            context.beginPath();
            context.moveTo(x - px, y - py);
            context.lineTo(x + px, y + py);
            context.stroke();
        }
        context.fillStyle = index % 2 ? "#fb696d" : "#79efcf";
        context.beginPath();
        context.arc(runway.endX, runway.endY, 9, 0, Math.PI * 2);
        context.fill();
    });
    context.fillStyle = "#73868c";
    context.beginPath();
    context.ellipse(airportApron.x, airportApron.y, 104, 78, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#b3c4bf";
    context.lineWidth = 3;
    context.stroke();
    context.fillStyle = "#f0df91";
    context.font = "bold 15px sans-serif";
    context.textAlign = "center";
    context.fillText(tx("停机坪"), airportApron.x, airportApron.y + 5);
    context.restore();
}
function drawAirportTerminalSign() {
    const terminal = obstacles.find((obstacle) => obstacle.name === "航站楼");
    if (!terminal)
        return;
    const x = terminal.x + 20;
    const y = terminal.y + 58;
    context.save();
    roundedRect(context, x, y, terminal.w - 40, 72, 8);
    context.fillStyle = "#061621";
    context.fill();
    context.strokeStyle = "#52ded2";
    context.lineWidth = 2;
    context.stroke();
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillStyle = "#8ff9e8";
    context.font = "bold 13px sans-serif";
    context.fillText(tx("航班时刻表"), x + 12, y + 18);
    context.fillStyle = "#e6f5ef";
    context.font = "12px sans-serif";
    context.fillText(`${tx("起飞")} ${getAirportFlightCount(true)}/${airportTakeoffsScheduled}x  ${formatFlightTime(airportFlightTimer, airportPlanes.length < airportFlightsTarget && shouldScheduleAirportTakeoff())}`, x + 12, y + 42);
    context.fillText(`${tx("降落")} ${getAirportFlightCount(false)}/${airportLandingsScheduled}x  ${formatFlightTime(airportFlightTimer, !shouldScheduleAirportTakeoff() && airportPlanes.length < airportFlightsTarget)}`, x + 178, y + 42);
    context.restore();
}
function getAirportFlightCount(takeoff) {
    return airportPlanes.filter((plane) => plane.takeoff === takeoff).length;
}
function formatFlightTime(seconds, flightNeeded) {
    if (!flightNeeded)
        return "--:--";
    const remaining = Math.max(0, Math.ceil(seconds));
    return `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
}
function drawSchoolOfficeSign() {
    const office = obstacles.find((obstacle) => obstacle.name === "办公室");
    if (!office)
        return;
    const x = office.x + 20;
    const y = office.y + 62;
    context.save();
    roundedRect(context, x, y, office.w - 40, 78, 7);
    context.fillStyle = "#101b16";
    context.fill();
    context.strokeStyle = schoolClassDuration > 0 ? "#ffe45c" : "#a5c27d";
    context.lineWidth = 2;
    context.stroke();
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillStyle = "#e7f4d2";
    context.font = "bold 13px sans-serif";
    context.fillText(tx("上课安排"), x + 12, y + 18);
    context.fillStyle = schoolClassDuration > 0 ? "#ffe45c" : "#a5c27d";
    context.font = "bold 16px sans-serif";
    context.fillText(`${tx(schoolClassDuration > 0 ? "正在上课" : "距上课")} ${formatFlightTime(schoolClassDuration > 0 ? schoolClassDuration : schoolClassTimer, true)}`, x + 12, y + 50);
    context.restore();
}
/** 霓虹火车站：铁轨与站台。 */
function drawStationTracks() {
    context.save();
    stationLayout.platform.forEach((band, index) => {
        context.fillStyle = "#1b2a38";
        context.fillRect(0, band.y, map.width, band.h);
        context.strokeStyle = "#2f4658";
        context.lineWidth = 2;
        context.strokeRect(0, band.y, map.width, band.h);
        context.fillStyle = "#d9c257";
        context.fillRect(0, band.y + band.h - 8, map.width, 4);
        context.fillStyle = "#42637a";
        context.font = "bold 26px sans-serif";
        context.textAlign = "left";
        context.textBaseline = "middle";
        context.fillText(`${tx("站台")} ${index + 1}`, 26, band.y + 34);
    });
    stationLayout.track.forEach((band) => {
        context.fillStyle = "#0d151d";
        context.fillRect(0, band.y, map.width, band.h);
        context.strokeStyle = "#2a3744";
        context.lineWidth = 5;
        for (let x = 0; x < map.width; x += 46) {
            context.beginPath();
            context.moveTo(x, band.y + 14);
            context.lineTo(x, band.y + band.h - 14);
            context.stroke();
        }
        context.strokeStyle = "#46586a";
        context.lineWidth = 3;
        [band.y + 16, band.y + band.h - 16].forEach((railY) => {
            context.beginPath();
            context.moveTo(0, railY);
            context.lineTo(map.width, railY);
            context.stroke();
        });
    });
    context.restore();
}
function drawStationTrain(train) {
    context.save();
    roundedRect(context, train.x, train.y, train.width, train.height, 14);
    context.fillStyle = train.phase === "dwelling" ? "#c2456f" : "#8c2f5c";
    context.fill();
    context.strokeStyle = "#ffb7d5";
    context.lineWidth = 4;
    context.stroke();
    context.fillStyle = "#ffe3f0";
    for (let x = train.x + 26; x < train.x + train.width - 56; x += 74) {
        context.fillRect(x, train.y + 14, 46, Math.max(10, train.height - 42));
    }
    context.fillStyle = "#ffe45c";
    context.fillRect(train.direction > 0 ? train.x + train.width - 30 : train.x, train.y + 10, 30, train.height - 20);
    context.restore();
}
/** 霓虹火车站：候车厅的时刻表。 */
function drawStationBoard() {
    const hall = obstacles.find((obstacle) => obstacle.name === "候车厅");
    if (!hall)
        return;
    const x = hall.x + 46;
    const y = hall.y + 44;
    const width = Math.min(820, hall.w - 92);
    const height = 62 + stationTrackCount * 30;
    context.save();
    roundedRect(context, x, y, width, height, 10);
    context.fillStyle = "#061621";
    context.fill();
    context.strokeStyle = "#52ded2";
    context.lineWidth = 2;
    context.stroke();
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillStyle = "#8ff9e8";
    context.font = "bold 20px sans-serif";
    context.fillText(tx("列车时刻表"), x + 22, y + 30);
    stationTracks.forEach((state, index) => {
        const rowY = y + 62 + index * 30;
        const status = stationTrackStatus(state);
        context.fillStyle = "#cfe9f2";
        context.font = "14px sans-serif";
        context.fillText(`${tx("铁轨")} ${index + 1}`, x + 22, rowY);
        context.fillStyle = status.highlight ? "#ffe45c" : "#7fb7c9";
        context.fillText(status.label, x + 150, rowY);
        context.fillStyle = "#8ff9e8";
        context.fillText(status.time, x + 260, rowY);
    });
    context.restore();
}
/** 霓虹火车站：每个站台提示下一班列车。 */
function drawStationPlatformSigns() {
    stationLayout.track.forEach((_, index) => {
        const platform = stationLayout.platform[index];
        const state = stationTracks[index];
        if (!platform || !state)
            return;
        const x = 46;
        const y = platform.y + platform.h - 104;
        context.save();
        roundedRect(context, x, y, 220, 78, 8);
        context.fillStyle = "#061621";
        context.fill();
        context.strokeStyle = "#52ded2";
        context.lineWidth = 2;
        context.stroke();
        context.textAlign = "left";
        context.textBaseline = "middle";
        context.fillStyle = "#8ff9e8";
        context.font = "bold 13px sans-serif";
        context.fillText(tx("下一班列车"), x + 12, y + 22);
        const status = stationTrackStatus(state);
        context.fillStyle = status.highlight ? "#ffe45c" : "#e6f5ef";
        context.font = "bold 18px sans-serif";
        context.fillText(`${status.label} ${status.time}`, x + 12, y + 54);
        context.restore();
    });
}
/** 樱花少女：夏日祭的粉色场域、樱花风暴与樱花之歌的护体光环。 */
function drawSakuraEffects() {
    const now = performance.now();
    if (sakuraFestival) {
        const radius = getPlayerAttackRange() * (0.94 + Math.sin(now / 170) * 0.05);
        context.save();
        context.fillStyle = "#ff8fc427";
        context.strokeStyle = "#ff8fc4";
        context.lineWidth = 4;
        context.setLineDash([18, 12]);
        context.beginPath();
        context.arc(player.x, player.y, radius, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.setLineDash([]);
        context.restore();
    }
    sakuraStorms.forEach((storm) => {
        const spin = storm.elapsed * 5.5;
        context.save();
        context.translate(storm.x, storm.y);
        context.fillStyle = "#ff8fc422";
        context.strokeStyle = "#ff8fc4";
        context.lineWidth = 3;
        context.beginPath();
        context.arc(0, 0, storm.radius, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.fillStyle = "#ffe3f0";
        for (let petal = 0; petal < 9; petal += 1) {
            const angle = spin + petal * (Math.PI * 2 / 9);
            const radius = storm.radius * (0.8 - 0.14 * ((petal + Math.floor(spin)) % 3));
            context.beginPath();
            context.arc(Math.cos(angle) * radius * 0.6, Math.sin(angle) * radius * 0.6, 11, 0, Math.PI * 2);
            context.fill();
        }
        context.restore();
    });
    if (sakuraSong) {
        context.save();
        context.shadowColor = "#ff8fc4";
        context.shadowBlur = 24;
        context.strokeStyle = "#ffd0e6";
        context.lineWidth = 5;
        context.beginPath();
        context.arc(player.x, player.y, player.radius + 16 + Math.sin(now / 90) * 4, 0, Math.PI * 2);
        context.stroke();
        context.restore();
    }
    // 御剑飞行：脚下一道剑光
    if ((statusEffects["御剑飞行"] || 0) > 0) {
        context.save();
        context.shadowColor = "#a9e7ff";
        context.shadowBlur = 18;
        context.strokeStyle = "#d8f6ff";
        context.lineWidth = 3;
        context.beginPath();
        context.ellipse(player.x, player.y + player.radius + 4, player.radius + 14 + Math.sin(now / 110) * 3, 6, 0, 0, Math.PI * 2);
        context.stroke();
        context.restore();
    }
}
function drawHarpField(harp) {
    const remaining = Math.max(0, 5 - harp.age);
    const pulse = 1 + Math.sin(harp.age * 12) * 0.04;
    context.save();
    context.translate(harp.x, harp.y);
    context.shadowColor = "#e78cff";
    context.shadowBlur = 20;
    context.fillStyle = "#bd74ec55";
    context.beginPath();
    context.arc(0, 0, 190 * pulse, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#e99cff";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, 190 * pulse, 0, Math.PI * 2);
    context.stroke();
    context.shadowBlur = 10;
    context.strokeStyle = "#ffe7ff";
    context.lineWidth = 7;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(-27, 25);
    context.lineTo(-10, -31);
    context.quadraticCurveTo(31, -51, 38, 18);
    context.stroke();
    context.lineWidth = 2;
    for (let string = 0; string < 6; string += 1) {
        const t = string / 5;
        context.beginPath();
        context.moveTo(-10 + 42 * t, -29 + 4 * t);
        context.lineTo(-26 + 54 * t, 23 - 3 * t);
        context.stroke();
    }
    context.fillStyle = "#fff1ff";
    context.font = "bold 13px sans-serif";
    context.textAlign = "center";
    context.fillText(`${tx("正在演奏")} ${remaining.toFixed(1)}s`, 0, 56);
    context.restore();
}
function drawGymRusher(rusher) {
    if (rusher.hp <= 0)
        return;
    context.save();
    context.translate(rusher.x, rusher.y);
    context.rotate(Math.atan2(rusher.vy, rusher.vx));
    context.shadowColor = "#ff654f";
    context.shadowBlur = 20;
    context.fillStyle = "#f47a59";
    context.strokeStyle = "#ffd1a1";
    context.lineWidth = 3;
    context.beginPath();
    context.ellipse(0, 0, 24, 17, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.beginPath();
    context.arc(17, -1, 12, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#fff1d4";
    context.beginPath();
    context.arc(21, -5, 2.5, 0, Math.PI * 2);
    context.fill();
    context.rotate(-Math.atan2(rusher.vy, rusher.vx));
    context.fillStyle = "#10131e";
    context.fillRect(-24, -31, 48, 5);
    context.fillStyle = "#ff795d";
    context.fillRect(-24, -31, 48 * Math.max(0, rusher.hp / rusher.maxHp), 5);
    drawEffectIndicators(0, 0, rusher.effects);
    context.restore();
}
function drawAirportPlane(plane) {
    const angle = Math.atan2(plane.endY - plane.startY, plane.endX - plane.startX);
    const planeColor = plane.takeoff ? "#c9edf0" : "#ffd28a";
    context.save();
    context.translate(plane.x, plane.y);
    context.rotate(angle);
    context.shadowColor = plane.takeoff ? "#b8f7ff" : "#ffae57";
    context.shadowBlur = 22;
    context.fillStyle = planeColor;
    context.strokeStyle = "#ffffff";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(43, 0);
    context.lineTo(8, -8);
    context.lineTo(-24, plane.takeoff ? -30 : -24);
    context.lineTo(-15, plane.takeoff ? -7 : -11);
    context.lineTo(-40, -5);
    context.lineTo(-40, 5);
    context.lineTo(-15, 7);
    context.lineTo(-24, plane.takeoff ? 30 : 24);
    context.lineTo(8, 8);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
}
function drawSupply(supply) {
    const color = supply.type === "health" ? "#ff668d" : "#49e6e0";
    context.save();
    context.translate(supply.x, supply.y);
    context.shadowColor = color;
    context.shadowBlur = 16;
    context.fillStyle = "#101722";
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, 15, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.shadowBlur = 0;
    context.fillStyle = color;
    context.font = "bold 19px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(supply.type === "health" ? "+" : "⚡", 0, 1);
    context.restore();
}
function drawTrafficCar(car) {
    if (car.surge) {
        context.save();
        context.translate(car.x, car.y);
        const forward = car.vx >= 0 ? 1 : -1;
        context.shadowColor = "#5ce0d4";
        context.shadowBlur = 22;
        context.fillStyle = "#2aa9b866";
        context.beginPath();
        context.moveTo(-car.width / 2, -car.height / 2);
        for (let index = 0; index <= 8; index += 1) {
            const x = -car.width / 2 + (car.width * index) / 8;
            context.lineTo(x, -car.height / 2 + Math.sin(index + performance.now() / 140) * 8);
        }
        context.lineTo(car.width / 2, car.height / 2);
        for (let index = 8; index >= 0; index -= 1) {
            const x = -car.width / 2 + (car.width * index) / 8;
            context.lineTo(x, car.height / 2 + Math.cos(index + performance.now() / 140) * 8);
        }
        context.closePath();
        context.fill();
        context.strokeStyle = "#9ffcf5";
        context.lineWidth = 3;
        context.stroke();
        context.fillStyle = "#ecffff";
        context.fillRect(forward * (car.width / 2 - 16), -10, 12, 20);
        context.restore();
        return;
    }
    context.save();
    context.translate(car.x, car.y);
    const horizontal = car.width > car.height;
    if (!horizontal)
        context.rotate(Math.PI / 2);
    context.shadowColor = "#ff4968";
    context.shadowBlur = 20;
    roundedRect(context, -car.width / 2, -car.height / 2, car.width, car.height, 9);
    context.fillStyle = "#a62d45";
    context.fill();
    context.strokeStyle = "#ff8897";
    context.lineWidth = 3;
    context.stroke();
    context.shadowBlur = 0;
    context.fillStyle = "#bdeaff";
    roundedRect(context, -car.width * 0.18, -car.height * 0.34, car.width * 0.34, car.height * 0.68, 5);
    context.fill();
    const forward = horizontal ? car.vx > 0 : car.vy > 0;
    context.fillStyle = "#ffe169";
    context.fillRect(forward ? car.width / 2 - 5 : -car.width / 2 + 1, -car.height / 2 + 4, 4, 7);
    context.fillStyle = "#ff314f";
    context.fillRect(forward ? -car.width / 2 + 1 : car.width / 2 - 5, car.height / 2 - 11, 4, 7);
    context.restore();
}
function drawEffectIndicators(x, y, effects) {
    const activeEffects = Object.entries(effects)
        .filter(([, remaining]) => remaining > 0)
        .sort(([left], [right]) => left.localeCompare(right));
    if (!activeEffects.length)
        return;
    const colorsByEffect = {
        "眩晕": "#ffe45c",
        "禁锢": "#b7ef55",
        "减速": "#70d8ff",
        "强力减速": "#e99cff",
        "中毒": "#9cff65",
        "狂舞": "#f1b95b",
        "恨": "#ff8a8a",
        "忏悔": "#fff2b0",
        "光": "#ffe9a8",
        "暗": "#b388ff",
        "星环守护": "#8bdcff",
        "星环禁锢": "#a7e8ff",
        "星之压抑减速": "#75d7ff",
        "星环减速": "#bda5ff",
        "加速": "#76f0b0",
        "攻速加成": "#ff8fc4",
        "攻击力加成": "#ffb15c",
        "荆棘护甲": "#b7ef55",
        "月影护盾": "#bda5ff",
        "御剑飞行": "#ffd98e",
        "引燃": "#ff8a5b",
        "无敌": "#ffe9a8",
        "比例减速20": "#70d8ff",
        "比例减速33": "#70d8ff",
        "比例减速50": "#5ec8ff",
        "防线攻速削弱": "#9fb6ff",
        "钢铁领域": "#7ec8ff",
        "最后防线": "#b8d8ff",
        "装甲护盾": "#8bdcff",
        "磁轨冲锋": "#cfe4ff",
        /* WB3:colors */
    };
    const maxDurations = statusEffectMaxDurations.get(effects) || {};
    activeEffects.forEach(([effect, remaining]) => {
        if (remaining > (maxDurations[effect] || 0))
            maxDurations[effect] = remaining;
    });
    Object.keys(maxDurations).forEach((effect) => {
        if (!(effects[effect] > 0))
            delete maxDurations[effect];
    });
    statusEffectMaxDurations.set(effects, maxDurations);
    context.save();
    activeEffects.forEach(([effect, remaining], index) => {
        const radius = 23 + index * 4;
        const progress = Math.max(0, Math.min(1, remaining / maxDurations[effect]));
        context.lineWidth = 2.5;
        context.strokeStyle = "#111827bb";
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = colorsByEffect[effect] || "#ffffff";
        context.shadowColor = context.strokeStyle;
        context.shadowBlur = 6;
        context.beginPath();
        context.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        context.stroke();
    });
    context.restore();
}
function drawPipaMinion(minion) {
    if (minion.hp <= 0)
        return;
    context.save();
    context.translate(minion.x, minion.y);
    context.shadowColor = "#f1b95b";
    context.shadowBlur = 15;
    context.fillStyle = "#422d20";
    context.strokeStyle = "#f1b95b";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, 15, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.shadowBlur = 0;
    context.fillStyle = "#fff0b8";
    context.font = "bold 14px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(locale.code === "en" ? "M" : "兵", 0, 1);
    context.fillStyle = "#10131e";
    context.fillRect(-17, -24, 34, 4);
    context.fillStyle = "#f1b95b";
    context.fillRect(-17, -24, 34 * minion.hp / minion.maxHp, 4);
    context.restore();
}
/** 敌人头顶的武器型号徽记：颜色取自三语语言包，代码本身跨语言一致。 */
function drawWeaponBadge(x, y, type) {
    if (!type)
        return;
    const color = locale.weapon_types?.[type]?.color || "#9fb3c8";
    context.save();
    context.fillStyle = color;
    context.font = "700 11px 'Chakra Petch', sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(type, x, y);
    context.restore();
}
/** Boss：体型最大、金色王冠 + 大血条，和普通杂兵一眼区分。 */
function drawBossEnemy(enemy) {
    const size = BOSS_RADIUS;
    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    context.save();
    context.translate(enemy.x, enemy.y);
    context.fillStyle = "#0009";
    context.beginPath();
    context.ellipse(2, size * 0.84, size + 8, size * 0.46, 0, 0, Math.PI * 2);
    context.fill();
    context.shadowColor = "#ffb347";
    context.shadowBlur = 22;
    context.strokeStyle = "#ffcf4d";
    context.lineWidth = 4;
    context.beginPath();
    context.arc(0, 0, size, 0, Math.PI * 2);
    context.stroke();
    context.shadowBlur = 0;
    context.fillStyle = "#3b0d16";
    context.beginPath();
    context.arc(0, 0, size - 2, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#b31b2c";
    context.beginPath();
    context.arc(0, 0, size * 0.74, 0, Math.PI * 2);
    context.fill();
    // 王冠
    context.fillStyle = "#ffcf4d";
    context.beginPath();
    context.moveTo(-16, -size - 2);
    context.lineTo(-11, -size - 14);
    context.lineTo(-4, -size - 6);
    context.lineTo(0, -size - 18);
    context.lineTo(4, -size - 6);
    context.lineTo(11, -size - 14);
    context.lineTo(16, -size - 2);
    context.closePath();
    context.fill();
    context.fillStyle = "#fff6d8";
    context.font = `bold ${Math.round(size * 0.36)}px 'Chakra Petch', sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("BOSS", 0, 1);
    // 名称 + 大血条
    context.fillStyle = "#ffe6a8";
    context.font = "bold 13px sans-serif";
    context.textBaseline = "alphabetic";
    context.fillText(tx("首领"), 0, -size - 38);
    const barWidth = size * 2.2;
    context.fillStyle = "#10131e";
    context.fillRect(-barWidth / 2, -size - 32, barWidth, 7);
    context.fillStyle = "#ff5a5a";
    context.fillRect(-barWidth / 2, -size - 32, barWidth * ratio, 7);
    context.strokeStyle = "#ffcf4d";
    context.lineWidth = 1;
    context.strokeRect(-barWidth / 2, -size - 32, barWidth, 7);
    if (enemy.poisonDamage > 0) {
        context.strokeStyle = "#9cff65";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(0, 0, size + 5, 0, Math.PI * 2);
        context.stroke();
    }
    drawEffectIndicators(0, 0, enemy.effects);
    drawWeaponBadge(0, -size - 50, enemy.weaponType);
    context.restore();
}
function drawEnemy(enemy) {
    if (enemy.hp <= 0)
        return;
    if (enemy.kind === "boss") {
        drawBossEnemy(enemy);
        return;
    }
    if (enemy.storyUnit) {
        // 剧情敌人：英雄配色 + 头像字，和花名册同一套视觉
        const color = rosterPalette(enemy.heroId || "volt");
        const size = enemy.kind === "brute" ? 24 : enemy.kind === "runner" ? 16 : 19;
        context.save();
        context.translate(enemy.x, enemy.y);
        context.fillStyle = "#0009";
        context.beginPath();
        context.ellipse(2, size * 0.8, size + 3, size * 0.45, 0, 0, Math.PI * 2);
        context.fill();
        context.shadowColor = color.main;
        context.shadowBlur = 16;
        context.fillStyle = "#0a0f1c";
        context.strokeStyle = color.main;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(0, 0, size, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.shadowBlur = 0;
        context.fillStyle = color.light;
        context.font = `bold ${Math.max(13, size * 0.95)}px sans-serif`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(enemy.initial || "?", 0, 1);
        context.fillStyle = "#e8ecff";
        context.font = "11px sans-serif";
        context.fillText(enemy.name || "", 0, -size - 22);
        context.fillStyle = "#10131e";
        context.fillRect(-size, -size - 14, size * 2, 5);
        context.fillStyle = color.main;
        context.fillRect(-size, -size - 14, size * 2 * Math.max(0, enemy.hp / enemy.maxHp), 5);
        if ((enemy.storySkills?.length || 0) > 0 && (enemy.skillTimer ?? 0) <= 0.001) {
            // 技能就绪：外圈亮一档，玩家能预判
            context.strokeStyle = "#ffd166";
            context.lineWidth = 2;
            context.beginPath();
            context.arc(0, 0, size + 5, 0, Math.PI * 2);
            context.stroke();
        }
        drawEffectIndicators(0, 0, enemy.effects);
        drawWeaponBadge(0, -48, enemy.weaponType);
        context.restore();
        return;
    }
    if (enemy.duelBot) {
        const color = rosterPalette(enemy.heroId || "volt");
        context.save();
        context.translate(enemy.x, enemy.y);
        context.shadowColor = color.main;
        context.shadowBlur = 20;
        context.fillStyle = "#050914";
        context.strokeStyle = color.main;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(0, 0, 25, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.shadowBlur = 0;
        context.fillStyle = color.light;
        context.font = "bold 21px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(enemy.initial || "AI", 0, 1);
        context.fillStyle = "#f1f5f9";
        context.font = "12px sans-serif";
        context.fillText(enemy.name || "AI", 0, -45);
        context.fillStyle = "#10131e";
        context.fillRect(-30, -36, 60, 5);
        context.fillStyle = color.main;
        context.fillRect(-30, -36, 60 * Math.max(0, enemy.hp / enemy.maxHp), 5);
        if (Object.keys(enemy.effects).some((effect) => enemy.effects[effect] > 0)) {
            context.strokeStyle = "#ffe45c";
            context.beginPath();
            context.arc(0, 0, 32, 0, Math.PI * 2);
            context.stroke();
        }
        drawEffectIndicators(0, 0, enemy.effects);
        drawWeaponBadge(0, -48, enemy.weaponType);
        context.restore();
        return;
    }
    if (enemy.trainingDummy) {
        context.save();
        context.translate(enemy.x, enemy.y);
        context.fillStyle = "#9b6b45";
        context.strokeStyle = "#f1c27d";
        context.lineWidth = 3;
        context.fillRect(-18, -28, 36, 56);
        context.strokeRect(-18, -28, 36, 56);
        context.fillStyle = "#f1c27d";
        context.font = "bold 12px sans-serif";
        context.textAlign = "center";
        context.fillText(locale.code === "en" ? "DUMMY" : locale.code === "ja" ? "木人" : "木桩", 0, -38);
        context.fillStyle = "#fff2b2";
        context.fillText(String(Math.round(enemy.damageTaken || 0)), 0, 4);
        context.restore();
        return;
    }
    if (enemy.anesthetist) {
        context.save();
        context.translate(enemy.x, enemy.y);
        context.shadowColor = "#86f6ec";
        context.shadowBlur = 18;
        context.fillStyle = "#dffbff";
        context.strokeStyle = "#57d8d6";
        context.lineWidth = 3;
        context.beginPath();
        context.arc(0, 0, 19, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.shadowBlur = 0;
        context.fillStyle = "#298c9c";
        context.font = "bold 20px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText("+", 0, 1);
        context.fillStyle = "#effbff";
        context.font = "bold 12px sans-serif";
        context.fillText(tx("麻醉医生"), 0, -40);
        context.fillStyle = "#10131e";
        context.fillRect(-22, -29, 44, 5);
        context.fillStyle = "#7df3e6";
        context.fillRect(-22, -29, 44 * Math.max(0, enemy.hp / enemy.maxHp), 5);
        drawEffectIndicators(0, 0, enemy.effects);
        drawWeaponBadge(0, -48, enemy.weaponType);
        context.restore();
        return;
    }
    const size = enemy.kind === "brute" ? 25 : enemy.kind === "runner" ? 14 : 18;
    const color = enemy.kind === "brute" ? "#d17bff" : enemy.kind === "runner" ? "#ffac53" : "#ff637c";
    context.save();
    context.translate(enemy.x, enemy.y);
    context.fillStyle = "#0009";
    context.beginPath();
    context.ellipse(2, size * 0.8, size + 2, size * 0.44, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = enemy.kind === "brute" ? "#583b6c" : enemy.kind === "runner" ? "#784423" : "#742b42";
    context.beginPath();
    context.arc(0, 0, size, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = color;
    context.beginPath();
    context.arc(0, 0, size * 0.7, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#fff";
    context.font = `bold ${Math.max(11, size * 0.8)}px sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(enemy.kind === "brute" ? "重" : enemy.kind === "runner" ? "快" : "!", 0, 1);
    context.fillStyle = "#10131e";
    context.fillRect(-size, -size - 9, size * 2, 4);
    context.fillStyle = color;
    context.fillRect(-size, -size - 9, size * 2 * enemy.hp / enemy.maxHp, 4);
    if (enemy.poisonDamage > 0) {
        context.strokeStyle = "#9cff65";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(0, 0, size + 4, 0, Math.PI * 2);
        context.stroke();
    }
    drawEffectIndicators(0, 0, enemy.effects);
    drawWeaponBadge(0, -size - 22, enemy.weaponType);
    context.restore();
}
function drawFloatingTexts() {
    floatingTexts.forEach((item) => {
        context.globalAlpha = Math.max(0, item.life / 0.8);
        context.fillStyle = item.color;
        context.font = "bold 16px sans-serif";
        context.textAlign = "center";
        context.fillText(item.text, item.x, item.y);
    });
    context.globalAlpha = 1;
}
function addFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text: localizeBattleText(text), color, life: 0.8 });
}
function spawnImpact(x, y, color) {
    skillVisuals.push({
        type: "impact", x, y, targetX: x, targetY: y, age: 0, duration: 0.38, color,
    });
    for (let index = 0; index < 9; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 45 + Math.random() * 145;
        const life = 0.28 + Math.random() * 0.3;
        impactParticles.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 2 + Math.random() * 4,
            color: index % 3 === 0 ? "#ffffff" : color,
            life,
            maxLife: life,
        });
    }
}
function spawnHospitalDoctorBatch(count) {
    const waveLevel = eventWave();
    const hp = Math.round(110 * eventIntensity());
    for (let index = 0; index < count; index += 1) {
        let x = 80;
        let y = 80;
        for (let attempt = 0; attempt < 40; attempt += 1) {
            const edge = Math.floor(Math.random() * 4);
            x = edge < 2 ? 80 + Math.random() * (map.width - 160) : edge === 2 ? 45 : map.width - 45;
            y = edge >= 2 ? 80 + Math.random() * (map.height - 160) : edge === 0 ? 45 : map.height - 45;
            if (isSpawnPositionClear(x, y))
                break;
        }
        enemies.push({
            id: `doctor-${++eventSerial}`,
            x, y,
            hp,
            maxHp: hp,
            attackTimer: 0.6 + Math.random(),
            attack: 6 + Math.min(24, waveLevel * 2),
            speed: 188 + Math.random() * 48 + Math.min(90, (waveLevel - 1) * 9),
            kind: "doctor",
            weaponType: rollWeaponType(),
            poisonDamage: 0,
            poisonTimer: 0,
            effects: {},
            experienceAwarded: false,
            anesthetist: true,
            attackedTargets: new Set(),
            lifeTimer: 26 + Math.min(10, waveLevel),
        });
    }
    showToast(tx(t("event.anesthetist_arrives", { count })), "warning");
}
function queueHospitalEvent() {
    const perBatch = Math.min(6, 2 + Math.floor(eventWave() / 2));
    const batches = eventVolleyCount();
    for (let index = 0; index < batches; index += 1) {
        queueEventVolley(index * eventVolleyGap(), () => spawnHospitalDoctorBatch(perBatch));
    }
}
function spawnTrafficCar(road, surge = false) {
    eventTrafficSpawned += 1;
    const horizontal = road.w > road.h;
    const forward = Math.random() < 0.5 ? 1 : -1;
    const speed = surge
        ? 360 + Math.random() * 80 + Math.min(220, (eventWave() - 1) * 22)
        : 670 + Math.random() * 200 + Math.min(380, (eventWave() - 1) * 38);
    trafficCars.push({
        x: horizontal ? (forward > 0 ? -100 : map.width + 100) : road.x + road.w / 2 + (Math.random() - 0.5) * 40,
        y: horizontal ? road.y + road.h / 2 + (Math.random() - 0.5) * 35 : (forward > 0 ? -100 : map.height + 100),
        vx: horizontal ? forward * speed : 0,
        vy: horizontal ? 0 : forward * speed,
        width: surge ? 170 : horizontal ? 82 : 34,
        height: surge ? 62 : horizontal ? 34 : 82,
        hitTargets: new Set(),
        surge,
    });
}
function queueTrafficConvoy() {
    const orderedRoads = roads.slice().sort(() => Math.random() - 0.5);
    const carsPerRoad = eventWave() >= 5 ? 2 : 1;
    orderedRoads.forEach((road, index) => {
        queueEventVolley(index * eventVolleyGap(), () => {
            spawnTrafficCar(road);
            if (carsPerRoad > 1)
                queueEventVolley(0.28, () => spawnTrafficCar(road));
        });
    });
    showToast(tx(t("event.traffic_convoy_start", { wave: eventWave() })), "warning");
}
function queueBeachSurges() {
    const surgeLanes = [
        { x: 0, y: 320, w: map.width, h: 70 },
        { x: 0, y: 900, w: map.width, h: 70 },
        { x: 0, y: 1500, w: map.width, h: 70 },
    ];
    const volleys = eventVolleyCount();
    for (let index = 0; index < volleys; index += 1) {
        const lane = surgeLanes[index % surgeLanes.length];
        queueEventVolley(index * eventVolleyGap(), () => spawnTrafficCar(lane, true));
    }
    showToast(tx(t("event.beach_surge", { wave: eventWave() })), "warning");
}
function spawnSingleHarpField() {
    let x = player.x;
    let y = player.y;
    for (let attempt = 0; attempt < 40; attempt += 1) {
        x = 140 + Math.random() * (map.width - 280);
        y = 140 + Math.random() * (map.height - 280);
        if (isSpawnPositionClear(x, y))
            break;
    }
    const waveLevel = eventWave();
    harpFields.push({
        x, y,
        age: 0,
        tickTimer: 0,
        radius: 190 + Math.min(120, waveLevel * 10),
        damage: 2 + Math.min(9, Math.floor(waveLevel / 2)),
        duration: 5 + Math.min(5, Math.floor(waveLevel / 3)),
    });
    showToast(t("event.harp_landed"), "warning");
}
function queueHarpEvent() {
    const count = Math.min(10, eventVolleyCount() + 1 + Math.floor(eventWave() / 3));
    for (let index = 0; index < count; index += 1) {
        queueEventVolley(index * 0.55, () => spawnSingleHarpField());
    }
}
function getEventTargets() {
    const targets = [{ id: "player", x: player.x, y: player.y, player: true }];
    enemies.forEach((enemy, index) => {
        if (enemy.hp <= 0)
            return;
        targets.push({
            id: enemy.id || `enemy-${index}`,
            x: enemy.x,
            y: enemy.y,
            player: false,
            unit: enemy,
        });
    });
    return targets;
}
function combatTargetRadius(target) {
    if (!target.unit)
        return player.radius;
    return enemyBodyRadius(target.unit);
}
function applyEventDamage(target, damage, deathCause) {
    if (target.player)
        return applyPlayerDamage(damage, undefined, deathCause);
    if (!target.unit || target.unit.hp <= 0)
        return false;
    return damageEnemyByNpc(target.unit, damage);
}
function applyKnockback(target, directionX, directionY, distance) {
    const length = Math.hypot(directionX, directionY);
    if (!length)
        return;
    const steps = Math.ceil(distance / 8);
    for (let step = 1; step <= steps; step += 1) {
        const x = directionX / length * distance / steps;
        const y = directionY / length * distance / steps;
        if (target.player) {
            if (!collides(player.x + x, player.y))
                player.x += x;
            if (!collides(player.x, player.y + y))
                player.y += y;
        }
        else if (target.unit && target.unit.hp > 0) {
            if (!isEnemyPositionBlocked(target.unit.x + x, target.unit.y))
                target.unit.x += x;
            if (!isEnemyPositionBlocked(target.unit.x, target.unit.y + y))
                target.unit.y += y;
        }
    }
}
function updateHarpFields(dt) {
    for (let index = harpFields.length - 1; index >= 0; index -= 1) {
        const harp = harpFields[index];
        harp.age += dt;
        harp.tickTimer += dt;
        while (harp.tickTimer >= 0.5 && harp.age <= harp.duration) {
            harp.tickTimer -= 0.5;
            getEventTargets().forEach((target) => {
                if (Math.hypot(target.x - harp.x, target.y - harp.y) > harp.radius + combatTargetRadius(target))
                    return;
                if (!applyEventDamage(target, harp.damage))
                    return;
                if (target.player)
                    statusEffects["强力减速"] = Math.max(statusEffects["强力减速"] || 0, 0.7);
                else if (target.unit)
                    target.unit.effects["强力减速"] = Math.max(target.unit.effects["强力减速"] || 0, 0.7);
            });
        }
        if (harp.age >= harp.duration)
            harpFields.splice(index, 1);
    }
}
function spawnGymRusherBatch(count) {
    const gyms = obstacles.filter((obstacle) => obstacle.type === "building" &&
        ["铁拳健身馆", "力量训练中心", "肌肉工厂", "赛博拳击馆"].includes(obstacle.name));
    for (let index = 0; index < count; index += 1) {
        const gym = gyms[Math.floor(Math.random() * gyms.length)];
        const x = gym.x + gym.w / 2 + (Math.random() - 0.5) * gym.w * 0.45;
        const y = gym.y + gym.h / 2 + (Math.random() - 0.5) * gym.h * 0.45;
        const target = getEventTargets()
            .sort((left, right) => Math.hypot(left.x - x, left.y - y) - Math.hypot(right.x - x, right.y - y))[0];
        const angle = target ? Math.atan2(target.y - y, target.x - x) : Math.random() * Math.PI * 2;
        const speed = 250 + Math.random() * 60 + Math.min(110, (eventWave() - 1) * 11);
        const hp = Math.round(150 * (1 + (eventWave() - 1) * 0.28));
        const rusher = {
            id: `gym-rusher-${++eventSerial}`,
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 8,
            targetId: target?.id,
            hitTargets: new Set(),
            hp,
            maxHp: hp,
            attackTimer: 0,
            attack: 0,
            speed,
            kind: "brute",
            weaponType: rollWeaponType(),
            poisonDamage: 0,
            poisonTimer: 0,
            effects: {},
            experienceAwarded: false,
            gymRusher: true,
        };
        gymRushers.push(rusher);
        enemies.push(rusher);
    }
    showToast(tx(t("event.gym_alarm", { wave: eventWave() })), "warning");
}
function queueGymEvent() {
    const perBatch = Math.min(8, 3 + Math.floor(eventWave() / 2));
    const batches = eventVolleyCount();
    for (let index = 0; index < batches; index += 1) {
        queueEventVolley(index * eventVolleyGap(), () => spawnGymRusherBatch(perBatch));
    }
}
function updateGymRushers(dt) {
    for (let index = gymRushers.length - 1; index >= 0; index -= 1) {
        const rusher = gymRushers[index];
        if (rusher.hp <= 0) {
            gymRushers.splice(index, 1);
            continue;
        }
        const previousX = rusher.x;
        const previousY = rusher.y;
        const targets = getEventTargets().filter((candidate) => !candidate.unit?.gymRusher);
        const target = targets.find((candidate) => candidate.id === rusher.targetId) ||
            targets.sort((left, right) => Math.hypot(left.x - rusher.x, left.y - rusher.y) - Math.hypot(right.x - rusher.x, right.y - rusher.y))[0];
        if (target && !rusher.effects["眩晕"] && !rusher.effects["禁锢"]) {
            const speed = Math.hypot(rusher.vx, rusher.vy);
            const angle = Math.atan2(target.y - rusher.y, target.x - rusher.x);
            rusher.vx = Math.cos(angle) * speed;
            rusher.vy = Math.sin(angle) * speed;
            rusher.targetId = target.id;
        }
        const slowMultiplier = enemySlowMultiplier(rusher);
        const movementMultiplier = rusher.effects["眩晕"] || rusher.effects["禁锢"] ? 0 : slowMultiplier;
        const nextPosition = constrainToStarCages(rusher, rusher.x + rusher.vx * dt * movementMultiplier, rusher.y + rusher.vy * dt * movementMultiplier);
        rusher.x = nextPosition.x;
        rusher.y = nextPosition.y;
        rusher.life -= dt;
        let impacted = false;
        for (const victim of targets) {
            if (rusher.hitTargets.has(victim.id))
                continue;
            if (distanceToSegment(victim.x, victim.y, previousX, previousY, rusher.x, rusher.y) >
                32 + combatTargetRadius(victim))
                continue;
            rusher.hitTargets.add(victim.id);
            const damage = 112 + Math.min(190, eventWave() * 11);
            if (applyEventDamage(victim, damage, locale.ui.RUN_DEATH_GYM_RUSHER)) {
                applyKnockback(victim, rusher.vx, rusher.vy, 150);
                addFloatingText(victim.x, victim.y - 48, t("event.gym_rusher_damage", { damage }), "#ff795d");
                spawnImpact(victim.x, victim.y, "#ff795d");
                showToast(tx(t("event.gym_rusher_hit", { damage })), "warning");
            }
            impacted = true;
            break;
        }
        if (impacted || rusher.life <= 0 || rusher.x < -100 || rusher.y < -100 ||
            rusher.x > map.width + 100 || rusher.y > map.height + 100) {
            gymRushers.splice(index, 1);
            const enemyIndex = enemies.indexOf(rusher);
            if (enemyIndex >= 0)
                enemies.splice(enemyIndex, 1);
        }
    }
}
function scheduleAirportFlightsForWave() {
    airportFlightsTarget = Math.min(16, 2 + eventWave() * 2);
    airportTakeoffsScheduled = Math.ceil(airportFlightsTarget / 2);
    airportLandingsScheduled = Math.ceil(airportFlightsTarget / 2);
    airportFlightTimer = Math.max(0.5, 9 - eventWave() * 1.1) + Math.random() * 1.2;
}
function shouldScheduleAirportTakeoff() {
    const takeoffsInFlight = getAirportFlightCount(true);
    const landingsInFlight = getAirportFlightCount(false);
    return takeoffsInFlight >= airportTakeoffsScheduled
        ? false
        : landingsInFlight >= airportLandingsScheduled
            ? true
            : takeoffsInFlight === landingsInFlight
                ? airportNextFlightTakeoff
                : takeoffsInFlight < landingsInFlight;
}
function getAvailableAirportRunway() {
    const occupiedRunways = new Set(airportPlanes.map((plane) => plane.runwayIndex));
    const availableRunways = airportRunways
        .map((_, index) => index)
        .filter((index) => !occupiedRunways.has(index));
    if (!availableRunways.length)
        return undefined;
    return availableRunways[Math.floor(Math.random() * availableRunways.length)];
}
function startAirportFlight(takeoff) {
    const runwayIndex = getAvailableAirportRunway();
    if (runwayIndex === undefined)
        return false;
    const runway = airportRunways[runwayIndex];
    const startX = takeoff ? runway.x : runway.endX;
    const startY = takeoff ? runway.y : runway.endY;
    const endX = takeoff ? runway.endX : runway.x;
    const endY = takeoff ? runway.endY : runway.y;
    const length = Math.hypot(endX - startX, endY - startY);
    airportPlanes.push({
        x: startX, y: startY, startX, startY, endX, endY,
        runwayIndex,
        takeoff,
        progress: 0, duration: length / 690, hitTargets: new Set(),
    });
    showToast(tx(takeoff ? "飞机即将起飞！请避开正在使用的跑道。" : "飞机即将降落！请避开正在使用的跑道。"), "warning");
    return true;
}
function triggerMapEvent() {
    if (mapTheme === "hospital")
        queueHospitalEvent();
    else if (mapTheme === "music")
        queueHarpEvent();
    else if (mapTheme === "gym")
        queueGymEvent();
    else if (mapTheme === "neon_beach")
        queueBeachSurges();
    else
        queueTrafficConvoy();
    randomEventTimer = eventBaseInterval() + Math.random() * Math.max(4, 13 - (eventWave() - 1) * 0.6);
}
function updateSchoolClass(dt) {
    if (schoolClassDuration > 0) {
        schoolClassDuration = Math.max(0, schoolClassDuration - dt);
        if (schoolClassDuration === 0) {
            schoolClassTimer = Math.max(10, 35 - (eventWave() - 1) * 2.4) +
                Math.random() * Math.max(6, 15 - (eventWave() - 1) * 0.8);
            showToast(tx("下课了！全场单位恢复正常状态。"));
        }
        return;
    }
    schoolClassTimer = Math.max(0, schoolClassTimer - dt);
    if (schoolClassTimer === 0) {
        schoolClassDuration = 10 + Math.min(10, Math.floor(eventWave() * 1.2));
        showToast(t("event.class_start"), "warning");
    }
}
function updateAirportFlights(dt) {
    const interval = Math.max(0.1, 1.2 - eventWave() * 0.14);
    if (airportPlanes.length < airportFlightsTarget) {
        airportFlightTimer -= dt;
        const nextTakeoff = shouldScheduleAirportTakeoff();
        if (airportFlightTimer <= 0 && startAirportFlight(nextTakeoff)) {
            airportNextFlightTakeoff = !airportNextFlightTakeoff;
            airportFlightTimer = interval;
        }
    }
    for (let index = airportPlanes.length - 1; index >= 0; index -= 1) {
        const plane = airportPlanes[index];
        const previousX = plane.x;
        const previousY = plane.y;
        plane.progress = Math.min(1, plane.progress + dt / plane.duration);
        plane.x = plane.startX + (plane.endX - plane.startX) * plane.progress;
        plane.y = plane.startY + (plane.endY - plane.startY) * plane.progress;
        for (const target of getEventTargets()) {
            if (plane.hitTargets.has(target.id))
                continue;
            if (distanceToSegment(target.x, target.y, previousX, previousY, plane.x, plane.y) >
                38 + combatTargetRadius(target))
                continue;
            plane.hitTargets.add(target.id);
            const damage = 96 + Math.min(190, eventWave() * 11);
            if (applyEventDamage(target, damage, locale.ui.RUN_DEATH_PLANE)) {
                applyKnockback(target, plane.startX - plane.endX, plane.startY - plane.endY, 230);
                addFloatingText(target.x, target.y - 50, t("event.plane_damage", { damage }), "#ffe68a");
                spawnImpact(target.x, target.y, "#ffe68a");
                showToast(tx(t("event.plane_hit", { damage })), "warning");
            }
            break;
        }
        if (plane.progress >= 1)
            airportPlanes.splice(index, 1);
    }
}
function circleHitsRect(x, y, radius, rect) {
    const nearestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
    const nearestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
    return (x - nearestX) ** 2 + (y - nearestY) ** 2 < radius ** 2;
}
function stationTrainRect(train) {
    return { x: train.x, y: train.y, w: train.width, h: train.height };
}
const stationTrainSpeed = 430;
const stationTrainWidth = 620;
const stationDwellSeconds = 10;
/** 霓虹火车站：候车厅时刻表与站台提示牌上展示的排班文案。 */
function stationTrackStatus(state) {
    const train = state.train;
    if (!train)
        return { label: tx("等待中"), time: formatFlightTime(state.nextArrival, true), highlight: false };
    if (train.phase === "dwelling") {
        return { label: tx("停靠中"), time: formatFlightTime(train.timer, true), highlight: true };
    }
    return { label: tx(train.phase === "arriving" ? "进站中" : "离站中"), time: "--:--", highlight: true };
}
function spawnStationTrain(state, trackIndex) {
    const band = stationLayout.track[trackIndex];
    const direction = Math.random() < 0.5 ? 1 : -1;
    const minStopX = 140;
    const maxStopX = Math.max(minStopX + 1, map.width - stationTrainWidth - 140);
    state.stopX = minStopX + Math.random() * (maxStopX - minStopX);
    state.train = {
        trackIndex,
        x: direction > 0 ? -stationTrainWidth : map.width,
        y: band.y + 6,
        width: stationTrainWidth,
        height: band.h - 12,
        phase: "arriving",
        timer: 0,
        direction,
        hitCooldown: 0,
        hitTargets: new Set(),
    };
    showToast(tx(t("event.train_arriving", { track: trackIndex + 1 })), "warning");
}
/** 被进站的列车撞飞：主要沿垂直于轨道（横向列车即为上下）的方向推离车身。 */
function knockPlayerFromTrain(train) {
    const centerY = train.y + train.height / 2;
    const dy = player.y < centerY ? -1 : 1;
    const dx = player.x < train.x ? -1 : player.x > train.x + train.width ? 1 : 0;
    const travel = 240;
    const steps = 26;
    for (let step = 1; step <= steps; step += 1) {
        const nextX = player.x + dx * travel / steps * 0.35;
        const nextY = player.y + dy * travel / steps;
        if (collides(nextX, nextY))
            break;
        player.x = nextX;
        player.y = nextY;
    }
}
/** 列车停靠瞬间若正好压住玩家，把玩家推到最近的空位，避免被卡在车身里。 */
function ejectOverlappingPlayer() {
    const blocking = stationTracks.some((state) => state.train
        && state.train.phase === "dwelling"
        && circleHitsRect(player.x, player.y, player.radius, stationTrainRect(state.train)));
    if (!blocking)
        return;
    for (let step = 1; step <= 40; step += 1) {
        const distance = step * 18;
        for (let angle = 0; angle < 8; angle += 1) {
            const theta = angle * Math.PI / 4;
            const x = player.x + Math.cos(theta) * distance;
            const y = player.y + Math.sin(theta) * distance;
            if (!collides(x, y)) {
                player.x = x;
                player.y = y;
                return;
            }
        }
    }
}
function updateStationTrains(dt) {
    stationTracks.forEach((state, index) => {
        const train = state.train;
        if (!train) {
            state.nextArrival = Math.max(0, state.nextArrival - dt);
            if (state.nextArrival === 0)
                spawnStationTrain(state, index);
            return;
        }
        if (train.phase === "dwelling") {
            train.timer = Math.max(0, train.timer - dt);
            if (train.timer === 0) {
                train.phase = "departing";
                showToast(tx(t("event.train_departing", { track: index + 1 })));
            }
            return; // 停靠期间视作建筑阻挡，不再造成撞击伤害
        }
        train.x += train.direction * stationTrainSpeed * (1 + Math.min(0.6, (eventWave() - 1) * 0.06)) * dt;
        if (train.phase === "arriving" && (train.direction > 0 ? train.x >= state.stopX : train.x <= state.stopX)) {
            train.x = state.stopX;
            train.phase = "dwelling";
            train.timer = stationDwellSeconds;
            ejectOverlappingPlayer();
            return;
        }
        const offscreen = train.direction > 0 ? train.x > map.width + 40 : train.x + train.width < -40;
        if (offscreen) {
            state.train = null;
            state.nextArrival = Math.max(3, 14 - (eventWave() - 1) * 1.2) +
                Math.random() * Math.max(3, 16 - (eventWave() - 1) * 0.9);
            return;
        }
        // 进站 / 离站期间撞到车身：击退并造成高额伤害
        train.hitCooldown = Math.max(0, train.hitCooldown - dt);
        const rect = stationTrainRect(train);
        if (train.hitCooldown === 0 && circleHitsRect(player.x, player.y, player.radius, rect)) {
            train.hitCooldown = 1.2;
            const damage = 70 + Math.min(180, eventWave() * 10);
            if (applyPlayerDamage(damage, undefined, locale.ui.RUN_DEATH_TRAIN)) {
                knockPlayerFromTrain(train);
                addFloatingText(player.x, player.y - 54, t("event.train_damage", { damage }), "#ffd166");
                showToast(tx(t("event.train_hit", { damage })), "warning");
            }
        }
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0)
                return;
            const key = enemy.id || `enemy-${enemies.indexOf(enemy)}`;
            if (train.hitTargets.has(key))
                return;
            const radius = enemyBodyRadius(enemy);
            if (!circleHitsRect(enemy.x, enemy.y, radius, rect))
                return;
            train.hitTargets.add(key);
            const damage = 110 + Math.min(220, eventWave() * 13);
            damageEnemyByNpc(enemy, damage);
            enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, 1.2);
            knockbackEnemyInDirection(enemy, 130, 0, enemy.y < rect.y + rect.h / 2 ? -1 : 1);
            addFloatingText(enemy.x, enemy.y - 36, t("event.train_damage", { damage }), "#ffd166");
        });
    });
}
function findOpenDinnerPosition() {
    for (let attempt = 0; attempt < 120; attempt += 1) {
        const point = {
            x: 90 + Math.random() * (map.width - 180),
            y: 90 + Math.random() * (map.height - 180),
        };
        if (blockedByRects(point.x, point.y, 36))
            continue;
        if (Math.hypot(point.x - player.x, point.y - player.y) < 280)
            continue;
        if (enemies.some((enemy) => enemy.hp > 0 && Math.hypot(point.x - enemy.x, point.y - enemy.y) < 100))
            continue;
        return point;
    }
    return undefined;
}
function spawnYearEndDinner() {
    const point = findOpenDinnerPosition();
    if (!point) {
        yearEndDinnerTimer = 8;
        return;
    }
    yearEndDinner = { ...point, remaining: 22 };
    showToast(t("event.dinner_spawn"), "warning");
}
function applyDinnerToPlayer() {
    if (!yearEndDinner)
        return;
    const dinner = yearEndDinner;
    const restored = Math.min(Math.round(playerState.maxHp * 0.25), playerState.maxHp - playerState.hp);
    playerState.hp += restored;
    statusEffects["年夜饭加速"] = Math.max(statusEffects["年夜饭加速"] || 0, 7);
    addFloatingText(dinner.x, dinner.y - 20, restored ? `+${restored} HP` : t("float.hp_full"), "#ffcf63");
    addFloatingText(player.x, player.y - 50, t("float.dinner_haste"), "#ffcf63");
    showToast(t("event.dinner_heal", { amount: restored, seconds: 7 }));
    yearEndDinner = undefined;
    updateHud();
}
function collectYearEndDinner() {
    if (!yearEndDinner || Math.hypot(player.x - yearEndDinner.x, player.y - yearEndDinner.y) > 76)
        return false;
    applyDinnerToPlayer();
    return true;
}
function collectDinnerForEnemy(enemy) {
    if (!yearEndDinner)
        return;
    const dinner = yearEndDinner;
    const restored = Math.min(Math.round(enemy.maxHp * 0.25), enemy.maxHp - enemy.hp);
    enemy.hp += restored;
    enemy.effects["年夜饭加速"] = Math.max(enemy.effects["年夜饭加速"] || 0, 7 + Math.min(6, Math.floor(eventWave() / 2)));
    addFloatingText(enemy.x, enemy.y - 42, `+${restored} HP`, "#ffcf63");
    showToast(t("event.dinner_enemy", { name: enemy.name || tx("敌人") }));
    spawnImpact(dinner.x, dinner.y, "#ffcf63");
    yearEndDinner = undefined;
}
function updateYearEndDinner(dt) {
    if (!yearEndDinner) {
        yearEndDinnerTimer = Math.max(0, yearEndDinnerTimer - dt);
        if (yearEndDinnerTimer === 0) {
            spawnYearEndDinner();
            yearEndDinnerTimer = Math.max(12, 36 - (eventWave() - 1) * 2.4) + Math.random() * 12;
        }
        return;
    }
    yearEndDinner.remaining = Math.max(0, yearEndDinner.remaining - dt);
    if (yearEndDinner.remaining === 0) {
        yearEndDinner = undefined;
        return;
    }
    const rival = enemies
        .filter((enemy) => enemy.hp > 0 && !enemy.effects["眩晕"] && !enemy.effects["禁锢"])
        .sort((left, right) => Math.hypot(left.x - yearEndDinner.x, left.y - yearEndDinner.y) -
        Math.hypot(right.x - yearEndDinner.x, right.y - yearEndDinner.y))[0];
    if (rival && Math.hypot(rival.x - yearEndDinner.x, rival.y - yearEndDinner.y) < 38) {
        collectDinnerForEnemy(rival);
    }
}
function findTornadoLanding(x, y, tornadoX, tornadoY, enemy) {
    const awayX = x - tornadoX;
    const awayY = y - tornadoY;
    const awayLength = Math.hypot(awayX, awayY) || 1;
    const baseAngle = Math.atan2(awayY / awayLength, awayX / awayLength);
    const blocked = (px, py) => enemy ? isEnemyPositionBlocked(px, py) : collides(px, py);
    for (let distance = 96; distance <= 336; distance += 24) {
        for (let index = 0; index < 12; index += 1) {
            const angle = baseAngle + index * Math.PI / 6;
            const px = Math.max(24, Math.min(map.width - 24, x + Math.cos(angle) * distance));
            const py = Math.max(24, Math.min(map.height - 24, y + Math.sin(angle) * distance));
            if (!blocked(px, py))
                return { x: px, y: py };
        }
    }
    return { x, y };
}
function beginTornadoLift(target, tornado) {
    if (target.player) {
        if (grappleOnRooftop || tornadoPlayerLift)
            return;
        tornadoPlayerLift = { remaining: 1, x: tornado.x, y: tornado.y };
        statusEffects["眩晕"] = Math.max(statusEffects["眩晕"] || 0, 1);
        invulnerableTimer = Math.max(invulnerableTimer, 1);
        showToast(t("event.tornado_lift"), "warning");
        addFloatingText(player.x, player.y - 48, t("float.tornado_lift"), "#c7f5ff");
        return;
    }
    const enemy = target.unit;
    if (!enemy || enemy.tornadoLift || enemy.hp <= 0)
        return;
    enemy.tornadoLift = { remaining: 1, x: tornado.x, y: tornado.y };
    enemy.tornadoInvulnerable = true;
    enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, 1);
    showToast(t("event.tornado_enemy"), "warning");
}
function finishTornadoLift(target, tornadoX, tornadoY) {
    const damage = 70 + eventWave() * 18;
    if (target.player) {
        const landing = findTornadoLanding(player.x, player.y, tornadoX, tornadoY);
        player.x = landing.x;
        player.y = landing.y;
        tornadoPlayerLift = undefined;
        invulnerableTimer = 0;
        delete statusEffects["无敌"];
        delete statusEffects["眩晕"];
        if (applyPlayerDamage(damage, undefined, locale.ui.RUN_DEATH_TORNADO)) {
            statusEffects["减速"] = Math.max(statusEffects["减速"] || 0, 1);
            addFloatingText(player.x, player.y - 52, t("event.tornado_throw", { damage }), "#d9f6ff");
            showToast(t("event.tornado_throw", { damage }), "warning");
        }
        return;
    }
    const enemy = target.unit;
    if (!enemy || !enemy.tornadoLift)
        return;
    const landing = findTornadoLanding(enemy.x, enemy.y, tornadoX, tornadoY, enemy);
    enemy.x = landing.x;
    enemy.y = landing.y;
    enemy.tornadoLift = undefined;
    enemy.tornadoInvulnerable = false;
    delete enemy.effects["眩晕"];
    damageEnemyByNpc(enemy, damage);
    if (enemy.hp > 0)
        enemy.effects["减速"] = Math.max(enemy.effects["减速"] || 0, 1);
}
function updateValleyTornadoes(dt) {
    enemies.forEach((enemy) => {
        if (!enemy.tornadoLift)
            return;
        enemy.tornadoLift.remaining = Math.max(0, enemy.tornadoLift.remaining - dt);
        if (enemy.tornadoLift.remaining === 0) {
            finishTornadoLift({ id: enemy.id || "", x: enemy.x, y: enemy.y, player: false, unit: enemy }, enemy.tornadoLift.x, enemy.tornadoLift.y);
        }
    });
    if (tornadoPlayerLift) {
        tornadoPlayerLift.remaining = Math.max(0, tornadoPlayerLift.remaining - dt);
        if (tornadoPlayerLift.remaining === 0) {
            finishTornadoLift({ id: "player", x: player.x, y: player.y, player: true }, tornadoPlayerLift.x, tornadoPlayerLift.y);
        }
    }
    valleyTornadoes.forEach((tornado) => {
        tornado.phase += dt * 2;
        tornado.speed = 120 + Math.min(450, eventWave() * 20);
        const nextX = tornado.x + tornado.directionX * tornado.speed * dt;
        const nextY = tornado.y + tornado.directionY * tornado.speed * dt;
        if (isEnemyPositionBlocked(nextX, nextY, 36)) {
            tornado.directionX = Math.cos(tornado.phase * 2.7);
            tornado.directionY = Math.sin(tornado.phase * 2.1);
        }
        else {
            tornado.x = nextX;
            tornado.y = nextY;
        }
        const playerTarget = { id: "player", x: player.x, y: player.y, player: true };
        if (!tornadoPlayerLift && !grappleOnRooftop &&
            Math.hypot(player.x - tornado.x, player.y - tornado.y) < player.radius + 34) {
            beginTornadoLift(playerTarget, tornado);
        }
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || enemy.tornadoLift || enemy.tornadoInvulnerable)
                return;
            const radius = enemyBodyRadius(enemy);
            if (Math.hypot(enemy.x - tornado.x, enemy.y - tornado.y) < radius + 34) {
                beginTornadoLift({ id: enemy.id || "", x: enemy.x, y: enemy.y, player: false, unit: enemy }, tornado);
            }
        });
    });
}
function drawYearEndDinner() {
    if (!yearEndDinner)
        return;
    const pulse = 1 + Math.sin(performance.now() / 180) * 0.08;
    context.save();
    context.translate(yearEndDinner.x, yearEndDinner.y);
    context.scale(pulse, pulse);
    context.shadowColor = "#ffcc55";
    context.shadowBlur = 20;
    context.fillStyle = "#b52f38";
    context.beginPath();
    context.ellipse(0, 2, 27, 16, 0, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = "#fff0c1";
    context.beginPath();
    context.ellipse(0, 0, 22, 11, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#d94c37";
    context.beginPath();
    context.arc(-7, -2, 4, 0, Math.PI * 2);
    context.arc(5, 2, 5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#ffd76a";
    context.font = "bold 15px sans-serif";
    context.textAlign = "center";
    context.fillText("E", 0, -30);
    context.restore();
}
function drawValleyTornado(tornado) {
    context.save();
    context.translate(tornado.x, tornado.y);
    context.rotate(tornado.phase);
    context.globalAlpha = 0.78;
    context.shadowColor = "#b9f5ee";
    context.shadowBlur = 18;
    context.strokeStyle = "#d6fff5";
    context.lineWidth = 4;
    for (let index = 0; index < 4; index += 1) {
        const radius = 12 + index * 8 + Math.sin(tornado.phase + index) * 3;
        context.beginPath();
        context.ellipse(0, 0, radius, radius * 0.42, index * 0.24, 0, Math.PI * 1.65);
        context.stroke();
    }
    context.restore();
}
function updateRandomMapEvents(dt) {
    if (duelArena || runEnded)
        return;
    if (mapTheme === "school") {
        updateSchoolClass(dt);
        return;
    }
    if (mapTheme === "station") {
        updateStationTrains(dt);
        return;
    }
    // 升级面板 / 波次间歇只暂停事件队列，不丢弃尚未出场的车次与增援。
    if (config.multiplayer || waveState !== "active")
        return;
    updateEventVolleyQueue(dt);
    if (mapTheme === "ancient_town") {
        updateYearEndDinner(dt);
        return;
    }
    if (mapTheme === "windy_valley") {
        updateValleyTornadoes(dt);
        return;
    }
    if (mapTheme === "airport") {
        updateAirportFlights(dt);
    }
    else {
        if (randomEventWarning > 0) {
            randomEventWarning = Math.max(0, randomEventWarning - dt);
            if (randomEventWarning === 0)
                triggerMapEvent();
        }
        else if (!eventVolleyActive) {
            randomEventTimer -= dt;
            if (randomEventTimer <= 0) {
                randomEventWarning = eventWarningDuration();
                const warning = mapTheme === "hospital"
                    ? "警报：麻醉医生正在赶来！注意躲避注射。"
                    : mapTheme === "music"
                        ? "音乐警报！竖琴即将坠落，请及时离开音场。"
                        : mapTheme === "gym"
                            ? "健身房警报！建筑里有肌肉壮汉正在集结。"
                            : mapTheme === "neon_beach"
                                ? "警报：霓虹浪涌即将拍岸！注意躲避。"
                                : "警报：道路车流即将冲出！离开闪烁车道。";
                showToast(tx(warning), "warning");
            }
        }
        if (mapTheme === "music")
            updateHarpFields(dt);
        if (mapTheme === "gym")
            updateGymRushers(dt);
    }
    for (let index = trafficCars.length - 1; index >= 0; index -= 1) {
        const car = trafficCars[index];
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        let hit = false;
        if (!car.hitTargets.has("player") &&
            Math.abs(car.x - player.x) < car.width / 2 + player.radius &&
            Math.abs(car.y - player.y) < car.height / 2 + player.radius) {
            car.hitTargets.add("player");
            const damage = 72 + Math.min(180, eventWave() * 10);
            if (applyPlayerDamage(damage, undefined, locale.ui.RUN_DEATH_CAR)) {
                statusEffects["眩晕"] = Math.max(statusEffects["眩晕"] || 0, 2.4 + Math.min(2, eventWave() * 0.15));
                if (car.surge)
                    statusEffects["强力减速"] = Math.max(statusEffects["强力减速"] || 0, 1.8);
                addFloatingText(player.x, player.y - 52, t("event.car_stun_label"), "#ffdc63");
                showToast(tx(t("event.car_hit", { damage })), "warning");
            }
            hit = true;
        }
        if (!hit) {
            for (const enemy of enemies) {
                if (enemy.hp <= 0 || car.hitTargets.has(enemy.id || ""))
                    continue;
                const radius = enemyBodyRadius(enemy);
                if (Math.abs(car.x - enemy.x) < car.width / 2 + radius &&
                    Math.abs(car.y - enemy.y) < car.height / 2 + radius) {
                    car.hitTargets.add(enemy.id || "");
                    const damage = 105 + Math.min(220, eventWave() * 13);
                    damageEnemyByNpc(enemy, damage);
                    enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, 2.4 + Math.min(2, eventWave() * 0.15));
                    if (car.surge)
                        enemy.effects["强力减速"] = Math.max(enemy.effects["强力减速"] || 0, 1.8);
                    addFloatingText(enemy.x, enemy.y - 36, t("event.car_stun"), "#ffdc63");
                    hit = true;
                    break;
                }
            }
        }
        if (hit ||
            car.x < -180 || car.y < -180 || car.x > map.width + 180 || car.y > map.height + 180)
            trafficCars.splice(index, 1);
    }
}
function addSkillVisual(skill, target) {
    if (skill.target === "self") {
        skillVisuals.push({
            type: "aura",
            x: player.x,
            y: player.y,
            targetX: player.x,
            targetY: player.y,
            age: 0,
            duration: 0.85,
            color: heroColors.main,
        });
        return;
    }
    if (!target)
        return;
    const isLightning = skill.name.includes("雷");
    const isMeteor = skill.action === "luna_moonfall";
    skillVisuals.push({
        type: isLightning ? "lightning" : isMeteor ? "meteor" : "beam",
        x: player.x,
        y: player.y,
        targetX: target.x,
        targetY: target.y,
        age: 0,
        duration: isLightning || isMeteor ? 0.72 : 0.38,
        color: isLightning ? "#ffe45c" : isMeteor ? "#bda5ff" : heroColors.main,
    });
}
function drawSkillVisuals() {
    skillVisuals.forEach((visual) => {
        const progress = Math.min(1, visual.age / visual.duration);
        const alpha = 1 - progress;
        context.save();
        context.globalAlpha = alpha;
        context.lineCap = "round";
        if (visual.type === "impact") {
            context.shadowColor = visual.color;
            context.shadowBlur = 16;
            context.strokeStyle = visual.color;
            context.lineWidth = 5 * (1 - progress);
            context.beginPath();
            context.arc(visual.x, visual.y, 9 + progress * ((visual.radius || 40) - 9), 0, Math.PI * 2);
            context.stroke();
            context.fillStyle = "#ffffff";
            context.globalAlpha = alpha * 0.75;
            context.beginPath();
            context.arc(visual.x, visual.y, Math.max(2, 8 * (1 - progress)), 0, Math.PI * 2);
            context.fill();
        }
        else if (visual.type === "lightning") {
            const strikeX = visual.targetX;
            const startY = Math.max(0, visual.targetY - 300);
            context.shadowColor = visual.color;
            context.shadowBlur = 24;
            context.strokeStyle = visual.color;
            context.lineWidth = 10;
            context.beginPath();
            context.moveTo(strikeX, startY);
            context.lineTo(strikeX, visual.targetY);
            context.stroke();
            context.shadowBlur = 0;
            context.strokeStyle = "#fffbe0";
            context.lineWidth = 3;
            context.beginPath();
            context.moveTo(strikeX, startY);
            context.lineTo(strikeX, visual.targetY);
            context.stroke();
            context.strokeStyle = visual.color;
            context.lineWidth = 3;
            context.beginPath();
            context.moveTo(strikeX, startY + 24);
            context.lineTo(strikeX - 12, startY + 60);
            context.lineTo(strikeX + 10, startY + 92);
            context.lineTo(strikeX - 8, startY + 130);
            context.stroke();
        }
        else if (visual.type === "meteor") {
            const startX = visual.targetX + 170 * (1 - progress);
            const startY = visual.targetY - 240 * (1 - progress);
            context.shadowColor = visual.color;
            context.shadowBlur = 26;
            context.strokeStyle = visual.color;
            context.lineWidth = 12;
            context.beginPath();
            context.moveTo(startX, startY);
            context.lineTo(visual.targetX, visual.targetY);
            context.stroke();
            context.fillStyle = "#f4eaff";
            context.beginPath();
            context.arc(visual.targetX, visual.targetY, 18 + progress * 50, 0, Math.PI * 2);
            context.fill();
        }
        else if (visual.type === "beam") {
            context.shadowColor = visual.color;
            context.shadowBlur = 18;
            context.strokeStyle = visual.color;
            context.lineWidth = 12 * (1 - progress * 0.45);
            context.beginPath();
            context.moveTo(visual.x, visual.y);
            context.lineTo(visual.targetX, visual.targetY);
            context.stroke();
            context.shadowBlur = 0;
            context.strokeStyle = "#ffffff";
            context.lineWidth = 3;
            context.beginPath();
            context.moveTo(visual.x, visual.y);
            context.lineTo(visual.targetX, visual.targetY);
            context.stroke();
        }
        else if (visual.type === "wave") {
            // 音浪：一圈扩散的声波环
            const radius = (visual.radius || 100) * 0.42 * (0.55 + progress * 0.45);
            context.shadowColor = visual.color;
            context.shadowBlur = 20;
            context.strokeStyle = visual.color;
            context.lineWidth = 7 * (1 - progress);
            context.beginPath();
            context.arc(visual.x, visual.y, radius, 0, Math.PI * 2);
            context.stroke();
            context.strokeStyle = "#ffffff";
            context.lineWidth = 2 * (1 - progress);
            context.beginPath();
            context.arc(visual.x, visual.y, radius * 0.72, 0, Math.PI * 2);
            context.stroke();
        }
        else if (visual.type === "sword") {
            // 剑雨：一把剑从半空落下，插在地上停一会儿再淡出
            const drop = Math.min(1, progress / 0.28);
            const fall = 1 - drop;
            const shrink = progress > 0.82 ? Math.max(0, 1 - (progress - 0.82) / 0.18) : 1;
            const length = 26 * shrink;
            if (length > 0.6) {
                context.translate(visual.x, visual.y - 46 * fall);
                context.rotate(0.42);
                context.shadowColor = visual.color;
                context.shadowBlur = 12;
                context.fillStyle = visual.color;
                // 剑身
                context.fillRect(-1.5, -length, 3, length);
                // 护手与剑柄
                context.fillRect(-5.5, -length - 4, 11, 4);
                context.fillRect(-1.4, -length - 10, 2.8, 6);
                // 剑尖高光
                context.fillStyle = "#ffffff";
                context.globalAlpha = alpha * 0.8;
                context.fillRect(-0.7, -length, 1.4, length * 0.55);
            }
        }
        else if (visual.type === "disc") {
            // 追踪唱片：旋转的圆盘
            const size = (visual.radius || 24) * (1 - progress * 0.3);
            context.translate(visual.x, visual.y);
            context.rotate(progress * Math.PI * 3);
            context.shadowColor = visual.color;
            context.shadowBlur = 16;
            context.fillStyle = "#1b0f22";
            context.strokeStyle = visual.color;
            context.lineWidth = 2.4;
            context.beginPath();
            context.arc(0, 0, size, 0, Math.PI * 2);
            context.fill();
            context.stroke();
            context.fillStyle = visual.color;
            context.beginPath();
            context.arc(0, 0, size * 0.34, 0, Math.PI * 2);
            context.fill();
        }
        else if (visual.type === "ring") {
            const radius = (visual.radius || 120) * (0.25 + 0.75 * progress);
            context.shadowColor = visual.color;
            context.shadowBlur = 22;
            context.strokeStyle = visual.color;
            context.lineWidth = 9 * (1 - progress * 0.72);
            context.beginPath();
            context.arc(visual.x, visual.y, radius, 0, Math.PI * 2);
            context.stroke();
            context.strokeStyle = "#ffffff";
            context.lineWidth = 2 * (1 - progress);
            context.beginPath();
            context.arc(visual.x, visual.y, radius * 0.88, 0, Math.PI * 2);
            context.stroke();
        }
        else if (visual.type === "ring-shot") {
            const x = visual.x + (visual.targetX - visual.x) * progress;
            const y = visual.y + (visual.targetY - visual.y) * progress;
            const radius = (visual.radius || 14) * (0.75 + progress * 0.25);
            context.shadowColor = visual.color;
            context.shadowBlur = 18;
            context.strokeStyle = visual.color;
            context.lineWidth = 4;
            context.beginPath();
            context.arc(x, y, radius, 0, Math.PI * 2);
            context.stroke();
            context.strokeStyle = "#ffffff";
            context.lineWidth = 1.5;
            context.beginPath();
            context.arc(x, y, radius * 0.6, 0, Math.PI * 2);
            context.stroke();
        }
        else if (visual.type === "star") {
            const x = visual.x + (visual.targetX - visual.x) * progress;
            const y = visual.y + (visual.targetY - visual.y) * progress;
            const radius = visual.radius || 14;
            context.translate(x, y);
            context.rotate(progress * Math.PI * 4);
            context.shadowColor = visual.color;
            context.shadowBlur = 20;
            context.fillStyle = visual.color;
            context.beginPath();
            for (let point = 0; point < 10; point += 1) {
                const angle = -Math.PI / 2 + point * Math.PI / 5;
                const distance = point % 2 === 0 ? radius : radius * 0.42;
                const pointX = Math.cos(angle) * distance;
                const pointY = Math.sin(angle) * distance;
                if (point === 0)
                    context.moveTo(pointX, pointY);
                else
                    context.lineTo(pointX, pointY);
            }
            context.closePath();
            context.fill();
            context.fillStyle = "#ffffff";
            context.beginPath();
            context.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
            context.fill();
        }
        else if (visual.type === "trail") {
            const dx = visual.targetX - visual.x;
            const dy = visual.targetY - visual.y;
            const length = Math.hypot(dx, dy) || 1;
            const normalX = -dy / length;
            const normalY = dx / length;
            const taper = Math.sin(progress * Math.PI) * (visual.radius || 24);
            context.shadowColor = visual.color;
            context.shadowBlur = 18;
            context.strokeStyle = visual.color;
            context.lineWidth = Math.max(2, taper);
            context.beginPath();
            context.moveTo(visual.x, visual.y);
            context.quadraticCurveTo((visual.x + visual.targetX) / 2 + normalX * 18, (visual.y + visual.targetY) / 2 + normalY * 18, visual.targetX, visual.targetY);
            context.stroke();
            context.strokeStyle = "#ffffff";
            context.lineWidth = Math.max(1, taper * 0.22);
            context.stroke();
            for (let spark = 1; spark <= 3; spark += 1) {
                const ratio = Math.max(0, progress - spark * 0.08);
                context.globalAlpha = alpha * (1 - spark * 0.2);
                context.fillStyle = visual.color;
                context.beginPath();
                context.arc(visual.x + dx * ratio, visual.y + dy * ratio, Math.max(1, 5 - spark), 0, Math.PI * 2);
                context.fill();
            }
        }
        else if (visual.type === "note") {
            const floatY = Math.sin(progress * Math.PI * 2) * 9;
            context.translate(visual.x, visual.y - progress * 48 + floatY);
            context.rotate((visual.angle || 0) + progress * 0.35);
            context.shadowColor = visual.color;
            context.shadowBlur = 18;
            context.fillStyle = visual.color;
            context.font = `bold ${Math.max(18, visual.radius || 30)}px serif`;
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText(progress > 0.5 ? "♫" : "♪", 0, 0);
            context.fillStyle = "#ffffff";
            context.font = "bold 12px sans-serif";
            context.fillText("✦", 0, -18);
        }
        else if (visual.type === "board") {
            const size = visual.radius || 38;
            context.translate(visual.x, visual.y);
            context.rotate((visual.angle || 0) + progress * Math.PI * 1.8);
            context.shadowColor = visual.color;
            context.shadowBlur = 18;
            context.fillStyle = "#171522";
            context.strokeStyle = visual.color;
            context.lineWidth = 3;
            context.beginPath();
            context.roundRect(-size * 0.28, -size, size * 0.56, size * 2, size * 0.24);
            context.fill();
            context.stroke();
            context.fillStyle = "#fff1d8";
            context.fillRect(-size * 0.12, -size * 0.68, size * 0.24, size * 1.36);
            context.fillStyle = visual.color;
            [-0.62, 0.62].forEach((wheelY) => {
                context.beginPath();
                context.arc(0, size * wheelY, size * 0.42, 0, Math.PI * 2);
                context.fill();
            });
        }
        else if (visual.type === "link") {
            const dx = visual.targetX - visual.x;
            const dy = visual.targetY - visual.y;
            const length = Math.hypot(dx, dy) || 1;
            const normalX = -dy / length;
            const normalY = dx / length;
            const sway = Math.sin(progress * Math.PI * 8) * 14;
            context.shadowColor = visual.color;
            context.shadowBlur = 16;
            context.strokeStyle = visual.color;
            context.lineWidth = 4;
            context.beginPath();
            context.moveTo(visual.x, visual.y);
            context.quadraticCurveTo((visual.x + visual.targetX) / 2 + normalX * sway, (visual.y + visual.targetY) / 2 + normalY * sway, visual.targetX, visual.targetY);
            context.stroke();
            context.setLineDash([8, 8]);
            context.lineDashOffset = -progress * 32;
            context.strokeStyle = "#ffffff";
            context.lineWidth = 1.5;
            context.stroke();
            context.setLineDash([]);
        }
        else if (visual.type === "slash") {
            const radius = (visual.radius || 60) * (0.65 + progress * 0.35);
            context.translate(visual.x, visual.y);
            context.rotate(visual.angle || 0);
            context.shadowColor = visual.color;
            context.shadowBlur = 22;
            context.strokeStyle = visual.color;
            context.lineWidth = 13 * (1 - progress * 0.7);
            context.beginPath();
            context.arc(0, 0, radius, -1.05 + progress * 0.35, 1.05 + progress * 0.35);
            context.stroke();
            context.strokeStyle = "#fff8db";
            context.lineWidth = 3;
            context.stroke();
        }
        else if (visual.type === "ball") {
            const x = visual.x + (visual.targetX - visual.x) * progress;
            const y = visual.y + (visual.targetY - visual.y) * progress - Math.sin(progress * Math.PI) * 35;
            const size = visual.radius || 12;
            context.translate(x, y);
            context.rotate(progress * Math.PI * 5);
            context.shadowColor = visual.color;
            context.shadowBlur = 12;
            context.fillStyle = "#f36a30";
            context.strokeStyle = "#ffe0a6";
            context.lineWidth = 2;
            context.beginPath();
            context.arc(0, 0, size, 0, Math.PI * 2);
            context.fill();
            context.stroke();
            context.beginPath();
            context.moveTo(-size, 0);
            context.lineTo(size, 0);
            context.moveTo(0, -size);
            context.lineTo(0, size);
            context.stroke();
        }
        else if (visual.type === "sigil") {
            const radius = (visual.radius || 70) * (0.82 + progress * 0.18);
            context.translate(visual.x, visual.y);
            context.rotate((visual.angle || 0) + progress * 0.35);
            context.shadowColor = visual.color;
            context.shadowBlur = 22;
            context.strokeStyle = visual.color;
            context.lineWidth = 3 * (1 - progress * 0.5);
            context.beginPath();
            context.arc(0, 0, radius, 0, Math.PI * 2);
            context.stroke();
            context.setLineDash([radius * 0.14, radius * 0.08]);
            context.lineDashOffset = progress * radius;
            context.lineWidth = 1.5;
            context.beginPath();
            context.arc(0, 0, radius * 0.76, 0, Math.PI * 2);
            context.stroke();
            context.setLineDash([]);
            context.strokeStyle = "#fff1e8";
            context.lineWidth = 2;
            context.beginPath();
            context.arc(0, 0, radius * 0.36, Math.PI * 0.12, Math.PI * 1.78);
            context.stroke();
            context.fillStyle = visual.color;
            for (let mark = 0; mark < 8; mark += 1) {
                const angle = mark * Math.PI / 4;
                context.beginPath();
                context.arc(Math.cos(angle) * radius * 0.9, Math.sin(angle) * radius * 0.9, 2.5, 0, Math.PI * 2);
                context.fill();
            }
        }
        else if (visual.type === "crescent") {
            const x = visual.x + (visual.targetX - visual.x) * progress;
            const y = visual.y + (visual.targetY - visual.y) * progress -
                Math.sin(progress * Math.PI) * Math.min(42, Math.hypot(visual.targetX - visual.x, visual.targetY - visual.y) * 0.08);
            const size = visual.radius || 28;
            context.translate(x, y);
            context.rotate((visual.angle || 0) + progress * Math.PI * 2.6);
            context.shadowColor = visual.color;
            context.shadowBlur = 20;
            context.strokeStyle = visual.color;
            context.lineWidth = Math.max(4, size * 0.25);
            context.beginPath();
            context.arc(0, 0, size * 0.68, -1.2, 1.2);
            context.stroke();
            context.strokeStyle = "#fff0ed";
            context.lineWidth = Math.max(1.5, size * 0.07);
            context.beginPath();
            context.arc(0, 0, size * 0.68, -1.05, 0.95);
            context.stroke();
            context.strokeStyle = "#8b1832";
            context.lineWidth = 3;
            context.beginPath();
            context.moveTo(-size * 0.2, size * 0.55);
            context.lineTo(size * 0.34, -size * 0.55);
            context.stroke();
        }
        else if (visual.type === "rail") {
            const dx = visual.targetX - visual.x;
            const dy = visual.targetY - visual.y;
            const length = Math.hypot(dx, dy) || 1;
            const normalX = -dy / length;
            const normalY = dx / length;
            context.shadowColor = visual.color;
            context.shadowBlur = 16;
            context.strokeStyle = visual.color;
            context.lineWidth = 8 * (1 - progress * 0.65);
            [-1, 1].forEach((side) => {
                context.beginPath();
                context.moveTo(visual.x + normalX * side * 7, visual.y + normalY * side * 7);
                context.lineTo(visual.targetX + normalX * side * 7, visual.targetY + normalY * side * 7);
                context.stroke();
            });
            context.strokeStyle = "#effaff";
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(visual.x, visual.y);
            context.lineTo(visual.targetX, visual.targetY);
            context.stroke();
            const pulse = (progress * 1.7) % 1;
            context.fillStyle = "#ffffff";
            context.beginPath();
            context.arc(visual.x + dx * pulse, visual.y + dy * pulse, 4 * (1 - progress), 0, Math.PI * 2);
            context.fill();
        }
        const customVisual = [
            "ring", "trail", "note", "board", "link", "slash", "ball", "sigil", "crescent", "rail",
        ].includes(visual.type);
        if (!customVisual && visual.type !== "aura" && visual.type !== "impact" && visual.type !== "disc") {
            const radius = visual.type === "lightning" ? 20 + progress * 46 : 12 + progress * 36;
            context.strokeStyle = visual.color;
            context.lineWidth = Math.max(1, 5 * (1 - progress));
            context.beginPath();
            context.arc(visual.targetX, visual.targetY, radius, 0, Math.PI * 2);
            context.stroke();
        }
        else {
            const radius = visual.radius
                ? visual.radius * (0.22 + progress * 0.78)
                : 24 + progress * 42;
            context.shadowColor = visual.color;
            context.shadowBlur = 20;
            context.strokeStyle = visual.color;
            context.lineWidth = 5 * (1 - progress * 0.55);
            context.beginPath();
            context.arc(visual.x, visual.y, radius, 0, Math.PI * 2);
            context.stroke();
            context.fillStyle = visual.color;
            context.globalAlpha = alpha * 0.16;
            context.beginPath();
            context.arc(visual.x, visual.y, radius, 0, Math.PI * 2);
            context.fill();
        }
        context.restore();
    });
    drawGrappleMotionVisuals();
}
/** 飞索角色的动态绳索与锚点反馈。 */
function drawGrappleMotionVisuals() {
    const hook = grappleHook;
    if (!hook)
        return;
    const color = "#ff8a3d";
    const castProgress = hook.phase === "cast"
        ? Math.max(0, Math.min(1, hook.elapsed / hook.duration))
        : 1;
    const startX = player.x;
    const startY = player.y;
    const endX = hook.phase === "cast"
        ? startX + (hook.targetX - startX) * castProgress
        : player.x;
    const endY = hook.phase === "cast"
        ? startY + (hook.targetY - startY) * castProgress
        : player.y;
    const lineStartX = hook.phase === "cast" ? startX : hook.targetX;
    const lineStartY = hook.phase === "cast" ? startY : hook.targetY;
    const lineEndX = endX;
    const lineEndY = endY;
    const dx = lineEndX - lineStartX;
    const dy = lineEndY - lineStartY;
    const length = Math.hypot(dx, dy) || 1;
    const sway = hook.phase === "reel" ? Math.sin(hook.elapsed * 16) * Math.min(10, length * 0.025) : 0;
    const controlX = (lineStartX + lineEndX) / 2 - (dy / length) * sway;
    const controlY = (lineStartY + lineEndY) / 2 + (dx / length) * sway;
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    context.globalAlpha = hook.phase === "cast" ? 0.72 : 0.9;
    context.shadowColor = color;
    context.shadowBlur = 12;
    context.strokeStyle = color;
    context.lineWidth = hook.phase === "cast" ? 3 : 6;
    context.beginPath();
    context.moveTo(lineStartX, lineStartY);
    context.quadraticCurveTo(controlX, controlY, lineEndX, lineEndY);
    context.stroke();
    context.shadowBlur = 0;
    context.strokeStyle = "#fff4df";
    context.lineWidth = hook.phase === "cast" ? 1 : 2;
    context.setLineDash([8, 10]);
    context.lineDashOffset = -hook.elapsed * 90;
    context.beginPath();
    context.moveTo(lineStartX, lineStartY);
    context.quadraticCurveTo(controlX, controlY, lineEndX, lineEndY);
    context.stroke();
    context.setLineDash([]);
    if (hook.phase === "cast") {
        const pulse = 1 + Math.sin(hook.elapsed * 28) * 0.18;
        context.globalAlpha = 0.92;
        context.fillStyle = "#fff4df";
        context.shadowColor = color;
        context.shadowBlur = 14;
        context.beginPath();
        context.arc(endX, endY, 5 * pulse, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = color;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(endX, endY, 10 * pulse, 0, Math.PI * 2);
        context.stroke();
    }
    else {
        const pulse = 1 + Math.sin(hook.elapsed * 20) * 0.12;
        context.globalAlpha = 0.78;
        context.shadowColor = color;
        context.shadowBlur = 12;
        context.strokeStyle = "#fff4df";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(hook.targetX, hook.targetY, 12 * pulse, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = color;
        context.beginPath();
        context.arc(hook.targetX, hook.targetY, 3.5, 0, Math.PI * 2);
        context.fill();
    }
    context.restore();
}
/**
 * 静态阻挡的统一判定：建筑（obstacles）加上停靠中的列车。
 * 非火车站主题时 stationTracks 里没有列车，多出的判定开销可忽略。
 */
function blockedByRects(x, y, radius) {
    if (obstacles.some((item) => {
        const nearestX = Math.max(item.x, Math.min(x, item.x + item.w));
        const nearestY = Math.max(item.y, Math.min(y, item.y + item.h));
        return (x - nearestX) ** 2 + (y - nearestY) ** 2 < radius ** 2;
    }))
        return true;
    return stationTracks.some((state) => {
        const train = state.train;
        if (!train || train.phase !== "dwelling")
            return false;
        const nearestX = Math.max(train.x, Math.min(x, train.x + train.width));
        const nearestY = Math.max(train.y, Math.min(y, train.y + train.height));
        return (x - nearestX) ** 2 + (y - nearestY) ** 2 < radius ** 2;
    });
}
function collides(x, y) {
    if (x - player.radius < 0 ||
        y - player.radius < 0 ||
        x + player.radius > map.width ||
        y + player.radius > map.height) {
        return true;
    }
    if (duelArena)
        return false;
    return blockedByRects(x, y, player.radius);
}
function movePlayer(dx, dy) {
    if (playerMovementLocked())
        return;
    // 飞索·抓 / 飞索·移期间，位置由技能状态机独占，避免普通屋顶移动
    // 将角色每帧夹回起始建筑，抵消飞索的牵引位移。
    if (grappleHook || grappleLeap)
        return;
    // 飞索超人站在屋顶上：俯视角下顶面就是平台，WASD 四向都能走。
    // 脚下这栋建筑不参与地面碰撞（人站在顶上而不是地面），否则真实地图里
    // 相邻建筑与路障会把玩家死死卡住，表现成「上屋顶后完全动不了」。
    if (grappleOnRooftop && grappleRooftopRect) {
        const roof = grappleRooftopRect;
        const inset = player.radius * 0.5;
        const minX = roof.x + inset;
        const maxX = roof.x + roof.w - inset;
        const minY = roof.y - player.radius;
        const maxY = roof.y + roof.h - player.radius;
        player.x = Math.max(minX, Math.min(maxX, player.x + dx));
        player.y = Math.max(minY, Math.min(maxY, player.y + dy));
        return;
    }
    if (!collides(player.x + dx, player.y))
        player.x += dx;
    if (!collides(player.x, player.y + dy))
        player.y += dy;
}
function resetPlayerMotion() {
    movementVelocity.x = 0;
    movementVelocity.y = 0;
}
function advancePlayerMotion(inputX, inputY, dt, maxSpeed) {
    if (dt <= 0)
        return;
    const inputLength = Math.hypot(inputX, inputY);
    if (inputLength > 1) {
        inputX /= inputLength;
        inputY /= inputLength;
    }
    const targetX = inputX * Math.max(0, maxSpeed);
    const targetY = inputY * Math.max(0, maxSpeed);
    const deltaX = targetX - movementVelocity.x;
    const deltaY = targetY - movementVelocity.y;
    const deltaLength = Math.hypot(deltaX, deltaY);
    if (deltaLength > 0) {
        const movingTowardTarget = inputLength > 0 &&
            movementVelocity.x * targetX + movementVelocity.y * targetY >= 0;
        const currentSpeed = Math.hypot(movementVelocity.x, movementVelocity.y);
        const targetSpeed = Math.hypot(targetX, targetY);
        const braking = inputLength === 0 || targetSpeed < currentSpeed && movingTowardTarget;
        const maxChange = (braking ? MOVE_BRAKING : MOVE_ACCELERATION) * Math.max(0, dt);
        const scale = Math.min(1, maxChange / deltaLength);
        movementVelocity.x += deltaX * scale;
        movementVelocity.y += deltaY * scale;
    }
    const beforeX = player.x;
    const beforeY = player.y;
    movePlayer(movementVelocity.x * dt, movementVelocity.y * dt);
    if (Math.abs(player.x - beforeX) < 0.001)
        movementVelocity.x = 0;
    if (Math.abs(player.y - beforeY) < 0.001)
        movementVelocity.y = 0;
}
function updateCamera(dt) {
    const targetX = clampCameraOffset(player.x + movementVelocity.x * CAMERA_LOOK_AHEAD, window.innerWidth, map.width);
    const targetY = clampCameraOffset(player.y + movementVelocity.y * CAMERA_LOOK_AHEAD, window.innerHeight, map.height);
    const follow = 1 - Math.exp(-CAMERA_SMOOTHING * Math.max(0, dt));
    camera.x += (targetX - camera.x) * follow;
    camera.y += (targetY - camera.y) * follow;
    if (Math.abs(targetX - camera.x) < 0.05)
        camera.x = targetX;
    if (Math.abs(targetY - camera.y) < 0.05)
        camera.y = targetY;
}
const pathCellSize = 64;
const pathColumns = Math.ceil(map.width / pathCellSize);
const pathRows = Math.ceil(map.height / pathCellSize);
/**
 * 敌人行走碰撞半径。移动、寻路、击退、牵引、部署必须全部用这一个值：
 * 旧实现击退用 17、移动判定用 24，敌人被击退到距墙 17~24 的位置后就落进
 * 「移动判定认为被堵死、但击退又觉得可以站」的死角，从此每一步都被拒绝，永久卡墙。
 */
const ENEMY_PATH_RADIUS = 24;
function isEnemyPositionBlocked(x, y, radius = ENEMY_PATH_RADIUS) {
    if (x < radius || y < radius || x > map.width - radius || y > map.height - radius)
        return true;
    return blockedByRects(x, y, radius);
}
function findEnemyPath(startX, startY, targetX, targetY) {
    const cellCount = pathColumns * pathRows;
    const startColumn = Math.max(0, Math.min(pathColumns - 1, Math.floor(startX / pathCellSize)));
    const startRow = Math.max(0, Math.min(pathRows - 1, Math.floor(startY / pathCellSize)));
    let goalColumn = Math.max(0, Math.min(pathColumns - 1, Math.floor(targetX / pathCellSize)));
    let goalRow = Math.max(0, Math.min(pathRows - 1, Math.floor(targetY / pathCellSize)));
    const isBlockedCell = (column, row) => column < 0 || row < 0 || column >= pathColumns || row >= pathRows ||
        isEnemyPositionBlocked(column * pathCellSize + pathCellSize / 2, row * pathCellSize + pathCellSize / 2);
    if (isBlockedCell(goalColumn, goalRow)) {
        let foundGoal = false;
        for (let radius = 1; radius <= 4 && !foundGoal; radius += 1) {
            for (let y = -radius; y <= radius && !foundGoal; y += 1) {
                for (let x = -radius; x <= radius; x += 1) {
                    if (Math.max(Math.abs(x), Math.abs(y)) !== radius)
                        continue;
                    if (!isBlockedCell(goalColumn + x, goalRow + y)) {
                        goalColumn += x;
                        goalRow += y;
                        foundGoal = true;
                        break;
                    }
                }
            }
        }
        if (!foundGoal)
            return [];
    }
    const start = startRow * pathColumns + startColumn;
    const goal = goalRow * pathColumns + goalColumn;
    const previous = new Int32Array(cellCount);
    previous.fill(-1);
    const queue = new Int32Array(cellCount);
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    previous[start] = start;
    const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (head < tail && previous[goal] === -1) {
        const current = queue[head++];
        const column = current % pathColumns;
        const row = Math.floor(current / pathColumns);
        for (const [dx, dy] of directions) {
            const nextColumn = column + dx;
            const nextRow = row + dy;
            if (isBlockedCell(nextColumn, nextRow))
                continue;
            const next = nextRow * pathColumns + nextColumn;
            if (previous[next] !== -1)
                continue;
            previous[next] = current;
            queue[tail++] = next;
        }
    }
    if (previous[goal] === -1)
        return [];
    const path = [];
    for (let cell = goal; cell !== start; cell = previous[cell]) {
        path.push({
            x: (cell % pathColumns) * pathCellSize + pathCellSize / 2,
            y: Math.floor(cell / pathColumns) * pathCellSize + pathCellSize / 2,
        });
    }
    path.reverse();
    return path;
}
function moveEnemyToward(enemy, target, distance, dt) {
    const directDistance = Math.hypot(target.x - enemy.x, target.y - enemy.y);
    let blockedAhead = false;
    const steps = Math.max(1, Math.ceil(Math.min(distance, directDistance) / 24));
    for (let step = 1; step <= steps; step += 1) {
        const fraction = step / steps;
        if (isEnemyPositionBlocked(enemy.x + (target.x - enemy.x) * fraction, enemy.y + (target.y - enemy.y) * fraction)) {
            blockedAhead = true;
            break;
        }
    }
    let destination = { x: target.x, y: target.y };
    if (blockedAhead) {
        const targetColumn = Math.floor(target.x / pathCellSize);
        const targetRow = Math.floor(target.y / pathCellSize);
        enemy.pathTimer = Math.max(0, (enemy.pathTimer || 0) - dt);
        if (!enemy.path || enemy.pathTimer <= 0 || enemy.pathTargetId !== target.id ||
            Math.floor((enemy.pathTargetX || 0) / pathCellSize) !== targetColumn ||
            Math.floor((enemy.pathTargetY || 0) / pathCellSize) !== targetRow) {
            enemy.path = findEnemyPath(enemy.x, enemy.y, target.x, target.y);
            enemy.pathIndex = 0;
            enemy.pathTimer = 0.65;
            enemy.pathTargetId = target.id;
            enemy.pathTargetX = target.x;
            enemy.pathTargetY = target.y;
        }
        const path = enemy.path || [];
        let pathIndex = enemy.pathIndex || 0;
        while (pathIndex < path.length && Math.hypot(path[pathIndex].x - enemy.x, path[pathIndex].y - enemy.y) < 16) {
            pathIndex += 1;
        }
        enemy.pathIndex = pathIndex;
        destination = path[pathIndex] || target;
    }
    else {
        enemy.path = undefined;
        enemy.pathIndex = 0;
        enemy.pathTimer = 0;
    }
    const dx = destination.x - enemy.x;
    const dy = destination.y - enemy.y;
    const length = Math.hypot(dx, dy);
    if (!length)
        return;
    const travel = Math.min(distance, length);
    const nextX = enemy.x + dx / length * travel;
    const nextY = enemy.y + dy / length * travel;
    const resolved = constrainToStarCages(enemy, nextX, nextY);
    if (!isEnemyPositionBlocked(resolved.x, enemy.y))
        enemy.x = resolved.x;
    if (!isEnemyPositionBlocked(enemy.x, resolved.y))
        enemy.y = resolved.y;
}
function movePlayerToward(targetX, targetY, distance) {
    if (playerMovementLocked())
        return 0;
    const startX = player.x;
    const startY = player.y;
    const deltaX = targetX - startX;
    const deltaY = targetY - startY;
    const length = Math.hypot(deltaX, deltaY);
    if (!length)
        return 0;
    const travel = Math.min(distance, length);
    const steps = Math.max(1, Math.ceil(travel / 8));
    for (let step = 1; step <= steps; step += 1) {
        const ratio = travel * step / steps / length;
        const nextX = startX + deltaX * ratio;
        const nextY = startY + deltaY * ratio;
        if (collides(nextX, nextY))
            break;
        player.x = nextX;
        player.y = nextY;
    }
    return Math.hypot(player.x - startX, player.y - startY);
}
/**
 * 记录一次击杀并推进被动。
 * @param viaFrenzy 该击杀是否由「狂舞」状态下失控的敌人完成
 * @param viaMinion 该击杀是否由琵琶女的小兵完成
 */
function registerKill(viaFrenzy, viaMinion) {
    passiveState.kills += 1;
    triggerHeroSpeech("kill");
    if (viaFrenzy)
        passiveState.frenzyKills += 1;
    if (viaMinion)
        passiveState.minionKills += 1;
    if (heroPassive.id === "blood_reaper") {
        skillVisuals.push({
            type: "sigil", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.6, color: "#ff526f", radius: 34, angle: Math.random() * Math.PI,
        });
        addFloatingText(player.x, player.y - 44, "✦", "#ff7187");
    }
    Object.entries(heroPassive.on_kill || {}).forEach(([stat, amount]) => {
        addPassiveStat(stat, amount);
    });
    // 窗口型（luna）：达到阈值授予一次性强化窗口
    if (heroPassive.every_kills && passiveState.kills % heroPassive.every_kills === 0) {
        if (heroPassive.every_kills_effect) {
            passiveState.burstReady = true;
            showToast(t("passive.burst_ready", { effect: t(`passive.effect.${heroPassive.every_kills_effect}`) }));
        }
    }
    // 层数型（tech）：达到阈值永久 +1 层，之后每次施放都生效
    if (heroPassive.threshold_effect === "tech_stack" && heroPassive.every_kills &&
        passiveState.kills % heroPassive.every_kills === 0) {
        passiveState.techBonus += 1;
        showToast(t("passive.tech_stack_up", { count: passiveState.techBonus }), "success");
    }
    // 篮球少年：每击杀 5 个敌人弹夹容量 +1
    if (heroPassive.id === "bball_magazine") {
        const killsPerBonus = heroPassive.kills_per_magazine_bonus || 5;
        if (passiveState.kills % killsPerBonus === 0) {
            bballMagazineMax += 1;
            if (bballReloadTimer <= 0 && !bballInfiniteAmmo) {
                bballMagazine = Math.min(bballMagazineMax, bballMagazine + 1);
            }
            addFloatingText(player.x, player.y - 50, "弹夹 +1", "#ff6b35");
        }
    }
    if (heroPassive.id === "dualblade_fast" && dualbladeCyclone) {
        dualbladeCycloneAttacks += 3;
        addFloatingText(player.x, player.y - 48, t("float.dualblade_cyclone"), "#9ffff1");
    }
    if (heroPassive.id === "dualblade_fast" && dualbladeSoul && dualbladeSoulBlades < 50) {
        dualbladeSoulBlades += 1;
        addFloatingText(player.x, player.y - 48, t("float.dualblade_soul"), "#d8fff8");
    }
    // 爱吃糖：每击杀 10 个敌人，标记场上一个敌人为【糖果】（场上没敌人就等下一个）。
    if (heroPassive.id === "candy_girl_sugar" && heroPassive.every_kills &&
        passiveState.kills % heroPassive.every_kills === 0) {
        markCandyTargets(candySuperSugar ? 3 : (heroPassive.candy_mark_count || 1));
    }
    // 弦音不绝：狂舞击杀或小兵击杀累计到阈值 → 之后每次十面埋伏多召唤 1 名小兵（可叠加层数）
    if (heroPassive.threshold_effect !== "extra_minion")
        return;
    const frenzyGoal = heroPassive.frenzy_kills || 0;
    const minionGoal = heroPassive.minion_kills || 0;
    const frenzyReady = frenzyGoal > 0 && viaFrenzy && passiveState.frenzyKills % frenzyGoal === 0;
    const minionReady = minionGoal > 0 && viaMinion && passiveState.minionKills % minionGoal === 0;
    if (!frenzyReady && !minionReady)
        return;
    passiveState.minionBonus += heroPassive.minion_bonus || 1;
    showToast(t("passive.pipa_minion_bonus", { count: passiveState.minionBonus }));
}
/**
 * 共鸣层数：敌人被电音人的技能命中时叠层，叠满后被施加狂舞。
 * @param castId 本次技能实例的编号。同一次施法对同一敌人只计 1 层，
 *               这样碟片风暴的 10 枚唱片不会把层数瞬间叠满。
 * @returns 是否刚刚叠满并触发了效果
 */
function addResonanceStack(enemy, castId, frenzyTurns) {
    const required = heroPassive.stack_required || 0;
    if (required <= 0 || heroPassive.stack_effect !== "frenzy")
        return false;
    const casts = enemy.resonanceCasts || (enemy.resonanceCasts = new Set());
    if (casts.has(castId))
        return false;
    casts.add(castId);
    enemy.resonanceStacks = (enemy.resonanceStacks || 0) + 1;
    if (enemy.resonanceStacks < required)
        return false;
    enemy.resonanceStacks = 0;
    const turns = frenzyTurns || heroPassive.stack_frenzy_turns || 3;
    enemy.effects["狂舞"] = Math.max(enemy.effects["狂舞"] || 0, turns);
    addFloatingText(enemy.x, enemy.y - 56, t("float.resonance_max", { turns }), "#ff5cf0");
    return true;
}
/** 对处于狂舞状态的敌人增伤。 */
function frenzyDamageScale(enemy) {
    if ((enemy.effects["狂舞"] || 0) <= 0)
        return 1;
    return heroPassive.frenzy_damage_scale || 1;
}
/**
 * 仅当强化窗口属于指定效果时才消耗它，避免用错技能时白白浪费。
 */
function consumeBurst(effect) {
    if (!passiveState.burstReady || heroPassive.every_kills_effect !== effect)
        return false;
    passiveState.burstReady = false;
    return true;
}
/**
 * 月相扩张：额外陨石落在「不是最近、但仍在施法范围内」的敌人身上。
 * 若范围内只剩最近那一个敌人，则落在次近目标；没有第二目标时不额外投放。
 */
function dropExtraMeteor(skill, radius, primary) {
    const castRange = skill.cast_range || 560;
    const candidates = enemies
        .filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= castRange)
        .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y));
    const secondary = candidates.find((enemy) => enemy !== primary);
    if (!secondary) {
        showToast(t("passive.meteor_no_target"), "warning");
        return;
    }
    const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - secondary.x, enemy.y - secondary.y) <= radius);
    victims.forEach((enemy) => hitEnemy(enemy, skill.damage, skill.effect, skill.effect_turns * 2));
    queuePvpAttack("skill", nearbyPvpTargets(secondary.x, secondary.y, radius), skill.id);
    skillVisuals.push({
        type: "aura", x: secondary.x, y: secondary.y, targetX: secondary.x, targetY: secondary.y,
        age: 0, duration: 0.85, color: "#bda5ff",
    });
    addFloatingText(secondary.x, secondary.y - 52, t("float.meteor_extra"), "#bda5ff");
    showToast(t("passive.extra_meteor", { hits: victims.length }));
}
function addEnemyLoot(enemy, source = "player") {
    if (enemy.experienceAwarded)
        return;
    enemy.experienceAwarded = true;
    supplies.push({ x: enemy.x, y: enemy.y, type: "energy", collected: false });
    const experience = enemy.kind === "boss"
        ? BOSS_EXPERIENCE
        : enemy.anesthetist ? 160 : enemy.kind === "brute" ? 30 : enemy.kind === "runner" ? 18 : 10;
    if (coinSettlementEnabled()) {
        runKills += 1;
        const category = enemy.kind === "boss"
            ? "boss"
            : enemy.anesthetist
                ? "anesthetist"
                : enemy.gymRusher
                    ? "gymRusher"
                    : (enemy.kind === "dummy" ? "grunt" : enemy.kind);
        runKillBreakdown[category] += 1;
    }
    registerKill(source === "frenzy" || (enemy.effects["狂舞"] || 0) > 0, source === "minion");
    // 爱吃棉花糖：敌人死亡后原地留下一片棉花糖，持续伤害并减速经过的敌人。
    if (candyMarshmallowCard && heroPassive.id === "candy_girl_sugar") {
        candyMarshmallows.push({
            x: enemy.x, y: enemy.y, radius: 120, remaining: 5,
            damage: Math.max(4, Math.round(4 + wave * 1.5)), tickTimer: 0.5,
        });
    }
    grantSkillExperience(experience, enemy.x, enemy.y);
}
function damageEnemyByNpc(enemy, damage, source = "npc") {
    if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
        return false;
    if (schoolClassDuration > 0)
        damage *= 0.8;
    const actualDamage = Math.min(enemy.hp, Math.max(1, Math.round(damage)));
    enemy.hp = Math.max(0, enemy.hp - actualDamage);
    addFloatingText(enemy.x, enemy.y - 28, `-${actualDamage}`, "#ffdc63");
    spawnImpact(enemy.x, enemy.y, "#ffdc63");
    if (enemy.hp <= 0) {
        if (enemy.duelBot)
            finishDuelRound(true);
        else if (!enemy.friendlySummon) {
            addEnemyLoot(enemy, source === "minion" ? "minion" : source === "frenzy" ? "frenzy" : "player");
        }
    }
    return true;
}
function getEnemyTarget(enemy) {
    if (enemy.effects["狂舞"] > 0) {
        const otherEnemy = enemies
            .filter((candidate) => candidate !== enemy && !candidate.friendlySummon && candidate.hp > 0)
            .sort((left, right) => Math.hypot(left.x - enemy.x, left.y - enemy.y) -
            Math.hypot(right.x - enemy.x, right.y - enemy.y))[0];
        const target = otherEnemy || enemy;
        return {
            id: target.id || `enemy-${enemies.indexOf(target)}`,
            x: target.x,
            y: target.y,
            player: false,
            unit: target,
        };
    }
    const candidates = [];
    if (!enemy.anesthetist || !anesthetizedTargets.has("player")) {
        candidates.push({ id: "player", x: player.x, y: player.y, player: true });
    }
    enemies.forEach((candidate) => {
        if (candidate === enemy || candidate.hp <= 0)
            return;
        if (enemy.anesthetist) {
            if (candidate.anesthetist || anesthetizedTargets.has(candidate.id || ""))
                return;
        }
        else if (!candidate.anesthetist && !candidate.friendlySummon) {
            return;
        }
        candidates.push({
            id: candidate.id || `enemy-${enemies.indexOf(candidate)}`,
            x: candidate.x,
            y: candidate.y,
            player: false,
            unit: candidate,
        });
    });
    pipaMinions.forEach((minion, index) => {
        if (minion.hp <= 0)
            return;
        candidates.push({
            id: minion.id || `pipa-minion-${index}`,
            x: minion.x,
            y: minion.y,
            player: false,
            unit: minion,
        });
    });
    if (!candidates.length)
        return undefined;
    candidates.sort((left, right) => {
        const leftDistance = Math.hypot(left.x - enemy.x, left.y - enemy.y) *
            (!enemy.anesthetist && left.unit?.anesthetist ? 0.65 : 1);
        const rightDistance = Math.hypot(right.x - enemy.x, right.y - enemy.y) *
            (!enemy.anesthetist && right.unit?.anesthetist ? 0.65 : 1);
        return leftDistance - rightDistance;
    });
    return candidates[0];
}
function attackEnemyTarget(attacker, target) {
    if (target.player) {
        let incoming = attacker.attack * (1 - Math.min(3, attacker.hateStacks || 0) * 0.1);
        if (attacker.weaponType) {
            const weaponHit = weaponMatch(attacker.weaponType, playerWeaponType);
            incoming *= weaponHit.multiplier;
            showWeaponFx(weaponHit.relation, player.x, player.y - 58);
        }
        const landed = applyPlayerDamage(incoming, attacker);
        if (landed && attacker.anesthetist && !anesthetizedTargets.has(target.id)) {
            anesthetizedTargets.add(target.id);
            statusEffects["眩晕"] = Math.max(statusEffects["眩晕"] || 0, 2);
            addFloatingText(player.x, player.y - 54, t("event.injection_stun"), "#f5f7ff");
            showToast(t("event.injected"), "warning");
        }
        return;
    }
    const victim = target.unit;
    if (!victim)
        return;
    damageEnemyByNpc(victim, attacker.attack * (1 - Math.min(3, attacker.hateStacks || 0) * 0.1));
    if (attacker.anesthetist && !anesthetizedTargets.has(target.id)) {
        anesthetizedTargets.add(target.id);
        victim.effects["眩晕"] = Math.max(victim.effects["眩晕"] || 0, 2);
        addFloatingText(victim.x, victim.y - 42, t("event.injection_stun"), "#f5f7ff");
    }
}
/**
 * 一剑封喉（江湖客被动）：目标每损失 1% 生命，本次攻击 +0.6% 概率直接斩杀。
 * 判定放在伤害结算里，斩杀时把伤害补到目标当前生命值，复用统一的死亡结算。
 */
function rollExecute(enemy) {
    const perPercent = heroPassive.execute_per_percent || 0;
    if (perPercent <= 0 || enemy.maxHp <= 0 || enemy.hp <= 0)
        return false;
    const missingRatio = Math.max(0, Math.min(1, 1 - enemy.hp / enemy.maxHp));
    if (missingRatio <= 0)
        return false;
    return Math.random() < Math.min(0.95, missingRatio * 100 * perPercent);
}
/** 机甲失控：同时作用于移动速度与输出/承伤的倍率。 */
function techSpeedMultiplier() {
    return techDamageTakenDoubled ? 2 : 1;
}
/** 电死你：技能命中后连带电击目标周围的敌人，走 NPC 伤害通道（非技能伤害）。 */
function triggerTechElectrocute(source) {
    const radius = 140;
    const damage = 10 + wave * 2;
    skillVisuals.push({
        type: "beam", x: source.x, y: source.y, targetX: source.x, targetY: source.y,
        age: 0, duration: 0.34, color: "#7df9ff",
    });
    enemies.forEach((other) => {
        if (other === source || other.hp <= 0 || other.tornadoInvulnerable)
            return;
        if (Math.hypot(other.x - source.x, other.y - source.y) > radius)
            return;
        damageEnemyByNpc(other, damage, "npc");
        addFloatingText(other.x, other.y - 44, t("float.tech_shock"), "#7df9ff");
    });
}
function hitEnemy(enemy, damage, effect = "", effectTurns = 0, electrify = false) {
    if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
        return 0;
    // 爱吃糖：命中被标记的敌人就把它当成糖果吃掉（秒杀）并回血。
    if (enemy.candyMarked && heroPassive.id === "candy_girl_sugar") {
        eatCandyTarget(enemy);
        return 0;
    }
    const woundStacks = dualbladeWound ? enemy.dualbladeWoundStacks || 0 : 0;
    if (woundStacks > 0)
        damage *= 1 + woundStacks * 0.2;
    if (schoolClassDuration > 0)
        damage *= 0.8;
    const weaponHit = enemy.weaponType ? weaponMatch(playerWeaponType, enemy.weaponType) : null;
    if (weaponHit)
        showWeaponFx(weaponHit.relation, enemy.x, enemy.y - 58);
    damage = Math.max(1, Math.round(damage * (weaponHit?.multiplier || 1) * playerState.damageMultiplier * bandDamageMultiplier() * frenzyDamageScale(enemy)
        * adrenalineDamageMultiplier() * (1 - (enemy.defenseReduction || 0))));
    const critChance = Math.min(1, playerState.critChance +
        (heroPassive.id === "dualblade_fast" && dualbladeFastTimer > 0
            ? heroPassive.fast_crit_bonus || 0.5
            : 0));
    const critical = critChance > 0 && Math.random() < critChance;
    if (critical)
        damage = Math.round(damage * playerState.critMultiplier);
    if (isDualToneHero() && dualToneUltimateRemaining > 0) {
        damage = Math.round(damage * (config.skills[0]?.ultimate_damage_scale || 1));
    }
    const executed = rollExecute(enemy);
    if (executed)
        damage = Math.max(damage, enemy.hp);
    const actualDamage = Math.min(enemy.hp, damage);
    if (trainingMode && enemy.trainingDummy) {
        enemy.damageTaken = (enemy.damageTaken || 0) + actualDamage;
        trainingDamageTotal += actualDamage;
        if (trainingDamageLabel)
            trainingDamageLabel.textContent = `${locale.ui.TRAINING_DAMAGE || "木桩伤害"} ${Math.round(trainingDamageTotal)}`;
    }
    enemy.hp = Math.max(0, enemy.hp - actualDamage);
    if (trainingMode && enemy.trainingDummy)
        enemy.hp = enemy.maxHp;
    if (actualDamage > 0)
        bandRegisterHit();
    bankAdrenalineDamage(actualDamage);
    if (itTaciturn && !itTaciturnBasicResolving && actualDamage > 0) {
        itStoredSkillDamage += actualDamage;
    }
    if (dualbladeWound && actualDamage > 0) {
        enemy.dualbladeWoundStacks = woundStacks + 1;
        if (enemy.hp > 0)
            addFloatingText(enemy.x, enemy.y - 58, t("float.dualblade_wound"), "#9ffff1");
    }
    // 吸魂：被自己打死的敌人临死免死一次，进入 5 秒无敌狂舞转而攻击同伴。
    if (soulReapActive && enemy.hp <= 0 && !enemy.soulReaped && !enemy.duelBot &&
        !enemy.friendlySummon && !enemy.tornadoInvulnerable) {
        enemy.soulReaped = true;
        enemy.hp = Math.max(1, Math.round(enemy.maxHp * 0.35));
        enemy.tornadoInvulnerable = true;
        enemy.effects["狂舞"] = 5;
        addFloatingText(enemy.x, enemy.y - 60, t("float.soul_reap"), "#ff5cf0");
    }
    healFromDamage(actualDamage, enemy.x, enemy.y);
    if (effect && effectTurns > 0) {
        enemy.effects[effect] = Math.max(enemy.effects[effect] || 0, effectTurns);
        if (effect === "中毒") {
            const poisonSkill = config.skills.find((item) => item.action === "moss_spore");
            enemy.poisonDamage = Math.max(enemy.poisonDamage, 4 + wave + (poisonSkill?.poison_damage_bonus || 0));
            enemy.poisonTimer = 1;
        }
    }
    // 樱花少女被动：任何技能命中都会引燃目标
    if (heroPassive.id === "sakura_ignite")
        igniteSakuraTarget(enemy);
    addFloatingText(enemy.x, enemy.y - 28, `-${actualDamage}`, critical ? "#ffd75e" : "#ff668d");
    if (critical)
        addFloatingText(enemy.x, enemy.y - 52, t("float.crit"), "#ffd75e");
    if (executed)
        addFloatingText(enemy.x, enemy.y - 56, t("float.execute"), "#fff2b0");
    if (enemy.hp <= 0) {
        if (enemy.duelBot)
            finishDuelRound(true);
        else
            addEnemyLoot(enemy);
    }
    if (electrify && techElectrocuteActive)
        triggerTechElectrocute(enemy);
    spawnImpact(enemy.x, enemy.y, heroColors.main);
    return actualDamage;
}
function healFromDamage(damage, x, y) {
    if (damage <= 0 || playerState.lifesteal <= 0 || lifestealSuppressionTimer > 0)
        return;
    /* WB3:lifestealsuppress */
    const restored = Math.min(playerState.maxHp - playerState.hp, Math.floor(damage * playerState.lifesteal));
    if (restored <= 0)
        return;
    playerState.hp += restored;
    addFloatingText(x, y - 46, t("float.heal", { amount: restored }), "#9cff65");
    updateHud();
}
/**
 * 当前技能与被动提供的额外减伤乘子，与装备减伤乘算叠加。
 * 钢铁领域/最后防线/磁轨冲锋/绝对装甲不会互相覆盖，而是逐层相乘。
 */
function activeDamageMultiplier() {
    let multiplier = 1;
    if (steelDomain)
        multiplier *= 1 - (steelDomain.skill.self_reduction || 0);
    if (lastStand)
        multiplier *= 1 - (lastStand.skill.self_reduction || 0);
    if (magRailCharge)
        multiplier *= 1 - (magRailCharge.skill.charge_reduction || 0);
    if (heroPassive.id === "absolute_armor") {
        const maxStacks = heroPassive.armor_max_stacks || 10;
        multiplier *= 1 - Math.min(maxStacks, armorCharges) * (heroPassive.armor_per_hit || 0.01);
    }
    return Math.max(0.02, multiplier);
}
function applyPlayerDamage(damage, attacker, deathCause) {
    if (isGrappleHero() && grappleOnRooftop)
        return false;
    if (heroPassive.id === "star_energy" && (statusEffects["星环守护"] || 0) > 0 && starGuardCharges > 0) {
        starGuardCharges -= 1;
        starEnergy = Math.min(6, starEnergy + 3);
        if (starEnergy >= 6)
            starEmpowered = true;
        addFloatingText(player.x, player.y - 38, "✦ +3", "#8bdcff");
        const guardSkill = config.skills.find((skill) => skill.action === "star_guard");
        if ((skillProgress.get(guardSkill?.id || "")?.tier || 1) >= 3) {
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= getPlayerAttackRange()) {
                    hitEnemy(enemy, damage * (guardSkill?.guard_reflect_multiplier || 2));
                }
            });
        }
        return false;
    }
    if (player.invulnerable) {
        addFloatingText(player.x, player.y - 34, t("float.invulnerable_dodge"), "#ff8a00");
        return false;
    }
    if (jianghuDash) {
        addFloatingText(player.x, player.y - 34, t("float.invulnerable_dodge"), "#ffd98e");
        return false;
    }
    if (afterimageDash) {
        addFloatingText(player.x, player.y - 34, t("float.invulnerable_dodge"), "#49e6e0");
        return false;
    }
    if (sakuraSong && sakuraSong.remaining > 0) {
        addFloatingText(player.x, player.y - 34, t("float.sakura_invincible"), "#ffb7d5");
        return false;
    }
    // 御剑飞行：额外的闪避加成与被动闪避叠加
    const flightDodge = (statusEffects["御剑飞行"] || 0) > 0
        ? (jianghuFlightSkill()?.flight_dodge || 0.5)
        : 0;
    if (Math.random() < Math.min(0.95, playerState.dodgeChance + flightDodge)) {
        addFloatingText(player.x, player.y - 34, t("float.dodge"), "#8c9aff");
        return false;
    }
    if (schoolClassDuration > 0)
        damage *= 0.8;
    if (techDamageTakenDoubled)
        damage *= 2;
    if (ldFateActive) {
        damage *= ldFateMultiplier;
        ldFateMultiplier *= 2;
    }
    // 零号壁垒·绝对装甲：每次受击充能；满层时下一次受击消耗全部层数换护盾。
    if (heroPassive.id === "absolute_armor") {
        const maxStacks = heroPassive.armor_max_stacks || 10;
        if (armorCharges >= maxStacks) {
            const shield = Math.round(playerState.maxHp * (heroPassive.armor_shield_ratio || 0.15));
            playerState.shield += shield;
            statusEffects["装甲护盾"] = Math.max(statusEffects["装甲护盾"] || 0, heroPassive.armor_shield_duration || 5);
            armorCharges = 0;
            skillVisuals.push({
                type: "sigil", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
                age: 0, duration: 0.8, color: "#b9e8ff", radius: player.radius + 22,
            });
            skillVisuals.push({
                type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
                age: 0, duration: 0.45, color: "#ffffff", radius: player.radius + 12,
            });
            addFloatingText(player.x, player.y - 60, t("passive.absolute_armor", { stacks: maxStacks, max: maxStacks, shield }), "#8bdcff");
        }
        else {
            armorCharges += 1;
            skillVisuals.push({
                type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
                age: 0, duration: 0.24, color: "#8bdcff", radius: player.radius + 10,
            });
        }
    }
    const thornArmor = (statusEffects["荆棘护甲"] || 0) > 0;
    const thornMultiplier = thornArmor ? playerState.thornDamageMultiplier : 1;
    const reducedDamage = Math.max(1, Math.round(damage * (1 - playerState.damageReduction) * thornMultiplier * activeDamageMultiplier()));
    const absorbed = Math.min(playerState.shield, reducedDamage);
    playerState.shield -= absorbed;
    const healthDamage = reducedDamage - absorbed;
    playerState.hp = Math.max(0, playerState.hp - healthDamage);
    if (reducedDamage > 0)
        damageFlashRemaining = 0.18;
    if (lastStand)
        lastStand.damageTaken += reducedDamage; /* WB3:armor */
    if (absorbed > 0)
        addFloatingText(player.x, player.y - 28, t("float.shield_absorb", { amount: absorbed }), "#ffffff");
    if (healthDamage > 0)
        addFloatingText(player.x, player.y - 28, `-${healthDamage}`, "#ff668d");
    if (thornArmor && attacker) {
        hitEnemy(attacker, playerState.thornReturnDamage);
        addFloatingText(attacker.x, attacker.y - 38, `荆棘反伤 ${playerState.thornReturnDamage}`, "#b7ef55");
    }
    // IT老师·礼尚往来：活着才反击；反弹走 hitEnemy（技能伤害通道）。
    if (heroPassive.id === "it_payback" && reducedDamage > 0 && playerState.hp > 0) {
        triggerItPayback(reducedDamage, attacker);
    }
    if (playerState.hp <= 0) {
        playerState.hp = 0;
        finishRun(deathCause || (attacker ? locale.ui.RUN_DEATH_MONSTER : locale.ui.RUN_DEATH_MAP));
    }
    else {
        showToast(t("combat.player_damaged", {
            reduction: Math.round(playerState.damageReduction * 100),
            damage: healthDamage,
            absorbed,
        }), "warning");
    }
    updateHud();
    return true;
}
function botCombatBeam(bot) {
    const beam = rosterCombat(bot.heroId || "volt").basic_beam;
    return beam || { color: heroColors.main, duration: 0.22 };
}
function updateDuelBot(bot, dt) {
    if (!duelRoundActive || bot.hp <= 0)
        return;
    const botCombat = rosterCombat(bot.heroId || "volt");
    const distance = distanceTo(bot.x, bot.y);
    const attackRange = botCombat.basic_range;
    const preferredDistance = attackRange > 150 ? attackRange * 0.7 : attackRange * 0.72;
    if (!bot.effects["眩晕"] && !bot.effects["禁锢"] && distance > 0) {
        let direction = 0;
        if (distance > preferredDistance + 24)
            direction = 1;
        else if (attackRange > 150 && distance < preferredDistance - 35)
            direction = -0.55;
        if (direction !== 0) {
            const speed = bot.speed * enemySlowMultiplier(bot, 0.5) * dt * direction;
            const next = constrainToStarCages(bot, Math.max(38, Math.min(map.width - 38, bot.x + (player.x - bot.x) / distance * speed)), Math.max(38, Math.min(map.height - 38, bot.y + (player.y - bot.y) / distance * speed)));
            bot.x = next.x;
            bot.y = next.y;
        }
    }
    bot.attackTimer = Math.max(0, bot.attackTimer - dt);
    if (distance <= attackRange && bot.attackTimer === 0 && !bot.effects["眩晕"]) {
        bot.attackTimer = 1 / Math.min(2, 1.35 + duelRound * 0.08);
        skillVisuals.push({
            type: "beam", x: bot.x, y: bot.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.22, color: botCombatBeam(bot).color,
        });
        applyPlayerDamage(bot.attack, bot);
        if (playerState.hp <= 0 || !duelRoundActive)
            return;
    }
    bot.skillTimer = Math.max(0, (bot.skillTimer || 0) - dt);
    if (bot.skillTimer !== 0 || bot.effects["眩晕"])
        return;
    if (distance > Math.max(attackRange * 1.6, 220)) {
        bot.skillTimer = 1;
        return;
    }
    bot.skillTimer = 6 + Math.random() * 2;
    const effect = botCombat.bot_skill_effect;
    const effectDuration = botCombat.bot_skill_effect_turns;
    const damage = Math.round(bot.attack * botCombat.bot_skill_damage_scale);
    const botColor = rosterPalette(bot.heroId || "volt");
    skillVisuals.push({
        type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.45, color: botColor.main, radius: 85,
    });
    addFloatingText(player.x, player.y - 45, `${bot.name} 技能`, botColor.main);
    statusEffects[effect] = Math.max(statusEffects[effect] || 0, effectDuration);
    applyPlayerDamage(damage, bot);
}
function knockbackEnemy(enemy, distance) {
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    const length = Math.hypot(dx, dy) || 1;
    knockbackEnemyInDirection(enemy, distance, dx / length, dy / length);
}
function knockbackEnemyInDirection(enemy, distance, directionX, directionY) {
    const startX = enemy.x;
    const startY = enemy.y;
    const steps = Math.max(1, Math.ceil(distance / 8));
    for (let step = 1; step <= steps; step += 1) {
        const ratio = step / steps;
        const nextX = startX + directionX * distance * ratio;
        const nextY = startY + directionY * distance * ratio;
        // 与敌人移动共用同一套阻挡判定（含边界 + 建筑 + 停靠列车），绝不推进到移动判定走不出来的位置
        if (isEnemyPositionBlocked(nextX, nextY))
            break;
        const resolved = constrainToStarCages(enemy, nextX, nextY);
        if (isEnemyPositionBlocked(resolved.x, resolved.y))
            break;
        enemy.x = resolved.x;
        enemy.y = resolved.y;
    }
    skillVisuals.push({
        type: "aura",
        x: enemy.x,
        y: enemy.y,
        targetX: enemy.x,
        targetY: enemy.y,
        age: 0,
        duration: 0.35,
        color: "#ffe45c",
    });
}
function distanceToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared)
        return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function dashStrike(skill) {
    const startX = player.x;
    const startY = player.y;
    const distance = movePlayerToward(player.x + facing.x * (skill.dash_range || 230), player.y + facing.y * (skill.dash_range || 230), skill.dash_range || 230);
    const hitEnemies = enemies.filter((enemy) => enemy.hp > 0 && distanceToSegment(enemy.x, enemy.y, startX, startY, player.x, player.y) <= 34);
    hitEnemies.forEach((enemy) => hitEnemy(enemy, skill.damage));
    const pvpVictims = [...remotePlayers.values()].filter((remote) => remote.hp > 0 && distanceToSegment(remote.x, remote.y, startX, startY, player.x, player.y) <= 42);
    queuePvpAttack("skill", pvpVictims, skill.id);
    skillVisuals.push({
        type: "beam",
        x: startX,
        y: startY,
        targetX: player.x,
        targetY: player.y,
        age: 0,
        duration: 0.3,
        color: "#ff4fa3",
    });
    showToast(hitEnemies.length
        ? `${skill.name} 冲刺 ${Math.round(distance)} 距离，命中路径上 ${hitEnemies.length} 个敌人。`
        : `${skill.name} 向前冲刺 ${Math.round(distance)} 距离，路径上没有敌人。`);
}
function distanceTo(x, y) {
    return Math.hypot(player.x - x, player.y - y);
}
function collectSupply() {
    if (skillIsPaused())
        return;
    if (!nearestSupply) {
        showToast("附近没有可收集的物资。", "warning");
        return;
    }
    nearestSupply.collected = true;
    lootCollected += 1;
    if (nearestSupply.type === "health") {
        const restored = Math.min(30, playerState.maxHp - playerState.hp);
        playerState.hp += restored;
        addFloatingText(nearestSupply.x, nearestSupply.y - 18, restored ? `+${restored} HP` : t("float.hp_full"), "#ff668d");
        showToast(restored ? `收集成功：恢复 ${restored} 点生命。` : "收集成功：生命值已满。");
    }
    else {
        const restored = Math.min(35, playerState.maxEnergy - playerState.energy);
        playerState.energy += restored;
        addFloatingText(nearestSupply.x, nearestSupply.y - 18, restored ? t("basic.energy_gain", { amount: restored }) : t("float.energy_full"), "#49e6e0");
        showToast(restored ? `收集成功：恢复 ${restored} 点能量。` : "收集成功：能量已满。");
    }
    nearestSupply = undefined;
    pickupPrompt.hidden = true;
    updateHud();
}
function nearestEnemy(maxRange) {
    return enemies
        .filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= maxRange)
        .sort((a, b) => distanceTo(a.x, a.y) - distanceTo(b.x, b.y))[0];
}
function remotePlayersInRange(maxRange) {
    if (!friendlyFire)
        return [];
    return [...remotePlayers.values()].filter((remote) => remote.hp > 0 && Math.hypot(player.x - remote.x, player.y - remote.y) <= maxRange);
}
function queuePvpAttack(kind, targets, skillId, castId) {
    if (!config.multiplayer || !friendlyFire || playerActionsLocked() || (!targets.length && kind !== "skill"))
        return;
    if (kind === "skill" && skillId) {
        for (let index = pendingPvpAttacks.length - 1; index >= 0; index -= 1) {
            const pending = pendingPvpAttacks[index];
            if (pending.kind !== "skill" || pending.skill_id !== skillId)
                continue;
            const targetIds = new Set(pending.target_ids);
            targets.forEach((target) => targetIds.add(target.player_id));
            pending.target_ids = [...targetIds];
            return;
        }
    }
    queuePvpAction(kind, targets, skillId, castId);
}
function queuePvpAction(kind, targets, skillId, castId) {
    if (!config.multiplayer || !friendlyFire)
        return;
    const targetIds = [...new Set(targets.map((target) => target.player_id))];
    pendingPvpAttacks.push({
        id: `${config.multiplayer.player_id}-${Date.now()}-${attackSequence++}`,
        kind,
        ...(skillId ? { skill_id: skillId } : {}),
        ...(skillId ? { skill_tier: skillProgress.get(skillId)?.tier || 1 } : {}),
        ...(castId ? { cast_id: castId } : {}),
        target_ids: targetIds,
    });
}
/** 飞索·移落地包：施法包 250ms 前就发走了，落地伤害必须按真实落点单独上报。 */
function queueGrappleLanding(skillId, x, y, radius, targets) {
    if (!config.multiplayer || !friendlyFire)
        return;
    pendingPvpAttacks.push({
        id: `${config.multiplayer.player_id}-${Date.now()}-${attackSequence++}`,
        kind: "grapple_landing",
        skill_id: skillId,
        skill_tier: skillProgress.get(skillId)?.tier || 1,
        target_ids: [...new Set(targets.map((target) => target.player_id))],
        landing_x: x,
        landing_y: y,
        landing_radius: radius,
    });
}
function nearbyPvpTargets(x, y, radius) {
    if (!friendlyFire)
        return [];
    return [...remotePlayers.values()].filter((remote) => remote.hp > 0 && Math.hypot(remote.x - x, remote.y - y) <= radius);
}
function nearestRemoteAt(x, y, range) {
    if (!friendlyFire)
        return undefined;
    return [...remotePlayers.values()]
        .filter((remote) => remote.hp > 0 && Math.hypot(remote.x - x, remote.y - y) <= range)
        .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
}
function castCrescent(skill, target) {
    const startX = player.x;
    const startY = player.y;
    const dx = target.x - startX;
    const dy = target.y - startY;
    const length = Math.hypot(dx, dy) || 1;
    const range = skill.dash_range || 480;
    const endX = startX + dx / length * range;
    const endY = startY + dy / length * range;
    const victims = enemies.filter((enemy) => enemy.hp > 0 && distanceToSegment(enemy.x, enemy.y, startX, startY, endX, endY) < 42 &&
        (enemy.x - startX) * dx + (enemy.y - startY) * dy > 0);
    skillVisuals.push({
        type: "beam", x: startX, y: startY, targetX: endX, targetY: endY,
        age: 0, duration: 0.48, color: "#bda5ff",
    });
    victims.forEach((enemy) => hitEnemy(enemy, skill.damage, skill.effect, skill.effect_turns * 2));
    const pvpVictims = [...remotePlayers.values()].filter((remote) => remote.hp > 0 && distanceToSegment(remote.x, remote.y, startX, startY, endX, endY) < 42 &&
        (remote.x - startX) * dx + (remote.y - startY) * dy > 0);
    queuePvpAttack("skill", pvpVictims, skill.id);
    showToast(t("skill.luna_crescent", { range, hits: victims.length }));
}
function startTabletVolley(skill, extraTablets = 0, extraKnockback = 0) {
    const directionX = facing.x || 1;
    const directionY = facing.y;
    const distance = skill.dash_range || 200;
    const targetX = Math.max(30, Math.min(map.width - 30, player.x + directionX * distance));
    const targetY = Math.max(30, Math.min(map.height - 30, player.y + directionY * distance));
    tabletProjectiles.length = 0;
    const lanes = [-2, -1, 0, 1, 2];
    // 超频协议：额外发射的平板走中央航道，击退更强
    for (let index = 0; index < extraTablets; index += 1)
        lanes.push(0);
    lanes.forEach((lane) => {
        tabletProjectiles.push({
            startX: player.x,
            startY: player.y,
            targetX,
            targetY,
            lane,
            directionX,
            directionY,
            age: 0,
            duration: 0.75,
            hitEnemies: new Set(),
        });
    });
    tabletExtraKnockback = extraKnockback;
    tabletVolley = {
        x: targetX,
        y: targetY,
        radius: skill.radius || 100,
        damage: skill.damage,
        effect: skill.effect,
        effectTurns: skill.effect_turns * 2,
        targetIds: new Set(),
    };
    addFloatingText(player.x, player.y - 40, t("float.tablets_start"), "#49e6e0");
    showToast(t("skill.tech_tablets_launch", { distance }));
}
function startAfterimageDash(skill, extraTrips = 0) {
    const distance = skill.dash_range || 180;
    const castId = `${config.multiplayer?.player_id || "local"}-dash-${Date.now()}-${attackSequence++}`;
    afterimage = { x: player.x, y: player.y, age: 0, duration: 3.2 };
    afterimageDash = {
        castId,
        originX: player.x,
        originY: player.y,
        directionX: facing.x || 1,
        directionY: facing.y,
        distance,
        duration: distance / (player.speed * 2.4),
        elapsed: 0,
        phase: "out",
        segmentStartX: player.x,
        segmentStartY: player.y,
        hitEnemies: new Set(),
        hitPlayerIds: new Set(),
        damage: skill.damage,
        completedSegments: 0,
        totalSegments: 6 + ((skill.extra_round_trips || 0) + extraTrips) * 2,
    };
    if (config.multiplayer)
        queuePvpAction("dash_start", [], skill.id, castId);
    showToast(t("skill.tech_afterimage_start", { trips: afterimageDash.totalSegments / 2 }));
}
// ───────────────────────── 飞索超人：飞索·抓 / 飞索·移 / 万重飞索 ─────────────────────────
/** 是否是飞索超人（很多行为要按英雄区分）。 */
function isGrappleHero() {
    return config.heroId === "grapple";
}
/** 取飞索超人的某个技能配置。 */
function grappleSkill(action) {
    return config.skills.find((skill) => skill.action === action);
}
/** 取飞索超人的技能阶级。 */
function grappleTier(action) {
    const skill = grappleSkill(action);
    return skill ? (skillProgress.get(skill.id)?.tier || 1) : 1;
}
/** 建筑列表（给纯函数模块用；只取判定需要的字段）。 */
function grappleObstacles() {
    return obstacles.map((obstacle) => ({
        x: obstacle.x,
        y: obstacle.y,
        w: obstacle.w,
        h: obstacle.h,
        type: obstacle.type,
    }));
}
/* ---------- 被动：停在建筑上方，能量恢复加速 ---------- */
/**
 * 判定玩家当前是否站在某个建筑上方。
 *
 * 「上方」= 脚部（圆心 + 半径）位于建筑矩形覆盖的屋顶区域内。
 * 这里用 `findRooftopUnder` 的纯函数判定，和地面碰撞（圆心距矩形）是两套逻辑。
 */
function updateGrappleRooftop() {
    if (!isGrappleHero())
        return;
    // 飞索状态机飞行期间不要插手屋顶判定，否则会把正在被拉拽的玩家弹走。
    if (grappleHook || grappleLeap || grappleMyriad)
        return;
    const footY = player.y + player.radius;
    if (grappleOnRooftop && grappleRooftopRect) {
        const roof = grappleRooftopRect;
        const margin = 8;
        // 已经站在屋顶上：只判断有没有走出顶面，不再逐帧重新「发现」屋顶。
        // 逐帧 findRooftopUnder 会被相邻建筑抢走判定，状态一抖动，
        // 普攻禁用 / E 只锁建筑 / 被动层数全都会跟着失效。
        const inside = player.x >= roof.x - margin && player.x <= roof.x + roof.w + margin &&
            footY >= roof.y - margin && footY <= roof.y + roof.h + margin;
        if (inside)
            return;
        grappleOnRooftop = false;
        grappleRooftopRect = undefined;
        // 自己走出边缘：就近推出建筑，别把玩家瞬移到建筑另一侧。
        const left = player.x - roof.x;
        const right = roof.x + roof.w - player.x;
        const top = footY - roof.y;
        const bottom = roof.y + roof.h - footY;
        const nearest = Math.min(left, right, top, bottom);
        if (nearest === left)
            player.x = roof.x - player.radius - 2;
        else if (nearest === right)
            player.x = roof.x + roof.w + player.radius + 2;
        else if (nearest === top)
            player.y = roof.y - player.radius - 2;
        else
            player.y = roof.y + roof.h + player.radius + 2;
        let guard = 0;
        while (collides(player.x, player.y) && guard < 40) {
            player.y += 12;
            guard += 1;
        }
        addFloatingText(player.x, player.y - 46, t("float.grapple_fall"), "#ff9d7a");
        return;
    }
}
/**
 * 被动计时：每 2 秒 +1 层能量恢复加速（无上限）。
 *
 * 规则：
 * - 在建筑上时层数持续累积；
 * - 回到地面时保留层数 3 秒（宽限期），期间回到建筑上会**保留一半层数**；
 * - 在建筑之间跳跃（不落地）层数不变。
 *
 * 实际规则在纯函数 `advanceGrapplePassive` 里，方便单测。
 */
function updateGrapplePassive(dt) {
    if (!isGrappleHero())
        return;
    const result = advanceGrapplePassive(grapplePassiveState, dt, grappleOnRooftop);
    if (!result.stacksChanged)
        return;
    grappleEnergyStacks = grapplePassiveState.stacks;
    if (result.halved) {
        addFloatingText(player.x, player.y - 46, t("float.grapple_stack_half"), "#ff8a3d");
    }
    else if (grappleEnergyStacks > 0) {
        addFloatingText(player.x, player.y - 46, `⚡ ×${grappleEnergyStacks}`, "#ff8a3d");
    }
}
/** 能量恢复速度倍率：每层 +10%。 */
function grappleEnergyRegenMultiplier() {
    if (!isGrappleHero())
        return 1;
    return grappleEnergyRegenScale(grappleEnergyStacks);
}
/* ---------- E「飞索·抓」 ---------- */
/** 找到飞索命中的实体；从屋顶发射时排除脚下建筑，只允许锁定其他建筑。 */
function grappleHookHit(skill) {
    const tier = skillProgress.get(skill.id)?.tier || 1;
    const onlyStructure = (skill.hook_only_structure || 0) > 0 || tier >= 3 || grappleOnRooftop;
    const obstacles = grappleObstacles().filter((obstacle) => !grappleOnRooftop || !grappleRooftopRect ||
        obstacle.x !== grappleRooftopRect.x || obstacle.y !== grappleRooftopRect.y ||
        obstacle.w !== grappleRooftopRect.w || obstacle.h !== grappleRooftopRect.h);
    const targets = onlyStructure
        ? []
        : enemies
            .filter((enemy) => enemy.hp > 0)
            .map((enemy, index) => ({
            id: enemy.id || `grapple-${index}`,
            x: enemy.x,
            y: enemy.y,
            radius: enemyBodyRadius(enemy),
        }));
    return castGrappleRay(player.x, player.y, facing.x || 1, facing.y, skill.hook_range || 620, obstacles, targets, onlyStructure, map.width, map.height);
}
/**
 * 施放飞索·抓。
 *
 * 飞索沿移动方向飞出，命中建筑 / 敌方英雄 / 地图边缘后停下，
 * 然后把玩家**拉向**命中点 —— 不是瞬间移动，而是匀速飞过去。
 */
function castGrappleHook(skill) {
    const tier = skillProgress.get(skill.id)?.tier || 1;
    // 升阶效果优先读 tier_effects patch（配置驱动），tier 只是兜底。
    const deferDamage = (skill.hook_defer_damage || 0) > 0 || tier >= 2;
    const pierceStun = (skill.hook_pierce_stun || 0) > 0 || tier >= 3;
    const rooftopTransfer = grappleOnRooftop;
    const onlyStructure = (skill.hook_only_structure || 0) > 0 || tier >= 3 || rooftopTransfer;
    const directionX = facing.x || 1;
    const directionY = facing.y;
    const range = skill.hook_range || 620;
    const hit = grappleHookHit(skill);
    const landing = hit
        ? resolveGrappleLanding(player.x, player.y, hit, player.radius, map.width, map.height)
        : undefined;
    const targetX = landing?.x ?? player.x + directionX * range;
    const targetY = landing?.y ?? player.y + directionY * range;
    if (rooftopTransfer && hit?.kind !== "building")
        return;
    // 命中敌方英雄时，该敌人在自己飞行过程中保持眩晕。
    let hitEnemy;
    if (hit && hit.kind === "enemy" && hit.targetId) {
        hitEnemy = enemies.find((enemy) => (enemy.id || "") === hit.targetId);
    }
    const flightSpeed = skill.hook_flight_speed || 720;
    const distance = Math.hypot(targetX - player.x, targetY - player.y);
    const duration = Math.max(0.12, distance / flightSpeed);
    // 2 阶：全图眩晕。配置时长优先，tier 兜底至少覆盖整个拉拽过程。
    const globalStun = skill.hook_global_stun || (tier >= 2 ? Math.max(1.2, duration) : 0);
    grappleHook = {
        skillId: skill.id,
        skillName: skill.name,
        phase: "cast",
        targetX,
        targetY,
        targetObstacle: hit?.obstacle,
        hitKind: hit?.kind || "edge",
        hitEnemy,
        elapsed: 0,
        duration,
        flightSpeed,
        flightDamage: skill.hook_flight_damage || 0,
        damageInterval: skill.hook_flight_damage_interval || 0.35,
        damageTimer: 0,
        hitEnemies: new Set(),
        radius: skill.radius || 130,
        damage: skill.damage || 0,
        globalStun,
        deferDamage,
        onlyStructure,
        pierceStun,
        rooftopTransfer,
        pendingDamage: [],
    };
    // 联机 1v1：按飞索射线上报对手（圆形判定会把背后的对手也算进来）。
    const pvpVictims = friendlyFire
        ? [...remotePlayers.values()].filter((remote) => remote.hp > 0 &&
            distanceToSegment(remote.x, remote.y, player.x, player.y, player.x + directionX * range, player.y + directionY * range) <= 46)
        : [];
    if (pvpVictims.length)
        queuePvpAttack("skill", pvpVictims, skill.id);
    // 2 阶：命中瞬间给全场存活敌人挂眩晕。世界不再冻结 ——
    // 地图事件、状态倒计时、投射物都照常推进，只有敌人行动被眩晕拦住。
    if (globalStun > 0) {
        let stunned = 0;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0)
                return;
            enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, globalStun);
            stunned += 1;
        });
        if (stunned > 0) {
            addFloatingText(player.x, player.y - 52, t("float.grapple_global_stun"), "#ffe45c");
        }
    }
    addSkillVisual(skill);
    skillVisuals.push({
        type: "beam",
        x: player.x,
        y: player.y,
        targetX,
        targetY,
        age: 0,
        duration: 0.16,
        color: "#ff8a3d",
    });
    showToast(t("skill.grapple_hook_start", { name: skill.name }));
}
/**
 * 推进飞索状态机。
 *
 * `cast` 阶段：飞索在空中飞（玩家原地不动，只是连线）。
 * `reel` 阶段：玩家被拉向命中点 —— 匀速移动，期间无敌、可穿建筑。
 */
function advanceGrappleHook(dt) {
    const hook = grappleHook;
    if (!hook)
        return;
    hook.elapsed += dt;
    if (hook.phase === "cast") {
        if (hook.elapsed >= hook.duration) {
            hook.phase = "reel";
            hook.elapsed = 0;
            // 拉拽总时长按距离算，速度恒定。
            hook.duration = Math.max(0.15, Math.hypot(hook.targetX - player.x, hook.targetY - player.y) / hook.flightSpeed);
            // 进入拉拽阶段时进入无敌。
            player.invulnerable = true;
            invulnerableTimer = hook.duration;
            if (hook.rooftopTransfer)
                hook.damageTimer = hook.damageInterval;
            if (hook.hitEnemy && hook.hitEnemy.hp > 0) {
                hook.hitEnemy.effects["眩晕"] = Math.max(hook.hitEnemy.effects["眩晕"] || 0, hook.duration + 0.2);
            }
        }
        return;
    }
    if (hook.phase !== "reel")
        return;
    // 拉拽：匀速飞向命中点，穿透建筑（不走碰撞）。
    const deltaX = hook.targetX - player.x;
    const deltaY = hook.targetY - player.y;
    const distance = Math.hypot(deltaX, deltaY);
    const step = hook.flightSpeed * dt;
    if (distance <= step || distance < 1) {
        player.x = hook.targetX;
        player.y = hook.targetY;
        finishGrappleHook(hook);
        return;
    }
    const previousX = player.x;
    const previousY = player.y;
    player.x += deltaX / distance * step;
    player.y += deltaY / distance * step;
    facing.x = deltaX / distance;
    facing.y = deltaY / distance;
    // 屋顶转移期间按间隔对周围区域造成范围伤害。
    if (hook.rooftopTransfer && hook.flightDamage > 0) {
        hook.damageTimer += dt;
        while (hook.damageTimer >= hook.damageInterval) {
            hook.damageTimer -= hook.damageInterval;
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || distanceTo(enemy.x, enemy.y) > hook.radius)
                    return;
                hitEnemy(enemy, hook.flightDamage);
            });
        }
    }
    // 飞行途中对附近敌人造成伤害。
    // 必须逐帧检测：拉拽速度 720px/s，按 0.35 秒采样会直接跳过路径上的敌人。
    // hitEnemies 已保证同一敌人只结算一次，不需要再用计时器节流。
    if (!hook.rooftopTransfer && (hook.flightDamage > 0 || hook.pierceStun)) {
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || hook.hitEnemies.has(enemy))
                return;
            const enemyRadius = enemyBodyRadius(enemy);
            if (distanceToSegment(enemy.x, enemy.y, previousX, previousY, player.x, player.y) > player.radius + enemyRadius + 22)
                return;
            hook.hitEnemies.add(enemy);
            if (hook.deferDamage) {
                hook.pendingDamage.push({ enemy, damage: hook.flightDamage, effect: "", effectTurns: 0 });
            }
            else {
                hitEnemy(enemy, hook.flightDamage);
            }
            // 3 阶：自身经过时眩晕他们（延迟结算）。
            if (hook.pierceStun) {
                if (hook.deferDamage) {
                    hook.pendingDamage.push({ enemy, damage: 0, effect: "眩晕", effectTurns: 1 });
                }
                else {
                    enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, 1);
                }
            }
        });
    }
    // 拉拽轨迹特效。
    skillVisuals.push({
        type: "trail",
        x: previousX,
        y: previousY,
        targetX: player.x,
        targetY: player.y,
        age: 0,
        duration: 0.2,
        color: "#ff8a3d",
        radius: 26,
    });
}
/** 飞索·抓结束：落点范围伤害 + 击退，并结算延迟伤害。 */
function finishGrappleHook(hook) {
    if (hook.rooftopTransfer && hook.hitKind === "building" && hook.targetObstacle) {
        grappleOnRooftop = true;
        grappleRooftopRect = hook.targetObstacle;
        const inset = player.radius * 0.5;
        player.x = Math.max(hook.targetObstacle.x + inset, Math.min(hook.targetObstacle.x + hook.targetObstacle.w - inset, player.x));
        player.y = Math.max(hook.targetObstacle.y - player.radius, Math.min(hook.targetObstacle.y + hook.targetObstacle.h - player.radius, player.y));
    }
    const rooftopMode = hook.hitKind === "building";
    skillVisuals.push({
        type: "impact",
        x: player.x,
        y: player.y,
        targetX: player.x,
        targetY: player.y,
        age: 0,
        duration: 0.34,
        color: "#ffd9a8",
        radius: hook.rooftopTransfer ? 54 : 42,
    });
    const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= hook.radius);
    victims.forEach((enemy) => {
        if (hook.deferDamage) {
            hook.pendingDamage.push({ enemy, damage: hook.damage, effect: "", effectTurns: 0 });
        }
        else {
            hitEnemy(enemy, hook.damage);
        }
        // 站在建筑上时，飞行中只能造成伤害（不击退）。
        if (!rooftopMode) {
            const dx = enemy.x - player.x;
            const dy = enemy.y - player.y;
            const length = Math.hypot(dx, dy) || 1;
            knockbackEnemyInDirection(enemy, 110, dx / length, dy / length);
        }
    });
    skillVisuals.push({
        type: "ring",
        x: player.x,
        y: player.y,
        targetX: 0,
        targetY: 0,
        age: 0,
        duration: 0.4,
        color: "#ff8a3d",
        radius: hook.radius,
    });
    // 结算延迟伤害（2 阶 / 3 阶）。
    if (hook.deferDamage && hook.pendingDamage.length) {
        const queue = hook.pendingDamage.splice(0, hook.pendingDamage.length);
        queue.forEach((entry) => {
            if (entry.enemy.hp <= 0)
                return;
            if (entry.damage > 0)
                hitEnemy(entry.enemy, entry.damage);
            if (entry.effect) {
                entry.enemy.effects[entry.effect] = Math.max(entry.enemy.effects[entry.effect] || 0, entry.effectTurns);
            }
        });
    }
    player.invulnerable = false;
    grappleHook = undefined;
    // 在建筑上时，碰到地图边缘返还 70% 冷却（拉过去没意义）。
    if (grappleOnRooftop && hook.hitKind === "edge") {
        const refund = (skillCooldowns.get(hook.skillId) || 0) * (grappleSkill("grapple_hook")?.leap_edge_refund || 0.7);
        if (refund > 0) {
            skillCooldowns.set(hook.skillId, Math.max(0, (skillCooldowns.get(hook.skillId) || 0) - refund));
            addFloatingText(player.x, player.y - 46, t("float.grapple_edge_refund"), "#ffd9a8");
        }
    }
    showToast(t("skill.grapple_hook_end", { name: hook.skillName, hits: victims.length }));
}
/* ---------- R「飞索·移」 ---------- */
/**
 * 施放飞索·移：起跳。
 *
 * 跳跃期间可穿透建筑、无敌，并跟随键盘位移控制。
 * 落地时判定：在建筑上 → 留在建筑上；否则 → 砸出范围伤害与减速 + 1 秒无敌。
 */
function castGrappleLeap(skill) {
    if (grappleLeapCharges <= 0) {
        showToast(t("skill.grapple_leap_no_charge"), "warning");
        return;
    }
    grappleLeapCharges -= 1;
    grappleLeap = {
        skillId: skill.id,
        skillName: skill.name,
        elapsed: 0,
        duration: skill.leap_duration || 1,
        originY: player.y,
        originOnRoof: grappleOnRooftop,
    };
    player.invulnerable = true;
    invulnerableTimer = grappleLeap.duration;
    addSkillVisual(skill);
    addFloatingText(player.x, player.y - 50, t("float.grapple_leap"), "#ff8a3d");
    updateSkillButtons();
}
/** 推进飞索·移的空中阶段：跟随键盘位移、穿透建筑。 */
function advanceGrappleLeap(dt) {
    const leap = grappleLeap;
    if (!leap)
        return;
    leap.elapsed += dt;
    // 空中跟随键盘位移（不与地面移动冲突，这里直接用位移输入）。
    const direction = movementInput();
    if (direction.x || direction.y) {
        const length = Math.hypot(direction.x, direction.y) || 1;
        const speed = player.speed * 1.35;
        const nextX = player.x + direction.x / length * speed * dt;
        const nextY = player.y + direction.y / length * speed * dt;
        // 空中可穿透建筑，只做地图边界限制。
        if (nextX - player.radius >= 0 && nextX + player.radius <= map.width)
            player.x = nextX;
        if (nextY - player.radius >= 0 && nextY + player.radius <= map.height)
            player.y = nextY;
        facing.x = direction.x / length;
        facing.y = direction.y / length;
    }
    if (leap.elapsed < leap.duration)
        return;
    finishGrappleLeap(leap);
}
/** 飞索·移落地：判定在建筑上还是地面。 */
function finishGrappleLeap(leap) {
    const skill = grappleSkill("grapple_leap");
    const footY = player.y + player.radius;
    const rooftop = findRooftopUnder(player.x, footY, grappleObstacles(), 26);
    if (rooftop) {
        // 落在建筑上：留在建筑上。
        grappleOnRooftop = true;
        grappleRooftopRect = rooftop;
        const inset = player.radius * 0.5;
        player.x = Math.max(rooftop.x + inset, Math.min(rooftop.x + rooftop.w - inset, player.x));
        player.y = Math.max(rooftop.y - player.radius, Math.min(rooftop.y + rooftop.h - player.radius, player.y));
        addFloatingText(player.x, player.y - 46, t("float.grapple_rooftop"), "#ffd9a8");
        showToast(t("skill.grapple_leap_rooftop", { name: leap.skillName }));
    }
    else {
        grappleOnRooftop = false;
        grappleRooftopRect = undefined;
        // 落在地面：范围伤害 + 减速，额外 1 秒无敌。
        const radius = skill?.radius || 150;
        const damage = skill?.damage || 0;
        const slowTurns = skill?.leap_slow_turns || 2;
        const slowRatio = skill?.leap_slow_ratio || 0.5;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0)
                return;
            if (Math.hypot(enemy.x - player.x, enemy.y - player.y) > radius)
                return;
            hitEnemy(enemy, damage);
            const ratio = Math.round(slowRatio * 100);
            enemy.effects[`双音减速${ratio}`] = Math.max(enemy.effects[`双音减速${ratio}`] || 0, slowTurns);
        });
        // 联机 1v1：按真实落点补一包，服务端只结算伤害与减速，不重复扣能量/冷却。
        queueGrappleLanding(leap.skillId, player.x, player.y, radius, nearbyPvpTargets(player.x, player.y, radius));
        skillVisuals.push({
            type: "ring",
            x: player.x,
            y: player.y,
            targetX: 0,
            targetY: 0,
            age: 0,
            duration: 0.42,
            color: "#ff8a3d",
            radius,
        });
        // 落地额外 1 秒无敌。
        statusEffects["无敌"] = Math.max(statusEffects["无敌"] || 0, 1);
        showToast(t("skill.grapple_leap_ground", { name: leap.skillName }));
    }
    skillVisuals.push({
        type: "impact",
        x: player.x,
        y: player.y,
        targetX: player.x,
        targetY: player.y,
        age: 0,
        duration: 0.42,
        color: "#ffb15c",
        radius: rooftop ? 52 : (skill?.radius || 150) * 0.62,
    });
    player.invulnerable = false;
    grappleLeap = undefined;
}
/** 飞索·移的充能恢复。 */
function updateGrappleLeapCharges(dt) {
    const skill = grappleSkill("grapple_leap");
    if (!skill)
        return;
    // 联机 1v1 由服务端权威计数（sync 回写），本地计时会和服务端抢着恢复。
    if (friendlyFire)
        return;
    const maxCharges = skill.leap_charges || 5;
    const recharge = skill.leap_recharge || 3;
    if (grappleLeapChargeMax !== maxCharges) {
        grappleLeapChargeMax = maxCharges;
        grappleLeapCharges = Math.min(maxCharges, grappleLeapCharges);
    }
    if (grappleLeapCharges >= maxCharges)
        return;
    const next = advanceGrappleCharges(grappleLeapCharges, grappleLeapRechargeTimer, dt, maxCharges, recharge);
    grappleLeapCharges = next.charges;
    grappleLeapRechargeTimer = next.timer;
    if (grappleLeapCharges > 0)
        updateSkillButtons();
}
/* ---------- Q「万重飞索」 ---------- */
/**
 * 施放万重飞索：把 2 倍普攻范围内的敌人全部拉向自己。
 *
 * 在建筑上时，敌人被拉到**建筑边缘**而不是玩家脚下。
 */
function castGrappleMyriad(skill) {
    const range = (skill.radius || 400) * (skill.myriad_range_scale || 2);
    const duration = skill.myriad_pull_duration || 1;
    const damageScale = skill.myriad_damage_scale || 1;
    const victims = enemies
        .filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= range)
        .slice(0, 12);
    // 联机 1v1 场里没有 NPC，对手在 remotePlayers；漏判会误报「范围内没有敌人」。
    const pvpVictims = nearbyPvpTargets(player.x, player.y, range);
    if (!victims.length && !pvpVictims.length) {
        showToast(t("skill.grapple_myriad_miss", { name: skill.name, range }), "warning");
        return;
    }
    if (pvpVictims.length)
        queuePvpAttack("skill", pvpVictims, skill.id);
    // 牵引终点：在建筑上就拉到建筑边缘。
    let endX = player.x;
    let endY = player.y;
    if (grappleOnRooftop && grappleRooftopRect) {
        const edge = clampToBuildingEdge(player.x, player.y, grappleRooftopRect);
        endX = edge.x;
        endY = edge.y;
    }
    grappleMyriad = {
        skillId: skill.id,
        skillName: skill.name,
        duration,
        elapsed: 0,
        targets: victims.map((enemy) => ({ enemy, startX: enemy.x, startY: enemy.y })),
        endX,
        endY,
        damage: Math.round((skill.damage || 0) * damageScale),
        effect: skill.effect || "眩晕",
        effectTurns: skill.effect_turns || 1,
    };
    addSkillVisual(skill);
    skillVisuals.push({
        type: "ring",
        x: player.x,
        y: player.y,
        targetX: 0,
        targetY: 0,
        age: 0,
        duration: duration,
        color: "#ffb15c",
        radius: range,
    });
    showToast(t("skill.grapple_myriad_start", { name: skill.name, hits: victims.length }));
}
/** 推进万重飞索：敌人被拉向终点。 */
function advanceGrappleMyriad(dt) {
    const myriad = grappleMyriad;
    if (!myriad)
        return;
    myriad.elapsed += dt;
    const progress = Math.min(1, myriad.elapsed / myriad.duration);
    myriad.targets.forEach((entry) => {
        const enemy = entry.enemy;
        if (enemy.hp <= 0)
            return;
        const targetX = myriad.endX + (entry.startX - myriad.endX) * (1 - progress);
        const targetY = myriad.endY + (entry.startY - myriad.endY) * (1 - progress);
        const dx = targetX - enemy.x;
        const dy = targetY - enemy.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 0.5)
            return;
        const step = Math.min(distance, 420 * dt);
        const nextX = enemy.x + dx / distance * step;
        const nextY = enemy.y + dy / distance * step;
        if (!isEnemyPositionBlocked(nextX, nextY, ENEMY_PATH_RADIUS)) {
            enemy.x = nextX;
            enemy.y = nextY;
        }
    });
    if (myriad.elapsed < myriad.duration)
        return;
    // 牵引结束：造成伤害并眩晕。
    myriad.targets.forEach((entry) => {
        if (entry.enemy.hp <= 0)
            return;
        hitEnemy(entry.enemy, myriad.damage);
        if (myriad.effect) {
            entry.enemy.effects[myriad.effect] = Math.max(entry.enemy.effects[myriad.effect] || 0, myriad.effectTurns);
        }
    });
    showToast(t("skill.grapple_myriad_end", { name: myriad.skillName, hits: myriad.targets.length }));
    grappleMyriad = undefined;
}
/* ---------- 飞索超人的辅助：普攻限制与技能按钮 ---------- */
/** 建筑上是否允许普攻（3 阶解锁，但伤害减半）。 */
function grappleRooftopAttackScale() {
    if (!grappleOnRooftop)
        return 1;
    if (grappleTier("grapple_leap") < 3)
        return 0;
    const skill = grappleSkill("grapple_leap");
    return skill?.leap_rooftop_attack_scale || 0.5;
}
/** 在建筑上时普攻不可用（3 阶 / 升阶 patch 解锁后除外）。 */
function grappleBlocksBasicAttack() {
    if (!grappleOnRooftop)
        return false;
    const skill = grappleSkill("grapple_leap");
    if ((skill?.leap_rooftop_attack || 0) > 0)
        return false;
    return grappleTier("grapple_leap") < 3;
}
/** 取当前的移动输入方向（键盘 + 触屏摇杆），合成后长度不超过 1。 */
function movementInput() {
    let x = 0;
    let y = 0;
    if (keys.has("a") || keys.has("arrowleft") || touchKeys.has("left"))
        x -= 1;
    if (keys.has("d") || keys.has("arrowright") || touchKeys.has("right"))
        x += 1;
    if (keys.has("w") || keys.has("arrowup") || touchKeys.has("up"))
        y -= 1;
    if (keys.has("s") || keys.has("arrowdown") || touchKeys.has("down"))
        y += 1;
    if (x && y) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
    }
    // 摇杆是模拟量：与键盘叠加后统一限长，避免斜向输入超速。
    x += joystickVector.x;
    y += joystickVector.y;
    const length = Math.hypot(x, y);
    if (length > 1) {
        x /= length;
        y /= length;
    }
    return { x, y };
}
// ───────────────────────── 电音人：音浪冲击 / 碟片风暴 ─────────────────────────
/** 音浪撞到建筑时原地爆炸。pierce 模式（3 阶）下不触发。 */
function waveHitsObstacle(x, y, radius) {
    return obstacles.some((obstacle) => {
        const nearestX = Math.max(obstacle.x, Math.min(x, obstacle.x + obstacle.w));
        const nearestY = Math.max(obstacle.y, Math.min(y, obstacle.y + obstacle.h));
        return (x - nearestX) ** 2 + (y - nearestY) ** 2 < radius ** 2;
    });
}
function pushSoundWave(skill, castId, directionX, directionY) {
    soundWaves.push({
        castId,
        x: player.x + directionX * 26,
        y: player.y + directionY * 26,
        directionX,
        directionY,
        travelled: 0,
        maxDistance: skill.dash_range || 420,
        speed: 720,
        radius: (skill.radius || 130) * (volt2BigWave ? 1.5 : 1),
        damage: skill.damage * (volt2BigWave ? 1.5 : 1),
        pierce: (skill.wave_pierce || 0) > 0,
        maxTargets: skill.wave_max_targets || 0,
        hitEnemies: new Set(),
    });
}
function startSoundWave(skill) {
    const castId = ++attackSequence;
    const baseAngle = Math.atan2(facing.y, facing.x || 1);
    if (volt2OctaWave) {
        // 八道音浪共用一次施法 castId，同一敌人仍只计 1 层被动。
        for (let index = 0; index < 8; index += 1) {
            const angle = baseAngle + index * Math.PI / 4;
            pushSoundWave(skill, castId, Math.cos(angle), Math.sin(angle));
        }
    }
    else {
        pushSoundWave(skill, castId, facing.x || 1, facing.y);
    }
    showToast(t("skill.volt2_wave_launch", { distance: Math.round(skill.dash_range || 420) }));
}
/** 音浪或唱片命中敌人时的统一处理：伤害 + 击退 + 被动层数。 */
function waveHitEnemy(wave, enemy, knockback, frenzyTurns) {
    hitEnemy(enemy, wave.damage);
    if (knockback > 0)
        knockbackEnemyInDirection(enemy, knockback, wave.directionX, wave.directionY);
    addResonanceStack(enemy, wave.castId, frenzyTurns);
}
/** 音浪在一点爆炸，对周围造成范围伤害。 */
function explodeSoundWave(x, y, radius, damage, castId) {
    enemies
        .filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - x, enemy.y - y) <= radius)
        .forEach((enemy) => {
        hitEnemy(enemy, damage);
        addResonanceStack(enemy, castId);
    });
    skillVisuals.push({
        type: "impact", x, y, targetX: x, targetY: y,
        age: 0, duration: 0.6, color: "#ff5cf0", radius,
    });
    for (let index = 0; index < 22; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 80 + Math.random() * 240;
        impactParticles.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 2 + Math.random() * 3,
            color: "#ffd6fb",
            life: 0.5,
            maxLife: 0.5,
        });
    }
}
function advanceSoundWaves(dt) {
    for (let index = soundWaves.length - 1; index >= 0; index -= 1) {
        const wave = soundWaves[index];
        const step = wave.speed * dt;
        wave.travelled += step;
        wave.x += wave.directionX * step;
        wave.y += wave.directionY * step;
        skillVisuals.push({
            type: "wave", x: wave.x, y: wave.y, targetX: wave.x, targetY: wave.y,
            age: 0, duration: 0.18, color: "#ff5cf0", radius: wave.radius,
        });
        let finished = false;
        // 撞建筑：非穿透模式下自爆
        if (!wave.pierce && waveHitsObstacle(wave.x, wave.y, 16)) {
            explodeSoundWave(wave.x, wave.y, wave.radius, wave.damage, wave.castId);
            addFloatingText(wave.x, wave.y - 40, t("float.wave_impact"), "#ffd6fb");
            finished = true;
        }
        if (!finished) {
            for (const enemy of enemies) {
                if (enemy.hp <= 0 || wave.hitEnemies.has(enemy))
                    continue;
                if (Math.hypot(enemy.x - wave.x, enemy.y - wave.y) > wave.radius)
                    continue;
                wave.hitEnemies.add(enemy);
                waveHitEnemy(wave, enemy, 130);
            }
            // 穿透模式：命中足够多的敌人后自爆
            if (wave.maxTargets > 0 && wave.hitEnemies.size >= wave.maxTargets) {
                explodeSoundWave(wave.x, wave.y, wave.radius, wave.damage, wave.castId);
                finished = true;
            }
        }
        if (!finished && (wave.travelled >= wave.maxDistance || waveHitsObstacle(wave.x, wave.y, 10))) {
            explodeSoundWave(wave.x, wave.y, wave.radius, wave.damage, wave.castId);
            finished = true;
        }
        if (finished || wave.x < 20 || wave.y < 20 || wave.x > map.width - 20 || wave.y > map.height - 20) {
            soundWaves.splice(index, 1);
        }
    }
}
/** 碟片风暴：先记录待发射的唱片，再按间隔逐枚放出。 */
function discVolleyTotal(volley) {
    return Math.round((volley.skill.disc_count || 10) * volt2DiscCountMultiplier()) + volley.bonus;
}
function startDiscVolley(skill) {
    discVolley = { skill, castId: ++attackSequence, launched: 0, timer: 0, bonus: 0, linger: 2 };
    showToast(t("skill.volt2_disc_launch", { count: discVolleyTotal(discVolley) }));
}
function advanceDiscVolley(dt) {
    if (!discVolley)
        return;
    const volley = discVolley;
    volley.timer -= dt;
    const total = discVolleyTotal(volley);
    const interval = volley.skill.disc_interval || 0.09;
    while (volley.timer <= 0 && volley.launched < total) {
        launchDisc(volley.skill, volley.castId);
        volley.launched += 1;
        volley.timer += interval;
    }
    // 唱片仍在飞行时保留齐射状态，唱片击杀才能追加发射。
    if (volley.launched >= total) {
        volley.linger -= dt;
        if (volley.linger <= 0)
            discVolley = undefined;
    }
    else {
        volley.linger = 2;
    }
}
function launchDisc(skill, castId) {
    // 每枚唱片各自锁定当前最近的敌人
    const target = nearestEnemy(skill.radius || 90);
    const angle = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(facing.y, facing.x);
    const speed = skill.disc_speed || 620;
    homingDiscs.push({
        castId,
        x: player.x + Math.cos(angle) * 24,
        y: player.y + Math.sin(angle) * 24,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        speed,
        damage: skill.damage * (volt2DiscFlood ? 0.5 : 1),
        knockback: skill.disc_knockback || 40,
        radius: 26,
        age: 0,
        life: 1.5,
        hitEnemies: new Set(),
        angle,
    });
}
function advanceHomingDiscs(dt) {
    for (let index = homingDiscs.length - 1; index >= 0; index -= 1) {
        const disc = homingDiscs[index];
        disc.age += dt;
        // 轻度追踪：每帧朝最近敌人修正方向
        const target = nearestEnemy(220);
        if (target) {
            const wanted = Math.atan2(target.y - disc.y, target.x - disc.x);
            const current = Math.atan2(disc.vy, disc.vx);
            let delta = wanted - current;
            while (delta > Math.PI)
                delta -= Math.PI * 2;
            while (delta < -Math.PI)
                delta += Math.PI * 2;
            const angle = current + Math.max(-0.16, Math.min(0.16, delta));
            disc.angle = angle;
            disc.vx = Math.cos(angle) * disc.speed;
            disc.vy = Math.sin(angle) * disc.speed;
        }
        disc.x += disc.vx * dt;
        disc.y += disc.vy * dt;
        skillVisuals.push({
            type: "disc", x: disc.x, y: disc.y, targetX: disc.x, targetY: disc.y,
            age: 0, duration: 0.2, color: "#ff5cf0", radius: disc.radius,
        });
        for (const enemy of enemies) {
            if (enemy.hp <= 0 || disc.hitEnemies.has(enemy))
                continue;
            if (Math.hypot(enemy.x - disc.x, enemy.y - disc.y) > disc.radius)
                continue;
            disc.hitEnemies.add(enemy);
            hitEnemy(enemy, disc.damage);
            knockbackEnemyInDirection(enemy, disc.knockback, disc.vx / disc.speed, disc.vy / disc.speed);
            addResonanceStack(enemy, disc.castId);
            if (enemy.hp <= 0 && discVolley && volt2DiscKillBonus() > 0) {
                discVolley.bonus += volt2DiscKillBonus();
                discVolley.linger = 2;
            }
        }
        if (disc.age >= disc.life || disc.hitEnemies.size > 0
            || disc.x < 20 || disc.y < 20 || disc.x > map.width - 20 || disc.y > map.height - 20) {
            homingDiscs.splice(index, 1);
        }
    }
}
/** 劲爆DJ：命中目标周围每秒一次范围伤害，走 NPC 伤害通道。 */
function advanceDjPulses(dt) {
    for (let index = djPulses.length - 1; index >= 0; index -= 1) {
        const pulse = djPulses[index];
        if (pulse.enemy.hp > 0) {
            pulse.x = pulse.enemy.x;
            pulse.y = pulse.enemy.y;
        }
        pulse.remaining -= dt;
        pulse.tickTimer -= dt;
        if (pulse.tickTimer <= 0) {
            pulse.tickTimer += 1;
            const radius = 110;
            skillVisuals.push({
                type: "impact", x: pulse.x, y: pulse.y, targetX: pulse.x, targetY: pulse.y,
                age: 0, duration: 0.45, color: "#ff5cf0", radius,
            });
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && Math.hypot(enemy.x - pulse.x, enemy.y - pulse.y) <= radius) {
                    damageEnemyByNpc(enemy, pulse.damage, "npc");
                }
            });
        }
        if (pulse.remaining <= 0)
            djPulses.splice(index, 1);
    }
}
function advanceTabletVolley(dt) {
    if (!tabletVolley)
        return;
    tabletProjectiles.forEach((tablet) => {
        if (tablet.age >= tablet.duration)
            return;
        const previousProgress = tablet.age / tablet.duration;
        tablet.age = Math.min(tablet.duration, tablet.age + dt);
        const progress = tablet.age / tablet.duration;
        const previousSpread = (1 - previousProgress) * tablet.lane * 38;
        const currentSpread = (1 - progress) * tablet.lane * 38;
        const previousX = tablet.startX + (tablet.targetX - tablet.startX) * previousProgress - previousSpread * tablet.directionY;
        const previousY = tablet.startY + (tablet.targetY - tablet.startY) * previousProgress + previousSpread * tablet.directionX;
        const currentX = tablet.startX + (tablet.targetX - tablet.startX) * progress - currentSpread * tablet.directionY;
        const currentY = tablet.startY + (tablet.targetY - tablet.startY) * progress + currentSpread * tablet.directionX;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || tablet.hitEnemies.has(enemy))
                return;
            if (distanceToSegment(enemy.x, enemy.y, previousX, previousY, currentX, currentY) > 28)
                return;
            tablet.hitEnemies.add(enemy);
            hitEnemy(enemy, tabletVolley.damage * 0.35, tabletVolley.effect, tabletVolley.effectTurns, true);
            knockbackEnemyInDirection(enemy, 54 + tabletExtraKnockback, tablet.directionX, tablet.directionY);
            addFloatingText(enemy.x, enemy.y - 40, t("float.knockback"), "#49e6e0");
        });
        remotePlayers.forEach((remote) => {
            if (remote.hp <= 0 || tabletVolley.targetIds.has(remote.player_id))
                return;
            if (distanceToSegment(remote.x, remote.y, previousX, previousY, currentX, currentY) > 28)
                return;
            tabletVolley.targetIds.add(remote.player_id);
        });
    });
    if (!tabletProjectiles.every((tablet) => tablet.age >= tablet.duration))
        return;
    const volley = tabletVolley;
    const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - volley.x, enemy.y - volley.y) <= volley.radius);
    nearbyPvpTargets(volley.x, volley.y, volley.radius).forEach((remote) => volley.targetIds.add(remote.player_id));
    queuePvpAttack("skill", [...volley.targetIds].map((id) => remotePlayers.get(id)).filter((remote) => !!remote), config.skills.find((skill) => skill.action === "tech_tablets")?.id);
    victims.forEach((enemy) => hitEnemy(enemy, volley.damage, volley.effect, volley.effectTurns, true));
    skillVisuals.push({
        type: "impact", x: volley.x, y: volley.y, targetX: volley.x, targetY: volley.y,
        age: 0, duration: 0.65, color: "#438dff", radius: volley.radius,
    });
    for (let index = 0; index < 28; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 70 + Math.random() * 220;
        const life = 0.4 + Math.random() * 0.5;
        impactParticles.push({
            x: volley.x, y: volley.y,
            vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
            size: 2 + Math.random() * 5, color: index % 4 === 0 ? "#ffffff" : "#438dff",
            life, maxLife: life,
        });
    }
    if (techZoneActive) {
        techZone = {
            x: volley.x, y: volley.y, radius: volley.radius * 1.4,
            remaining: 4, tickTimer: 0.5,
            damage: Math.max(4, Math.round(volley.damage * 0.5)),
        };
    }
    showToast(t("skill.tech_tablets_blast", { hits: victims.length }));
    tabletProjectiles.length = 0;
    tabletVolley = undefined;
}
function advanceAfterimageDash(dt) {
    if (!afterimageDash)
        return;
    const dash = afterimageDash;
    dash.elapsed += dt;
    const destinationX = dash.phase === "out"
        ? dash.originX + dash.directionX * dash.distance
        : dash.originX;
    const destinationY = dash.phase === "out"
        ? dash.originY + dash.directionY * dash.distance
        : dash.originY;
    const previousX = player.x;
    const previousY = player.y;
    movePlayerToward(destinationX, destinationY, player.speed * 2.4 * dt);
    const travelX = player.x - previousX;
    const travelY = player.y - previousY;
    const travelLength = Math.hypot(travelX, travelY);
    if (travelLength > 0) {
        skillVisuals.push({
            type: "beam",
            x: previousX,
            y: previousY,
            targetX: player.x,
            targetY: player.y,
            age: 0,
            duration: 0.2,
            color: "#438dff",
        });
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || dash.hitEnemies.has(enemy))
                return;
            const enemyRadius = enemyBodyRadius(enemy);
            if (distanceToSegment(enemy.x, enemy.y, previousX, previousY, player.x, player.y) > player.radius + enemyRadius + 5)
                return;
            dash.hitEnemies.add(enemy);
            hitEnemy(enemy, dash.damage, "", 0, true);
            knockbackEnemyInDirection(enemy, 72, travelX / travelLength, travelY / travelLength);
            addFloatingText(enemy.x, enemy.y - 40, t("float.afterimage_knockback"), "#49e6e0");
        });
        remotePlayers.forEach((remote) => {
            if (remote.hp <= 0 || dash.hitPlayerIds.has(remote.player_id))
                return;
            if (distanceToSegment(remote.x, remote.y, previousX, previousY, player.x, player.y) > player.radius + 18 + 5)
                return;
            dash.hitPlayerIds.add(remote.player_id);
        });
    }
    const reachedDestination = Math.hypot(player.x - destinationX, player.y - destinationY) < 12;
    if (dash.elapsed < dash.duration && !reachedDestination)
        return;
    dash.completedSegments += 1;
    if (dash.completedSegments >= dash.totalSegments) {
        queuePvpAction("dash_hit", [...dash.hitPlayerIds].map((id) => remotePlayers.get(id)).filter((remote) => !!remote), config.skills.find((skill) => skill.action === "tech_afterimage")?.id, dash.castId);
        afterimageDash = undefined;
        showToast(t("skill.tech_afterimage_end", { trips: dash.totalSegments / 2 }));
        return;
    }
    dash.phase = dash.phase === "out" ? "back" : "out";
    dash.elapsed = 0;
    dash.hitEnemies.clear();
}
/* ---------- 樱花少女：引燃被动 ---------- */
/** 技能命中即引燃；灼烧期间再次命中会在上限内叠高每秒伤害并刷新持续时间。 */
function igniteSakuraTarget(enemy) {
    const ratio = heroPassive.ignite_dps_ratio || 0.05;
    const duration = heroPassive.ignite_duration || 3;
    const scale = heroPassive.ignite_bonus_scale || 1.1;
    const cap = heroPassive.ignite_max_scale || 4;
    const base = Math.max(1, playerState.maxHp * ratio);
    const burning = (enemy.effects["引燃"] || 0) > 0;
    enemy.igniteDamage = burning
        ? Math.min(base * cap, (enemy.igniteDamage || base) * scale)
        : base;
    if (!burning)
        enemy.igniteTimer = 1;
    enemy.effects["引燃"] = Math.max(enemy.effects["引燃"] || 0, duration);
}
/* ---------- 樱花少女 · 夏日祭：普攻范围持续灼烧 ---------- */
function castSakuraFestival(skill) {
    const duration = skill.festival_duration || 3;
    const interval = skill.festival_interval || 0.5;
    sakuraFestival = {
        remaining: duration,
        tickTimer: interval,
        interval,
        damage: skill.damage,
        castId: ++sakuraCastSerial,
    };
    addSkillVisual(skill);
    showToast(t("skill.sakura_festival", { name: skill.name, seconds: duration }));
}
function advanceSakuraFestival(dt) {
    const field = sakuraFestival;
    if (!field)
        return;
    field.remaining = Math.max(0, field.remaining - dt);
    field.tickTimer -= dt;
    const radius = getPlayerAttackRange();
    while (field.tickTimer <= 0 && field.remaining > 0) {
        field.tickTimer += field.interval;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0)
                return;
            if (Math.hypot(enemy.x - player.x, enemy.y - player.y) > radius)
                return;
            hitEnemy(enemy, field.damage);
        });
        spawnImpact(player.x, player.y, "#ff8fc4");
    }
    if (field.remaining === 0)
        sakuraFestival = undefined;
}
/* ---------- 樱花少女 · 樱花风暴：聚拢、伤害与眩晕 ---------- */
function spawnSakuraStorm(skill, x, y) {
    sakuraStorms.push({
        x,
        y,
        radius: skill.radius || 200,
        damage: skill.damage,
        pull: skill.storm_pull_duration || 0.5,
        elapsed: 0,
        stun: skill.effect_turns || 1,
        slow: skill.storm_slow_duration || 0,
        resolved: false,
    });
}
function advanceSakuraStorms(dt) {
    for (let index = sakuraStorms.length - 1; index >= 0; index -= 1) {
        const storm = sakuraStorms[index];
        storm.elapsed += dt;
        if (!storm.resolved && storm.elapsed < storm.pull) {
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0)
                    return;
                const dx = storm.x - enemy.x;
                const dy = storm.y - enemy.y;
                const distance = Math.hypot(dx, dy);
                if (distance === 0 || distance > storm.radius)
                    return;
                const step = Math.min(distance, 380 * dt);
                const nextX = enemy.x + dx / distance * step;
                const nextY = enemy.y + dy / distance * step;
                const resolved = constrainToStarCages(enemy, nextX, nextY);
                if (!isEnemyPositionBlocked(resolved.x, enemy.y))
                    enemy.x = resolved.x;
                if (!isEnemyPositionBlocked(enemy.x, resolved.y))
                    enemy.y = resolved.y;
            });
        }
        if (!storm.resolved && storm.elapsed >= storm.pull) {
            storm.resolved = true;
            spawnImpact(storm.x, storm.y, "#ff8fc4");
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0)
                    return;
                if (Math.hypot(enemy.x - storm.x, enemy.y - storm.y) > storm.radius)
                    return;
                hitEnemy(enemy, storm.damage, "眩晕", storm.stun);
                if (storm.slow > 0) {
                    enemy.effects["减速"] = Math.max(enemy.effects["减速"] || 0, storm.slow);
                }
            });
        }
        if (storm.resolved && storm.elapsed >= storm.pull + 0.5)
            sakuraStorms.splice(index, 1);
    }
}
/* ---------- 樱花少女 · 樱花之歌：加速、无敌与撞击 ---------- */
function castSakuraSong(skill) {
    const duration = skill.song_duration || 3;
    sakuraSong = {
        remaining: duration,
        hits: new Set(),
        castsStorm: (skill.song_casts_storm || 0) > 0,
    };
    addSkillVisual(skill);
    showToast(t("skill.sakura_song", { name: skill.name, seconds: duration }));
}
function advanceSakuraSong(dt) {
    const song = sakuraSong;
    if (!song)
        return;
    song.remaining = Math.max(0, song.remaining - dt);
    const songSkill = config.skills.find((item) => item.action === "sakura_song");
    const stormSkill = config.skills.find((item) => item.action === "sakura_storm");
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0)
            return;
        const key = enemy.id || `enemy-${enemies.indexOf(enemy)}`;
        if (song.hits.has(key))
            return;
        if (Math.hypot(enemy.x - player.x, enemy.y - player.y) > player.radius + 30)
            return;
        song.hits.add(key);
        hitEnemy(enemy, songSkill?.damage || 24);
        knockbackEnemy(enemy, 150);
        spawnImpact(enemy.x, enemy.y, "#ffe3f0");
        if (song.castsStorm && stormSkill)
            spawnSakuraStorm(stormSkill, enemy.x, enemy.y);
    });
    if (song.remaining === 0)
        sakuraSong = undefined;
}
function advanceSakuraEffects(dt) {
    advanceSakuraFestival(dt);
    advanceSakuraStorms(dt);
    advanceSakuraSong(dt);
}
/* ---------- 双音琴师：双形态与共鸣技能 ---------- */
function isDualToneHero() {
    return heroPassive.id === "dual_tone_forms";
}
function dualToneSpeedMultiplier() {
    if (!isDualToneHero())
        return 1;
    if (dualToneUltimateRemaining > 0)
        return 1.15;
    return dualToneForm === "harp" ? 1.3 : 1;
}
function dualToneColor() {
    if (dualToneUltimateRemaining > 0)
        return "#ffe7a3";
    return dualToneForm === "guqin" ? "#69d8ff" : "#e477ff";
}
function updateDualToneSkillLabels(form) {
    const translation = locale.heroes[config.heroId];
    config.skills.forEach((skill) => {
        const variant = translation?.skills[skill.id]?.forms?.[form];
        if (!variant)
            return;
        skill.name = variant.name;
        skill.description = variant.description;
        const index = config.skills.indexOf(skill);
        const button = skillButtons[index];
        const name = button?.querySelector("b");
        const description = button?.querySelector("small");
        if (name)
            name.textContent = variant.name;
        if (description)
            description.textContent = variant.description;
    });
    updateHud();
}
function setDualToneForm(form) {
    dualToneForm = form;
    updateDualToneSkillLabels(form);
}
function advanceDualToneEffects(dt) {
    if (!isDualToneHero())
        return;
    if (dualToneUltimateRemaining > 0) {
        dualToneUltimateRemaining = Math.max(0, dualToneUltimateRemaining - dt);
        if (dualToneUltimateRemaining === 0) {
            setDualToneForm(dualToneForm === "guqin" ? "harp" : "guqin");
            showToast(t("dual_tone.form_changed", {
                form: locale.heroes[config.heroId]?.forms?.[dualToneForm] || dualToneForm,
            }));
            addFloatingText(player.x, player.y - 44, t("dual_tone.form_label", {
                form: locale.heroes[config.heroId]?.forms?.[dualToneForm] || dualToneForm,
            }), heroColors.main);
        }
    }
    const ultimate = dualToneUltimateRemaining > 0;
    const slowRadius = ultimate
        ? config.skills[0]?.ultimate_slow_radius || 300
        : heroCombat.basic_range;
    const slowRatio = ultimate
        ? config.skills[0]?.ultimate_slow_ratio || 0.25
        : dualToneForm === "guqin" ? 0.35 : 0;
    dualToneFormPulseTimer -= dt;
    if (dualToneFormPulseTimer <= 0) {
        dualToneFormPulseTimer = 0.42;
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
            age: 0, duration: 0.38, color: dualToneColor(), radius: 64,
        });
        if (dualToneForm === "harp" && !ultimate) {
            skillVisuals.push({
                type: "note", x: player.x + (Math.random() - 0.5) * 48, y: player.y - 20,
                targetX: 0, targetY: 0, age: 0, duration: 0.55, color: dualToneColor(), radius: 24,
            });
        }
    }
    if (slowRatio <= 0)
        return;
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || enemy.friendlySummon || distanceTo(enemy.x, enemy.y) > slowRadius)
            return;
        applyDualToneSlow(enemy, slowRatio, 0.16);
    });
}
function startDualToneUltimate(skill) {
    dualToneUltimateRemaining = skill.ultimate_duration || 5;
    updateDualToneSkillLabels("ultimate");
    addSkillVisual(skill);
    skillVisuals.push({
        type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.8, color: dualToneColor(), radius: skill.ultimate_slow_radius || 300,
    });
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.72, color: dualToneColor(), radius: skill.ultimate_slow_radius || 300,
    });
    addFloatingText(player.x, player.y - 40, t("float.dual_tone_ult"), dualToneColor());
    showToast(t("dual_tone.ultimate_start", { seconds: dualToneUltimateRemaining }));
}
function castDualToneE(skill) {
    if (dualToneUltimateRemaining > 0) {
        const radius = skill.ultimate_e_radius || 420;
        const victims = enemies.filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= radius && !enemy.friendlySummon);
        victims.forEach((enemy) => {
            const distance = distanceTo(enemy.x, enemy.y);
            const stopDistance = skill.link_pull_distance || 70;
            if (distance > stopDistance) {
                const dx = (player.x - enemy.x) / distance;
                const dy = (player.y - enemy.y) / distance;
                const step = Math.max(0, distance - stopDistance);
                const nextX = enemy.x + dx * step;
                const nextY = enemy.y + dy * step;
                const resolved = constrainToStarCages(enemy, nextX, nextY);
                if (!isEnemyPositionBlocked(resolved.x, resolved.y, ENEMY_PATH_RADIUS)) {
                    enemy.x = resolved.x;
                    enemy.y = resolved.y;
                }
            }
        });
        dualToneWaves = {
            age: 0, nextPulse: 0, sent: 0, total: 7, mode: "ultimate", skill, hits: new Map(),
        };
        showToast(t("dual_tone.ultimate_e", { hits: victims.length }));
        return;
    }
    if (dualToneForm === "guqin") {
        const victims = enemies
            .filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon && distanceTo(enemy.x, enemy.y) <= heroCombat.basic_range)
            .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y))
            .slice(0, skill.target_count || 7);
        if (!victims.length) {
            showToast(t("dual_tone.e_miss"), "warning");
            return;
        }
        dualToneLink = { targets: victims, elapsed: 0, skill };
        victims.forEach((enemy) => {
            skillVisuals.push({
                type: "link", x: player.x, y: player.y, targetX: enemy.x, targetY: enemy.y,
                age: 0, duration: skill.link_delay || 1, color: dualToneColor(),
            });
        });
        showToast(t("dual_tone.guqin_link", { count: victims.length, seconds: skill.link_delay || 1 }));
        return;
    }
    dualToneWaves = {
        age: 0, nextPulse: 0, sent: 0, total: skill.harp_wave_count || 3, mode: "harp", skill, hits: new Map(),
    };
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.45, color: dualToneColor(), radius: skill.harp_wave_radius || 250,
    });
    showToast(t("dual_tone.harp_waves", { count: skill.harp_wave_count || 3 }));
}
function castDualToneR(skill) {
    if (dualToneUltimateRemaining > 0) {
        const radius = heroCombat.basic_range * 2;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || enemy.friendlySummon)
                return;
            applyDualToneSlow(enemy, 0.9, dualToneUltimateRemaining);
            if (distanceTo(enemy.x, enemy.y) <= radius)
                knockbackEnemy(enemy, 120);
        });
        dualToneGlobalSong = {
            remaining: dualToneUltimateRemaining, tickTimer: 0, skill, ultimate: true,
        };
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
            age: 0, duration: 0.5, color: dualToneColor(), radius,
        });
        showToast(t("dual_tone.ultimate_r", { radius }));
        return;
    }
    if (dualToneForm === "guqin") {
        const duration = skill.global_duration || 3;
        dualToneGlobalSong = { remaining: duration, tickTimer: 0, skill, ultimate: false };
        enemies.forEach((enemy) => {
            if (enemy.hp > 0 && !enemy.friendlySummon) {
                applyDualToneSlow(enemy, skill.global_slow_ratio || 0.6, duration);
            }
        });
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
            age: 0, duration: 0.6, color: dualToneColor(), radius: 300,
        });
        showToast(t("dual_tone.global_song", { seconds: duration }));
        return;
    }
    const duration = skill.play_duration || 3;
    dualTonePlay = { remaining: duration, tickTimer: 0, skill };
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.48, color: dualToneColor(), radius: skill.radius || 250,
    });
    showToast(t("dual_tone.play_song", { seconds: duration }));
}
function advanceDualToneLink(dt) {
    const link = dualToneLink;
    if (!link)
        return;
    link.elapsed += dt;
    if (link.elapsed < (link.skill.link_delay || 1))
        return;
    dualToneLink = undefined;
    let hits = 0;
    link.targets.forEach((enemy) => {
        if (enemy.hp <= 0)
            return;
        const distance = distanceTo(enemy.x, enemy.y);
        const stopDistance = link.skill.link_pull_distance || 70;
        if (distance > stopDistance) {
            const step = distance - stopDistance;
            const nextX = enemy.x + (player.x - enemy.x) / distance * step;
            const nextY = enemy.y + (player.y - enemy.y) / distance * step;
            const resolved = constrainToStarCages(enemy, nextX, nextY);
            if (!isEnemyPositionBlocked(resolved.x, resolved.y, ENEMY_PATH_RADIUS)) {
                enemy.x = resolved.x;
                enemy.y = resolved.y;
            }
        }
        hitEnemy(enemy, link.skill.damage, "眩晕", link.skill.effect_turns);
        hits += 1;
    });
    skillVisuals.push({
        type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.7, color: dualToneColor(), radius: 150,
    });
    skillVisuals.push({
        type: "slash", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.32, color: dualToneColor(), radius: 100, angle: -0.5,
    });
    showToast(t("dual_tone.guqin_strike", { hits }));
}
function advanceDualToneWaves(dt) {
    const waves = dualToneWaves;
    if (!waves)
        return;
    waves.age += dt;
    const interval = waves.mode === "ultimate" ? 0.18 : 0.3;
    while (waves.sent < waves.total && waves.age >= waves.nextPulse) {
        waves.sent += 1;
        waves.nextPulse += interval;
        const radius = waves.mode === "ultimate"
            ? waves.skill.ultimate_e_radius || 420
            : waves.skill.harp_wave_radius || 250;
        const damage = waves.mode === "ultimate"
            ? Math.max(1, Math.round(waves.skill.damage / 3))
            : waves.skill.harp_wave_damage || 14;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || enemy.friendlySummon || distanceTo(enemy.x, enemy.y) > radius)
                return;
            const count = (waves.hits.get(enemy) || 0) + 1;
            waves.hits.set(enemy, count);
            hitEnemy(enemy, damage);
            if (waves.mode === "ultimate" && count === 1) {
                enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, 2);
            }
            skillVisuals.push({
                type: "wave", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
                age: 0, duration: 0.25, color: dualToneColor(), radius: 46,
            });
        });
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
            age: 0, duration: 0.38, color: dualToneColor(), radius,
        });
    }
    if (waves.sent < waves.total)
        return;
    if (waves.mode === "harp") {
        waves.hits.forEach((count, enemy) => {
            if (count < 3 || enemy.hp <= 0)
                return;
            hitEnemy(enemy, waves.skill.harp_wave_bonus_damage || 28, "眩晕", waves.skill.effect_turns);
        });
    }
    dualToneWaves = undefined;
}
function advanceDualToneSongs(dt) {
    if (dualToneGlobalSong) {
        const song = dualToneGlobalSong;
        song.remaining = Math.max(0, song.remaining - dt);
        song.tickTimer -= dt;
        while (song.tickTimer <= 0 && song.remaining > 0) {
            song.tickTimer += 0.5;
            const ultimate = song.ultimate && dualToneUltimateRemaining > 0;
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || enemy.friendlySummon)
                    return;
                if (ultimate) {
                    applyDualToneSlow(enemy, 0.9, 0.6);
                    hitEnemy(enemy, 6);
                }
                else if (!song.ultimate && dualToneForm === "guqin") {
                    applyDualToneSlow(enemy, song.skill.global_slow_ratio || 0.6, song.remaining);
                    if (song.skill.global_damage_per_tick)
                        hitEnemy(enemy, song.skill.global_damage_per_tick);
                }
            });
            if (!song.ultimate && dualToneForm === "guqin") {
                healPlayer(song.skill.global_heal_per_tick || 3);
                skillVisuals.push({
                    type: "note", x: player.x + (Math.random() - 0.5) * 54, y: player.y - 26,
                    targetX: 0, targetY: 0, age: 0, duration: 0.54, color: dualToneColor(), radius: 22,
                });
            }
            else if (song.ultimate) {
                skillVisuals.push({
                    type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
                    age: 0, duration: 0.38, color: dualToneColor(), radius: 320,
                });
            }
        }
        if (song.remaining <= 0 || song.ultimate && dualToneUltimateRemaining <= 0) {
            dualToneGlobalSong = undefined;
        }
    }
    if (dualTonePlay) {
        const play = dualTonePlay;
        play.remaining = Math.max(0, play.remaining - dt);
        play.tickTimer -= dt;
        while (play.tickTimer <= 0 && play.remaining > 0) {
            play.tickTimer += play.skill.play_interval || 0.4;
            let dealt = 0;
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || enemy.friendlySummon || distanceTo(enemy.x, enemy.y) > (play.skill.radius || 250))
                    return;
                const damage = hitEnemy(enemy, play.skill.play_damage || 6);
                dealt += damage;
                knockbackEnemy(enemy, play.skill.play_knockback || 38);
                skillVisuals.push({
                    type: "note", x: enemy.x, y: enemy.y - 20, targetX: 0, targetY: 0,
                    age: 0, duration: 0.44, color: dualToneColor(), radius: 25,
                });
                skillVisuals.push({
                    type: "ring", x: enemy.x, y: enemy.y, targetX: 0, targetY: 0,
                    age: 0, duration: 0.28, color: dualToneColor(), radius: 42,
                });
            });
            healPlayer(dealt * (play.skill.play_heal_ratio || 0.5));
        }
        if (play.remaining <= 0)
            dualTonePlay = undefined;
    }
}
/* ---------- 江湖客 · 技能 ---------- */
function jianghuFlightSkill() {
    return config.skills.find((skill) => skill.action === "jianghu_flight");
}
/** 御剑飞行期间的移速倍率（未生效时为 1）。 */
function jianghuFlightSpeedScale() {
    if ((statusEffects["御剑飞行"] || 0) <= 0)
        return 1;
    return jianghuFlightSkill()?.flight_speed_scale || 1.5;
}
/** 定点治疗：按固定数值回血（吸血类效果走这里，和被动吸血分开结算）。 */
function healPlayer(amount) {
    const restored = Math.min(playerState.maxHp - playerState.hp, Math.max(0, Math.floor(amount)));
    if (restored <= 0)
        return 0;
    playerState.hp += restored;
    addFloatingText(player.x, player.y - 46, t("float.heal", { amount: restored }), "#9cff65");
    updateHud();
    return restored;
}
/** 侠客行选目标：半径内最近的敌人；只要范围内还有别的敌人，就不重复上一次的目标。 */
function jianghuDashTarget(radius, previous) {
    const inRange = enemies
        .filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon && distanceTo(enemy.x, enemy.y) <= radius)
        .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y));
    if (!inRange.length)
        return undefined;
    if (inRange.length === 1)
        return inRange[0];
    return inRange.find((enemy) => enemy !== previous) || inRange[0];
}
/**
 * 侠客行结束：剩余冷却与实际位移次数成正比（位移几次就吃几成冷却），
 * 一次都没位移时冷却直接清零。
 */
function finishJianghuDash(dash) {
    if (jianghuDash === dash)
        jianghuDash = undefined;
    const usedRatio = dash.max > 0 ? Math.min(1, dash.used / dash.max) : 0;
    const cooldown = Math.max(0, dash.baseCooldown * usedRatio);
    skillCooldowns.set(dash.skillId, cooldown);
    if (dash.used === 0) {
        addFloatingText(player.x, player.y - 40, t("float.jianghu_empty"), "#ff9d7a");
        showToast(t("skill.jianghu_xia_ke_xing_empty", { name: dash.skillName }), "warning");
    }
    else if (dash.used < dash.max) {
        showToast(t("skill.jianghu_xia_ke_xing_stop", {
            name: dash.skillName,
            used: dash.used,
            max: dash.max,
            cooldown: Math.round(cooldown * 10) / 10,
        }));
    }
    updateSkillButtons();
}
/** 侠客行的一次位移：贴到目标身边出手，位移期间处于无敌状态。 */
function jianghuDashStep(dash) {
    const target = jianghuDashTarget(dash.radius, dash.lastTarget);
    if (!target) {
        finishJianghuDash(dash);
        return;
    }
    const startX = player.x;
    const startY = player.y;
    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    const stop = player.radius + 14;
    facing.x = Math.cos(angle);
    facing.y = Math.sin(angle);
    const destinationX = target.x - Math.cos(angle) * stop;
    const destinationY = target.y - Math.sin(angle) * stop;
    movePlayerToward(destinationX, destinationY, Math.hypot(destinationX - player.x, destinationY - player.y) + 1);
    skillVisuals.push({
        type: "trail", x: startX, y: startY, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.34, color: "#ffd98e", radius: 34,
    });
    skillVisuals.push({
        type: "slash", x: target.x, y: target.y, targetX: target.x, targetY: target.y,
        age: 0, duration: 0.28, color: "#fff2c7", radius: 48, angle,
    });
    addFloatingText(target.x, target.y - 50, t("float.jianghu_dash"), "#ffd98e");
    hitEnemy(target, dash.damage);
    if (dash.stun > 0 && target.hp > 0) {
        target.effects["眩晕"] = Math.max(target.effects["眩晕"] || 0, dash.stun);
    }
    queuePvpAttack("skill", nearbyPvpTargets(target.x, target.y, stop + 46), dash.skillId);
    dash.lastTarget = target;
    dash.used += 1;
    if (dash.used >= dash.max)
        finishJianghuDash(dash);
}
/** 每帧推进侠客行的位移节奏（由 updateCombat 调用）。 */
function advanceJianghuDash(dt) {
    if (!jianghuDash)
        return;
    const dash = jianghuDash;
    dash.timer -= dt;
    if (dash.timer > 0)
        return;
    dash.timer = dash.interval;
    jianghuDashStep(dash);
}
/**
 * 侠客行（Q）：进入无敌状态，按固定间隔向半径内最近的敌人位移并攻击，
 * 最多 dash_max 次；范围内没有敌人时立即停止并返还剩余冷却。
 */
function castXiaKeXing(skill) {
    const max = Math.max(1, Math.round(skill.dash_max || 5));
    const interval = Math.max(0.1, skill.dash_interval || 0.5);
    jianghuDash = {
        castId: ++jianghuDashSerial,
        skillId: skill.id,
        skillName: skill.name,
        interval,
        timer: 0,
        max,
        used: 0,
        radius: skill.radius || 300,
        damage: skill.damage,
        stun: skill.dash_stun || 0,
        baseCooldown: skillCooldowns.get(skill.id) || calculateSkillCooldown(skill),
    };
    addSkillVisual(skill);
    showToast(t("skill.jianghu_xia_ke_xing", { name: skill.name, max, interval }));
    addFloatingText(player.x, player.y - 40, t("float.jianghu_dash"), "#ffd98e");
}
/** 剑雨（E）：向面朝方向推出一道剑气波，宽度内的敌人受到中等伤害；3 阶落地后继续伤人并减速。 */
function castJianghuSwordRain(skill) {
    const dirX = facing.x || 1;
    const dirY = facing.y || 0;
    const halfWidth = Math.max(40, (skill.rain_width || 200) / 2);
    jianghuRains.push({
        id: ++jianghuRainSerial,
        dirX,
        dirY,
        startX: player.x,
        startY: player.y,
        travelled: 0,
        range: Math.max(80, skill.rain_range || 420),
        speed: Math.max(120, skill.rain_speed || 620),
        halfWidth,
        damage: skill.damage,
        linger: Math.max(0, skill.rain_linger || 0),
        lingerLeft: 0,
        slow: Math.max(0, skill.rain_slow || 0),
        hitOutbound: new Set(),
        tickTimer: 0,
        swordTimer: 0,
        landed: false,
    });
    addSkillVisual(skill);
    addFloatingText(player.x, player.y - 38, t("float.jianghu_sword_rain"), "#ffd98e");
    showToast(t("skill.jianghu_sword_rain", { name: skill.name, width: Math.round(halfWidth * 2) }));
}
/** 敌人相对剑雨起点的「沿方向投影 / 垂直偏移」。 */
function rainOffsets(rain, x, y) {
    const dx = x - rain.startX;
    const dy = y - rain.startY;
    return {
        along: dx * rain.dirX + dy * rain.dirY,
        aside: Math.abs(dx * -rain.dirY + dy * rain.dirX),
    };
}
/** 在剑雨波前那一带撒几把落剑。 */
function spawnRainSwords(rain, atAlong, count, duration) {
    for (let i = 0; i < count; i += 1) {
        const aside = (Math.random() * 2 - 1) * rain.halfWidth * 0.92;
        const along = atAlong + (Math.random() * 2 - 1) * 22;
        skillVisuals.push({
            type: "sword",
            x: rain.startX + rain.dirX * along - rain.dirY * aside,
            y: rain.startY + rain.dirY * along + rain.dirX * aside,
            targetX: 0,
            targetY: 0,
            age: 0,
            duration,
            color: "#ffe9b0",
        });
    }
}
function damageRainVictims(rain, minAlong, maxAlong, bucket, scale = 1) {
    let hits = 0;
    enemies.forEach((enemy, index) => {
        if (enemy.hp <= 0)
            return;
        const key = enemy.id || `rain-${rain.id}-${index}`;
        if (bucket?.has(key))
            return;
        const { along, aside } = rainOffsets(rain, enemy.x, enemy.y);
        if (along < minAlong || along > maxAlong)
            return;
        if (aside > rain.halfWidth)
            return;
        bucket?.add(key);
        hitEnemy(enemy, Math.round(rain.damage * scale));
        spawnImpact(enemy.x, enemy.y, "#ffd98e");
        hits += 1;
    });
    return hits;
}
function advanceJianghuRain(dt) {
    if (!jianghuRains.length)
        return;
    for (let index = jianghuRains.length - 1; index >= 0; index -= 1) {
        const rain = jianghuRains[index];
        rain.swordTimer -= dt;
        if (!rain.landed) {
            rain.travelled = Math.min(rain.range, rain.travelled + rain.speed * dt);
            const frontX = rain.startX + rain.dirX * rain.travelled;
            const frontY = rain.startY + rain.dirY * rain.travelled;
            skillVisuals.push({
                type: "slash", x: frontX, y: frontY, targetX: frontX, targetY: frontY,
                age: 0, duration: 0.16, color: "#ffe9b0", radius: rain.halfWidth, angle: Math.atan2(rain.dirY, rain.dirX),
            });
            // 已扫过的整条路径都判定（靠 hitOutbound 去重，不会重复伤害）
            damageRainVictims(rain, 0, rain.travelled, rain.hitOutbound);
            if (rain.swordTimer <= 0) {
                rain.swordTimer = 0.06;
                spawnRainSwords(rain, rain.travelled, 2, 0.42);
            }
            if (rain.travelled >= rain.range) {
                rain.landed = true;
                rain.lingerLeft = rain.linger;
                rain.tickTimer = 0;
                skillVisuals.push({
                    type: "ring", x: frontX, y: frontY, targetX: frontX, targetY: frontY,
                    age: 0, duration: 0.48, color: "#ffd98e", radius: rain.halfWidth * 1.8,
                });
                spawnImpact(rain.startX + rain.dirX * rain.range, rain.startY + rain.dirY * rain.range, "#ffe9b0");
                if (rain.linger <= 0) {
                    jianghuRains.splice(index, 1);
                    continue;
                }
            }
        }
        else {
            // 落地：矩形区域持续伤人，并按间隔刷新减速
            rain.lingerLeft = Math.max(0, rain.lingerLeft - dt);
            rain.tickTimer -= dt;
            if (rain.tickTimer <= 0) {
                // 落地区域按 60% 伤害每隔 0.6 秒结算一次，避免 3 阶比大招还猛
                rain.tickTimer = 0.6;
                const hits = damageRainVictims(rain, rain.range - 90, rain.range + 30, undefined, 0.6);
                skillVisuals.push({
                    type: "ring",
                    x: rain.startX + rain.dirX * rain.range,
                    y: rain.startY + rain.dirY * rain.range,
                    targetX: 0, targetY: 0, age: 0, duration: 0.38, color: "#ffe9b0",
                    radius: rain.halfWidth * 1.7,
                });
                if (rain.slow > 0) {
                    enemies.forEach((enemy) => {
                        if (enemy.hp <= 0)
                            return;
                        const { along, aside } = rainOffsets(rain, enemy.x, enemy.y);
                        if (along < rain.range - 90 || along > rain.range + 30)
                            return;
                        if (aside > rain.halfWidth)
                            return;
                        enemy.effects["减速"] = Math.max(enemy.effects["减速"] || 0, rain.slow);
                    });
                }
                if (hits > 0)
                    spawnImpact(rain.startX + rain.dirX * rain.range, rain.startY + rain.dirY * rain.range, "#ffd98e");
            }
            if (rain.swordTimer <= 0) {
                rain.swordTimer = 0.34;
                spawnRainSwords(rain, rain.range, 1, 0.9);
            }
            if (rain.lingerLeft <= 0)
                jianghuRains.splice(index, 1);
        }
    }
}
/** 御剑飞行（R）：短时间提升移速与闪避。 */
function castJianghuFlight(skill) {
    const duration = Math.max(1, skill.flight_duration || 3);
    statusEffects["御剑飞行"] = duration;
    addSkillVisual(skill);
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.72, color: "#a9e7ff", radius: 100,
    });
    skillVisuals.push({
        type: "note", x: player.x - 20, y: player.y - 20, targetX: 0, targetY: 0,
        age: 0, duration: 0.9, color: "#d7f5ff", radius: 30,
    });
    addFloatingText(player.x, player.y - 38, t("float.jianghu_flight"), "#a9e7ff");
    showToast(t("skill.jianghu_flight", {
        name: skill.name,
        seconds: duration,
        speed: Math.round(((skill.flight_speed_scale || 1.5) - 1) * 100),
        dodge: Math.round((skill.flight_dodge || 0.5) * 100),
    }));
}
/* ---------- 滑板小子（skater）技能 ---------- */
/** 坚硬滑板（E）：对周围敌人造成伤害并减速。 */
function castSkaterSmash(skill) {
    const radius = skill.radius || 200;
    const slowRatio = skill.smash_slow_ratio || 0.2;
    const victims = enemies.filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= radius);
    victims.forEach((enemy) => {
        hitEnemy(enemy, skill.damage, "减速", skill.effect_turns);
        enemy.speed *= (1 - slowRatio);
        skillVisuals.push({
            type: "trail", x: player.x, y: player.y - 42, targetX: enemy.x, targetY: enemy.y,
            age: 0, duration: 0.24, color: "#ffb15c", radius: 24,
        });
    });
    skillVisuals.push({
        type: "board", x: player.x, y: player.y - 16, targetX: 0, targetY: 0,
        age: 0, duration: 0.42, color: "#ff8a00", radius: 30, angle: -0.8,
    });
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.48, color: "#ff8a00", radius,
    });
    addSkillVisual(skill);
    showToast(t("skill.skater_smash", { hits: victims.length }));
}
/** 滑板能飞（R）：进入加速滑行状态，空格变为无敌起跳砸地。 */
function castSkaterFlight(skill) {
    const duration = Math.max(1, skill.flight_duration || 5);
    const speedRatio = skill.flight_speed_ratio || 0.3;
    skaterFlight = {
        timer: duration,
        effectTimer: 0,
        baseSpeed: player.speed,
        jumpPending: false,
        jumpTimer: 0,
        slamStun: skill.slam_stun_turns || 0,
    };
    player.speed *= (1 + speedRatio);
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.65, color: "#ff8a00", radius: 82,
    });
    skillVisuals.push({
        type: "board", x: player.x, y: player.y - 36, targetX: 0, targetY: 0,
        age: 0, duration: 0.8, color: "#ffb15c", radius: 26, angle: 0.2,
    });
    addSkillVisual(skill);
    addFloatingText(player.x, player.y - 40, t("float.skater_flight"), "#ff8a00");
    showToast(t("skill.skater_flight_start", {
        name: skill.name,
        seconds: duration,
        speed: Math.round(speedRatio * 100),
    }));
    updateSkillButtons();
}
function startSkaterJump() {
    if (!skaterFlight || skaterFlight.jumpPending)
        return;
    skaterFlight.jumpPending = true;
    skaterFlight.jumpTimer = 1;
    player.speed *= 1.2;
    player.invulnerable = true;
    invulnerableTimer = 0.48;
    skillVisuals.push({
        type: "trail", x: player.x, y: player.y + 20, targetX: player.x, targetY: player.y - 110,
        age: 0, duration: 0.48, color: "#ffd39a", radius: 42,
    });
    skillVisuals.push({
        type: "board", x: player.x, y: player.y - 90, targetX: 0, targetY: 0,
        age: 0, duration: 0.9, color: "#ff8a00", radius: 34, angle: -0.3,
    });
    addFloatingText(player.x, player.y - 50, "无敌起跳", "#ff8a00");
}
function performSkaterSlam() {
    if (!skaterFlight)
        return;
    const skill = config.skills.find((s) => s.action === "skater_flight");
    const radius = skill?.radius || 200;
    const damage = skill?.damage || 18;
    const stun = skaterFlight.slamStun;
    const victims = enemies.filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= radius);
    victims.forEach((enemy) => {
        hitEnemy(enemy, damage, stun > 0 ? "眩晕" : "", stun);
        knockbackEnemy(enemy, 160);
        skillVisuals.push({
            type: "slash", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
            age: 0, duration: 0.3, color: "#ffc46b", radius: 46, angle: -0.6,
        });
    });
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.6, color: "#ff8a00", radius,
    });
    addFloatingText(player.x, player.y - 40, t("float.skater_slam"), "#ff8a00");
    showToast(t("skill.skater_flight_slam", { hits: victims.length }));
    endSkaterFlight();
}
function endSkaterFlight() {
    if (!skaterFlight)
        return;
    player.speed = skaterFlight.baseSpeed;
    player.invulnerable = false;
    skaterFlight = undefined;
    updateSkillButtons();
}
/** 炫酷滑板（Q）：向前投出穿透建筑的回旋镖并返回。 */
function castSkaterBoomerang(skill) {
    if (skaterBoomerang)
        return;
    const range = skill.boomerang_range || 350;
    const speed = skill.boomerang_speed || 350;
    const selfSlow = skill.boomerang_self_slow === undefined ? 0.3 : skill.boomerang_self_slow;
    const extraTargets = skill.boomerang_extra_targets || 0;
    skaterBoomerang = {
        x: player.x,
        y: player.y,
        startX: player.x,
        startY: player.y,
        directionX: facing.x || 1,
        directionY: facing.y || 0,
        range,
        speed,
        progress: 0,
        phase: "out",
        skill,
        outboundVictims: new Set(),
        returnVictims: new Set(),
        originalSpeed: player.speed,
    };
    player.speed *= 1 - selfSlow;
    addSkillVisual(skill);
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.4, color: "#ff8a00", radius: 88,
    });
    // 3 阶：向最近 2 个敌人额外发射追踪滑板
    if (extraTargets > 0) {
        enemies
            .filter((enemy) => enemy.hp > 0)
            .sort((a, b) => distanceTo(a.x, a.y) - distanceTo(b.x, b.y))
            .slice(0, extraTargets)
            .forEach((enemy) => {
            hitEnemy(enemy, skill.damage, skill.effect, skill.effect_turns);
            skillVisuals.push({
                type: "board", x: enemy.x, y: enemy.y - 36, targetX: 0, targetY: 0,
                age: 0, duration: 0.38, color: "#ff8a00", radius: 25, angle: -0.5,
            });
            skillVisuals.push({
                type: "trail", x: player.x, y: player.y, targetX: enemy.x, targetY: enemy.y,
                age: 0, duration: 0.32, color: "#ffb15c", radius: 18,
            });
        });
    }
}
function advanceSkaterBoomerang(dt) {
    const board = skaterBoomerang;
    if (!board)
        return;
    board.progress = Math.min(1, board.progress + board.speed * dt / board.range);
    const distance = board.range * (board.phase === "out" ? board.progress : 1 - board.progress);
    board.x = board.startX + board.directionX * distance;
    board.y = board.startY + board.directionY * distance;
    const victims = board.phase === "out" ? board.outboundVictims : board.returnVictims;
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || victims.has(enemy))
            return;
        if (Math.hypot(enemy.x - board.x, enemy.y - board.y) > (board.skill.radius || 70))
            return;
        victims.add(enemy);
        hitEnemy(enemy, board.skill.damage, board.skill.effect, board.skill.effect_turns);
        skillVisuals.push({
            type: "slash", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
            age: 0, duration: 0.28, color: "#ffc46b", radius: 42, angle: Math.atan2(board.directionY, board.directionX),
        });
    });
    skillVisuals.push({
        type: "trail",
        x: board.x - board.directionX * 34,
        y: board.y - board.directionY * 34,
        targetX: board.x + board.directionX * 14,
        targetY: board.y + board.directionY * 14,
        age: 0, duration: 0.2, color: "#ff8a00", radius: 25,
    });
    skillVisuals.push({
        type: "board", x: board.x, y: board.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.12, color: "#ff8a00", radius: 24,
        angle: Math.atan2(board.directionY, board.directionX) + Math.PI / 2,
    });
    if (board.progress < 1)
        return;
    if (board.phase === "out") {
        board.phase = "back";
        board.progress = 0;
        return;
    }
    player.speed = board.originalSpeed;
    const hitCount = new Set([...board.outboundVictims, ...board.returnVictims]).size;
    showToast(t("skill.skater_boomerang", { hits: hitCount }));
    skaterBoomerang = undefined;
}
/* ---------- 篮球少年（bball）技能 ---------- */
/** 三步上篮（E）：向前冲刺并眩晕终点敌人。 */
function castBballLayup(skill) {
    const charges = skill.layup_charges || 1;
    const range = skill.layup_range || 350;
    const duration = skill.layup_duration || 1;
    let performed = 0;
    const doDash = () => {
        const dirX = facing.x || 1;
        const dirY = facing.y || 0;
        const startX = player.x;
        const startY = player.y;
        const originalInvulnerable = player.invulnerable;
        const originalInvulnerableTimer = invulnerableTimer;
        player.invulnerable = true;
        invulnerableTimer = Math.max(invulnerableTimer, 0.35);
        const travelled = movePlayerToward(startX + dirX * range, startY + dirY * range, range);
        skillVisuals.push({
            type: "trail", x: startX, y: startY, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.42, color: "#ff6b35", radius: 38,
        });
        skillVisuals.push({
            type: "ball", x: startX, y: startY, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.42, color: "#ffb06d", radius: 15,
        });
        const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= (skill.radius || 90));
        victims.forEach((enemy) => {
            hitEnemy(enemy, skill.damage, skill.effect, skill.effect_turns);
            skillVisuals.push({
                type: "ring", x: enemy.x, y: enemy.y, targetX: 0, targetY: 0,
                age: 0, duration: 0.36, color: "#ffb15c", radius: 68,
            });
        });
        performed += 1;
        if (performed < charges) {
            setTimeout(doDash, duration * 500);
        }
        else {
            player.invulnerable = originalInvulnerable;
            invulnerableTimer = originalInvulnerableTimer;
            showToast(t("skill.bball_layup", { hits: victims.length }));
        }
    };
    addSkillVisual(skill);
    doDash();
}
/** 投篮高手（R）：数秒内弹夹无限。 */
function castBballShooter(skill) {
    const duration = skill.shooter_duration || 3;
    bballInfiniteAmmo = true;
    bballShooterTimer = duration;
    bballShooterFireRate = skill.shooter_fire_rate || 5;
    bballIgnoreRange = (skill.shooter_ignore_range || 0) > 0;
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.6, color: "#ff6b35", radius: 90,
    });
    skillVisuals.push({
        type: "ball", x: player.x, y: player.y, targetX: player.x + 82, targetY: player.y - 20,
        age: 0, duration: 0.55, color: "#ffb15c", radius: 14,
    });
    skillVisuals.push({
        type: "ball", x: player.x, y: player.y, targetX: player.x - 78, targetY: player.y + 26,
        age: 0, duration: 0.55, color: "#ffb15c", radius: 11,
    });
    addSkillVisual(skill);
    showToast(t("skill.bball_shooter", { seconds: duration }));
}
/** 快速过人（Q）：穿透最近敌人，延迟后造成伤害。 */
function castBballCrossover(skill) {
    const targetCount = skill.crossover_targets || 5;
    const duration = skill.crossover_duration || 0.5;
    const delay = skill.crossover_delay || 1;
    const stun = skill.crossover_stun_turns || 0;
    const targets = enemies
        .filter((enemy) => enemy.hp > 0)
        .sort((a, b) => distanceTo(a.x, a.y) - distanceTo(b.x, b.y))
        .slice(0, targetCount);
    const originalInvulnerable = player.invulnerable;
    const originalInvulnerableTimer = invulnerableTimer;
    player.invulnerable = true;
    invulnerableTimer = Math.max(invulnerableTimer, delay + duration + 0.1);
    const hitTargets = [];
    if (targets.length > 0) {
        const stepInterval = duration / targets.length;
        targets.forEach((target, index) => {
            setTimeout(() => {
                const startX = player.x;
                const startY = player.y;
                player.x = target.x;
                player.y = target.y;
                skillVisuals.push({
                    type: "trail", x: startX, y: startY, targetX: player.x, targetY: player.y,
                    age: 0, duration: 0.34, color: "#ff6b35", radius: 30,
                });
                skillVisuals.push({
                    type: "ball", x: startX, y: startY, targetX: player.x, targetY: player.y,
                    age: 0, duration: 0.3, color: "#ffb15c", radius: 14,
                });
                hitTargets.push(target);
            }, index * stepInterval * 1000);
        });
    }
    setTimeout(() => {
        player.invulnerable = originalInvulnerable;
        invulnerableTimer = originalInvulnerableTimer;
        hitTargets.forEach((enemy) => {
            hitEnemy(enemy, skill.damage, stun > 0 ? "眩晕" : "", stun);
            skillVisuals.push({
                type: "ring", x: enemy.x, y: enemy.y, targetX: 0, targetY: 0,
                age: 0, duration: 0.42, color: "#ff6b35", radius: 84,
            });
        });
        showToast(t("skill.bball_crossover", { targets: hitTargets.length }));
    }, (duration + delay) * 1000);
    addSkillVisual(skill);
}
function castStarCage(skill, target) {
    const radius = skill.radius || 150;
    const duration = skill.cage_duration || 5;
    starCages.push({
        x: target.x,
        y: target.y,
        radius,
        remaining: duration,
        tickTimer: 0,
        skill,
        trapped: new Set(enemies.filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon && Math.hypot(enemy.x - target.x, enemy.y - target.y) <= radius)),
    });
    starCages[starCages.length - 1].trapped.forEach((enemy) => {
        enemy.effects["星环禁锢"] = Math.max(enemy.effects["星环禁锢"] || 0, duration);
    });
    queuePvpAttack("skill", nearbyPvpTargets(target.x, target.y, radius), skill.id);
    skillVisuals.push({
        type: "ring", x: target.x, y: target.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.65, color: "#8bdcff", radius,
    });
    showToast(t("star.cage", { hits: starCages[starCages.length - 1].trapped.size, seconds: duration }));
}
function castStarGuard(skill) {
    const tier = skillProgress.get(skill.id)?.tier || 1;
    starGuardCharges = (skill.guard_charges || 1) + (tier >= 2 ? 1 : 0);
    statusEffects["星环守护"] = skill.effect_turns;
    skillVisuals.push({
        type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.7, color: "#8bdcff", radius: 54,
    });
    showToast(t("star.guard", { charges: starGuardCharges, seconds: skill.effect_turns }));
}
function castStarSuppression(skill, target) {
    const tier = skillProgress.get(skill.id)?.tier || 1;
    const targetCount = tier >= 3 ? skill.suppression_target_count || 2 : 1;
    const selected = enemies
        .filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon && distanceTo(enemy.x, enemy.y) <= getPlayerAttackRange())
        .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y))
        .slice(0, targetCount);
    if (!selected.length)
        selected.push(target);
    const doubleDuration = tier >= 3 && selected.length === 1;
    const stunDuration = skill.effect_turns * (doubleDuration ? 2 : 1);
    const slowDuration = (skill.suppression_slow_duration || 3) * (doubleDuration ? 2 : 1);
    const radius = skill.radius || 135;
    selected.forEach((center) => {
        const victims = enemies.filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon &&
            Math.hypot(enemy.x - center.x, enemy.y - center.y) <= radius);
        victims.forEach((enemy) => {
            enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, stunDuration);
            enemy.effects["星之压抑减速"] = Math.max(enemy.effects["星之压抑减速"] || 0, slowDuration);
        });
        const totalPulses = tier >= 2 ? 3 : 1;
        starSuppressionRings.push({
            x: center.x,
            y: center.y,
            radius,
            remaining: skill.suppression_delay || 2.5,
            pulseTimer: 0,
            totalPulses,
            pulsesLeft: totalPulses,
            skill,
            targets: new Set(victims),
        });
        skillVisuals.push({
            type: "ring", x: center.x, y: center.y, targetX: 0, targetY: 0,
            age: 0, duration: 0.55, color: "#bda5ff", radius,
        });
    });
    const pvpTargets = selected.flatMap((center) => nearbyPvpTargets(center.x, center.y, radius));
    queuePvpAttack("skill", pvpTargets, skill.id);
    showToast(t("star.suppression", { hits: selected.length, seconds: stunDuration }));
}
function constrainToStarCages(enemy, x, y) {
    let constrained = { x, y };
    starCages.forEach((cage) => {
        const distance = Math.hypot(constrained.x - cage.x, constrained.y - cage.y);
        if (!cage.trapped.has(enemy) && distance <= cage.radius)
            cage.trapped.add(enemy);
        if (!cage.trapped.has(enemy) || distance <= cage.radius - 18)
            return;
        const angle = Math.atan2(constrained.y - cage.y, constrained.x - cage.x);
        constrained = {
            x: cage.x + Math.cos(angle) * (cage.radius - 18),
            y: cage.y + Math.sin(angle) * (cage.radius - 18),
        };
    });
    return constrained;
}
function advanceStarFields(dt) {
    for (let index = starCages.length - 1; index >= 0; index -= 1) {
        const cage = starCages[index];
        cage.remaining = Math.max(0, cage.remaining - dt);
        cage.tickTimer -= dt;
        while (cage.tickTimer <= 0 && cage.remaining > 0) {
            cage.tickTimer += cage.skill.cage_tick_interval || 0.5;
            const tier = skillProgress.get(cage.skill.id)?.tier || 1;
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || enemy.friendlySummon ||
                    Math.hypot(enemy.x - cage.x, enemy.y - cage.y) > cage.radius)
                    return;
                cage.trapped.add(enemy);
                enemy.effects["星环禁锢"] = Math.max(enemy.effects["星环禁锢"] || 0, Math.min(0.6, cage.remaining));
                const stunInterval = tier >= 2 ? cage.skill.cage_stun_interval || 0.5 : 0;
                const stunDuration = tier >= 2 ? cage.skill.cage_stun_duration || 0.5 : 0;
                hitEnemy(enemy, cage.skill.damage * (tier >= 3 ? cage.skill.cage_damage_scale || 1.3 : 1), stunInterval > 0 ? "眩晕" : "", stunDuration);
                if (tier >= 3) {
                    enemy.effects["星环减速"] = Math.max(enemy.effects["星环减速"] || 0, cage.skill.cage_tick_interval || 0.5);
                }
            });
        }
        if (cage.remaining <= 0) {
            cage.trapped.forEach((enemy) => {
                if (!starCages.some((other, otherIndex) => otherIndex !== index && other.trapped.has(enemy))) {
                    delete enemy.effects["星环禁锢"];
                }
            });
            starCages.splice(index, 1);
        }
    }
    for (let index = starSuppressionRings.length - 1; index >= 0; index -= 1) {
        const ring = starSuppressionRings[index];
        ring.targets.forEach((enemy) => {
            if (Math.hypot(enemy.x - ring.x, enemy.y - ring.y) > ring.radius)
                ring.targets.delete(enemy);
        });
        if (ring.remaining > 0)
            ring.remaining = Math.max(0, ring.remaining - dt);
        else
            ring.pulseTimer -= dt;
        if (ring.remaining > 0 || ring.pulseTimer > 0)
            continue;
        const targets = [...ring.targets].filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - ring.x, enemy.y - ring.y) <= ring.radius);
        if (!targets.length) {
            starSuppressionRings.splice(index, 1);
            continue;
        }
        const firstExplosion = ring.pulsesLeft === ring.totalPulses;
        targets.forEach((enemy) => {
            hitEnemy(enemy, ring.skill.damage, firstExplosion ? "眩晕" : "", firstExplosion ? 1 : 0);
        });
        ring.pulsesLeft -= 1;
        if (ring.pulsesLeft <= 0) {
            starSuppressionRings.splice(index, 1);
        }
        else {
            ring.pulseTimer = ring.skill.suppression_interval || 0.5;
        }
    }
}
/* WB3:skills */
// ==================== 血月死神 ====================
/** 立即执行：献祭最大生命比例的 HP，全场敌人按自身最大生命比例失血并眩晕。 */
function castBloodExecute(skill) {
    const cost = Math.max(1, Math.round(playerState.maxHp * (bloodExecuteCostRatio ?? skill.self_hp_ratio ?? 0.3)));
    const damage = Math.round(playerState.maxHp * (skill.enemy_hp_ratio || 0.5) * bloodExecuteRatioScale);
    const stun = skill.stun_turns || 1;
    // 必须在 hitEnemy 之前打开，这样本次技能的所有命中都不吸血。
    lifestealSuppressionTimer = Math.max(lifestealSuppressionTimer, 1.2);
    // 三层冲击波 + 爆心，让「全场处刑」有重量感。 /* WB3:fx */
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.85, color: "#d92e4f", radius: 1400,
    });
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.5, color: "#ff6b81", radius: 900,
    });
    skillVisuals.push({
        type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.6, color: "#ffffff",
    });
    skillVisuals.push({
        type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.55, color: "#ff4d6d", radius: 260,
    });
    skillVisuals.push({
        type: "sigil", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 1.05, color: "#ff526f", radius: 92,
    });
    let hits = 0;
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0)
            return;
        hits += 1;
        hitEnemy(enemy, damage, "眩晕", stun);
    });
    playerState.hp -= cost;
    addFloatingText(player.x, player.y - 52, `-${cost}`, "#ff4d6d");
    if (playerState.hp <= 0) {
        playerState.hp = 0;
        finishRun(locale.ui.RUN_DEATH_EXECUTE);
    }
    updateHud();
    showToast(t("skill.blood_execute", { cost, damage, hits, seconds: stun }), "warning");
}
/** 血月升起：展开持续领域，状态由 advanceBloodMoon 推进。 */
function castBloodMoonRise(skill) {
    bloodMoonField = {
        remaining: skill.moon_duration || 3,
        tickTimer: skill.wave_interval || 0.5,
        skill,
        castId: 0,
        hits: new Map(),
    };
    addSkillVisual(skill);
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.7, color: "#d92e4f", radius: getPlayerAttackRange(),
    });
    skillVisuals.push({
        type: "sigil", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.85, color: "#ff526f", radius: getPlayerAttackRange() * 0.42,
    });
    showToast(t("skill.blood_moon_rise", { seconds: skill.moon_duration || 3 }), "success");
}
/** 血月之波：每 0.5 秒结算一次持续伤害 + 波伤害 + 减速，命中计数满则禁锢。 */
function advanceBloodMoon(dt) {
    const field = bloodMoonField;
    if (!field)
        return;
    field.remaining = Math.max(0, field.remaining - dt);
    field.tickTimer -= dt;
    const radius = getPlayerAttackRange();
    while (field.tickTimer <= 0 && field.remaining > 0) {
        field.tickTimer += field.skill.wave_interval || 0.5;
        skillVisuals.push({
            type: "wave", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.45, color: "#d92e4f", radius,
        });
        skillVisuals.push({
            type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.5, color: "#8a1024",
        });
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0)
                return;
            if (Math.hypot(enemy.x - player.x, enemy.y - player.y) > radius)
                return;
            hitEnemy(enemy, field.skill.damage || 6);
            hitEnemy(enemy, field.skill.wave_damage || 10);
            const ratio = field.skill.slow_ratio || 0.33;
            const effect = `比例减速${Math.round(ratio * 100)}`;
            enemy.effects[effect] = Math.max(enemy.effects[effect] || 0, 1.5);
            const key = enemy.id || "";
            const count = (field.hits.get(key) || 0) + 1;
            field.hits.set(key, count);
            if (count >= (field.skill.root_hits || 3)) {
                field.hits.set(key, 0);
                hitEnemy(enemy, field.skill.wave_damage || 10, "禁锢", field.skill.root_duration || 1.5);
                skillVisuals.push({
                    type: "impact", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
                    age: 0, duration: 0.5, color: "#ff8aa0", radius: 110,
                });
            }
        });
    }
    if (field.remaining <= 0)
        bloodMoonField = null;
}
/** 带血镰刀：向最近 N 个敌人投镰，命中眩晕；随后无敌并跳向最近目标。 */
function castBloodScythe(skill, target, chainRemaining = 0, cooldown = 0) {
    const count = Math.max(1, skill.target_count || 1);
    const candidates = enemies
        .filter((enemy) => enemy.hp > 0)
        .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))
        .slice(0, count);
    if (candidates.length === 0)
        candidates.push(target);
    const scythes = candidates.map((enemy) => {
        hitEnemy(enemy, skill.damage || 45, "眩晕", skill.effect_turns || 1.5);
        skillVisuals.push({
            type: "crescent", x: player.x, y: player.y, targetX: enemy.x, targetY: enemy.y,
            age: 0, duration: 0.58, color: "#ff526f", radius: 30,
        });
        return {
            x: enemy.x, y: enemy.y,
            damage: skill.impact_damage || 12,
            bonusDamage: skill.scythe_bonus_damage || 0,
            targetId: enemy.id || "",
        };
    });
    invulnerableTimer = Math.max(invulnerableTimer, skill.invuln_duration || 0.5);
    const main = candidates[0];
    bloodScythes = scythes;
    bloodScytheDash = {
        delay: skill.invuln_duration || 0.5,
        x: main.x, y: main.y,
        skill, scythes, chainRemaining, cooldown,
    };
    showToast(t("skill.blood_scythe", { targets: scythes.length, hits: candidates.length }), "success");
}
/** 无敌结束后跳向镰刀落点；每一把镰刀独立结算范围伤害，重叠则叠加。 */
function advanceBloodScythe(dt) {
    const dash = bloodScytheDash;
    if (!dash)
        return;
    dash.delay -= dt;
    if (dash.delay > 0)
        return;
    movePlayerToward(dash.x, dash.y, 4000);
    const radius = getPlayerAttackRange();
    dash.scythes.forEach((scythe) => {
        skillVisuals.push({
            type: "impact", x: scythe.x, y: scythe.y, targetX: scythe.x, targetY: scythe.y,
            age: 0, duration: 0.5, color: "#ff6b81", radius,
        });
        skillVisuals.push({
            type: "slash", x: scythe.x, y: scythe.y, targetX: scythe.x, targetY: scythe.y,
            age: 0, duration: 0.32, color: "#ff8798", radius: Math.min(110, radius * 0.7),
            angle: Math.atan2(scythe.y - player.y, scythe.x - player.x),
        });
        skillVisuals.push({
            type: "ring", x: scythe.x, y: scythe.y, targetX: scythe.x, targetY: scythe.y,
            age: 0, duration: 0.45, color: "#ffb3c1", radius,
        });
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0)
                return;
            if (Math.hypot(enemy.x - scythe.x, enemy.y - scythe.y) > radius)
                return;
            hitEnemy(enemy, scythe.damage);
            if (enemy.id === scythe.targetId && scythe.bonusDamage > 0) {
                hitEnemy(enemy, scythe.bonusDamage);
            }
        });
    });
    // 连环夺魂：本把落地且玩家已冲刺后，基于新位置继续锁定下一发。
    const nextChain = dash.chainRemaining;
    const chainSkill = dash.skill;
    const chainCooldown = dash.cooldown;
    bloodScythes = [];
    bloodScytheDash = null;
    if (runEnded || nextChain <= 0)
        return;
    const nextTarget = enemies
        .filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon)
        .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) -
        Math.hypot(b.x - player.x, b.y - player.y))[0];
    if (nextTarget) {
        castBloodScythe(chainSkill, nextTarget, nextChain - 1, chainCooldown);
    }
    else {
        const refund = Math.max(1, Math.round(chainCooldown * 0.25 * nextChain));
        skillCooldowns.set(chainSkill.id, Math.max(0, (skillCooldowns.get(chainSkill.id) || 0) - refund));
        showToast(t("skill.blood_chain_refund", { seconds: refund }), "success");
    }
}
// ==================== 零号壁垒 ====================
/** 最后防线：展开巨型护盾，自身与友方减伤、敌人攻速削弱、免疫击退。 */
function castLastStand(skill) {
    const duration = skill.stand_duration || 5;
    lastStand = { remaining: duration, skill, damageTaken: 0 };
    statusEffects["最后防线"] = Math.max(statusEffects["最后防线"] || 0, duration);
    allyDamageReduction = skill.ally_reduction || 0.5;
    const radius = skill.radius || 300;
    for (const [index, ringDuration] of [0.35, 0.6, 0.9].entries()) {
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: ringDuration, color: index === 0 ? "#ffffff" : "#8bdcff", radius,
        });
    }
    skillVisuals.push({
        type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.8, color: "#4f9dff",
    });
    skillVisuals.push({
        type: "sigil", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 1, color: "#8bdcff", radius: radius * 0.72,
    });
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || distanceTo(enemy.x, enemy.y) > radius)
            return;
        enemy.effects["防线攻速削弱"] = Math.max(enemy.effects["防线攻速削弱"] || 0, duration);
    });
    showToast(t("skill.last_stand", {
        reduction: Math.round((skill.self_reduction || 0.8) * 100),
        ally: Math.round((skill.ally_reduction || 0.5) * 100),
        seconds: duration,
    }), "success");
}
/** 持续刷新范围内敌人的攻速削弱；结束时按 3 阶反弹累计承伤。 */
function advanceLastStand(dt) {
    const stand = lastStand;
    if (!stand)
        return;
    stand.remaining = Math.max(0, stand.remaining - dt);
    const radius = stand.skill.radius || 300;
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || distanceTo(enemy.x, enemy.y) > radius)
            return;
        enemy.effects["防线攻速削弱"] = Math.max(enemy.effects["防线攻速削弱"] || 0, 0.3);
    });
    stand.pulseTimer = (stand.pulseTimer || 0) - dt;
    if (stand.pulseTimer <= 0) {
        stand.pulseTimer = 0.5;
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.55, color: "#b8d8ff", radius,
        });
    }
    if (stand.remaining > 0)
        return;
    const ratio = stand.skill.reflect_ratio || 0;
    if (ratio > 0 && stand.damageTaken > 0) {
        const damage = Math.round(stand.damageTaken * ratio);
        let hits = 0;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || distanceTo(enemy.x, enemy.y) > radius)
                return;
            hitEnemy(enemy, damage);
            hits += 1;
        });
        showToast(t("skill.last_stand_end", { damage, hits }), "success");
        skillVisuals.push({
            type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.6, color: "#cfe4ff", radius,
        });
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.7, color: "#d0e8ff", radius,
        });
        skillVisuals.push({
            type: "sigil", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.85, color: "#d0e8ff", radius: radius * 0.68,
        });
    }
    lastStand = null;
    delete statusEffects["最后防线"];
    allyDamageReduction = 0;
}
/** 钢铁领域：自身减伤、敌人减速与周期伤害，3 阶结束时冲击波击退。 */
function castSteelDomain(skill) {
    const duration = skill.domain_duration || 4;
    steelDomain = { remaining: duration, tickTimer: skill.tick_interval || 0.5, skill };
    statusEffects["钢铁领域"] = Math.max(statusEffects["钢铁领域"] || 0, duration);
    addSkillVisual(skill);
    const radius = skill.radius || getPlayerAttackRange();
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.6, color: "#cfe4ff", radius,
    });
    skillVisuals.push({
        type: "sigil", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.9, color: "#8bdcff", radius: radius * 0.72,
    });
    let hits = 0;
    enemies.forEach((enemy) => {
        if (enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= radius)
            hits += 1;
    });
    showToast(t("skill.steel_domain", {
        reduction: Math.round((skill.self_reduction || 0.4) * 100), hits,
    }), "success");
}
function advanceSteelDomain(dt) {
    const domain = steelDomain;
    if (!domain)
        return;
    domain.remaining = Math.max(0, domain.remaining - dt);
    domain.tickTimer -= dt;
    const radius = domain.skill.radius || getPlayerAttackRange();
    while (domain.tickTimer <= 0 && domain.remaining > 0) {
        domain.tickTimer += domain.skill.tick_interval || 0.5;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || distanceTo(enemy.x, enemy.y) > radius)
                return;
            hitEnemy(enemy, domain.skill.damage || 5);
            const ratio = domain.skill.enemy_slow_ratio || 0.2;
            const effect = `比例减速${Math.round(ratio * 100)}`;
            enemy.effects[effect] = Math.max(enemy.effects[effect] || 0, 1.2);
        });
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.5, color: "#7ec8ff", radius,
        });
        skillVisuals.push({
            type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.5, color: "#4f9dff",
        });
    }
    if (domain.remaining > 0)
        return;
    const burst = domain.skill.end_burst_damage || 0;
    if (burst > 0) {
        let hits = 0;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || distanceTo(enemy.x, enemy.y) > radius)
                return;
            hitEnemy(enemy, burst);
            knockbackEnemy(enemy, domain.skill.end_knockback || 160);
            hits += 1;
        });
        showToast(t("skill.steel_domain_burst", { hits }), "success");
        skillVisuals.push({
            type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.55, color: "#cfe4ff", radius: radius + 40,
        });
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.6, color: "#d0e8ff", radius,
        });
    }
    steelDomain = null;
    delete statusEffects["钢铁领域"];
}
/** 磁轨冲锋：冲锋中减伤、撞击击退与护盾，3 阶穿敌多段 + 结束爆炸。 */
function castMagRailCharge(skill, target) {
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const length = Math.hypot(dx, dy) || 1;
    magRailCharge = {
        remaining: 0.6,
        skill,
        x: target.x, y: target.y,
        hitIds: new Set(),
        distanceLeft: skill.dash_range || 320,
        dirX: dx / length,
        dirY: dy / length,
    };
    statusEffects["磁轨冲锋"] = Math.max(statusEffects["磁轨冲锋"] || 0, 0.6);
    skillVisuals.push({
        type: "sigil", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.35, color: "#b9e8ff", radius: 40,
    });
}
function advanceMagRail(dt) {
    const charge = magRailCharge;
    if (!charge)
        return;
    const prevX = player.x;
    const prevY = player.y;
    const travel = Math.min(900 * dt, charge.distanceLeft);
    const fxPrevX = player.x;
    const fxPrevY = player.y;
    player.x += charge.dirX * travel;
    player.y += charge.dirY * travel;
    charge.fxTimer = (charge.fxTimer || 0) - dt;
    if (charge.fxTimer <= 0 && travel > 0) {
        charge.fxTimer = 0.05;
        skillVisuals.push({
            type: "rail", x: fxPrevX, y: fxPrevY, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.2, color: "#7ec8ff", radius: 14,
        });
    }
    charge.distanceLeft -= travel;
    charge.remaining = Math.max(0, charge.remaining - dt);
    const radius = charge.skill.radius || 90;
    const hitRadius = Math.max(34, radius * 0.5);
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || charge.hitIds.has(enemy.id || ""))
            return;
        // 线段碰撞：大 dt 或高速冲锋时不能用终点距离，否则会直接穿过敌人不结算。
        if (distanceToSegment(enemy.x, enemy.y, prevX, prevY, player.x, player.y) > hitRadius)
            return;
        charge.hitIds.add(enemy.id || "");
        skillVisuals.push({
            type: "impact", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
            age: 0, duration: 0.45, color: "#cfe4ff", radius: 90,
        });
        hitEnemy(enemy, charge.skill.damage || 42, charge.skill.stun_turns ? "眩晕" : "", charge.skill.stun_turns || 0);
        knockbackEnemyInDirection(enemy, charge.skill.knockback || 120, charge.dirX, charge.dirY);
        if (charge.skill.pierce && charge.skill.extra_hit_damage) {
            hitEnemy(enemy, charge.skill.extra_hit_damage);
        }
    });
    if (charge.distanceLeft > 0 && charge.remaining > 0)
        return;
    const shield = Math.round(playerState.maxHp * (charge.skill.shield_ratio || 0.1));
    playerState.shield += shield;
    statusEffects["月影护盾"] = Math.max(statusEffects["月影护盾"] || 0, charge.skill.shield_duration || 5);
    addFloatingText(player.x, player.y - 48, `+${shield}`, "#8bdcff");
    const blast = charge.skill.end_explosion_damage || 0;
    if (blast > 0) {
        let hits = 0;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || distanceTo(enemy.x, enemy.y) > radius + 40)
                return;
            hitEnemy(enemy, blast);
            hits += 1;
        });
        showToast(t("skill.mag_rail_blast", { hits }), "success");
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.6, color: "#cfe4ff", radius: radius + 40,
        });
    }
    showToast(t("skill.mag_rail_charge", { hits: charge.hitIds.size, shield }), "success");
    magRailCharge = null;
    delete statusEffects["磁轨冲锋"];
    updateHud();
}
/** 幻影回响的统一起手特效：即使空放也能看到施法动作。 */
function showHologramCast(x, y, radius) {
    skillVisuals.push({
        type: "aura", x, y, targetX: x, targetY: y,
        age: 0, duration: 0.5, color: "#7df9ff", radius,
    });
    skillVisuals.push({
        type: "ring", x, y, targetX: x, targetY: y,
        age: 0, duration: 0.45, color: "#7df9ff", radius: Math.max(40, radius * 0.55),
    });
}
/** 智能科技：幻影留在原地，按技能类型同步施放专属回响。 */
function castTechHologramEcho(skill) {
    if (!techHologramActive || !techHologram)
        return;
    const x = techHologram.x;
    const y = techHologram.y;
    showHologramCast(x, y, skill.radius || 150);
    if (skill.action === "tech_afterimage") {
        startHologramDash(skill);
    }
    else if (skill.action === "tech_tablets") {
        startHologramTablets(skill);
    }
    else if (skill.action === "tech_overdrive") {
        castHologramUltimate(skill);
    }
    else {
        // 其它技能兜底：原地范围回响
        const damage = Math.max(6, Math.round((skill.damage || 20) * 0.6));
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
                return;
            if (Math.hypot(enemy.x - x, enemy.y - y) > (skill.radius || 150))
                return;
            hitEnemy(enemy, damage, skill.effect, skill.effect_turns, true);
        });
    }
}
/** 大招回响：只在幻影原地爆炸，不推动玩家也不移动幻影。 */
function castHologramUltimate(skill) {
    if (!techHologram)
        return;
    const x = techHologram.x;
    const y = techHologram.y;
    const radius = skill.radius || 330;
    skillVisuals.push({
        type: "ring", x, y, targetX: x, targetY: y,
        age: 0, duration: 0.6, color: "#8be9ff", radius,
    });
    const stacks = techStacks();
    const scale = 1 + ((heroPassive.tech_burst?.ultimate_damage_scale || 1) - 1) * stacks;
    const damage = Math.max(6, Math.round((skill.damage || 36) * scale * 0.6));
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
            return;
        if (Math.hypot(enemy.x - x, enemy.y - y) > radius)
            return;
        hitEnemy(enemy, damage, skill.effect, skill.effect_turns, true);
    });
}
/** 一技能回响：从幻影原位朝玩家当前方向发射平板，飞行后在落点爆炸。 */
function startHologramTablets(skill) {
    if (!techHologram)
        return;
    const x = techHologram.x;
    const y = techHologram.y;
    const directionX = facing.x || 1;
    const directionY = facing.y;
    const distance = skill.dash_range || 200;
    const targetX = Math.max(30, Math.min(map.width - 30, x + directionX * distance));
    const targetY = Math.max(30, Math.min(map.height - 30, y + directionY * distance));
    [-2, -1, 0, 1, 2].forEach((lane) => {
        const spread = lane * 30;
        skillVisuals.push({
            type: "beam",
            x: x - directionY * spread,
            y: y + directionX * spread,
            targetX: targetX - directionY * spread,
            targetY: targetY + directionX * spread,
            age: 0, duration: 0.62, color: "#7df9ff",
        });
    });
    hologramVolley = {
        x: targetX, y: targetY, radius: skill.radius || 100,
        remaining: 0.75, damage: Math.max(4, Math.round((skill.damage || 18) * 0.6)),
        effect: skill.effect, effectTurns: skill.effect_turns * 2,
    };
}
function advanceHologramVolley(dt) {
    if (!hologramVolley)
        return;
    hologramVolley.remaining -= dt;
    if (hologramVolley.remaining > 0)
        return;
    const volley = hologramVolley;
    skillVisuals.push({
        type: "wave", x: volley.x, y: volley.y, targetX: volley.x, targetY: volley.y,
        age: 0, duration: 0.5, color: "#7df9ff", radius: volley.radius,
    });
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
            return;
        if (Math.hypot(enemy.x - volley.x, enemy.y - volley.y) > volley.radius)
            return;
        hitEnemy(enemy, volley.damage, volley.effect, volley.effectTurns, true);
    });
    hologramVolley = undefined;
}
/** 二技能回响：幻影自己做往返残影，结束后精确回到原位。 */
function startHologramDash(skill) {
    if (!techHologram)
        return;
    const x = techHologram.x;
    const y = techHologram.y;
    const distance = skill.dash_range || 180;
    const extraTrips = (heroPassive.tech_burst?.extra_round_trips || 0) * techStacks();
    hologramDash = {
        x, y, originX: x, originY: y,
        directionX: facing.x || 1, directionY: facing.y,
        distance,
        elapsed: 0,
        duration: distance / (player.speed * 2.4),
        phase: "out",
        segmentStartX: x, segmentStartY: y,
        hitEnemies: new Set(),
        damage: Math.max(6, Math.round((skill.damage || 16) * 0.6)),
        completedSegments: 0,
        totalSegments: 2 + extraTrips * 2,
    };
}
function advanceHologramDash(dt) {
    const dash = hologramDash;
    if (!dash)
        return;
    const targetX = dash.phase === "out"
        ? dash.originX + dash.directionX * dash.distance
        : dash.originX;
    const targetY = dash.phase === "out"
        ? dash.originY + dash.directionY * dash.distance
        : dash.originY;
    const dx = targetX - dash.x;
    const dy = targetY - dash.y;
    const length = Math.hypot(dx, dy);
    if (length > 0.5) {
        const previousX = dash.x;
        const previousY = dash.y;
        const step = Math.min(length, player.speed * 2.4 * dt);
        dash.x += dx / length * step;
        dash.y += dy / length * step;
        skillVisuals.push({
            type: "beam", x: previousX, y: previousY, targetX: dash.x, targetY: dash.y,
            age: 0, duration: 0.24, color: "#7df9ff",
        });
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || dash.hitEnemies.has(enemy))
                return;
            const enemyRadius = enemyBodyRadius(enemy);
            if (distanceToSegment(enemy.x, enemy.y, previousX, previousY, dash.x, dash.y) > player.radius + enemyRadius + 5)
                return;
            dash.hitEnemies.add(enemy);
            hitEnemy(enemy, dash.damage, "", 0, true);
        });
    }
    dash.elapsed += dt;
    const reached = Math.hypot(dash.x - targetX, dash.y - targetY) < 12;
    if (dash.elapsed < dash.duration && !reached)
        return;
    dash.completedSegments += 1;
    if (dash.completedSegments >= dash.totalSegments) {
        // 偶数段结束，位置强制归位，幻影本体始终留在原地。
        dash.x = dash.originX;
        dash.y = dash.originY;
        hologramDash = undefined;
        return;
    }
    dash.phase = dash.phase === "out" ? "back" : "out";
    dash.elapsed = 0;
    dash.hitEnemies.clear();
}
/** 光暗双生：一技能充光、二技能充暗，持续时长内可保留。 */
function ldChargeFromSkill(skill) {
    if (skill.action === "ld_star_dream") {
        ldLightCharge = Math.min(ldChargeMax, ldLightCharge + 1);
        ldLightChargeTimer = ldChargeDuration;
        showToast(t("skill.ld_charge", { name: locale.battle.effects["光"], duration: ldChargeDuration }));
    }
    else if (skill.action === "ld_night_prince") {
        ldDarkCharge = Math.min(ldChargeMax, ldDarkCharge + 1);
        ldDarkChargeTimer = ldChargeDuration;
        showToast(t("skill.ld_charge", { name: locale.battle.effects["暗"], duration: ldChargeDuration }));
    }
}
/** 星梦：放在最近（3 阶还含第二近）敌人处，范围内敌人被吸引并持续掉血。 */
function startStarDreams(skill) {
    const candidates = enemies
        .filter((enemy) => enemy.hp > 0)
        .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y));
    const count = skill.dream_count || 1;
    for (let index = 0; index < count; index += 1) {
        const anchor = candidates[index];
        const x = anchor ? anchor.x : player.x + facing.x * 120;
        const y = anchor ? anchor.y : player.y + facing.y * 120;
        const radius = skill.radius || 300;
        starDreams.push({
            x, y, radius,
            remaining: skill.dream_duration || 5,
            tickTimer: skill.dream_interval || 0.5,
            interval: skill.dream_interval || 0.5,
            damage: skill.damage,
        });
        skillVisuals.push({
            type: "star", x, y, targetX: x, targetY: y,
            age: 0, duration: 0.6, color: "#ffe9a8", radius,
        });
    }
    showToast(t("skill.ld_star_launch", { count, duration: skill.dream_duration || 5 }));
}
/** 敌人被星梦吸引时改用星梦作为移动目标。 */
function starDreamTargetFor(enemy) {
    let best;
    for (const dream of starDreams) {
        if (Math.hypot(enemy.x - dream.x, enemy.y - dream.y) > dream.radius)
            continue;
        if (!best || Math.hypot(enemy.x - dream.x, enemy.y - dream.y) <
            Math.hypot(enemy.x - best.x, enemy.y - best.y))
            best = dream;
    }
    return best;
}
function advanceStarDreams(dt) {
    for (let index = starDreams.length - 1; index >= 0; index -= 1) {
        const dream = starDreams[index];
        dream.remaining -= dt;
        dream.tickTimer -= dt;
        if (dream.tickTimer <= 0) {
            dream.tickTimer += dream.interval;
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && Math.hypot(enemy.x - dream.x, enemy.y - dream.y) <= dream.radius) {
                    hitEnemy(enemy, dream.damage);
                }
            });
            skillVisuals.push({
                type: "ring", x: dream.x, y: dream.y, targetX: dream.x, targetY: dream.y,
                age: 0, duration: 0.4, color: "#ffe9a8", radius: dream.radius,
            });
        }
        // 3 阶：同时被两个星梦吸引当场处决。
        if (starDreams.length >= 2) {
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || enemy.duelBot)
                    return;
                const covered = starDreams.filter((item) => Math.hypot(enemy.x - item.x, enemy.y - item.y) <= item.radius).length;
                if (covered < 2)
                    return;
                enemy.hp = 0;
                spawnImpact(enemy.x, enemy.y, "#ffe9a8");
                addFloatingText(enemy.x, enemy.y - 54, t("float.ld_burst"), "#ffe9a8");
                addEnemyLoot(enemy);
            });
        }
        if (dream.remaining <= 0)
            starDreams.splice(index, 1);
    }
}
/* ---------- 糖果女孩 ---------- */
/** 爱吃糖：随机把场上若干敌人标记为【糖果】；场上没有敌人时改为标记下一个出现的。 */
function markCandyTargets(count) {
    if (!enemies.some((enemy) => enemy.hp > 0)) {
        candyPendingMark = true;
        return;
    }
    for (let index = 0; index < count; index += 1) {
        const pool = enemies.filter((enemy) => enemy.hp > 0 && !enemy.candyMarked);
        if (!pool.length)
            break;
        const picked = pool[Math.floor(Math.random() * pool.length)];
        picked.candyMarked = true;
        addFloatingText(picked.x, picked.y - 58, t("float.candy_mark"), "#ff9ecb");
        skillVisuals.push({
            type: "aura", x: picked.x, y: picked.y, targetX: picked.x, targetY: picked.y,
            age: 0, duration: 0.6, color: "#ff9ecb", radius: 34,
        });
    }
}
/** 被动等待标记：场上没有敌人时挂起，出现敌人后立刻标记。 */
function applyPendingCandyMark() {
    if (!candyPendingMark)
        return;
    if (!enemies.some((enemy) => enemy.hp > 0))
        return;
    candyPendingMark = false;
    markCandyTargets(candySuperSugar ? 3 : (heroPassive.candy_mark_count || 1));
}
/** 命中被标记的敌人：当成糖果吃掉（秒杀）并回血。 */
function eatCandyTarget(enemy) {
    enemy.candyMarked = false;
    enemy.hp = 0;
    const healed = healPlayer((heroPassive.candy_heal || 14) + (heroPassive.candy_heal_per_wave || 0) * wave);
    addFloatingText(enemy.x, enemy.y - 62, t("float.candy_eat", { amount: healed }), "#ffd6ec");
    skillVisuals.push({
        type: "aura", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
        age: 0, duration: 0.5, color: "#ffd6ec", radius: 40,
    });
    addEnemyLoot(enemy);
}
/** 糖糖炸弹：向最近的敌人投掷糖弹，爆炸留下糖霜。 */
function castCandyBomb(skill) {
    // 3 阶：棒棒糖旋转期间用一技能，改为持续朝四周环身发射糖弹。
    if (candySpin && candySpin.spinBomb) {
        candySpin.rapidBombs = true;
        candySpin.bombTimer = 0;
        showToast(t("skill.candy_bomb_spin"));
        return;
    }
    const count = skill.bomb_count || 1;
    const candidates = enemies
        .filter((enemy) => enemy.hp > 0)
        .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y));
    if (!candidates.length) {
        showToast(t("skill.candy_ult_miss"), "warning");
        return;
    }
    const castId = ++attackSequence;
    const radius = skill.radius || 150;
    const points = [];
    const tier = skillProgress.get(skill.id)?.tier || 1;
    for (let index = 0; index < count; index += 1) {
        // 敌人不够就循环取：2 个敌人时第三颗回到第一个，1 个敌人时三颗全砸它。
        const picked = candidates[index % candidates.length];
        points.push({ x: picked.x, y: picked.y, radius });
        candyBombs.push({
            castId,
            x: player.x, y: player.y, targetX: picked.x, targetY: picked.y,
            timer: 0, delay: 0.32 + index * 0.12,
            damage: skill.damage || 26,
            radius,
            slowDuration: skill.effect_turns || 3,
            root: (skill.bomb_root || 0) > 0,
            surprise: candyBombSurprise,
            tier,
        });
    }
    candyBombCasts.set(castId, points);
    skillVisuals.push({
        type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.25, color: "#ff9ecb",
    });
    showToast(t("skill.candy_bomb_cast", { count, seconds: skill.effect_turns || 3 }));
}
/** 糖弹飞行与爆炸。 */
function advanceCandyBombs(dt) {
    for (let index = candyBombs.length - 1; index >= 0; index -= 1) {
        const bomb = candyBombs[index];
        bomb.timer += dt;
        if (bomb.timer < bomb.delay)
            continue;
        const castPoints = candyBombCasts.get(bomb.castId) || [];
        const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - bomb.targetX, enemy.y - bomb.targetY) <= bomb.radius);
        victims.forEach((enemy) => hitEnemy(enemy, bomb.damage));
        // 3 阶：被同一次施法里两枚以上糖弹同时波及的敌人，禁锢到糖霜消失。
        const rooted = new Set();
        if (bomb.root) {
            victims.forEach((enemy) => {
                const covered = castPoints.filter((point) => Math.hypot(enemy.x - point.x, enemy.y - point.y) <= point.radius).length;
                if (covered >= 2)
                    rooted.add(enemy);
            });
        }
        candyFrosts.push({
            x: bomb.targetX, y: bomb.targetY, radius: bomb.radius,
            remaining: bomb.slowDuration, rootEnemies: rooted,
        });
        rooted.forEach((enemy) => {
            if (enemy.hp > 0)
                addFloatingText(enemy.x, enemy.y - 58, t("float.candy_root"), "#ff9ecb");
        });
        // 炸弹大惊喜：爆炸处额外留下带毒的糖果。
        if (bomb.surprise) {
            const count = Math.max(1, bomb.tier);
            for (let piece = 0; piece < count; piece += 1) {
                const angle = (Math.PI * 2 * piece) / count + Math.random() * 0.5;
                candyLures.push({
                    x: bomb.targetX + Math.cos(angle) * bomb.radius * 0.5,
                    y: bomb.targetY + Math.sin(angle) * bomb.radius * 0.5,
                    radius: 150,
                    remaining: 5,
                    damage: Math.max(6, Math.round(bomb.damage * 0.5)),
                    interval: 0.5, tickTimer: 0.5,
                    frenzyTurns: 0,
                });
            }
        }
        skillVisuals.push({
            type: "ring", x: bomb.targetX, y: bomb.targetY, targetX: bomb.targetX, targetY: bomb.targetY,
            age: 0, duration: 0.4, color: "#ffd6ec", radius: bomb.radius,
        });
        candyBombs.splice(index, 1);
        if (!candyBombs.some((item) => item.castId === bomb.castId))
            candyBombCasts.delete(bomb.castId);
    }
}
/** 糖霜：地面持续减速区域，被双重波及的敌人一直被禁锢。 */
function advanceCandyFrosts(dt) {
    for (let index = candyFrosts.length - 1; index >= 0; index -= 1) {
        const frost = candyFrosts[index];
        frost.remaining -= dt;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0)
                return;
            if (Math.hypot(enemy.x - frost.x, enemy.y - frost.y) > frost.radius)
                return;
            enemy.effects["减速"] = Math.max(enemy.effects["减速"] || 0, 0.3);
            if (frost.rootEnemies.has(enemy)) {
                enemy.effects["禁锢"] = Math.max(enemy.effects["禁锢"] || 0, 0.3);
            }
        });
        if (frost.remaining <= 0)
            candyFrosts.splice(index, 1);
    }
}
/** 巨大棒棒糖：举起棒棒糖绕身旋转，击退并造成中等伤害。 */
function castCandyLollipop(skill) {
    const baseRadius = skill.radius || 250;
    const radius = candySuperLollipop ? Math.round(baseRadius * 1.6) : baseRadius;
    candySpin = {
        remaining: skill.spin_duration || 1.5,
        timer: 0,
        interval: skill.spin_interval || 0.5,
        damage: skill.damage || 18,
        radius,
        knockback: skill.spin_knockback || 150,
        angle: 0,
        spinBomb: (skill.spin_bomb || 0) > 0,
        rapidBombs: false,
        bombTimer: 0,
        bombInterval: 0.28,
        skill,
    };
    showToast(t("skill.candy_lollipop_cast", { seconds: skill.spin_duration || 1.5 }));
}
function advanceCandySpin(dt) {
    const spin = candySpin;
    if (!spin)
        return;
    spin.remaining -= dt;
    spin.angle += (dt / Math.max(0.1, spin.interval)) * Math.PI * 2;
    spin.timer -= dt;
    if (spin.timer <= 0) {
        spin.timer += spin.interval;
        const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= spin.radius);
        victims.forEach((enemy) => {
            hitEnemy(enemy, spin.damage);
            if (enemy.hp > 0)
                knockbackEnemy(enemy, spin.knockback);
        });
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.45, color: "#ff9ecb", radius: spin.radius,
        });
        addFloatingText(player.x, player.y - 54, t("float.candy_spin"), "#ff9ecb");
    }
    // 3 阶：旋转期间用过一技能后，持续朝四周发射糖弹。
    if (spin.spinBomb && spin.rapidBombs) {
        spin.bombTimer -= dt;
        if (spin.bombTimer <= 0) {
            spin.bombTimer += spin.bombInterval;
            const angle = Math.random() * Math.PI * 2;
            const targetX = player.x + Math.cos(angle) * spin.radius * 0.8;
            const targetY = player.y + Math.sin(angle) * spin.radius * 0.8;
            const skill = spin.skill;
            const castId = ++attackSequence;
            const radius = skill.radius || 150;
            candyBombs.push({
                castId, x: player.x, y: player.y, targetX, targetY,
                timer: 0, delay: 0.05,
                damage: skill.damage || 26,
                radius,
                slowDuration: skill.effect_turns || 3,
                root: false,
                surprise: candyBombSurprise,
                tier: skillProgress.get(skill.id)?.tier || 1,
            });
            candyBombCasts.set(castId, [{ x: targetX, y: targetY, radius }]);
        }
    }
    if (spin.remaining <= 0)
        candySpin = undefined;
}
/** 吃糖吗：撒出带毒的糖果吸引敌人，被吃到的敌人受伤并狂舞。 */
function castCandyUlt(skill) {
    const candidates = enemies.filter((enemy) => enemy.hp > 0);
    if (!candidates.length) {
        showToast(t("skill.candy_ult_miss"), "warning");
        return;
    }
    const count = skill.candy_count || 5;
    const radius = skill.radius || 210;
    for (let index = 0; index < count; index += 1) {
        const picked = candidates[index % candidates.length];
        candyLures.push({
            x: picked.x + (Math.random() - 0.5) * 70,
            y: picked.y + (Math.random() - 0.5) * 70,
            radius,
            remaining: skill.candy_duration || 6,
            damage: skill.damage || 20,
            interval: skill.candy_interval || 0.5,
            tickTimer: skill.candy_interval || 0.5,
            frenzyTurns: skill.effect_turns || 5,
        });
        skillVisuals.push({
            type: "star", x: picked.x, y: picked.y, targetX: picked.x, targetY: picked.y,
            age: 0, duration: 0.5, color: "#ffd6ec", radius,
        });
    }
    showToast(t("skill.candy_ult_cast", { count }));
}
function advanceCandyLures(dt) {
    applyPendingCandyMark();
    for (let index = candyLures.length - 1; index >= 0; index -= 1) {
        const lure = candyLures[index];
        lure.remaining -= dt;
        lure.tickTimer -= dt;
        if (lure.tickTimer <= 0) {
            lure.tickTimer += lure.interval;
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0)
                    return;
                if (Math.hypot(enemy.x - lure.x, enemy.y - lure.y) > lure.radius)
                    return;
                hitEnemy(enemy, Math.max(1, Math.round(lure.damage * 0.3)), "中毒", 3);
            });
        }
        const eater = enemies.find((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - lure.x, enemy.y - lure.y) <= 28);
        if (eater) {
            hitEnemy(eater, lure.damage);
            if (eater.hp > 0) {
                if (lure.frenzyTurns > 0) {
                    eater.effects["狂舞"] = Math.max(eater.effects["狂舞"] || 0, lure.frenzyTurns);
                }
                eater.candyMarked = true;
                addFloatingText(eater.x, eater.y - 60, t("float.candy_lure"), "#ff9ecb");
            }
            candyLures.splice(index, 1);
            continue;
        }
        if (lure.remaining <= 0)
            candyLures.splice(index, 1);
    }
    // 2 阶：中毒的敌人持续灼烧身边的敌人。
    const ultSkill = config.skills.find((item) => item.action === "candy_ult");
    if ((ultSkill?.candy_burn || 0) > 0) {
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || !(enemy.effects["中毒"] > 0))
                return;
            enemy.candyBurnTimer = (enemy.candyBurnTimer || 0) - dt;
            if (enemy.candyBurnTimer > 0)
                return;
            enemy.candyBurnTimer = 0.5;
            const burn = Math.max(2, Math.round((enemy.poisonDamage || 6) * 0.5));
            enemies.forEach((other) => {
                if (other === enemy || other.hp <= 0)
                    return;
                if (Math.hypot(other.x - enemy.x, other.y - enemy.y) > 140)
                    return;
                hitEnemy(other, burn, "中毒", 3);
                addFloatingText(other.x, other.y - 44, t("float.candy_burn"), "#c8ff6b");
            });
        });
    }
}
/** 敌人被毒糖果吸引时的移动目标。 */
function candyLureTargetFor(enemy) {
    let best;
    for (const lure of candyLures) {
        if (Math.hypot(enemy.x - lure.x, enemy.y - lure.y) > lure.radius)
            continue;
        if (!best || Math.hypot(enemy.x - lure.x, enemy.y - lure.y) <
            Math.hypot(enemy.x - best.x, enemy.y - best.y))
            best = lure;
    }
    return best;
}
/** 爱吃棉花糖：敌人死亡后留下棉花糖，持续伤害并减速经过的敌人。 */
function advanceCandyMarshmallows(dt) {
    for (let index = candyMarshmallows.length - 1; index >= 0; index -= 1) {
        const patch = candyMarshmallows[index];
        patch.remaining -= dt;
        patch.tickTimer -= dt;
        if (patch.tickTimer <= 0) {
            patch.tickTimer = 0.5;
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0)
                    return;
                if (Math.hypot(enemy.x - patch.x, enemy.y - patch.y) > patch.radius)
                    return;
                hitEnemy(enemy, patch.damage);
                enemy.effects["减速"] = Math.max(enemy.effects["减速"] || 0, 0.5);
            });
        }
        if (patch.remaining <= 0)
            candyMarshmallows.splice(index, 1);
    }
}
/* ---------- 糖糖糖糖糖：按住 Q 持续发射 ---------- */
function startCandyRapidFire() {
    const skill = config.skills.find((item) => item.action === "candy_ult");
    if (!skill)
        return;
    if (playerState.energy < skill.cost) {
        showToast(t("skill.no_energy", { name: skill.name, cost: skill.cost }), "warning");
        return;
    }
    if (!enemies.some((enemy) => enemy.hp > 0)) {
        playerState.energy -= skill.cost;
        skillCooldowns.set(skill.id, calculateSkillCooldown(skill));
        showToast(t("skill.candy_ult_miss"), "warning");
        return;
    }
    playerState.energy -= skill.cost;
    candyRapidActive = true;
    candyRapidTimer = 0;
    candyRapidElapsed = 0;
    showToast(t("skill.candy_rapid_ready"));
}
function stopCandyRapidFire() {
    if (!candyRapidActive)
        return;
    candyRapidActive = false;
    const skill = config.skills.find((item) => item.action === "candy_ult");
    if (skill)
        skillCooldowns.set(skill.id, Math.max(1, candyRapidElapsed));
    showToast(t("skill.candy_rapid_stop", { seconds: candyRapidElapsed.toFixed(1) }));
}
function advanceCandyRapidFire(dt) {
    if (!candyRapidActive)
        return;
    candyRapidElapsed += dt;
    candyRapidTimer -= dt;
    if (candyRapidTimer <= 0) {
        candyRapidTimer += 1 / Math.max(0.5, playerState.attackSpeed || 1);
        fireCandyRapid();
    }
    if (candyRapidElapsed >= 5)
        stopCandyRapidFire();
}
function fireCandyRapid() {
    const skill = config.skills.find((item) => item.action === "candy_ult");
    if (!skill)
        return;
    const target = enemies
        .filter((enemy) => enemy.hp > 0)
        .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y))[0];
    if (!target) {
        stopCandyRapidFire();
        return;
    }
    candyLures.push({
        x: target.x + (Math.random() - 0.5) * 50,
        y: target.y + (Math.random() - 0.5) * 50,
        radius: skill.radius || 210,
        remaining: 1.2,
        damage: skill.damage || 20,
        interval: 0.4, tickTimer: 0.4,
        frenzyTurns: skill.effect_turns || 5,
    });
    skillVisuals.push({
        type: "ball", x: player.x, y: player.y, targetX: target.x, targetY: target.y,
        age: 0, duration: 0.25, color: "#ffd6ec", radius: 9,
    });
}
/** 黑夜骄子：眩晕 / 击退交替，距离越近伤害越高。 */
function startNightPrince(skill) {
    nightPrince = {
        remaining: skill.night_duration || 3,
        interval: skill.night_interval || 0.5,
        timer: skill.night_interval || 0.5,
        damage: skill.damage,
        radius: skill.radius || 300,
        stunPhase: true,
        extraTick: (skill.extra_tick || 0) > 0,
        chipTimer: 0.1,
    };
    showToast(t("skill.ld_night_launch", { duration: skill.night_duration || 3 }));
}
function advanceNightPrince(dt) {
    const state = nightPrince;
    if (!state)
        return;
    state.remaining -= dt;
    state.timer -= dt;
    if (state.timer <= 0) {
        state.timer += state.interval;
        const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= state.radius);
        victims.forEach((enemy) => {
            const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
            const scaled = Math.max(1, Math.round(state.damage * (2 - Math.min(1, distance / state.radius))));
            hitEnemy(enemy, scaled);
            if (state.stunPhase) {
                enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, state.interval + 0.05);
            }
            else if (enemy.hp > 0) {
                knockbackEnemy(enemy, 115);
            }
        });
        skillVisuals.push({
            type: state.stunPhase ? "ring" : "wave",
            x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.35, color: state.stunPhase ? "#b388ff" : "#2b1b4d", radius: state.radius,
        });
        state.stunPhase = !state.stunPhase;
    }
    if (state.extraTick) {
        state.chipTimer -= dt;
        if (state.chipTimer <= 0) {
            state.chipTimer += 0.1;
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= state.radius) {
                    hitEnemy(enemy, Math.max(2, Math.round(state.damage * 0.15)));
                }
            });
        }
    }
    if (state.remaining <= 0)
        nightPrince = undefined;
}
/** 圣光现：叠「恨」，满 3 层忏悔；溢出层按阶级造成额外伤害。 */
function ldApplyHate(enemy, overflow) {
    if ((enemy.hateStacks || 0) < 3) {
        enemy.hateStacks = (enemy.hateStacks || 0) + 1;
        enemy.effects["恨"] = 5;
        addFloatingText(enemy.x, enemy.y - 44, t("float.ld_hate"), "#ffe9a8");
        if (enemy.hateStacks >= 3) {
            enemy.effects["忏悔"] = 999;
            addFloatingText(enemy.x, enemy.y - 66, t("float.ld_repent"), "#fff2b0");
        }
    }
    else if (overflow > 0) {
        hitEnemy(enemy, overflow);
    }
}
/** 暗流涌：随机穿过敌人，概率追加最大生命值伤害甚至直接处决。 */
function ldDarkStrike(state) {
    const pool = enemies.filter((enemy) => enemy.hp > 0);
    if (!pool.length)
        return;
    for (let index = 0; index < state.dark.targets; index += 1) {
        if (!pool.length)
            break;
        const target = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        const x = target.x;
        const y = target.y;
        hitEnemy(target, state.dark.damage);
        if (Math.random() < state.dark.chance) {
            hitEnemy(target, Math.round(target.maxHp * state.dark.ratio));
            addFloatingText(x, y - 54, t("float.ld_execute"), "#b388ff");
        }
        if (target.hp > 0 && Math.random() < state.dark.killChance) {
            target.hp = 0;
            spawnImpact(x, y, "#b388ff");
            addEnemyLoot(target);
        }
        skillVisuals.push({
            type: "wave", x: player.x, y: player.y, targetX: x, targetY: y,
            age: 0, duration: 0.35, color: "#b388ff", radius: 40,
        });
    }
}
/** 光与暗的共存：全场随机叠光/暗，双色均达 2 层即巨额伤害 + 忏悔。 */
function ldDualStack(state) {
    const range = getPlayerAttackRange();
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0)
            return;
        const wasRepentant = (enemy.effects["忏悔"] || 0) > 0;
        if (Math.random() < 0.5) {
            enemy.lightStacks = (enemy.lightStacks || 0) + 1;
            enemy.effects["光"] = 5;
        }
        else {
            enemy.darkStacks = (enemy.darkStacks || 0) + 1;
            enemy.effects["暗"] = 5;
        }
        if ((enemy.lightStacks || 0) >= 2 && (enemy.darkStacks || 0) >= 2) {
            hitEnemy(enemy, state.dual.damage);
            enemy.effects["忏悔"] = 999;
            enemy.lightStacks = 0;
            enemy.darkStacks = 0;
            addFloatingText(enemy.x, enemy.y - 62, t("float.ld_repent"), "#fff2b0");
        }
        else if (wasRepentant && state.dual.explode) {
            // 2 阶：忏悔未死的敌人再叠层会引爆，并可能把忏悔扩散给周围。
            skillVisuals.push({
                type: "impact", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
                age: 0, duration: 0.5, color: "#ffe9a8", radius: 140,
            });
            enemies.forEach((other) => {
                if (other === enemy || other.hp <= 0)
                    return;
                if (Math.hypot(other.x - enemy.x, other.y - enemy.y) > 140)
                    return;
                hitEnemy(other, state.dual.damage);
                if (Math.random() < state.dual.confessionChance)
                    other.effects["忏悔"] = 999;
            });
        }
    });
}
function startLdUltimate(skill) {
    let mode = "swords";
    if (ldLightCharge > 0 && ldDarkCharge > 0) {
        mode = "dual";
        ldLightCharge -= 1;
    }
    else if (ldLightCharge > 0) {
        mode = "light";
        ldLightCharge -= 1;
    }
    else if (ldDarkCharge > 0) {
        mode = "dark";
        ldDarkCharge -= 1;
    }
    const interval = mode === "light" ? (skill.light_interval || 1)
        : mode === "dark" ? (skill.dark_interval || 0.5)
            : mode === "dual" ? (skill.dual_interval || 0.5) : 0.5;
    const duration = mode === "swords" ? (skill.sword_duration || 5)
        : mode === "dark" ? 3 : 5;
    ldUltimate = {
        mode, skill, remaining: duration, timer: interval, interval,
        swords: {
            angle: 0,
            count: skill.sword_count || 3,
            damage: skill.sword_damage || 12,
            endDamage: skill.sword_end_damage || 0,
            radius: skill.radius || 300,
        },
        holy: {
            radius: getPlayerAttackRange() * (skill.light_radius_multiplier || 2),
            overflowDamage: skill.overflow_damage || 0,
            hitTimer: interval,
        },
        dark: {
            damage: skill.dark_damage || 18,
            ratio: skill.dark_execute_ratio || 0.3,
            chance: skill.dark_execute_chance || 0.3,
            killChance: skill.dark_kill_chance || 0,
            targets: skill.dark_targets || 1,
        },
        dual: {
            damage: skill.dual_damage || 60,
            explode: skill.dual_explode || 0,
            confessionChance: skill.dual_confession_chance || 0,
            instantDone: false,
        },
    };
    const label = mode === "light" ? locale.battle.effects["光"]
        : mode === "dark" ? locale.battle.effects["暗"]
            : mode === "dual" ? t("float.ld_burst") : skill.name;
    showToast(t("skill.ld_ult_launch", { name: label }));
}
function advanceLdUltimate(dt) {
    const state = ldUltimate;
    if (!state)
        return;
    state.remaining -= dt;
    state.timer -= dt;
    if (state.mode === "swords") {
        state.swords.angle += dt * 3;
        if (state.timer <= 0) {
            state.timer += state.interval;
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= state.swords.radius) {
                    hitEnemy(enemy, state.swords.damage);
                    knockbackEnemy(enemy, 70);
                    enemy.effects["引燃"] = Math.max(enemy.effects["引燃"] || 0, 1.2);
                    enemy.igniteDamage = Math.max(enemy.igniteDamage || 0, state.skill.burn_damage || 5);
                }
            });
        }
    }
    else if (state.timer <= 0) {
        state.timer += state.interval;
        if (state.mode === "light") {
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= state.holy.radius) {
                    ldApplyHate(enemy, state.holy.overflowDamage);
                }
            });
        }
        else if (state.mode === "dark") {
            ldDarkStrike(state);
        }
        else {
            if (!state.dual.instantDone && state.skill.dual_instant) {
                enemies.forEach((enemy) => {
                    if (enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= getPlayerAttackRange()) {
                        enemy.effects["忏悔"] = 999;
                        addFloatingText(enemy.x, enemy.y - 62, t("float.ld_repent"), "#fff2b0");
                    }
                });
            }
            state.dual.instantDone = true;
            ldDualStack(state);
        }
    }
    if (state.remaining <= 0) {
        if (state.mode === "swords" && state.swords.endDamage > 0) {
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= state.swords.radius * 1.4) {
                    hitEnemy(enemy, state.swords.endDamage);
                }
            });
            skillVisuals.push({
                type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
                age: 0, duration: 0.6, color: "#d9b3ff", radius: state.swords.radius * 1.4,
            });
        }
        ldUltimate = undefined;
    }
}
/* ---------- 乐队少女（band_girl） ---------- */
/** Rock'n Roll! 满层时额外按 5 层计算效果。 */
function bandEffectiveStacks() {
    const maxStacks = heroPassive.max_stacks || 100;
    return bandStacks + (bandStacks >= maxStacks ? (heroPassive.full_stack_bonus || 5) : 0);
}
function bandAttackSpeedMultiplier() {
    if (heroPassive.id !== "band_rock_roll")
        return 1;
    return 1 + bandEffectiveStacks() * (heroPassive.attack_speed_per_stack ?? 0.1);
}
function bandMoveSpeedMultiplier() {
    if (heroPassive.id !== "band_rock_roll")
        return 1;
    const stacks = 1 + bandEffectiveStacks() * (heroPassive.move_speed_per_stack ?? 0.1);
    return stacks * (bandLockTimer > 0 ? 1 + bandShowSpeedBonus : 1);
}
function bandDamageMultiplier() {
    if (heroPassive.id !== "band_rock_roll")
        return 1;
    return 1 + bandEffectiveStacks() * (heroPassive.damage_per_stack ?? 0.1);
}
/** 同一次攻击动作的多目标命中只叠 1 层；热烈弹唱期间层数锁定。 */
function bandRegisterHit() {
    if (heroPassive.id !== "band_rock_roll" || bandStackedToken === bandAttackToken)
        return;
    bandStackedToken = bandAttackToken;
    bandLastHitTimer = 0;
    bandDecayAccum = 0;
    if (bandLockTimer > 0)
        return;
    const maxStacks = heroPassive.max_stacks || 100;
    const previous = bandStacks;
    bandStacks = Math.min(maxStacks, bandStacks + 1);
    if (previous < maxStacks && bandStacks >= maxStacks) {
        addFloatingText(player.x, player.y - 50, t("float.band_full"), "#ff5c7c");
    }
    else if (bandStacks > 0 && bandStacks % 20 === 0) {
        addFloatingText(player.x, player.y - 44, t("float.band_stacks", { stacks: bandStacks }), "#ff8fa3");
    }
}
function castBandChord(skill) {
    const radius = skill.radius || 260;
    const stun = skill.effect_turns || 1;
    const victims = enemies.filter((enemy) => enemy.hp > 0 && !enemy.tornadoInvulnerable &&
        Math.hypot(enemy.x - player.x, enemy.y - player.y) <= radius);
    victims.forEach((enemy) => {
        enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, stun);
    });
    queuePvpAttack("skill", nearbyPvpTargets(player.x, player.y, radius), skill.id);
    bandChordSkill = skill;
    const charges = skill.empower_count || 3;
    bandEnhancedCharges += charges;
    skillVisuals.push({
        type: "wave", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.45, color: "#ffe45c", radius,
    });
    addFloatingText(player.x, player.y - 46, t("float.band_smash"), "#ffe45c");
    showToast(t("skill.band_chord_cast", { name: skill.name, hits: victims.length, charges }));
}
function castBandShow(skill) {
    const maxStacks = heroPassive.max_stacks || 100;
    if (bandLockTimer <= 0)
        bandShowPriorStacks = bandStacks;
    bandStacks = maxStacks + (skill.bonus_stacks || 0);
    bandLockTimer = skill.duration || 6;
    bandShowSpeedBonus = skill.move_speed_bonus || 0.5;
    bandLastHitTimer = 0;
    bandDecayAccum = 0;
    skillVisuals.push({
        type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.75, color: "#ff5c7c", radius: 130,
    });
    addFloatingText(player.x, player.y - 50, t("float.band_full"), "#ff5c7c");
    showToast(t("skill.band_show_cast", {
        name: skill.name, stacks: bandStacks, seconds: bandLockTimer,
    }), "warning");
    updateHud();
}
function castBandUlt(skill) {
    bandUltRemaining = skill.duration || 5;
    const roles = ["bass", "drum", "key"];
    if (skill.vocal_enabled)
        roles.push("vocal");
    const offsets = {
        bass: { x: -92, y: -40 },
        drum: { x: 0, y: 88 },
        key: { x: 92, y: -40 },
        vocal: { x: 0, y: -96 },
    };
    bandMembers = roles.map((role) => ({
        role, skill, timer: bandUltRemaining, tickTimer: 0,
        x: player.x + offsets[role].x, y: player.y + offsets[role].y,
    }));
    resetPlayerMotion();
    skillVisuals.push({
        type: "wave", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.6, color: "#ff5c7c", radius: skill.radius || 260,
    });
    showToast(t("skill.band_ult_cast", {
        name: skill.name,
        seconds: bandUltRemaining,
        singer: skill.vocal_enabled ? t("skill.band_singer_label") : "",
    }), "warning");
    updateHud();
}
function advanceBandMembers(dt) {
    if (!bandMembers.length)
        return;
    bandUltRemaining = Math.max(0, bandUltRemaining - dt);
    for (let index = bandMembers.length - 1; index >= 0; index -= 1) {
        const member = bandMembers[index];
        member.timer -= dt;
        if (member.timer <= 0) {
            bandMembers.splice(index, 1);
            continue;
        }
        const skill = member.skill;
        const scale = skill.effect_scale || 1;
        member.tickTimer += dt;
        if (member.role === "bass") {
            const interval = skill.bass_interval || 0.5;
            if (member.tickTimer < interval)
                continue;
            member.tickTimer -= interval;
            bandAttackToken += 1;
            const radius = skill.bass_radius || 230;
            const knockback = (skill.bass_knockback || 130) * scale;
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
                    return;
                const dx = enemy.x - member.x;
                const dy = enemy.y - member.y;
                const length = Math.hypot(dx, dy) || 1;
                if (length > radius)
                    return;
                knockbackEnemyInDirection(enemy, knockback, dx / length, dy / length);
            });
            skillVisuals.push({
                type: "ring", x: member.x, y: member.y, targetX: 0, targetY: 0,
                age: 0, duration: 0.32, color: "#8be9ff", radius,
            });
        }
        else if (member.role === "drum") {
            const interval = skill.drum_interval || 0.5;
            if (member.tickTimer < interval)
                continue;
            member.tickTimer -= interval;
            bandAttackToken += 1;
            const radius = skill.drum_radius || 230;
            const damage = Math.round((skill.drum_damage || 16) * scale);
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
                    return;
                if (Math.hypot(enemy.x - member.x, enemy.y - member.y) <= radius)
                    hitEnemy(enemy, damage);
            });
            queuePvpAttack("skill", nearbyPvpTargets(member.x, member.y, radius), skill.id);
            skillVisuals.push({
                type: "ring", x: member.x, y: member.y, targetX: 0, targetY: 0,
                age: 0, duration: 0.34, color: "#ffb84d", radius,
            });
        }
        else if (member.role === "key") {
            const interval = skill.key_interval || 0.5;
            if (member.tickTimer < interval)
                continue;
            member.tickTimer -= interval;
            healPlayer(Math.max(1, Math.round((skill.key_heal || 10) * scale)));
            skillVisuals.push({
                type: "aura", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
                age: 0, duration: 0.36, color: "#9cff65", radius: 52,
            });
        }
        else if (member.role === "vocal") {
            const interval = skill.vocal_interval || 0.6;
            if (member.tickTimer < interval)
                continue;
            member.tickTimer -= interval;
            bandAttackToken += 1;
            const radius = skill.vocal_radius || 250;
            const damage = Math.round((skill.vocal_damage || 52) * scale);
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
                    return;
                if (Math.hypot(enemy.x - member.x, enemy.y - member.y) <= radius)
                    hitEnemy(enemy, damage);
            });
            queuePvpAttack("skill", nearbyPvpTargets(member.x, member.y, radius), skill.id);
            skillVisuals.push({
                type: "ring", x: member.x, y: member.y, targetX: 0, targetY: 0,
                age: 0, duration: 0.42, color: "#ff5c7c", radius,
            });
        }
    }
    if (!bandMembers.length) {
        bandUltRemaining = 0;
        showToast(t("skill.band_ult_end"), "warning");
    }
}
function advanceBandEffects(dt) {
    if (heroPassive.id !== "band_rock_roll")
        return;
    if (bandLockTimer > 0) {
        bandLockTimer = Math.max(0, bandLockTimer - dt);
        if (bandLockTimer === 0) {
            bandStacks = bandShowPriorStacks;
            bandShowPriorStacks = 0;
            bandShowSpeedBonus = 0;
            bandLastHitTimer = 0;
            bandDecayAccum = 0;
            updateHud();
        }
    }
    else if (bandStacks > 0) {
        bandLastHitTimer += dt;
        if (bandLastHitTimer > (heroPassive.decay_delay ?? 5)) {
            bandDecayAccum += dt;
            while (bandDecayAccum >= 1 && bandStacks > 0) {
                bandDecayAccum -= 1;
                bandStacks = Math.max(0, bandStacks - (heroPassive.decay_rate ?? 1));
            }
        }
    }
    advanceBandMembers(dt);
}
/** 雷霆和弦强化普攻：前空翻跃至敌人位置，砸地造成范围伤害与眩晕。 */
function basicAttackBandEnhanced(target, remoteTarget) {
    const skill = bandChordSkill;
    if (!skill)
        return false;
    const aim = target || remoteTarget;
    if (!aim)
        return false;
    const startX = player.x;
    const startY = player.y;
    const angle = Math.atan2(aim.y - player.y, aim.x - player.x);
    const distance = Math.hypot(aim.x - player.x, aim.y - player.y);
    const stop = Math.min(36, distance);
    movePlayerToward(aim.x - Math.cos(angle) * stop, aim.y - Math.sin(angle) * stop, skill.dash_range || 460);
    bandEnhancedCharges = Math.max(0, bandEnhancedCharges - 1);
    if (bandEnhancedCharges === 0)
        bandChordSkill = undefined;
    basicAttackTimer = getBasicAttackCooldown();
    bandAttackToken += 1;
    const radius = skill.smash_radius || 150;
    const damage = Math.round((skill.smash_damage || 48) + playerState.equipmentAttackBonus);
    const stun = skill.smash_stun || 1;
    skillVisuals.push({
        type: "beam", x: startX, y: startY, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.3, color: "#ffe45c",
    });
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: 0, targetY: 0,
        age: 0, duration: 0.42, color: "#ff5c7c", radius,
    });
    let killed = false;
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || enemy.tornadoInvulnerable)
            return;
        if (Math.hypot(enemy.x - player.x, enemy.y - player.y) > radius)
            return;
        const before = enemy.hp;
        enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, stun);
        hitEnemy(enemy, damage);
        if (before > 0 && enemy.hp <= 0)
            killed = true;
    });
    if (remoteTarget)
        queuePvpAttack("basic", nearbyPvpTargets(player.x, player.y, radius));
    if (killed && (skill.smash_kill_refund || 0) > 0) {
        bandEnhancedCharges += skill.smash_kill_refund || 1;
        bandChordSkill = skill;
        addFloatingText(player.x, player.y - 54, t("skill.band_smash_refund"), "#ffe45c");
    }
    playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + 5);
    showToast(t("float.band_smash"), "warning");
    onPlayerBasicAttack();
    updateHud();
    return true;
}
/** 乐队少女普攻：≤3 敌挥电吉他扇形，>3 敌改为弹奏范围伤害。 */
function basicAttackBand(target, remoteTarget) {
    basicAttackTimer = getBasicAttackCooldown();
    bandAttackToken += 1;
    const range = getPlayerAttackRange();
    const inRange = enemies.filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon && distanceTo(enemy.x, enemy.y) <= range);
    const damage = heroCombat.basic_damage + playerState.equipmentAttackBonus;
    if (remoteTarget && (!target || distanceTo(remoteTarget.x, remoteTarget.y) < distanceTo(target.x, target.y))) {
        queuePvpAttack("basic", [remoteTarget]);
        bandRegisterHit();
        skillVisuals.push({
            type: "slash", x: player.x, y: player.y, targetX: remoteTarget.x, targetY: remoteTarget.y,
            age: 0, duration: 0.24, color: heroColors.main, radius: range,
        });
        playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + 5);
        onPlayerBasicAttack();
        updateHud();
        return true;
    }
    if (!target)
        return false;
    const chordMode = inRange.length > (heroPassive.chord_enemy_threshold ?? 3);
    if (!chordMode) {
        const aimAngle = Math.atan2(target.y - player.y, target.x - player.x);
        const halfAngle = (heroPassive.swing_angle_deg ?? 120) * Math.PI / 360;
        skillVisuals.push({
            type: "slash", x: player.x, y: player.y, targetX: target.x, targetY: target.y,
            age: 0, duration: 0.24, color: heroColors.main, radius: range, angle: aimAngle,
        });
        inRange.forEach((enemy) => {
            let diff = Math.atan2(enemy.y - player.y, enemy.x - player.x) - aimAngle;
            diff = Math.atan2(Math.sin(diff), Math.cos(diff));
            if (Math.abs(diff) <= halfAngle)
                hitEnemy(enemy, damage);
        });
        showToast(t("basic.band_swing"));
    }
    else {
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.3, color: "#ff8fa3", radius: range,
        });
        inRange.forEach((enemy) => hitEnemy(enemy, damage));
        showToast(t("basic.band_chord_play"), "warning");
    }
    playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + 5);
    onPlayerBasicAttack();
    updateHud();
    return true;
}
/** 每帧推进光暗双生的持续效果；忏悔扩散与感激按 0.5 秒节拍结算。 */
let ldHalfTick = 0;
function advanceLdEffects(dt) {
    if (ldLightChargeTimer > 0) {
        ldLightChargeTimer = Math.max(0, ldLightChargeTimer - dt);
        if (ldLightChargeTimer === 0)
            ldLightCharge = 0;
    }
    if (ldDarkChargeTimer > 0) {
        ldDarkChargeTimer = Math.max(0, ldDarkChargeTimer - dt);
        if (ldDarkChargeTimer === 0)
            ldDarkCharge = 0;
    }
    advanceStarDreams(dt);
    advanceNightPrince(dt);
    advanceCandyBombs(dt);
    advanceCandyFrosts(dt);
    advanceCandySpin(dt);
    advanceCandyLures(dt);
    advanceCandyMarshmallows(dt);
    advanceCandyRapidFire(dt);
    advanceBandEffects(dt);
    advanceLdUltimate(dt);
    ldEffectTimer += dt;
    enemies.forEach((enemy) => {
        if ((enemy.ldBurnTimer || 0) <= 0 || enemy.hp <= 0)
            return;
        enemy.ldBurnTimer = Math.max(0, (enemy.ldBurnTimer || 0) - dt);
        enemy.ldBurnTick = Math.max(0, (enemy.ldBurnTick || 0) - dt);
        if (enemy.ldBurnTick <= 0) {
            enemy.ldBurnTick = 1;
            hitEnemy(enemy, enemy.ldBurnDamage || 4);
            if (Math.random() < 0.05)
                enemy.effects["忏悔"] = 999;
        }
    });
    if (ldEffectTimer < 0.5)
        return;
    ldEffectTimer -= 0.5;
    ldHalfTick += 1;
    if (ldConfessionSpread) {
        enemies.filter((enemy) => enemy.hp > 0 && (enemy.effects["忏悔"] || 0) > 0)
            .forEach((source) => {
            if (Math.random() >= 0.5)
                return;
            const candidates = enemies.filter((other) => other !== source && other.hp > 0 && (other.effects["忏悔"] || 0) <= 0 &&
                Math.hypot(other.x - source.x, other.y - source.y) <= 160);
            if (!candidates.length)
                return;
            const target = candidates[Math.floor(Math.random() * candidates.length)];
            target.effects["忏悔"] = 999;
            addFloatingText(target.x, target.y - 52, t("float.ld_repent"), "#fff2b0");
        });
    }
    if (ldGratitude && ldHalfTick % 2 === 0) {
        const repentant = enemies.filter((enemy) => enemy.hp > 0 && (enemy.effects["忏悔"] || 0) > 0);
        if (repentant.length) {
            const healed = healPlayer(repentant.length * 3);
            if (healed > 0)
                showToast(t("skill.ld_gratitude", { amount: Math.round(healed) }));
        }
    }
}
function launchDualbladeKnives(target, count = 2, damage = heroCombat.basic_damage * 0.55) {
    for (let index = 0; index < count; index += 1) {
        dualbladeProjectiles.push({
            x: player.x, y: player.y, startX: player.x, startY: player.y,
            target, age: 0, duration: Math.max(0.12, distanceTo(target.x, target.y) / 760),
            damage, lane: index === 0 ? -1 : 1,
        });
    }
}
function basicAttackDualblade(target, remoteTarget) {
    basicAttackTimer = getBasicAttackCooldown();
    const targetIsRemote = !!remoteTarget &&
        (!target || distanceTo(remoteTarget.x, remoteTarget.y) < distanceTo(target.x, target.y));
    const enhanced = dualbladeCycloneAttacks > 0;
    const spinning = enhanced || dualbladeNextSpin;
    dualbladeNextSpin = !dualbladeNextSpin;
    if (enhanced)
        dualbladeCycloneAttacks -= 1;
    const damage = heroCombat.basic_damage + playerState.equipmentAttackBonus;
    if (spinning) {
        const radius = enhanced ? 180 : 135;
        if (dualbladeWindTimer <= 0) {
            dualbladeSpin = {
                remaining: enhanced ? 0.62 : 0.48,
                duration: enhanced ? 0.62 : 0.48,
                rotations: enhanced ? 3 : 2,
                radius,
                damage,
                interval: Infinity,
                tickTimer: Infinity,
            };
        }
        enemies.forEach((enemy) => {
            if (enemy.hp > 0 && !enemy.friendlySummon && distanceTo(enemy.x, enemy.y) <= radius) {
                hitEnemy(enemy, damage);
            }
        });
        const pvpTargets = nearbyPvpTargets(player.x, player.y, radius);
        if (targetIsRemote && remoteTarget && !pvpTargets.some((item) => item.player_id === remoteTarget.player_id)) {
            pvpTargets.push(remoteTarget);
        }
        queuePvpAttack("basic", pvpTargets);
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.35, color: "#b9fff4", radius,
        });
    }
    else {
        const shotTarget = targetIsRemote ? undefined : target;
        if (shotTarget)
            launchDualbladeKnives(shotTarget);
        const pvpTargets = targetIsRemote && remoteTarget
            ? [remoteTarget]
            : nearbyPvpTargets(player.x, player.y, getPlayerAttackRange());
        queuePvpAttack("basic", pvpTargets);
    }
    playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + 5);
    onPlayerBasicAttack();
    updateHud();
    return true;
}
function startDualbladeSpin(duration, rotations, radius, damage, interval) {
    dualbladeSpin = { remaining: duration, duration, rotations, radius, damage, interval, tickTimer: 0 };
}
function farthestDualbladeTarget(excluded) {
    const candidates = [
        ...enemies.filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon && !enemy.tornadoInvulnerable),
        ...(friendlyFire ? Array.from(remotePlayers.values()).filter((remote) => remote.hp > 0) : []),
    ].filter((unit) => !Array.from(excluded).some((other) => isRemotePlayer(unit) && isRemotePlayer(other)
        ? unit.player_id === other.player_id
        : unit === other));
    return candidates.sort((left, right) => distanceTo(right.x, right.y) - distanceTo(left.x, left.y))[0];
}
function isRemotePlayer(target) {
    return "player_id" in target;
}
function dualbladeTargetAlive(target) {
    return isRemotePlayer(target)
        ? target.hp > 0 && remotePlayers.has(target.player_id)
        : target.hp > 0 && !target.tornadoInvulnerable;
}
function hitDualbladeTarget(skill, finalDamage = skill.damage) {
    const radius = skill.radius || 120;
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || enemy.friendlySummon || distanceTo(enemy.x, enemy.y) > radius)
            return;
        hitEnemy(enemy, finalDamage, "眩晕", skill.effect_turns);
        enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, skill.effect_turns);
    });
    skillVisuals.push({
        type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.62, color: "#d8fff8", radius,
    });
}
function resolveDualbladeLanding(x, y, fallbackX, fallbackY) {
    const boundedX = Math.max(player.radius + 2, Math.min(map.width - player.radius - 2, x));
    const boundedY = Math.max(player.radius + 2, Math.min(map.height - player.radius - 2, y));
    if (!collides(boundedX, boundedY))
        return { x: boundedX, y: boundedY };
    for (let radius = 20; radius <= 260; radius += 16) {
        for (let step = 0; step < 24; step += 1) {
            const angle = step * Math.PI * 2 / 24;
            const candidateX = Math.max(player.radius + 2, Math.min(map.width - player.radius - 2, boundedX + Math.cos(angle) * radius));
            const candidateY = Math.max(player.radius + 2, Math.min(map.height - player.radius - 2, boundedY + Math.sin(angle) * radius));
            if (!collides(candidateX, candidateY))
                return { x: candidateX, y: candidateY };
        }
    }
    return { x: fallbackX, y: fallbackY };
}
function finishDualbladeCharge() {
    if (!dualbladeCharge)
        return;
    const state = dualbladeCharge;
    const safe = resolveDualbladeLanding(player.x, player.y, state.originX, state.originY);
    player.x = safe.x;
    player.y = safe.y;
    resetPlayerMotion();
    invulnerableTimer = Math.max(invulnerableTimer, 0.24);
    dualbladeCharge = undefined;
    queuePvpAttack("skill", nearbyPvpTargets(player.x, player.y, state.skill.radius || 120), state.skill.id);
    addSkillVisual({
        id: state.skill.id, name: state.skill.name, kind: state.skill.kind,
        target: "self", cost: 0, cooldown: 0, damage: 0, effect: "", effect_turns: 0,
        radius: state.skill.radius,
    });
}
function startDualbladeCharge(skill) {
    const target = farthestDualbladeTarget(new Set());
    if (!target) {
        showToast(t("skill.dualblade_ult_miss", { name: skill.name }), "warning");
        return false;
    }
    resetPlayerMotion();
    dualbladeCharge = {
        skill,
        target,
        originX: player.x,
        originY: player.y,
        remaining: skill.dash_range || 1000,
        travelled: 0,
        speed: Math.min(skill.charge_speed || 620, DUALBLADE_CHARGE_MAX_SPEED),
        elapsed: 0,
        hitTargets: new Set(),
        struckTargets: new Set(),
        strikes: 0,
    };
    invulnerableTimer = Math.max(invulnerableTimer, 0.35);
    return true;
}
function advanceDualbladeCharge(dt) {
    const state = dualbladeCharge;
    if (!state)
        return;
    state.elapsed += dt;
    if (isRemotePlayer(state.target)) {
        state.target = remotePlayers.get(state.target.player_id) || state.target;
    }
    if (!dualbladeTargetAlive(state.target)) {
        state.struckTargets.add(state.target);
        const next = state.strikes < (state.skill.max_targets || 1)
            ? farthestDualbladeTarget(state.struckTargets)
            : undefined;
        if (next)
            state.target = next;
        else {
            finishDualbladeCharge();
            return;
        }
    }
    const dx = state.target.x - player.x;
    const dy = state.target.y - player.y;
    const length = Math.hypot(dx, dy) || 1;
    const oldX = player.x;
    const oldY = player.y;
    const travel = Math.min(state.speed * dt, state.remaining, length);
    player.x = Math.max(player.radius + 2, Math.min(map.width - player.radius - 2, player.x + dx / length * travel));
    player.y = Math.max(player.radius + 2, Math.min(map.height - player.radius - 2, player.y + dy / length * travel));
    const moved = Math.hypot(player.x - oldX, player.y - oldY);
    state.remaining -= moved;
    state.travelled += moved;
    state.speed = Math.min(DUALBLADE_CHARGE_MAX_SPEED, state.speed + Math.max(0, state.skill.charge_acceleration || 360) * dt);
    invulnerableTimer = Math.max(invulnerableTimer, dt + 0.08);
    skillVisuals.push({
        type: "trail", x: oldX, y: oldY, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.18, color: "#9ffff1", radius: 34,
    });
    const pathDamage = Math.max(1, Math.round(state.skill.damage * 0.22));
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || enemy.friendlySummon || state.hitTargets.has(enemy))
            return;
        if (distanceToSegment(enemy.x, enemy.y, oldX, oldY, player.x, player.y) > player.radius + 32)
            return;
        state.hitTargets.add(enemy);
        hitEnemy(enemy, pathDamage);
    });
    if ((skillProgress.get(state.skill.id)?.tier || 1) >= 3) {
        const pullRadius = state.skill.pull_radius || 240;
        enemies.forEach((enemy) => {
            if (enemy.hp <= 0 || enemy.friendlySummon || distanceTo(enemy.x, enemy.y) > pullRadius)
                return;
            const pullX = player.x - enemy.x;
            const pullY = player.y - enemy.y;
            const pullLength = Math.hypot(pullX, pullY) || 1;
            const pullStep = Math.min(Math.max(0, pullLength - 42), 520 * dt);
            const nextX = Math.max(ENEMY_PATH_RADIUS, Math.min(map.width - ENEMY_PATH_RADIUS, enemy.x + pullX / pullLength * pullStep));
            const nextY = Math.max(ENEMY_PATH_RADIUS, Math.min(map.height - ENEMY_PATH_RADIUS, enemy.y + pullY / pullLength * pullStep));
            // 不再直接穿越建筑：目标位置被挡就这一帧不拉，避免把敌人塞进移动死角和墙体内部
            if (!isEnemyPositionBlocked(nextX, nextY)) {
                enemy.x = nextX;
                enemy.y = nextY;
            }
            enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, 0.25);
            if (state.skill.pull_damage)
                hitEnemy(enemy, state.skill.pull_damage * dt);
        });
    }
    const targetReached = distanceTo(state.target.x, state.target.y) <= player.radius + 34;
    if (targetReached || state.remaining <= 0 || state.elapsed >= 6) {
        if (targetReached) {
            hitDualbladeTarget(state.skill, state.skill.damage);
            state.struckTargets.add(state.target);
            state.strikes += 1;
        }
        if (state.elapsed >= 6) {
            finishDualbladeCharge();
            return;
        }
        const next = state.strikes < (state.skill.max_targets || 1)
            ? farthestDualbladeTarget(state.struckTargets)
            : undefined;
        if (next) {
            state.target = next;
            state.remaining = state.skill.dash_range || 1000;
            state.hitTargets.clear();
        }
        else {
            finishDualbladeCharge();
        }
    }
}
function castDualbladeRush(skill) {
    const baseDistance = skill.dash_range || 310;
    const rushCount = skill.rush_count || 1;
    let totalDistance = 0;
    const allVictims = new Set();
    const pvpVictims = new Set();
    for (let segment = 0; segment < rushCount; segment += 1) {
        const direction = segment === 1 ? -1 : 1;
        const distance = segment === rushCount - 1 && rushCount > 1
            ? skill.final_range || baseDistance
            : baseDistance;
        const startX = player.x;
        const startY = player.y;
        const travelled = movePlayerToward(startX + facing.x * distance * direction, startY + facing.y * distance * direction, distance);
        totalDistance += travelled;
        skillVisuals.push({
            type: "beam", x: startX, y: startY, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.32, color: "#9ffff1",
        });
        const victims = enemies.filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon &&
            distanceToSegment(enemy.x, enemy.y, startX, startY, player.x, player.y) <= (skill.radius || 110));
        if (friendlyFire) {
            Array.from(remotePlayers.values()).forEach((remote) => {
                if (remote.hp > 0 &&
                    distanceToSegment(remote.x, remote.y, startX, startY, player.x, player.y) <= (skill.radius || 110)) {
                    pvpVictims.add(remote);
                }
            });
        }
        victims.forEach((enemy, index) => {
            allVictims.add(enemy);
            // 换位到玩家身侧时先确认落点可行走：旧实现无条件写坐标，会把敌人塞进建筑里
            const nextX = Math.max(ENEMY_PATH_RADIUS, Math.min(map.width - ENEMY_PATH_RADIUS, player.x - facing.x * 32 + (index % 3 - 1) * 18));
            const nextY = Math.max(ENEMY_PATH_RADIUS, Math.min(map.height - ENEMY_PATH_RADIUS, player.y - facing.y * 32 + (Math.floor(index / 3) - 1) * 18));
            if (!isEnemyPositionBlocked(nextX, nextY)) {
                enemy.x = nextX;
                enemy.y = nextY;
            }
            hitEnemy(enemy, skill.damage, skill.stun_turns ? "眩晕" : "", skill.stun_turns || 0);
            knockbackEnemyInDirection(enemy, skill.knockback || 170, facing.x * direction, facing.y * direction);
        });
    }
    skillVisuals.push({
        type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.58, color: "#d8fff8", radius: skill.radius || 110,
    });
    queuePvpAttack("skill", Array.from(pvpVictims), skill.id);
    showToast(t("skill.dualblade_rush", {
        hits: allVictims.size + pvpVictims.size,
        distance: Math.round(totalDistance),
    }));
}
function startDualbladeWind(skill) {
    const duration = skill.wind_duration || 5;
    dualbladeWindTimer = duration;
    startDualbladeSpin(duration, duration * 10, skill.radius || 145, skill.damage, skill.spin_interval || 0.1);
    dualbladeShadows.length = 0;
    for (let index = 0; index < (skill.shadow_count || 0); index += 1) {
        const angle = Math.PI * 2 * index / Math.max(1, skill.shadow_count || 1);
        dualbladeShadows.push({
            x: player.x + Math.cos(angle) * 42,
            y: player.y + Math.sin(angle) * 42,
            remaining: duration,
            attackTimer: 0.3,
            angle,
        });
    }
    addSkillVisual(skill);
    showToast(t("skill.dualblade_wind", { seconds: duration }));
}
function throwDualbladeSkillCardKnives() {
    if (!dualbladeArrow || heroPassive.id !== "dualblade_fast")
        return;
    const targets = enemies
        .filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon)
        .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y))
        .slice(0, 3);
    targets.forEach((enemy) => launchDualbladeKnives(enemy, 2, Math.max(1, heroCombat.basic_damage * 0.4)));
}
function advanceDualbladeEffects(dt) {
    dualbladeFastTimer = Math.max(0, dualbladeFastTimer - dt);
    dualbladeWindTimer = Math.max(0, dualbladeWindTimer - dt);
    dualbladeProjectiles.forEach((projectile) => {
        projectile.age += dt;
        const progress = Math.min(1, projectile.age / projectile.duration);
        projectile.x = projectile.startX + (projectile.target.x - projectile.startX) * progress;
        projectile.y = projectile.startY + (projectile.target.y - projectile.startY) * progress;
        if (progress >= 1) {
            if (projectile.target.hp > 0)
                hitEnemy(projectile.target, projectile.damage);
            skillVisuals.push({
                type: "impact", x: projectile.x, y: projectile.y, targetX: projectile.x, targetY: projectile.y,
                age: 0, duration: 0.22, color: "#9ffff1", radius: 24,
            });
        }
    });
    for (let index = dualbladeProjectiles.length - 1; index >= 0; index -= 1) {
        if (dualbladeProjectiles[index].age >= dualbladeProjectiles[index].duration)
            dualbladeProjectiles.splice(index, 1);
    }
    if (dualbladeSpin) {
        dualbladeSpin.remaining = Math.max(0, dualbladeSpin.remaining - dt);
        dualbladeSpin.tickTimer -= dt;
        while (dualbladeSpin.tickTimer <= 0 && dualbladeWindTimer > 0) {
            dualbladeSpin.tickTimer += dualbladeSpin.interval;
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && !enemy.friendlySummon && distanceTo(enemy.x, enemy.y) <= dualbladeSpin.radius) {
                    hitEnemy(enemy, dualbladeSpin.damage);
                }
            });
        }
        if (dualbladeSpin.remaining <= 0)
            dualbladeSpin = undefined;
    }
    dualbladeShadows.forEach((shadow) => {
        shadow.remaining = Math.max(0, shadow.remaining - dt);
        shadow.attackTimer = Math.max(0, shadow.attackTimer - dt);
        const target = enemies
            .filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon)
            .sort((left, right) => Math.hypot(left.x - shadow.x, left.y - shadow.y) -
            Math.hypot(right.x - shadow.x, right.y - shadow.y))[0];
        if (!target)
            return;
        const dx = target.x - shadow.x;
        const dy = target.y - shadow.y;
        const length = Math.hypot(dx, dy) || 1;
        shadow.angle = Math.atan2(dy, dx);
        if (length > 32) {
            const nextX = shadow.x + dx / length * Math.min(length - 28, 270 * dt);
            const nextY = shadow.y + dy / length * Math.min(length - 28, 270 * dt);
            if (!isEnemyPositionBlocked(nextX, nextY, 15)) {
                shadow.x = nextX;
                shadow.y = nextY;
            }
        }
        else if (shadow.attackTimer <= 0) {
            shadow.attackTimer = 0.45;
            hitEnemy(target, config.skills.find((item) => item.action === "dualblade_wind")?.shadow_damage || 8);
        }
    });
    for (let index = dualbladeShadows.length - 1; index >= 0; index -= 1) {
        if (dualbladeShadows[index].remaining <= 0 || dualbladeWindTimer <= 0)
            dualbladeShadows.splice(index, 1);
    }
    if (dualbladeSoulBlades > 0) {
        dualbladeSoulTimer -= dt;
        if (dualbladeSoulTimer <= 0) {
            dualbladeSoulTimer = 0.35;
            const radius = 56;
            enemies.forEach((enemy) => {
                if (enemy.hp <= 0 || enemy.friendlySummon || distanceTo(enemy.x, enemy.y) > radius + 24)
                    return;
                const angle = Math.atan2(enemy.y - player.y, enemy.x - player.x);
                const rotation = performance.now() / 1000 * 2.4;
                const relativeAngle = (angle - rotation + Math.PI * 2) % (Math.PI * 2);
                const bladeAngle = rotation + Math.round(relativeAngle *
                    dualbladeSoulBlades / (Math.PI * 2)) * Math.PI * 2 / dualbladeSoulBlades;
                const bladeX = player.x + Math.cos(bladeAngle) * radius;
                const bladeY = player.y + Math.sin(bladeAngle) * radius;
                if (Math.hypot(enemy.x - bladeX, enemy.y - bladeY) <= 28)
                    hitEnemy(enemy, 4);
            });
        }
    }
    advanceDualbladeCharge(dt);
    advanceItDash(dt);
    advanceSuperThrow(dt);
    advanceItTakeoff(dt);
    updatePaybackShards(dt);
}
// ==================== IT老师 ====================
function itStackSkill() {
    return config.skills.find((skill) => skill.action === "it_stack");
}
/** 超反击一次能抓几个：读二技能的 grab_max（2 阶 patch 到 3），被动字段兜底。 */
function itGrabLimit() {
    return (itStackSkill()?.grab_max || heroPassive.grab_max || 1) + (itSuperCounter ? 2 : 0);
}
/** 添加碎片：超上限淘汰最旧；累计每满 shards_per_stack 折 1 层超反击。 */
function addPaybackShard(x, y) {
    paybackShards.push({ x, y, remaining: heroPassive.shard_lifetime || 30 });
    if (paybackShards.length > (heroPassive.shard_max || 24))
        paybackShards.shift();
    paybackShardTotal += 1;
    const perStack = heroPassive.shards_per_stack || 5;
    if (paybackShardTotal % perStack === 0)
        addSuperCounterStack(1);
}
function addSuperCounterStack(count) {
    const before = superCounterStacks;
    superCounterStacks = Math.min(heroPassive.stack_max || 9, superCounterStacks + count);
    if (superCounterStacks > before) {
        addFloatingText(player.x, player.y - 46, t("float.it_stack_gain", { stacks: superCounterStacks }), "#f7b32b");
    }
}
function updatePaybackShards(dt) {
    for (let index = paybackShards.length - 1; index >= 0; index -= 1) {
        paybackShards[index].remaining -= dt;
        if (paybackShards[index].remaining <= 0)
            paybackShards.splice(index, 1);
    }
}
function farthestPaybackShard() {
    return paybackShards
        .slice()
        .sort((left, right) => distanceTo(right.x, right.y) - distanceTo(left.x, left.y))[0];
}
/** 礼尚往来：反弹 200% + 原地碎片 + 触发超反击抓投。 */
function triggerItPayback(reducedDamage, attacker) {
    addPaybackShard(player.x, player.y);
    let attackerKilled = false;
    if (attacker && attacker.hp > 0) {
        const returned = Math.max(1, Math.round(reducedDamage * (itGratitude ? 5 : (heroPassive.payback_ratio || 2))));
        hitEnemy(attacker, returned);
        addFloatingText(attacker.x, attacker.y - 40, t("float.it_payback", { damage: returned }), "#f7b32b");
        attackerKilled = attacker.hp <= 0;
    }
    if (superCounterStacks > 0 && startSuperThrow()) {
        // 反击直接把攻击者打死 = 这次报仇已经完成，不消耗层数。
        if (!attackerKilled)
            superCounterStacks -= 1;
    }
}
/** 超反击：无敌跳起抓起最近敌人，1 秒后摔向地面。返回是否成功发起。 */
function startSuperThrow() {
    if (superThrow)
        return false;
    const grabbed = enemies
        .filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon)
        .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y))
        .slice(0, itGrabLimit());
    if (!grabbed.length)
        return false;
    const lift = heroPassive.throw_lift || 1;
    const fall = heroPassive.throw_fall || 0.45;
    grabbed.forEach((enemy) => {
        enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, lift + fall + 0.3);
    });
    superThrow = { grabbed, remaining: lift, fallRemaining: fall, killerRefunded: false };
    invulnerableTimer = Math.max(invulnerableTimer, lift + fall + 0.25);
    addFloatingText(player.x, player.y - 54, t("float.it_super_throw"), "#ff8a3d");
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.5, color: "#ff8a3d", radius: 140,
    });
    return true;
}
function advanceSuperThrow(dt) {
    const state = superThrow;
    if (!state)
        return;
    invulnerableTimer = Math.max(invulnerableTimer, 0.1);
    const grabbedAlive = state.grabbed.filter((enemy) => enemy.hp > 0);
    if (state.remaining > 0) {
        // 举起阶段：敌人悬在玩家头顶，方向键照常控制玩家 = 控制落点。
        state.remaining = Math.max(0, state.remaining - dt);
        grabbedAlive.forEach((enemy, index) => {
            const nextX = Math.max(ENEMY_PATH_RADIUS, Math.min(map.width - ENEMY_PATH_RADIUS, player.x + Math.cos(index * 2.1 + performance.now() / 300) * 26));
            const nextY = Math.max(ENEMY_PATH_RADIUS, Math.min(map.height - ENEMY_PATH_RADIUS, player.y - 58 + Math.sin(index * 2.1 + performance.now() / 300) * 8));
            if (!isEnemyPositionBlocked(nextX, nextY)) {
                enemy.x = nextX;
                enemy.y = nextY;
            }
        });
        return;
    }
    state.fallRemaining -= dt;
    grabbedAlive.forEach((enemy) => {
        const nextX = Math.max(ENEMY_PATH_RADIUS, Math.min(map.width - ENEMY_PATH_RADIUS, player.x + (enemy.x - player.x) * 0.6));
        const nextY = Math.max(ENEMY_PATH_RADIUS, Math.min(map.height - ENEMY_PATH_RADIUS, player.y + Math.max(0, enemy.y - player.y) + 240 * dt));
        if (!isEnemyPositionBlocked(nextX, nextY)) {
            enemy.x = nextX;
            enemy.y = nextY;
        }
    });
    if (state.fallRemaining > 0)
        return;
    const skill = itStackSkill();
    const areaRadius = (skill?.radius && skill.radius > 0 ? skill.radius : 0) || heroPassive.throw_area_radius || 180;
    const areaDamage = (heroPassive.throw_area_damage || 12) * (itFlyAway ? 2 : 1);
    const areaStun = heroPassive.throw_area_stun || 1.2;
    const grabDamage = (heroPassive.throw_grab_damage || 42) * (itSuperCounter ? 2 : 1);
    skillVisuals.push({
        type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.45, color: "#ff8a3d", radius: areaRadius,
    });
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.35, color: "#f7b32b", radius: areaRadius + 40,
    });
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || enemy.friendlySummon)
            return;
        if (Math.hypot(enemy.x - player.x, enemy.y - player.y) > areaRadius)
            return;
        hitEnemy(enemy, areaDamage, "眩晕", areaStun);
        if (itFlyAway && enemy.hp > 0)
            knockbackEnemy(enemy, 150);
    });
    state.grabbed.forEach((enemy) => {
        if (enemy.hp <= 0)
            return;
        hitEnemy(enemy, grabDamage, "眩晕", areaStun);
        addFloatingText(enemy.x, enemy.y - 46, t("float.it_super_throw"), "#ff8a3d");
    });
    superThrow = undefined;
    invulnerableTimer = Math.max(invulnerableTimer, 0.2);
}
/** 不可接触：无敌飞向最远碎片（无视建筑）。起飞时锁定并消耗那块碎片。 */
function startItDash(skill) {
    const shard = farthestPaybackShard();
    if (!shard)
        return false;
    const index = paybackShards.indexOf(shard);
    if (index >= 0)
        paybackShards.splice(index, 1);
    resetPlayerMotion();
    itDash = {
        skill,
        originX: player.x,
        originY: player.y,
        shardX: shard.x,
        shardY: shard.y,
        targetX: shard.x,
        targetY: shard.y,
        leg: 0,
        blastsLeft: skill.blast_count || 1,
        flyTimer: 0,
    };
    invulnerableTimer = Math.max(invulnerableTimer, 0.3);
    return true;
}
function advanceItDash(dt) {
    const state = itDash;
    if (!state)
        return;
    invulnerableTimer = Math.max(invulnerableTimer, dt + 0.08);
    const speed = state.skill.fly_speed || 900;
    const dx = state.targetX - player.x;
    const dy = state.targetY - player.y;
    const length = Math.hypot(dx, dy) || 1;
    const step = Math.min(speed * dt, length);
    const oldX = player.x;
    const oldY = player.y;
    player.x = Math.max(player.radius + 2, Math.min(map.width - player.radius - 2, player.x + dx / length * step));
    player.y = Math.max(player.radius + 2, Math.min(map.height - player.radius - 2, player.y + dy / length * step));
    skillVisuals.push({
        type: "trail", x: oldX, y: oldY, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.2, color: "#f7b32b", radius: 30,
    });
    // 2阶：飞行途中持续灼伤附近敌人。
    const flyDamage = state.skill.fly_damage || 0;
    if (flyDamage > 0) {
        state.flyTimer -= dt;
        if (state.flyTimer <= 0) {
            state.flyTimer = state.skill.fly_interval || 0.25;
            const burnRadius = (state.skill.radius || 170) * 0.8;
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && !enemy.friendlySummon && distanceTo(enemy.x, enemy.y) <= burnRadius) {
                    hitEnemy(enemy, flyDamage);
                }
            });
        }
    }
    if (length <= 1 || step >= length)
        itDashExplode(state);
}
function itDashExplode(state) {
    const skill = state.skill;
    const radius = skill.radius || 170;
    skillVisuals.push({
        type: "impact", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.5, color: "#ff8a3d", radius: radius,
    });
    skillVisuals.push({
        type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
        age: 0, duration: 0.4, color: "#f7b32b", radius: radius + 50,
    });
    enemies.forEach((enemy) => {
        if (enemy.hp <= 0 || enemy.friendlySummon || distanceTo(enemy.x, enemy.y) > radius)
            return;
        hitEnemy(enemy, skill.damage);
        if (skill.knockback)
            knockbackEnemy(enemy, skill.knockback);
    });
    state.blastsLeft -= 1;
    if (state.blastsLeft > 0) {
        // 3阶往返：奇数次爆完飞回出发点，偶数次爆完飞回碎片位置。
        const done = (skill.blast_count || 1) - state.blastsLeft;
        if (done % 2 === 1) {
            state.targetX = state.originX;
            state.targetY = state.originY;
        }
        else {
            state.targetX = state.shardX;
            state.targetY = state.shardY;
        }
    }
    else {
        itDash = undefined;
        resetPlayerMotion();
        invulnerableTimer = Math.max(invulnerableTimer, 0.2);
        // 飞行终点回血：一次施法只结算一次，三阶三爆不会变成三倍回血。
        const healRatio = skill.heal_ratio || 0;
        if (healRatio > 0 && playerState.hp < playerState.maxHp) {
            healPlayer(playerState.maxHp * healRatio);
        }
    }
}
/** 起飞！：无敌悬空灼烧；3阶降落后随机空地落碎片。 */
function startItTakeoff(skill) {
    itTakeoff = { skill, remaining: skill.burn_duration || 5, tickTimer: 0 };
    addFloatingText(player.x, player.y - 54, t("float.it_takeoff"), "#f7b32b");
    addSkillVisual(skill);
}
function advanceItTakeoff(dt) {
    const state = itTakeoff;
    if (!state)
        return;
    invulnerableTimer = Math.max(invulnerableTimer, dt + 0.1);
    state.remaining -= dt;
    state.tickTimer -= dt;
    if (state.tickTimer <= 0) {
        state.tickTimer = state.skill.burn_interval || 0.5;
        const radius = state.skill.radius || 170;
        const damage = state.skill.damage || 16;
        enemies.forEach((enemy) => {
            if (enemy.hp > 0 && !enemy.friendlySummon && distanceTo(enemy.x, enemy.y) <= radius) {
                const beforeHp = enemy.hp;
                hitEnemy(enemy, damage);
                if (itTailwind && beforeHp > 0 && enemy.hp <= 0)
                    itTailwindKills += 1;
            }
        });
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.3, color: "#f7b32b", radius: radius,
        });
    }
    if (state.remaining <= 0) {
        const landShards = state.skill.land_shards || 0;
        const repeat = itTailwind && itTailwindKills > 3 && itTailwindFlights < 2;
        itTakeoff = undefined;
        invulnerableTimer = Math.max(invulnerableTimer, 0.2);
        for (let index = 0; index < landShards; index += 1) {
            const point = findRandomOpenPoint();
            if (point)
                addPaybackShard(point.x, point.y);
        }
        if (landShards > 0) {
            showToast(t("skill.it_landing_shards", { count: landShards }));
        }
        if (repeat) {
            itTailwindFlights += 1;
            itTailwindKills = 0;
            startItTakeoff(state.skill);
        }
        else {
            itTailwindFlights = 0;
            itTailwindKills = 0;
        }
    }
}
/** 随机找一块非建筑空地（大招 3 阶落碎片用）。 */
function findRandomOpenPoint() {
    for (let attempt = 0; attempt < 40; attempt += 1) {
        const x = 60 + Math.random() * (map.width - 120);
        const y = 60 + Math.random() * (map.height - 120);
        if (!collides(x, y))
            return { x, y };
    }
    return undefined;
}
/* ==================== 击败技 ==================== */
function finisherHudElement() {
    return document.getElementById("finisher-hud");
}
function refreshFinisherHud() {
    const hud = finisherHudElement();
    if (!hud)
        return;
    const label = hud.querySelector("[data-finisher-label]");
    const cd = hud.querySelector(".finisher-hud-cd");
    const labels = config.finisherLabels;
    if (label)
        label.textContent = finisherCooldown > 0
            ? (labels?.cd || "击败技冷却 {s}s").replace("{s}", String(Math.ceil(finisherCooldown)))
            : (labels?.ready || "击败技就绪 · 按 Z");
    if (cd)
        cd.style.setProperty("--cd", String(Math.min(1, finisherCooldown / (finisherConfig?.cooldown || 1))));
    hud.classList.toggle("cooling", finisherCooldown > 0);
    hud.dataset.ready = String(!hud.disabled && finisherReady());
    hud.hidden = false;
}
/** 击败技是否可用：携带了、没结束、没暂停、不在冷却。 */
function finisherReady() {
    return !!finisherConfig && !runEnded && !skillIsPaused() && finisherCooldown <= 0;
}
function triggerFinisher() {
    if (!finisherConfig || runEnded || skillIsPaused())
        return false;
    if (finisherCooldown > 0) {
        showToast((config.finisherLabels?.cd || "击败技冷却 {s}s").replace("{s}", String(Math.ceil(finisherCooldown))), "warning");
        return false;
    }
    finisherCooldown = finisherConfig.cooldown;
    const call = config.finisherLabels?.call || "";
    addFloatingText(player.x, player.y - 70, call, "#ffd45c");
    const id = config.finisherId || "";
    if (id === "anesthetic") {
        const stun = finisherConfig.stun || 5;
        enemies.forEach((enemy) => {
            if (enemy.hp > 0 && !enemy.friendlySummon) {
                enemy.effects["眩晕"] = Math.max(enemy.effects["眩晕"] || 0, stun);
                skillVisuals.push({
                    type: "ring", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
                    age: 0, duration: 0.5, color: "#8be9ff", radius: 46,
                });
            }
        });
    }
    else if (id === "adrenaline") {
        adrenalineRemaining = finisherConfig.duration || 5;
        adrenalineBank = 0;
    }
    else if (id === "sweep") {
        const radius = finisherConfig.radius || 460;
        const ratio = finisherConfig.lost_hp_ratio || 0.2;
        let killed = false;
        skillVisuals.push({
            type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.6, color: "#ff8a5b", radius,
        });
        enemies.slice().forEach((enemy) => {
            if (enemy.hp <= 0 || enemy.tornadoInvulnerable || enemy.friendlySummon)
                return;
            if (Math.hypot(enemy.x - player.x, enemy.y - player.y) > radius)
                return;
            const lost = enemy.maxHp - enemy.hp;
            if (lost <= 0)
                return;
            const before = enemy.hp;
            damageEnemyByNpc(enemy, Math.max(1, Math.round(lost * ratio)), "npc");
            if (enemy.hp <= 0 && before > 0)
                killed = true;
        });
        if (killed && finisherConfig.reset_on_kill) {
            finisherCooldown = 0;
            addFloatingText(player.x, player.y - 90, t("float.finisher_reset"), "#7dff9b");
        }
    }
    refreshFinisherHud();
    return true;
}
/** 肾上腺素延迟结算：期间把玩家造成的伤害记账，结束时一次性打给全场。 */
function bankAdrenalineDamage(damage) {
    if (adrenalineRemaining > 0 && damage > 0)
        adrenalineBank += damage;
}
function advanceFinisher(dt) {
    if (finisherCooldown > 0)
        finisherCooldown = Math.max(0, finisherCooldown - dt);
    if (adrenalineRemaining > 0) {
        adrenalineRemaining = Math.max(0, adrenalineRemaining - dt);
        if (adrenalineRemaining <= 0 && adrenalineBank > 0) {
            const burst = Math.max(1, Math.round(adrenalineBank * (finisherConfig?.settle_ratio ?? 1)));
            adrenalineBank = 0;
            skillVisuals.push({
                type: "ring", x: player.x, y: player.y, targetX: player.x, targetY: player.y,
                age: 0, duration: 0.7, color: "#ffe066", radius: 320,
            });
            enemies.filter((enemy) => enemy.hp > 0 && !enemy.tornadoInvulnerable).forEach((enemy) => {
                damageEnemyByNpc(enemy, burst, "npc");
            });
            addFloatingText(player.x, player.y - 80, t("float.finisher_settle", { damage: burst }), "#ffe066");
        }
    }
    refreshFinisherHud();
}
function adrenalineDamageMultiplier() {
    return adrenalineRemaining > 0 ? (finisherConfig?.damage_mult || 1) : 1;
}
function adrenalineAttackSpeedMultiplier() {
    return adrenalineRemaining > 0 ? (finisherConfig?.attack_speed_mult || 1) : 1;
}
function adrenalineMoveSpeedMultiplier() {
    return adrenalineRemaining > 0 ? (finisherConfig?.move_speed_mult || 1) : 1;
}
function castSkill(index) {
    if (skillIsPaused())
        return;
    if (playerActionsLocked()) {
        showControlBlocked("技能施放");
        return;
    }
    if (afterimageDash) {
        showToast("残影折返尚未结束，暂时无法施放其他技能。", "warning");
        return;
    }
    if (jianghuDash) {
        showToast(t("skill.jianghu_busy"), "warning");
        return;
    }
    if (skaterFlight) {
        showToast("滑板能飞期间无法使用其他技能，按空格起跳砸地。", "warning");
        return;
    }
    if (itDash) {
        showToast(t("skill.it_dash_busy"), "warning");
        return;
    }
    if (superThrow) {
        showToast(t("skill.it_throw_busy"), "warning");
        return;
    }
    const skill = config.skills[index];
    const button = skillButtons[index];
    if (!skill || !button) {
        showToast("技能配置缺失，请检查英雄技能数据。", "warning");
        return;
    }
    if (hasPlayerEffect("禁锢") && skill.action === "tech_afterimage") {
        showControlBlocked(skill.name);
        return;
    }
    const remaining = trainingInfiniteCooldown ? 0 : (skillCooldowns.get(skill.id) || 0);
    // 无限能源：大招可连续释放 3 次，期间无视冷却；第 2/3 次反向释放。
    const techFreeUltimate = skill.action === "tech_overdrive" && techUltimateCasts < techUltimateCharges;
    if (remaining > 0 && !techFreeUltimate) {
        showToast(t("skill.cooling", { name: skill.name, seconds: remaining.toFixed(1) }), "warning");
        return;
    }
    if (playerState.energy < skill.cost) {
        showToast(t("skill.no_energy", { name: skill.name, cost: skill.cost }), "warning");
        return;
    }
    if (skill.action === "grapple_hook" && grappleOnRooftop && grappleHookHit(skill)?.kind !== "building") {
        showToast(t("skill.grapple_hook_rooftop_miss"), "warning");
        return;
    }
    if (skill.action === "dualblade_ult" && !farthestDualbladeTarget(new Set())) {
        showToast(t("skill.dualblade_ult_miss", { name: skill.name }), "warning");
        return;
    }
    if (skill.action === "it_dash" && !farthestPaybackShard()) {
        showToast(t("skill.it_dash_miss", { name: skill.name }), "warning");
        return;
    }
    let target;
    if (skill.target === "enemy") {
        target = nearestEnemy(skill.cast_range || 340);
        if (!target) {
            const remote = remotePlayersInRange(skill.cast_range || 340)
                .sort((a, b) => Math.hypot(player.x - a.x, player.y - a.y) - Math.hypot(player.x - b.x, player.y - b.y))[0];
            if (remote) {
                target = {
                    x: remote.x,
                    y: remote.y,
                    hp: remote.hp,
                    maxHp: remote.max_hp,
                    attackTimer: 0,
                    attack: 0,
                    speed: 0,
                    kind: "grunt",
                    poisonDamage: 0,
                    poisonTimer: 0,
                    effects: {},
                    experienceAwarded: false,
                };
            }
        }
        if (!target) {
            const alive = enemies.some((enemy) => enemy.hp > 0);
            showToast(alive ? `${skill.name} 施放失败：范围内没有敌人（最大距离 ${skill.cast_range || 340}）。` : "这一波没有存活敌人，等待下一波出现。", "warning");
            return;
        }
    }
    playerState.energy -= skill.cost;
    bandAttackToken += 1;
    triggerSkillMotion(target);
    ldChargeFromSkill(skill);
    triggerHeroSpeech("skill");
    const cooldown = calculateSkillCooldown(skill);
    skillCooldowns.set(skill.id, cooldown);
    if (techFreeUltimate) {
        techUltimateCasts += 1;
        if (techUltimateCasts > 1) {
            facing.x *= -1;
            facing.y *= -1;
        }
        // 第三次用完后正常进入冷却，避免无限连发第四次。
        if (techUltimateCasts < techUltimateCharges)
            skillCooldowns.set(skill.id, 0);
    }
    // 第一次二技能在施法点留下幻影；之后幻影始终留在原地。
    if (techHologramActive && !techHologram && skill.action === "tech_afterimage") {
        techHologram = { x: player.x, y: player.y };
    }
    if (techHologramActive)
        castTechHologramEcho(skill);
    if (skill.action === "dualblade_wind") {
        queuePvpAttack("skill", nearbyPvpTargets(player.x, player.y, skill.radius || 145), skill.id);
    }
    else if (skill.action !== "tech_afterimage" && skill.action !== "dualblade_ult") {
        queuePvpAttack("skill", [], skill.id);
    }
    if (skill.action === "moss_barkskin") {
        statusEffects["荆棘护甲"] = skill.effect_turns;
        addSkillVisual(skill);
        showToast(t("skill.moss_barkskin", { reduction: Math.round((1 - playerState.thornDamageMultiplier) * 100) }));
    }
    else if (skill.action === "tech_tablets") {
        // 超频协议：每层多发射 1 块击退平板
        const stacks = techStacks();
        startTabletVolley(skill, (heroPassive.tech_burst?.extra_tablets || 0) * stacks, stacks > 0 ? 46 : 0);
    }
    else if (skill.action === "tech_afterimage") {
        // 超频协议：每层多 1 次往返
        startAfterimageDash(skill, (heroPassive.tech_burst?.extra_round_trips || 0) * techStacks());
    }
    else if (skill.action === "volt2_wave") {
        startSoundWave(skill);
    }
    else if (skill.action === "ld_star_dream") {
        startStarDreams(skill);
    }
    else if (skill.action === "ld_night_prince") {
        startNightPrince(skill);
    }
    else if (skill.action === "ld_ultimate") {
        startLdUltimate(skill);
    }
    else if (skill.action === "grapple_hook") {
        castGrappleHook(skill);
    }
    else if (skill.action === "grapple_leap") {
        castGrappleLeap(skill);
    }
    else if (skill.action === "grapple_myriad") {
        castGrappleMyriad(skill);
    }
    else if (skill.action === "dualblade_ult") {
        startDualbladeCharge(skill);
    }
    else if (skill.action === "dualblade_rush") {
        castDualbladeRush(skill);
    }
    else if (skill.action === "dualblade_wind") {
        startDualbladeWind(skill);
    }
    else if (skill.action === "it_takeoff") {
        if (itTailwind && itTailwindFlights === 0) {
            itTailwindKills = 0;
            itTailwindFlights = 0;
        }
        startItTakeoff(skill);
    }
    else if (skill.action === "it_dash") {
        if (!startItDash(skill)) {
            showToast(t("skill.it_dash_miss", { name: skill.name }), "warning");
        }
    }
    else if (skill.action === "it_stack") {
        addSuperCounterStack(skill.stack_gain || 3);
        addSkillVisual(skill);
    }
    else if (skill.action === "candy_ult") {
        castCandyUlt(skill);
    }
    else if (skill.action === "candy_bomb") {
        castCandyBomb(skill);
    }
    else if (skill.action === "candy_lollipop") {
        castCandyLollipop(skill);
    }
    else if (skill.action === "band_ult") {
        castBandUlt(skill);
    }
    else if (skill.action === "band_chord") {
        castBandChord(skill);
    }
    else if (skill.action === "band_show") {
        castBandShow(skill);
    }
    else if (skill.action === "volt2_empower") {
        empoweredAttack = true;
        empoweredCastId = ++attackSequence;
        empoweredCountsAsSkill = (skill.empower_counts_as_skill || 0) > 0;
        empoweredFrenzyTurns = skill.empower_frenzy_turns || 3;
        addSkillVisual(skill);
        addFloatingText(player.x, player.y - 38, t("float.volt2_charge"), "#ff5cf0");
        showToast(t("skill.volt2_empower", { name: skill.name }));
    }
    else if (skill.action === "volt2_discs") {
        startDiscVolley(skill);
    }
    else if (skill.action === "pipa_yangchun") {
        const range = skill.cast_range || 420;
        const targetCount = skill.target_count || 3;
        const victims = enemies
            .filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= range)
            .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y))
            .slice(0, targetCount);
        const pvpVictims = remotePlayersInRange(range)
            .sort((left, right) => distanceTo(left.x, left.y) - distanceTo(right.x, right.y))
            .slice(0, targetCount);
        const rootDuration = skill.effect_turns;
        let damageDealt = 0;
        victims.forEach((enemy) => {
            addSkillVisual(skill, enemy);
            damageDealt += hitEnemy(enemy, skill.damage, "禁锢", rootDuration);
        });
        queuePvpAttack("skill", pvpVictims, skill.id);
        const healed = Math.min(playerState.maxHp - playerState.hp, Math.floor(damageDealt * 0.2));
        if (healed > 0) {
            playerState.hp += healed;
            addFloatingText(player.x, player.y - 42, `+${healed}`, "#9cff65");
            updateHud();
        }
        if (!victims.length && !pvpVictims.length) {
            showToast(t("skill.pipa_yangchun_miss", { name: skill.name, range }), "warning");
        }
        else {
            showToast(t("skill.pipa_yangchun", { name: skill.name, hits: victims.length + pvpVictims.length, seconds: rootDuration, healed }));
        }
    }
    else if (skill.action === "pipa_shimian") {
        // 弦音不绝：叠加的额外小兵数与技能升阶后的数量相加
        const spawned = spawnPipaMinions(passiveState.minionBonus);
        addSkillVisual(skill);
        showToast(passiveState.minionBonus > 0
            ? t("skill.pipa_shimian_bonus", { name: skill.name, count: spawned, bonus: passiveState.minionBonus })
            : t("skill.pipa_shimian", { name: skill.name, count: spawned }));
    }
    else if (skill.action === "pipa_kinsnake") {
        const radius = skill.radius || 360;
        const victims = enemies
            .filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= radius)
            .sort((left, right) => right.hp - left.hp)
            .slice(0, 3);
        const pvpVictims = nearbyPvpTargets(player.x, player.y, radius)
            .sort((left, right) => right.hp - left.hp)
            .slice(0, 3);
        const frenzyDuration = (config.duel || config.multiplayer ? 2 : 5) +
            (skill.frenzy_duration_bonus || 0) +
            (heroPassive.frenzy_duration_bonus || 0);
        victims.forEach((enemy) => {
            hitEnemy(enemy, skill.damage, "狂舞", frenzyDuration);
            skillVisuals.push({
                type: "aura", x: enemy.x, y: enemy.y, targetX: enemy.x, targetY: enemy.y,
                age: 0, duration: 0.72, color: "#f1b95b",
            });
        });
        queuePvpAttack("skill", pvpVictims, skill.id);
        addSkillVisual(skill);
        showToast(t("skill.pipa_kinsnake", { name: skill.name, hits: victims.length + pvpVictims.length, seconds: frenzyDuration }));
    }
    else if (skill.action === "tech_overdrive") {
        const radius = skill.radius || 330;
        const victims = enemies.filter((enemy) => enemy.hp > 0 && distanceTo(enemy.x, enemy.y) <= radius);
        const startX = player.x;
        const startY = player.y;
        // 超频协议：每层大招伤害 +20%（1.2 → 1.4 → 1.6…）
        const stacks = techStacks();
        const scale = 1 + ((heroPassive.tech_burst?.ultimate_damage_scale || 1) - 1) * stacks;
        const damage = Math.round(skill.damage * scale);
        victims.forEach((enemy) => hitEnemy(enemy, damage, skill.effect, skill.effect_turns * 2, true));
        const travelled = movePlayerToward(player.x + facing.x * (skill.dash_range || 300), player.y + facing.y * (skill.dash_range || 300), skill.dash_range || 300);
        queuePvpAttack("skill", nearbyPvpTargets(startX, startY, radius), skill.id);
        skillVisuals.push({
            type: "beam", x: startX, y: startY, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.4, color: "#49e6e0",
        });
        showToast(t("skill.tech_overdrive", { hits: victims.length, distance: Math.round(travelled) }));
    }
    else if (skill.action === "luna_phase") {
        const startX = player.x;
        const startY = player.y;
        const distance = movePlayerToward(player.x + facing.x * (skill.dash_range || 190), player.y + facing.y * (skill.dash_range || 190), skill.dash_range || 190);
        const shieldDuration = skill.effect_turns;
        statusEffects["月影护盾"] = shieldDuration;
        playerState.shield = Math.max(playerState.shield, skill.shield || 30);
        skillVisuals.push({
            type: "beam", x: startX, y: startY, targetX: player.x, targetY: player.y,
            age: 0, duration: 0.42, color: "#bda5ff",
        });
        addFloatingText(player.x, player.y - 38, t("float.lunar_shield"), "#d9caff");
        showToast(t("skill.luna_phase", { distance: Math.round(distance), shield: playerState.shield, seconds: shieldDuration }));
    }
    else if (skill.action === "empower_attack") {
        empoweredAttack = true;
        addSkillVisual(skill);
        addFloatingText(player.x, player.y - 38, t("float.empower_ready"), "#ffe45c");
        showToast(t("skill.empower_attack", { name: skill.name }));
    }
    else if (skill.action === "dash_aoe" && target) {
        const startX = player.x;
        const startY = player.y;
        const dx = target.x - player.x;
        const dy = target.y - player.y;
        const targetDistance = Math.hypot(dx, dy) || 1;
        const stopDistance = Math.min(42, targetDistance);
        const destinationX = target.x - dx / targetDistance * stopDistance;
        const destinationY = target.y - dy / targetDistance * stopDistance;
        const travelled = movePlayerToward(destinationX, destinationY, skill.dash_range || 300);
        const radius = skill.radius || 115;
        const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= radius);
        skillVisuals.push({
            type: "beam",
            x: startX,
            y: startY,
            targetX: player.x,
            targetY: player.y,
            age: 0,
            duration: 0.32,
            color: "#ff4fa3",
        });
        skillVisuals.push({
            type: "aura",
            x: player.x,
            y: player.y,
            targetX: player.x,
            targetY: player.y,
            age: 0,
            duration: 0.65,
            color: "#ffe45c",
        });
        victims.forEach((enemy) => hitEnemy(enemy, skill.damage, skill.effect, skill.effect_turns * 2));
        queuePvpAttack("skill", nearbyPvpTargets(player.x, player.y, radius), skill.id);
        showToast(t("skill.volt_ult", { name: skill.name, distance: Math.round(travelled), radius, hits: victims.length }));
    }
    else if (skill.action === "moss_rootfield" && target) {
        const radius = skill.radius || 185;
        const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - target.x, enemy.y - target.y) <= radius);
        addSkillVisual(skill, target);
        victims.forEach((enemy) => hitEnemy(enemy, skill.damage, "禁锢", skill.effect_turns * 2));
        queuePvpAttack("skill", nearbyPvpTargets(target.x, target.y, radius), skill.id);
        const heal = Math.min(20 + (skill.heal_bonus || 0), playerState.maxHp - playerState.hp);
        playerState.hp += heal;
        skillVisuals.push({
            type: "aura", x: target.x, y: target.y, targetX: target.x, targetY: target.y,
            age: 0, duration: 0.9, color: "#b7ef55",
        });
        showToast(t("skill.moss_rootfield", { hits: victims.length, heal }));
    }
    else if (skill.action === "moss_spore" && target) {
        const radius = skill.radius || 130;
        const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - target.x, enemy.y - target.y) <= radius);
        addSkillVisual(skill, target);
        victims.forEach((enemy) => hitEnemy(enemy, skill.damage, "中毒", skill.effect_turns));
        queuePvpAttack("skill", nearbyPvpTargets(target.x, target.y, radius), skill.id);
        skillVisuals.push({
            type: "aura", x: target.x, y: target.y, targetX: target.x, targetY: target.y,
            age: 0, duration: 0.75, color: "#9cff65",
        });
        showToast(t("skill.moss_spore", { hits: victims.length }));
    }
    else if (skill.action === "luna_moonfall" && target) {
        const radius = skill.radius || 150;
        const victims = enemies.filter((enemy) => enemy.hp > 0 && Math.hypot(enemy.x - target.x, enemy.y - target.y) <= radius);
        addSkillVisual(skill, target);
        victims.forEach((enemy) => hitEnemy(enemy, skill.damage, skill.effect, skill.effect_turns * 2));
        queuePvpAttack("skill", nearbyPvpTargets(target.x, target.y, radius), skill.id);
        skillVisuals.push({
            type: "aura", x: target.x, y: target.y, targetX: target.x, targetY: target.y,
            age: 0, duration: 0.85, color: "#bda5ff",
        });
        showToast(t("skill.luna_moonfall", { hits: victims.length, damage: skill.damage }));
        // 月相扩张：消耗一次强化窗口，额外向「不是最近但仍在施法范围内」的敌人降落一颗陨石
        if (consumeBurst("extra_meteor")) {
            dropExtraMeteor(skill, radius, target);
        }
    }
    else if (skill.action === "luna_crescent" && target) {
        castCrescent(skill, target);
    }
    else if (skill.action === "dash_strike") {
        dashStrike(skill);
    }
    else if (skill.action === "sakura_festival") {
        castSakuraFestival(skill);
    }
    else if (skill.action === "sakura_storm" && target) {
        addSkillVisual(skill, target);
        spawnSakuraStorm(skill, target.x, target.y);
        queuePvpAttack("skill", nearbyPvpTargets(target.x, target.y, skill.radius || 200), skill.id);
        showToast(t("skill.sakura_storm", { name: skill.name, radius: skill.radius || 200 }));
    }
    else if (skill.action === "sakura_song") {
        castSakuraSong(skill);
    }
    else if (skill.action === "jianghu_xia_ke_xing") {
        castXiaKeXing(skill);
    }
    else if (skill.action === "jianghu_sword_rain") {
        castJianghuSwordRain(skill);
        queuePvpAttack("skill", [], skill.id);
    }
    else if (skill.action === "jianghu_flight") {
        castJianghuFlight(skill);
    }
    else if (skill.action === "skater_smash") {
        castSkaterSmash(skill);
    }
    else if (skill.action === "skater_flight") {
        castSkaterFlight(skill);
    }
    else if (skill.action === "skater_boomerang") {
        castSkaterBoomerang(skill);
    }
    else if (skill.action === "bball_layup") {
        castBballLayup(skill);
    }
    else if (skill.action === "bball_shooter") {
        castBballShooter(skill);
    }
    else if (skill.action === "bball_crossover") {
        castBballCrossover(skill);
    }
    else if (skill.action === "dual_tone_ult") {
        startDualToneUltimate(skill);
    }
    else if (skill.action === "star_guard") {
        castStarGuard(skill);
    }
    else if (skill.action === "star_cage" && target) {
        castStarCage(skill, target);
    }
    else if (skill.action === "star_suppression" && target) {
        castStarSuppression(skill, target);
    }
    else if (skill.action === "dual_tone_e") {
        castDualToneE(skill);
    }
    else if (skill.action === "dual_tone_r") {
        castDualToneR(skill);
    }
    else if (skill.action === "blood_execute") {
        castBloodExecute(skill);
    }
    else if (skill.action === "blood_moon_rise") {
        castBloodMoonRise(skill);
    }
    else if (skill.action === "blood_scythe" && target) {
        // 连环夺魂：串行连放 N 发，每把落地冲刺后再锁定玩家新位置的最近敌人。
        castBloodScythe(skill, target, bloodScytheChainCount - 1, cooldown);
    }
    else if (skill.action === "last_stand") {
        castLastStand(skill);
    }
    else if (skill.action === "steel_domain") {
        castSteelDomain(skill);
    }
    else if (skill.action === "mag_rail_charge" && target) {
        castMagRailCharge(skill, target);
    }
    else if (skill.target === "self") {
        addSkillVisual(skill);
        const duration = Math.max(3, skill.effect_turns * 3);
        statusEffects[skill.effect] = duration;
        addFloatingText(player.x, player.y - 38, `${effectText(skill.effect)}！`, "#8dffac");
        showToast(t("skill.self_buff", { name: skill.name, effect: effectText(skill.effect), seconds: duration }));
    }
    else if (target) {
        addSkillVisual(skill, target);
        hitEnemy(target, skill.damage, skill.effect, skill.effect_turns * 2);
        queuePvpAttack("skill", [nearestRemoteAt(target.x, target.y, skill.cast_range || 340)].filter((remote) => !!remote), skill.id);
        showToast(t("skill.generic_hit", {
            name: skill.name,
            damage: skill.damage,
            effect: skill.effect ? effectText(skill.effect) : "",
        }));
    }
    throwDualbladeSkillCardKnives();
    updateHud();
    updateSkillButtons();
}
function effectText(effect) {
    return locale.battle.effects[effect] || effect;
}
/** 返回本次是否真的挥出了一击，供按住连续普攻判断是否需要等待。 */
function triggerAttackMotion(target) {
    attackMotionRemaining = 0.26;
    attackMotionAngle = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(facing.y, facing.x);
}
function triggerSkillMotion(target) {
    skillMotionRemaining = 0.42;
    skillMotionAngle = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(facing.y, facing.x);
}
/** 普攻成功后冒一句英雄台词；各英雄分支统一由这里兜住。 */
function basicAttack() {
    const attacked = performBasicAttack();
    if (attacked)
        triggerHeroSpeech("attack");
    return attacked;
}
function performBasicAttack() {
    if (runEnded || skillIsPaused())
        return false;
    if (!trainingInfiniteCooldown && basicAttackTimer > 0)
        return false;
    if (playerActionsLocked()) {
        showControlBlocked("普通攻击");
        return false;
    }
    // 篮球少年：弹夹为空时不能普攻
    if (heroPassive.id === "bball_magazine" && bballMagazine <= 0 && !bballInfiniteAmmo) {
        if (bballReloadTimer <= 0)
            bballReloadTimer = 1.5;
        addFloatingText(player.x, player.y - 40, t("float.bball_empty"), "#ff6b35");
        return false;
    }
    // 飞索超人：站在建筑上时普攻不可用（3 阶解锁，但伤害减半）
    if (grappleBlocksBasicAttack()) {
        showToast(t("basic.grapple_rooftop_blocked"), "warning");
        return false;
    }
    // 乐队少女：雷霆和弦强化普攻优先——前空翻跃至敌人位置砸地
    if (heroPassive.id === "band_rock_roll" && bandEnhancedCharges > 0 && bandChordSkill) {
        const dashRange = bandChordSkill.dash_range || 460;
        const dashTarget = nearestEnemy(dashRange);
        const dashRemote = nearestRemoteAt(player.x, player.y, dashRange);
        if (!dashTarget && !dashRemote) {
            showToast(t("basic.out_of_range", { range: dashRange }), "warning");
            return false;
        }
        return basicAttackBandEnhanced(dashTarget, dashRemote);
    }
    const range = getPlayerAttackRange();
    const target = nearestEnemy(range);
    const remoteTarget = nearestRemoteAt(player.x, player.y, range);
    if (!target && !remoteTarget) {
        showToast(t("basic.out_of_range", { range: heroCombat.basic_range }), "warning");
        return false;
    }
    const aimTarget = remoteTarget && (!target || distanceTo(remoteTarget.x, remoteTarget.y) < distanceTo(target.x, target.y))
        ? remoteTarget
        : target;
    triggerAttackMotion(aimTarget);
    if (heroPassive.id === "dualblade_fast") {
        return basicAttackDualblade(target, remoteTarget);
    }
    if (heroPassive.id === "star_energy") {
        if (remoteTarget && (!target || distanceTo(remoteTarget.x, remoteTarget.y) < distanceTo(target.x, target.y))) {
            return basicAttackStar(undefined, remoteTarget);
        }
        if (!target) {
            showToast(t("basic.out_of_range", { range: heroCombat.basic_range }), "warning");
            return false;
        }
        return basicAttackStar(target);
    }
    if (heroPassive.id === "band_rock_roll") {
        return basicAttackBand(target, remoteTarget);
    }
    if (remoteTarget && (!target || distanceTo(remoteTarget.x, remoteTarget.y) < distanceTo(target.x, target.y))) {
        if (heroPassive.id === "bball_magazine") {
            if (!bballInfiniteAmmo) {
                bballMagazine = Math.max(0, bballMagazine - 1);
                if (bballMagazine <= 0)
                    bballReloadTimer = 1.5;
            }
            skillVisuals.push({
                type: "ball", x: player.x, y: player.y, targetX: remoteTarget.x, targetY: remoteTarget.y,
                age: 0, duration: 0.22, color: "#ff8a5b", radius: 11,
            });
        }
        basicAttackTimer = getBasicAttackCooldown();
        queuePvpAttack("basic", [remoteTarget]);
        skillVisuals.push({
            type: "beam", x: player.x, y: player.y, targetX: remoteTarget.x, targetY: remoteTarget.y,
            age: 0, duration: 0.24, color: heroColors.main,
        });
        playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + 5);
        showToast(t("basic.pvp_strike", { name: remoteTarget.name }));
        onPlayerBasicAttack();
        updateHud();
        return true;
    }
    if (!target) {
        showToast(t("basic.out_of_range", { range: heroCombat.basic_range }), "warning");
        return false;
    }
    basicAttackTimer = getBasicAttackCooldown();
    // 篮球少年：消耗弹夹；投篮高手期间不消耗
    if (heroPassive.id === "bball_magazine" && !bballInfiniteAmmo) {
        bballMagazine = Math.max(0, bballMagazine - 1);
        if (bballMagazine <= 0)
            bballReloadTimer = 1.5;
    }
    const wasEmpowered = empoweredAttack;
    if (heroPassive.id === "bball_magazine") {
        skillVisuals.push({
            type: "ball", x: player.x, y: player.y, targetX: target.x, targetY: target.y,
            age: 0, duration: 0.22, color: "#ff8a5b", radius: 11,
        });
    }
    // 霓虹拳王用 empower_attack，电音人用 volt2_empower，两者的强化普攻结算方式不同
    const empoweredSkill = config.skills.find((skill) => skill.action === "empower_attack" || skill.action === "volt2_empower");
    const isResonanceEmpower = empoweredSkill?.action === "volt2_empower";
    const baseEmpoweredDamage = isResonanceEmpower
        ? heroCombat.basic_damage * (empoweredSkill?.empower_damage_scale || 1.5)
        : empoweredSkill?.empowered_damage || 34;
    let damage = wasEmpowered
        ? Math.round(baseEmpoweredDamage + playerState.equipmentAttackBonus)
        : heroCombat.basic_damage + playerState.equipmentAttackBonus;
    // 飞索超人 3 阶：在建筑上可以用普攻，但伤害 -50%
    damage = Math.round(damage * grappleRooftopAttackScale());
    if (wasEmpowered && isResonanceEmpower && volt2DjActive)
        damage = Math.round(damage * 2);
    // 滑板小子被动：附加（移速倍率 - 1）× 基础伤害 的额外伤害
    if (heroPassive.id === "skater_momentum") {
        damage += Math.round(heroCombat.basic_damage * (skaterSpeedMultiplier - 1));
    }
    if (heroCombat.basic_beam && !wasEmpowered) {
        skillVisuals.push({
            type: "beam", x: player.x, y: player.y, targetX: target.x, targetY: target.y,
            age: 0, duration: heroCombat.basic_beam.duration,
            color: isDualToneHero() ? dualToneColor() : heroCombat.basic_beam.color,
        });
    }
    // 电音人的强化普攻自带狂舞，并且 3 阶起计入被动层数
    const resonanceFrenzy = wasEmpowered && isResonanceEmpower ? empoweredFrenzyTurns : 0;
    // 整个普攻结算（含引爆与强化溅射）都走 this-flag 保护：
    // 否则引爆伤害会被 hitEnemy 再次计入累计，形成 2→4→8… 的指数套娃。
    itTaciturnBasicResolving = true;
    const basicDealt = hitEnemy(target, damage, resonanceFrenzy > 0 ? "狂舞" : wasEmpowered ? "" : heroCombat.basic_effect, resonanceFrenzy > 0 ? resonanceFrenzy : wasEmpowered ? 0 : heroCombat.basic_effect_turns);
    if (itTaciturn && itStoredSkillDamage > 0) {
        const stored = itStoredSkillDamage;
        itStoredSkillDamage = 0;
        const burst = Math.round(stored * 2);
        enemies.forEach((enemy) => {
            if (enemy.hp > 0 && enemy !== target && distanceTo(enemy.x, enemy.y) <= 120)
                hitEnemy(enemy, burst);
        });
        if (target.hp > 0)
            hitEnemy(target, burst);
        addFloatingText(target.x, target.y - 58, `+${burst}`, "#ffca3a");
    }
    if (wasEmpowered && isResonanceEmpower) {
        if (empoweredCountsAsSkill)
            addResonanceStack(target, empoweredCastId);
        else
            target.effects["狂舞"] = Math.max(target.effects["狂舞"] || 0, resonanceFrenzy);
    }
    if (wasEmpowered && isResonanceEmpower && volt2DjActive) {
        djPulses.push({
            enemy: target, x: target.x, y: target.y,
            remaining: 3, tickTimer: 1,
            damage: Math.max(1, Math.round(damage * 0.5)),
        });
    }
    if (ldInterweave && target.hp > 0) {
        target.ldBurnDamage = Math.max(target.ldBurnDamage || 0, Math.max(3, Math.round(heroCombat.basic_damage * 0.35)));
        target.ldBurnTimer = 3;
        target.ldBurnTick = 1;
    }
    if (wasEmpowered) {
        empoweredAttack = false;
        empoweredCountsAsSkill = false;
        empoweredFrenzyTurns = 0;
        const splashRadius = empoweredSkill?.empowered_splash_radius || 0;
        if (splashRadius > 0) {
            enemies.forEach((enemy) => {
                if (enemy !== target && enemy.hp > 0 && Math.hypot(enemy.x - target.x, enemy.y - target.y) <= splashRadius) {
                    hitEnemy(enemy, Math.round(damage * 0.5));
                }
            });
        }
        if (target.hp > 0) {
            knockbackEnemy(target, 115);
            addFloatingText(target.x, target.y - 48, t("float.knockback_bang"), "#ffe45c");
        }
    }
    playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + 5);
    showToast(wasEmpowered
        ? (isResonanceEmpower
            ? t("skill.volt2_empowered_hit", { damage })
            : t("skill.empowered_hit", { damage }))
        : heroCombat.basic_hit_message.replace("{damage}", String(damage)));
    onPlayerBasicAttack();
    updateHud();
    itTaciturnBasicResolving = false;
    return true;
}
/** 霓虹拳王被动：每普攻 1 次叠加攻速。 */
function onPlayerBasicAttack() {
    if (heroPassive.id === "dualblade_fast") {
        if (dualbladeFastTimer <= 0) {
            dualbladeAttackCount += 1;
            if (dualbladeAttackCount >= (heroPassive.attack_required || 10)) {
                dualbladeAttackCount = 0;
                dualbladeFastTimer = heroPassive.fast_duration || 5;
                addFloatingText(player.x, player.y - 48, t("float.dualblade_cyclone"), "#9ffff1");
                showToast(t("passive.dualblade_fast"));
            }
        }
        updateHud();
        return;
    }
    passiveState.basicAttacks += 1;
    const gains = heroPassive.on_basic_attack;
    if (gains) {
        Object.entries(gains).forEach(([stat, amount]) => addPassiveStat(stat, amount));
    }
    // 滑板小子被动：每次普攻永久 +0.5% 移速
    if (heroPassive.id === "skater_momentum") {
        skaterSpeedMultiplier += heroPassive.speed_per_attack || 0.005;
        player.speed = heroCombat.speed * skaterSpeedMultiplier + (techBonuses.speed || 0);
        addFloatingText(player.x, player.y - 44, `+${Math.round((skaterSpeedMultiplier - 1) * 100)}%`, "#ff8a00");
    }
    if (heroPassive.id === "star_energy" && !starEmpowered) {
        starEnergy = Math.min(6, starEnergy + 1);
        if (starEnergy === 6) {
            starEmpowered = true;
            addFloatingText(player.x, player.y - 48, tx("星能已充满"), "#8bdcff");
        }
        else {
            addFloatingText(player.x, player.y - 42, `✦ ${starEnergy}/6`, "#8bdcff");
        }
    }
    updateHud();
}
function basicAttackStar(target, remoteTarget) {
    basicAttackTimer = getBasicAttackCooldown();
    const wasEmpowered = starEmpowered;
    if (wasEmpowered) {
        starEmpowered = false;
        starEnergy = 0;
    }
    const targetX = target?.x ?? remoteTarget.x;
    const targetY = target?.y ?? remoteTarget.y;
    const closeRange = Math.hypot(targetX - player.x, targetY - player.y) < 150;
    const baseRadius = closeRange ? 90 : 55;
    const impactRadius = wasEmpowered ? baseRadius * 3 : baseRadius;
    skillVisuals.push({
        type: closeRange ? "ring-shot" : "star",
        x: player.x, y: player.y, targetX, targetY,
        age: 0, duration: closeRange ? 0.32 : 0.28,
        color: "#8bdcff", radius: 15,
    });
    skillVisuals.push({
        type: "ring", x: targetX, y: targetY, targetX: 0, targetY: 0,
        age: 0, duration: 0.28, color: "#8bdcff", radius: impactRadius,
    });
    if (target) {
        const victims = enemies.filter((enemy) => enemy.hp > 0 && !enemy.friendlySummon &&
            Math.hypot(enemy.x - targetX, enemy.y - targetY) <= impactRadius);
        victims.forEach((enemy) => {
            hitEnemy(enemy, heroCombat.basic_damage + playerState.equipmentAttackBonus, wasEmpowered ? "眩晕" : "", wasEmpowered ? 1 : 0);
            if (wasEmpowered) {
                enemy.effects["减速"] = Math.max(enemy.effects["减速"] || 0, 3);
            }
            else if (closeRange) {
                enemy.effects["减速"] = Math.max(enemy.effects["减速"] || 0, 0.5);
            }
        });
    }
    else if (remoteTarget) {
        const pvpTargets = nearbyPvpTargets(targetX, targetY, impactRadius);
        if (!pvpTargets.some((remote) => remote.player_id === remoteTarget.player_id))
            pvpTargets.push(remoteTarget);
        queuePvpAttack("basic", pvpTargets);
    }
    playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + 5);
    showToast(wasEmpowered
        ? t("star.empowered_attack", { radius: Math.round(impactRadius) })
        : tx(closeRange ? "星环横扫" : "星星飞射"));
    onPlayerBasicAttack();
    updateHud();
    return true;
}
function getPlayerAttackRange() {
    return heroCombat.basic_range + playerState.passiveRangeBonus;
}
/**
 * 十面埋伏召唤小兵。
 * `bonusMinions` 是被动提供的额外数量：它会与技能升阶后的 minion_count 叠加，
 * 走同一套生成逻辑，因此小兵的攻击、移速、生命与升阶效果保持一致。
 */
function spawnPipaMinions(bonusMinions = 0) {
    let spawned = 0;
    const skill = config.skills.find((item) => item.action === "pipa_shimian");
    const baseCount = skill?.minion_count || 5;
    const count = baseCount + bonusMinions;
    const hp = Math.round(15 * (skill?.minion_hp_multiplier || 1) + skillExperienceLevel * 2 + wave * 2);
    for (let index = 0; index < count; index += 1) {
        const angle = Math.PI * 2 * index / count;
        let x = player.x + Math.cos(angle) * 62;
        let y = player.y + Math.sin(angle) * 62;
        if (isEnemyPositionBlocked(x, y, ENEMY_PATH_RADIUS)) {
            x = player.x;
            y = player.y;
            for (let attempt = 0; attempt < 8 && isEnemyPositionBlocked(x, y, ENEMY_PATH_RADIUS); attempt += 1) {
                const fallbackAngle = angle + attempt * Math.PI / 4;
                x = player.x + Math.cos(fallbackAngle) * 78;
                y = player.y + Math.sin(fallbackAngle) * 78;
            }
        }
        if (isEnemyPositionBlocked(x, y, ENEMY_PATH_RADIUS))
            continue;
        pipaMinions.push({
            id: `pipa-${eventSerial++}`,
            x,
            y,
            hp,
            maxHp: hp,
            attackTimer: 0.4 + Math.random() * 0.4,
            attack: 12,
            speed: 188,
            kind: "runner",
            weaponType: playerWeaponType,
            poisonDamage: 0,
            poisonTimer: 0,
            effects: {},
            experienceAwarded: false,
            friendlySummon: true,
        });
        spawned += 1;
    }
    return spawned;
}
function setCooldownRatio(button, ratio) {
    const style = button.style;
    if (ratio === null) {
        if (typeof style.removeProperty === "function")
            style.removeProperty("--cd-ratio");
        else
            delete style["--cd-ratio"];
        return;
    }
    if (typeof style.setProperty === "function") {
        style.setProperty("--cd-ratio", String(ratio));
    }
    else {
        style["--cd-ratio"] = String(ratio);
    }
}
function updateSkillButtons() {
    skillButtons.forEach((button, index) => {
        const skill = config.skills[index];
        if (!skill)
            return;
        const remaining = skillCooldowns.get(skill.id) || 0;
        const label = button.querySelector(".skill-cooldown");
        const active = remaining > 0;
        const cooldownText = remaining > 0 ? `${remaining.toFixed(1)}s` : "";
        if (label && label.textContent !== cooldownText)
            label.textContent = cooldownText;
        if (button.classList.contains("cooling") !== active)
            button.classList.toggle("cooling", active);
        if (active) {
            const total = Math.max(skillCooldownTotals.get(skill.id) || 0, remaining);
            skillCooldownTotals.set(skill.id, total);
            setCooldownRatio(button, Math.max(0, Math.min(1, remaining / total)));
        }
        else {
            skillCooldownTotals.delete(skill.id);
            setCooldownRatio(button, null);
        }
        const lowEnergy = playerState.energy < skill.cost;
        if (button.classList.contains("low-energy") !== lowEnergy)
            button.classList.toggle("low-energy", lowEnergy);
        const ready = !button.disabled && remaining <= 0 && !lowEnergy && !runEnded && !skillIsPaused() &&
            !playerActionsLocked() && (skill.action !== "grapple_leap" || grappleLeapCharges > 0);
        if (button.dataset.ready !== String(ready))
            button.dataset.ready = String(ready);
        const progress = skillProgress.get(skill.id);
        const rankLabel = button.querySelector(".skill-rank");
        if (progress && rankLabel) {
            const required = smallUpgradeRequirement(progress.tier);
            rankLabel.textContent = required
                ? tx(t("skill.rank_short", { tier: progress.tier, current: progress.minorUpgrades, required }))
                : tx("3阶 · 已满");
        }
        // 飞索超人·飞索·移：在技能上显示剩余充能次数。
        const chargeLabel = button.querySelector(".skill-charges");
        if (chargeLabel) {
            if (skill.action === "grapple_leap") {
                chargeLabel.hidden = false;
                const text = `${grappleLeapCharges}/${grappleLeapChargeMax}`;
                if (chargeLabel.textContent !== text)
                    chargeLabel.textContent = text;
            }
            else {
                chargeLabel.hidden = true;
            }
        }
    });
    const basicCooling = basicAttackTimer > 0;
    if (basicAttackButton.classList.contains("cooling") !== basicCooling) {
        basicAttackButton.classList.toggle("cooling", basicCooling);
    }
    const basicCooldownLabel = basicAttackButton.querySelector(".skill-cooldown");
    const basicCooldownText = basicCooling ? `${basicAttackTimer.toFixed(1)}s` : "";
    if (basicCooldownLabel && basicCooldownLabel.textContent !== basicCooldownText) {
        basicCooldownLabel.textContent = basicCooldownText;
    }
    if (basicCooling) {
        const interval = Math.max(0.15, 1 / getEffectiveAttackSpeed());
        setCooldownRatio(basicAttackButton, Math.max(0, Math.min(1, basicAttackTimer / Math.max(interval, basicAttackTimer))));
    }
    else {
        setCooldownRatio(basicAttackButton, null);
    }
    const basicReady = !basicAttackButton.disabled && basicAttackTimer <= 0 &&
        !runEnded && !skillIsPaused() && !playerActionsLocked();
    if (basicAttackButton.dataset.ready !== String(basicReady)) {
        basicAttackButton.dataset.ready = String(basicReady);
    }
    const finisherHud = finisherHudElement();
    if (finisherHud)
        finisherHud.dataset.ready = String(!finisherHud.disabled && finisherReady());
}
function calculateSkillCooldown(skill) {
    const haste = (statusEffects["加速"] || 0) > 0 || (statusEffects["攻速加成"] || 0) > 0;
    const hasteMultiplier = haste ? 0.7 : 1;
    return Math.max(1, skill.cooldown * (1 - playerState.cooldownReduction) * hasteMultiplier) *
        (dualbladeBig ? 2 : 1);
}
function updateCombat(dt) {
    if (runEnded || skillIsPaused())
        return;
    attackMotionRemaining = Math.max(0, attackMotionRemaining - dt);
    skillMotionRemaining = Math.max(0, skillMotionRemaining - dt);
    damageFlashRemaining = Math.max(0, damageFlashRemaining - dt);
    if (weaponFxCooldown > 0)
        weaponFxCooldown = Math.max(0, weaponFxCooldown - dt);
    if (afterimage) {
        afterimage.age += dt;
        if (afterimage.age >= afterimage.duration)
            afterimage = undefined;
    }
    advanceFinisher(dt);
    updateHeroSpeechIdle(dt);
    advanceHologramDash(dt);
    advanceHologramVolley(dt);
    advanceDjPulses(dt);
    advanceLdEffects(dt);
    advanceDualbladeEffects(dt);
    if (techZone) {
        techZone.remaining -= dt;
        techZone.tickTimer -= dt;
        if (techZone.tickTimer <= 0) {
            techZone.tickTimer += 0.5;
            const zone = techZone;
            enemies.forEach((enemy) => {
                if (enemy.hp > 0 && !enemy.tornadoInvulnerable &&
                    Math.hypot(enemy.x - zone.x, enemy.y - zone.y) <= zone.radius) {
                    damageEnemyByNpc(enemy, zone.damage, "npc");
                }
            });
        }
        if (techZone.remaining <= 0)
            techZone = undefined;
    }
    advanceTabletVolley(dt);
    advanceDiscVolley(dt);
    advanceSoundWaves(dt);
    advanceHomingDiscs(dt);
    advanceSkaterBoomerang(dt);
    if (skillIsPaused())
        return;
    if (!playerMovementLocked())
        advanceGrappleHook(dt);
    if (skillIsPaused())
        return;
    advanceGrappleLeap(dt);
    advanceGrappleMyriad(dt);
    updateGrappleRooftop();
    updateGrapplePassive(dt);
    updateGrappleLeapCharges(dt);
    if (skillIsPaused())
        return;
    if (!playerMovementLocked())
        advanceAfterimageDash(dt);
    if (skillIsPaused())
        return;
    if (!playerMovementLocked())
        advanceJianghuDash(dt);
    if (skillIsPaused())
        return;
    skillVisuals.forEach((visual) => { visual.age += dt; });
    for (let i = skillVisuals.length - 1; i >= 0; i -= 1) {
        if (skillVisuals[i].age >= skillVisuals[i].duration)
            skillVisuals.splice(i, 1);
    }
    if (trainingInfiniteCooldown) {
        skillCooldowns.clear();
        basicAttackTimer = 0;
    }
    skillCooldowns.forEach((remaining, id) => {
        const next = Math.max(0, remaining - dt);
        skillCooldowns.set(id, next);
    });
    basicAttackTimer = Math.max(0, basicAttackTimer - dt * terrainAttackSpeedMultiplier(player.x, player.y) *
        (schoolClassDuration > 0 ? 0.5 : 1));
    // 篮球少年：装填计时与投篮高手计时
    if (heroPassive.id === "bball_magazine") {
        if (bballReloadTimer > 0) {
            bballReloadTimer = Math.max(0, bballReloadTimer - dt);
            if (bballReloadTimer <= 0) {
                bballMagazine = bballMagazineMax;
                addFloatingText(player.x, player.y - 40, t("float.bball_reload"), "#ff6b35");
            }
        }
        if (bballShooterTimer > 0) {
            bballShooterTimer = Math.max(0, bballShooterTimer - dt);
            if (bballShooterTimer <= 0) {
                bballInfiniteAmmo = false;
                bballIgnoreRange = false;
            }
        }
    }
    // 滑板小子：滑板能飞计时
    if (skaterFlight) {
        skaterFlight.timer = Math.max(0, skaterFlight.timer - dt);
        skaterFlight.effectTimer -= dt;
        if (skaterFlight.effectTimer <= 0) {
            skaterFlight.effectTimer = 0.3;
            skillVisuals.push({
                type: "board", x: player.x, y: player.y - 36, targetX: 0, targetY: 0,
                age: 0, duration: 0.3, color: "#ff8a00", radius: 21,
                angle: Math.atan2(facing.y, facing.x) + Math.PI / 2,
            });
            skillVisuals.push({
                type: "trail",
                x: player.x - facing.x * 32,
                y: player.y - facing.y * 32,
                targetX: player.x,
                targetY: player.y,
                age: 0, duration: 0.26, color: "#ffb15c", radius: 20,
            });
        }
        if (skaterFlight.jumpPending) {
            skaterFlight.jumpTimer = Math.max(0, skaterFlight.jumpTimer - dt);
            if (skaterFlight.jumpTimer <= 0) {
                performSkaterSlam();
            }
        }
        if (skaterFlight && skaterFlight.timer <= 0 && !skaterFlight.jumpPending) {
            endSkaterFlight();
        }
    }
    // 按住空格（或触控普攻键）时，冷却一结束就自动续击。
    // 挥空时 basicAttack 返回 false，此时进入短暂等待，避免每帧弹出「未命中」提示。
    if (basicAttackTimer === 0 && !swingWaitTimer && (keys.has(" ") || basicAttackHeld)) {
        // 滑板小子·滑板能飞期间：空格变为无敌起跳砸地
        if (skaterFlight && !skaterFlight.jumpPending) {
            startSkaterJump();
        }
        else if (!skaterFlight) {
            if (basicAttack()) {
                swingWaitTimer = 0;
            }
            else {
                swingWaitTimer = BASIC_SWING_RETRY_DELAY;
            }
        }
    }
    swingWaitTimer = Math.max(0, swingWaitTimer - dt);
    if (hasPlayerEffect("狂舞")) {
        pipaFrenzyAttackTimer = Math.max(0, pipaFrenzyAttackTimer - dt * frenzyAttackSpeedMultiplier());
        if (pipaFrenzyAttackTimer === 0) {
            queuePvpSelfAttack();
            pipaFrenzyAttackTimer = 0.65;
        }
    }
    else {
        pipaFrenzyAttackTimer = 0;
    }
    Object.keys(statusEffects).forEach((effect) => {
        statusEffects[effect] = Math.max(0, statusEffects[effect] - dt);
        if (statusEffects[effect] <= 0) {
            delete statusEffects[effect];
            if (effect === "星环守护")
                starGuardCharges = 0;
            if (effect === "月影护盾") {
                playerState.shield = 0;
                updateHud();
            }
        }
    });
    // 无敌倒计时：独立计时，再镜像进 statusEffects，这样它能和别的状态
    // 一起画在角色周围的倒计时环上。
    invulnerableTimer = Math.max(0, invulnerableTimer - dt);
    if (invulnerableTimer > 0) {
        statusEffects["无敌"] = Math.max(statusEffects["无敌"] || 0, invulnerableTimer);
    }
    else {
        delete statusEffects["无敌"];
    }
    advanceDualToneEffects(dt);
    advanceDualToneLink(dt);
    advanceDualToneWaves(dt);
    advanceDualToneSongs(dt);
    advanceSakuraEffects(dt);
    advanceJianghuRain(dt);
    advanceStarFields(dt);
    lifestealSuppressionTimer = Math.max(0, lifestealSuppressionTimer - dt);
    advanceBloodMoon(dt);
    advanceBloodScythe(dt);
    advanceSteelDomain(dt);
    advanceMagRail(dt);
    advanceLastStand(dt);
    // 剧情战斗走剧本事件，不再叠加地图随机事件（避免同一波里两套意外伤害）
    if (!storyBattle)
        updateRandomMapEvents(dt);
    enemies.forEach((enemy) => {
        if (runEnded || skillIsPaused())
            return;
        if (enemy.tornadoLift)
            return;
        Object.keys(enemy.effects).forEach((effect) => {
            enemy.effects[effect] = Math.max(0, enemy.effects[effect] - dt);
            if (enemy.effects[effect] <= 0) {
                delete enemy.effects[effect];
                if (effect === "中毒")
                    enemy.poisonDamage = 0;
                if (effect === "引燃")
                    enemy.igniteDamage = 0;
                if (effect === "狂舞" && enemy.soulReaped) {
                    // 吸魂只是把致命伤推迟 5 秒：狂舞结束必须真正死亡并走正常结算。
                    // 原实现给 hp=1 还清标记，敌人复活后能再次被「击杀」再次吸魂，
                    // 变成杀不死的永动机。这里直接判死，靠 hp<=0 兜住二次触发。
                    enemy.tornadoInvulnerable = false;
                    enemy.hp = 0;
                    enemy.soulReaped = false;
                    spawnImpact(enemy.x, enemy.y, "#ff5cf0");
                    addEnemyLoot(enemy);
                }
            }
        });
        if (enemy.hp <= 0)
            return;
        if (enemy.anesthetist && enemy.lifeTimer !== undefined) {
            enemy.lifeTimer -= dt;
            if (enemy.lifeTimer <= 0) {
                enemy.hp = 0;
                addFloatingText(enemy.x, enemy.y - 28, tx("医生撤离"), "#c9f4ff");
                return;
            }
        }
        if (enemy.poisonDamage > 0) {
            enemy.poisonTimer -= dt;
            if (enemy.poisonTimer <= 0) {
                enemy.poisonTimer = 1;
                const damage = schoolClassDuration > 0 ? enemy.poisonDamage * 0.8 : enemy.poisonDamage;
                const poisonDamage = Math.min(enemy.hp, damage);
                enemy.hp = Math.max(0, enemy.hp - poisonDamage);
                healFromDamage(poisonDamage, enemy.x, enemy.y);
                addFloatingText(enemy.x, enemy.y - 30, `-${poisonDamage} 毒`, "#9cff65");
                if (enemy.hp <= 0) {
                    if (enemy.duelBot)
                        finishDuelRound(true);
                    else
                        addEnemyLoot(enemy);
                }
            }
            if (enemy.hp <= 0)
                return;
        }
        if ((enemy.igniteDamage || 0) > 0) {
            enemy.igniteTimer = Math.max(0, (enemy.igniteTimer || 1) - dt);
            if (enemy.igniteTimer === 0) {
                enemy.igniteTimer = 1;
                const burn = schoolClassDuration > 0 ? (enemy.igniteDamage || 0) * 0.8 : (enemy.igniteDamage || 0);
                const burnDamage = Math.min(enemy.hp, Math.max(1, Math.round(burn)));
                enemy.hp = Math.max(0, enemy.hp - burnDamage);
                healFromDamage(burnDamage, enemy.x, enemy.y);
                addFloatingText(enemy.x, enemy.y - 30, `-${burnDamage} ${tx("引燃")}`, "#ff8fc4");
                spawnImpact(enemy.x, enemy.y, "#ff8fc4");
                if (enemy.hp <= 0) {
                    if (enemy.duelBot)
                        finishDuelRound(true);
                    else
                        addEnemyLoot(enemy);
                }
            }
            if (enemy.hp <= 0)
                return;
        }
        if (enemy.gymRusher)
            return;
        if (mapTheme === "ancient_town" && yearEndDinner) {
            const dinnerDistance = Math.hypot(yearEndDinner.x - enemy.x, yearEndDinner.y - enemy.y);
            if (dinnerDistance < 560) {
                if (dinnerDistance < 42) {
                    collectDinnerForEnemy(enemy);
                }
                else if (!enemy.effects["眩晕"] && !enemy.effects["禁锢"]) {
                    const target = {
                        id: "year-end-dinner",
                        x: yearEndDinner.x,
                        y: yearEndDinner.y,
                        player: false,
                    };
                    const speed = enemy.speed * enemySlowMultiplier(enemy) *
                        (schoolClassDuration > 0 ? 0.4 : 1) * dt;
                    moveEnemyToward(enemy, target, speed, dt);
                }
                return;
            }
        }
        if (trainingMode && !enemy.trainingDummy && !trainingAiEnabled)
            return;
        if (enemy.trainingDummy)
            return;
        if (enemy.duelBot) {
            if (enemy.effects["狂舞"] > 0)
                updateDuelBotFrenzy(enemy, dt);
            else
                updateDuelBot(enemy, dt);
            return;
        }
        if (enemy.storySkills && enemy.storySkills.length > 0)
            updateStoryEnemySkill(enemy, dt);
        if ((enemy.effects["忏悔"] || 0) > 0) {
            // 「忏悔」= 强制自我攻击直到死亡：不移动、不碰玩家、也不打队友。
            // 伤害走 NPC 通道，不吃暴击/吸血/翻倍，死亡照常走 addEnemyLoot 结算。
            enemy.attackTimer = Math.max(0, enemy.attackTimer - dt);
            if (enemy.attackTimer === 0) {
                enemy.attackTimer = 0.6;
                damageEnemyByNpc(enemy, enemy.attack);
            }
            return;
        }
        const target = getEnemyTarget(enemy);
        if (!target)
            return;
        const distance = Math.hypot(target.x - enemy.x, target.y - enemy.y);
        const attackRange = enemy.kind === "boss"
            ? BOSS_ATTACK_RANGE
            : enemy.anesthetist ? 54 : enemy.kind === "brute" ? 70 : 48;
        const dreamTarget = enemy.effects["忏悔"] > 0 ? undefined : starDreamTargetFor(enemy);
        // 糖果女孩的毒糖果和星梦一样会把敌人吸引过去，优先选更近的那个。
        const candyTarget = enemy.effects["忏悔"] > 0 ? undefined : candyLureTargetFor(enemy);
        const lureTarget = candyTarget || dreamTarget;
        const moveTarget = lureTarget || target;
        const moveDistance = lureTarget
            ? Math.hypot(moveTarget.x - enemy.x, moveTarget.y - enemy.y) : distance;
        if (moveDistance > (lureTarget ? 14 : attackRange) && !enemy.effects["禁锢"] &&
            !enemy.effects["眩晕"] && !enemy.effects["忏悔"]) {
            const speed = enemy.speed * enemySlowMultiplier(enemy) *
                terrainMovementMultiplier(enemy.x, enemy.y) *
                (schoolClassDuration > 0 ? 0.4 : 1) * dt;
            moveEnemyToward(enemy, lureTarget
                ? { id: candyTarget ? "candy-lure" : "star-dream", x: moveTarget.x, y: moveTarget.y, player: false }
                : target, speed, dt);
        }
        const frenzySpeed = enemy.effects["狂舞"] > 0 ? frenzyAttackSpeedMultiplier() : 1;
        enemy.attackTimer = Math.max(0, enemy.attackTimer - dt * terrainAttackSpeedMultiplier(enemy.x, enemy.y) *
            (schoolClassDuration > 0 ? 0.5 : 1) * frenzySpeed * enemyAttackSpeedMultiplier(enemy));
        if (distance < attackRange && enemy.attackTimer === 0 && !enemy.effects["眩晕"]) {
            enemy.attackTimer = enemy.kind === "boss"
                ? BOSS_ATTACK_INTERVAL
                : enemy.anesthetist ? 1.3 : enemy.kind === "runner" ? 1.05 : 1.35;
            attackEnemyTarget(enemy, target);
        }
    });
    updatePipaMinions(dt);
    if (skillIsPaused())
        return;
    floatingTexts.forEach((item) => {
        item.life -= dt;
        item.y -= 24 * dt;
    });
    for (let i = floatingTexts.length - 1; i >= 0; i -= 1) {
        if (floatingTexts[i].life <= 0)
            floatingTexts.splice(i, 1);
    }
    impactParticles.forEach((particle) => {
        particle.life -= dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vx *= Math.max(0, 1 - dt * 2.8);
        particle.vy *= Math.max(0, 1 - dt * 2.8);
    });
    for (let i = impactParticles.length - 1; i >= 0; i -= 1) {
        if (impactParticles[i].life <= 0)
            impactParticles.splice(i, 1);
    }
    const closest = supplies
        .filter((supply) => !supply.collected && distanceTo(supply.x, supply.y) < 58)
        .sort((a, b) => distanceTo(a.x, a.y) - distanceTo(b.x, b.y))[0];
    nearestSupply = closest;
    const dinnerNearby = Boolean(yearEndDinner && distanceTo(yearEndDinner.x, yearEndDinner.y) < 76);
    if (dinnerNearby) {
        pickupKey.textContent = "F";
        pickupLabel.textContent = t("PICKUP_DINNER");
    }
    else {
        pickupKey.textContent = "F";
        pickupLabel.textContent = t("PICKUP");
    }
    pickupPrompt.hidden = !closest && !dinnerNearby;
    updateWaveSpawner(dt);
    updateSkillButtons();
    if (config.duel)
        updateDuelHud();
}
function drawBastionField(radius, color, rotation, alpha) {
    context.save();
    context.globalAlpha = alpha;
    context.shadowColor = color;
    context.shadowBlur = 16;
    context.strokeStyle = color;
    context.lineWidth = 3;
    for (let layer = 0; layer < 2; layer += 1) {
        const layerRadius = radius * (1 - layer * 0.1);
        context.beginPath();
        for (let corner = 0; corner < 6; corner += 1) {
            const angle = rotation + corner * Math.PI / 3;
            const x = Math.cos(angle) * layerRadius;
            const y = Math.sin(angle) * layerRadius;
            if (corner === 0)
                context.moveTo(x, y);
            else
                context.lineTo(x, y);
        }
        context.closePath();
        context.stroke();
    }
    context.shadowBlur = 0;
    context.lineWidth = 1.5;
    for (let corner = 0; corner < 6; corner += 1) {
        const angle = rotation + corner * Math.PI / 3;
        context.beginPath();
        context.moveTo(Math.cos(angle) * radius * 0.9, Math.sin(angle) * radius * 0.9);
        context.lineTo(Math.cos(angle) * radius * 0.55, Math.sin(angle) * radius * 0.55);
        context.stroke();
    }
    context.restore();
}
function drawBastionFieldEffects() {
    if (config.heroId !== "void_bastion")
        return;
    const time = performance.now() / 1000;
    if (steelDomain) {
        drawBastionField(steelDomain.skill.radius || getPlayerAttackRange(), "#70c6ff", time * 0.22, 0.16 + Math.sin(time * 4) * 0.025);
    }
    if (lastStand) {
        drawBastionField(lastStand.skill.radius || 300, "#c5eaff", -time * 0.12, 0.19 + Math.sin(time * 3) * 0.035);
    }
    if ((statusEffects["装甲护盾"] || 0) > 0) {
        drawBastionField(player.radius + 22, "#e1f7ff", time * 0.8, 0.34);
    }
    const maxStacks = heroPassive.armor_max_stacks || 10;
    if (armorCharges <= 0)
        return;
    context.save();
    context.lineWidth = 3;
    context.strokeStyle = "#182c3a";
    context.beginPath();
    context.arc(0, 0, player.radius + 12, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = "#8bdcff";
    context.shadowColor = "#8bdcff";
    context.shadowBlur = 10;
    context.beginPath();
    context.arc(0, 0, player.radius + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, armorCharges / maxStacks));
    context.stroke();
    context.restore();
}
function drawHeroSignature() {
    const time = performance.now() / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);
    context.save();
    context.globalAlpha = 0.24 + pulse * 0.2;
    context.strokeStyle = heroColors.light;
    context.shadowColor = heroColors.main;
    context.shadowBlur = 8 + pulse * 5;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(0, 0, player.radius + 4 + pulse * 1.5, time * 0.8, time * 0.8 + Math.PI * 1.5);
    context.stroke();
    context.shadowBlur = 0;
    switch (config.heroId) {
        case "volt":
            context.save();
            context.rotate(time * 1.8);
            context.strokeStyle = "#fff1a8";
            context.lineWidth = 2;
            for (let index = 0; index < 3; index += 1) {
                context.rotate(Math.PI * 2 / 3);
                context.beginPath();
                context.moveTo(player.radius + 1, -3);
                context.lineTo(player.radius + 7, 0);
                context.lineTo(player.radius + 3, 5);
                context.stroke();
            }
            context.restore();
            break;
        case "moss":
            context.fillStyle = "#c8f58a";
            for (let index = 0; index < 4; index += 1) {
                const angle = time * 0.9 + index * Math.PI / 2;
                const x = Math.cos(angle) * (player.radius + 7);
                const y = Math.sin(angle) * (player.radius + 7);
                context.save();
                context.translate(x, y);
                context.rotate(angle);
                context.beginPath();
                context.ellipse(0, 0, 3, 6, 0, 0, Math.PI * 2);
                context.fill();
                context.restore();
            }
            break;
        case "luna":
            context.strokeStyle = "#e5dcff";
            context.lineWidth = 2;
            context.beginPath();
            context.arc(0, 0, player.radius + 8, time * 0.45, time * 0.45 + Math.PI * 1.25);
            context.stroke();
            context.fillStyle = "#fff4bf";
            context.beginPath();
            context.arc(Math.cos(time) * 25, Math.sin(time) * 25, 2.5, 0, Math.PI * 2);
            context.fill();
            break;
        case "tech":
            context.strokeStyle = "#7df9ff";
            context.lineWidth = 2;
            context.setLineDash([4, 5]);
            context.beginPath();
            context.arc(0, 0, player.radius + 8, -time * 0.6, -time * 0.6 + Math.PI * 1.2);
            context.stroke();
            context.setLineDash([]);
            for (let corner = 0; corner < 4; corner += 1) {
                context.save();
                context.rotate(time * 0.25 + corner * Math.PI / 2);
                context.strokeRect(player.radius + 3, -3, 5, 6);
                context.restore();
            }
            break;
        case "pipa":
            context.strokeStyle = "#ffe4a6";
            context.fillStyle = "#ffe4a6";
            context.lineWidth = 2;
            for (let index = 0; index < 3; index += 1) {
                const angle = time * 0.75 + index * Math.PI * 2 / 3;
                const x = Math.cos(angle) * (player.radius + 8);
                const y = Math.sin(angle) * (player.radius + 8);
                context.beginPath();
                context.arc(x, y, 2.5, 0, Math.PI * 2);
                context.fill();
                context.beginPath();
                context.moveTo(x + 2, y);
                context.lineTo(x + 2, y - 7);
                context.stroke();
            }
            break;
        case "volt2":
            context.strokeStyle = "#ffb5fa";
            context.lineWidth = 2;
            context.beginPath();
            for (let index = 0; index <= 16; index += 1) {
                const x = -15 + index * 2;
                const y = Math.sin(time * 6 + index * 0.7) * 3;
                if (index === 0)
                    context.moveTo(x, y);
                else
                    context.lineTo(x, y);
            }
            context.stroke();
            break;
        case "sakura":
            context.fillStyle = "#ffd2e6";
            for (let index = 0; index < 5; index += 1) {
                const angle = -time * 0.65 + index * Math.PI * 2 / 5;
                context.beginPath();
                context.ellipse(Math.cos(angle) * (player.radius + 8), Math.sin(angle) * (player.radius + 8), 2.5, 5, angle, 0, Math.PI * 2);
                context.fill();
            }
            break;
        case "jianghu":
            context.save();
            context.rotate(time * 0.55);
            context.strokeStyle = "#e8d5a5";
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(-13, 11);
            context.lineTo(13, -11);
            context.moveTo(-11, -13);
            context.lineTo(11, 13);
            context.stroke();
            context.restore();
            break;
        case "skater":
            context.strokeStyle = "#ffcf77";
            context.lineWidth = 3;
            context.beginPath();
            context.ellipse(0, player.radius + 8 + Math.sin(time * 7) * 1.5, 17, 3, 0, 0, Math.PI * 2);
            context.stroke();
            break;
        case "bball":
            context.strokeStyle = "#ffb171";
            context.lineWidth = 1.5;
            context.beginPath();
            context.arc(0, 0, player.radius + 7, -time * 0.8, -time * 0.8 + Math.PI * 1.2);
            context.moveTo(-6, -3);
            context.quadraticCurveTo(0, 0, 6, 3);
            context.moveTo(-2, -7);
            context.quadraticCurveTo(-5, 0, -2, 7);
            context.stroke();
            break;
        case "dual_tone":
            context.strokeStyle = "#ffb6e4";
            context.lineWidth = 2;
            context.beginPath();
            context.arc(-7, 0, 14 + pulse * 2, -Math.PI / 2, Math.PI / 2);
            context.stroke();
            context.strokeStyle = "#b9eaff";
            context.beginPath();
            context.arc(7, 0, 14 + (1 - pulse) * 2, Math.PI / 2, Math.PI * 1.5);
            context.stroke();
            break;
        case "star_messenger":
            context.save();
            context.rotate(-time * 0.7);
            context.strokeStyle = "#ffe9a8";
            context.lineWidth = 1.5;
            context.beginPath();
            context.moveTo(0, -9);
            context.lineTo(2.5, -2.5);
            context.lineTo(9, 0);
            context.lineTo(2.5, 2.5);
            context.lineTo(0, 9);
            context.lineTo(-2.5, 2.5);
            context.lineTo(-9, 0);
            context.lineTo(-2.5, -2.5);
            context.closePath();
            context.stroke();
            context.restore();
            break;
        case "grapple":
            context.strokeStyle = "#ffd2a3";
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(0, -player.radius - 3);
            context.quadraticCurveTo(18, -player.radius - 13, 13, -player.radius - 1);
            context.lineTo(9, -player.radius - 6);
            context.moveTo(13, -player.radius - 1);
            context.lineTo(19, -player.radius - 2);
            context.stroke();
            break;
        case "it_teacher":
            context.save();
            context.rotate(-time * 0.55);
            context.strokeStyle = "#ffcf70";
            context.globalAlpha = 0.62;
            context.lineWidth = 1.5;
            context.setLineDash([5, 7]);
            context.beginPath();
            context.arc(0, 0, player.radius + 12, 0, Math.PI * 2);
            context.stroke();
            context.setLineDash([]);
            for (let index = 0; index < 3; index += 1) {
                const angle = time * 0.7 + index * Math.PI * 2 / 3;
                drawPaybackShard(Math.cos(angle) * (player.radius + 13), Math.sin(angle) * (player.radius + 13), 4 + pulse * 1.5, time * 1.8 + angle, 0.75 + pulse * 0.2);
            }
            context.restore();
            if (superCounterStacks > 0) {
                context.globalAlpha = 0.75;
                context.fillStyle = "#fff2c7";
                context.font = "bold 9px sans-serif";
                context.textAlign = "center";
                context.fillText(`×${superCounterStacks}`, 0, player.radius + 19);
            }
            break;
        case "candy_girl":
            for (let index = 0; index < 3; index += 1) {
                const angle = -time * 0.8 + index * Math.PI * 2 / 3;
                const radius = player.radius + 12 + Math.sin(time * 3 + index) * 2;
                drawWrappedCandy(Math.cos(angle) * radius, Math.sin(angle) * radius, 7 + pulse, time * 1.4 + angle, 0.72 + pulse * 0.25);
            }
            context.globalAlpha = 0.3 + pulse * 0.2;
            context.strokeStyle = "#ffd6ec";
            context.lineWidth = 1.5;
            context.beginPath();
            context.arc(0, 0, player.radius + 17 + pulse * 2, time * 0.45, time * 0.45 + Math.PI * 1.35);
            context.stroke();
            break;
        case "blood_reaper":
            context.save();
            context.strokeStyle = "#ff526f";
            context.shadowColor = "#ff526f";
            context.shadowBlur = 10;
            context.globalAlpha = 0.72;
            context.lineWidth = 2;
            context.beginPath();
            context.arc(0, 0, player.radius + 6, -0.5, 1.95);
            context.stroke();
            context.translate(Math.cos(time * 0.75) * 20, Math.sin(time * 0.75) * 14);
            context.rotate(time * 0.75);
            context.lineWidth = 3;
            context.beginPath();
            context.arc(0, 0, 8, -1.2, 1.1);
            context.stroke();
            context.strokeStyle = "#ffdce2";
            context.lineWidth = 1.5;
            context.beginPath();
            context.moveTo(-2, 8);
            context.lineTo(6, -8);
            context.stroke();
            context.restore();
            break;
        case "void_bastion":
            context.globalAlpha = 0.55;
            context.strokeStyle = "#d8f3ff";
            context.shadowColor = "#70c6ff";
            context.shadowBlur = 8;
            context.lineWidth = 2;
            context.beginPath();
            for (let corner = 0; corner < 6; corner += 1) {
                const angle = -Math.PI / 2 + corner * Math.PI / 3 + time * 0.25;
                const x = Math.cos(angle) * 14;
                const y = Math.sin(angle) * 14;
                if (corner === 0)
                    context.moveTo(x, y);
                else
                    context.lineTo(x, y);
            }
            context.closePath();
            context.stroke();
            break;
        case "light_dark":
            context.lineWidth = 2.5;
            context.strokeStyle = "#ffe9a8";
            context.beginPath();
            context.arc(0, 0, player.radius + 8, time * 0.5, time * 0.5 + Math.PI);
            context.stroke();
            context.strokeStyle = "#c3a3ff";
            context.beginPath();
            context.arc(0, 0, player.radius + 8, time * 0.5 + Math.PI, time * 0.5 + Math.PI * 2);
            context.stroke();
            break;
        case "dualblade":
            context.save();
            context.rotate(time * 0.4);
            context.strokeStyle = "#dcfff8";
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(-15, -20);
            context.lineTo(15, 20);
            context.moveTo(15, -20);
            context.lineTo(-15, 20);
            context.stroke();
            context.restore();
            break;
    }
    context.restore();
}
function drawMovementWake() {
    const speed = Math.hypot(movementVelocity.x, movementVelocity.y);
    if (speed < 32)
        return;
    const directionX = movementVelocity.x / speed;
    const directionY = movementVelocity.y / speed;
    const perpendicularX = -directionY;
    const perpendicularY = directionX;
    const speedRatio = Math.min(1, speed / Math.max(1, player.speed));
    context.save();
    context.globalAlpha = 0.1 + speedRatio * 0.1;
    context.strokeStyle = heroColors.light;
    context.shadowColor = heroColors.main;
    context.shadowBlur = 10;
    context.lineCap = "round";
    context.lineWidth = 2;
    for (let streak = -1; streak <= 1; streak += 1) {
        const side = streak * 6;
        const back = player.radius + 5 + Math.sin(performance.now() / 90 + streak) * 2;
        const startX = -directionX * back + perpendicularX * side;
        const startY = -directionY * back + perpendicularY * side;
        const length = 8 + speedRatio * 13;
        context.beginPath();
        context.moveTo(startX, startY);
        context.lineTo(startX - directionX * length, startY - directionY * length);
        context.stroke();
    }
    context.restore();
}
function drawPlayerActionMotion() {
    if (attackMotionRemaining > 0) {
        const progress = 1 - attackMotionRemaining / 0.26;
        const strength = Math.sin(Math.PI * progress);
        context.save();
        context.rotate(attackMotionAngle + (progress - 0.5) * 0.8);
        context.globalAlpha = strength * 0.92;
        context.strokeStyle = heroColors.light;
        context.shadowColor = heroColors.main;
        context.shadowBlur = 16;
        context.lineWidth = 3 + strength * 2;
        context.lineCap = "round";
        context.beginPath();
        context.moveTo(player.radius - 1, -player.radius * 0.72);
        context.quadraticCurveTo(player.radius + 22 + strength * 8, 0, player.radius - 1, player.radius * 0.72);
        context.stroke();
        context.globalAlpha = strength * 0.65;
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(player.radius + 4, -player.radius * 0.5);
        context.lineTo(player.radius + 22 + strength * 8, 0);
        context.lineTo(player.radius + 4, player.radius * 0.5);
        context.stroke();
        if (config.heroId === "candy_girl") {
            drawWrappedCandy(player.radius + 23 + strength * 8, 0, 6 + strength * 2, progress * Math.PI * 3, strength);
        }
        else if (config.heroId === "it_teacher") {
            drawPaybackShard(player.radius + 22 + strength * 8, 0, 5 + strength * 2, progress * Math.PI * 2, strength);
        }
        context.restore();
    }
    if (skillMotionRemaining > 0) {
        const progress = 1 - skillMotionRemaining / 0.42;
        const strength = Math.sin(Math.PI * progress);
        context.save();
        context.globalAlpha = strength * 0.48;
        context.strokeStyle = heroColors.light;
        context.shadowColor = heroColors.main;
        context.shadowBlur = 18;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(0, 0, player.radius + 8 + progress * 24, 0, Math.PI * 2);
        context.stroke();
        context.rotate(skillMotionAngle);
        context.globalAlpha = strength * 0.72;
        context.lineWidth = 2.5;
        for (let ray = -1; ray <= 1; ray += 1) {
            const side = ray * 7;
            context.beginPath();
            context.moveTo(player.radius + 5, side);
            context.lineTo(player.radius + 16 + progress * 22, side);
            context.stroke();
        }
        context.restore();
    }
    if (damageFlashRemaining > 0) {
        context.save();
        context.globalAlpha = Math.min(0.55, damageFlashRemaining / 0.18 * 0.55);
        context.fillStyle = "#ff4268";
        context.shadowColor = "#ff4268";
        context.shadowBlur = 18;
        context.beginPath();
        context.arc(0, 0, player.radius + 3, 0, Math.PI * 2);
        context.fill();
        context.restore();
    }
}
function drawPlayer() {
    const leapProgress = grappleLeap
        ? Math.max(0, Math.min(1, grappleLeap.elapsed / grappleLeap.duration))
        : 0;
    const hookProgress = grappleHook?.phase === "reel"
        ? Math.max(0, Math.min(1, grappleHook.elapsed / grappleHook.duration))
        : 0;
    const lift = grappleLeap
        ? Math.sin(leapProgress * Math.PI) * 58
        : grappleHook?.phase === "reel"
            ? Math.sin(hookProgress * Math.PI) * (grappleHook.rooftopTransfer ? 46 : 30)
            : 0;
    const speed = Math.hypot(movementVelocity.x, movementVelocity.y);
    const speedRatio = Math.min(1, speed / Math.max(1, player.speed));
    const animationTime = performance.now() / 1000;
    const gait = animationTime * (5 + speedRatio * 9);
    const deathProgress = deathEffectStartedAt > 0
        ? Math.max(0, Math.min(1, (performance.now() - deathEffectStartedAt) / 1800))
        : 0;
    const bob = speed > 16
        ? Math.sin(gait) * 2.8 * speedRatio
        : config.heroId === "candy_girl"
            ? Math.sin(animationTime * 3.4) * 1.8
            : Math.sin(animationTime * 2.2) * 0.7;
    const moveAngle = Math.atan2(movementVelocity.y, movementVelocity.x);
    const facingAngle = Math.atan2(facing.y, facing.x);
    const turnDelta = Math.atan2(Math.sin(moveAngle - facingAngle), Math.cos(moveAngle - facingAngle));
    const lean = speed > 16 ? -turnDelta * 0.14 + Math.sin(gait) * 0.025 * speedRatio : 0;
    context.save();
    context.globalAlpha = Math.max(0.28, 1 - lift / 90);
    context.fillStyle = "#0009";
    context.beginPath();
    context.ellipse(player.x + 3, player.y + 17, 22 - lift * 0.08 + speedRatio * 2, 10 - lift * 0.035, 0, 0, Math.PI * 2);
    context.fill();
    if (grappleLeap || (grappleHook && grappleHook.phase === "reel")) {
        const pulse = 1 + Math.sin((grappleLeap?.elapsed || grappleHook?.elapsed || 0) * 20) * 0.08;
        context.globalAlpha = 0.22;
        context.strokeStyle = "#ffd9a8";
        context.lineWidth = 2;
        context.beginPath();
        context.ellipse(player.x, player.y + 9, (player.radius + 9) * pulse, 7 * pulse, 0, 0, Math.PI * 2);
        context.stroke();
    }
    context.restore();
    context.save();
    context.translate(player.x, player.y - lift + bob);
    if (deathProgress > 0) {
        context.globalAlpha = 1 - deathProgress;
        context.rotate(deathProgress * 0.9);
        context.scale(1 + deathProgress * 0.5, 1 + deathProgress * 0.5);
        context.save();
        context.globalAlpha = 0.5 * (1 - deathProgress);
        context.strokeStyle = heroColors.light;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(0, 0, player.radius + 10 + deathProgress * 50, 0, Math.PI * 2);
        context.stroke();
        context.restore();
    }
    drawBastionFieldEffects();
    drawMovementWake();
    context.save();
    context.rotate(lean);
    context.scale(1 + Math.sin(gait) * speedRatio * 0.025, 1 - Math.sin(gait) * speedRatio * 0.025);
    context.fillStyle = heroColors.dark;
    if (afterimageDash || grappleLeap || grappleHook?.phase === "reel") {
        context.shadowColor = afterimageDash ? "#49e6e0" : "#ff8a3d";
        context.shadowBlur = 18;
        context.strokeStyle = afterimageDash ? "#d4fffb" : "#ffe5c7";
        context.lineWidth = 2.5;
        context.beginPath();
        context.arc(0, 0, player.radius + 7, 0, Math.PI * 2);
        context.stroke();
        context.shadowBlur = 0;
    }
    context.beginPath();
    context.arc(0, 0, player.radius + 4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = heroColors.main;
    context.beginPath();
    context.arc(0, 0, player.radius, 0, Math.PI * 2);
    context.fill();
    drawHeroSignature();
    context.fillStyle = heroColors.light;
    context.font = "bold 18px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(config.initial, 0, 1);
    context.restore();
    drawPlayerActionMotion();
    drawEffectIndicators(0, 0, statusEffects);
    drawPassiveProgress();
    context.restore();
    context.save();
    context.fillStyle = "#f1f5f9";
    context.globalAlpha = 1 - deathProgress;
    context.font = "12px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(config.playerName || config.name, player.x, player.y - lift + bob - 34);
    context.restore();
}
const HERO_SPEECH_KINDS = ["idle", "attack", "skill", "kill", "death"];
const HERO_SPEECH_CHAR_INTERVAL = 0.055;
const HERO_SPEECH_HOLD = 2.2;
const HERO_SPEECH_FADE = 0.35;
const HERO_SPEECH_COOLDOWN = {
    idle: 3, attack: 7, skill: 4.5, kill: 9, death: 0,
};
const HERO_SPEECH_PRIORITY = {
    idle: 0, attack: 1, kill: 2, skill: 3, death: 4,
};
const heroSpeechLines = {
    idle: [], attack: [], skill: [], kill: [], death: [],
};
HERO_SPEECH_KINDS.forEach((kind) => {
    const lines = locale.hero_lines?.[config.heroId]?.[kind];
    heroSpeechLines[kind] = Array.isArray(lines) ? lines : [];
});
const heroSpeechState = {
    text: "",
    chars: [],
    revealed: 0,
    charTimer: 0,
    holdTimer: 0,
    fadeTimer: 0,
    kind: "",
    cooldown: 1.2,
    idleTimer: 0,
    lastActionTimer: 0,
    cursor: { idle: 0, attack: 0, skill: 0, kill: 0, death: 0 },
    deathText: "",
    deathChars: [],
    deathRevealed: 0,
    deathTimer: 0,
};
const deathQuoteEl = document.getElementById("run-death-quote");
if (deathQuoteEl)
    deathQuoteEl.style.setProperty("--hero-main", heroColors.main);
/** 气泡是否仍在「打字或停留」阶段：此期间高优先级台词不会打断它。 */
function heroSpeechVisible() {
    return !!heroSpeechState.text && (heroSpeechState.revealed < heroSpeechState.chars.length ||
        heroSpeechState.holdTimer < HERO_SPEECH_HOLD);
}
function triggerHeroSpeech(kind) {
    if (runEnded || heroSpeechVisible() || heroSpeechState.cooldown > 0)
        return false;
    if (heroSpeechState.kind && HERO_SPEECH_PRIORITY[kind] <= HERO_SPEECH_PRIORITY[heroSpeechState.kind])
        return false;
    const lines = heroSpeechLines[kind];
    if (!lines.length)
        return false;
    const text = lines[heroSpeechState.cursor[kind] % lines.length];
    heroSpeechState.cursor[kind] += 1;
    heroSpeechState.text = text;
    heroSpeechState.chars = Array.from(text);
    heroSpeechState.revealed = 0;
    heroSpeechState.charTimer = 0;
    heroSpeechState.holdTimer = 0;
    heroSpeechState.fadeTimer = 0;
    heroSpeechState.kind = kind;
    heroSpeechState.cooldown = HERO_SPEECH_COOLDOWN[kind];
    heroSpeechState.lastActionTimer = 0;
    heroSpeechState.idleTimer = 0;
    return true;
}
/** 待机时隔一段时间自言自语；刚打完仗时不抢话。 */
function updateHeroSpeechIdle(dt) {
    heroSpeechState.lastActionTimer += dt;
    heroSpeechState.idleTimer += dt;
    if (heroSpeechState.kind === "death")
        return;
    const idleGap = 11 + (heroSpeechState.cursor.idle % 3) * 2;
    if (heroSpeechState.idleTimer < idleGap || heroSpeechState.lastActionTimer < 3.5)
        return;
    if (triggerHeroSpeech("idle"))
        heroSpeechState.idleTimer = 0;
}
/** 推进气泡逐字输出、停留淡出与死亡界面台词打字。 */
function advanceHeroSpeech(dt) {
    if (heroSpeechState.cooldown > 0)
        heroSpeechState.cooldown = Math.max(0, heroSpeechState.cooldown - dt);
    if (heroSpeechState.text) {
        if (heroSpeechState.revealed < heroSpeechState.chars.length) {
            heroSpeechState.charTimer += dt;
            while (heroSpeechState.charTimer >= HERO_SPEECH_CHAR_INTERVAL && heroSpeechState.revealed < heroSpeechState.chars.length) {
                heroSpeechState.charTimer -= HERO_SPEECH_CHAR_INTERVAL;
                heroSpeechState.revealed += 1;
            }
        }
        else {
            heroSpeechState.holdTimer += dt;
            if (heroSpeechState.holdTimer >= HERO_SPEECH_HOLD) {
                heroSpeechState.fadeTimer += dt;
                if (heroSpeechState.fadeTimer >= HERO_SPEECH_FADE) {
                    heroSpeechState.text = "";
                    heroSpeechState.chars = [];
                    heroSpeechState.revealed = 0;
                    heroSpeechState.holdTimer = 0;
                    heroSpeechState.fadeTimer = 0;
                    heroSpeechState.kind = "";
                }
            }
        }
    }
    if (heroSpeechState.deathText && deathQuoteEl) {
        if (heroSpeechState.deathRevealed < heroSpeechState.deathChars.length) {
            heroSpeechState.deathTimer += dt;
            while (heroSpeechState.deathTimer >= HERO_SPEECH_CHAR_INTERVAL && heroSpeechState.deathRevealed < heroSpeechState.deathChars.length) {
                heroSpeechState.deathTimer -= HERO_SPEECH_CHAR_INTERVAL;
                heroSpeechState.deathRevealed += 1;
            }
        }
        const shown = heroSpeechState.deathChars.slice(0, heroSpeechState.deathRevealed).join("");
        const cursor = heroSpeechState.deathRevealed < heroSpeechState.deathChars.length ? "▍" : "";
        deathQuoteEl.textContent = shown + cursor;
    }
}
/** 阵亡/失败结算时在死亡界面逐字显示该英雄的专属台词。 */
function startHeroDeathQuote() {
    const lines = heroSpeechLines.death;
    if (!lines.length || !deathQuoteEl)
        return;
    const text = lines[heroSpeechState.cursor.death % lines.length];
    heroSpeechState.cursor.death += 1;
    heroSpeechState.deathText = text;
    heroSpeechState.deathChars = Array.from(text);
    heroSpeechState.deathRevealed = 0;
    heroSpeechState.deathTimer = 0;
    heroSpeechState.text = "";
    heroSpeechState.kind = "death";
    deathQuoteEl.textContent = "";
    deathQuoteEl.hidden = false;
    deathQuoteEl.style.setProperty("--hero-main", heroColors.main);
}
function drawHeroSpeechBubble() {
    if (runEnded || !heroSpeechState.text)
        return;
    const shown = heroSpeechState.chars.slice(0, heroSpeechState.revealed).join("");
    if (!shown)
        return;
    const alpha = heroSpeechState.fadeTimer > 0
        ? Math.max(0, 1 - heroSpeechState.fadeTimer / HERO_SPEECH_FADE)
        : 1;
    if (alpha <= 0)
        return;
    context.save();
    context.globalAlpha = alpha;
    context.font = "bold 14px sans-serif";
    const maxWidth = 250;
    const rows = [];
    let row = "";
    for (const ch of Array.from(shown)) {
        if (ch === "\n" || (row && context.measureText(row + ch).width > maxWidth)) {
            if (row)
                rows.push(row);
            row = ch === "\n" ? "" : ch;
        }
        else {
            row += ch;
        }
        if (rows.length >= 2)
            break;
    }
    if (rows.length < 2 && row)
        rows.push(row);
    const textWidth = rows.reduce((width, line) => Math.max(width, context.measureText(line).width), 0);
    const boxW = Math.min(maxWidth + 20, Math.max(76, textWidth + 24));
    const boxH = rows.length * 20 + 14;
    const left = Math.max(camera.x + 10, Math.min(player.x - boxW / 2, camera.x + window.innerWidth - boxW - 10));
    const top = Math.max(camera.y + 10, player.y - 66 - boxH);
    const radius = 12;
    context.beginPath();
    context.moveTo(left + radius, top);
    context.lineTo(left + boxW - radius, top);
    context.quadraticCurveTo(left + boxW, top, left + boxW, top + radius);
    context.lineTo(left + boxW, top + boxH - radius);
    context.quadraticCurveTo(left + boxW, top + boxH, left + boxW - radius, top + boxH);
    context.lineTo(left + radius, top + boxH);
    context.quadraticCurveTo(left, top + boxH, left, top + boxH - radius);
    context.lineTo(left, top + radius);
    context.quadraticCurveTo(left, top, left + radius, top);
    context.closePath();
    context.fillStyle = "#10131ee8";
    context.fill();
    context.strokeStyle = heroColors.main;
    context.lineWidth = 2;
    context.shadowColor = heroColors.main;
    context.shadowBlur = 10;
    context.stroke();
    context.shadowBlur = 0;
    if (player.x >= left + 12 && player.x <= left + boxW - 12 && top + boxH + 10 < player.y) {
        context.beginPath();
        context.moveTo(player.x - 7, top + boxH - 1);
        context.lineTo(player.x + 7, top + boxH - 1);
        context.lineTo(player.x, top + boxH + 9);
        context.closePath();
        context.fillStyle = "#10131ee8";
        context.fill();
        context.stroke();
    }
    context.fillStyle = "#f8fafc";
    context.textAlign = "left";
    context.textBaseline = "middle";
    rows.forEach((line, index) => {
        context.fillText(line, left + 12, top + 17 + index * 20);
    });
    context.restore();
}
function drawPassiveProgress() {
    const meter = getPassiveMeter();
    const progress = Math.max(0, Math.min(1, meter.progress));
    const radius = player.radius + 6;
    const startAngle = 0.2;
    const endAngle = Math.PI - 0.2;
    context.save();
    context.lineWidth = 3;
    context.strokeStyle = "#10131eee";
    context.beginPath();
    context.arc(0, 0, radius, startAngle, endAngle);
    context.stroke();
    context.strokeStyle = meter.color;
    context.shadowColor = context.strokeStyle;
    context.shadowBlur = 8;
    context.beginPath();
    context.arc(0, 0, radius, startAngle, startAngle + (endAngle - startAngle) * progress);
    context.stroke();
    context.shadowBlur = 0;
    context.fillStyle = "#f1f5f9";
    context.font = "bold 12px sans-serif";
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    context.fillText(meter.value, radius + 7, radius + 3);
    context.restore();
}
function getPassiveMeter() {
    const cycleProgress = (stacks) => (stacks % 10) / 10;
    switch (heroPassive.id) {
        case "volt_limit_break":
            return { value: String(passiveState.basicAttacks), progress: cycleProgress(passiveState.basicAttacks), color: "#ff4fa3" };
        case "moss_gift": {
            const stacks = Math.max(0, Math.round((playerState.lifesteal - 0.1) / 0.01));
            return { value: String(stacks), progress: cycleProgress(passiveState.kills), color: "#b7ef55" };
        }
        case "luna_expansion": {
            const stacks = Math.round(playerState.passiveRangeBonus / 5);
            return { value: String(stacks), progress: cycleProgress(stacks), color: "#8c9aff" };
        }
        case "tech_overclock":
            return { value: String(passiveState.techBonus), progress: (passiveState.kills % 20) / 20, color: "#49e6e0" };
        case "pipa_endless": {
            const frenzyGoal = heroPassive.frenzy_kills || 1;
            const minionGoal = heroPassive.minion_kills || 1;
            return {
                value: String(passiveState.minionBonus),
                progress: Math.max((passiveState.frenzyKills % frenzyGoal) / frenzyGoal, (passiveState.minionKills % minionGoal) / minionGoal),
                color: "#f1b95b",
            };
        }
        case "volt2_resonance": {
            const stacks = enemies.reduce((maximum, enemy) => Math.max(maximum, enemy.resonanceStacks || 0), 0);
            return {
                value: String(stacks),
                progress: stacks / Math.max(1, heroPassive.stack_required || 3),
                color: "#ff5cf0",
            };
        }
        case "sakura_ignite": {
            const maximumBurn = enemies.reduce((maximum, enemy) => enemy.effects["引燃"] > 0 ? Math.max(maximum, enemy.igniteDamage || 0) : maximum, 0);
            const base = Math.max(1, playerState.maxHp * (heroPassive.ignite_dps_ratio || 0.05));
            const scale = heroPassive.ignite_bonus_scale || 1.1;
            const cap = heroPassive.ignite_max_scale || 4;
            const stacks = maximumBurn > base && scale > 1 ? Math.round(Math.log(maximumBurn / base) / Math.log(scale)) : 0;
            return { value: String(stacks), progress: maximumBurn / (base * cap), color: "#ff8fc4" };
        }
        case "jianghu_execute": {
            const target = nearestEnemy(getPlayerAttackRange());
            const chance = target && target.maxHp > 0
                ? Math.min(0.95, Math.max(0, 1 - target.hp / target.maxHp) * 100 * (heroPassive.execute_per_percent || 0))
                : 0;
            return { value: String(Math.round(chance * 100)), progress: chance / 0.95, color: "#ffd98e" };
        }
        case "skater_momentum":
            return { value: String(passiveState.basicAttacks), progress: cycleProgress(passiveState.basicAttacks), color: "#ff8a00" };
        case "bball_magazine":
            return {
                value: bballInfiniteAmmo ? "∞" : String(bballMagazine),
                progress: bballInfiniteAmmo ? 1 : bballMagazine / Math.max(1, bballMagazineMax),
                color: "#ff8a5b",
            };
        case "dual_tone_forms":
            return { value: dualToneForm === "guqin" ? "1" : "2", progress: dualToneForm === "guqin" ? 0.5 : 1, color: dualToneColor() };
        case "star_energy":
            return { value: String(starEnergy), progress: starEmpowered ? 1 : starEnergy / 6, color: "#8bdcff" };
        case "dualblade_fast":
            return {
                value: dualbladeFastTimer > 0 ? `${dualbladeFastTimer.toFixed(1)}s` : String(dualbladeAttackCount),
                progress: dualbladeFastTimer > 0 ? 1 : dualbladeAttackCount / (heroPassive.attack_required || 10),
                color: "#58e6d2",
            };
        case "it_payback": {
            const required = Math.max(1, heroPassive.shards_per_stack || 5);
            return {
                value: String(superCounterStacks),
                progress: (paybackShardTotal % required) / required,
                color: "#f7b32b",
            };
        }
        case "candy_girl_sugar": {
            const required = Math.max(1, heroPassive.every_kills || 10);
            return {
                value: String(passiveState.kills % required),
                progress: (passiveState.kills % required) / required,
                color: "#ff9ecb",
            };
        }
        case "grapple_perch":
            return {
                value: String(grappleEnergyStacks),
                progress: cycleProgress(grappleEnergyStacks),
                color: "#ff8a3d",
            };
        case "blood_reaper_passive":
            return {
                value: String(passiveState.kills),
                progress: cycleProgress(passiveState.kills),
                color: "#ff526f",
            };
        case "absolute_armor": {
            const maxStacks = Math.max(1, heroPassive.armor_max_stacks || 10);
            return {
                value: String(armorCharges),
                progress: Math.min(1, armorCharges / maxStacks),
                color: "#8bdcff",
            };
        }
        case "ld_duality_charge": {
            const maxTotal = Math.max(1, ldChargeMax * 2);
            return {
                value: `${ldLightCharge}/${ldDarkCharge}`,
                progress: Math.min(1, (ldLightCharge + ldDarkCharge) / maxTotal),
                color: ldLightCharge > 0 ? "#ffe9a8" : (ldDarkCharge > 0 ? "#b388ff" : "#b9b6ff"),
            };
        }
        case "band_rock_roll": {
            const maxStacks = Math.max(1, heroPassive.max_stacks || 100);
            return {
                value: String(bandStacks),
                progress: Math.min(1, bandStacks / maxStacks),
                color: bandStacks >= maxStacks ? "#ffe066" : "#ff5c93",
            };
        }
        default:
            return { value: "0", progress: 0, color: heroColors.main };
    }
}
function drawRemotePlayers() {
    remotePlayers.forEach((remote) => {
        const remoteColor = rosterPalette(remote.hero_id);
        context.save();
        context.translate(remote.x, remote.y);
        context.fillStyle = "#0009";
        context.beginPath();
        context.ellipse(2, 14, 20, 9, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = remoteColor.dark;
        context.beginPath();
        context.arc(0, 0, 22, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = remoteColor.main;
        context.beginPath();
        context.arc(0, 0, 18, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = remoteColor.light;
        context.font = "bold 16px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(remote.initial, 0, 1);
        context.fillStyle = "#10131e";
        context.fillRect(-24, 22, 48, 5);
        const healthCapacity = remote.max_hp + remote.shield;
        context.fillStyle = remote.hp > remote.max_hp * 0.4 ? "#49e6e0" : "#ff668d";
        context.fillRect(-24, 22, 48 * Math.max(0, remote.hp) / healthCapacity, 5);
        if (remote.shield > 0) {
            context.fillStyle = "#ffffff";
            context.fillRect(-24 + 48 * remote.hp / healthCapacity, 22, 48 * remote.shield / healthCapacity, 5);
        }
        if (remote.invulnerable) {
            context.shadowColor = "#49e6e0";
            context.shadowBlur = 18;
            context.strokeStyle = "#d4fffb";
            context.lineWidth = 2;
            context.beginPath();
            context.arc(0, 0, 25, 0, Math.PI * 2);
            context.stroke();
            context.shadowBlur = 0;
        }
        context.fillStyle = "#f1f5f9";
        context.font = "12px sans-serif";
        context.fillText(`${remote.name} ${remote.hp}${remote.shield > 0 ? `+${remote.shield}` : ""}/${remote.max_hp}`, 0, -33);
        drawEffectIndicators(0, 0, remote.effects);
        context.restore();
    });
    if (config.multiplayer) {
        peerList.hidden = remotePlayers.size === 0;
        peerList.textContent = remotePlayers.size
            ? tx(t("mp.party_roster", { count: remotePlayers.size, names: [...remotePlayers.values()].map((item) => item.name).join(locale.lobby.player_separator) }))
            : tx("等待其他玩家同步位置…");
    }
}
async function syncMultiplayer(fromRetry = false) {
    if (!config.multiplayer || syncPending || (onlineDuel && runEnded))
        return;
    syncPending = true;
    if (fromRetry)
        updateBattleCallChip("running", battleCallCopy.connecting);
    const attacksToSend = pendingPvpAttacks.slice();
    try {
        const response = await fetch(`/api/mp/rooms/${encodeURIComponent(config.multiplayer.room_id)}/sync`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                player_id: config.multiplayer.player_id,
                x: player.x,
                y: player.y,
                attacks: attacksToSend,
            }),
        });
        const result = await response.json();
        if (!response.ok || !result.ok)
            throw new Error(result.error || "联机同步失败。");
        const updatedPlayers = result.players || [];
        updatedPlayers.forEach((item) => {
            const previous = remotePlayers.get(item.player_id);
            if (previous && item.hp < previous.hp) {
                spawnImpact(item.x, item.y, "#ff668d");
                addFloatingText(item.x, item.y - 48, `-${previous.hp - item.hp}`, "#ff668d");
            }
            remotePlayers.set(item.player_id, item);
        });
        const activePlayerIds = new Set(updatedPlayers.map((item) => item.player_id));
        remotePlayers.forEach((_remote, id) => {
            if (!activePlayerIds.has(id))
                remotePlayers.delete(id);
        });
        const sentAttackIds = new Set(attacksToSend.map((attack) => attack.id));
        for (let index = pendingPvpAttacks.length - 1; index >= 0; index -= 1) {
            if (sentAttackIds.has(pendingPvpAttacks[index].id))
                pendingPvpAttacks.splice(index, 1);
        }
        if (result.self) {
            playerState.hp = result.self.hp;
            playerState.maxHp = result.self.max_hp;
            playerState.energy = result.self.energy;
            playerState.maxEnergy = result.self.max_energy;
            if (heroPassive.id === "star_energy") {
                starEnergy = result.self.star_energy ?? starEnergy;
                starEmpowered = starEnergy >= 6;
                starGuardCharges = result.self.star_guard_charges ?? starGuardCharges;
            }
            if (typeof result.self.grapple_leap_charges === "number" &&
                result.self.grapple_leap_charges !== grappleLeapCharges) {
                grappleLeapCharges = result.self.grapple_leap_charges;
                updateSkillButtons();
            }
            player.x = result.self.x;
            player.y = result.self.y;
            Object.keys(statusEffects).forEach((effect) => {
                if (effect === "眩晕" || effect === "禁锢" || effect === "狂舞")
                    delete statusEffects[effect];
            });
            Object.entries(result.self.effects || {}).forEach(([effect, duration]) => {
                statusEffects[effect] = Math.max(statusEffects[effect] || 0, duration);
            });
            if (playerState.hp <= 0 && !runEnded) {
                if (onlineDuel && result.winner_id) {
                    finishOnlineDuel(result.winner_id === config.multiplayer?.player_id);
                }
                else {
                    finishRun();
                }
            }
            updateHud();
        }
        if (onlineDuel && result.winner_id && !runEnded) {
            finishOnlineDuel(result.winner_id === config.multiplayer?.player_id);
        }
        if (syncErrorShown) {
            syncErrorShown = false;
            showToast("已恢复与房间的连接。");
        }
        if (battleCallChip?.dataset.status === "running" || battleCallChip?.dataset.status === "error") {
            updateBattleCallChip("done", battleCallCopy.ready);
        }
    }
    catch (error) {
        if (!syncErrorShown) {
            syncErrorShown = true;
            showToast(error instanceof Error ? error.message : "联机连接中断，请返回大厅重新加入。", "warning");
        }
        const message = error instanceof Error ? error.message : "联机连接中断，请返回大厅重新加入。";
        showBattleCallError(message, () => window.location.reload());
    }
    finally {
        syncPending = false;
    }
}
function drawMinimap() {
    const sx = minimap.width / map.width;
    const sy = minimap.height / map.height;
    miniContext.fillStyle = "#101722";
    miniContext.fillRect(0, 0, minimap.width, minimap.height);
    miniContext.fillStyle = "#283744";
    roads.forEach((road) => miniContext.fillRect(road.x * sx, road.y * sy, road.w * sx, road.h * sy));
    if (mapTheme === "airport") {
        miniContext.strokeStyle = "#8ea6a9";
        miniContext.lineWidth = 1;
        airportRunways.forEach((runway) => {
            miniContext.beginPath();
            miniContext.moveTo(runway.x * sx, runway.y * sy);
            miniContext.lineTo(runway.endX * sx, runway.endY * sy);
            miniContext.stroke();
        });
    }
    if (mapTheme === "station") {
        miniContext.strokeStyle = "#46586a";
        miniContext.lineWidth = 1;
        stationLayout.track.forEach((band) => {
            miniContext.beginPath();
            miniContext.moveTo(0, (band.y + band.h / 2) * sy);
            miniContext.lineTo(minimap.width, (band.y + band.h / 2) * sy);
            miniContext.stroke();
        });
    }
    miniContext.fillStyle = "#7d8797";
    obstacles.forEach((item) => miniContext.fillRect(item.x * sx, item.y * sy, item.w * sx, item.h * sy));
    miniContext.fillStyle = "#ffca62";
    supplies.filter((supply) => !supply.collected).forEach((supply) => {
        miniContext.fillRect(supply.x * sx - 1, supply.y * sy - 1, 3, 3);
    });
    enemies.filter((enemy) => enemy.hp > 0 && !enemy.gymRusher).forEach((enemy) => {
        const boss = enemy.kind === "boss";
        miniContext.fillStyle = boss ? "#ffcf4d" : enemy.anesthetist ? "#82f2e8" : "#ff637c";
        const dot = boss ? 7 : enemy.anesthetist ? 5 : 3;
        miniContext.fillRect(enemy.x * sx - dot / 2, enemy.y * sy - dot / 2, dot, dot);
    });
    trafficCars.forEach((car) => {
        miniContext.fillStyle = "#ffe45c";
        miniContext.fillRect(car.x * sx - 2, car.y * sy - 2, 5, 5);
    });
    harpFields.forEach((harp) => {
        miniContext.fillStyle = "#e99cff";
        miniContext.fillRect(harp.x * sx - 2, harp.y * sy - 2, 4, 4);
    });
    gymRushers.forEach((rusher) => {
        if (rusher.hp <= 0)
            return;
        miniContext.fillStyle = "#ff795d";
        miniContext.fillRect(rusher.x * sx - 2, rusher.y * sy - 2, 4, 4);
    });
    airportPlanes.forEach((plane) => {
        miniContext.fillStyle = "#fff1a3";
        miniContext.fillRect(plane.x * sx - 2, plane.y * sy - 2, 4, 4);
    });
    if (yearEndDinner) {
        miniContext.fillStyle = "#ffcf63";
        miniContext.fillRect(yearEndDinner.x * sx - 3, yearEndDinner.y * sy - 3, 6, 6);
    }
    valleyTornadoes.forEach((tornado) => {
        miniContext.fillStyle = "#c7f5ff";
        miniContext.fillRect(tornado.x * sx - 3, tornado.y * sy - 3, 6, 6);
    });
    stationTracks.forEach((state) => {
        if (!state.train)
            return;
        miniContext.fillStyle = "#ffb7d5";
        miniContext.fillRect(state.train.x * sx, state.train.y * sy, state.train.width * sx, Math.max(2, state.train.height * sy));
    });
    remotePlayers.forEach((remote) => {
        miniContext.fillStyle = rosterPalette(remote.hero_id).main;
        miniContext.fillRect(remote.x * sx - 2, remote.y * sy - 2, 5, 5);
    });
    miniContext.fillStyle = heroColors.main;
    miniContext.beginPath();
    miniContext.arc(player.x * sx, player.y * sy, 3.5, 0, Math.PI * 2);
    miniContext.fill();
    miniContext.strokeStyle = "#49e6e0";
    miniContext.lineWidth = 1;
    miniContext.strokeRect(camera.x * sx, camera.y * sy, window.innerWidth * sx, window.innerHeight * sy);
}
const battleAudio = window.GameAudio;
const battleBgmSrc = "/static/music/battle-bgm.mp3";
let lastFrameTime = 0;
let frameRequest;
function scheduleFrame() {
    if (document.hidden || frameRequest !== undefined)
        return;
    frameRequest = window.requestAnimationFrame((timestamp) => {
        frameRequest = undefined;
        drawFrame(timestamp);
    });
}
function drawFrame(timestamp) {
    if (!mapTransitionComplete && mapTransition) {
        const elapsed = performance.now() - mapTransitionStartedAt;
        if (elapsed >= 4250 && !mapTransitionLeaving) {
            mapTransitionLeaving = true;
            mapTransition.classList.add("leaving");
            mapTransitionFallbackTimer = window.setTimeout(finishMapTransition, 1000);
        }
    }
    const dt = Math.min((timestamp - (lastFrameTime || timestamp)) / 1000, 0.04);
    lastFrameTime = timestamp;
    if (mapTransitionComplete)
        updateDuelBreak(dt);
    if (mapTransitionComplete && !runEnded && !skillIsPaused()) {
        const input = movementInput();
        const dx = input.x;
        const dy = input.y;
        if (!playerMovementLocked() && !afterimageDash && !jianghuDash && (dx || dy)) {
            facing.x = dx;
            facing.y = dy;
        }
        const movementSpeed = player.speed *
            bandMoveSpeedMultiplier() *
            adrenalineMoveSpeedMultiplier() *
            terrainMovementMultiplier(player.x, player.y) *
            dualToneSpeedMultiplier() *
            ((statusEffects["加速"] || 0) > 0 ? 1.45 : 1) *
            ((statusEffects["年夜饭加速"] || 0) > 0 ? 1.2 : 1) *
            (sakuraSong && sakuraSong.remaining > 0 ? 1.5 : 1) *
            (dualbladeWindTimer > 0 ? 2 : 1) *
            techSpeedMultiplier() *
            jianghuFlightSpeedScale() *
            ((statusEffects["强力减速"] || 0) > 0 ? 0.4 : (statusEffects["减速"] || 0) > 0 ? 0.55 : 1) *
            (schoolClassDuration > 0 ? 0.4 : 1);
        if (!playerMovementLocked() && !afterimageDash && !jianghuDash && !grappleHook && !grappleLeap) {
            advancePlayerMotion(dx, dy, dt, movementSpeed);
        }
        else {
            resetPlayerMotion();
        }
        playerState.energy = Math.min(playerState.maxEnergy, playerState.energy + dt * playerState.energyRegen * grappleEnergyRegenMultiplier());
        updateCombat(dt);
        if (Math.floor(playerState.energy) !== lastHudEnergy)
            updateHud();
    }
    else {
        resetPlayerMotion();
    }
    advanceHeroSpeech(dt);
    updateCamera(dt);
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    context.save();
    context.translate(-camera.x, -camera.y);
    drawMap();
    drawWorldEffects();
    drawStarFields();
    drawSkillVisuals();
    drawPlayer();
    drawHeroSpeechBubble();
    drawRemotePlayers();
    context.restore();
    drawMinimap();
    if (config.multiplayer && timestamp - lastSync > 250) {
        lastSync = timestamp;
        void syncMultiplayer();
    }
    scheduleFrame();
}
document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        if (battleAudio)
            battleAudio.pauseBgm();
        return;
    }
    if (battleAudio)
        battleAudio.resumeBgm();
    lastFrameTime = performance.now();
    scheduleFrame();
});
function normalizeKey(key) {
    return key.length === 1 ? key.toLowerCase() : key;
}
document.addEventListener("keydown", (event) => {
    if (!mapTransitionComplete) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
    }
}, true);
document.addEventListener("keydown", (event) => {
    if (runEnded)
        return;
    if (event.key === "Escape" || event.key.toLowerCase() === "p") {
        event.preventDefault();
        togglePause();
        return;
    }
    if (skillIsPaused()) {
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(event.key))
            event.preventDefault();
        keys.clear();
        touchKeys.clear();
        basicAttackHeld = false;
        return;
    }
    const key = normalizeKey(event.key);
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(key)) {
        event.preventDefault();
    }
    if (event.repeat)
        return;
    if (key === "f") {
        if (collectYearEndDinner())
            return;
        collectSupply();
        return;
    }
    const skillIndex = { q: 0, e: 1, r: 2 };
    if (skillIndex[key] !== undefined) {
        // 糖糖糖糖糖：按住 Q 持续发射毒糖果，而不是一次性施放大招。
        if (key === "q" && candyRapidFire && heroPassive.id === "candy_girl_sugar") {
            keys.add(key);
            startCandyRapidFire();
            return;
        }
        castSkill(skillIndex[key]);
        return;
    }
    if (key === "z") {
        triggerFinisher();
        return;
    }
    if (key === " ") {
        // 按住空格连续普攻：keydown 立即打一下，之后由帧循环在冷却结束时续击
        keys.add(key);
        basicAttack();
        return;
    }
    keys.add(key);
});
document.addEventListener("keyup", (event) => {
    const key = normalizeKey(event.key);
    keys.delete(key);
    // 松开 Q 结束糖果女孩的持续发射，冷却按实际发射时长结算。
    if (key === "q")
        stopCandyRapidFire();
});
window.addEventListener("blur", () => {
    keys.clear();
    touchKeys.clear();
    joystickVector.x = 0;
    joystickVector.y = 0;
    joystickActive = false;
    basicAttackHeld = false;
});
// 虚拟摇杆：按住拖动输出方向向量，松手回中。pointer capture 保证划出底盘也能继续跟随。
const joystickBase = document.getElementById("joystick-base");
const joystickStick = document.getElementById("joystick-stick");
if (joystickBase && joystickStick) {
    const maxRadius = 44;
    const applyJoystick = (event) => {
        const rect = joystickBase.getBoundingClientRect();
        let dx = event.clientX - (rect.left + rect.width / 2);
        let dy = event.clientY - (rect.top + rect.height / 2);
        const length = Math.hypot(dx, dy);
        if (length > maxRadius) {
            dx = (dx / length) * maxRadius;
            dy = (dy / length) * maxRadius;
        }
        joystickVector.x = dx / maxRadius;
        joystickVector.y = dy / maxRadius;
        joystickStick.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
    };
    const resetJoystick = () => {
        joystickActive = false;
        joystickVector.x = 0;
        joystickVector.y = 0;
        joystickStick.style.transform = "translate(-50%, -50%)";
    };
    joystickBase.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        joystickActive = true;
        joystickBase.setPointerCapture(event.pointerId);
        applyJoystick(event);
    });
    joystickBase.addEventListener("pointermove", (event) => {
        if (!joystickActive)
            return;
        applyJoystick(event);
    });
    joystickBase.addEventListener("pointerup", resetJoystick);
    joystickBase.addEventListener("pointercancel", resetJoystick);
    joystickBase.addEventListener("lostpointercapture", resetJoystick);
}
touchModeToggle.addEventListener("click", () => {
    const enabled = document.body.classList.toggle("touch-mode-active");
    touchModeToggle.setAttribute("aria-pressed", String(enabled));
    if (!enabled) {
        touchKeys.clear();
        joystickVector.x = 0;
        joystickVector.y = 0;
        joystickActive = false;
    }
});
skillButtons.forEach((button, index) => {
    button.addEventListener("click", () => castSkill(index));
});
pickupPrompt.addEventListener("click", () => {
    if (!collectYearEndDinner())
        collectSupply();
});
basicAttackButton.addEventListener("click", basicAttack);
finisherHudElement()?.addEventListener("click", () => triggerFinisher());
// 按住普攻键（含触控模式）持续进攻
basicAttackButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    basicAttackButton.setPointerCapture(event.pointerId);
    basicAttackHeld = true;
    basicAttack();
});
["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
    basicAttackButton.addEventListener(type, () => { basicAttackHeld = false; });
});
retryRunButton.addEventListener("click", () => {
    if (onlineDuel)
        window.location.href = "/multiplayer?mode=duel";
    else if (config.duel)
        window.location.href = "/select?mode=duel";
    else
        window.location.reload();
});
// 剧情战斗：暂停面板的「退出本局」回到剧情页，而不是选人页
if (storyBattle) {
    const exitRunLink = document.querySelector("#exit-run");
    if (exitRunLink)
        exitRunLink.href = storyBattle.return_url;
}
pauseToggle?.addEventListener("click", togglePause);
resumeRunButton?.addEventListener("click", togglePause);
bindCoinSettlement();
updateHud();
if (isDualToneHero())
    setDualToneForm("guqin");
if (config.multiplayer) {
    mapMode.textContent = tx(t("mp.room_tag", { room: config.multiplayer.room_id }));
    peerList.hidden = false;
}
if (onlineDuel) {
    mapMode.textContent = locale.ui.MP_MODE_PVP || "1V1";
    showToast(locale.ui.MP_PVP_START || "1V1 联机对抗开始！");
}
else if (config.duel) {
    mapMode.textContent = tx("人机对抗");
    startDuelRound();
    showToast(tx("人机对抗开始！先赢下 4 分获胜，SPACE 普攻，Q / E / R 释放技能。"));
}
else if (storyBattle) {
    mapMode.textContent = arena ? t("story.tag_arena") : t("story.tag");
    showToast(t("story.hint"));
}
else {
    mapMode.textContent = mapThemeName();
    showToast(tx("探索提示：靠近闪光物资后按 F 收集；Q / E / R 释放技能。"));
}
drawMap();
scheduleFrame();
if (battleAudio && typeof battleAudio.playBgm === "function") {
    battleAudio.playBgm(battleBgmSrc);
}
/**
 * 测试钩子：只在页面显式设置 `window.__GRAPPLE_TEST_HOOK__ = true` 时挂载。
 *
 * 浏览器里不会触发（生产环境没有这个标志），所以对正式包零影响。
 * 存在的意义是让 `tests/grapple_hero.test.cjs` 能用 DOM stub 真跑一遍
 * 飞索超人的战斗逻辑，而不是只测纯函数。
 */
if (window.__GRAPPLE_TEST_HOOK__) {
    window.__grappleTest = {
        step(dt) {
            advanceHeroSpeech(dt);
            updateCombat(dt);
        },
        movePlayer(dx, dy) {
            movePlayer(dx, dy);
        },
        advancePlayerMotion(inputX, inputY, dt, maxSpeed) {
            advancePlayerMotion(inputX, inputY, dt, maxSpeed);
        },
        getMovementVelocity() {
            return { ...movementVelocity };
        },
        updateCamera(dt) {
            updateCamera(dt);
        },
        getCameraPosition() {
            return { ...camera };
        },
        basicAttack() {
            return basicAttack();
        },
        castSkill(index) {
            castSkill(index);
        },
        getPlayerX() { return player.x; },
        getPlayerY() { return player.y; },
        isDualbladeCharging() { return !!dualbladeCharge; },
        getDualbladeChargeSpeed() { return dualbladeCharge?.speed || 0; },
        drawPlayerForTest() { drawPlayer(); },
        getEnergy() { return playerState.energy; },
        setMovementInput(x, y) {
            ["a", "d", "w", "s"].forEach((key) => keys.delete(key));
            if (x < 0)
                keys.add("a");
            if (x > 0)
                keys.add("d");
            if (y < 0)
                keys.add("w");
            if (y > 0)
                keys.add("s");
        },
        setPlayerPosition(x, y) {
            player.x = x;
            player.y = y;
            resetPlayerMotion();
        },
        getOnRooftop() { return grappleOnRooftop; },
        getStacks() { return grapplePassiveState.stacks; },
        getEnergyRegenScale() { return grappleEnergyRegenScale(grapplePassiveState.stacks); },
        resetPassive() {
            grapplePassiveState.stacks = 0;
            grapplePassiveState.stackTimer = 0;
            grapplePassiveState.groundGrace = 0;
            grapplePassiveState.onRooftop = false;
            grappleEnergyStacks = 0;
        },
        getLeapCharges() { return grappleLeapCharges; },
        getLeapActive() { return !!grappleLeap; },
        getHookActive() { return !!grappleHook; },
        getHookPhase() { return grappleHook ? grappleHook.phase : "none"; },
        getHookTargetKind() { return grappleHook ? grappleHook.hitKind : "none"; },
        getGlobalStun() { return grappleHook ? grappleHook.globalStun : 0; },
        getBasicAttackCooldown() { return getBasicAttackCooldown(); },
        getSkillCooldown(skillId) { return skillCooldowns.get(skillId) || 0; },
        clearSkillCooldown(skillId) { skillCooldowns.delete(skillId); },
        getTier(skillId) { return skillProgress.get(skillId)?.tier || 1; },
        setTier(skillId, tier) {
            const progress = skillProgress.get(skillId);
            if (progress)
                progress.tier = tier;
        },
        /** 测试专用：完整模拟升阶（标记阶级 + 应用 2/3 阶 patch 到技能数值）。 */
        applySkillTier(skillId, tier) {
            const progress = skillProgress.get(skillId);
            if (progress)
                progress.tier = tier;
            const skill = config.skills.find((item) => item.id === skillId);
            if (!skill)
                return;
            for (let level = 2; level <= tier; level += 1)
                applySkillTierEffect(skill, level);
        },
        getMyriadActive() { return !!grappleMyriad; },
        spawnEnemy(x, y, hp, special) {
            const isBoss = special === "boss";
            enemies.push({
                id: `test-enemy-${enemies.length}`,
                x, y, hp, maxHp: hp,
                attackTimer: 1, attack: isBoss ? BOSS_BASE.attack : 10, speed: isBoss ? BOSS_BASE.speed : 100,
                kind: isBoss ? "boss" : special === "anesthetist" ? "doctor" : special === "gymRusher" ? "brute" : "grunt",
                anesthetist: special === "anesthetist",
                gymRusher: special === "gymRusher",
                weaponType: rollWeaponType(), poisonDamage: 0, poisonTimer: 0,
                effects: {}, experienceAwarded: false,
            });
        },
        getEnemyRoster() {
            return enemies.filter((enemy) => enemy.hp > 0).map((enemy) => ({
                kind: enemy.kind, hp: enemy.hp, maxHp: enemy.maxHp,
                attack: enemy.attack, speed: enemy.speed, x: enemy.x, y: enemy.y,
            }));
        },
        /** 按指定方向击退指定敌人，用于验证击退不会把敌人推进障碍死角。 */
        knockbackEnemyForTest(index, distance, directionX = 0, directionY = 0) {
            const enemy = enemies[index];
            if (!enemy)
                return;
            if (directionX || directionY) {
                const length = Math.hypot(directionX, directionY) || 1;
                knockbackEnemyInDirection(enemy, distance, directionX / length, directionY / length);
            }
            else {
                knockbackEnemy(enemy, distance);
            }
        },
        isEnemyBlockedForTest(x, y, radius = ENEMY_PATH_RADIUS) {
            return isEnemyPositionBlocked(x, y, radius);
        },
        getSkillExperienceForTest() {
            return { experience: skillExperience, level: skillExperienceLevel, threshold: skillExperienceThreshold };
        },
        damageEnemy(index, damage) {
            const enemy = enemies[index];
            return enemy ? damageEnemyByNpc(enemy, damage) : false;
        },
        getRunKills() { return runKills; },
        getRunKillBreakdown() { return { ...runKillBreakdown }; },
        getEnemyPosition() {
            const enemy = enemies[0];
            return enemy ? { x: enemy.x, y: enemy.y } : { x: 0, y: 0 };
        },
        getEnemyHp(index = 0) { return enemies[index]?.hp ?? 0; },
        setEnemyHpDirect(index, value) { if (enemies[index])
            enemies[index].hp = value; },
        getFinisherId() { return config.finisherId || ""; },
        getFinisherCooldown() { return finisherCooldown; },
        getAdrenalineRemaining() { return adrenalineRemaining; },
        getAdrenalineBank() { return adrenalineBank; },
        triggerFinisher() { return triggerFinisher(); },
        setFinisherCooldown(value) { finisherCooldown = value; },
        getEnemyEffects(index = 0) {
            return { ...(enemies[index]?.effects || {}) };
        },
        getPlayerHp() { return playerState.hp; },
        setPlayerHp(hp) { playerState.hp = hp; },
        getMaxHp() { return playerState.maxHp; },
        getShield() { return playerState.shield; },
        setPlayerShield(value) { playerState.shield = value; },
        setPlayerEnergy(value) { playerState.energy = value; },
        setPlayerMaxHp(value) { playerState.maxHp = value; playerState.hp = value; },
        getLifesteal() { return playerState.lifesteal; },
        getLifestealCap() { return getLifestealCap(); },
        getCritChance() { return playerState.critChance; },
        getUpgradePoolIds() { return getAvailableUpgrades().map((card) => card.id); },
        applyUpgrade(id) {
            const card = [...upgradePool, ...(heroUpgradePool[config.heroId] || [])].find((item) => item.id === id);
            if (!card || (card.once && selectedUpgradeIds.has(id)))
                return false;
            pickUpgrade(card);
            return true;
        },
        getSelectedUpgradeIds() { return [...selectedUpgradeIds]; },
        getSelectedUpgradeCounts() {
            return Object.fromEntries(selectedUpgradeCounts.entries());
        },
        getDeathSongCharges() { return deathSongCharges; },
        getMaxHpGrowthMultiplier() { return maxHpGrowthMultiplier; },
        getSoulReapedCount() { return enemies.filter((enemy) => enemy.soulReaped).length; },
        getScytheChainCount() { return bloodScytheChainCount; },
        getHologramDash() {
            return hologramDash
                ? { active: true, x: hologramDash.x, y: hologramDash.y, originX: hologramDash.originX, originY: hologramDash.originY, directionX: hologramDash.directionX, directionY: hologramDash.directionY }
                : { active: false, x: 0, y: 0, originX: 0, originY: 0, directionX: 0, directionY: 0 };
        },
        getHologramVolley() {
            return hologramVolley
                ? { x: hologramVolley.x, y: hologramVolley.y, radius: hologramVolley.radius, remaining: hologramVolley.remaining }
                : null;
        },
        getSkillVisualTypes() { return skillVisuals.map((visual) => visual.type); },
        setFacing(x, y) { facing.x = x; facing.y = y; },
        setTechHologramPosition(x, y) { techHologram = { x, y }; },
        getTechHologram() {
            return {
                active: techHologramActive,
                placed: !!techHologram,
                x: techHologram?.x || 0,
                y: techHologram?.y || 0,
            };
        },
        getTechElectrocuteActive() { return techElectrocuteActive; },
        getTechZone() {
            return techZone ? { x: techZone.x, y: techZone.y, radius: techZone.radius, remaining: techZone.remaining } : null;
        },
        getTechDamageMultiplier() { return playerState.damageMultiplier; },
        getTechTakenDoubled() { return techDamageTakenDoubled; },
        getTechSpeedMultiplier() { return techSpeedMultiplier(); },
        getTechUltimateCharges() { return techUltimateCharges; },
        getTechUltimateCasts() { return techUltimateCasts; },
        getPlayerWeaponType() { return playerWeaponType; },
        setPlayerWeaponType(type) { playerWeaponType = type; },
        setWeaponTypes(types) { config.weaponTypes = types.slice(); },
        setWeaponTypeSequence(types) {
            weaponTypeSequence = types.slice();
            weaponTypeSequenceIndex = 0;
        },
        getWeaponMultiplier(attacker, defender) {
            return weaponMatch(attacker, defender).multiplier;
        },
        getWeaponRelation(attacker, defender) {
            return weaponMatch(attacker, defender).relation;
        },
        getEnemyWeaponType(index = 0) { return enemies[index]?.weaponType || ""; },
        setEnemyWeaponType(index, type) {
            if (enemies[index])
                enemies[index].weaponType = type;
        },
        enemyStrike(index = 0) {
            const enemy = enemies[index];
            if (!enemy)
                return false;
            attackEnemyTarget(enemy, { id: "player", x: player.x, y: player.y, player: true });
            return true;
        },
        getLdState() {
            return {
                lightCharge: ldLightCharge,
                darkCharge: ldDarkCharge,
                chargeMax: ldChargeMax,
                chargeDuration: ldChargeDuration,
                lightTimer: ldLightChargeTimer,
                darkTimer: ldDarkChargeTimer,
                dreams: starDreams.length,
                dreamPositions: starDreams.map((dream) => ({ x: dream.x, y: dream.y })),
                nightActive: !!nightPrince,
                nightPhase: nightPrince ? (nightPrince.stunPhase ? "stun" : "knock") : "none",
                nightRemaining: nightPrince?.remaining || 0,
                ultMode: ldUltimate?.mode || "none",
                ultRemaining: ldUltimate?.remaining || 0,
                ultTick: ldUltimate?.timer || 0,
                fateMultiplier: ldFateMultiplier,
                cards: {
                    confession: ldConfessionSpread,
                    interweave: ldInterweave,
                    expand: ldChargeExpand,
                    gratitude: ldGratitude,
                    fate: ldFateActive,
                },
            };
        },
        getLdEnemyStacks(index = 0) {
            const enemy = enemies[index];
            return {
                hate: enemy?.hateStacks || 0,
                light: enemy?.lightStacks || 0,
                dark: enemy?.darkStacks || 0,
                repent: enemy?.effects["忏悔"] || 0,
                burn: enemy?.ldBurnDamage || 0,
            };
        },
        setLdCharge(light, dark) {
            ldLightCharge = Math.min(ldChargeMax, Math.max(0, light));
            ldDarkCharge = Math.min(ldChargeMax, Math.max(0, dark));
            ldLightChargeTimer = ldLightCharge > 0 ? ldChargeDuration : 0;
            ldDarkChargeTimer = ldDarkCharge > 0 ? ldChargeDuration : 0;
        },
        getLdSwords() { return ldUltimate?.swords.count || 0; },
        forceLdRepent(index = 0) {
            const enemy = enemies[index];
            if (enemy)
                enemy.effects["忏悔"] = 999;
        },
        setLdEnemyStacks(index, light, dark, hate) {
            const enemy = enemies[index];
            if (!enemy)
                return;
            enemy.lightStacks = light;
            enemy.darkStacks = dark;
            enemy.hateStacks = hate;
            enemy.effects["恨"] = 5;
        },
        getLdEnemyPosition(index = 0) {
            const enemy = enemies[index];
            return enemy ? { x: enemy.x, y: enemy.y } : { x: 0, y: 0 };
        },
        getVolt2CardState() {
            return {
                freeDiscs: volt2FreeDiscs,
                dj: volt2DjActive,
                octaWave: volt2OctaWave,
                discFlood: volt2DiscFlood,
                bigWave: volt2BigWave,
                countMultiplier: volt2DiscCountMultiplier(),
                killBonus: volt2DiscKillBonus(),
                waveCount: soundWaves.length,
                waveRadii: soundWaves.map((wave) => wave.radius),
                waveDamages: soundWaves.map((wave) => wave.damage),
                discCount: homingDiscs.length,
                discDamages: homingDiscs.map((disc) => disc.damage),
                volley: discVolley
                    ? { total: discVolleyTotal(discVolley), launched: discVolley.launched, bonus: discVolley.bonus }
                    : null,
                djPulses: djPulses.length,
            };
        },
        getFacing() { return { ...facing }; },
        getScytheTargetCount() {
            return config.skills.find((item) => item.action === "blood_scythe")?.target_count || 1;
        },
        setPlayerHpDirect(value) { playerState.hp = value; },
        getEnemyCount() { return enemies.length; },
        getArmorCharges() { return armorCharges; },
        setArmorCharges(value) { armorCharges = Math.max(0, Math.floor(value)); },
        getGrappleEnergyStacks() { return grappleEnergyStacks; },
        setGrappleEnergyStacks(value) {
            grappleEnergyStacks = Math.max(0, Math.floor(value));
            grapplePassiveState.stacks = grappleEnergyStacks;
            grapplePassiveState.stackTimer = 0;
        },
        getLifestealSuppression() { return lifestealSuppressionTimer; },
        getBloodMoonRemaining() { return bloodMoonField?.remaining || 0; },
        getBloodMoonHits(index = 0) {
            return bloodMoonField?.hits.get(enemies[index]?.id || "") || 0;
        },
        getScytheDashRemaining() { return bloodScytheDash?.delay || 0; },
        getSteelDomainRemaining() { return steelDomain?.remaining || 0; },
        getLastStandRemaining() { return lastStand?.remaining || 0; },
        getLastStandDamageTaken() { return lastStand?.damageTaken || 0; },
        getMagRailRemaining() { return magRailCharge?.remaining || 0; },
        getAllyReduction() { return allyDamageReduction; },
        getItTeacherState() {
            return {
                shards: paybackShards.length,
                shardTotal: paybackShardTotal,
                stacks: superCounterStacks,
                dash: !!itDash,
                throw: !!superThrow,
                takeoff: !!itTakeoff,
            };
        },
        forceItShard(x = 900, y = 500) { addPaybackShard(x, y); },
        getItStoredDamage() { return itStoredSkillDamage; },
        clearItShards() { paybackShards.length = 0; },
        addItStacks(count = 1) { addSuperCounterStack(count); },
        damagePlayerFromEnemy(damage, attackerIndex = 0) {
            return applyPlayerDamage(damage, enemies[attackerIndex]);
        },
        damagePlayer(damage, deathCause) { return applyPlayerDamage(damage, undefined, deathCause); },
        /* WB3:hook */
        damagePlayerFromEvent(damage) {
            return applyEventDamage({ id: "test-player", x: player.x, y: player.y, player: true }, damage);
        },
        /** 用确定的建筑覆盖随机地图布局，让屋顶判定可测。 */
        setTestObstacles(list) {
            obstacles.length = 0;
            list.forEach((item) => obstacles.push({ ...item }));
        },
        isPlayerColliding() { return collides(player.x, player.y); },
        /* ---------- 地图事件 ---------- */
        setWave(value) { wave = value; },
        getWave() { return wave; },
        setWaveState(state) { waveState = state; },
        getWaveState() { return waveState; },
        /* ---------- 升级工作台 ---------- */
        showWaveUpgradeForTest() { showWaveUpgrade(); },
        grantSkillExperienceForTest(amount) { grantSkillExperience(amount, player.x, player.y); },
        getSkillDamageForTest(index) { return config.skills[index]?.damage ?? 0; },
        getSkillRadiusForTest(index) { return config.skills[index]?.radius ?? 0; },
        getSkillCooldownForTest(index) { return config.skills[index]?.cooldown ?? 0; },
        getPlayerStatsForTest() { return { ...playerState }; },
        startMapEvent() { triggerMapEvent(); },
        getEventVolleyCount() { return eventVolleyQueue.length; },
        getEventVolleyActive() { return eventVolleyActive; },
        getTrafficSpawnedCount() { return eventTrafficSpawned; },
        getEventIntensity() { return eventIntensity(); },
        getEventBaseInterval() { return eventBaseInterval(); },
        getEventWarningDuration() { return eventWarningDuration(); },
        getEventVolleyGap() { return eventVolleyGap(); },
        getRoadCount() { return roads.length; },
        getTrafficCars() {
            return trafficCars.map((car) => ({
                x: car.x, y: car.y, vx: car.vx, vy: car.vy,
                width: car.width, height: car.height, surge: !!car.surge,
            }));
        },
        getHarpFields() {
            return harpFields.map((harp) => ({
                radius: harp.radius, damage: harp.damage, duration: harp.duration, age: harp.age,
            }));
        },
        getGymRusherCount() { return gymRushers.length; },
        getAirportFlightsTarget() { return airportFlightsTarget; },
        scheduleAirportForWave() { scheduleAirportFlightsForWave(); },
        getValleyTornadoCount() { return valleyTornadoes.length; },
        syncValleyTornadoes() { syncValleyTornadoesForWave(); },
        getSchoolClassTimer() { return schoolClassTimer; },
        setSchoolClassTimer(value) { schoolClassTimer = value; },
        getSchoolClassDuration() { return schoolClassDuration; },
        getRandomEventTimer() { return randomEventTimer; },
        setRandomEventTimer(value) { randomEventTimer = value; },
        /* ---------- 糖果女孩 ---------- */
        getPassiveKills() { return passiveState.kills; },
        setPassiveKills(value) { passiveState.kills = value; },
        getCandyMarkedCount() { return enemies.filter((enemy) => enemy.candyMarked).length; },
        getCandyMarkedIndexes() {
            return enemies.map((enemy, index) => (enemy.candyMarked ? index : -1)).filter((index) => index >= 0);
        },
        setCandyMarked(index, value) {
            if (enemies[index])
                enemies[index].candyMarked = value;
        },
        getCandyPendingMark() { return candyPendingMark; },
        getCandyBombCount() { return candyBombs.length; },
        getCandyFrostCount() { return candyFrosts.length; },
        getCandyFrostInfo(index = 0) {
            const frost = candyFrosts[index];
            if (!frost)
                return null;
            return {
                x: frost.x, y: frost.y, radius: frost.radius,
                remaining: frost.remaining, rooted: frost.rootEnemies.size,
            };
        },
        getCandyLureCount() { return candyLures.length; },
        /** 测试专用：在指定位置放一颗毒糖果。 */
        spawnCandyLure(x, y, radius = 210, duration = 6, damage = 20, frenzyTurns = 0) {
            candyLures.push({ x, y, radius, remaining: duration, damage, interval: 0.5, tickTimer: 0.5, frenzyTurns });
        },
        /** 测试专用：只保留前 count 颗毒糖果。 */
        trimCandyLures(count) {
            if (candyLures.length > count)
                candyLures.splice(count, candyLures.length - count);
        },
        getCandyLureInfo(index = 0) {
            const lure = candyLures[index];
            if (!lure)
                return null;
            return {
                x: lure.x, y: lure.y, radius: lure.radius,
                remaining: lure.remaining, frenzyTurns: lure.frenzyTurns,
            };
        },
        getCandyMarshmallowCount() { return candyMarshmallows.length; },
        getCandySpinActive() { return !!candySpin; },
        getCandySpinInfo() {
            return candySpin
                ? { remaining: candySpin.remaining, radius: candySpin.radius, rapidBombs: candySpin.rapidBombs }
                : null;
        },
        getCandyRapidActive() { return candyRapidActive; },
        startCandyRapid() { startCandyRapidFire(); },
        stopCandyRapid() { stopCandyRapidFire(); },
        getCandyFlags() {
            return {
                superSugar: candySuperSugar,
                bombSurprise: candyBombSurprise,
                superLollipop: candySuperLollipop,
                marshmallow: candyMarshmallowCard,
                rapid: candyRapidFire,
            };
        },
        /* ---------- 乐队少女 ---------- */
        getBandStacks() { return bandStacks; },
        setBandStacks(value) {
            bandStacks = Math.max(0, Math.floor(value));
            bandLastHitTimer = 0;
            bandDecayAccum = 0;
        },
        getBandEffectiveStacks() { return bandEffectiveStacks(); },
        getBandAttackSpeedMultiplier() { return bandAttackSpeedMultiplier(); },
        getBandMoveSpeedMultiplier() { return bandMoveSpeedMultiplier(); },
        getBandDamageMultiplier() { return bandDamageMultiplier(); },
        getBandLockRemaining() { return bandLockTimer; },
        getBandEnhancedCharges() { return bandEnhancedCharges; },
        getBandUltRemaining() { return bandUltRemaining; },
        getBandMembers() {
            return bandMembers.map((member) => ({ role: member.role, x: member.x, y: member.y, timer: member.timer }));
        },
        /** 读取玩家头顶被动进度条当前显示的数值、进度与颜色。 */
        getPassiveMeter() { return getPassiveMeter(); },
        /* ---------- 英雄说话气泡 ---------- */
        getHeroSpeech() {
            return {
                text: heroSpeechState.text,
                shown: heroSpeechState.chars.slice(0, heroSpeechState.revealed).join(""),
                revealed: heroSpeechState.revealed,
                total: heroSpeechState.chars.length,
                kind: heroSpeechState.kind,
                cooldown: heroSpeechState.cooldown,
                deathText: heroSpeechState.deathText,
                deathShown: deathQuoteEl?.textContent || "",
                deathRevealed: heroSpeechState.deathRevealed,
                deathTotal: heroSpeechState.deathChars.length,
            };
        },
        triggerHeroSpeech(kind) { return triggerHeroSpeech(kind); },
        updateHeroSpeechIdle(dt) { updateHeroSpeechIdle(dt); },
        advanceHeroSpeech(dt) { advanceHeroSpeech(dt); },
        drawHeroSpeechBubble() { drawHeroSpeechBubble(); },
        startHeroDeathQuote() { startHeroDeathQuote(); },
        clearHeroSpeech() {
            heroSpeechState.text = "";
            heroSpeechState.chars = [];
            heroSpeechState.revealed = 0;
            heroSpeechState.holdTimer = 0;
            heroSpeechState.fadeTimer = 0;
            heroSpeechState.cooldown = 0;
            heroSpeechState.kind = "";
        },
        /** 读取技能当前数值（升阶 patch 之后的真实值）。 */
        getSkillValue(skillId, key) {
            const skill = config.skills.find((item) => item.id === skillId);
            const value = skill ? skill[key] : undefined;
            return typeof value === "number" ? value : 0;
        },
        getEnemyPositionAt(index = 0) {
            const enemy = enemies[index];
            return enemy ? { x: enemy.x, y: enemy.y } : { x: 0, y: 0 };
        },
        resetAll() {
            attackMotionRemaining = 0;
            skillMotionRemaining = 0;
            damageFlashRemaining = 0;
            dualbladeProjectiles.length = 0;
            dualbladeShadows.length = 0;
            dualbladeCharge = undefined;
            dualbladeSpin = undefined;
            dualbladeFastTimer = 0;
            dualbladeAttackCount = 0;
            dualbladeCycloneAttacks = 0;
            dualbladeSoulBlades = 0;
            dualbladeSoulTimer = 0;
            dualbladeWindTimer = 0;
            dualbladeNextSpin = false;
            dualbladeCyclone = false;
            dualbladeWound = false;
            dualbladeBig = false;
            dualbladeArrow = false;
            dualbladeSoul = false;
            grappleHook = undefined;
            grappleLeap = undefined;
            grappleMyriad = undefined;
            grappleOnRooftop = false;
            grappleRooftopRect = undefined;
            grappleLeapCharges = grappleLeapChargeMax;
            grappleLeapRechargeTimer = 0;
            grapplePassiveState.stacks = 0;
            grapplePassiveState.stackTimer = 0;
            grapplePassiveState.groundGrace = 0;
            grapplePassiveState.onRooftop = false;
            grappleEnergyStacks = 0;
            paybackShards.length = 0;
            paybackShardTotal = 0;
            superCounterStacks = 0;
            itStoredSkillDamage = 0;
            itTaciturnBasicResolving = false;
            finisherCooldown = 0;
            adrenalineRemaining = 0;
            adrenalineBank = 0;
            superThrow = undefined;
            itDash = undefined;
            itTakeoff = undefined;
            enemies.length = 0;
            keys.clear();
            skillCooldowns.clear();
            // 测试之间必须完全隔离：升阶进度、普攻冷却、朝向都会影响后续断言。
            skillProgress.forEach((progress) => {
                progress.tier = 1;
                progress.minorUpgrades = 0;
            });
            config.skills.forEach((skill) => {
                const base = baseSkillNumbers.get(skill.id);
                if (!base)
                    return;
                const mutableSkill = skill;
                Object.entries(base).forEach(([key, value]) => { mutableSkill[key] = value; });
            });
            basicAttackTimer = 0;
            facing.x = 1;
            facing.y = 0;
            delete statusEffects["无敌"];
            delete statusEffects["钢铁领域"];
            delete statusEffects["最后防线"];
            delete statusEffects["装甲护盾"];
            delete statusEffects["磁轨冲锋"];
            delete statusEffects["比例减速20"];
            delete statusEffects["比例减速33"];
            delete statusEffects["比例减速50"];
            delete statusEffects["防线攻速削弱"];
            bloodMoonField = null;
            bloodScythes = [];
            bloodScytheDash = null;
            armorCharges = 0;
            steelDomain = null;
            lastStand = null;
            magRailCharge = null;
            allyDamageReduction = 0;
            lifestealSuppressionTimer = 0;
            selectedUpgradeIds.clear();
            selectedUpgradeCounts.clear();
            lifestealCapOverride = undefined;
            playerWeaponType = config.weaponType || rosterById.get(config.heroId)?.weaponType || "MS";
            weaponFxCooldown = 0;
            weaponTypeSequence = undefined;
            weaponTypeSequenceIndex = 0;
            bloodExecuteCostRatio = undefined;
            bloodExecuteRatioScale = 1;
            bloodScytheChainCount = 1;
            deathSongCharges = 0;
            soulReapActive = false;
            maxHpGrowthMultiplier = 1;
            techHologramActive = false;
            techHologram = undefined;
            hologramDash = undefined;
            hologramVolley = undefined;
            techElectrocuteActive = false;
            techZoneActive = false;
            techDamageTakenDoubled = false;
            techZone = undefined;
            techUltimateCharges = 0;
            techUltimateCasts = 0;
            ldLightCharge = 0;
            ldDarkCharge = 0;
            ldLightChargeTimer = 0;
            ldDarkChargeTimer = 0;
            ldChargeMax = 1;
            ldChargeDuration = 30;
            ldConfessionSpread = false;
            ldInterweave = false;
            ldChargeExpand = false;
            ldGratitude = false;
            ldFateActive = false;
            ldFateMultiplier = 1;
            ldEffectTimer = 0;
            ldHalfTick = 0;
            starDreams.length = 0;
            nightPrince = undefined;
            candyBombs.length = 0;
            candyFrosts.length = 0;
            candyLures.length = 0;
            candyMarshmallows.length = 0;
            candyBombCasts.clear();
            candySpin = undefined;
            candyPendingMark = false;
            candyRapidFire = false;
            candyRapidActive = false;
            candyRapidTimer = 0;
            candyRapidElapsed = 0;
            candySuperSugar = false;
            candyBombSurprise = false;
            candySuperLollipop = false;
            candyMarshmallowCard = false;
            bandStacks = 0;
            bandLastHitTimer = 0;
            bandDecayAccum = 0;
            bandLockTimer = 0;
            bandShowSpeedBonus = 0;
            bandShowPriorStacks = 0;
            bandAttackToken = 0;
            bandStackedToken = -1;
            bandEnhancedCharges = 0;
            bandChordSkill = undefined;
            bandMembers = [];
            bandUltRemaining = 0;
            passiveState.kills = 0;
            passiveState.frenzyKills = 0;
            passiveState.minionKills = 0;
            passiveState.minionBonus = 0;
            passiveState.burstReady = false;
            passiveState.techBonus = 0;
            ldUltimate = undefined;
            volt2FreeDiscs = false;
            volt2DjActive = false;
            volt2OctaWave = false;
            volt2DiscFlood = false;
            volt2BigWave = false;
            djPulses.length = 0;
            discVolley = undefined;
            playerState.damageMultiplier = 1;
            playerState.critChance = 0;
            playerState.critMultiplier = 2;
            player.invulnerable = false;
            invulnerableTimer = 0;
            playerState.energy = playerState.maxEnergy;
            eventVolleyQueue.length = 0;
            eventVolleyActive = false;
            eventTrafficSpawned = 0;
            randomEventWarning = 0;
            randomEventTimer = 24 + Math.random() * 10;
            trafficCars.length = 0;
            harpFields.length = 0;
            gymRushers.length = 0;
            airportPlanes.length = 0;
            airportFlightsTarget = 0;
            yearEndDinner = undefined;
            schoolClassDuration = 0;
        },
    };
}
