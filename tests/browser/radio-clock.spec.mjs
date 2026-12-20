import {test,expect} from '@playwright/test';
test('radio clock preserves running, paused and empty track positions',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-clock.js'});
 expect(await page.evaluate(()=>{
  const pos=OSRS_RADIO_CLOCK.expectedPosition,t={video_id:'fixture',started_at:1000};
  return [pos(null,0,5000),pos(t,500,5000),pos({...t,paused:true,paused_at:3000},500,9000),pos(t,0,500)];
 })).toEqual([0,4.5,2,0]);
});
