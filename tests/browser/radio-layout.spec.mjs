import {test,expect} from '@playwright/test';
test('radio dock sizing preserves desktop and small viewport bounds',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-layout.js'});
 expect(await page.evaluate(()=>{
  const size=OSRS_RADIO_LAYOUT.clampRadioSize;
  return [size(100,100,1440,900),size(2000,2000,1440,900),size(640,680,390,844),size(100,100,250,200)];
 })).toEqual([{width:340,height:360},{width:1420,height:876},{width:370,height:680},{width:280,height:220}]);
});
