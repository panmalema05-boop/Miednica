import {test,expect} from '@playwright/test';
test('radio presence retains active tabs and expires stale tabs',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-presence.js'});
 expect(await page.evaluate(()=>{
 let raw=JSON.stringify({stale:1,other:59000});
 const storage={getItem:()=>raw,setItem:(k,v)=>{raw=v}};
 const update=enabled=>OSRS_RADIO_PRESENCE.updateBrowserTabPresence(enabled,storage,'tabs','self',()=>60000);
 const first=update(true),snapshot=JSON.parse(raw),second=update(false);
 return {first,snapshot,second,remaining:JSON.parse(raw)};
 })).toEqual({first:true,snapshot:{other:59000,self:60000},second:true,remaining:{other:59000}});
});
