# 更新日志 / Updates

## 3.2.0-ultra

### 中文

- **装备系统升级为科技树**：原装备页 / 背包 / 衣柜统一替换为 `/tech` 科技树（旧路由自动跳转）。五条分支（火力 / 战术 / 机动 / 能量 / 装甲）各 3 层共 15 个节点，相邻两系 tier2 满级后汇合成 5 个交会节点（重装火力、狂战核心、猎杀本能、相位反应堆、能量壁垒），五系终极节点全点亮后解锁奇点核心（全加成 ×1.1）。加成通过 `techBonuses` 带入单机 / 训练场 / 剧情战斗，联机对局不生效。旧存档读取时按装备品质自动退币并迁移为 `version: 6` 的 `tech_nodes`，重复读档不会二次退币。
- **二阶科技**：科技树页面顶部中间新增阶位切换菜单（一阶科技 / 二阶科技）。点亮一阶奇点核心后二阶自动开启（未解锁时标签显示「未解锁」，解锁瞬间自动切到二阶）。二阶含 5 条更强的分支节点（3 级：攻击 +10、暴击 +4%、生命 +130、减伤 +2.5%、移速 +14、闪避 +3% 等）、5 个二阶交会节点（天罚重装、聚变狂潮、暗影猎杀、虚数反应堆、永昼壁垒）和归一奇点核心（二阶加成额外 ×1.25），共 11 个新节点。
- **三阶科技**：点亮二阶归一奇点后三阶自动解锁，切顶菜单扩展为一阶 / 二阶 / 三阶三档（三阶标签为橙红色，解锁瞬间自动切到三阶）。三阶新增 5 条终局分支（3 级：9000 / 15000 / 25000，每级攻击 +22、暴击 +5%、伤害倍率 +2%、生命 +280、减伤 +2%、移速 +26、闪避 +4%、能量 +120、回能 +0.9、冷却缩减 +1.5%、吸血 +2.5% 等）、5 个三阶交会节点（终焉重装、聚变终潮、暗影终猎、虚数终炉、永昼终壁，2 级：19000 / 32000）和终焉奇点核心（60000 金币，三阶加成额外 ×1.5），共 11 个新节点，全树 43 个节点。
- **新怪物 Boss**：第 5 波首现，之后每 3 波（5 / 8 / 11 / 14 …）追加一只不占小怪名额的 Boss，基础 3000 血 / 46 攻 / 20 移速，血量成长比小怪陡得多（第 5 波 8280 血、第 8 波 15390 血、第 15 波 42480 血）；体型巨大、戴金色王冠与大血条，血量与伤害极高但移速很慢。击败可获得 420 点技能经验（足够连升 4 级技能经验等级），死亡结算新增 Boss 击杀分类。
- **怪物击退卡墙修复**：击退、牵引、落点与移动判定统一使用同一套碰撞半径（24），不再把敌人推进「距墙 17~24 像素」的移动死角；双刀换位、超投、三阶牵引等会直接改坐标的技能也改为先校验落点再写入，被击退或推挤到墙角的怪物不会再原地冻结。

### English

- **Equipment system upgraded to a Tech Tree:** the old equipment, backpack, and wardrobe pages are replaced by `/tech` (legacy routes redirect automatically). Five branches (Firepower / Tactics / Mobility / Energy / Armor) each have 3 tiers for 15 nodes; maxing the tier2 nodes of two adjacent branches converges into one of 5 junction nodes (Juggernaut, Berserker, Predator, Phase Reactor, Aegis), and lighting all five tier3 nodes unlocks the Singularity Core (all bonuses ×1.1). Bonuses reach solo / training / story battles via `techBonuses` and stay disabled in multiplayer. Old saves are refunded by equipment rarity and migrated to the `version: 6` `tech_nodes` format on load, with no double refund.
- **Tier 2 Tech:** a tier switch menu now sits at the top center of the tech tree page (Tier 1 / Tier 2). Lighting the Tier 1 Singularity Core auto-unlocks Tier 2 (locked tab shows "LOCKED", and the page hops into Tier 2 the moment it unlocks). Tier 2 adds 5 stronger branch nodes (3 levels: +10 attack, +4% crit, +130 HP, +2.5% damage reduction, +14 speed, +3% dodge, etc.), 5 Tier 2 junctions (Nemesis Juggernaut, Fusion Berserker, Shadow Predator, Imaginary Reactor, Eternal Aegis), and the Convergence Singularity core (extra ×1.25 to Tier 2 bonuses) — 11 new nodes.
- **Tier 3 Tech:** lighting the Tier 2 Convergence Singularity auto-unlocks Tier 3 and expands the top switch menu to Tier 1 / Tier 2 / Tier 3 (orange-red tab, auto-switches to Tier 3 on unlock). Tier 3 adds 5 endgame branches (3 levels: 9000 / 15000 / 25000; per level +22 attack, +5% crit, +2% damage multiplier, +280 HP, +2% damage reduction, +26 speed, +4% dodge, +120 energy, +0.9 energy regen, +1.5% cooldown reduction, +2.5% lifesteal, etc.), 5 Tier 3 junctions (Omega Juggernaut, Fusion Cataclysm, Shadow Finale, Infinity Reactor, Eternal Dawn; 2 levels: 19000 / 32000), and the Omega Singularity core (60000 coins, extra ×1.5 to Tier 3 bonuses) — 11 new nodes, 43 total.
- **New Boss Enemy:** first appears on wave 5 and returns every 3 waves after that (5 / 8 / 11 / 14 …), adding one Boss on top of the regular spawn count. Base stats are 3000 HP / 46 attack / 20 speed, and its HP scales far more steeply than regular enemies (8280 HP on wave 5, 15390 on wave 8, 42480 on wave 15); it is huge, wears a golden crown and a big HP bar, hits and tanks hard, and crawls. Defeating it grants 420 skill experience (four early skill-EXP levels) and appears as its own Boss category in the run kill breakdown.
- **Fixed enemies getting stuck in walls after knockback:** knockback, pulls, landing spots, and movement now share one collision radius (24) instead of pushing enemies into the 17–24 px dead zone, and skills that reposition enemies directly (dualblade swap, super throw, tier 3 pull) now validate the destination before writing coordinates, so nothing gets pinned and frozen against walls.

### 日本語

- **装備システムをテックツリーへ刷新**：従来の装備・バックパック・ワードローブ画面は `/tech` テックツリーに統合され、旧ルートは自動転送されます。5 系統（火力／戦術／機動／エネルギー／装甲）それぞれ 3 層の計 15 ノードに加え、隣接 2 系統の tier2 を満級にすると 5 つの交会ノード（重装火力・狂戦核心・狩猟本能・位相炉・エネルギー障壁）が開放され、5 系統の最終ノードをすべて点灯すると特異点コア（全ボーナス ×1.1）が解放されます。ボーナスは `techBonuses` 経由でソロ／トレーニング／ストーリー戦闘に反映され、マルチ対戦では無効です。旧セーブは読み込み時に装備レア度に応じて返金され、`version: 6` の `tech_nodes` 形式へ自動移行します（二重返金は発生しません）。
- **二階テック**：テックツリーページ上部中央に階層切替メニュー（一階テック／二階テック）を追加しました。一階の特異点コアを点灯すると二階が自動解放され（未解放タブは「未解放」表示、解放の瞬間に二階へ自動切替）、より強力な 5 つの二階分岐ノード（3 レベル：攻撃 +10、会心 +4%、最大HP +130、軽減 +2.5%、移動 +14、回避 +3% など）、5 つの二階交会ノード（天罰重装・融合狂潮・シャドウハント・虚数炉・永昼の障壁）、収束特異点コア（二階ボーナスをさらに ×1.25）の計 11 ノードを追加しました。
- **三階テック**：二階の収束特異点を点灯すると三階が自動解放され、上部メニューが一階／二階／三階の 3 段に拡張されます（三階タブはオレンジ色、解放の瞬間に三階へ自動切替）。三階では 5 つの終盤分岐ノード（3 レベル：9000／15000／25000、レベルごとに攻撃 +22、会心 +5%、ダメージ倍率 +2%、最大HP +280、軽減 +2%、移動 +26、回避 +4%、最大エネルギー +120、回復 +0.9、クールダウン短縮 +1.5%、吸血 +2.5% など）、5 つの三階交会ノード（終焉重装・融合終潮・シャドウ終猟・虚数終炉・永昼終壁、2 レベル：19000／32000）、終焉特異点コア（60000 ゴールド、三階ボーナスをさらに ×1.5）を追加し、計 11 ノード・全ツリー 43 ノードになりました。
- **新モンスター「ボス」**：5 ウェーブ目に初出現し、以降は 3 ウェーブごと（5／8／11／14 …）に通常の出現数とは別枠でボスが 1 体追加されます。基礎値は HP 3000／攻撃 46／移動速度 20 で、HP の成長は通常の敵よりはるかに急で（5 ウェーブ目 8280、8 ウェーブ目 15390、15 ウェーブ目 42480）、巨体に金色の王冠と大きな HP バーを備え、HP と攻撃力は非常に高い一方で移動はとても遅いです。撃破するとスキル経験値 420 を獲得でき（序盤のスキル経験値レベルを 4 段階連続アップ）、リザルトの撃破内訳にもボス分類が追加されます。
- **ノックバック後の敵が壁に挟まって動けなくなる不具合を修正**：ノックバック・引き寄せ・着地・移動の判定を同じ衝突半径（24）に統一し、壁から 17〜24 ピクセルの「動けない死角」に押し込まれないようにしました。さらに双刀の入れ替え・超投げ・三階引き寄せなど座標を直接書き換えるスキルは、書き込む前に着地点の通行可否を確認するようにしたので、壁際に押し込まれた敵が固まることはなくなりました。

## 3.2.0-bdn

### 中文

- **训练场**：主页客厅桌面新增入口，可用任意英雄进入独立训练战场。支持自由摆放 AI 怪物与木桩、开关 AI 行为、木桩累计统计伤害；训练场可直接展开全部可用强化（含英雄专属卡），支持自杀测试与无限冷却开关，不结算金币。
- **升级 / 装备窗口重做**：普通强化、人机强化与技能等级升级统一为居中窗口「左侧一列三选一（三张等分窗口主体高度）+ 右侧大框」。先点选预览变化（仅受影响项绿色高亮并显示「当前 → 升级后」，专属卡额外展示技能提升与具体数值，技能升级常显伤害 / 范围 / 冷却及升阶描述变化），再点同一项才确认生效并播放放大淡化动画与音效。
- **强化与入场演出**：选中强化后锁定另外两张卡、选中放大高亮、其余缩小淡化并播放音效；点击进入按钮后按钮向右快速移出，播放音效并黑屏淡入过渡。两段音效统一走全局音量与静音设置。
- **等级升级动画与触屏技能按钮**：技能等级升级接入同样的选中锁定、放大淡化与音效；触屏圆形技能按钮改为显示技能名称，就绪时外圈星光环绕，冷却时切换为外圈红色进度环与中心红色倒计时（普攻同步支持）。
- **地图事件文案与手感**：三语地图随机事件介绍与实际波次机制对齐；古风小镇年夜饭拾取改为 F 键，避免误触技能；场地死亡原因具体化，健身房壮汉显示「被肌肉男一拳干飞了」、飞机显示「被飞机撞飞了」，列车、车辆、龙卷风保留各自专属死因。

### English

- **Training Ground:** A new desk entry in the home living room opens a dedicated practice battlefield with any hero. Place AI enemies and damage dummies freely, toggle AI behavior, track cumulative dummy damage, browse every available upgrade (including hero exclusives), test self-defeat, and toggle infinite cooldowns — no gold is awarded.
- **Upgrade / Equipment Workbench Rebuilt:** Roguelike upgrades, duel upgrades, and skill level-ups now share one centered window: three equal-height options stacked on the left and a full detail panel on the right. Click once to select and preview (only changed stats glow green with "Current → Upgraded"; exclusive cards show skill boosts and concrete numbers; skill level-ups show damage / radius / cooldown and tier description changes), then click the same option again to confirm with the zoom-and-fade animation and sound.
- **Upgrade & Entry Effects:** Picking an upgrade locks the other two cards, enlarges and highlights the choice, shrinks and fades the rest, and plays a bonus sound. Clicking Enter slides the button quickly off to the right, plays a clear-combo sound, and fades to black before loading the battle. Both sounds respect global volume and mute.
- **Level-Up Animation & Touch Skill Buttons:** Skill level-ups use the same lock / zoom-fade / sound treatment. Touch-mode circular buttons now show skill names instead of letters, with a starlight ring while ready and a red progress arc plus red countdown while cooling (basic attack included).
- **Map Event Copy & Controls:** Trilingual map event descriptions now match the actual wave mechanics; the Ancient Town year-end dinner pickup moves to F so it no longer conflicts with skills; field deaths now show specific causes such as "knocked flying by a muscle man" and "struck by a plane", alongside existing train, car, and tornado causes.

### 日本語

- **トレーニング場**：ホームのリビング卓上に新規入口を追加。任意のヒーローで専用練習場へ入り、AI モンスターとダミーの自由配置、AI 挙動のオンオフ、ダミー累計ダメージ計測が可能です。全強化（ヒーロー専用カード含む）を展開でき、自滅テストとクールダウン無限スイッチにも対応し、ゴールドは加算されません。
- **強化／装備ウィンドウを全面改修**：通常強化・対戦強化・スキルレベルアップを中央配置の共通画面に統一しました。左側に高さを三等分した選択肢 3 枚、右側に詳細大枠を配置します。1 回目のクリックで選択とプレビュー（変化した項目だけ緑色で「現在 → 強化後」、専用カードはスキル強化と数値、スキル強化はダメージ／範囲／クールダウンと階級説明の変化を表示）、同じ項目をもう一度クリックして確定し、拡大フェード演出と効果音が再生されます。
- **強化・入場演出**：強化確定時は他の 2 枚をロックし、選択肢を拡大強調して残りを縮小フェードさせ、効果音を再生します。入場ボタンを押すとボタンが右へ高速に退場し、効果音とともに全画面が黒へフェードして戦闘へ移ります。両効果音は共通音量・ミュート設定に連動します。
- **レベルアップ演出とタッチ操作ボタン**：スキルレベルアップにも同じ選択ロック・拡大フェード・効果音を適用しました。タッチモードの円形ボタンは文字ではなくスキル名を表示し、待機時は外側に星光、クールダウン中は赤い進捗リングと中央の赤い残り秒数へ切り替わります（通常攻撃も同様）。
- **マップイベント文言と操作**：三語のマップランダムイベント説明を実際の波次挙動に合わせて更新しました。古風な町の年夜飯は誤操作を避けるため F キーへ変更。場内死因も具体化し、ジムの筋肉男なら「筋肉男に一発で吹き飛ばされた」、飛行機なら「飛行機に突っ込まれて吹き飛ばされた」と表示され、列車・車・竜巻の専用死因はそのまま維持します。

## 3.2.0-go-patch01

### 中文

- **乐队少女二技能层数修复**：「热烈弹唱」结束后会把被动层数还原为施放前的数值，不再因为持续命中卡死在 100 层；锁定期间重复施放不会覆盖原始快照，衰减与后续叠层恢复正常。本版以 diff patch 形式发布，可直接对 3.2.0-go 打补丁。

### English

- **Band Girl "Blazing Encore" stack fix:** when the skill ends, passive stacks now restore to their pre-cast value instead of staying stuck at 100 while you keep landing hits. Re-casting during the lock no longer overwrites the original snapshot, so decay and stack growth work normally again. Shipped as a diff patch against 3.2.0-go.

### 日本語

- **バンドガール「熱烈弾唱」の層数修正**：スキル終了時にパッシブ層数が発動前の値へ戻るようになり、命中を続けても 100 層で固定されなくなりました。ロック中の再発動でスナップショットが上書きされないため、減衰と層の増減が正常に機能します。本版は 3.2.0-go 向けの diff パッチとして公開します。

## 3.2.0-go

### 中文

- **新英雄「糖果女孩」**：PL 武器系，标语「棉花糖……甜甜的……好吃……」，普攻距离 250。被动「爱吃糖」每击杀 10 个敌人随机把场上一个敌人标记为【糖果】（场上没怪就标记下一个出现的），攻击命中它就会把它当糖果吃掉——直接秒杀并回复生命。一技能「糖糖炸弹」向最近的敌人投掷糖弹，爆炸造成范围伤害并在地面留下持续减速的糖霜，二阶伤害与范围翻倍、减速延长到 5 秒，三阶一次投出 3 枚糖弹，被至少 2 枚同时波及的敌人会被完全禁锢。二技能「巨大棒棒糖」举起棒棒糖绕身旋转，击退普攻范围内敌人并造成中等伤害，二阶每 0.5 秒转一圈、持续 3 秒，三阶旋转期间使用一技能会持续朝周围环身发射糖弹。大招「吃糖吗」撒出带毒的糖果吸引敌人，吃到糖果的敌人受伤、被标记为【糖果】并获得 5 秒【狂舞】，二阶中毒的敌人持续灼烧身边敌人，三阶糖果增至 10 个、狂舞延长到 7 秒。配套五张专属强化卡。
- **新英雄「乐队少女」**：MS 武器系，标语「摇滚和乐队，才是真正的盛夏！」，普攻距离 250。被动「Rock'n Roll!」连续攻击命中叠加层数（最多 100 层，每层 +10% 攻速 / 移速 / 伤害，满层额外 5 层效果），未命中超过 5 秒后每秒掉 1 层；普攻挥动电吉他造成扇形伤害，普攻范围内敌人超过 3 个时改为弹奏造成范围伤害。一技能「雷霆和弦」音波震晕 1 秒并赋予 3 次强化普攻（前空翻跃至敌人位置砸地造成范围伤害与眩晕），二阶眩晕延至 3 秒，三阶 5 次强化普攻且强普击杀返还 1 次。二技能「热烈弹唱」立即叠满并锁定被动、移速 +50% 持续 6 秒，二阶 10 秒，三阶额外再叠 100 层。大招「乐队集合」原地停步召唤贝斯手（持续击退）、架子鼓手（范围伤害）、键盘手（回血）持续 5 秒，二阶乐手效果 +50%，三阶加入主唱（高额范围伤害）且持续 10 秒。
- **地图事件全面升级**：所有地图事件改为随波数递增的依次波次触发，冷却、密度、伤害、速度同步攀升。霓虹城区每条道路依次冲出车辆（第 5 波起每条路双车连发），霓虹海滩新增依次拍岸的霓虹浪涌，医院分批突入麻醉医生、音乐关卡逐把落下竖琴、健身房连波冲出肌肉壮汉，机场航班、火车站列车、学校上课、古镇年夜饭与风谷龙卷风均随波数加强。
- **被动进度条补全**：全部 20 位英雄的被动均已绑定到角色头顶的弧形进度条。新增乐队少女「Rock'n Roll!」层数（满层转金色）、飞索超人「高空充能」层数、血月死神「以血养血」击杀层数、零号壁垒「绝对装甲」充能层数、光暗双生「光暗充能」格数显示。
- **英雄说话气泡**：为全部 20 位英雄按人设编写待机、普攻、技能、击杀、阵亡五类三语台词（每类 2 句）。战斗中交互会在角色头顶弹出英雄配色的气泡并逐字输出，带冷却与优先级避免刷屏；阵亡及失败结算时，死亡界面逐字展示该英雄的专属台词。

### English

- **New hero — Candy Girl:** a PL-type fighter with the tagline "Marshmallow… so sweet… so good…" and a 250 attack range. The "Sweet Tooth" passive marks one random remaining enemy as "Candy" every 10 kills (or the next enemy to appear if the field is empty); hitting a marked enemy eats it as candy, instantly killing it and restoring health. Skill 1 "Candy Bomb" lobs a sugar bomb at the nearest enemy for area damage and leaves a slowing frost patch that lasts 3 seconds — second tier doubles damage and radius and extends the slow to 5 seconds, third tier throws 3 bombs at once and fully roots anyone caught by two or more. Skill 2 "Giant Lollipop" spins a huge lollipop around the hero, knocking back enemies in basic-attack range for moderate damage; second tier spins once every 0.5 seconds for 3 seconds, third tier keeps firing bombs all around while the spin lasts. The ultimate "Want Some Candy?" scatters poisoned candies that lure enemies in; those who eat one take damage, are marked as "Candy" and gain 5 seconds of Frenzy — second tier makes poisoned enemies scorch nearby foes, third tier raises the candy count to 10 and Frenzy to 7 seconds. Comes with five exclusive upgrades.
- **New hero — Band Girl:** an MS-type fighter with the tagline "Rock 'n' roll and a band — that's the real summer!" and a 250 attack range. The "Rock'n Roll!" passive stacks on consecutive hits (up to 100 layers, +10% attack speed / move speed / damage per layer, plus an extra 5 layers' worth at full stacks) and loses 1 layer per second after 5 seconds without a hit. Basic attacks swing an electric guitar in a fan-shaped arc, switching to a full-band chord for area damage when more than 3 enemies are in range. Skill 1 "Thunder Chord" stuns nearby enemies for 1 second and grants 3 empowered attacks (front-flip to an enemy and smash the guitar down for area damage and stun); tier 2 extends stun to 3 seconds, tier 3 raises the charges to 5 and refunds 1 charge on a kill. Skill 2 "Blazing Encore" instantly fills and locks passive stacks while granting +50% move speed for 6 seconds (10s at tier 2, plus another 100 stacks at tier 3). The ultimate "Band Assembly" stops you in place and summons a bassist (continuous knockback), drummer (area damage), and keyboardist (healing) for 5 seconds; tier 2 boosts all members by 50%, tier 3 adds a vocalist with heavy area damage and extends the duration to 10 seconds.
- **Map events overhauled:** every map event now triggers in sequential volleys that scale with the wave, ramping up frequency, density, speed, and damage. In Neon City, cars now charge down each road in sequence (two cars per road from wave 5 onward), and Neon Beach gains sequential neon surges; hospitals deploy anesthetists in batches, music levels drop harps one by one, and gyms release successive waves of muscle rushers. Airport flights, station trains, school classes, ancient-town dinners, and valley tornadoes all intensify with each wave.
- **Passive meters completed:** all 20 heroes now have their passive bound to the arc meter above the character. Added live readouts for Band Girl's "Rock'n Roll!" stacks (gold at full stacks), Grappler's "High-Altitude Charge" stacks, Blood Reaper's "Blood-Fed" kill stacks, Void Bastion's "Absolute Armor" charges, and Light/Dark Twin's charge pips.
- **Hero speech bubbles:** every one of the 20 heroes now has trilingual, in-character lines for idle, basic attack, skill, kill, and death (two per category). Interactions pop a hero-colored typewriter bubble above the character, paced by cooldowns and priority so it never spams; on defeat, the death screen reveals that hero's signature last line character by character.

### 日本語

- **新ヒーロー「キャンディガール」**：PL 武器タイプ。キャッチフレーズは「マシュマロ……甘い……おいしい……」、基本攻撃距離 250。パッシブ「甘党」は 10 体撃破ごとに生存敵からランダムに一体へ【キャンディ】を付与（場に敵が居ない場合は次に出現した敵を対象）。攻撃が対象に当たるとキャンディとして食べる扱いとなり、即時討伐と HP 回復を行います。1 スキル「キャンディボム」は最寄りへ爆弾を投擲し、範囲ダメージと地面に減速するキャンディ膜を残します。2 段でダメージと範囲が倍増し減速も 5 秒へ、3 段で一度に 3 発を投擲し 2 発以上同時に被弾した敵は完全拘束されます。2 スキル「ジャイアントロリポップ」は巨大なロリポップを持ち上げて自分の周囲を回し、攻撃範囲の敵をノックバックして中ダメージを与えます。2 段は 0.5 秒ごとに 1 回転して 3 秒間、3 段は回転中に 1 スキルを使うと周囲へ継続してキャンディ爆弾を放ちます。必殺技「キャンディ食べる？」は毒付きキャンディを撒き敵を引き寄せます。食べた敵はダメージを受け、【キャンディ】とマークされて 5 秒の狂乱となります。2 段では毒の敵が周囲の敵を持続して燃やします。3 段ではキャンディ 10 個、狂乱 7 秒。専用強化カード 5 枚も追加。
- **新ヒーロー「バンドガール」**：MS 武器タイプ。キャッチフレーズは「ロックとバンドこそ、本当の真夏だ！」、基本攻撃距離 250。パッシブ「Rock'n Roll!」は連続命中ごとに層がたまり（最大 100 層、各層で攻撃速度・移動速度・ダメージ +10%、最大到達時にもう 5 層分）、5 秒間命中しないと毎秒 1 層ずつ減ります。通常攻撃はエレキギターを扇形に振るい、射程内の敵が 3 体を超えるとバンド和音に切り替えて範囲ダメージ。1 スキル「サンダーコード」は音波で周囲を 1 秒スタンさせ、強化通常攻撃を 3 回付与（敵の位置へ前方宙返りしてギターを叩きつけ範囲ダメージとスタン）。2 段でスタン 3 秒、3 段で 5 回＋撃破時 1 回追加。2 スキル「熱烈弾唱」はパッシブを即時最大まで重ねて固定し移動速度 +50% を 6 秒（2 段 10 秒、3 段で追加 100 層）。必殺技「バンド集合」は足を止め、ベーシスト（押し返し）・ドラマー（範囲攻撃）・キーボーディスト（回復）を 5 秒召集。2 段で全メンバー効果 +50%、3 段でボーカリスト（高範囲ダメージ）が加わり 10 秒間持続します。
- **マップイベント全面強化**：全マップのイベントが波数に応じて順番に連続発生するようになり、発生間隔・出現数・速度・ダメージが段階的に上昇します。ネオンシティでは各道路から順番に車が突っ込み（第 5 波以降は各道路から 2 台連続）、ネオンビーチでは順番に押し寄せるネオンのうねりを追加。病院では麻酔医が複数回に分けて突入し、音楽ステージではハープが1台ずつ落下し、ジムでは筋肉ラッシャーが次々と飛び出します。空港の発着便、駅の列車、学校の授業、古町の夕食、風谷の竜巻も波数とともに強化されます。
- **パッシブゲージを全英雄へ対応**：全 20 ヒーローのパッシブがキャラクター頭上の弧型ゲージに連動するようになりました。バンドガール「Rock'n Roll!」の層数（満層で金色）、グラップルヒーロー「高空チャージ」の層数、ブラッドリーパー「血養い」の撃破層数、ボイドバスティオン「絶対装甲」のチャージ層数、光闇ツイン「光闇チャージ」の枠数を新たに表示します。
- **ヒーロー台詞バブル**：全 20 ヒーローに、待機・通常攻撃・スキル・撃破・死亡の 5 場面ごとのキャラ性ある三言語台詞（各 2 句）を追加しました。戦闘中の行動に応じて頭上にヒーローカラーの吹き出しが出て一文字ずつ表示され、クールダウンと優先度で連続表示を抑えます。敗北時には死亡画面にそのヒーロー専用の最後の台詞が一文字ずつ展開されます。

## 3.2.0-preview

### 中文

- **新英雄「IT老师」**：TC 武器系。被动「礼尚往来」反弹 200% 伤害并留下碎片，蓄满触发超反击抓投；一技能飞向最远碎片爆炸，飞行终点回复 15% 最大生命；二技能叠层强化，大招起飞持续灼烧。配套五张专属强化卡。
- **新机制「击败技」**：选人页进入按钮左侧三选一携带，战斗中按 Z 或点击 HUD 触发，冷却较长。首批包含麻醉（长时间眩晕）、肾上腺素（短时攻速 / 移速 / 伤害全面提升）、快速扫荡（按已损失生命造成范围伤害，击杀重置）。
- **背景音乐**：选人页与战斗页分别加入循环 BGM，统一受静音与音量控制；切换标签页时自动暂停 / 恢复。
- **武器六系与雷达评分**：上线六系相克相生规则并在选人页提供速查卡；全部英雄重新评定攻击 / 防御 / 牵制 / 控制 / 前期 / 后期六维雷达。
- **卡池与体验修复**：每英雄每波加入暴击卡、专属卡（每张一次）与暂停页查看；修复血月吸血上限、吸魂永动机、连环夺魂仅触发一次、三阶二技能三发、幻影特效缺失、忏悔真自伤失效、技能面板遮挡且无法滚动，以及「不善言辞」无限叠加技能伤害的问题。

### English

- **New hero — IT Teacher:** a TC-type fighter. The "Reciprocity" passive reflects 200% of incoming damage and leaves shards, charging a super counter grab; Skill 1 flies to the farthest shard and detonates, restoring 15% of max HP at the end of flight; Skill 2 stacks upgrades; the ultimate lifts off and burns nearby enemies. Comes with five exclusive upgrades.
- **New Finisher system:** pick one of three on the hero-select screen next to the Enter button, then trigger it in battle with Z or the HUD button on a long cooldown. The first batch includes Anesthetic (extended stun), Adrenaline (temporary attack-speed / move-speed / damage boost), and Quick Sweep (area damage based on missing HP, reset on kill).
- **Background music:** looping BGM on both the hero-select and battle screens, tied to global mute and volume, with automatic pause / resume on tab visibility changes.
- **Weapon types and radar ratings:** six weapon types with counter and generation rules plus a quick-reference card on the select screen; every hero now has a six-axis radar covering attack, defense, disruption, control, early game, and late game.
- **Card pool and fixes:** adds crit cards, one-use exclusive cards, and pause-screen card viewing per hero per wave; fixes the Blood Moon lifesteal cap, Soul Siphon infinite loop, Chain Soul Drain firing only once, third-tier Skill 2 triple-cast, missing Phantom visuals, broken Repentance self-damage, blocked and non-scrollable skill panel, and infinite skill-damage stacking from Taciturn.

### 日本語

- **新ヒーロー「IT先生」**：TC 武器タイプ。パッシブ「礼尚往来」は受けたダメージの 200% を反射して破片を残し、溜めると超カウンターの掴みを発動。1 スキルは最遠の破片へ飛んで爆発し、飛行終了時に最大 HP の 15% を回復。2 スキルは段階的に強化され、必殺技は飛び上がって周囲を燃やします。専用強化カード 5 枚も追加。
- **新システム「フィニッシャー」**：ヒーロー選択画面の入場ボタン左で 3 種から 1 つを装備し、戦闘中は Z キーまたは HUD ボタンで発動。長いクールダウンがあります。初回は麻酔（長時間スタン）、アドレナリン（短時間の攻速・移動速度・ダメージ上昇）、クイックスイープ（失った HP に応じた範囲攻撃、撃破でリセット）。
- **BGM**：ヒーロー選択画面と戦闘画面にループ再生の BGM を追加。ミュートと音量は共通設定に連動し、タブの非表示時には自動で一時停止 / 再開します。
- **武器六系統とレーダー評価**：6 系統の相性・相生ルールと選択画面の早見表を追加。全ヒーローの攻撃 / 防御 / 牽制 / 制御 / 序盤 / 終盤の 6 軸レーダーを再評価しました。
- **カードプールと不具合修正**：ヒーローごとのウェーブにクリティカルカードと専用カード（各 1 回）を追加し、ポーズ画面から確認可能に。血月の吸血上限、吸魂の永久機関、連環奪魂の 1 回のみ発動、3 段目 2 スキルの 3 連投、幻影エフェクトの欠落、懺悔の自傷無効、スキルパネルの遮蔽とスクロール不能、「無口」によるスキルダメージの無限スタックを修正しました。

## 3.1.1

### 中文

- **肉鸽死亡结算升级**：死亡页展示倒下波次、死因和本局怪物击杀分类统计；暂停页可分别查看基础强化与角色专属强化，并统计基础强化的选择次数。
- **战场入场特效**：新增圆环与道路追击入场动画，可在设置中预览和切换；道路特效加入英雄冲刺击杀演出。两款特效可在加载特效商店解锁，旧存档会自动迁移。
- **设置与商店体验**：加载效果卡片选中状态更醒目，横向滚动条统一设置主题色；商店拆分为英雄和加载特效两页。

### English

- **Roguelike death summary:** shows the wave reached, cause of death, and categorized monster kills; the pause screen separates base and hero-exclusive upgrades and counts repeated base upgrades.
- **Battlefield entry effects:** adds circular and road-chase entrances with previews and persistent selection in Settings. The road effect features a final hero dash and takedown; both effects can be unlocked in the Loading Effects shop, with automatic save migration.
- **Settings and shop polish:** makes the selected loading effect easier to spot, matches the horizontal scrollbar to the settings accent color, and separates the shop into Heroes and Loading Effects pages.

### 日本語

- **ローグライクの死亡結果画面を強化**：到達ウェーブ、死亡原因、種類別の撃破数を表示。ポーズ画面では基本強化とヒーロー専用強化を分け、基本強化の選択回数も表示します。
- **戦場への入場演出**：円形演出とロードチェイスを追加し、設定でプレビューと切り替えが可能。ロードチェイスではヒーローが最後に突進して怪物を倒します。両演出はロード演出ショップで解放でき、旧セーブデータも自動移行します。
- **設定とショップを改善**：選択中のロード演出を見分けやすくし、横スクロールバーを設定のアクセントカラーに統一。ショップをヒーローとロード演出の2ページに分割しました。

## 3.1.0

### 中文

- **毛玻璃视觉升级**：主页用户名和设置按钮使用独立半透明卡片；模式选择、战斗 HUD、技能卡、提示和暂停界面统一加入高斯模糊，可在设置中关闭。
- **常驻设置弹窗**：支持音量、语言和毛玻璃偏好；从战斗中打开设置不会离开当前页面或中断战斗。
- **战斗稳定性**：修复双刀战神大招冲撞异常加速且无法停止的问题，并精简暂停页重复标题。

### English

- **Frosted-glass visual refresh:** adds translucent cards for the home profile and settings, and glass styling across mode selection, combat HUD, skill cards, prompts, and pause screens; can be disabled in settings.
- **Persistent settings modal:** controls volume, language, and glass mode without leaving the current page or interrupting a battle.
- **Combat stability:** fixes the Dualblade Warrior's ultimate charge accelerating uncontrollably and simplifies the duplicate pause heading.

### 日本語

- **すりガラス表現を刷新**：ホームのユーザー情報と設定を独立した半透明カードにし、モード選択、戦闘 HUD、スキルカード、通知、ポーズ画面にも適用。設定から無効化できます。
- **常設設定モーダル**：音量、言語、すりガラス表示を設定でき、戦闘中に開いても画面遷移や中断はありません。
- **戦闘の安定性**：双刀戦神の必殺技が異常加速して止まらなくなる問題を修正し、ポーズ画面の重複見出しを整理。

## 3.0.5

### 中文

- **新英雄「双刀战神」**：加入快刀被动、三段突击、旋风刀舞与带刀冲撞大招，并配套五张专属强化卡。
- **英雄动画全面优化**：统一改善移动起伏、转向、普攻、施法与受击反馈，并为英雄加入主题化特效；修复玩家名牌偏离英雄正上方的问题。
- **主页与暂停体验**：公寓场景铺满屏幕，用户信息改为毛玻璃卡片并移除公寓标题；暂停窗口新增从下方滑入的动画。

### English

- **New hero — Dualblade Warrior:** adds the Fast Blades passive, multi-stage dash, spinning blade dance, and blade charge ultimate, with five exclusive upgrades.
- **Hero animation overhaul:** improves movement, turning, basic attacks, skills, and hit reactions with hero-themed effects; fixes the player nameplate drifting off-center.
- **Home and pause experience:** expands the apartment scene to fill the screen, presents user info in a frosted-glass card, removes the apartment heading, and slides the pause panel in from below.

### 日本語

- **新ヒーロー「双刀戦神」**：高速連撃パッシブ、連続突進、旋風斬り、突撃必殺技と専用強化カード5枚を追加。
- **ヒーローアニメーションを全面改善**：移動、旋回、通常攻撃、スキル、被弾演出を強化し、各ヒーロー固有のエフェクトを追加。プレイヤー名札の位置ずれも修正。
- **ホームとポーズ画面**：アパートを全画面表示し、ユーザー情報をすりガラス風カードに変更。アパート見出しを削除し、ポーズ画面を下からスライド表示。

## 3.0.2

### 中文

- **新英雄动画优化**：为血月死神和零号壁垒增强技能与被动效果的视觉反馈。
- **移动与镜头优化**：加入平滑加速、松开方向键后的缓动减速，以及更平滑的镜头跟随和移动尾迹。
- **选人页体验优化**：调整英雄列表滚动与窄窗口布局，并在打开详情时重置滚动位置。

### English

- **New hero animations:** improved visual feedback for Blood Moon Reaper and Bastion Zero abilities and passives.
- **Movement and camera:** added smooth acceleration, gradual deceleration on release, smoother camera follow, and movement trails.
- **Hero selection:** improved roster scrolling and narrow-window layout, and reset scrolling when opening hero details.

### 日本語

- **新ヒーローのアニメーション**：血月の死神と零号堡塁のスキル・パッシブ演出を強化。
- **移動とカメラ**：滑らかな加速、キーを離した後の緩やかな減速、カメラ追従と移動トレイルを追加。
- **ヒーロー選択画面**：リストのスクロールと狭い画面のレイアウトを改善し、詳細を開く際にスクロール位置をリセット。

## 3.0.1

### 中文

- **吸血上限修复**：血月死神被动击杀吸血此前绕过了 100% 上限（裸加不封顶），现已接入上限判定；同时新增卡牌动态抬高上限的入口。
- **全新卡池机制**：每波强化新增通用「致命节拍」暴击卡（+8% 暴击率、2 倍伤害、上限 75%）；专属卡支持「一局只能选一次」，选完即从卡池移除。
- **血月死神专属五卡**：嗜血（上限 100%→700%）、生命的燃烧（自损 70% 换 3 倍伤害）、连环夺魂（镰刀连发 3 次，空场返还冷却）、死亡之歌（免疫一次死亡并永久翻倍最大生命成长）、吸魂（致命伤改为 5 秒无敌狂舞，敌人倒戈攻击同伴）。
- **暂停页改版**：新增「本局强化」区块，可随时查看已选卡牌；属性面板补充暴击率。
- **回归测试**：新增 44 项卡池测试覆盖上限、去重、五卡效果、三语一致性。

### English

- **Lifesteal cap fixed**: Blood Moon Reaper's on-kill lifesteal previously ignored the 100% cap; it is now clamped, with a new entry point for cards to raise the cap dynamically.
- **New upgrade pool**: every wave now offers the generic "Critical Beat" card (+8% crit chance, 2x damage, 75% cap); hero-exclusive cards support once-per-run selection and disappear from the pool after being picked.
- **Five Blood Moon Reaper exclusives**: Blood Thirst (cap 100%→700%), Burning Life (70% self-damage for 3x damage), Chain of Souls (3 scythe casts with cooldown refund on empty targets), Death Song (survive one death and permanently double max HP growth), Soul Reap (lethal hits become 5 seconds of invulnerable frenzy, turning enemies against their allies).
- **Pause screen**: a new "Run Upgrades" section lists all picked cards, and the stats panel now shows crit chance.
- **Regression tests**: 44 new card-pool tests cover caps, deduplication, all five card effects and tri-language consistency.

### 日本語

- **吸血上限の修正**：血月死神の撃破ごとの吸血が100%の上限を無視していた問題を修正。カードで上限を動的に引き上げる仕組みも追加。
- **新しい強化プール**：各ウェーブに共通「クリティカルビート」カード（クリティカル率+8%、2倍ダメージ、上限75%）が登場。英雄専用カードは1回のみ選択でき、選ぶとプールから消える。
- **血月死神の専用5カード**：渇血（上限100%→700%）、命の燃焼（自損70%で3倍ダメージ）、魂の連鎖（鎌3連発、対象なしでクールダウン返還）、死の歌（致命傷を1回無効化し最大HP成長を永久に2倍）、魂喰らい（致命傷が5秒間無敵の狂舞となり味方を攻撃）。
- **ポーズ画面**：「今回の強化」セクションで選択済みカードを確認でき、ステータスにクリティカル率を追加。
- **回帰テスト**：上限、重複防止、5カードの効果、三言語の整合性を網羅する44件のテストを追加。

## 3.0.0

### 中文

- **两位新英雄**：血月死神以击杀换取永久成长（每次 +10 最大生命、+2% 吸血），血月之波叠加减速与禁锢，立即执行献祭生命斩杀全场；零号壁垒以受击充能绝对装甲，钢铁领域减伤、磁轨冲锋撞飞、最后防线为全队撑起屏障并在结束时反弹伤害。
- **全新状态机制**：按比例生效的减速、敌方攻速削弱、免疫击退、技能期间禁止吸血、永久最大生命成长，均已接入单机与 duel 对战。
- **战斗手感修复**：磁轨冲锋改用线段碰撞判定，高速冲锋不会再穿过敌人却零伤害。
- **回归测试**：新增 28 项前端战斗测试与 12 项联机结算测试，覆盖升阶差异、周期触发、护盾充能与献祭自杀。
- **上架与动画**：两位新英雄定价 3000 金币；六个技能全部重做视觉层次——处刑三层冲击波、血月法阵脉冲、镰刀弧线拖尾、钢铁领域双层光环、冲锋残影、最后防线周期脉冲与反弹爆心。
- **触控模式重做**：左侧方向键换成虚拟摇杆（模拟量输入、限长防斜向超速、松手回中）；右侧技能改为王者式弧形摆放——普攻右下角最大圆钮，大招紧邻其左（金色描边最大技能键），E、R 沿 1/4 弧向左上排开；真实浏览器几何核验 9 项全过。

### English

- **Two new heroes:** the Blood Moon Reaper grows permanently on every kill (+10 max HP, +2% lifesteal), stacks slowing blood waves into roots, and sacrifices health to execute the whole field; Bastion Zero charges Absolute Armor on every hit, reduces damage inside Steel Domain, knocks enemies back with Magnetic Rail Charge, and reflects stored damage when Last Stand ends.
- **New status mechanics:** ratio-based slows, enemy attack speed reduction, knockback immunity, skill-scoped lifesteal suppression, and permanent max HP growth — all working in both solo and duel.
- **Combat fix:** Magnetic Rail Charge now uses segment collision, so a fast charge can no longer pass through an enemy without dealing damage.
- **Regression tests:** 28 frontend combat tests and 12 multiplayer settlement tests cover tier differences, periodic ticks, shield charging and self-sacrifice deaths.
- **Store and visuals:** both heroes cost 3000 coins; all six skills gained layered effects — triple shockwaves on execution, blood moon sigil pulses, arcing scythe trails, twin domain halos, charge afterimages and periodic shield pulses with an impact burst on reflect.
- **Touch mode rebuilt:** the left D-pad is now an analog virtual joystick (clamped input, recenters on release); skills adopt an arc layout on the right — basic attack as the largest button in the corner, ultimate beside it with a golden ring, E and R fanned along a quarter arc. Verified with 9 real-browser geometry checks.

### 日本語

- **新ヒーロー2名**：血月の死神は倒すたびに最大生命値+10・吸血+2%を永久獲得し、血月の波で減速と拘束を重ね、命を犠牲に場上の敵を処刑。零号堡塁は攻撃を受けるたびに絶対装甲をチャージし、鋼鉄領域で軽減、磁軌突撃でノックバック、最後の防線で味方を守り終了時に被ダメージを反撃する。
- **新しい状態機構**：割合減速、敵の攻撃速度低下、ノックバック無効、スキル中の吸血停止、永久最大生命値成長を追加。シングルと対戦の両方で機能する。
- **戦闘の修正**：磁軌突撃を線分衝突判定に変更。高速で突進しても敵をすり抜けて無命中になる問題を解消。
- **回帰テスト**：フロントエンド28件と対戦決済12件のテストを追加。段階差、周期発動、シールドチャージ、献祭死を網羅する。
- **ショップと演出**：両ヒーローは3000コイン。6スキルすべてに演出を強化——処刑の三重衝撃波、血月の陣脈動、鎌の弧線トレイル、領域の二層オーラ、突撃の残像、防線の周期パルスと反撃の爆心。
- **タッチ操作の刷新**：左の方向キーを仮想スティック化（アナログ入力、長さ制限、指を離すと自動復帰）。スキルは右下に王者風の円弧配置——通常攻撃が最大、必殺技は金色の縁取りで隣に、E と R は四分円弧に展開。実ブラウザの幾何検証9項目を通過。

## 2.9.1

### 中文

- **修复建筑堆叠**：修复部分地图随机布局在建筑找不到安全位置时全部堆叠到左上角、互相重叠的问题；改用就近螺旋搜索并把「不压道路」降级为软约束，建筑不会再叠成一坨。
- **回归测试**：新增建筑布局纯函数与 10 项单测，覆盖 8 张地图各 100 次随机，验证建筑不重叠、不压出生点、数量守恒。

### English

- **Building stack fix:** buildings that could not find a safe random spot no longer pile up in the top-left corner and overlap each other. Layout now uses a nearest-free spiral search and treats road avoidance as a soft constraint.
- **Regression tests:** the layout logic is now a pure function with 10 unit tests covering 100 random layouts per map across 8 maps — no overlaps, no spawn blocking, no lost buildings.

### 日本語

- **建物の重なりを修正**：ランダム配置で安全な場所が見つからない建物が左上に集中して重なる問題を解消。最寄りを探す螺旋探索へ変更し、道路回避はソフト制約に格下げしました。
- **回帰テスト**：配置ロジックを純関数化し、8つのマップそれぞれ100回のランダム配置を検証する10件の単体テストを追加。重なり・出現地点の圧迫・建物の消失を確認します。

## 2.9.0

### 中文

- **引入开源动画组件 MotionHarness**：新增三个可编辑的 Standard 动画工程，用纯函数 `prepareFrame(time)` 驱动逐帧渲染，配合 Studio 预览与 ProRes → 60fps MP4 导出流程。
- **首页开场序列**：9 秒入场动画（3 秒健康游戏忠告 + 6 秒赛博开场）接 4 秒待机循环，按空格 / 回车 / 点击进入；Esc 或「跳过」放行，一个会话只播一次。
- **战场加载背景视频**：进入战斗时的过场改用 4 秒无缝循环的青粉霓虹擂台动画，静态图兜底；解码失败、自动播放被拦、减少动效偏好自动降级。
- **飞索超人联机补齐**：联机对战现在结算抓钩、万重飞索、跳跃落地伤害与 2 阶全图眩晕，充能状态与前端同步。
- **稳定性**：还原测试存档并补充硬性规则，跑 smoke / 单测前必须用 `DAJIBAI_SAVE` 隔离，避免覆盖开发档。

### English

- **MotionHarness, an open-source animation toolkit:** three editable Standard projects now drive frame-accurate `prepareFrame(time)` rendering, Studio previews, and ProRes → 60 fps MP4 exports.
- **Home intro sequence:** a 9 s intro (3 s health-game compliance splash + 6 s cyber opener) hands off to a 4 s waiting loop; SPACE / ENTER / click enters, Esc or Skip bypasses, once per session.
- **Battle loading backdrop:** the pre-battle transition now loops a seamless 4 s neon arena animation, with the still image as fallback; decode errors, blocked autoplay, and reduced-motion preferences degrade gracefully.
- **Grapple Man online:** hook, myriad-grapple and leap landings now resolve damage, Tier 2 global stun, and charge state in multiplayer.
- **Stability:** restored the test profile and documented `DAJIBAI_SAVE` isolation for smoke tests and unit tests.

### 日本語

- **オープンソースのアニメーション基盤「MotionHarness」を導入**：編集可能な Standard プロジェクトを3つ追加。純関数 `prepareFrame(time)` によるフレーム単位の描画、Studio でのプレビュー、ProRes → 60fps MP4 の書き出しに対応。
- **ホーム画面のオープニングシーケンス**：9秒の導入映像（健康ゲームの注意書き3秒＋サイバー演出6秒）から4秒の待機ループへ。スペース／Enter／クリックで進み、Esc またはスキップで省略。1セッションにつき1回のみ。
- **戦闘ロード画面の背景動画**：戦闘開始時の演出を4秒でシームレスにループするネオンアリーナ動画に変更。静止画でフォールバックし、読み込み失敗・自動再生ブロック・動きを減らす設定にも対応。
- **グラップルマンのオンライン対応**：フック、多重ワイヤー、着地のダメージと2段階の全体スタン、チャージ状態を対戦へ反映。
- **安定性**：テスト用セーブデータを復元し、smoke / 単体テスト実行時は `DAJIBAI_SAVE` で隔離する規則を整備。

## 2.8.2

### 中文

- **飞索超人修复**：飞索命中建筑或地图边缘后使用安全落点，避免移动时卡住；在建筑屋顶上免疫地面地图事件伤害。
- **地图布局修正**：霓虹城区的建筑生成会避开道路；赛博机场调整建筑位置，避免建筑侵入飞机跑道。
- **新增古风小镇**：年夜饭定时出现，玩家与敌人都可争抢；食用后回复生命并获得限时加速。
- **新增风起谷**：三股龙卷风随波次加速；卷起单位 1 秒，期间眩晕且免疫伤害，随后抛至空地并造成伤害与减速。
- **新增霓虹海滩**：沙滩移速与攻速 +20%，海水区域移速与攻速 −20%。
- **一技能 2 阶调整**：原「时间停滞」改为命中瞬间对全场敌人施加 1.5 秒眩晕；世界不再冻结，地图事件与状态倒计时照常推进。

### English

- **Grapple Man fixes:** grappling to buildings or map edges now uses a safe landing point to prevent getting stuck; rooftop Grapple Man is immune to ground-based map event damage.
- **Map layout fixes:** Neon City buildings avoid roads, and Cyber Airport buildings are repositioned away from runways.
- **New map — Ancient Town:** a timed feast can be claimed by either side, restoring health and granting temporary movement speed.
- **New map — Windy Valley:** three tornadoes speed up with each wave. Units caught are stunned and invulnerable for one second, then thrown to open ground with damage and a brief slow.
- **New map — Neon Beach:** movement and attack speed are 20% higher on sand and 20% lower in water.
- **Tier 2 Hook rework:** time stop is replaced by a 1.5 s stun applied to every enemy on the map when the hook fires; the world keeps running instead of freezing.

### 日本語

- **グラップルマンを修正**：建物やマップ端へのフック後に安全な着地点を使い、移動中に動けなくなる問題を防止。屋上では地上マップイベントのダメージを受けません。
- **マップ配置を修正**：ネオンシティの建物が道路を避けるようにし、サイバー空港の建物を滑走路から移動しました。
- **新マップ「古風な町」**：時間経過で年越し料理が出現し、プレイヤーと敵が奪い合います。食べると回復し、一定時間移動速度が上がります。
- **新マップ「風起谷」**：3つの竜巻がウェーブごとに加速します。巻き上げられたユニットは1秒間スタン・無敵になり、その後、空き地へ投げ飛ばされてダメージと短時間のスローを受けます。
- **新マップ「ネオンビーチ」**：砂浜では移動速度と攻撃速度が20%上昇し、水中では20%低下します。
- **E 2 段階を変更**：時間停止を廃止し、フック発動時にマップ上の全敵へ 1.5 秒のスタンが発生。世界は止まらず、マップイベントや状態のカウントは進みます。

## 2.8.1

### 中文

- **飞索超人屋顶机制修复**：地面不能直接走上建筑；二技能可跳上、跳下或跳到另一栋建筑。屋顶一技能只连接射程内的其他建筑，转移途中持续造成范围伤害。
- **飞索动画优化**：补充跳跃腾空与地面影子、飞索伸出与牵引绳索动态、目标锚点脉冲，以及屋顶转移/落地冲击反馈。

### English

- **Fixed Grapple Man's rooftop movement:** walking no longer enters or exits rooftops; Leap can jump onto, off, or between buildings. From a rooftop, Hook only connects to another building in range and deals area damage during transfer.
- **Grapple animation polish:** added a clearer jump arc and ground shadow, an extending hook line and animated tether, pulsing anchor feedback, and concise transfer/landing impacts.

### 日本語

- **グラップルマンの屋上移動を修正**：歩行では屋上に上がったり降りたりできず、リープで屋上への移動・屋上からの着地・建物間の移動ができます。屋上からのフックは射程内の別の建物のみを狙い、移動中に範囲ダメージを与えます。
- **アニメーションを改善**：跳躍中の浮遊と影、伸びるワイヤーと牽引ロープ、脈動するアンカー、建物間移動と着地のインパクト演出を追加しました。

## 2.8.0

### 中文

- **新增英雄「飞索超人」**：普攻距离 200。可停留在建筑上方，每停留 2 秒能量恢复速度 +10%（无上限）；回到地面保留 3 秒层数，期间回到建筑上保留一半，建筑之间跳跃层数不变。
- **一技能 E「飞索·抓」**：向移动方向抛出飞索，命中建筑 / 敌方英雄 / 地图边缘后停下，并把玩家**匀速拉向**该位置（不是瞬移）。拉拽期间无敌、可穿透建筑，沿途造成伤害，停止点造成范围伤害与击退；命中敌方时其在飞行过程中保持眩晕。
- **E 升阶**：2 阶拉拽期间时间停滞、所有伤害延迟结算；3 阶只锁定建筑或地图边缘，穿透敌方，自身经过时使其眩晕（同样延迟结算）。
- **二技能 R「飞索·移」**：充能 5 次、每 3 秒恢复 1 次、使用冷却 1 秒，技能上显示剩余充能次数。1 秒跳跃期间穿透建筑、无敌且跟随键盘位移；落在建筑上则留在屋顶（普攻禁用、E 只锁建筑、碰到地图边缘返还 70% 冷却），落在地面则对周围敌人造成伤害与减速，并额外获得 1 秒无敌。
- **R / Q 升阶**：R 2 阶充能 10 次 / 每 2 秒恢复 / 冷却 0.5 秒，3 阶屋顶可用普攻但伤害 -50%；大招 Q「万重飞索」牵引 2 倍普攻范围内所有敌人，1 秒内拉向自己（屋顶时拉到建筑边缘），造成大量伤害与 1 秒眩晕。
- **界面优化**：「无敌」作为正面状态，与其他状态一样显示倒计时环；技能描述中与 2 / 3 阶重复的升阶说明已删除。
- 新增 25 项几何单测与 35 项战斗集成回归测试。

### English

- **New hero: Grapple Man.** Basic attack range 200. He can perch on rooftops: every 2 seconds there, energy regeneration gains +10% with no cap; stacks persist for 3 seconds after touching the ground, halve if you return to a rooftop during that grace period, and stay intact when leaping between buildings.
- **E – Grapple Hook:** fires a line in your movement direction, stops at a building, enemy hero, or the map edge, then **reels you in at a fixed speed (no teleporting)**. Invulnerable and able to pass through buildings during the pull; damages enemies along the path, then deals area damage and knockback at the stop point. A hooked enemy stays stunned for the whole flight.
- **E upgrades:** Tier 2 stops time during the pull and defers all damage until landing; Tier 3 only latches onto structures or the map edge, piercing enemies and stunning them as you pass (also deferred).
- **R – Grapple Leap:** 5 charges, one restored every 3 seconds, a 1-second use cooldown, with the remaining charge count shown on the skill. The 1-second airborne phase passes through buildings, grants invulnerability and follows keyboard movement. Landing on a rooftop keeps you there (no basic attacks, E locks onto buildings only, hitting the map edge refunds 70% of the cooldown); landing on the ground deals area damage and slow, plus 1 extra second of invulnerability.
- **R / Q upgrades:** Tier 2 gives R 10 charges, 2-second recovery and a 0.5-second cooldown; Tier 3 allows basic attacks from rooftops at -50% damage. Q – Myriad Grapples pulls every enemy within 2x basic attack range toward you over 1 second (to the building edge when perched), dealing heavy damage and a 1-second stun.
- **Polish:** invulnerability now shows as a positive status ring alongside the other effect rings; redundant tier descriptions were removed from skill text, since Tier 2 / Tier 3 are already listed separately.
- Added 25 geometry tests and 35 combat integration tests.

### 日本語

- **新ヒーロー「グラップルマン」を追加**：通常攻撃の射程は 200。建物の上に留まれるようになり、2 秒ごとにエネルギー回復速度が +10%（上限なし）。地上に戻ると 3 秒間スタックを保持し、その間に建物へ戻ると半分になり、建物から建物へ跳ぶ場合はそのまま維持されます。
- **E「グラップル・フック」**：移動方向へワイヤーを射出し、建物・敵・マップ端に命中した地点まで自分を等速で引き寄せます（瞬間移動ではありません）。牽引中は無敵で建物をすり抜け、通過した敵にダメージを加え、到着地点で範囲ダメージとノックバック。敵に命中すると牽引中ずっとスタンします。
- **E の段階強化**：2 段階では牽引中の時間が停止し、すべてのダメージは着地後にまとめて適用。3 段階では建物とマップ端だけを捉え、敵を貫通してすり抜けた敵をスタン状態にします（これも遅延適用）。
- **R「グラップル・リープ」**：チャージ 5 回、3 秒ごとに 1 回回復、発動クールダウン 1 秒。残り回数はスキル表示に出ます。1 秒の跳躍中は建物を貫通・無敵・キー操作で移動可能。建物に着地すると屋上に留まり（通常攻撃不可、E は建物のみ、マップ端でクールダウン 70% 返還）、地上に着地すると周囲へダメージと減速、さらに 1 秒の無敵を獲得します。
- **R / Q の段階強化**：R は 2 段階でチャージ 10 回・2 秒回復・クールダウン 0.5 秒、3 段階で屋上でも通常攻撃が可能（ダメージ -50%）。Q「万重飛索」は通常攻撃射程の 2 倍にいる敵を 1 秒かけて引き寄せ（屋上なら建物の端まで）、大ダメージと 1 秒のスタンを加えます。
- **表示まわりの改善**：「無敵」を正面効果として他と同じ残り時間リングに表示。2 段階・3 段階の説明と重複していたスキル文の昇段記述を削除しました。
- 幾何 25 件＋戦闘統合 35 件の回帰テストを追加。

## 2.7.6

### 中文

- **修复对决模式战斗页面加载即崩溃**：进入对决时报 `Required map element was not found: #wave-title`，整个战斗脚本加载失败。波次面板现在始终存在于页面中，只有联机 1V1 才隐藏。
- 本地人机对决重新显示比分（此前同样受影响，只是一直没有入口能进到该页面）。
- 新增自动回归测试，覆盖肉鸽、本地人机对决与联机 1V1 三种模式的页面元素。
- release notes 不再保留在仓库中，改以 GitHub release 页面为唯一出处。

### English

- **Fixed duel battles crashing on load**: entering a duel threw `Required map element was not found: #wave-title` and the whole battle script failed to load. The wave panel now always exists in the page and is only hidden for online 1v1.
- Local AI duels show the score again — they were affected by the same crash, but no entry point had reached that page.
- Added an automatic regression test covering the page elements of all three modes: roguelike, local AI duel and online 1v1.
- Release notes are no longer kept in the repository; the GitHub release page is now the single source of truth.

### 日本語

- **対戦モードの読み込み時クラッシュを修正**：対戦に入った際に `Required map element was not found: #wave-title` が発生し、戦闘スクリプト全体の読み込みが失敗していました。ウェーブパネルは常にページ内に存在し、非表示になるのはオンライン1対1のみになります。
- ローカルAI対戦でスコアが再び表示されます。同じ影響を受けていましたが、해당ページへ到達する入口がありませんでした。
- ローグライク、ローカルAI対戦、オンライン1対1の3モードでページ要素を検証する自動リグレッションテストを追加しました。
- リリースノートをリポジトリから削除し、GitHub リリースページを唯一の正としました。

## 2.7.5

### 中文

- 联机大厅改为可探索地图，在线玩家会出现在大厅中，可移动并靠近场地或玩家按 E 交互。
- 与格斗场交互可创建 1V1 联机房间等待对手，或进入 1V1 人机对战；霓虹传送器可创建联机肉鸽房间。
- 与其他玩家交互可选择 1V1 或联机肉鸽并发送邀请；受邀玩家可在大厅接受或拒绝。
- 保留输入房间码加入的方式，并新增大厅在线状态与移动端方向控制。

### English

- Rebuilt the multiplayer lobby as an explorable map. Online players appear in the hall; move around and press E near venues or players to interact.
- The Duel Arena can create an online 1v1 waiting room or start an AI duel. The Neon Portal creates a co-op roguelike room.
- Interacting with another player lets you choose 1v1 or co-op and send an invitation; invitees can accept or decline in the hall.
- Kept room-code joining and added online presence plus mobile movement controls.

### 日本語

- マルチプレイロビーを探索可能なマップに刷新。オンライン中のプレイヤーが表示され、施設やプレイヤーに近づいてEキーで操作できます。
- 格闘場からオンライン1対1ルームを作成して対戦相手を待つか、AI対戦を開始できます。ネオンポータルから協力ローグライクのルームに入れます。
- 他のプレイヤーとの操作で1対1または協力モードを選んで招待を送信できます。招待された側はロビーで承諾または拒否できます。
- ルームコードでの参加も維持し、オンライン表示とモバイル用移動操作を追加しました。

## 2.7.0

### 中文

- 主页改为可探索的霓虹公寓地图：WASD 移动，靠近物件按 E 交互。衣柜打开原背包，客厅手机进入商店，书桌电脑进入剧情模式，右侧地图打开图鉴；客厅书架打开存档管理。
- 公寓大门可选择进入单机肉鸽或联机大厅。
- 新存档及旧版存档首次启动时需设置用户名。用户名保存在存档中，用于主页身份显示、肉鸽战斗角色头顶显示和联机大厅。

### English

- Rebuilt the home screen as an explorable neon apartment. Move with WASD and press E near objects: wardrobe for inventory, phone for the shop, desk computer for stories, wall map for the codex, and living-room bookshelf for save management.
- The front door lets players choose between roguelike and the multiplayer lobby.
- New and legacy saves require a username on first launch. It is saved with the profile and shown at home, above the hero in roguelike battles, and in the multiplayer lobby.

### 日本語

- ホーム画面を探索できるネオンアパートに刷新。WASDで移動し、家具の近くでEキーを押して操作します。クローゼットは装備、スマホはショップ、机のパソコンはストーリー、壁の地図は図鑑、リビングの本棚はセーブ管理を開きます。
- 玄関からローグライクまたはマルチプレイロビーを選択できます。
- 新規・旧バージョンのセーブデータは初回起動時にユーザー名の設定が必要です。名前はセーブに保存され、ホーム、ローグライク戦闘中のヒーロー頭上、マルチプレイロビーに表示されます。

## 2.6.0

### 中文

- 新增可在商店以 2000 金币解锁的英雄「星之使者」，加入星能叠层、近远程差异普攻、星环守护、延时爆炸与困敌星环大招，并支持技能升阶。
- 状态显示升级为环绕角色的多层剩余时间进度环；所有英雄脚下均显示对应被动的进度与数值，篮球少年的圆环显示弹夹余量。

### English

- Added Star Messenger, unlockable in the shop for 2,000 coins, with Star Energy stacking, distinct close- and long-range attacks, Astral Guard, delayed ring explosions, and a trapping ultimate with tier upgrades.
- Replaced status badges with concentric remaining-time rings around characters. Every hero now displays a passive-specific meter and value beneath the player; Basketball Boy's ring tracks magazine capacity.

### 日本語

- ショップで2,000コインで解放できる「星の使者」を追加。星エネルギーの蓄積、近距離・遠距離で異なる通常攻撃、星環の守護、遅延爆発、敵を閉じ込めるアルティメットとスキル段階強化を実装。
- 状態表示をキャラクターの周囲に重なる残り時間リングへ変更。全ヒーローの足元に固有パッシブの進行度と数値を表示し、バスケットボーイのリングは弾倉の残量を示します。

## 2.5.2

### 中文

- **修复联机大厅在房间内等待超过 30 秒被误判掉线的问题**：之前在房间干等会被静默移出——房主先消失，房间只剩新加入的人，开始按钮也随之消失。现在大厅轮询会持续刷新在线状态，只要停在房间页面就不会再被误判。
- 被移出房间时会收到提示并自动返回大厅，不再停留在一个不属于你的房间页面上。
- 修复点下「退出房间」后界面又弹回房间的问题（退出的同时有请求还在路上，旧响应会把房间重新画出来）。

### English

- **Fixed the LAN lobby kicking you out of a room after 30 seconds of waiting**: idling in a room used to count as going offline — the host vanished first, leaving only the newly joined player, and the Start button disappeared with them. Lobby polling now keeps the connection alive, so staying on the room page is enough.
- Being removed from a room now shows a notice and returns you to the lobby instead of leaving you on a room page that no longer contains you.
- Fixed the room screen reappearing after pressing "Leave Room" (an in-flight poll response used to re-render it).

### 日本語

- **LAN ロビーで 30 秒待つと勝手に退室させられる問題を修正**：以前は部屋で待機しているとオフライン扱いでホストが先に消え、部屋には新しく参加した人だけが残っていました。ロビーのポーリングがオンライン状態を更新し続けるため、部屋ページを開いていれば誤判定されません。
- 部屋から外された場合は通知を出してロビーへ戻るようになり、自分がいない部屋の画面に留まらなくなりました。
- 「退室」を押したのに部屋画面が再表示される問題（退室中に飛行中のポーリング応答が部屋を再描画する）を修正しました。

## 2.5.1

### 中文

- 返回剧情重现卡库时自动恢复上次插入的卡片与分类；点击弹出会清除保存状态。
- 新增重现卡插入动画，并修正插卡后空屏提示仍占据显示区域的问题。
- 统一静音按钮的字体样式与字号；模式选择页移除已整合进联机大厅的人机对抗入口。
- 模式选择页进入时自动选中上次选择的模式；旧存档中已移除的模式会安全回退。

### English

- Returning to the story archive now restores the previously inserted card and its category; ejecting a card clears the saved selection.
- Added a replay-card insertion animation and fixed the empty-screen prompt occupying space after a card is loaded.
- Unified the mute button's font styling and size, and removed AI duels from the mode picker now that they are part of the multiplayer lobby.
- The mode picker now restores the previously selected mode on entry, with a safe fallback for modes no longer available.

### 日本語

- ストーリーアーカイブに戻ると、前回挿入したカードと分類を復元します。カードを取り出すと保存状態を解除します。
- 再生カードの挿入アニメーションを追加し、カード読み込み後も空画面の案内が領域を占有する問題を修正しました。
- ミュートボタンのフォントとサイズを統一し、マルチプレイロビーに統合されたAI対戦をモード選択画面から削除しました。
- モード選択画面を開くと前回選んだモードを復元します。利用できなくなった旧モードは安全にフォールバックします。

## 2.5.0

### 中文

- **剧情重现卡库改版**：以主机、显示器和文件浏览器呈现剧情；可展开侧栏切换赛博世界／英雄剧情卡片，拖动或点击插入，使用主机弹出键更换卡片。
- 新增双音琴师英雄剧情重现卡 **RC-H04《失落的终章》**，共三个分区，支持中文、英语和日语。
- **联机大厅整合**：统一提供人机 1V1、局域网 1V1 联机对抗和联机合作肉鸽入口；对抗房限两人，服务器结算玩家攻击与胜负，合作模式继续禁止队友伤害。

### English

- **Redesigned the story archive** as a computer with a monitor and file-browser display. Expand the side drawer to switch between Cyber World and Hero story cards, then click or drag a card into the drive; use the eject control to swap cards.
- Added **RC-H04, “The Lost Finale,”** a three-section Twin-Tone Musician hero story localized in Chinese, English, and Japanese.
- **Unified the multiplayer lobby** with AI 1v1, LAN 1v1 duels, and co-op roguelike modes. Duel rooms are capped at two players, with attacks and results settled by the server; co-op continues to block friendly fire.

### 日本語

- **ストーリーアーカイブを刷新**し、モニターとファイルブラウザーを備えたコンピューター画面にしました。サイドドロワーでサイバーワールド／ヒーローストーリーのカードを切り替え、クリックまたはドラッグで挿入し、イジェクトボタンで交換できます。
- 双音琴師のヒーローストーリー **RC-H04「失われたフィナーレ」**を追加しました。全3セクションで、中国語・英語・日本語に対応しています。
- **マルチプレイロビーを統合**し、AI 1対1、LAN 1対1対戦、協力ローグライクを選べるようにしました。対戦ルームは2人までで、攻撃と勝敗はサーバーが処理し、協力プレイでは引き続き味方への攻撃を無効にします。

## 2.4.1

### 中文

- 优化近期新增英雄的技能动画：江湖客剑气与剑雨、滑板小子的滑板轨迹、篮球少年的篮球技能，以及双音琴师的音波、链接与形态特效。
- 篮球少年普攻新增清晰的篮球飞行动画，适用于普通敌人与联机对战目标。
- 双音琴师古琴、竖琴和强化状态使用不同颜色呈现，强化技能与形态效果更易辨识。

### English

- Improved skill animations for recently added heroes: Jianghu's sword effects, Skater Kid's board trails, Basketball Boy's basketball skills, and Twin-Tone Musician's sound waves, links, and form effects.
- Basketball Boy's basic attacks now visibly launch a basketball, both against regular enemies and in multiplayer duels.
- Twin-Tone Musician's Guqin, Harp, and empowered states now use distinct colors for clearer visual feedback.

### 日本語

- 最近追加されたヒーローのスキル演出を改善しました。江湖客の剣技、スケーターのボード軌跡、バスケットボール少年のスキル、双音琴師の音波・リンク・形態エフェクトを強化しました。
- バスケットボール少年の通常攻撃で、通常の敵とオンライン対戦相手の両方にボールを発射する演出を追加しました。
- 双音琴師の古琴・ハープ・強化状態を異なる色で表示し、形態をより判別しやすくしました。

## 2.4.0

### 中文

- 新增英雄**双音琴师**（2000 金币），普攻范围 250，初始为古琴形态。古琴被动持续减速周围敌人 35%；竖琴被动提高移速 30%。
- **Q「琴瑟共鸣」**：进入强化状态 5 秒，期间被动暂停、移速 +15%、周围敌人减速 25%，E/R 获得强化；结束后自动切换到另一形态。2 阶持续 10 秒，3 阶强化期间伤害 +30%。
- **E「七弦之上」/「高贵之音」**：古琴链接普攻范围内最近的最多 7 名敌人，1 秒后拉近并造成 60 伤害、眩晕 1 秒；竖琴发出 3 次音波，每次造成 14 伤害，被至少 3 次命中的敌人额外受到 28 伤害并眩晕 1 秒。2 阶眩晕 +1 秒；3 阶古琴目标数 +3、竖琴音波增加至 5 次（眩晕仍需命中 3 次）。
- **R「竹林之梦」/「甜蜜和弦」**：古琴使全场敌人减速 60% 持续 3 秒，并每 0.5 秒回复 3 生命；竖琴原地演奏 3 秒，每 0.4 秒对附近敌人造成 6 伤害、击退并回复伤害的 50%。2 阶持续 5 秒；3 阶古琴追加每跳 5 点伤害，竖琴吸血提高至 100%。
- 强化期间，**E「音·引」**会拉近附近所有敌人并释放 7 次音波，造成伤害和 2 秒眩晕；**R「音·惊」**使全场敌人减速 90% 并持续受伤，同时击退普攻范围两倍内的敌人。
- 全部英雄介绍、技能形态名称、升阶说明及战斗提示均提供中、英、日三语。

### English

- Added **Twin-Tone Musician** (2,000 coins), with 250 basic-attack range and Guqin as the starting form. Guqin continuously slows nearby enemies by 35%; Harp grants 30% movement speed.
- **Q — Twin-Tone Resonance**: enter an empowered state for 5 seconds. The passive is suspended, movement speed increases by 15%, nearby enemies are slowed by 25%, and E/R are empowered. When it ends, the hero switches to the other form. Tier 2 extends it to 10 seconds; Tier 3 adds 30% damage while empowered.
- **E — Beyond the Seven Strings / Noble Tone**: Guqin links up to 7 nearest enemies in basic-attack range, then pulls them close after 1 second for 60 damage and a 1-second stun. Harp emits 3 waves dealing 14 damage each; enemies hit at least 3 times take 28 bonus damage and are stunned for 1 second. Tier 2 adds 1 second of stun; Tier 3 adds 3 Guqin targets or raises Harp to 5 waves (still 3 hits to stun).
- **R — Dream of the Bamboo Grove / Sweet Chord**: Guqin slows all enemies by 60% for 3 seconds and restores 3 health every 0.5 seconds. Harp locks the player in place to play for 3 seconds, dealing 6 damage and knockback every 0.4 seconds to nearby enemies and healing for 50% of damage dealt. Tier 2 extends both to 5 seconds; Tier 3 adds 5 damage per Guqin tick and raises Harp healing to 100%.
- During Resonance, **E — Sound · Lure** pulls nearby enemies in and emits 7 damaging waves with a 2-second stun; **R — Sound · Startle** deals ongoing damage, slows all enemies by 90%, and knocks back enemies within twice basic-attack range.
- Hero, form-specific skill, tier-upgrade, and combat text is localized in Chinese, English, and Japanese.

## 2.3.1

### 中文

- **江湖客 E 技能重做**：从「剑客之刃」改为 **剑雨** —— 向面朝方向推出一道宽 200 的剑气波，沿路径推进 420，经过的敌人受到 30 点伤害（同一道剑雨对同一目标只结算一次）。剑气不阻挡移动，可以穿建筑。
- 剑雨 2 阶：宽度 200 → 300；3 阶：剑气落地后**保留 3 秒**，对进入落点的敌人持续造成伤害并减速。
- 新增落剑动画：一排剑沿着剑气波从天而降、插地停一瞬再淡出。
- **联机大厅大幅简化**：只要昵称和「创建」「加入」两个按钮。点加入展开房间码输入，不再有公开房间列表。
- **选英雄移到房间里**：进房后可以随便换英雄，未解锁的仍然置灰；换英雄会重置准备状态。
- **新增 30 秒准备阶段**：房主点「开始」后进入读秒，房间显示倒计时；玩家选好英雄点「准备」，**全员就绪立即开打**，30 秒到点也会自动开始（用各自当前选的英雄，不会被挂机的人拖住）。
- 准备阶段掉人退回大厅，不会对着空气读秒。
- **联机肉鸽不再能攻击队友**：之前所有远程玩家都被当成 PvP 目标，普攻和指向技能会锁队友。现在前后端双层拦截 —— 前端不再收集队友为目标，服务端也会丢弃一切玩家之间的伤害包。

### English

- **Jianghu's E skill is remade**: Swordsman's Edge becomes **Sword Rain** — a 200-wide blade wave pushed along your facing direction, travelling 420 units and dealing 30 damage to enemies in its path (one hit per enemy per wave). The wave ignores buildings and does not block movement.
- Sword Rain tier 2: width 200 → 300. Tier 3: the blades **linger for 3 seconds after landing**, continuously damaging and slowing enemies that enter the impact zone.
- New falling-blade animation: a row of swords drops from above along the wave, sticks in the ground for a beat, then fades.
- **The LAN lobby is much simpler**: just a nickname plus **Create** and **Join**. Pressing Join reveals the room-code field, and the public room list is gone.
- **Hero selection moved inside the room**: switch freely after joining, with locked heroes still greyed out; switching resets your ready state.
- **New 30-second prep phase**: pressing Start as host begins a countdown shown in the room. Pick a hero, ready up, and **the battle begins the moment everyone is ready** — or automatically when the 30 seconds run out, using whatever each player has selected, so one idle player cannot stall the room.
- If the room drops to one player during prep it falls back to the lobby instead of counting down at nothing.
- **Friendly fire is gone from co-op runs**: previously every remote player counted as a PvP target, so basic attacks and targeted skills locked onto teammates. Both layers now block it — the client stops collecting teammates as targets, and the server discards every player-to-player damage packet.

### 日本語

- **江湖客の E スキルを刷新**：「剣客の刃」を **剣雨** に変更。向いている方向へ幅 200 の剣気の波を放ち、420 まで進み、経路上の敵に 30 ダメージ（同じ敵は 1 回の波で 1 度だけ）。波は移動を妨げず、建物も貫通します。
- 剣雨 2 段階：幅 200 → 300。3 段階：剣が着地後 **3 秒間残り**、着地点に入った敵に継続ダメージと減速を与えます。
- 剣が降ってくる演出を追加：波に沿って剣が次々と降り、地面に刺さってから消えます。
- **LAN ロビーを大幅に簡略化**：ニックネームと **「作成」「参加」** の 2 ボタンだけ。「参加」を押すとルームコード入力が展開され、公開ルーム一覧は廃止しました。
- **ヒーロー選択をルーム内へ移動**：入室後は自由に変更でき、未解放のものはグレー表示のまま。変更すると準備状態は解除されます。
- **30 秒の準備フェーズを追加**：ホストが「開始」を押すとカウントダウンが始まり、ルームに残り時間が表示されます。ヒーローを選んで「準備」を押し、**全員そろえば即開始**、30 秒経過でも自動開始（各自が選んでいるヒーローで開始するため、放置プレイヤーに足止めされません）。
- 準備中に人数が 1 人になった場合はロビーへ戻ります。
- **協力プレイでフレンドリーファイアを廃止**：以前は全てのリモートプレイヤーが PvP 対象だったため、通常攻撃や対象指定スキルが味方にロックしていました。現在はクライアントとサーバーの両方で遮断します。

## 2.3.0

### 中文

- 新增**剧情模式**：模式选择页第 4 项进入，主页「开始游戏」跳到重现卡库。整条线是「重现卡 → 分区 → 记忆核心」，一张卡拆成若干段，**打完上一段才解锁下一段**。
- 新增**重现卡 RC-001《城市之下》**，4 个分区：一张不存在的卡 / 零层站台 / 没有登记的人 / 记忆核心。
- 新增**三张英雄剧情卡**，每张 3 段：RC-H01 拳王的旧账（霓虹拳王）、RC-H02 苔藓的根（苔藓守卫）、RC-H03 月蚀之夜（月蚀术士）。
- 两类剧情的英雄规则不同：**赛博世界剧情**战斗前可自选英雄（未解锁的置灰）；**英雄剧情**锁定对应英雄，服务端强制。
- 剧情页支持 **6 种节点**：对话（逐字打字机）、分支选择（数字键 1-9 可选）、战斗、任务目标、奖励、章节结束。支持跳过剧情直达下一个战斗节点。
- **剧情战斗真的按剧本打**：每一波可以指定敌人英雄、数量、血量/伤害/移速倍率与护甲；敌方技能带冷却、伤害、范围与眩晕/禁锢/减速/击退/斩杀效果；场地危险效果按固定间隔扣血。
- **剧情战斗锁地图**：`map_theme` 指定就打那张（竞技场/城市/医院/音乐厅/体育馆/机场/火车站/学校）；不写则默认 **1V1 竞技场**（1400×900、无建筑无道路、两个贴边补给）。剧情战斗不弹肉鸽强化、不结算肉鸽金币、不叠加地图随机事件。
- **剧情进度独立存档**：节点、任务状态、剧情变量、选择记录、已领奖励分别保存；存档版本不符只丢弃剧情子结构，金币与英雄不受影响。奖励按 `reward_id` 幂等，重试或恢复存档都不会重复领取。
- **战斗交接**：胜利回到剧情节点继续推进，失败可重试或退出到卡库；战斗页不再留在浏览器历史里，按返回不会重打同一场。
- **剧情文案按卡模块化**：一张重现卡一个语言文件（`locale/story/<卡>.<语言>.json`），主语言包只留分类；三语齐全。

### English

- Added **Story Mode**: the fourth entry on the mode screen, with **Start Game** on the home screen leading to the replay card archive. The chain is **replay card → section → memory core** — a card splits into sections, and **each section unlocks only after the previous one is cleared**.
- Added **replay card RC-001 "City Beneath"** with four sections: A Card That Doesn't Exist / Platform Zero / The Unregistered / Memory Core.
- Added **three hero story cards** of three sections each: RC-H01 The Champion's Debt (Neon Champion), RC-H02 Roots of the Moss (Moss Guardian), RC-H03 Night of the Eclipse (Eclipse Mage).
- The two story lines handle fighters differently: **Cyber World** stories let you pick any hero before a battle (locked ones greyed out), while **Hero** stories lock to their hero and the server enforces it.
- Story pages support **six node types**: dialogue (typed out character by character), branching choices (number keys 1-9 work), battles, objectives, rewards, and chapter ends. Skipping jumps straight to the next battle node.
- **Story battles actually follow the script**: each wave declares enemy heroes, counts, HP/damage/speed multipliers, and armour; enemy skills carry cooldowns, damage, radius, and stun/root/slow/knockback/execute effects; arena hazards tick damage on a fixed interval.
- **Story battles lock their map**: `map_theme` picks the arena, city, hospital, music hall, gymnasium, airport, station, or school; omitting it defaults to the **1V1 arena** (1400×900, no buildings or roads, two edge pickups). Story battles never offer roguelike upgrades, never settle rogue coins, and never stack random map events.
- **Story progress saves separately**: current node, objectives, flags, choice records, and claimed rewards are all persisted. A save with a mismatched version drops **only** the story sub-structure — coins and heroes stay intact. Rewards dedupe by `reward_id`, so retries and save restores never grant twice.
- **Battle handoff**: a win returns to the story node and advances it, a loss offers retry or exit back to the archive. The battle page no longer stays in browser history, so pressing Back cannot replay the same fight.
- **Story text is modular per card**: one language file per replay card (`locale/story/<card>.<lang>.json`), with the main packs keeping only categories. All three languages are complete.

### 日本語

- **ストーリーモード**を追加：モード選択画面の 4 番目から入り、ホームの「ゲーム開始」で再生カードアーカイブへ。流れは**再生カード → セクション → 記憶核心**で、カードは複数セクションに分かれ、**前のセクションをクリアしないと次が解放されません**。
- **再生カード RC-001「都市の下」**を追加。4 セクション：存在しないカード / 零層ホーム / 未登録の人々 / 記憶核心。
- **ヒーローストーリーカードを 3 枚**追加、各 3 セクション：RC-H01 チャンピオンの借り（ネオン・チャンピオン）、RC-H02 苔の根（モス・ガーディアン）、RC-H03 月蝕の夜（エクリプス・メイジ）。
- 2 つのストーリー系統でヒーローの扱いが異なります：**サイバーワールド**は戦闘前にヒーローを自由に選択（未解放はグレー表示）、**ヒーローストーリー**は該当ヒーロー固定で、サーバー側でも強制されます。
- ストーリーページは **6 種類のノード**に対応：会話（1 文字ずつのタイプ表示）、分岐選択（数字キー 1-9 も可）、戦闘、目標、報酬、チャプター終了。スキップで次の戦闘ノードまで飛べます。
- **ストーリー戦は台本どおりに戦います**：ウェーブごとに敵ヒーロー、数、HP／攻撃／移動速度の倍率、アーマーを指定可能。敵スキルはクールダウン、ダメージ、範囲、スタン／拘束／減速／ノックバック／処刑の効果を持ち、環境ギミックは一定間隔でダメージを与えます。
- **ストーリー戦はマップを固定**：`map_theme` でアリーナ／街／病院／音楽ホール／体育館／空港／駅／学校を指定。未指定なら **1V1 アリーナ**（1400×900、建物も道路もなし、端に 2 つだけ補給）になります。ストーリー戦ではローグライク強化が出ず、ローグのコインも精算されず、ランダムマップイベントも重なりません。
- **ストーリー進行は独立して保存**：現在ノード、目標、フラグ、選択履歴、受領済み報酬を個別に保存。セーブのバージョンが違う場合は**ストーリー部分だけ**を破棄し、コインやヒーローはそのまま残ります。報酬は `reward_id` で重複排除するため、リトライやセーブ復元でも二重受領になりません。
- **戦闘の受け渡し**：勝利するとストーリーノードに戻って進行、敗北時はリトライかアーカイブへ退出を選択。戦闘ページはブラウザ履歴に残らないため、戻るボタンで同じ戦闘を再プレイすることはありません。
- **ストーリーテキストはカード単位でモジュール化**：再生カード 1 枚につき言語ファイル 1 つ（`locale/story/<カード>.<言語>.json`）。メインの言語パックには分類のみを残します。3 言語すべて完備。

## 2.1.0

### 中文

- 选人页技能详情新增**升阶预览**：每个技能直接列出 2 阶与 3 阶效果，切换英雄时同步更新，文案随界面语言切换。
- 修复滑板小子大招「炫酷滑板」**完全不造成伤害**的问题：命中判定误用了「玩家到敌人」的距离，滑板飞出后打不到路径上的任何目标。现在按滑板当前位置判定，且去程与回程各自独立命中，来回都能造成伤害。

### English

- The hero-select skill panel now shows a **tier preview**: every skill lists its Tier 2 and Tier 3 effects, updates when you switch heroes, and follows the interface language.
- Fixed Skater Boy's ultimate **dealing no damage at all**: the hit test used the player-to-enemy distance, so the boomerang could not hit anything along its flight path. Hits are now resolved from the board's current position, with separate outbound and return passes so both legs deal damage.

### 日本語

- ヒーロー選択画面のスキル詳細に**段階プレビュー**を追加：各スキルが 2 段階目と 3 段階目の効果を表示し、ヒーローを切り替えると更新、UI 言語にも追従します。
- スケーターボーイのアルティメットが**まったくダメージを与えない**不具合を修正：命中判定が「プレイヤーから敵まで」の距離を使っていたため、ボードが飛んでも経路上の敵に当たりませんでした。現在はボードの現在位置で判定し、往路と復路を別々に処理するので両方でダメージが入ります。

## 2.0.0

### 中文

- 主页背景更换为全新的赛博都市竞技场主视觉。
- 新增启动画面：白色背景上发行公司图标渐入，下方依次渐入健康游戏公约（6×8 共 48 字），约 3 秒后进入主页；每个应用会话只播放一次，从战斗中返回主页不再重复。
- 优化战斗动画：地图网格、道路与建筑等静态画面只绘制一次，减少逐帧重绘。
- 修复粒子、平板投射物和残影的绘制位置与时机，使特效能随战斗帧正确播放。
- 页面隐藏时暂停渲染循环，返回页面后平滑续播；简化过场模糊动画以降低绘制开销。
- 将本地未发布的 1.9.0 功能与动画优化合并为 2.0.0。

### English

- Replaced the home-screen background with a new cyber-city arena key art.
- Added a launch screen: on a white background the publisher logo fades in, then the Healthy Gaming notice (48 characters, 6 per line × 8 lines) fades in below it, and the home screen appears after about 3 seconds. It plays once per app session, so returning home from a battle does not repeat it.
- Optimized battle rendering by drawing static map geometry once instead of redrawing it every frame.
- Fixed particle, tablet-projectile, and afterimage rendering so effects animate in the correct place and at the right time.
- Pause rendering while the page is hidden and resume smoothly when it returns; simplified transition blur effects to reduce paint cost.
- Combined the pending 1.9.0 work with these animation improvements as 2.0.0.

### 日本語

- ホーム画面の背景を新しいサイバー都市アリーナのキービジュアルに変更。
- 起動画面を追加：白い背景に発行元のロゴがフェードインし、その下に健康ゲームのお知らせ（48 文字、6 文字 × 8 行）がフェードイン、約 3 秒後にホーム画面へ。1 セッションにつき 1 回だけ再生され、戦闘からホームへ戻っても繰り返しません。
- 戦闘描画を最適化：マップのグリッド、道路、建物などの静的な背景を一度だけ描画し、毎フレームの再描画を削減。
- パーティクル、タブレット投射物、残像の描画位置とタイミングを修正し、戦闘中に正しくアニメーション表示。
- ページが非表示の間は描画ループを停止し、復帰時に滑らかに再開。画面遷移のぼかし効果を簡略化して描画負荷を軽減。
- 未公開の 1.9.0 機能とアニメーション改善を 2.0.0 として統合。

## 1.9.0

### 中文

- 跳过 1.8.0，直接进入 1.9.0。
- 新增装备系统：
  - 5 个装备位置：武器、头盔、护甲、靴子、饰品；5 个品质：普通 / 精良 / 稀有 / 史诗 / 传说。
  - 在「装备」页面花费 100 金币单抽装备；在「背包」页面查看、装备、卸下或分解已有装备。
  - 装备属性带入战斗：武器加攻击、头盔加防御、护甲加生命上限、靴子加移速、饰品加能量上限。
  - 测试存档已包含每个位置的 5 种品质装备（共 25 件），并自动装配每槽位金色品质。
- 主页大改：左侧为方形模式选择入口，右侧靠墙为长方形「开始游戏」按钮，底部新增 4 功能导航栏（商店 / 装备 / 图鉴 / 背包）。模式选择拆分为独立页面 `/mode`。
- 新增英雄「滑板小子」（街头滑板主题，近战，普攻距离 100，售价 1000 金币）：
  - 被动「越滑越快」：每次普攻永久 +0.5% 移速；普攻附加（当前移速 / 基础移速 - 1）× 基础伤害的额外伤害。
  - Q「炫酷滑板」：将滑板当回旋镖投出，穿透建筑，来回均可造成伤害和 1 秒眩晕；期间自身移速降低 30%。2 阶飞行距离 350 → 500；3 阶期间不减速，且向最近 2 个敌人额外发射滑板。
  - E「坚硬滑板」：猛砸地面，对周围 200 距离内敌人造成伤害并减速 20% 持续 3 秒。2 阶减速 20% → 30%；3 阶范围 200 → 270。
  - R「滑板能飞」：接下来 5 秒移速 +30%，期间无法使用其他技能；按空格不普攻而是进入无敌状态并额外加速 20%，1 秒后砸向地面，对周围 200 距离敌人造成伤害和强力击退。2 阶持续 5 秒 → 7 秒；3 阶砸地后额外眩晕 1 秒。
- 新增英雄「篮球少年」（球场射手主题，远程，普攻距离 200，售价 1500 金币）：
  - 被动「弹夹射手」：普攻改为篮球射击，弹夹初始容量 10，每击杀 5 个敌人容量 +1；有子弹时以 5 个/秒射出，弹夹为空时不能普攻。
  - Q「快速过人」：0.5 秒内连续穿透最近的 5 个敌人（期间无敌），1 秒后造成大额伤害。2 阶造成伤害同时眩晕 1 秒；3 阶穿透目标 5 → 10 个。
  - E「三步上篮」：1 秒内向前冲刺最多 350 距离（期间无敌，受建筑阻挡），终点对附近敌人造成伤害并眩晕 1 秒。2 阶眩晕 +1 秒；3 阶连续 2 次冲刺和攻击。
  - R「投篮高手」：接下来 3 秒内弹夹容量视为无限。2 阶射速 5/秒 → 10/秒；3 阶时长 +2 秒且普攻无视距离（不无视建筑）。

### English

- Skipped 1.8.0 and released as 1.9.0.
- New Equipment System:
  - 5 equipment slots: Weapon, Helmet, Armor, Boots, Accessory; 5 qualities: Common / Uncommon / Rare / Epic / Legendary.
  - Draw equipment for 100 coins on the Equipment page; view, equip, unequip or dismantle owned gear on the Backpack page.
  - Gear bonuses apply in combat: Weapon adds attack, Helmet adds defense, Armor adds max HP, Boots add movement speed, Accessory adds max energy.
  - The test save now includes all 25 pieces (5 qualities × 5 slots) and auto-equips legendary gear in every slot.
- Home screen redesign: the square mode selector sits on the left, the rectangular Start Game button is on the right against the wall, and a new bottom bar provides 4 shortcuts (Shop / Equipment / Codex / Backpack). Mode selection is now a separate page at `/mode`.
- New hero "Skater Boy" (street skateboard theme, melee, 100 basic attack range, 1000 coins):
  - Passive "Momentum": each basic attack permanently increases movement speed by 0.5%; basic attacks also deal bonus damage equal to (current speed / base speed - 1) × base damage.
  - Q "Rad Skateboard": throw your skateboard like a boomerang; it pierces buildings and damages/stuns enemies for 1s on both the outgoing and return paths. Self speed is reduced 30% during the throw. Tier 2: range 350 → 500; Tier 3: no self-slow and fires 2 extra skateboards at the nearest enemies.
  - E "Hard Skateboard": slam the ground, damaging and slowing nearby enemies by 20% for 3s. Tier 2: slow 20% → 30%; Tier 3: radius 200 → 270.
  - R "Skate Flight": for 5s gain +30% speed and cannot use other skills; SPACE no longer basic-attacks but makes you invulnerable with an extra +20% speed, then slams the ground after 1s for damage and heavy knockback. Tier 2: duration 5s → 7s; Tier 3: slam also stuns for 1s.
- New hero "Basketball Boy" (court shooter theme, ranged, 200 basic attack range, 1500 coins):
  - Passive "Magazine Shooter": basic attacks become basketball shots with a magazine of 10, +1 capacity every 5 kills; fires at 5 shots/s while loaded and cannot attack while empty.
  - Q "Fast Crossover": dash through the 5 nearest enemies over 0.5s (invulnerable), then deal heavy damage after 1s. Tier 2: also stuns for 1s; Tier 3: targets 5 → 10.
  - E "Layup": dash forward up to 350 over 1s (invulnerable, blocked by buildings) and damage/stun enemies at the endpoint. Tier 2: stun +1s; Tier 3: 2 consecutive dashes and strikes.
  - R "Sharpshooter": for 3s your magazine is treated as infinite. Tier 2: fire rate 5/s → 10/s; Tier 3: duration +2s and basic attacks ignore range (but not buildings).

### 日本語

- 1.8.0 をスキップし、1.9.0 としてリリース。
- 新システム「装備」：
  - 装備枠は 5 つ：武器 / ヘルム / アーマー / ブーツ / アクセサリー。品質は 5 段階：コモン / アンコモン / レア / エピック / レジェンダリー。
  - 「装備」画面で 100 コインを消費して装備を 1 回抽選。「バックパック」画面で所持装備の確認、装備、解除、分解が可能。
  - 装備ボーナスは戦闘に反映：武器は攻撃力、ヘルムは防御力、アーマーは最大HP、ブーツは移動速度、アクセサリーは最大エネルギー。
  - テストセーブに全 25 種（5 枠 × 5 品質）を追加し、各枠にレジェンダリーを自動装備。
- ホーム画面を刷新：左に四角いモード選択入口、右壁際に長方形の「ゲーム開始」ボタン、下部に 4 機能ナビバー（ショップ / 装備 / 図鑑 / バックパック）。モード選択は `/mode` の独立ページに分離。
- 新ヒーロー「スケーターボーイ」（ストリートスケートテーマ、近接、通常攻撃距離 100、1000 コイン）：
  - パッシブ「モーメンタム」：通常攻撃 1 回ごとに移動速度が永続 +0.5%；通常攻撃に（現在速度 / 基礎速度 - 1）× 基礎ダメージの追加ダメージ。
  - Q「ラッドスケートボード」：スケートボードをブーメランのように投げ、建物を貫通し、往復でダメージと 1 秒スタン。発動中自身の移動速度 -30%。2 段階目：飛距離 350 → 500；3 段階目：自身の減速なし＋最近の敵 2 体に追加スケートボード。
  - E「ハードスケートボード」：地面に叩きつけ、周囲の敵にダメージと 20% 減速（3 秒）。2 段階目：減速 20% → 30%；3 段階目：範囲 200 → 270。
  - R「スケートフライト」：5 秒間移動速度 +30%、他のスキル使用不可。SPACE は通常攻撃ではなく無敵状態＋追加移動速度 +20% でジャンプし、1 秒後に着地して周囲にダメージと強力なノックバック。2 段階目：持続 5 秒 → 7 秒；3 段階目：着地後 1 秒スタン追加。
- 新ヒーロー「バスケットボーイ」（コートシューターテーマ、遠距離、通常攻撃距離 200、1500 コイン）：
  - パッシブ「マガジンシューター」：通常攻撃がバスケットボール射撃になり、マガジン 10 発、撃破 5 体ごとに +1 発。残弾がある時は 5 発/秒で射撃、空弾時は攻撃不可。
  - Q「ファストクロスオーバー」：0.5 秒で最近の敵 5 体を貫通（無敵）、1 秒後に大ダメージ。2 段階目：1 秒スタン追加；3 段階目：対象 5 → 10 体。
  - E「レイアップ」：1 秒で最大 350 前方にダッシュ（無敵、建物でブロック）、終点で敵にダメージと 1 秒スタン。2 段階目：スタン +1 秒；3 段階目：2 連続ダッシュ＆攻撃。
  - R「シャープシューター」：3 秒間マガジンが無限扱い。2 段階目：射速 5/秒 → 10/秒；3 段階目：持続 +2 秒、通常攻撃が距離を無視（建物は無視しない）。

## 1.7.5

### 中文

- 战斗暂停面板升级：右上角暂停按钮与 ESC 键统一进入暂停面板，面板内新增战况与属性总览（到达波次、本局/被动累计击杀、伤害倍率、攻速、减伤、吸血、闪避、普攻范围、能量回复、补给拾取），并提供「继续游戏」与「退出本局」两个同风格按钮；退出同样结算本局金币。
- 修正樱花少女的技能按键顺序：现与其他全部英雄一致，Q=大招（樱花之歌）、E=一技能（夏日祭）、R=二技能（樱花风暴）。
- 全面优化点击与过场动画：
  - 全站按钮与可点击小件新增按下反馈（轻微缩放），并统一了默认过渡曲线；
  - 主页、选人、商店、图鉴与联机页新增页面入场过场（淡入 + 上浮）；
  - 选人页英雄卡、商店商品卡、图鉴地图卡改为逐个瀑布式进入；
  - 站内跳转新增离场淡出过场（外链、下载、新标签页与系统「减少动态效果」偏好不受影响）。

### English

- Upgraded the battle pause panel: the top-right pause button and the ESC key both open it, and it now shows a run & stats overview (wave, kills this run and passive kills, damage multiplier, attack speed, damage reduction, lifesteal, dodge, attack range, energy regen, supplies) plus two matching buttons — Resume and Exit Run. Exiting still settles this run's coins.
- Fixed Sakura Girl's skill key order to match every other hero: Q = ultimate (Sakura Song), E = first ability (Summer Festival), R = second ability (Sakura Storm).
- Polished click & transition animations across the board:
  - All buttons and clickable pills now have a pressed-state response (subtle scale) with a unified default easing;
  - The home, select, shop, codex and multiplayer pages gained an entrance transition (fade + rise);
  - Roster cards, shop cards and codex cards now cascade in one by one;
  - Internal navigation fades out before leaving (external links, downloads, new tabs and the system "reduce motion" preference are unaffected).

### 日本語

- バトルのポーズパネルを強化：右上のポーズボタンとESCキーのどちらでもパネルを開き、戦況とステータスの概要（到達ウェーブ、今回とパッシブの累計撃破、ダメージ倍率、攻撃速度、被ダメ軽減、吸血、回避、通常攻撃距離、エネルギー回復、補給回収）を表示。同スタイルの「続ける」と「リタイア」の2ボタンを提供します。リタイア時もコインは精算されます。
- 桜少女のスキルキー配置を修正：他の全ヒーローと同様に、Q=アルティメット（桜の歌）、E=スキル1（夏祭り）、R=スキル2（桜嵐）になりました。
- クリックと画面遷移アニメーションを全般的に改善：
  - 全ボタンとクリック可能な要素に押下フィードバック（軽い縮小）と統一されたイージングを追加；
  - ホーム・選択・ショップ・図鑑・マルチプレイ画面に画面遷移アニメーション（フェード＋スライド）を追加；
  - 選択画面のヒーローカード、ショップカード、図鑑カードが順番に登場するように変更；
  - サイト内リンクの移動時にフェードアウトする遷移を追加（外部リンク・ダウンロード・新規タブ・「動きを減らす」設定は影響なし）。


## 1.7.0

### 中文

- 新增「金币 + 存档」系统：每局单机肉鸽结束时（阵亡，或中途退出返回选人页）都会结算金币，公式为「到达波次 × 10 + 击杀数 × 1」，单局上限 500；人机对抗与联机不结算金币。存档记录金币与已解锁英雄，开发环境位于 `<仓库>/save/profile.json`（已加入 `.gitignore`），打包后位于 `%LOCALAPPDATA%/2d-da-jibai/save.json`。
- 新增「英雄商店」：主页与选人页右上角的金币胶囊都能进入。选人页里未解锁的英雄仍可查看详情，但需要先去商店买下（按钮变为「前往商店」）；当前商店可购买新英雄「江湖客」，售价 1000 金币。
- 新增英雄「江湖客」（金色侠客主题，近战，普攻距离 150）：
  - 被动「一剑封喉」：敌方生命值每降低 1%，自己每次攻击它都会 +0.6% 概率直接斩杀。
  - Q「侠客行」：进入无敌状态，每 0.5 秒向半径 300 内最近的敌人位移并攻击一次，最多 5 次；不会连续攻击同一个敌人（除非范围内只剩它一个）。范围内没有敌人时立即停止，剩余冷却按实际位移次数比例结算（一次都没位移则冷却清零）。2 阶：每次位移攻击额外眩晕 0.5 秒；3 阶：位移间隔缩短至 0.25 秒、次数提升到 10 次。
  - E「剑客之刃」：强化接下来 3 次普攻，伤害 +20%，且每次恢复造成伤害 10% 的生命。2 阶：增伤 20% → 40%；3 阶：吸血 10% → 25%。
  - R「御剑飞行」：接下来 3 秒移速 +50%、闪避 +50%。2 阶：3 秒 → 5 秒；3 阶：移速 +50% → +100%。
- 主页右上角新增「存档管理」：查看金币与已解锁英雄、导出 JSON 备份、导入覆盖存档、两步确认后重置存档。（无限金币的测试存档仍靠手写 `infinite_coins: true` 或 `"coins": "infinity"` 维护，界面刻意不提供无限金币开关。）
- 主页右下角的图鉴按钮改为长方形（不再是直角梯形），并与下方「模式 / 开始」按钮直接贴合，取消两者之间的缝隙。

### English

- New coins + save system: every single-player rogue run now banks coins when it ends — on death, or when you quit back to the select screen. The reward is "waves reached × 10 + kills × 1", capped at 500 per run; duel and LAN matches earn nothing. The save stores your coins and unlocked fighters; in development it lives at `<repo>/save/profile.json` (gitignored), and packaged builds use `%LOCALAPPDATA%/2d-da-jibai/save.json`.
- New Hero Shop, reachable from the coin pill in the top-right of the home screen and the select screen. Locked fighters on the select screen can still be inspected, but must be bought in the shop first (the enter button becomes "GO TO SHOP"). The shop currently sells the new fighter 江湖客 for 1000 coins.
- New hero "Knight-Errant" (gold swordsman theme, melee, 150 basic attack range):
  - Passive "One-Strike Execution": for every 1% of health the target is missing, each of your attacks against it gains +0.6% chance to execute it instantly.
  - Q "Knight-Errant Song": become invulnerable and dash to the nearest enemy within 300 range every 0.5s, striking up to 5 times. It never hits the same enemy twice in a row unless that enemy is the only one in range. It stops immediately when nothing is in range, and the remaining cooldown is proportional to the dashes actually performed (zero dashes clears the cooldown). Tier 2: each dash strike also stuns for 0.5s; Tier 3: dash interval 0.25s and up to 10 dashes.
  - E "Swordsman's Edge": empower your next 3 basic attacks with +20% damage and 10% lifesteal. Tier 2: +20% → +40%; Tier 3: lifesteal 10% → 25%.
  - R "Sword Flight": +50% movement speed and +50% dodge for 3s. Tier 2: 3s → 5s; Tier 3: +50% → +100% speed.
- New save management panel in the top-right of the home screen: review coins and unlocked fighters, export a JSON backup, import one to overwrite the save, and reset the save behind a two-step confirmation. (The unlimited-coin test save is still maintained by hand with `infinite_coins: true` or `"coins": "infinity"` — there is deliberately no in-game infinite-coin toggle.)
- The home-screen codex button is now a plain rectangle instead of a right trapezoid, and sits flush against the mode/start row below with no gap.

### 日本語

- 「コイン＋セーブ」システムを追加：シングルプレイのローグ1回が終わるたび（敗北時、または途中でヒーロー選択へ戻った時）にコインを精算します。計算式は「到達ウェーブ × 10 ＋ 撃破数 × 1」で、1回の上限は500。CPU対戦とLAN対戦ではコインは貯まりません。セーブにはコインと解放済みヒーローを記録し、開発時は `<リポジトリ>/save/profile.json`（.gitignore 済み）、パッケージ版は `%LOCALAPPDATA%/2d-da-jibai/save.json` に保存されます。
- 「ヒーローショップ」を追加：ホーム画面とヒーロー選択画面の右上にあるコイン表示から入れます。未解放ヒーローは選択画面で能力を確認できますが、先に購入が必要です（ボタンが「ショップへ」に変わります）。現在は新ヒーロー「江湖客」を1000コインで販売しています。
- 新ヒーロー「江湖客」（金色の剣客テーマ、近接、通常攻撃距離150）：
  - パッシブ「一撃必殺」：相手のHPが1%減っているごとに、こちらの攻撃1回につき即死確率 +0.6%。
  - Q「侠客行」：無敵になり、0.5秒ごとに半径300内の最も近い敵へ突進して攻撃、最大5回。範囲内に他に敵がいる限り同じ敵を連続で攻撃しません。範囲内に敵がいなければ即座に停止し、残りクールダウンは実際に突進した回数に比例（0回ならクールダウンは0）。2段階目：各突進攻撃に0.5秒のスタン追加；3段階目：間隔0.25秒・最大10回。
  - E「剣客の刃」：次の通常攻撃3回を強化し、ダメージ +20%・与ダメージの10%を回復。2段階目：+20% → +40%；3段階目：吸血 10% → 25%。
  - R「御剣飛行」：3秒間、移動速度 +50%・回避 +50%。2段階目：3秒 → 5秒；3段階目：移動速度 +50% → +100%。
- ホーム画面右上に「セーブ管理」を追加：コインと解放済みヒーローの確認、JSONバックアップの書き出し、読み込みによる上書き、2段階確認つきのセーブリセット。（コイン無制限のテストセーブは `infinite_coins: true` または `"coins": "infinity"` を手書きして維持します。ゲーム内に無限コインのスイッチは意図的に用意していません。）
- ホーム画面右下の図鑑ボタンを右台形から長方形に変更し、下の「モード／スタート」行と隙間なく接するようにしました。

## 1.6.5

### 中文

- 新增「地图图鉴」：主页右下角两颗按钮的上方多了一个同宽同高的入口，点进去可以一次看完全部 7 张赛场——按实机布局绘制的缩略图、地形特点、随机事件，以及建筑 / 路障数量。
- 选英雄页左侧的英雄列表改为自适应多列 + 滚动的卡片列表（细的暗色滚动条），并修掉窗口变窄时卡片相互重叠的问题。

### English

- Added the Map Codex: a new button sits above the two home-screen controls and opens a page listing all seven arenas at once — a to-scale layout preview, terrain notes, the random event, and building/barrier counts.
- The hero roster on the select screen is now an adaptive multi-column scrolling list with a slim dark scrollbar, and no longer overlaps itself in narrow windows.

### 日本語

- 「マップ図鑑」を追加：ホーム画面右下のボタンの上に同じ幅・高さの入口ボタンを置き、全7マップを一覧できる。実レイアウトを縮小したサムネイル、地形の特徴、ランダムイベント、建物／バリケード数をまとめて確認できる。
- ヒーロー選択画面の左側リストを可変多列＋スクロールのカードリスト（細いダークスクロールバー）に変更し、ウィンドウが狭いときにカードが重なる不具合を修正。

## 1.6.0

### 中文

- 新增英雄「樱花少女」（粉色花火主题，远程，普攻距离 250）：
  - 被动「引燃」：技能命中即引燃目标，每秒造成相当于自身最大生命值 5% 的伤害，持续 3 秒；灼烧期间再次被技能命中，灼烧每秒伤害 +10%（最高 4 倍）并刷新持续时间。
  - Q「夏日祭」：在自身普攻范围内展开粉色祭典区域，范围内敌人每 0.5 秒受到一次小额伤害，持续 3 秒。2 阶持续时间 +1 秒；3 阶伤害频率提升至 0.25 秒。
  - E「樱花风暴」：在最近敌人处生成半径 200 的樱花风暴，0.5 秒内把范围内敌人卷向中心，随后造成小额伤害并眩晕 1 秒。2 阶眩晕后额外减速 50% 持续 3 秒；3 阶吸引时间延长至 1 秒。
  - R「樱花之歌」：进入 3 秒的 50% 加速状态，期间免疫伤害，撞到的敌人被击退并受到伤害。2 阶加速时间 +1 秒；3 阶撞到的敌人同时被施加樱花风暴。
- 新增地图「霓虹火车站」：5 条铁轨、6 个站台，候车厅显示列车到达时间，站台提示下一班列车。列车进站停靠 10 秒，进站或离站期间撞到车身会被击退并受到高额伤害；停靠期间列车视作建筑无法穿过，随后驶离。

### English

- New hero "Sakura Girl" (pink firework theme, ranged, 250 basic attack range):
  - Passive "Ignite": skill hits ignite the target for 5% of your max health per second for 3s. Hitting a burning target again raises the burn damage by 10% (up to 4x) and refreshes the duration.
  - Q "Summer Festival": open a pink festival zone at your basic attack range; enemies inside take a small hit every 0.5s for 3s. Tier 2: +1s duration; Tier 3: ticks every 0.25s.
  - E "Sakura Storm": create a radius-200 storm on the nearest enemy, pulling enemies to the center over 0.5s, then dealing a small hit and a 1s stun. Tier 2: an extra 50% slow for 3s after the stun; Tier 3: pull time becomes 1s.
  - R "Sakura Song": enter a 3s haste state (+50% movement speed) and take no damage; enemies you touch are damaged and knocked back. Tier 2: +1s duration; Tier 3: touched enemies also get hit by Sakura Storm.
- New map "Neon Station": five tracks and six platforms. The waiting hall shows train arrival times, and each platform shows the next train. Trains stop for 10 seconds; being struck by a moving train knocks you back for heavy damage, and a stopped train blocks movement like a building before it departs.

### 日本語

- 新ヒーロー「サクラ少女」（ピンクの花火テーマ、遠距離、通常攻撃距離 250）：
  - パッシブ「着火」：スキル命中で対象を着火し、自身の最大HPの5%を毎秒3秒間与える。燃焼中に再度スキルが命中すると毎秒ダメージ +10%（最大4倍）し、持続時間を更新する。
  - Q「夏祭り」：自身の通常攻撃範囲にピンクの祭りエリアを展開し、範囲内の敵に0.5秒ごとに小ダメージを3秒間与える。2段階目：持続 +1秒；3段階目：0.25秒ごとに変化。
  - E「サクラストーム」：最寄りの敵の位置に半径200の嵐を生成し、0.5秒かけて範囲内の敵を中心へ引き寄せ、その後小ダメージと1秒のスタン。2段階目：スタン後に50%スローを3秒追加；3段階目：引き寄せ時間が1秒に。
  - R「サクラソング」：3秒間の加速状態（移動速度 +50%）に入り無敵になる。触れた敵はダメージとノックバックを受ける。2段階目：持続 +1秒；3段階目：触れた敵にサクラストームも発動。
- 新マップ「ネオン駅」：線路5本・ホーム6面。待合ホールに列車の到着時刻、各ホームに次の列車を表示する。列車は10秒間停車し、入出線中の車体に衝突すると大ダメージとノックバックを受ける。停車中は建物として通行を阻み、その後発車する。

## 1.5.0

### 中文

- 新增日语语言包「2D大撃破」及配套日语图标；右上角语言切换改为下拉菜单，折叠时显示当前语言，展开后可切换中文 / English / 日本語。
- 修复英文界面残留的中英混排提示（如「受到damage降低」）：片段替换改为长句优先，并补齐「防御减伤 · 护盾吸收」等提示的翻译。
- 修复苔藓守卫因被动初始化顺序导致的战斗加载报错（该英雄此前无法正常开局）。
- 科技男「超频协议」的层数改为永久叠加。

### English

- Added a Japanese language pack ("2D大撃破") with a matching Japanese icon. The top-right language switch is now a dropdown that shows the current language and lets you pick 中文 / English / 日本語.
- Fixed the last remaining mixed Chinese/English battle messages in the English UI (e.g. "受到damage降低"): fragment matching now prefers the longest key, and lines such as damage reduction / shield absorbed are fully translated.
- Fixed a battle-load script error on the Moss Guardian caused by passive initialization order, which stopped the hero from starting a run.
- Tech Man's "Overclock Protocol" stacks are now permanent.

### 日本語

- 日本語パック「2D大撃破」と専用の日本語アイコンを追加しました。右上の言語切り替えはドロップダウンになり、折りたたみ時は現在の言語を表示し、中文 / English / 日本語 から選べます。
- 英語UIに残っていた中国語混在の戦闘メッセージ（例：「受到damage降低」）を修正しました。断片置換は長い一致を優先するようにし、「ダメージ軽減・シールド吸収」なども翻訳済みです。
- パッシブ初期化の順序が原因で、モスガーディアンの戦闘開始時にスクリプトエラーが発生し開局できなかった問題を修正しました。
- テックファイター「オーバークロックプロトコル」のスタックが永続化されました。

## 1.4.0

### 中文

- 修复战斗技能栏的技能阶级未显示英文翻译的问题。
- 为各英雄普攻命中提示补充英文翻译。
- 战斗文案改用带占位符的模板系统，修复英文界面下大量战斗提示中英混排的问题（如「受到damage降低」）。
- 战斗页与选人页的普攻按钮支持按住连续普攻，触控模式的普攻键同样支持长按。
- 为五位英雄各加入一个被动技能，并在选人页展示：
  - 霓虹拳王「突破极限」：每普攻 1 次攻速 +0.05 次/秒，对该英雄取消攻速上限。
  - 苔藓守卫「苔藓馈赠」：初始吸血 10%，每次击杀 +1% 吸血，对该英雄取消吸血上限。
  - 月蚀术士「月相扩张」：每次击杀普攻范围 +5（无上限）；每击杀 20 次，下一次大招额外向施法范围内非最近的敌人降落一颗陨石。
  - 科技男「超频协议」：每击杀 20 次层数 +1，二技能每层多 1 次往返、一技能每层多发射 1 块击退平板、大招每层伤害 +20%。
  - 新增英雄「电音人」（紫色电音主题，远程）：被动「共鸣」——被技能击中 3 次的敌人陷入 3 秒狂舞，对狂舞中的敌人伤害 +50%。三技能为音浪冲击（撞建筑爆炸，3 阶穿建筑并在命中 2 个敌人后自爆）、低音震荡（强化普攻附带狂舞，3 阶计入被动并可延长至 9 秒）、碟片风暴（10 枚追踪唱片，每次施法对同一敌人只记 1 层）。
  - 琵琶女「弦音不绝」：每通过狂舞击杀 3 次或小兵击杀 10 次后，十面埋伏此后每次施放都多召唤 1 名小兵（可叠加）；大招狂舞时间 +1 秒。

### English

- Fixed untranslated skill-rank labels in the battle skill bar.
- Added English translations for basic-attack hit messages across heroes.
- Combat text now uses a placeholder template system, fixing many battle messages that rendered as mixed Chinese/English in the English UI (e.g. "受到damage降低").
- The basic-attack button on the battle and selection screens can be held to attack continuously; the touch-mode attack button supports hold as well.
- Added a passive skill to each of the five heroes, shown on the selection page:
  - Neon Champion "Limit Break": +0.05 attack speed per basic attack, with no attack-speed cap for this hero.
  - Moss Guardian "Moss Gift": starts with 10% lifesteal, +1% per kill, with no lifesteal cap for this hero.
  - Moon-Eclipse Sorcerer "Lunar Expansion": +5 basic attack range per kill (no cap); every 20 kills the next ultimate drops an extra meteor on a non-nearest enemy in cast range.
  - Tech Man "Overclock Protocol": every 20 kills grants a stack — +1 afterimage round trip, +1 knockback tablet, and +20% ultimate damage per stack.
  - Added a new hero, DJ Volt (purple audio theme, ranged): passive "Resonance" — enemies hit by your skills 3 times enter 3s frenzy, and you deal +50% damage to frenzied enemies. Sound Wave explodes on buildings (tier 3 phases through and self-destructs after 2 hits), Bass Boost empowers a basic attack with frenzy (tier 3 counts as a skill hit and extends frenzy to 9s), and Disc Storm throws 10 homing records where each cast counts only 1 stack per enemy.
  - Pipa Girl "Endless Strings": every 3 frenzy kills or 10 minion summons an extra minion; frenzy lasts +1s.

## 1.3.5

### 中文

- 战斗页右上角新增触控模式开关，位于语言切换旁边。
- 开启后显示四向移动按键、三个技能按钮及普攻按钮；再次点击关闭触控操作。
- 选英雄页左侧英雄列表改为每行两个方形卡片，选中项以高亮边框标记；所有英雄的技能说明补充了施法范围、伤害和效果细节。
- 更新应用版本至 1.3.5。

### English

- Added a touch-mode toggle to the battle screen beside the language switch.
- Enabling it reveals four directional movement buttons, all three skill buttons, and a basic-attack button; toggle it again to hide touch controls.
- Changed the hero roster to two square cards per row with a highlighted selection border, and expanded every hero skill description with range, damage, and effect details.
- Updated the application version to 1.3.5.

## 1.3.0

### 中文

- 新增英雄琵琶女，普攻距离 200。阳春白雪攻击最近的 3 个敌人、禁锢 3 秒，并按实际生命伤害的 20% 回复生命；十面埋伏召唤 5 名生命值 15 的自主小兵；金蛇狂舞攻击周围剩余生命值最高的 3 个敌人并施加狂舞。
- 加入琵琶女技能升阶强化：阳春白雪 2 阶多攻击 1 个目标、3 阶禁锢延长 1 秒；十面埋伏 2 阶小兵生命提高 50%、3 阶小兵数量增加 2；金蛇狂舞 2 阶狂舞延长 1 秒、3 阶狂舞目标攻速提高 20%（肉鸽同样生效）。
- 狂舞在肉鸽中持续 5 秒，使敌人失控攻击其他敌人；仅剩一个敌人时会攻击自身。人机与局域网对战中基础持续 2 秒，目标定身并自动普攻自己。
- 新增赛博学校地图，办公室显示上课倒计时。上课持续 10 秒，全场单位移速降低 60%、攻速降低 50%、造成伤害降低 20%。
- 重做主页模式入口：右下角并列相扣的直角梯形分别用于选择肉鸽、局域网或人机对抗模式，以及开始游戏；保留赛博营地过场与语言切换，并移除顶部导航栏。
- 更新应用版本至 1.3.0。

### English

- Added Pipa Virtuoso with 200 basic-attack range. Spring Snow hits the 3 nearest enemies, roots them for 3 seconds, and restores 20% of actual health damage dealt; Ambush on All Sides summons 5 autonomous minions with 15 HP; Golden Serpent Dance strikes the 3 nearby enemies with the most remaining health and applies Frenzy.
- Added Pipa skill ranks: Spring Snow hits one additional target at Tier 2 and roots for 1 second longer at Tier 3; Ambush minions gain 50% HP at Tier 2 and increases the summon count by 2 at Tier 3; Golden Serpent Dance lasts 1 second longer at Tier 2 and grants frenzied targets 20% attack speed at Tier 3, including in roguelike runs.
- Frenzy lasts 5 seconds in roguelike runs, causing enemies to attack other enemies or themselves if alone. In AI and LAN PvP it lasts 2 seconds by default, immobilizes its target, and forces a self-directed basic attack.
- Added Cyber School. The office displays the class countdown. Classes last 10 seconds and slow all units by 60%, reduce attack speed by 50%, and reduce damage dealt by 20%.
- Reworked the home screen with two interlocking right-angle trapezoids at the lower right: a mode picker for roguelike, LAN, and AI duel, plus a start button. The top navigation is removed; the language toggle and Cyber Camp transition remain.
- Updated the application version to 1.3.0.

## 1.2.3

### 中文

- 移除主页顶部导航栏，并保留独立的语言切换按钮。
- 移除英雄选择页与战斗页的顶部导航栏；选人页保留返回首页和语言切换，战斗页保留返回选人和语言切换。
- 点击主页模式后新增“正在连接至赛博营地……”过渡页，沿用战场概览图、点阵加载动画及淡入效果。
- 更新应用版本至 1.2.3。

### English

- Removed the home page top navigation bar while retaining a standalone language toggle.
- Removed the navigation bars from hero selection and battle, keeping the back/language controls available on each page.
- Added a “Connecting to the Cyber Camp...” transition after selecting a mode, using the arena overview art, dot-grid loader, and fade-in effect.
- Updated the application version to 1.2.3.

## 1.2.2

### 中文

- 优化战场过场动画：采用点阵加载动画，并更新加载动画的呈现方式。
- 应用版本更新至 1.2.2。

### English

- Optimized the battle transition with an updated animated dot-grid loader.
- Updated the application version to 1.2.2.

## 1.2.1

### 中文

- 调整赛博机场航班系统：飞机随波次持续循环放行，在途数量逐波增加，最多同时占用全部 8 条跑道；航班放行间隔随波次缩短。
- 航站楼时刻表显示本波起飞／降落目标、当前在途数量，以及下一架飞机的倒计时。
- 飞机只会分配到当前没有飞机使用的跑道；起飞和降落可以同时进行，但不会在同一跑道上交叉冲突。
- 应用版本更新至 1.2.1。

### English

- Updated Cyber Airport traffic: aircraft are released continuously, with the number in flight increasing by wave until all eight runways can be occupied at once; release intervals shorten as waves progress.
- The terminal schedule displays this wave's departure/arrival targets, current in-flight counts, and the next-flight countdown.
- Aircraft are assigned only to runways not currently in use. Takeoffs and landings may occur simultaneously on separate runways, avoiding opposing traffic on one runway.
- Updated the application version to 1.2.1.

## 1.2.0

### 中文

- 新增随机地图：每局在霓虹城区、赛博医院、赛博琴房、赛博体育馆与赛博机场中随机选择，并随机调整建筑布局。
- 霓虹城区新增车流事件：道路预警后，多辆高速车辆沿道路冲过；撞到玩家或敌人时造成高额伤害和眩晕，随后车辆消失。
- 赛博医院新增麻醉医生事件：医生高速进入战场，拥有生命值，会攻击玩家或敌人，也会吸引普通敌人攻击；击败医生可获得大量技能经验。
- 麻醉医生首次命中目标时会注射麻药，使目标眩晕 2 秒；被麻醉过的单位不会再次成为医生的攻击目标。
- 敌人遇到建筑阻挡时会通过网格寻路绕行，减少卡在建筑另一侧的情况。
- 为玩家、敌人和联机玩家增加醒目的负面状态名称与剩余时间提示。
- 新增赛博琴房：落地竖琴持续演奏 5 秒，对音场内单位造成小额持续伤害并降低 60% 移速。
- 新增赛博体育馆：肌肉壮汉从建筑冲出，高速冲向最近单位并造成巨额伤害后消失。
- 新增赛博机场：航站楼显示起飞／降落倒计时，飞机随机选择八条跑道之一；撞上飞机会受到重击并被强力击退。
- 新增 5 秒全屏战场过渡页，使用 `static/game_loading_1.png` 作为概览图；左上展示地图与特殊事件，左下展示出战角色，右下显示加载动画，并以淡入淡出衔接战斗。
- 补齐新增地图、事件及建筑名称的中英文文案；应用版本保持为 1.2.0。

### English

- Added random maps: each run selects the Neon District, Cyber Hospital, Cyber Music Hall, Cyber Gymnasium, or Cyber Airport, with a randomized obstacle layout.
- Added a traffic event to the Neon District. After a warning, fast-moving cars rush along several roads, dealing heavy damage and causing a stun before disappearing on impact.
- Added an anesthetist event to Cyber Hospital. Fast, health-bearing doctors enter the arena, attack players or enemies, and attract regular enemies. Defeating one grants substantial skill XP.
- An anesthetist's first hit injects anesthetic and stuns its target for 2 seconds. Previously anesthetized units are no longer targeted by doctors.
- Enemies use grid-based pathfinding to navigate around buildings instead of getting stuck behind them.
- Added prominent negative-effect labels and remaining durations above players, enemies, and LAN players.
- Added Cyber Music Hall, where randomly landing harps play for 5 seconds, deal light continuous damage, and slow nearby units by 60%.
- Added Cyber Gymnasium, where muscular bruisers burst from buildings, charge the nearest unit at high speed, deal massive damage, and disappear.
- Added Cyber Airport, with takeoff and landing countdowns at the terminal and eight randomly selected runways. Aircraft collisions deal heavy damage and knock units back.
- Added a 5-second full-screen battle transition using `static/game_loading_1.png`, with map/event details at upper left, the selected fighter at lower left, and an animated lower-right loading indicator.
- Added Chinese and English text for the new maps, events, and buildings. The application version remains 1.2.0.
