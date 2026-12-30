/**
 * 等级升级选择动画 + 触屏圆形技能按钮回归测试。
 *
 * 跑法：node tests/touch_skills.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const mapSource = fs.readFileSync(path.join(root, 'frontend', 'map.ts'), 'utf8').replace(/\r\n/g, '\n');
const mapCss = fs.readFileSync(path.join(root, 'static', 'map.css'), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail !== undefined ? ` — ${detail}` : ''}`);
  }
}

/* ---------- 等级升级选择动画 ---------- */
check('等级升级·打开面板先重置卡片锁定与旧动画',
  /function showSkillUpgrade\(\): void \{\s*resetUpgradeChoices\(skillUpgradeChoices\);/.test(mapSource));
check('等级升级·二次确认后播放放大淡化与音效',
  /bindUpgradeSelection\(\s*skillUpgradeChoices,\s*button,/.test(mapSource) &&
  /animateUpgradeChoice\(skillUpgradeChoices, button\);/.test(mapSource));
check('等级升级·延迟关闭面板让动画播完',
  mapSource.includes('window.setTimeout(() => {\n          if (pendingSkillChoices > 0) {\n            showSkillUpgrade();'));

/* ---------- 触屏技能按钮 ---------- */
check('触屏·圆形按钮显示技能名称 b 并隐藏字母 kbd',
  mapCss.includes('.touch-mode-active .map-skill b{display:block;') &&
  /\.touch-mode-active \.map-skill kbd[^{]*\{display:none/.test(mapCss));
check('触屏·按钮允许外圈特效溢出',
  mapCss.includes('.touch-mode-active .map-skill{') &&
  /\.touch-mode-active \.map-skill\{[^}]*overflow:visible/.test(mapCss));
check('触屏·就绪星光绕在按钮外侧',
  /\.touch-mode-active \.map-skill\[data-ready="true"\]::before\{inset:-7px/.test(mapCss) &&
  mapCss.includes('animation:battle-cta-orbit 3.6s linear infinite'));
check('触屏·冷却时无星光（ready 需 remaining<=0）',
  mapSource.includes('const ready = !button.disabled && remaining <= 0 && !lowEnergy'));
check('触屏·冷却环绕进度圈使用 --cd-ratio',
  /\.touch-mode-active \.map-skill\.cooling::after\{[^}]*conic-gradient\([^}]*var\(--cd-ratio/.test(mapCss));
check('触屏·冷却红色倒计时覆盖技能名',
  /\.touch-mode-active \.map-skill\.cooling b\{display:none\}/.test(mapCss) &&
  /\.touch-mode-active \.map-skill\.cooling \.skill-cooldown\{display:block\}/.test(mapCss) &&
  /\.touch-mode-active \.map-skill \.skill-cooldown\{[^}]*color:#ff4d6d/.test(mapCss));
check('触屏·冷却进度按峰值归一化并随帧更新',
  mapSource.includes('setCooldownRatio(button, Math.max(0, Math.min(1, remaining / total)))') &&
  mapSource.includes('setCooldownRatio(basicAttackButton,') &&
  mapSource.includes('  updateSkillButtons();\n  if (config.duel) updateDuelHud();'));

/* ---------- 顺手校准的年夜饭提示键 ---------- */
check('年夜饭提示键与 F 拾取键一致',
  !mapSource.includes('pickupKey.textContent = "E"') &&
  mapSource.includes('pickupKey.textContent = "F"'));

console.log(`\n等级升级与触屏技能回归：${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
