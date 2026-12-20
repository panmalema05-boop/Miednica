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

test('shared presence reuses only a fresh confirmed heartbeat with the same state',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-presence.js'});
 expect(await page.evaluate(async()=>{
  const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  const locks={request:async(k,o,fn)=>fn({name:k})};
  let now=1000,enabled=true,calls=0;
  const report=()=>OSRS_RADIO_PRESENCE.reportSharedHeartbeat({storage,locks,key:'shared',clock:()=>now,readEnabled:()=>enabled,send:async()=>({success:true,count:++calls})});
  const first=await report();now+=1000;const second=await report();
  now=16000;const expired=await report();enabled=false;const changed=await report();
  return {first,second,expired,changed,calls};
 })).toEqual({first:{success:true,count:1},second:{success:true,count:1},expired:{success:true,count:2},changed:{success:true,count:3},calls:3});
});
test('shared presence falls back on missing or busy locks and does not cache failures',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-presence.js'});
 expect(await page.evaluate(async()=>{
  const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  let calls=0;
  const base={storage,key:'shared',clock:()=>1000,readEnabled:()=>true,send:async()=>({success:true,count:++calls})};
  const report=overrides=>OSRS_RADIO_PRESENCE.reportSharedHeartbeat({...base,...overrides});
  await report({locks:null});await report({locks:{request:async(k,o,fn)=>fn(null)}});
  await report({locks:{request:async()=>{throw Error('lock denied');}}});
  const locks={request:async(k,o,fn)=>fn({name:k})};
  let failed=false;try{await report({locks,send:async()=>{throw Error('network');}});}catch(_){failed=true;}
  const cachedAfterFailure=values.has('shared');
  const recovered=await report({locks});
  return {failed,cachedAfterFailure,recovered,calls};
 })).toEqual({failed:true,cachedAfterFailure:false,recovered:{success:true,count:4},calls:4});
});

test('real tabs coalesce simultaneous heartbeat and reject stale cache',async({page,context})=>{
 const other=await context.newPage();
 for(const tab of [page,other]){
  await tab.goto('http://127.0.0.1:4173/radio-banned.html');
  await tab.addScriptTag({url:'/js/radio-presence.js'});
 }
 await page.evaluate(()=>{localStorage.removeItem('test-heartbeat');localStorage.setItem('test-heartbeat:generation','initial');localStorage.setItem('test-heartbeat:calls','0');});
 const report=tab=>tab.evaluate(()=>OSRS_RADIO_PRESENCE.reportSharedHeartbeat({storage:localStorage,locks:navigator.locks,key:'test-heartbeat',clock:Date.now,readEnabled:()=>true,send:async()=>{localStorage.setItem('test-heartbeat:calls',String(Number(localStorage.getItem('test-heartbeat:calls'))+1));await new Promise(r=>setTimeout(r,200));return {success:true,count:7};}}));
 expect(await Promise.all([report(page),report(other)])).toEqual([{success:true,count:7},{success:true,count:7}]);
 expect(await page.evaluate(()=>localStorage.getItem('test-heartbeat:calls'))).toBe('1');
 const cached=await page.evaluate(async()=>{
  localStorage.removeItem('test-heartbeat');
  await OSRS_RADIO_PRESENCE.reportSharedHeartbeat({storage:localStorage,locks:navigator.locks,key:'test-heartbeat',clock:Date.now,readEnabled:()=>true,send:async()=>{localStorage.setItem('test-heartbeat:generation','changed');return {success:true,count:8};}});
  return localStorage.getItem('test-heartbeat');
 });
 expect(cached).toBeNull();
 await other.close();
});
