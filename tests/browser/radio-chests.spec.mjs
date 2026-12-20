import {test,expect} from '@playwright/test';
test('radio chest balance and nested panel controls retain behavior',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-chests.js'});
 expect(await page.evaluate(()=>{
 const c=OSRS_RADIO_CHESTS;
 document.body.innerHTML='<button id="radioChestToggle"></button><div id="radioChestPanel"></div><div id="radioChestHardAnchor"></div><button id="radioChestHardToggle"></button><div id="radioChestHardPanel"></div>';
 const get=id=>document.getElementById(id);
 c.bindPanels(get);
 get('radioChestToggle').click();get('radioChestHardToggle').click();
 const opened=get('radioChestHardPanel').classList.contains('is-open');
 get('radioChestToggle').click();
 return {opened,closed:!get('radioChestHardPanel').classList.contains('is-open'),expanded:get('radioChestHardToggle').getAttribute('aria-expanded'),balance:c.normalizeBalance(9,8),empty:c.normalizeBalance(-1,'bad')};
 })).toEqual({opened:true,closed:true,expanded:'false',balance:{standard:3,hard:1,total:4},empty:{standard:0,hard:0,total:0}});
});
