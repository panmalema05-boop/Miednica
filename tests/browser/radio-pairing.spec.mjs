import {test,expect} from '@playwright/test';
test('RuneLite pairing requires enabled radio and preserves confirmation request',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html?mennicaPair=fixture');
 await page.addScriptTag({url:'/js/radio-pairing.js'});
 await page.route('**/api/radio/plugin/pair/confirm',r=>r.fulfill({json:{ok:true}}));
 page.on('dialog',d=>d.accept());
 expect(await page.evaluate(async()=>{
 let enabled=false;const messages=[];
 const p=OSRS_RADIO_PAIRING.create({isEnabled:()=>enabled,listenerClientId:'fixture-client',readApi:r=>r.json(),feedback:m=>messages.push(m)});
 const disabled=await p.confirmPendingPair();enabled=true;
 const confirmed=await p.confirmPendingPair();
 return {disabled,confirmed,clean:!new URL(location.href).searchParams.has('mennicaPair'),messages};
 })).toEqual({disabled:false,confirmed:true,clean:true,messages:['RuneLite connected to the active radio session.']});
});
