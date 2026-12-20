import {test,expect} from '@playwright/test';
test('radio API decoder preserves success and error contracts',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-api.js'});
 const result=await page.evaluate(async()=>{
  const read=OSRS_RADIO_API.readApi;
  const cases=[new Response('{"ok":true}'),new Response('{"error":"fixture error"}',{status:403}),new Response('not json'),new Response('')];
  return Promise.all(cases.map(async r=>{try{return await read(r)}catch(e){return e.message}}));
 });
 expect(result[0]).toEqual({ok:true});
 expect(result[1]).toBe('fixture error');
 expect(result[2]).toContain('nieprawidłową odpowiedź');
 expect(result[3]).toContain('pustą odpowiedź');
});
