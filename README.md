# 2D大击败 / 2DFight Arena

[![GitHub stars](https://img.shields.io/github/stars/Wang100426/2d-da-jibai?style=flat-square)](https://github.com/Wang100426/2d-da-jibai/stargazers) [![GitHub forks](https://img.shields.io/github/forks/Wang100426/2d-da-jibai?style=flat-square)](https://github.com/Wang100426/2d-da-jibai/network/members) [![GitHub issues](https://img.shields.io/github/issues/Wang100426/2d-da-jibai?style=flat-square)](https://github.com/Wang100426/2d-da-jibai/issues) [![GitHub release](https://img.shields.io/github/v/release/Wang100426/2d-da-jibai?style=flat-square)](https://github.com/Wang100426/2d-da-jibai/releases) [![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-ff6b9d?style=flat-square)](LICENSE)

**中文** | [English](#2dfight-arena)

<p align="center"><img src="static/home-background.png" alt="2D大击败 主页主视觉" width="880"></p>

《2D大击败》是一款赛博风 2D 战斗竞技场游戏，技术栈为 **Flask + 原生 HTML/CSS/TypeScript**，桌面版用 **Electron** 封装、**PyInstaller** 打包后端。选择英雄，在霓虹废墟中迎战敌潮、挑战 AI，或与局域网好友并肩作战。

游戏支持中文 / English / 日本語三种界面，英文名为 **2DFight Arena**，日文名为 **2D大撃破**。当前版本 **3.2.0-ultra**。

## 目录

- [特性总览](#特性总览)
- [游戏模式](#游戏模式)
- [英雄](#英雄)
- [科技树系统](#科技树系统)
- [地图](#地图)
- [剧情模式](#剧情模式)
- [操作](#操作)
- [运行与构建](#运行与构建)
- [项目结构](#项目结构)
- [开发指南](#开发指南)
- [常见问题](#常见问题)
- [许可](#许可--license)

## 特性总览

| | |
| --- | --- |
| **英雄** | 10 位，7 位免费 + 3 位金币解锁，每位都有独立被动与三技能升阶 |
| **地图** | 10 张赛博场景，每张带随机事件与独立地形 |
| **模式** | 单机肉鸽 / 人机对抗（先赢四分）/ 局域网联机 |
| **养成** | 金币结算、英雄商店、存档导入导出、科技树升级 |
| **科技树** | 三阶共 43 个节点：一阶 5 系 × 3 层 + 5 交会 + 奇点核心；点亮奇点解锁二阶；点亮二阶归一奇点解锁三阶（终焉奇点），加成直接带进战斗 |
| **语言** | 简体中文 / English / 日本語，三份语言包键结构一致 |
| **画面** | 全站点击与过场动画、启动画面、战斗渲染优化 |

## 游戏模式

- **单机肉鸽**：挑战不断增强的敌潮，每波结束后选择战斗强化。击败敌人可获得技能经验，升级时可强化英雄技能；战斗支持暂停。
- **人机对抗**：与 AI 一对一较量，先赢得四分获胜。每回合结束后可选择强化，十秒后开始下一回合。
- **局域网联机**：填昵称后「创建」或「加入」（输入房间码）。进房后选英雄，房主点开始进入 **30 秒准备阶段**，全员就绪立即开战。玩家位置、生命与能量由 Flask 房间服务同步；协作模式下**队友之间不结算伤害**。
- **模式选择页**（`/mode`）：主页左侧的方形入口进入，与选人页同款的侧栏 + 详情布局，右下角「选定」后返回主页。「开始游戏」会按你选的模式跳转：肉鸽 → 选人，联机 → 大厅，人机 → 人机选人。
- **战场过渡页**：使用全屏战场概览图，展示地图和特殊事件，左下角显示出战角色；淡入淡出与右下角加载动画持续 5 秒。

### 经济与存档

- **金币结算**：单机肉鸽每局结束（阵亡，或中途退出返回选人页）按「到达波次 × 10 + 击杀数 × 1」结算，单局上限 500；人机对抗与联机不结算。
- **英雄商店**：金币可解锁江湖客（1000）、滑板小子（1000）、篮球少年（1500）。商店入口在主页与选人页右上角的金币胶囊。
- **存档管理**：主页右上角的「存档管理」可查看金币与已解锁英雄、导出 JSON 备份、导入覆盖存档，以及两步确认后重置存档。

## 英雄

英雄唯一数据源是 `app.py` 的 `HEROES` 列表。

| 英雄 | 定位 | 普攻距离 | 解锁 |
| --- | --- | --- | --- |
| 霓虹拳王 `volt` | 突进斗士 | 95 | 免费 |
| 苔藓守卫 `moss` | 荆棘壁垒 | 150 | 免费 |
| 月蚀术士 `luna` | 月相炮手 | 300 | 免费 |
| 科技男 `tech` | 全息游击手 | 330 | 免费 |
| 琵琶女 `pipa` | 弦音控场师 | 200 | 免费 |
| 电音人 `volt2` | 声浪打击者 | 300 | 免费 |
| 樱花少女 `sakura` | 花火术士 | 250 | 免费 |
| 江湖客 `jianghu` | 独行剑客 | 150 | 1000 金币 |
| 滑板小子 `skater` | 街头滑手 | 100 | 1000 金币 |
| 篮球少年 `bball` | 球场射手 | 200 | 1500 金币 |

**按键约定**：所有英雄统一 **Q = 大招、E = 一技能、R = 二技能**。`skills` 列表顺序即 Q/E/R。

### 英雄被动

每位英雄都有一个被动技能，在选人页展示。数值配置在 `app.py` 对应英雄的 `passive` 字段：

| 英雄 | 被动 | 效果 |
| --- | --- | --- |
| 霓虹拳王 | 突破极限 | 每普攻 1 次，攻速 +0.05 次/秒，对该英雄取消攻速上限 |
| 苔藓守卫 | 苔藓馈赠 | 初始吸血 10%，每次击杀 +1% 吸血，对该英雄取消吸血上限 |
| 月蚀术士 | 月相扩张 | 每次击杀普攻范围 +5（无上限）；每击杀 20 次，下一次大招额外降落一颗陨石 |
| 科技男 | 超频协议 | 每击杀 20 次，**层数 +1（永久叠加）**：二技能每层多 1 次往返、一技能每层多发射 1 块击退平板、大招每层伤害 +20% |
| 琵琶女 | 弦音不绝 | 每通过狂舞击杀 3 次或小兵击杀 10 次后，**十面埋伏此后每次施放都多召唤 1 名小兵**（可叠加层数）；大招狂舞时间 +1 秒 |
| 电音人 | 共鸣 | 被技能击中 3 次的敌人陷入 3 秒狂舞；对狂舞中的敌人伤害 +50% |
| 樱花少女 | 引燃 | 技能命中即引燃目标，每秒造成自身最大生命值 5% 的伤害，持续 3 秒；灼烧期间再次被技能命中，每秒伤害 +10%（最高 4 倍）并刷新持续时间 |
| 江湖客 | 一剑封喉 | 敌方生命值每降低 1%，每次攻击该单位 +0.6% 概率直接斩杀 |
| 滑板小子 | 越滑越快 | 每次普攻永久 +0.5% 移速；普攻附加（当前移速 / 基础移速 − 1）× 基础伤害的额外伤害 |
| 篮球少年 | 弹夹射手 | 普攻改为投篮，弹夹初始 10 发，每击杀 5 个敌人上限 +1，5 发/秒射出，空弹时无法普攻 |

月蚀术士的额外陨石落在**施法范围内不是最近的那个敌人**身上；范围内没有第二个目标则不投放。

### 新英雄技能速查

**滑板小子**（近战，100）

| 键 | 技能 | 效果 | 2 阶 | 3 阶 |
| --- | --- | --- | --- | --- |
| Q | 炫酷滑板 | 滑板当回旋镖扔出，穿透建筑，来回两段都造成伤害和 1 秒眩晕；期间自身移速 −30% | 距离 350 → 500 | 自身不减速，额外向最近 2 个敌人各扔一块滑板 |
| E | 坚硬滑板 | 砸地，对 200 范围内敌人造成伤害并减速 20% 持续 3 秒 | 减速 20% → 30% | 范围 200 → 270 |
| R | 滑板能飞 | 5 秒内移速 +30%，其他技能锁定；空格改为无敌起跳 + 额外 20% 加速，1 秒后砸地造成伤害和强力击退 | 5 秒 → 7 秒 | 砸地额外眩晕 1 秒 |

**篮球少年**（远程，200）

| 键 | 技能 | 效果 | 2 阶 | 3 阶 |
| --- | --- | --- | --- | --- |
| Q | 快速过人 | 0.5 秒内连续穿透最近 5 个敌人（无敌），1 秒后造成大额伤害 | 命中同时眩晕 1 秒 | 穿透目标 5 → 10 个 |
| E | 三步上篮 | 1 秒内向前冲刺最多 350（无敌，受建筑阻挡），终点造成伤害并眩晕 1 秒 | 眩晕 +1 秒 | 连续 2 次冲刺和攻击 |
| R | 投篮高手 | 3 秒内弹夹视为无限 | 射速 5/秒 → 10/秒 | 时长 +2 秒，普攻无视距离（不无视建筑） |

**樱花少女**（远程，250）

| 键 | 技能 | 效果 | 2 阶 | 3 阶 |
| --- | --- | --- | --- | --- |
| Q | 樱花之歌 | 3 秒内移速 +50% 且免疫伤害，撞到的敌人被击退并受伤 | +1 秒 | 撞到的敌人同时被施加樱花风暴 |
| E | 夏日祭 | 在普攻范围展开祭典区域，范围内敌人每 0.5 秒受一次伤害，持续 3 秒 | +1 秒 | 每 0.25 秒跳一次 |
| R | 樱花风暴 | 在最近敌人处生成半径 200 的风暴，0.5 秒把敌人卷向中心，随后伤害并眩晕 1 秒 | 眩晕后额外减速 50% 持续 3 秒 | 吸引时间延长至 1 秒 |

**江湖客**（近战，150）

| 键 | 技能 | 效果 | 2 阶 | 3 阶 |
| --- | --- | --- | --- | --- |
| Q | 侠客行 | 无敌，每 0.5 秒向半径 300 内最近的敌人位移并攻击一次，最多 5 次；不连续命中同一敌人；范围内没敌人立即停止并按位移次数返还冷却 | 每次位移额外眩晕 0.5 秒 | 间隔 0.25 秒、最多 10 次 |
| E | 剑雨 | 向面朝方向推出一道宽 200 的剑气波，推进 420，路径上的敌人受 30 点伤害（同一道波对同一目标只结算一次） | 宽度 200 → 300 | 剑气落地保留 3 秒，持续伤害并减速 |
| R | 御剑飞行 | 3 秒内移速 +50%、闪避 +50% | 3 秒 → 5 秒 | 移速 +50% → +100% |

**电音人**（远程，300）

| 键 | 技能 | 效果 | 2 阶 | 3 阶 |
| --- | --- | --- | --- | --- |
| Q | 碟片风暴 | 向最近的敌人连续投出 10 枚追踪唱片，每枚造成伤害与小击退 | 唱片数量 +4 | 唱片伤害 +50% |
| E | 音浪冲击 | 朝移动方向射出音浪，命中造成伤害并击退；撞到建筑原地爆炸造成范围伤害 | 飞行更远（420 → 550） | 穿过建筑，击中 2 个敌人后自爆 |
| R | 低音震荡 | 强化下次普攻，伤害 +50% 并附加 3 秒狂舞（**不计入被动层数**） | 伤害变为 200% | 计入被动层数；若此击叠满 3 层则立即消耗，狂舞延长至 9 秒 |

「同一次施法对同一敌人只记 1 层被动」由 `resonanceCasts` 集合保证——碟片风暴一次扔 10 枚，但每张碟片共用同一个 `castId`，所以对单个敌人只 +1 层。需要 3 次**施法**才能叠满。

## 科技树系统

原装备系统在 3.2 开发线整体升级为科技树。数据定义在 `tech_tree.py`（唯一数据源），存档读写与购买在 `player_save.py`，页面 `/tech`。

五条基础分支（火力 / 战术 / 机动 / 能量 / 装甲）各 3 层：tier1 满 5 级 → tier2 满 3 级 → tier3 限 1 级；相邻的**两条**分支的 tier2 满级后汇合成 tier4 **交会节点**（双色六边形），5 条分支的 tier3 全点亮后解锁 tier5 **奇点核心**。一阶共 21 个节点。

| 分支 | tier1（5 级：60/100/160/270/440） | tier2（3 级：300/540/970，需 tier1 3 级） | tier3（1 级：2400，需 tier1 满 + tier2 满） |
| --- | --- | --- | --- |
| 火力 `firepower` | 膛线校准 `caliber`：攻击 +3/级 | 暴击矩阵 `crit_matrix`：暴击率 +3%/级 | 过载弹链 `overload`：伤害倍率 +10% |
| 装甲 `armor` | 复合装甲 `plating`：生命上限 +20/级 | 反应装甲 `reactive_armor`：伤害减免 +2%/级 | 不屈协议 `undying`：生命上限 +50、减伤 +3% |
| 机动 `mobility` | 推进器 `thruster`：移速 +4/级 | 闪避力场 `evade_field`：闪避 +2%/级 | 相位跃迁 `phase_jump`：移速 +8、闪避 +3% |
| 能量 `energy` | 电池组 `battery`：能量上限 +12/级 | 回充回路 `regen_loop`：能量回复 +0.2/级 | 超频时钟 `overclock`：冷却缩减 +8% |
| 战术 `tactics` | 扳机组 `trigger`：攻速 +0.1/级 | 回血回路 `blood_loop`：吸血 +1.5%/级 | 战斗专精 `combat_mastery`：攻速 +0.25、吸血 +3% |

**交会节点（tier4，2 级：1200/2000，需两系 tier2 满级）**：

| 交会 | 节点 | 每级加成 |
| --- | --- | --- |
| 装甲 × 火力 | 重装火力 `juggernaut` | 攻击 +5、生命上限 +30、减伤 +1%（能打能抗） |
| 火力 × 战术 | 狂战核心 `berserker` | 攻击 +4、攻速 +0.1、暴击率 +2% |
| 战术 × 机动 | 猎杀本能 `predator` | 移速 +5、吸血 +1.5%、攻速 +0.05 |
| 机动 × 能量 | 相位反应堆 `phase_reactor` | 移速 +5、能量上限 +30、冷却缩减 +2.5% |
| 能量 × 装甲 | 能量壁垒 `aegis` | 生命上限 +25、减伤 +1.5%、能量回复 +0.15 |

**核心（tier5）**：奇点核心 `singularity`，6000 金币，需五系 tier3 全部点亮，全部科技加成 ×1.1（同时自动解锁二阶科技）。

### 二阶科技（`/tech` 顶部切换）

点亮一阶奇点核心后二阶自动解锁，页面顶部的切换菜单可在一阶 / 二阶之间切换（未解锁时显示「未解锁」）。二阶节点更强、更贵，且一阶核心的 ×1.1 同样作用于二阶加成：

| 二阶分支（3 级：2400/4000/6800） | 每级加成 |
| --- | --- |
| 火力 `asc_firepower` 湮灭校准 | 攻击 +10、暴击率 +4% |
| 装甲 `asc_armor` 奇点装甲 | 生命上限 +130、伤害减免 +2.5% |
| 机动 `asc_mobility` 跃迁引擎 | 移速 +14、闪避 +3% |
| 能源 `asc_energy` 零点反应炉 | 能量上限 +55、能量回复 +0.45、冷却缩减 +3% |
| 战术 `asc_tactics` 主宰律动 | 攻击 +4、攻速 +0.05、吸血 +3% |

**二阶交会节点（2 级：5200/8800，需对应两条二阶分支满 3 级）**：

| 二阶交会 | 节点 | 每级加成 |
| --- | --- | --- |
| 装甲 × 火力 | 天罚重装 `asc_juggernaut` | 攻击 +12、生命上限 +90、伤害减免 +2% |
| 火力 × 战术 | 聚变狂潮 `asc_berserker` | 攻击 +10、攻速 +0.02、暴击率 +3% |
| 战术 × 机动 | 暗影猎杀 `asc_predator` | 移速 +12、吸血 +3%、攻速 +0.02 |
| 机动 × 能源 | 虚数反应堆 `asc_phase_reactor` | 移速 +12、能量上限 +65、冷却缩减 +2.5% |
| 能源 × 装甲 | 永昼壁垒 `asc_aegis` | 生命上限 +90、伤害减免 +2%、能量回复 +0.4 |

**二阶核心**：归一奇点 `asc_singularity`，15000 金币，需五条二阶分支全部满 3 级，**二阶**全部科技加成额外 ×1.25（在一阶 ×1.1 之后叠乘）。

### 三阶科技（`/tech` 顶部切换）

点亮二阶归一奇点后三阶自动解锁，页面顶部切换菜单变为一阶 / 二阶 / 三阶三档（未解锁显示「未解锁」，解锁瞬间自动切到该阶）。三阶为终点级数值，价格也最高：

| 三阶分支（3 级：9000/15000/25000） | 每级加成 |
| --- | --- |
| 火力 `ult_firepower` 终焉校准 | 攻击 +22、暴击率 +5%、伤害倍率 +2% |
| 装甲 `ult_armor` 不灭壁垒 | 生命上限 +280、伤害减免 +2% |
| 机动 `ult_mobility` 超限跃迁 | 移速 +26、闪避 +4% |
| 能源 `ult_energy` 永恒反应炉 | 能量上限 +120、能量回复 +0.9、冷却缩减 +1.5% |
| 战术 `ult_tactics` 终焉律动 | 攻击 +10、吸血 +2.5%、伤害倍率 +1.5% |

**三阶交会节点（2 级：19000/32000，需对应两条三阶分支满 3 级）**：

| 三阶交会 | 节点 | 每级加成 |
| --- | --- | --- |
| 装甲 × 火力 | 终焉重装 `ult_juggernaut` | 攻击 +28、生命上限 +220、伤害减免 +2%、伤害倍率 +2% |
| 火力 × 战术 | 聚变终潮 `ult_berserker` | 攻击 +22、暴击率 +3%、伤害倍率 +3% |
| 战术 × 机动 | 暗影终猎 `ult_predator` | 移速 +24、吸血 +3%、伤害倍率 +2.5% |
| 机动 × 能源 | 虚数终炉 `ult_phase_reactor` | 移速 +24、能量上限 +150、冷却缩减 +1.5% |
| 能源 × 装甲 | 永昼终壁 `ult_aegis` | 生命上限 +220、伤害减免 +2%、能量回复 +0.9、吸血 +1% |

**三阶核心**：终焉奇点 `ult_singularity`，60000 金币，需五条三阶分支全部满 3 级，**三阶**全部科技加成额外 ×1.5（在一阶 ×1.1 之后叠乘）。三阶共 21 + 11 + 11 = 43 个节点。

- **购买**：`/tech` 点节点选中查看当前等级与下一级效果，再点「升级」确认；前置不足 / 金币不足 / 已满级都会被拒绝。API：`GET /api/tech/state`、`POST /api/tech/upgrade`（`{"node_id": "..."}`）；`state.layers` 给出两阶名称与解锁状态，每个节点带 `layer`（1/2）
- **战斗生效**：`/battle` 把加成通过 `window.MAP_CONFIG.techBonuses` 注入，单机 / 训练场 / 剧情生效，联机对局为 `{}`；暂停面板可见科技攻击加成
- **旧入口兼容**：`/equipment`、`/backpack`、`/wardrobe` 全部 302 到 `/tech`
- **旧存档自动迁移**：读到 `equipment_inventory` / `equipment_loadout` 时按品质退币（普通 80 / 精良 120 / 稀有 160 / 史诗 200 / 传说 240），写入 `version: 6` 的 `tech_nodes` 结构并抹掉旧字段，重复读档不会二次退币

## 地图

10 张赛场，每张地形与随机事件不同。数据源为 `map_codex.py`。

| 地图 | 地形要点 | 随机事件 |
| --- | --- | --- |
| 霓虹城区 `city` | 两条横干道 + 三条竖干道切出棋盘格，废弃楼群密集 | 随机车流横穿街道，撞击造成重伤与眩晕 |
| 赛博医院 `hospital` | 横向走廊更宽，病房楼沿两侧排开 | 麻醉医生高速突入，首次命中注射麻药 |
| 赛博琴房 `music` | 大跨度厂房夹出中央长廊，纵向掩体多 | 竖琴随机坠落并演奏 5 秒，造成范围伤害与 60% 减速 |
| 赛博体育馆 `gym` | 四角重训馆对称排布，中央擂台空旷 | 肌肉壮汉从建筑冲出追击，击败可获得技能经验 |
| 赛博机场 `airport` | 八条跑道从中央停机坪放射，外围机库环绕 | 飞机随机使用八条跑道起降，碰撞造成重击与击退 |
| 霓虹火车站 `station` | 北侧候车厅封死，五条铁轨与六个站台自北向南铺开 | 列车随机进站停靠 10 秒，行驶中撞到车身会被击退并受高额伤害；停靠期间视作建筑 |
| 赛博学校 `school` | 教学楼与实验楼分列四角，中央办公室切出回廊 | 不定期上课 10 秒，全场减速、攻速与伤害降低 |
| 古风小镇 `ancient_town` | 古建筑与石桥构成的街巷 | 年夜饭定时出现，按 E 抢先拾取，回复生命并加速 |
| 风起谷 `windy_valley` | 开阔峡谷、岩壁与巨石 | 三股龙卷风随波次加速，卷起单位后抛掷并造成伤害 |
| 霓虹海滩 `neon_beach` | 沙滩与海水分区 | 沙滩移速 / 攻速 +20%，海水移速 / 攻速 −20% |

**地图图鉴**：主页底部栏的「图鉴」入口（`/codex`），一次看完全部 10 张赛场的实机布局缩略图、地形特点、随机事件与建筑 / 路障数量。

## 剧情模式

从**模式选择页**选「剧情模式」→ 主页「开始游戏」进入剧情选择页，分两条线：

- **赛博世界剧情**（`cyber`）—— 关于城市本身的故事，玩家自选英雄出战
- **英雄剧情**（`hero`）—— 绑定某位英雄的支线，强制用该英雄出战

| 路由 | 页面 |
| --- | --- |
| `/story/choose` | 剧情选择（分类标签 + 章节卡片 + 进度状态） |
| `/story?chapter=<id>` | 剧情执行页 |

两种线对英雄的处理不同：

- **赛博世界剧情**：战斗节点列出全部英雄，**未解锁的置灰不可选**；选中的英雄随 `/battle?hero=` 传入
- **英雄剧情**：章节绑定 `hero`，前端不显示选择器，后端 `/battle` 也会强制使用该英雄（剧情内借用角色，不检查解锁）

### 重现卡与分区

游戏里的每个剧本是一张**重现卡**（Replay Card），读取后进入的是一份**记忆核心**。

一张卡可以拆成多个**分区**，按 `order` 顺序**逐段解锁**：打完上一段才会开下一段。每个分区都是独立的一份记忆核心，有自己的节点图与存档。

| 重现卡 | 分区 |
| --- | --- |
| `RC-001` 城市之下 | 序幕 · 一张不存在的卡 / 第一幕 · 零层站台 / 第二幕 · 没有登记的人 / 终幕 · 记忆核心 |
| `RC-H01` 拳王的旧账 | 第一段 · 旧账 / 第二段 · 铁笼之下 / 第三段 · 最后一场 |
| `RC-H02` 苔藓的根 | 第一段 · 根 / 第二段 · 土壤记忆 / 第三段 · 重新生长 |
| `RC-H03` 月蚀之夜 | 第一段 · 月蚀 / 第二段 · 被借走的夜 / 第三段 · 月落 |

解锁规则写在 `story_script.section_locked()`，并且 `/story` 入口会再校验一次——手改 URL 跳不进被锁住的分区。

### 节点类型

一局剧情是有向图：`entry` 指向入口，节点用 `next`（`choice` 用各选项的 `next`）串联。

| 类型 | 作用 | 状态 |
| --- | --- | --- |
| `dialogue` | 说话人 + 正文，打字机 24ms/字，点击 / 空格继续 | 已实现 |
| `choice` | 分支按钮，记录选择，支持数字键 1-9 | 已实现 |
| `battle` | 剧情战斗：按剧本波次刷指定敌人，复用 `/battle` | 已实现 |
| `objective` | 任务目标清单，可勾选；`allow_skip` 控制未完成能否继续 | 部分实现（目标为手动勾选，尚无击杀/到达自动追踪） |
| `reward` | 发放金币，服务端按 `reward_id` 幂等 | 已实现 |
| `chapter_end` | 章节结束，标记完成 | 已实现 |

### 战斗如何复用现有系统

**不复制战斗实现**，只通过参数与结果两条边连接：

```text
/story?chapter=rc001-p0
   ↓ 点「开始战斗」
/battle?hero=volt&story=rc001-p0&node=p0-battle
   ↓ 按剧本打完 target_waves 波（胜）/ 阵亡（负）
/story?chapter=rc001-p0&node=p0-battle&result=win|lose
```

- `app.py` 的 `/battle` 解析 `story` / `node`，注入 `window.STORY_BATTLE = { chapter, node, target_waves, hero, return_url, map_theme, waves }`
- `map.ts` 只加了几处钩子：`finishRun()` 判负、`updateWaveSpawner()` 达标判胜、结果跳回剧情页；敌人渲染、技能、AI、碰撞全部复用原有实现
- 剧情战斗**不触发肉鸽金币结算**（`coinSettlementEnabled()` 排除），奖励改由 `reward` 节点发放
- 剧情战斗**不弹肉鸽强化**：一波清完 2.2 秒后直接进下一波，强度只由科技树与英雄决定
- 剧情战斗**不叠加地图随机事件**，避免剧本事件与随机事件同时扣血
- 剧情战斗**地图锁定**：`battle.map_theme` 写哪张就打哪张；没写就是 1V1 竞技场
- 剧情战斗**不跑随机地图事件**，过场页也显示「剧情战斗 · 无随机地图事件」，不会挂上该地图的随机事件文案

**1V1 竞技场（剧情默认场地）**：

| 项 | 值 |
| --- | --- |
| 尺寸 | 1400 × 900（普通地图 3200 × 2400） |
| 玩家出生点 | (430, 450) |
| 静态物件 | 无建筑、无道路，只有地面网格与竞技场圈 |
| 补给 | 2 个：生命 (1120, 220) / 能量 (250, 680) |
| 敌人出生 | 距玩家 340–600，夹在距边界 35 以内，且与存活敌人保持 70 以上间距 |

尺寸、出生点、补给与建筑/道路开关由 `frontend/battle_space.ts` 的 `resolveBattleSpace()` 决定，
`map.ts` 只消费结果；敌人出生点带随机性，仍在 `map.ts` 里算。

### 剧情语言包：一张重现卡一个文件

`locale/story/<卡编号>.<语言>.json`，三语各一份；主语言包 `locale/*.json` 只保留 `story.categories`。

```
locale/story/RC-001.zh.json   → { "id": "RC-001", "card": {...}, "sections": { "rc001-p0": {...}, ... } }
locale/story/RC-001.en.json
locale/story/RC-001.ja.json
locale/story/RC-H01.zh.json   → 英雄剧情卡
```

`app.py` 启动时由 `load_story_modules()` 把目录下所有 `<卡>.<语言>.json` 合并回语言包的 `story` 段，所以 `story_script` 的读取接口完全没变。好处：

- 新增剧本 = 丢 3 个文件，不用碰三份上千行的主语言包，也不会跟别人的卡产生合并冲突
- 卡内 `sections` 独立，删卡 = 删 3 个文件
- 文件损坏会带着文件名报错（`剧情语言包损坏：RC-001.zh.json`），不会静默变成空文案

校验脚本 `tests/story_locale.test.cjs` 会盯着三语的节点键、选项数、波次敌人/技能数是否完全一致，避免「Q 位置显示成 E 的说明」这类错位。

### 波次配置：数值在 Python，文案在 locale

`battle.waves` 是结构化数组，每项对应一波；**索引与 `locale/story/<卡>.<语言>.json` 的 `sections.<id>.nodes.<node>.waves` 一一对应**，`localized_chapter()` 把两边合并成同一份数据 —— 剧情页的预览和战斗里真正刷的怪因此永远一致。

```python
"battle": {
    "hero": None, "target_waves": 2, "map_theme": "school",
    "waves": [
        {"enemies": [{"hero": "tech", "count": 2, "hp_scale": 1.0}],
         "skills": [{"damage": 16, "cooldown": 8, "effect": "击退", "effect_turns": 0.4, "radius": 150}]},
        {"enemies": [{"hero": "tech", "count": 1, "hp_scale": 1.6},
                     {"hero": "moss", "count": 1, "hp_scale": 1.25, "armor": 0.2}],
         "skills": [{"damage": 26, "cooldown": 12, "effect": "眩晕", "effect_turns": 1, "radius": 170}],
         "hazard": {"interval": 7, "damage": 8}},
    ],
},
```

| 字段 | 含义 |
| --- | --- |
| `enemies[].hero` | 英雄 id，决定外观（配色 / 头像字 / 名字）与基础伤害 |
| `enemies[].count` | 数量，1-8；一波合计最多 24 只 |
| `enemies[].hp_scale` / `damage_scale` / `speed_scale` | 相对该英雄基础面板的倍率 |
| `enemies[].armor` | 减伤 0-0.6，对应「装甲外壳 / 护盾」 |
| `enemies[].kind` | 可选，`grunt` / `runner` / `brute`；不写则按英雄射程与防御自动判断 |
| `skills[]` | 该波敌人的技能，`cooldown` 秒一次，玩家进入 `radius` 才释放 |
| `hazard` | 场地效果：每 `interval` 秒对玩家造成 `damage`，可带 `effect` |

技能 `effect` 支持 `眩晕` / `禁锢` / `减速` / `击退` / `斩杀`（残血时伤害递增）。数值展开与夹取逻辑在 `frontend/story_wave.ts`（纯函数，可单测）。

### 存档结构

剧情进度存在游戏存档的独立子结构里，与金币、英雄、科技树互不干扰：

```json
{
  "story": {
    "version": 1,
    "chapters": {
      "rc001-p0": {
        "node": "p0-battle",
        "flags": { "battle:p0-battle": true, "scouted": true },
        "objectives": { "scout": true },
        "choices": { "p0-choice": "ask" },
        "claimed_rewards": ["rc001-p0-clear"],
        "completed": false,
        "updated_at": 1761300000.0
      }
    }
  }
}
```

- `version` 不匹配时**只丢弃剧情子结构**，金币与英雄不受影响
- 奖励防重复：服务端记录 `claimed_rewards`，重复请求返回 `already_claimed: true` 且 `gained: 0`
- 进度在每次节点切换时写入 `/api/story/progress`

### 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/story/state` | 读取全部剧情进度 |
| POST | `/api/story/progress` | 写入单章进度（node / flags / objectives / choices / completed） |
| POST | `/api/story/reward` | 发放奖励（按 `reward_id` 幂等） |
| POST | `/api/story/reset` | 重置单章或全部剧情进度 |

### 新增章节

1. `story_script.py` 的 `CHAPTERS` 追加一条：`id`、`card`、`category`、`order`、`hero`、`entry`、`nodes`
2. 新建 `locale/story/<卡编号>.zh.json` / `.en.json` / `.ja.json`：`card` 段放编号、标题、摘要、引言，`sections` 段放每个分区的 `title`、`summary` 和节点文案（战斗节点按索引对齐 `waves`）
3. 战斗节点写 `battle.map_theme` 锁地图（`arena` / `city` / `hospital` / `music` / `gym` / `airport` / `station` / `school`）；不写就是 1V1 竞技场
4. 跑一次 `python -m py_compile story_script.py`，再 `npm run build:story` 让 `story.js` 生效
5. 章节结构与跳转会在 Python 侧（`validate_chapter`，含波次数、地图合法性、`target_waves` 一致性）和前端（`StoryEngine` 构造时）各校验一遍

### 测试

```powershell
npm run test:story
```

分七段跑：

- `tests/story_engine.test.cjs` —— **32 项** `node:test` 断言，跑纯逻辑引擎：节点跳转、分支记录、战斗胜负、失败重试、重复上报、存档恢复、旧存档迁移（缺字段 / 类型全错 / 结构不符）、已完成状态不被回退、奖励防重复、无效节点、缺配置、重复 id、分区解锁初始状态
- `tests/story_wave.test.cjs` —— **14 项** `node:test` 断言，跑波次纯逻辑：按 count 展开、单组/单波上限、非法条目跳过、血量与攻速倍率、远程/近战/厚甲体型判定、攻击力与移速夹取、波次目标校正、技能归一化与轮转、场地效果合法性，以及**真实剧本每个战斗节点都能展开**
- `tests/story_locale.test.cjs` —— **7 项** `node:test` 断言，守模块化语言包：每卡三语齐全、分区与剧情配置一一对应、三语节点键与选项/波次数量一致、各类节点文案非空、卡面字段完整、分区没有放错卡、主语言包不再残留 `cards` / `sections`
- `tests/battle_space.test.cjs` —— **8 项** `node:test` 断言，跑场地纯逻辑：竞技场 1400×900（人机对抗 / 剧情共用）、出生点 (430,450)、两个补给在界内且不压出生点、无建筑无道路、普通地图 3200×2400 与机场/火车站的道路规则、返回值不共享引用
- `tests/story_map.test.cjs` —— **5 项** `node:test` 断言：默认/显式 `arena`、写错地图回落并标记 invalid、学校/火车站/体育馆/医院锁定、肉鸽与人机对抗不受影响；带 Flask 的 Python 可用时会真跑 `/battle` 路由，校验注入的 `mapTheme` / `arena` / `duel` 与过场文案
- `tests/story_ui.test.cjs` —— **19 项** DOM stub 断言，真跑编译后的 `story.js`：赛博世界剧情的英雄选择器、英雄剧情的固定出战、锁定地图标识、未解锁英雄禁用、失败后的重试与退路、胜利推进并请求发奖、已完成分区直达结束页
- `tests/story_choose.test.cjs` —— **11 项** DOM stub 断言，真跑编译后的 `choose_story.js`：卡数与分区行、锁定分区按钮禁用、解锁分区可点击并跳转、卡上的编号与通关进度

七段都会先重新编译，避免测到旧产物。

## 操作

| 按键 | 操作 |
| --- | --- |
| `WASD` / 方向键 | 移动 |
| `Q`、`E`、`R` | 施放大招 / 一技能 / 二技能 |
| `Space`（可按住） | 普通攻击，按住连续攻击 |
| `F` | 拾取附近物资 |
| `P` / `Esc` | 暂停或继续（战斗页右上角同一按钮） |
| 触控模式 | 战斗页右上角开启方向键、技能与普攻按钮 |

普通攻击基础攻速为每秒两次，可通过强化提升。被动会改变操作习惯的两个英雄：

- **滑板小子**：「滑板能飞」持续期间，空格**不再是普攻**，而是无敌起跳砸地（期间再按无效）
- **篮球少年**：普攻改为投篮，弹夹为空时无法攻击，需要等装填

肉鸽强化包括攻击、防御、吸血、闪避、移动速度、能量恢复和冷却缩减。击败敌人可获得技能经验，技能通过小强化逐步升阶解锁新效果。

## 运行与构建

### 环境要求

- Python 3.10+
- Node.js 18+ 与 npm
- Windows 10/11（打包桌面版需要）
- 开场动画工程：`npm install -g @motionharness/cli`（全局 `mh` 命令，见下方「开场动画（MotionHarness）」）

### 本地开发

```powershell
pip install -r requirements.txt
npm install
npm run build
python app.py
```

浏览器打开 Flask 输出的地址即可。也可以运行 `python server_gui.py` 启动带局域网地址显示的服务：局域网玩家连接同一网络后，在浏览器打开主机显示的地址。房间状态保存在内存中，服务停止后清除。

**改了 `frontend/*.ts` 必须重新 `npm run build`**，`static/*.js` 是编译产物且提交进仓库，不能直接改。

### 打包 Windows 桌面版

```powershell
npm install
npm run dist:win       # 安装包 → release-installer/
npm run dist:portable  # 便携版 → release-portable/
```

打包流程：`clean` 脚本清理当前版本的旧产物 → 编译前端 → PyInstaller 打包后端 → electron-builder 出包。

桌面程序自带并启动 Flask 服务；作为局域网房主时，请保持程序运行并允许 Windows 防火墙访问网络。

> **注意**：`scripts/clean-release.ps1` 只删 `win-unpacked` 与**当前版本**的产物，历史版本 exe 一律保留。不要手工删除 `release-installer/` 或 `release-portable/` 整个目录。

### 开场动画（MotionHarness）

`opening-animation/` 是可编辑的 MotionHarness Standard 工程，用于生成开场动画。**编译它必须先全局安装 CLI**，仓库根目录的 `npm install` 不包含这个依赖：

```powershell
npm install -g @motionharness/cli
mh doctor                       # 确认 CLI / ffmpeg / 导出能力
```

```powershell
cd opening-animation
mh open                         # 浏览器打开 Studio：拖时间轴、改源码
mh preview --times '[0,2,4,5.8]' --contact-sheet --output-dir .tmp/previews/p1
npm run sync:version            # 从仓库根 package.json 同步版本号
mh render .tmp/opening.mov --json '{"codec":"prores-422"}'   # 60fps 母版
```

- `mh.json` 管分辨率 / 帧率 / 时长；`src/scene.js` 的 `prepareFrame(time)` 必须是绝对时间的纯函数（禁 CSS animation / transition 与 `Math.random`），否则 seek、跳帧和逐帧导出会闪。
- 右上角版本号不硬编码：`npm run sync:version` 从上一级 `package.json` 读 `version` 生成 `src/game-meta.mjs`；宿主也能用 `window.__2DFIGHT_VERSION__` 或 `?version=` 覆盖。
- **Windows 60fps 导出**：`h264_mf` 实时管道直接出 MP4 会丢帧。先用 ProRes 422 出 `.mov` 母版，再用 `mh doctor` 列出的内嵌 ffmpeg 从文件转码（`ffmpeg -i opening.mov -c:v h264_mf -r 60 -b:v 12M -pix_fmt yuv420p opening.mp4`），最后 `mh preview --file opening.mp4` 核对帧数。PowerShell 5.1 若把 `--json` 里的双引号吃掉，把参数写进文件用 `--file <json路径>`（或 `--stdin`）传入。
- `.mh/` 与 `.tmp/` 是 CLI 运行时缓存和临时产物，已被工程内 `.gitignore` 排除，不要提交。

### 开场序列（首页）

首页加载后先播放 `opening-animation` 生成的入场动画（9 秒：3 秒健康游戏忠告 + 6 秒赛博开场），
播完自动切到 `waiting-start-motion` 生成的 4 秒待机循环，玩家按空格 / 回车 / 点击进入主页。
`sessionStorage["introShown"]` 保证一个会话只播一次，Esc 或右上角「跳过」可直接放行。

| 文件 | 作用 |
| --- | --- |
| `opening-animation/` | 入场动画工程（片头含发行公司图标 + 6 字 × 8 行健康游戏忠告） |
| `waiting-start-motion/` | 待机循环工程（4 秒无缝，首尾帧一致） |
| `loading-motion/` | 战场加载背景工程（4 秒无缝，青粉霓虹擂台） |
| `static/intro/opening.mp4` / `waiting.mp4` / `loading.mp4` | 三个工程的 60fps 成品 |
| `static/intro.js` | 首页播放编排、按键 / 点击监听、会话去重 |
| `static/loading-motion.js` | 战场过场视频播放与静态图兜底 |
| `templates/index.html` / `templates/battle.html` | 首页遮罩 / 战场过场视频容器 |

三个工程都在仓库根下，`npm run sync:version` 从根 `package.json` 读版本号。改完动画要按上节
流程重新导出 MP4 并替换 `static/intro/` 里的对应文件。旧的白底 `.splash` 启动画面已由视频片头
取代，其样式保留在 `static/style.css` 里仅作兼容。

### 战场加载背景

`/battle` 的 `.map-transition` 过场（约 4.25 秒）用 `loading.mp4` 循环当背景视频，静态图
`game_loading_1.png` 留在下层兜底。视频只有 `canplay` 后才淡入；解码失败、自动播放被拦截、
用户偏好减少动效时自动退回静态图，过场淡出时暂停视频。视频本身左侧与底部做了暗角，
保证 briefing、英雄卡、LOADING 提示这些 HTML 文案可读。

### 存档位置

| 场景 | 路径 |
| --- | --- |
| 开发环境 | `<仓库>/save/profile.json`（已 `.gitignore`） |
| 打包版本 | `%LOCALAPPDATA%/2d-da-jibai/save.json` |
| 自定义 | 环境变量 `DAJIBAI_SAVE` 指定完整路径 |

存档结构（`version: 6`）：

```json
{
  "version": 6,
  "coins": 0,
  "infinite_coins": false,
  "unlocked_heroes": [],
  "tech_nodes": {},
  "settled_runs": []
}
```

- `tech_nodes` 只记录已升级的节点 `{节点 id: 等级}`；`version` 低于 6 或含旧 `equipment_inventory` / `equipment_loadout` 的存档读档时自动退币迁移

- `infinite_coins` 设为 `true` 或把 `coins` 写成 `"infinity"` 可获得无限金币（仅供测试，界面不提供开关）
- `settled_runs` 是防止同一局重复发币的账本，重置存档时会保留
- 手改坏的字段会被 `_normalized()` 自动修正成合法值

## 项目结构

```text
2d-da-jibai/
├─ app.py                  Flask 入口 + HEROES 英雄唯一数据源
├─ tech_tree.py            科技树唯一数据源（节点 / 价格 / 前置 / 交会 / 加成 / 旧装备退币表）
├─ player_save.py          存档读写、金币结算、科技树购买与旧存档迁移
├─ map_codex.py            地图图鉴数据（布局 / 配色 / 障碍）
├─ story_script.py         剧情脚本数据（节点图 + 战斗波次配置）
├─ desktop_server.py       桌面版启动的后端服务（输出 ready 端口）
├─ server_gui.py           带局域网地址显示的服务启动器
├─ electron/main.cjs       Electron 主进程：启动后端 + 开窗口
├─ frontend/               TypeScript 源码（每个页面一份）
│  ├─ map.ts               战斗与地图逻辑（最大的一块）
│  ├─ select.ts / codex.ts / shop.ts / save.ts
│  ├─ multiplayer.ts / tech.ts / mode.ts
│  ├─ story_engine.ts      剧情状态机（纯逻辑，可单测）
│  ├─ story_wave.ts / battle_space.ts  波次数值 / 场地几何（纯逻辑，可单测）
│  └─ story.ts / choose_story.ts   剧情执行页 / 剧情选择页
├─ static/                 编译产物 + 样式 + 图片
│  ├─ app.js / select.js / …（tsc 生成，勿手改）
│  ├─ style.css / map.css / multiplayer.css
│  ├─ intro.js / loading-motion.js / intro/*.mp4   首页与战场视频
│  ├─ home-background.png / gamecom.png / 图标
│  └─ page-transition.js   站内跳转淡出过场
├─ templates/              Jinja2 模板（index / mode / select / battle / shop / codex / tech / multiplayer / story / story_choose）
├─ tests/                  剧情引擎测试（node:test）与章节 fixture
├─ opening-animation/      入场动画（MotionHarness Standard 工程，含健康游戏忠告片头）
├─ waiting-start-motion/   待机循环动画（4 秒无缝，等待空格 / 点击进入）
├─ loading-motion/         战场加载背景（4 秒无缝循环）
├─ locale/                 主语言包 zh.json / en.json / ja.json（UI、英雄、战斗）
│  └─ story/               剧情语言包：一张重现卡一个文件（<卡>.<语言>.json）
├─ save/profile.json       本地测试存档
├─ scripts/                build-backend.ps1 / clean-release.ps1
└─ tsconfig*.json          每份入口一个独立配置
```

## 开发指南

### 新增英雄

英雄机制全部集中在 `app.py` 的 `HEROES`，通常只需改这一个文件 + 三份语言包。

**1. 追加一条记录**

```python
{
    "id": "nova",                    # 唯一标识，联机协议与 URL 使用
    "name": "nova",                  # 中文名（会被语言包覆盖）
    "class_name": "定位名",
    "tagline": "一句话介绍",
    "initial": "词",                  # 头像里的单字
    "accent": "nova",                # 主题色键，只用于 CSS 与配色索引，不是逻辑标识
    "palette": {"main": "#..", "light": "#..", "dark": "#.."},
    "stats": {"攻击": 80, "防御": 60, "机动": 70},
    "combat": {
        "speed": 235,                # 移动速度
        "basic_range": 120,          # 普攻距离
        "basic_damage": 15,          # 普攻伤害
        "basic_effect": "",          # 普攻附带状态（禁锢/减速/眩晕…），空为无
        "basic_effect_turns": 0,
        "basic_beam": None,          # 普攻光效 {"color": "#..", "duration": 0.24}
        "basic_restore_label": "MELEE_RESTORE",   # 普攻按钮副标题的语言包键
        "bot_skill_effect": "眩晕",  # 人机对手的技能效果与倍率
        "bot_skill_effect_turns": 0.8,
        "bot_skill_damage_scale": 2.2,
        "thorns_damage": 0,          # 反伤数值，0 为无反伤
    },
    "skills": [ /* 三个技能，顺序即 Q / E / R，第一个必须是大招 */ ],
}
```

**2. 技能的 2 / 3 阶效果写在技能自身的 `tier_effects`**

```python
"tier_effects": {
    2: {"label": "作用范围 +40", "patch": {"radius": {"add": 40}}},
    3: {"label": "伤害提高 30%", "patch": {"damage": {"scale": 1.3}}},
}
```

`patch` 的键是技能字段名，支持 `add`（相加）、`scale`（相乘，默认取整，`"round": False` 保留小数）、`set`（直接赋值）、`base`（字段不存在时的初值）。若要改玩家状态而非技能，用 `player_patch`：

```python
3: {"label": "减伤提升，荆棘反伤提高至 20",
    "player_patch": {"thornDamageMultiplier": {"set": 0.3}, "thornReturnDamage": {"set": 20}}}
```

**3. 在三份语言包里补条目**

- `heroes.<id>`：`name`、`class_name`、`tagline`、`initial`、`stats`（三项标签的翻译）、`skills.<skill_id>` 的 `name` / `description` / `detail_description` / `kind`
- `tier_labels`：升阶文案。`zh.json` 保持中文原文（键值相同），`en.json` / `ja.json` 写翻译
- `battle.basic_hit.<id>`：该英雄的普攻命中提示，`{damage}` 为伤害占位符
- 若技能使用了新的状态效果，还需补 `battle.effects`（效果名）、`battle.messages`（提示文案），并在 `frontend/map.ts` 的 `negativeEffects` 与 `colorsByEffect` 中登记

**4. 技能逻辑**

技能的 `action` 字段决定前端如何执行。复用现有 `action`（如 `dash_aoe`、`jianghu_xia_ke_xing`）时无需改前端；新增一种表现则在 `frontend/map.ts` 的 `castSkill()` 加分支，并同步 `app.py` 的 `apply_player_attack()`，否则联机模式会正常扣蓝进冷却但不结算伤害。

**配色说明**：`palette` 会以 `--hero-main` / `--hero-light` / `--hero-dark` 三个 CSS 变量注入，头像样式已基于这些变量，新英雄无需额外写 CSS。

### 被动字段说明

```python
"passive": {
    "id": "volt_limit_break",
    "init": {"lifesteal": 0.1},                    # 开局即生效
    "on_basic_attack": {"attack_speed": 0.05},     # 每次普攻
    "on_kill": {"lifesteal": 0.01},                # 每次击杀
    "uncapped": ["attack_speed"],                  # 取消这些属性的上限
    "every_kills": 20,                             # 每 N 次击杀授予一次强化
    "every_kills_effect": "extra_meteor",          # 窗口型：窗口对应的效果 id
    "frenzy_kills": 3,                             # 阈值型：狂舞击杀累计阈值
    "minion_kills": 10,                            # 阈值型：小兵击杀累计阈值
    "threshold_effect": "extra_minion",            # 阈值型：触发后的永久加成
    "minion_bonus": 1,                             # 每次触发增加的层数
}
```

三种触发型**不要混用**：

- **窗口型**（`every_kills` + `every_kills_effect`）：一次性，`consumeBurst()` 取出即清空，如月蚀术士的额外陨石
- **阈值型**（`threshold_effect`）：**永久叠加**，每次施放都生效，如琵琶女（`minionBonus`）、科技男（`techBonus`，由 `every_kills` 触发）
- **叠层型**（`stack_required` + `stack_effect` + `stack_frenzy_turns` + `frenzy_damage_scale`）：逐敌人计数，靠 `enemy.resonanceCasts` 保证同一次施法对同一敌人只计 1 层，如电音人

属性名用 snake_case，与 `playerState` 字段的对应关系由前端的 `PASSIVE_STAT_FIELDS` 显式声明。

### 新增地图

地图数据在 `map_codex.py`，战斗内的地形与事件在 `frontend/map.ts`。新增一张图需要：

1. `map_codex.py` 补布局、配色与障碍物
2. `frontend/map.ts` 补地形绘制与事件逻辑
3. `locale/*.json` 补 `MAP_<ID>`、`MAP_TERRAIN_<ID>`、`MAP_EVENT_<ID>` 三个键

### 构建约定

- **每份 `tsconfig.*.json` 必须独立写，禁止 `extends` 基类**。`tsconfig.json` 里有 `"files": ["frontend/map.ts"]`，子配置 `extends` 后会继承这个数组，导致别的页面把整份 `map.ts` 编译进自己的 js（曾导致 `mode.js` 被打成 5792 行、模式页点击全部失效）。新加页面照抄 `tsconfig.select.json`。
- 提交前跑 `npm run typecheck`（共 9 份 tsconfig）与 `npm run build`。
- `build/`、`release-installer/`、`release-portable/`、`backend-dist/` 都是构建产物，不要手改。

### 语言包

三份语言包 `locale/zh.json` / `en.json` / `ja.json` **键结构与顺序必须一致**。`t()` 找不到键会直接显示键名，所以加键后要确认调用点对得上。

战斗文案一律用 `t(key, params)` + `battle.templates` 的 `{name}` / `{hits}` / `{damage}` 占位符，不要再用旧的 `localizeBattleText()` 片段替换（会产生「受到damage降低」这类中英混排）。

### 版本与发布

- 版本号在 `package.json`，需同步 `package-lock.json` 的两处（顶层与 `packages[""]`）
- 更新日志写在 `updates.md`，按版本分节、中英日三语
- Release 正文见 `RELEASE_NOTES_<版本>.md`
- tag 用**轻量 tag**：1.5.0 起为单 tag + 三语合一说明，1.3.x / 1.4.x 时代才是 `vX.Y.Z` + `vX.Y.Z-cn` 成对

## 常见问题

**Q：浏览器打开报错找不到 Flask？**
用与 `pip install` 相同的 Python 环境启动，或先建虚拟环境：`python -m venv .venv` 后激活。

**Q：改了 `frontend/*.ts` 但页面没变化？**
忘了 `npm run build`。`static/*.js` 是编译产物，浏览器加载的是它。

**Q：打包后存档在哪？**
`%LOCALAPPDATA%\2d-da-jibai\save.json`。开发时的 `save/profile.json` 不会被打进安装包。

**Q：联机模式房间进不去？**
房主需保持程序运行并允许防火墙放行；玩家必须处于同一局域网。房间状态在内存中，服务重启即清空。

**Q：想快速体验全部内容？**
把 `save/profile.json` 的 `infinite_coins` 设为 `true`，并在 `unlocked_heroes` 里列出所有英雄 id，或直接用仓库自带的测试存档。

**Q：桌面版窗口图标为什么不跟着语言变？**
图标随页面 `<html lang>` 切换，由 Electron 主进程在 `did-finish-load` 时读取。中文 `assets/2d_da_jibai_ico.ico`、英文 `_en.ico`、日文 `_jp.ico`。

## 许可 / License

本项目采用 [MIT + No Capture License (MITNC-1.1)](LICENSE)（SPDX: `LicenseRef-MITNC-1.1`）——MIT 条款照常授予非排除方使用、修改与分发权；第 2 条按行为定义排除方（对公开模型施加不对称研究限制或 VIP 门禁的主体及其受控团队），并保留对其的一切权利。这是 **source-available** 许可，不是 OSI 认可的开源许可；第三方依赖与上游组件仍遵循各自原有许可。

Licensed under [MIT + No Capture License (MITNC-1.1)](LICENSE) (`LicenseRef-MITNC-1.1`): MIT terms for everyone except the Excluded Parties defined in Section 2 (entities whose Controlled Group imposes asymmetric research restrictions or VIP gating on public models). This is a **source-available** license, not OSI open source. Third-party dependencies and upstream components remain under their own licenses.

## 相关链接

- [更新日志](updates.md)
- [Releases](https://github.com/Wang100426/2d-da-jibai/releases)
- [Issues](https://github.com/Wang100426/2d-da-jibai/issues)

---

<a id="2dfight-arena"></a>

[![GitHub stars](https://img.shields.io/github/stars/Wang100426/2d-da-jibai?style=flat-square)](https://github.com/Wang100426/2d-da-jibai/stargazers) [![GitHub forks](https://img.shields.io/github/forks/Wang100426/2d-da-jibai?style=flat-square)](https://github.com/Wang100426/2d-da-jibai/network/members) [![GitHub issues](https://img.shields.io/github/issues/Wang100426/2d-da-jibai?style=flat-square)](https://github.com/Wang100426/2d-da-jibai/issues) [![GitHub release](https://img.shields.io/github/v/release/Wang100426/2d-da-jibai?style=flat-square)](https://github.com/Wang100426/2d-da-jibai/releases) [![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-ff6b9d?style=flat-square)](LICENSE)

## 2DFight Arena

**English** | [中文](#2d大击败--2dfight-arena)

<p align="center"><img src="static/home-background.png" alt="2DFight Arena home key art" width="880"></p>

2DFight Arena is a cyberpunk 2D combat arena built with **Flask + plain HTML/CSS/TypeScript**. The desktop build wraps it in **Electron** with a **PyInstaller**-packaged backend. Pick a hero, fight through neon ruins, challenge an AI opponent, or battle alongside friends over a local network.

The interface ships in Chinese, English, and Japanese (2D大撃破). Current version: **3.2.0-ultra**.

## Contents

- [Feature overview](#feature-overview)
- [Game modes](#game-modes)
- [Heroes](#heroes)
- [Tech Tree](#tech-tree)
- [Maps](#maps)
- [Story Mode](#story-mode)
- [Controls](#controls)
- [Running and building](#running-and-building)
- [Project layout](#project-layout)
- [Development guide](#development-guide)
- [FAQ](#faq)
- [License](#license--license)

## Feature overview

| | |
| --- | --- |
| **Heroes** | 10 fighters — 7 free plus 3 unlocked with coins — each with a unique passive and three tiered skills |
| **Maps** | 7 cyber arenas, each with its own terrain and random event |
| **Modes** | Solo roguelike / AI duel (first to four) / LAN multiplayer |
| **Progression** | Coin settlement, hero shop, save import-export, tech tree upgrades |
| **Tech Tree** | 43 nodes across three tiers: Tier 1 has 5 branches × 3 levels + 5 fusions + Singularity Core; lighting it unlocks Tier 2; lighting Tier 2's Convergence Singularity unlocks Tier 3 (Omega Singularity), bonuses apply in combat |
| **Languages** | Simplified Chinese / English / Japanese, with identical key structures |
| **Presentation** | Site-wide click and transition animations, launch screen, optimized battle rendering |

## Game modes

- **Roguelike**: survive escalating waves and choose a combat upgrade after each wave. Kills grant skill experience, and leveling up improves a hero skill. Runs can be paused.
- **AI duel**: fight an AI opponent one-on-one; the first to win four rounds takes the match. Pick an upgrade between rounds; the next round starts after ten seconds.
- **LAN multiplayer**: enter a nickname, then **Create** or **Join** with a room code. Pick your hero inside the room; the host starts a **30-second prep phase** and the battle begins as soon as everyone is ready. The Flask room service synchronizes positions, health and energy — **teammates never damage each other** in co-op.
- **Mode selection page** (`/mode`): opened from the square card on the left of the home screen. It reuses the hero-select sidebar + detail layout, and **Confirm** saves your choice and returns home. **Start Game** then routes accordingly: roguelike → hero select, LAN → lobby, AI duel → duel select.
- **Battle transition**: a full-screen arena overview shows the map and its special event, with the chosen fighter in the lower-left and a loading animation for 5 seconds.

### Economy and saves

- **Coins**: every solo roguelike run banks coins when it ends (on death, or when quitting to hero select) at `waves reached × 10 + kills × 1`, capped at 500 per run. AI duels and LAN matches earn nothing.
- **Hero shop**: coins unlock Knight-Errant (1000), Skater Boy (1000), and Basketball Boy (1500). The entry is the coin pill in the top-right of the home and select screens.
- **Save management**: the panel in the top-right of the home screen shows coins and unlocked fighters, exports a JSON backup, imports one to overwrite, and resets behind a two-step confirmation.

## Heroes

`HEROES` in `app.py` is the single source of truth.

| Hero | Role | Attack range | Unlock |
| --- | --- | --- | --- |
| Neon Champion `volt` | Vanguard brawler | 95 | Free |
| Moss Guardian `moss` | Thorn bulwark | 150 | Free |
| Moon-Eclipse Sorcerer `luna` | Lunar gunner | 300 | Free |
| Tech Man `tech` | Hologram skirmisher | 330 | Free |
| Pipa Girl `pipa` | String controller | 200 | Free |
| DJ Volt `volt2` | Soundwave striker | 300 | Free |
| Sakura Girl `sakura` | Firework mage | 250 | Free |
| Knight-Errant `jianghu` | Lone swordsman | 150 | 1000 coins |
| Skater Boy `skater` | Street skater | 100 | 1000 coins |
| Basketball Boy `bball` | Court shooter | 200 | 1500 coins |

**Key mapping**: every hero uses **Q = ultimate, E = first ability, R = second ability**. The order of the `skills` list is the Q/E/R order.

### Hero passives

Every hero has a passive shown on the selection page. Values live in the `passive` field of each hero in `app.py`:

| Hero | Passive | Effect |
| --- | --- | --- |
| Neon Champion | Limit Break | +0.05 attack speed per basic attack; no attack-speed cap for this hero |
| Moss Guardian | Moss Gift | Starts with 10% lifesteal, +1% per kill; no lifesteal cap for this hero |
| Moon-Eclipse Sorcerer | Lunar Expansion | +5 attack range per kill (no cap); every 20 kills the next ultimate drops an extra meteor |
| Tech Man | Overclock Protocol | Every 20 kills grants **one permanent stack**: +1 afterimage round trip, +1 knockback tablet, +20% ultimate damage per stack |
| Pipa Girl | Endless Strings | After 3 frenzy kills or 10 minion kills, **Ten Ambush summons one extra minion on every cast** (stacks); frenzy lasts +1s |
| DJ Volt | Resonance | Enemies hit by skills 3 times enter 3s frenzy; +50% damage to frenzied enemies |
| Sakura Girl | Ignite | Skill hits ignite the target for 5% of your max HP per second for 3s; hitting a burning target again raises the burn by +10% per hit (up to 4×) and refreshes the duration |
| Knight-Errant | One-Strike Execution | For every 1% of health the target is missing, each attack against it gains +0.6% chance to execute it instantly |
| Skater Boy | Momentum | Every basic attack permanently grants +0.5% movement speed; attacks also deal bonus damage equal to (current speed / base speed − 1) × base damage |
| Basketball Boy | Magazine Shooter | Basic attacks become basketball shots; magazine starts at 10, +1 capacity every 5 kills, fires at 5 shots/s, cannot attack while empty |

Lunar Expansion drops the extra meteor on an enemy **inside cast range that is not the nearest one**; if there is no second target in range, nothing is dropped.

### New hero skill reference

**Skater Boy** (melee, 100)

| Key | Skill | Effect | Tier 2 | Tier 3 |
| --- | --- | --- | --- | --- |
| Q | Rad Skateboard | Hurl the board like a boomerang; it pierces buildings and deals damage plus a 1s stun on both the outbound and return path, while you move 30% slower | Range 350 → 500 | No self-slow, plus 2 extra boards at the nearest enemies |
| E | Hard Skateboard | Slam the ground for damage and a 20% slow for 3s in a 200 radius | Slow 20% → 30% | Radius 200 → 270 |
| R | Skate Flight | 5s of +30% speed with other skills locked; SPACE becomes an invulnerable leap with +20% speed that crashes down after 1s for damage and heavy knockback | 5s → 7s | The crash also stuns for 1s |

**Basketball Boy** (ranged, 200)

| Key | Skill | Effect | Tier 2 | Tier 3 |
| --- | --- | --- | --- | --- |
| Q | Fast Crossover | Dash through the 5 nearest enemies over 0.5s (invulnerable), then deal heavy damage 1s later | Also stuns for 1s | Targets 5 → 10 |
| E | Layup | Dash up to 350 forward in 1s (invulnerable, blocked by buildings), damaging and stunning enemies at the endpoint | Stun +1s | Two consecutive dashes and strikes |
| R | Sharpshooter | For 3s your magazine counts as infinite | Fire rate 5/s → 10/s | Duration +2s and basic attacks ignore range (not buildings) |

**Sakura Girl** (ranged, 250)

| Key | Skill | Effect | Tier 2 | Tier 3 |
| --- | --- | --- | --- | --- |
| Q | Sakura Song | 3s of +50% speed while taking no damage; enemies you run into are damaged and knocked back | +1s | Touched enemies also eat a Sakura Storm |
| E | Summer Festival | Open a festival zone at your attack range; enemies inside take a hit every 0.5s for 3s | +1s | Ticks every 0.25s |
| R | Sakura Storm | Spawn a radius-200 storm on the nearest enemy, pulling enemies to the center over 0.5s, then damage and a 1s stun | Extra 50% slow for 3s after the stun | Pull time becomes 1s |

**Knight-Errant** (melee, 150)

| Key | Skill | Effect | Tier 2 | Tier 3 |
| --- | --- | --- | --- | --- |
| Q | Knight-Errant Song | Invulnerable; dash to the nearest enemy within 300 every 0.5s for up to 5 strikes; never hits the same enemy twice in a row; stops immediately when nothing is in range and refunds cooldown proportionally | Each dash also stuns for 0.5s | Interval 0.25s, up to 10 dashes |
| E | Sword Rain | Push a 200-wide blade wave forward, travelling 420 and dealing 30 damage along its path (one hit per enemy per wave) | Width 200 → 300 | Blades linger 3s after landing, damaging and slowing |
| R | Sword Flight | +50% speed and +50% dodge for 3s | 3s → 5s | Speed +50% → +100% |

**DJ Volt** (ranged, 300)

| Key | Skill | Effect | Tier 2 | Tier 3 |
| --- | --- | --- | --- | --- |
| Q | Disc Storm | Hurl 10 homing records at nearby enemies, each dealing damage with light knockback | +4 records | Record damage +50% |
| E | Sound Wave | Fire a wave along your movement direction for damage and heavy knockback; it explodes on buildings for area damage | Travels further (420 → 550) | Phases through buildings and self-destructs after hitting 2 enemies |
| R | Bass Boost | Empower the next basic attack for +50% damage plus 3s frenzy (**does not count as a skill hit**) | Damage becomes 200% | Counts as a skill hit; if it completes 3 stacks they are consumed instantly and frenzy lasts 9s |

"Each cast counts only 1 stack per enemy" is enforced by the `resonanceCasts` set: Disc Storm throws 10 records but they all share one `castId`, so a single enemy only gains 1 stack. It takes **3 casts** to fill the meter.

## Tech Tree

The old equipment system was upgraded into a tech tree along the 3.2 line. All definitions live in `tech_tree.py` (single source of truth); save read/write and purchases live in `player_save.py`; the page is `/tech`.

Five base branches (Firepower / Tactics / Mobility / Energy / Armor) each have 3 tiers: tier1 up to level 5 → tier2 up to level 3 → tier3 level 1. When the tier2 nodes of two adjacent branches are maxed, they converge into a tier4 **junction node** (two-tone hexagon); once all five tier3 nodes are lit, the tier5 **Singularity Core** unlocks. Tier 1 has 21 nodes.

| Branch | tier1 (5 levels: 60/100/160/270/440) | tier2 (3 levels: 300/540/970, needs tier1 lv3) | tier3 (1 level: 2400, needs tier1 max + tier2 max) |
| --- | --- | --- | --- |
| Firepower `firepower` | Caliber `caliber`: +3 attack / lv | Crit Matrix `crit_matrix`: +3% crit / lv | Overload `overload`: +10% damage multiplier |
| Armor `armor` | Plating `plating`: +20 max HP / lv | Reactive Armor `reactive_armor`: +2% damage reduction / lv | Undying `undying`: +50 max HP, +3% damage reduction |
| Mobility `mobility` | Thruster `thruster`: +4 speed / lv | Evade Field `evade_field`: +2% dodge / lv | Phase Jump `phase_jump`: +8 speed, +3% dodge |
| Energy `energy` | Battery `battery`: +12 max energy / lv | Regen Loop `regen_loop`: +0.2 energy regen / lv | Overclock `overclock`: +8% cooldown reduction |
| Tactics `tactics` | Trigger `trigger`: +0.1 attack speed / lv | Blood Loop `blood_loop`: +1.5% lifesteal / lv | Combat Mastery `combat_mastery`: +0.25 attack speed, +3% lifesteal |

**Junction nodes (tier4, 2 levels: 1200/2000, requires both tier2 nodes maxed)**:

| Junction | Node | Bonus per level |
| --- | --- | --- |
| Armor × Firepower | Juggernaut `juggernaut` | +5 attack, +30 max HP, +1% damage reduction |
| Firepower × Tactics | Berserker `berserker` | +4 attack, +0.1 attack speed, +2% crit |
| Tactics × Mobility | Predator `predator` | +5 speed, +1.5% lifesteal, +0.05 attack speed |
| Mobility × Energy | Phase Reactor `phase_reactor` | +5 speed, +30 max energy, +2.5% cooldown reduction |
| Energy × Armor | Aegis `aegis` | +25 max HP, +1.5% damage reduction, +0.15 energy regen |

**Core (tier5)**: Singularity `singularity`, 6000 coins, requires all five tier3 nodes, multiplies every tech bonus by ×1.1 (and unlocks Tier 2 tech automatically).

### Tier 2 Tech (switch at the top of `/tech`)

Lighting the Tier 1 Singularity Core auto-unlocks Tier 2; the switch menu at the top center of `/tech` toggles between Tier 1 and Tier 2 (shows "LOCKED" until then). Tier 2 nodes are stronger and pricier, and the Tier 1 core's ×1.1 also applies to them:

| Tier 2 branch (3 levels: 2400/4000/6800) | Bonus per level |
| --- | --- |
| Firepower `asc_firepower` Annihilation Calibration | +10 attack, +4% crit chance |
| Armor `asc_armor` Singularity Plating | +130 max HP, +2.5% damage reduction |
| Mobility `asc_mobility` Warp Engine | +14 speed, +3% dodge |
| Energy `asc_energy` Zero-Point Reactor | +55 max energy, +0.45 energy regen, +3% cooldown reduction |
| Tactics `asc_tactics` Dominion Rhythm | +4 attack, +0.05 attack speed, +3% lifesteal |

**Tier 2 junction nodes (2 levels: 5200/8800, requires both Tier 2 branch nodes at level 3)**:

| Tier 2 junction | Node | Bonus per level |
| --- | --- | --- |
| Armor × Firepower | Nemesis Juggernaut `asc_juggernaut` | +12 attack, +90 max HP, +2% damage reduction |
| Firepower × Tactics | Fusion Berserker `asc_berserker` | +10 attack, +0.02 attack speed, +3% crit chance |
| Tactics × Mobility | Shadow Predator `asc_predator` | +12 speed, +3% lifesteal, +0.02 attack speed |
| Mobility × Energy | Imaginary Reactor `asc_phase_reactor` | +12 speed, +65 max energy, +2.5% cooldown reduction |
| Energy × Armor | Eternal Aegis `asc_aegis` | +90 max HP, +2% damage reduction, +0.4 energy regen |

**Tier 2 core**: Convergence Singularity `asc_singularity`, 15000 coins, requires all five Tier 2 branches at level 3, multiplies **Tier 2** bonuses by an extra ×1.25 (stacked after the Tier 1 ×1.1).

### Tier 3 Tech (switch at the top of `/tech`)

Lighting the Tier 2 Convergence Singularity auto-unlocks Tier 3; the switch menu becomes Tier 1 / Tier 2 / Tier 3 (locked tiers show "LOCKED", and the page hops to the tier the moment it unlocks). Tier 3 holds endgame numbers and the steepest prices:

| Tier 3 branch (3 levels: 9000/15000/25000) | Bonus per level |
| --- | --- |
| Firepower `ult_firepower` Terminal Calibration | +22 attack, +5% crit chance, +2% damage multiplier |
| Armor `ult_armor` Immortal Bulwark | +280 max HP, +2% damage reduction |
| Mobility `ult_mobility` Transcendent Warp | +26 speed, +4% dodge |
| Energy `ult_energy` Eternal Reactor | +120 max energy, +0.9 energy regen, +1.5% cooldown reduction |
| Tactics `ult_tactics` Final Rhythm | +10 attack, +2.5% lifesteal, +1.5% damage multiplier |

**Tier 3 junction nodes (2 levels: 19000/32000, requires both Tier 3 branch nodes at level 3)**:

| Tier 3 junction | Node | Bonus per level |
| --- | --- | --- |
| Armor × Firepower | Omega Juggernaut `ult_juggernaut` | +28 attack, +220 max HP, +2% damage reduction, +2% damage multiplier |
| Firepower × Tactics | Fusion Cataclysm `ult_berserker` | +22 attack, +3% crit chance, +3% damage multiplier |
| Tactics × Mobility | Shadow Finale `ult_predator` | +24 speed, +3% lifesteal, +2.5% damage multiplier |
| Mobility × Energy | Infinity Reactor `ult_phase_reactor` | +24 speed, +150 max energy, +1.5% cooldown reduction |
| Energy × Armor | Eternal Dawn `ult_aegis` | +220 max HP, +2% damage reduction, +0.9 energy regen, +1% lifesteal |

**Tier 3 core**: Omega Singularity `ult_singularity`, 60000 coins, requires all five Tier 3 branches at level 3, multiplies **Tier 3** bonuses by an extra ×1.5 (stacked after the Tier 1 ×1.1). 21 + 11 + 11 = 43 nodes total.

- **Purchasing**: on `/tech`, click a node to inspect its current level and next-level effect, then click Upgrade to confirm; locked / poor / maxed states are rejected. APIs: `GET /api/tech/state`, `POST /api/tech/upgrade` (`{"node_id": "..."}`); `state.layers` lists all three tiers with unlock state, and every node carries `layer` (1/2/3)
- **In combat**: `/battle` injects bonuses via `window.MAP_CONFIG.techBonuses` — active in solo / training / story, `{}` in multiplayer; the pause panel shows tech attack bonus
- **Legacy routes**: `/equipment`, `/backpack`, `/wardrobe` all 302 to `/tech`
- **Automatic save migration**: loading a save with `equipment_inventory` / `equipment_loadout` refunds coins by rarity (common 80 / uncommon 120 / rare 160 / epic 200 / legendary 240), writes the `version: 6` `tech_nodes` structure, and drops the old fields; repeated loads never refund twice

## Maps

Seven arenas, each with distinct terrain and a random event. Data source: `map_codex.py`.

| Map | Terrain | Random event |
| --- | --- | --- |
| Neon District `city` | Two horizontal and three vertical avenues cut the district into a grid; dense derelict blocks | Random traffic crosses the streets, causing heavy damage and a stun |
| Cyber Hospital `hospital` | Wider horizontal corridors with ward buildings on both sides | An anesthetist charges in and injects sedative on the first hit |
| Cyber Music Hall `music` | A wide-span hall forms a central corridor with heavy vertical cover | A harp drops and plays for 5s, dealing area damage and a 60% slow |
| Cyber Gymnasium `gym` | Four symmetric training halls around an open central ring | Bruisers charge out of buildings and chase nearby units; killing them grants skill experience |
| Cyber Airport `airport` | Eight runways radiate from a central apron, ringed by hangars | Aircraft use the eight runways randomly; collisions cause heavy damage and knockback |
| Neon Station `station` | The waiting hall seals the north side; five tracks and six platforms run south | Trains stop for 10s; being hit by a moving train knocks you back for heavy damage, and a stopped train blocks movement |
| Cyber Campus `school` | Teaching and lab buildings in the four corners around a central office ring | Class starts irregularly for 10s, slowing the whole arena and cutting attack speed and damage |

**Map codex**: the **Codex** entry in the home bottom bar (`/codex`) shows all seven arenas at once, with a to-scale layout preview, terrain notes, the random event, and building/barrier counts.

## Story Mode

Pick **Story** on the mode screen, then **Start Game** on the home screen to reach the story selector. Two lines:

- **Cyber World** (`cyber`) — stories about the city itself; you choose the fighter
- **Hero Stories** (`hero`) — side stories bound to one fighter, played as that fighter

| Route | Page |
| --- | --- |
| `/story/choose` | Story select (category tabs, chapter cards, progress state) |
| `/story?chapter=<id>` | Story runner |

The two lines handle fighters differently:

- **Cyber World**: the battle node lists every hero; **locked heroes are greyed out and unselectable**. The pick is passed through `/battle?hero=`
- **Hero Stories**: the chapter binds `hero`, the UI hides the picker, and `/battle` forces that hero server-side too (the story borrows the character, so unlock state is not checked)

### Replay cards and sections

Every story in the game is a **Replay Card**. Reading one drops you into a **memory core**.

A card can be split into several **sections** that unlock **in order**: clearing one opens the next. Each section is a self-contained memory core with its own node graph and its own save slot.

| Card | Sections |
| --- | --- |
| `RC-001` City Beneath | Prologue · A Card That Doesn't Exist / Act I · Platform Zero / Act II · The Unregistered / Finale · Memory Core |
| `RC-H01` The Champion's Debt | Segment 1 · The Debt / Segment 2 · Beneath the Cage / Segment 3 · The Last Match |
| `RC-H02` Roots of the Moss | Segment 1 · Roots / Segment 2 · Soil Memory / Segment 3 · Regrow |
| `RC-H03` Night of the Eclipse | Segment 1 · Eclipse / Segment 2 · The Borrowed Night / Segment 3 · Moonfall |

The unlock rule lives in `story_script.section_locked()`, and `/story` re-checks it on entry, so editing the URL cannot open a locked section.

### Node types

A story is a directed graph: `entry` is the first node, and nodes link onward through `next` (or through each choice option's `next`).

| Type | Purpose | Status |
| --- | --- | --- |
| `dialogue` | Speaker + body, typed at 24ms per character; click or Space to continue | Implemented |
| `choice` | Branch buttons, records the pick; number keys 1-9 work | Implemented |
| `battle` | Battle scene: spawns the scripted waves, reuses `/battle` | Implemented |
| `objective` | Goal checklist; `allow_skip` controls whether an incomplete list blocks progress | Partial (goals are toggled manually; no automatic kill/reach tracking yet) |
| `reward` | Grants coins; the server deduplicates by `reward_id` | Implemented |
| `chapter_end` | Ends the chapter and marks it complete | Implemented |

### How battle reuse works

The battle implementation is **not duplicated** — only two edges connect the story to it:

```text
/story?chapter=rc001-p0
   -> Start Battle
/battle?hero=volt&story=rc001-p0&node=p0-battle
   -> clear target_waves (win) / die (lose)
/story?chapter=rc001-p0&node=p0-battle&result=win|lose
```

- `/battle` in `app.py` reads `story` / `node` and injects `window.STORY_BATTLE = { chapter, node, target_waves, hero, return_url, map_theme, waves }`
- `map.ts` adds only a handful of hooks around the existing battle loop: `finishRun()` for the loss, `updateWaveSpawner()` for the win and wave pacing, plus the redirect back. Enemy rendering, skills, AI and collision are untouched
- Story battles **skip rogue coin settlement** (`coinSettlementEnabled()` excludes them); rewards come from `reward` nodes instead
- Story battles **never show rogue upgrades**: a cleared wave waits 2.2s and rolls straight into the next one, so strength comes from the tech tree and heroes only
- Story battles **do not stack random map events** on top of scripted wave events
- Story battle **maps are locked**: `battle.map_theme` picks the arena, and omitting it falls back to the 1V1 arena
- Story battles **never run random map events**, and the transition screen shows "Story battle · no random map events" instead of the map's random-event blurb

**1V1 arena (story default)**:

| Item | Value |
| --- | --- |
| Size | 1400 × 900 (normal maps are 3200 × 2400) |
| Player spawn | (430, 450) |
| Static geometry | No buildings, no roads — only the floor grid and the arena ring |
| Supplies | 2: health (1120, 220) / energy (250, 680) |
| Enemy spawn | 340–600 away from the player, clamped 35 inside the border, at least 70 from other living enemies |

Size, spawn, supplies and the obstacle/road switches come from `resolveBattleSpace()` in
`frontend/battle_space.ts`; `map.ts` only consumes the result. Enemy spawn points stay random inside `map.ts`.

### Story locale: one file per replay card

`locale/story/<card-id>.<lang>.json`, one per language. The main `locale/*.json` files only keep `story.categories`.

```
locale/story/RC-001.zh.json   -> { "id": "RC-001", "card": {...}, "sections": { "rc001-p0": {...}, ... } }
locale/story/RC-001.en.json
locale/story/RC-001.ja.json
locale/story/RC-H01.zh.json   -> hero-story card
```

At startup `load_story_modules()` in `app.py` merges every `<card>.<lang>.json` back into the pack's `story` section, so `story_script`'s read API is unchanged. Benefits:

- Adding a story = drop in 3 files; no edits to the three 1000+ line main packs, no merge conflicts with someone else's card
- Sections live with their card, so deleting a card is deleting 3 files
- A broken file fails loudly with its filename (`剧情语言包损坏：RC-001.zh.json`) instead of silently turning into empty text

`tests/story_locale.test.cjs` keeps the three languages aligned on node keys, option counts, and per-wave enemy/skill counts.

### Wave config: numbers in Python, text in locale

`battle.waves` is a structured array — one entry per wave — and **its index lines up with `sections.<id>.nodes.<node>.waves` in `locale/story/<card>.<lang>.json`**. `localized_chapter()` merges both sides, so the preview on the story page and the enemies actually spawned in battle come from one source.

```python
"battle": {
    "hero": None, "target_waves": 2, "map_theme": "school",
    "waves": [
        {"enemies": [{"hero": "tech", "count": 2, "hp_scale": 1.0}],
         "skills": [{"damage": 16, "cooldown": 8, "effect": "击退", "effect_turns": 0.4, "radius": 150}]},
        {"enemies": [{"hero": "tech", "count": 1, "hp_scale": 1.6},
                     {"hero": "moss", "count": 1, "hp_scale": 1.25, "armor": 0.2}],
         "skills": [{"damage": 26, "cooldown": 12, "effect": "眩晕", "effect_turns": 1, "radius": 170}],
         "hazard": {"interval": 7, "damage": 8}},
    ],
},
```

| Field | Meaning |
| --- | --- |
| `enemies[].hero` | Hero id; drives the look (palette / glyph / name) and base damage |
| `enemies[].count` | 1-8 per group, at most 24 units per wave |
| `enemies[].hp_scale` / `damage_scale` / `speed_scale` | Multipliers over that hero's base stats |
| `enemies[].armor` | 0-0.6 damage reduction ("armoured shell / shield") |
| `enemies[].kind` | Optional `grunt` / `runner` / `brute`; otherwise inferred from range and defense |
| `skills[]` | Skills for that wave's enemies: one cast every `cooldown` seconds once the player is inside `radius` |
| `hazard` | Arena effect: `damage` every `interval` seconds, optionally applying an `effect` |

Skill `effect` supports `眩晕` (stun), `禁锢` (root), `减速` (slow), `击退` (knockback) and `斩杀` (scales up as your HP drops). Expansion and clamping live in `frontend/story_wave.ts` (pure functions, unit-tested).

### Save layout

Story progress lives in its own sub-structure of the game save, isolated from coins, heroes and the tech tree:

```json
{
  "story": {
    "version": 1,
    "chapters": {
      "rc001-p0": {
        "node": "p0-battle",
        "flags": { "battle:p0-battle": true, "scouted": true },
        "objectives": { "scout": true },
        "choices": { "p0-choice": "ask" },
        "claimed_rewards": ["rc001-p0-clear"],
        "completed": false,
        "updated_at": 1761300000.0
      }
    }
  }
}
```

- A mismatched `version` **drops only the story sub-structure**; coins and heroes are left alone
- Reward dedupe: the server records `claimed_rewards`, and repeats return `already_claimed: true` with `gained: 0`
- Progress is written on every node transition via `/api/story/progress`

### Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/story/state` | Read all story progress |
| POST | `/api/story/progress` | Write one chapter's progress (node / flags / objectives / choices / completed) |
| POST | `/api/story/reward` | Grant a reward (idempotent by `reward_id`) |
| POST | `/api/story/reset` | Reset one chapter or all story progress |

### Adding a chapter

1. Append an entry to `CHAPTERS` in `story_script.py`: `id`, `card`, `category`, `order`, `hero`, `entry`, `nodes`
2. Create `locale/story/<card-id>.zh.json`, `.en.json`, `.ja.json`: the `card` block holds code / title / summary / quote, and `sections` holds each section's `title`, `summary`, node text, and index-aligned `waves` text
3. Lock a map on battle nodes with `battle.map_theme` (`arena` / `city` / `hospital` / `music` / `gym` / `airport` / `station` / `school`); omit it for the 1V1 arena
4. Run `python -m py_compile story_script.py`, then `npm run build:story`
5. Structure and transitions are validated twice — by `validate_chapter` in Python (wave count, map validity, `target_waves`) and by the `StoryEngine` constructor in the browser

### Tests

```powershell
npm run test:story
```

Seven stages:

- `tests/story_engine.test.cjs` — **32** `node:test` assertions against the pure engine: node transitions, branch recording, battle win/loss, retry after defeat, duplicate result reports, save restore, legacy-save migration (missing fields / wrong types / wrong shape), completed state never rolled back, reward dedupe, invalid nodes, missing config, duplicate ids
- `tests/story_wave.test.cjs` — **14** `node:test` assertions against the wave logic: expansion by count, per-group and per-wave caps, invalid entries skipped, HP/damage multipliers, melee/ranged/armoured archetype selection, attack and speed clamping, target-wave correction, skill normalisation and rotation, hazard validity, and every real battle node expanding to at least one enemy
- `tests/story_locale.test.cjs` — **7** `node:test` assertions guarding the modular packs: three languages per card, sections matching the script exactly, identical node keys and option/wave counts, non-empty text per node type, complete card metadata, sections filed under the right card, and no leftover `cards` / `sections` in the main packs
- `tests/battle_space.test.cjs` — **8** `node:test` assertions on the pure geometry: arena is 1400×900 (shared by duels and story battles), spawn (430,450), both supplies inside the border and clear of spawn, no buildings/roads, normal maps at 3200×2400 with airport/station road rules, and returned data not shared between calls
- `tests/story_map.test.cjs` — **5** `node:test` assertions: default/explicit `arena`, invalid map falling back with an `invalid` flag, school/station/gym/hospital locks, and rogue/duel untouched; when a Flask-capable Python is available it also drives the real `/battle` route and checks the injected `mapTheme` / `arena` / `duel` plus transition copy
- `tests/story_ui.test.cjs` — **19** DOM-stub assertions that execute the compiled `story.js`: hero picker for Cyber World stories, fixed fighter for Hero stories, locked-map badge, locked heroes disabled, retry and exit after a loss, win advancing to the reward node and calling the reward endpoint, completed sections landing on the end card
- `tests/story_choose.test.cjs` — **11** DOM-stub assertions that execute the compiled `choose_story.js`: card and section counts, locked sections disabled, unlocked sections clickable and navigating, card code and clear progress on the card

All seven recompile first so the tests never run against stale output.

## Controls

| Key | Action |
| --- | --- |
| `WASD` / Arrow keys | Move |
| `Q`, `E`, `R` | Cast ultimate / first ability / second ability |
| `Space` (holdable) | Basic attack; hold to attack continuously |
| `F` | Collect nearby supplies |
| `P` / `Esc` | Pause or resume (same button as the top-right battle control) |
| Touch mode | Enable the movement pad, skill buttons, and attack button from the battle screen |

Basic attacks start at two per second and can be improved with upgrades. Two passives change how you press keys:

- **Skater Boy**: during Skate Flight, `Space` is **no longer an attack** — it becomes the invulnerable leap slam (pressing again mid-air does nothing)
- **Basketball Boy**: basic attacks become shots; with an empty magazine you cannot attack until it reloads

Roguelike upgrades cover attack, defense, lifesteal, dodge, movement, energy regeneration, and cooldown reduction. Skill upgrades unlock new effects as skills rank up.

## Running and building

### Requirements

- Python 3.10+
- Node.js 18+ with npm
- Windows 10/11 (for the desktop build)

### Run locally

```powershell
pip install -r requirements.txt
npm install
npm run build
python app.py
```

Open the address Flask prints. Alternatively, `python server_gui.py` starts the server with a LAN address display: players on the same network open the host's address in a browser. Room state is kept in memory and cleared when the server stops.

**After editing `frontend/*.ts` you must run `npm run build`** — the `static/*.js` files are compiled output committed to the repo and must not be edited by hand.

### Build the Windows desktop app

```powershell
npm install
npm run dist:win       # installer  → release-installer/
npm run dist:portable  # portable   → release-portable/
```

The pipeline cleans the current version's old artifacts, compiles the frontend, packages the backend with PyInstaller, then builds with electron-builder.

The desktop app bundles and starts Flask. Keep it running while hosting a LAN room, and allow network access through Windows Firewall.

> **Note**: `scripts/clean-release.ps1` only removes `win-unpacked` and artifacts belonging to the **current version**. Historical installers are always preserved — never delete the whole `release-installer/` or `release-portable/` directory.

### Save locations

| Context | Path |
| --- | --- |
| Development | `<repo>/save/profile.json` (gitignored) |
| Packaged build | `%LOCALAPPDATA%/2d-da-jibai/save.json` |
| Custom | the `DAJIBAI_SAVE` environment variable |

Save layout (`version: 2`):

```json
{
  "version": 6,
  "coins": 0,
  "infinite_coins": false,
  "unlocked_heroes": [],
  "tech_nodes": {},
  "settled_runs": []
}
```

- `tech_nodes` only stores upgraded nodes as `{node id: level}`; saves below version 6 (or carrying the old `equipment_inventory` / `equipment_loadout`) are refunded and migrated on load

- Set `infinite_coins` to `true`, or write `"coins": "infinity"`, for unlimited coins (test only — there is deliberately no in-game toggle)
- `settled_runs` is the ledger that prevents the same run from paying out twice and survives a save reset
- Hand-edited broken fields are repaired by `_normalized()`

## Project layout

```text
2d-da-jibai/
├─ app.py                  Flask entry point + HEROES, the hero source of truth
├─ tech_tree.py            Single source for the tech tree (nodes / costs / prereqs / junctions / bonuses / legacy refunds)
├─ player_save.py          Save I/O, coin settlement, tech tree purchases and legacy save migration
├─ map_codex.py            Map codex data (layout / palette / obstacles)
├─ story_script.py         Story script data (node graph + battle wave config)
├─ desktop_server.py       Backend launched by the desktop build (emits the ready port)
├─ server_gui.py           Server launcher that displays the LAN address
├─ electron/main.cjs       Electron main process: start backend, open window
├─ frontend/               TypeScript sources (one per page)
│  ├─ map.ts               Combat and map logic (the largest module)
│  ├─ select.ts / codex.ts / shop.ts / save.ts
│  ├─ multiplayer.ts / tech.ts / mode.ts
│  ├─ story_engine.ts      Story state machine (pure logic, unit-tested)
│  ├─ story_wave.ts / battle_space.ts  Wave numbers / battlefield geometry (pure, unit-tested)
│  └─ story.ts / choose_story.ts   Story runner / story select
├─ static/                 Compiled output + styles + images
│  ├─ app.js / select.js / … (generated by tsc, do not edit)
│  ├─ style.css / map.css / multiplayer.css
│  ├─ intro.js / loading-motion.js / intro/*.mp4   Intro & battle videos
│  ├─ home-background.png / gamecom.png / icons
│  └─ page-transition.js   Fade-out transition for in-site navigation
├─ templates/              Jinja2 templates (index / mode / select / battle / shop / codex / tech / multiplayer / story / story_choose)
├─ tests/                  Story engine tests (node:test) and chapter fixture
├─ opening-animation/      Intro animation (incl. health-game compliance splash)
├─ waiting-start-motion/   Waiting loop (seamless 4s, waits for SPACE / click)
├─ loading-motion/         Battle loading backdrop (seamless 4s loop)
├─ locale/                 Main packs zh.json / en.json / ja.json (UI, heroes, combat)
│  └─ story/               Story packs: one file per replay card (<card>.<lang>.json)
├─ save/profile.json       Local test save
├─ scripts/                build-backend.ps1 / clean-release.ps1
└─ tsconfig*.json          One independent config per entry point
```

## Development guide

### Adding a hero

Hero mechanics live entirely in `HEROES` in `app.py`, so a new hero usually means editing that one file plus the three language packs.

**1. Append an entry**

```python
{
    "id": "nova",                    # unique id used by the multiplayer protocol and URLs
    "name": "nova",                  # Chinese name (overridden by the language pack)
    "class_name": "role",
    "tagline": "one-line pitch",
    "initial": "glyph",              # single character shown on the portrait
    "accent": "nova",                # theme key for CSS and palette lookup only, never for logic
    "palette": {"main": "#..", "light": "#..", "dark": "#.."},
    "stats": {"攻击": 80, "防御": 60, "机动": 70},
    "combat": {
        "speed": 235,                # movement speed
        "basic_range": 120,          # attack range
        "basic_damage": 15,          # attack damage
        "basic_effect": "",          # status applied on hit (禁锢/减速/眩晕…), empty for none
        "basic_effect_turns": 0,
        "basic_beam": None,          # hit beam {"color": "#..", "duration": 0.24}
        "basic_restore_label": "MELEE_RESTORE",   # locale key for the attack button subtitle
        "bot_skill_effect": "眩晕",  # AI opponent skill effect and multipliers
        "bot_skill_effect_turns": 0.8,
        "bot_skill_damage_scale": 2.2,
        "thorns_damage": 0,          # thorn retaliation damage, 0 for none
    },
    "skills": [ /* three skills in Q / E / R order; the first must be the ultimate */ ],
}
```

**2. Declare tier 2 and 3 effects on each skill's own `tier_effects`**

```python
"tier_effects": {
    2: {"label": "作用范围 +40", "patch": {"radius": {"add": 40}}},
    3: {"label": "伤害提高 30%", "patch": {"damage": {"scale": 1.3}}},
}
```

`patch` keys are skill field names and accept `add`, `scale` (rounded by default; pass `"round": False` to keep decimals), `set`, and `base` (value used when the field is absent). To change player state instead, use `player_patch`:

```python
3: {"label": "减伤提升，荆棘反伤提高至 20",
    "player_patch": {"thornDamageMultiplier": {"set": 0.3}, "thornReturnDamage": {"set": 20}}}
```

**3. Add locale entries to all three packs**

- `heroes.<id>`: `name`, `class_name`, `tagline`, `initial`, `stats` (the three stat labels), and each `skills.<skill_id>` entry with `name` / `description` / `detail_description` / `kind`
- `tier_labels`: tier-up text; `zh.json` keeps the Chinese source, `en.json` / `ja.json` hold translations
- `battle.basic_hit.<id>`: the hero's basic-attack hit message with `{damage}` as the placeholder
- For a new status effect, also add `battle.effects` and `battle.messages`, then register it in `negativeEffects` and `colorsByEffect` in `frontend/map.ts`

**4. Skill logic**

A skill's `action` field decides how the frontend runs it. Reusing an existing action (such as `dash_aoe` or `jianghu_xia_ke_xing`) needs no frontend change. A new behaviour needs a branch in `castSkill()` in `frontend/map.ts` **and** a matching branch in `apply_player_attack()` in `app.py`, otherwise LAN matches will spend energy and cooldown without resolving damage.

**Palette note**: `palette` is injected as `--hero-main`, `--hero-light`, and `--hero-dark`. Portrait styling is already built on those variables, so a new hero needs no extra CSS.

### Passive fields

```python
"passive": {
    "id": "volt_limit_break",
    "init": {"lifesteal": 0.1},                    # applied at run start
    "on_basic_attack": {"attack_speed": 0.05},     # per basic attack
    "on_kill": {"lifesteal": 0.01},                # per kill
    "uncapped": ["attack_speed"],                  # lift the cap on these stats
    "every_kills": 20,                             # grant a buff every N kills
    "every_kills_effect": "extra_meteor",          # window type: effect id
    "frenzy_kills": 3,                             # threshold type: frenzy kill count
    "minion_kills": 10,                            # threshold type: minion kill count
    "threshold_effect": "extra_minion",            # threshold type: permanent stacking bonus
    "minion_bonus": 1,                             # stacks granted per threshold
}
```

Do not mix the three trigger styles:

- **Window** (`every_kills` + `every_kills_effect`): single-use, consumed by `consumeBurst()`, e.g. Lunar Expansion's extra meteor
- **Threshold** (`threshold_effect`): **permanent and stacking**, applies to every cast, e.g. Pipa Girl (`minionBonus`) and Tech Man (`techBonus`, driven by `every_kills`)
- **Stack** (`stack_required` + `stack_effect` + `stack_frenzy_turns` + `frenzy_damage_scale`): counted per enemy, with `enemy.resonanceCasts` ensuring one cast counts once per enemy, e.g. DJ Volt

Stat names are snake_case; the mapping to `playerState` fields is declared explicitly in the frontend's `PASSIVE_STAT_FIELDS`.

### Adding a map

Map data lives in `map_codex.py`; in-battle terrain and events live in `frontend/map.ts`. A new map needs:

1. Layout, palette, and obstacles in `map_codex.py`
2. Terrain drawing and event logic in `frontend/map.ts`
3. `MAP_<ID>`, `MAP_TERRAIN_<ID>`, and `MAP_EVENT_<ID>` in every `locale/*.json`

### Build conventions

- **Every `tsconfig.*.json` must be standalone — never `extends` the base config.** `tsconfig.json` declares `"files": ["frontend/map.ts"]`, and an extending config inherits that array, which silently compiles the whole of `map.ts` into another page's bundle (this once turned `mode.js` into 5792 lines and broke every click on the mode page). Copy `tsconfig.select.json` when adding a page.
- Run `npm run typecheck` (9 tsconfigs) and `npm run build` before committing.
- `build/`, `release-installer/`, `release-portable/`, and `backend-dist/` are build artifacts — do not edit them by hand.

### Locale packs

`locale/zh.json`, `en.json`, and `ja.json` **must keep identical key structures and order**. `t()` falls back to printing the key name, so every new key needs a matching call site.

Combat text must go through `t(key, params)` with the `{name}` / `{hits}` / `{damage}` placeholders in `battle.templates`. Do not add new `localizeBattleText()` fragment replacements — that approach produces mixed-language lines such as `受到damage降低 45%`.

### Versioning and releases

- The version lives in `package.json` and must be mirrored in two places in `package-lock.json` (top level and `packages[""]`)
- Changelogs go in `updates.md`, one section per version, in Chinese, English, and Japanese
- Release bodies go in `RELEASE_NOTES_<version>.md`
- Tags are **lightweight**: since 1.5.0 it is a single tag with a trilingual body; only 1.3.x / 1.4.x used the `vX.Y.Z` + `vX.Y.Z-cn` pair

## FAQ

**Flask is missing when I run it in the browser?**
Start it with the same Python environment you installed into, or create a virtualenv first: `python -m venv .venv`, then activate it.

**I edited `frontend/*.ts` but nothing changed.**
You forgot `npm run build`. The browser loads the compiled `static/*.js`.

**Where is the save after packaging?**
`%LOCALAPPDATA%\2d-da-jibai\save.json`. The development `save/profile.json` is not bundled into the installer.

**LAN rooms do not connect.**
The host must keep the app running and allow it through the firewall, and every player must be on the same network. Room state is in memory and is cleared when the server restarts.

**How do I try everything quickly?**
Set `infinite_coins` to `true` in `save/profile.json` and list every hero id in `unlocked_heroes`, or just use the test save that ships with the repo.

**Why does the desktop window icon follow the language?**
The icon follows `<html lang>`; Electron's main process reads it on `did-finish-load`. Chinese uses `assets/2d_da_jibai_ico.ico`, English `_en.ico`, Japanese `_jp.ico`.

## Links

- [Changelog](updates.md)
- [Releases](https://github.com/Wang100426/2d-da-jibai/releases)
- [Issues](https://github.com/Wang100426/2d-da-jibai/issues)
