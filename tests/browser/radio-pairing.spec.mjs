import {test,expect} from '@playwright/test';
for(const enabled of [false,true]){
 test('RuneLite website pairing works with radio '+(enabled?'enabled':'disabled'),async({page})=>{
  await page.goto('http://127.0.0.1:4173/radio-banned.html?mennicaPair=fixture');
  await page.addScriptTag({url:'/js/radio-pairing.js'});
  let requests=0;
  await page.route('**/api/radio/plugin/pair/confirm',r=>{requests++;return r.fulfill({json:{ok:true}});});
  page.on('dialog',d=>d.accept());
  expect(await page.evaluate(async enabled=>{
   const messages=[];
   const p=OSRS_RADIO_PAIRING.create({isEnabled:()=>enabled,listenerClientId:'fixture-client',readApi:r=>r.json(),feedback:m=>messages.push(m)});
   await new Promise((resolve,reject)=>{const deadline=setTimeout(()=>reject(new Error('Automatic pairing did not complete')),5000);const check=()=>{if(messages.length){clearTimeout(deadline);resolve();}else setTimeout(check,20);};check();});
   const confirmed=messages[0]==='RuneLite połączony ze stroną Mennicy.';
   const repeated=await p.confirmPendingPair();
   return {confirmed,repeated,clean:!new URL(location.href).searchParams.has('mennicaPair'),messages};
  },enabled)).toEqual({confirmed:true,repeated:false,clean:true,messages:['RuneLite połączony ze stroną Mennicy.']});
  expect(requests).toBe(1);
 });
}
