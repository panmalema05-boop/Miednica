import {test,expect} from '@playwright/test';
test('coffer command is administrator-only and sends exact value',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.addScriptTag({url:'/js/chat-commands.js'});
 const names=await page.evaluate(()=>window.OSRS_CHAT_COMMANDS.suggestions('/',true).map(c=>c.name));
 expect(names).toEqual(['/pomoc','/ogloszenia','/kufer','/reset']);
 expect(await page.evaluate(()=>window.OSRS_CHAT_COMMANDS.suggestions('/',false).map(c=>c.name))).toEqual(['/pomoc']);
 let received;
 await page.route('**/api/clan-coffer',async route=>{
   received=route.request().postDataJSON();
   await route.fulfill({json:{success:true,value:received.value}});
 });
 const notice=await page.evaluate(async()=>{
   let message='';
   await window.OSRS_CHAT_COMMANDS.execute('/kufer 1,500,000,000 GP',true,n=>message=n);
   return message;
 });
 expect(received).toEqual({value:'1,500,000,000 GP'});
 expect(notice).toBe('Kufer klanowy: 1,500,000,000 GP');
});
