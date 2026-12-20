import {test,expect} from '@playwright/test';
test('radio time formatter preserves display contract',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-format.js'});
 const values=await page.evaluate(()=>[0,59,60,3661.9,-1,null,'bad'].map(OSRS_RADIO_FORMAT.formatTime));
 expect(values).toEqual(['00:00','00:59','01:00','61:01','00:00','00:00','00:00']);
});
