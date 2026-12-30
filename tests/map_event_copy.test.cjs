const fs = require('fs');
const map = fs.readFileSync('frontend/map.ts', 'utf8');
for (const lang of ['zh', 'en', 'ja']) {
  const text = JSON.parse(fs.readFileSync(`locale/${lang}.json`, 'utf8'));
  const ancient = text.ui.MAP_EVENT_ANCIENT_TOWN;
  if (!ancient.includes('F') && !ancient.includes('Fキー')) throw new Error(`${lang} ancient town hint is not F`);
  const dinner = text.battle.templates['event.dinner_spawn'];
  if (!dinner.includes('F')) throw new Error(`${lang} dinner event hint is not F`);
}
if (map.includes('if (key === "e" && collectYearEndDinner())')) throw new Error('dinner still bound to E');
if (!map.includes('if (key === "f") {') || !map.includes('if (collectYearEndDinner()) return;')) throw new Error('dinner F binding missing');
if (map.includes('pickupKey.textContent = "E"')) throw new Error('dinner prompt still shows E');
console.log('地图事件文案与年夜饭按键回归：6 通过，0 失败');
