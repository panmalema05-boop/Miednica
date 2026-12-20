import {test,expect} from '@playwright/test';
test('RuneLite telemetry reports only matching valid tracks',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-telemetry.js'});
 expect(await page.evaluate(()=>{
 const calls=[],player={getVideoData:()=>({video_id:'v'}),getDuration:()=>100,getCurrentTime:()=>20,getPlayerState:()=>1};
 const opts={player,track:{video_id:'v',started_at:123},playingState:()=>1,send:(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return Promise.resolve()}};
 OSRS_RADIO_TELEMETRY.report({...opts,track:{video_id:'other'}});
 OSRS_RADIO_TELEMETRY.report(opts);
 return calls;
 })).toEqual([{url:'/api/radio/plugin/track-progress',body:{videoId:'v',startedAt:123,duration:100,currentTime:20,playing:true}}]);
});

test('adaptive telemetry throttles stable playback but reports transitions and retries failures',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-telemetry.js'});
 const result=await page.evaluate(async()=>{
 window.OSRS_ADAPTIVE_TELEMETRY_ENABLED=true;
 let now=10000,pos=20,playing=true,ok=true;
 Date.now=()=>now;
 const calls=[],track={video_id:'v',started_at:123};
 const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>100,getCurrentTime:()=>pos,getPlayerState:()=>playing?1:2};
 const opts={player,track,playingState:()=>1,send:(url,init)=>{calls.push(JSON.parse(init.body));return Promise.resolve({ok});}};
 const report=async()=>{OSRS_RADIO_TELEMETRY.report(opts);for(let i=0;i<8;i++)await Promise.resolve();return calls.length;};
 const counts=[await report()];
 now+=1000;pos++;counts.push(await report());
 now+=1000;pos++;counts.push(await report());
 now+=1000;pos++;counts.push(await report());
 playing=false;counts.push(await report());
 playing=true;counts.push(await report());
 pos+=10;counts.push(await report());
 track.video_id='w';track.started_at=456;ok=false;counts.push(await report());
 ok=true;counts.push(await report());
 return counts;
 });
 expect(result).toEqual([1,1,1,2,3,4,5,6,7]);
});
test('adaptive telemetry prevents overlapping sends and recovers after rejection',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-telemetry.js'});
 expect(await page.evaluate(async()=>{
 window.OSRS_ADAPTIVE_TELEMETRY_ENABLED=true;
 let calls=0,reject;
 const player={getVideoData:()=>({video_id:'v'}),getDuration:()=>100,getCurrentTime:()=>20,getPlayerState:()=>1};
 const opts={player,track:{video_id:'v',started_at:123},playingState:()=>1,send:()=>{calls++;return new Promise((resolve,r)=>{reject=r;});}};
 OSRS_RADIO_TELEMETRY.report(opts);OSRS_RADIO_TELEMETRY.report(opts);
 const pending=calls;reject(Error('network'));for(let i=0;i<8;i++)await Promise.resolve();
 OSRS_RADIO_TELEMETRY.report(opts);return {pending,recovered:calls};
 })).toEqual({pending:1,recovered:2});
});

test('shared telemetry deduplicates matching samples across real tabs and recovers after close',async({context})=>{
 const a=await context.newPage(),b=await context.newPage();
 for(const page of [a,b]){
  await page.goto('http://127.0.0.1:4173/radio-banned.html');
  await page.addScriptTag({url:'/js/radio-telemetry.js'});
 }
 await a.evaluate(()=>localStorage.removeItem('mennicaRadioTelemetry:v1'));
 const report=(page,at,currentTime,ok=true)=>page.evaluate(async({at,currentTime,ok})=>{
  let calls=0;
  await reportSharedRadioTelemetry({id:'abcdefghijk',startedAt:123,playing:true,duration:180,currentTime,at},async()=>{calls++;return {ok};});
  return calls;
 },{at,currentTime,ok});
 expect(await report(a,10000,20)).toBe(1);
 expect(await report(b,11000,21)).toBe(0);
 await a.close();
 expect(await report(b,13000,23)).toBe(1);
 expect(await report(b,14000,50,false)).toBe(1);
 expect(await report(b,14000,50)).toBe(1);
 expect(await report(b,15000,51)).toBe(0);
 await b.close();
});

test('adaptive telemetry timeout aborts stalled request and allows retry',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-telemetry.js'});
 await page.clock.install();
 await page.evaluate(()=>{
  window.OSRS_ADAPTIVE_TELEMETRY_ENABLED=true;
  window.telemetryCalls=0;
  window.telemetryAborted=false;
  window.reportTestTelemetry=()=>OSRS_RADIO_TELEMETRY.report({player:{getVideoData:()=>({video_id:'v'}),getDuration:()=>100,getCurrentTime:()=>20,getPlayerState:()=>1},track:{video_id:'v',started_at:123},playingState:()=>1,send:(_,init)=>{window.telemetryCalls++;init.signal.addEventListener('abort',()=>{window.telemetryAborted=true;});return new Promise(()=>{});}});
  window.reportTestTelemetry();
 });
 await page.clock.runFor(8100);
 expect(await page.evaluate(()=>window.telemetryAborted)).toBe(true);
 await page.evaluate(()=>window.reportTestTelemetry());
 expect(await page.evaluate(()=>window.telemetryCalls)).toBe(2);
});

test('shared telemetry skips busy lock and retries after release',async({context})=>{
 const a=await context.newPage(),b=await context.newPage();
 for(const page of [a,b]){await page.goto('http://127.0.0.1:4173/radio-banned.html');await page.addScriptTag({url:'/js/radio-telemetry.js'});}
 await a.evaluate(()=>{localStorage.removeItem('mennicaRadioTelemetry:v1');window.lockHeld=false;window.lockTask=navigator.locks.request('mennicaRadioTelemetry:v1',async()=>{window.lockHeld=true;await new Promise(resolve=>{window.releaseTelemetryLock=resolve;});});});
 await expect.poll(()=>a.evaluate(()=>window.lockHeld)).toBe(true);
 const report=()=>b.evaluate(async()=>{let calls=0;await reportSharedRadioTelemetry({id:'abcdefghijk',startedAt:123,playing:true,duration:180,currentTime:20,at:10000},async()=>{calls++;return {ok:true};});return calls;});
 expect(await report()).toBe(0);
 await a.evaluate(async()=>{window.releaseTelemetryLock();await window.lockTask;});
 expect(await report()).toBe(1);
 await a.close();await b.close();
});

test('measure successful telemetry HTTP traffic over sixty simulated playback seconds',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 let requests=[];
 await page.route('**/api/radio/plugin/track-progress',async route=>{
  requests.push(route.request().postDataJSON());
  await route.fulfill({status:200,contentType:'application/json',body:'{"success":true}'});
 });
 async function measure(adaptive){
  await page.reload();
  await page.addScriptTag({url:'/js/radio-telemetry.js'});
  requests=[];
  await page.evaluate(async adaptive=>{
   window.OSRS_ADAPTIVE_TELEMETRY_ENABLED=adaptive;
   let now=100000,pos=0;
   Date.now=()=>now;
   const player={getVideoData:()=>({video_id:'abcdefghijk'}),getDuration:()=>180,getCurrentTime:()=>pos,getPlayerState:()=>1};
   let pending;
   const opts={player,track:{video_id:'abcdefghijk',started_at:123},playingState:()=>1,send:(url,init)=>pending=fetch(url,init)};
   for(let i=0;i<60;i++){
    now=100000+i*1000;pos=i;pending=null;
    OSRS_RADIO_TELEMETRY.report(opts);
    if(pending)await pending;
    await new Promise(resolve=>setTimeout(resolve,0));
   }
  },adaptive);
  return requests.slice();
 }
 const before=await measure(false),after=await measure(true);
 expect(before).toHaveLength(60);
 expect(after).toHaveLength(20);
 expect(after.map(x=>x.currentTime)).toEqual(Array.from({length:20},(_,i)=>i*3));
 for(const sample of after)expect(sample).toMatchObject({videoId:'abcdefghijk',startedAt:123,duration:180,playing:true});
 console.log('TELEMETRY_HTTP_AUDIT '+JSON.stringify({before:before.length,after:after.length,simulatedSeconds:60,lastPosition:after.at(-1).currentTime}));
});

test('measure shared telemetry across one two five and ten tabs',async({context})=>{
 test.setTimeout(120000);
 const pages=[];
 try{
 for(let i=0;i<10;i++){
  const page=await context.newPage();pages.push(page);
  await page.goto('http://127.0.0.1:4173/radio-banned.html');
  await page.addScriptTag({url:'/js/radio-telemetry.js'});
 }
 const results=[];
 for(const n of [1,2,5,10]){
  await pages[0].evaluate(()=>localStorage.removeItem('mennicaRadioTelemetry:v1'));
  let after=0;
  for(let second=0;second<60;second++){
   const counts=await Promise.all(pages.slice(0,n).map(page=>page.evaluate(async second=>{
    let calls=0;
    await reportSharedRadioTelemetry({id:'abcdefghijk',startedAt:123,playing:true,duration:180,currentTime:second,at:100000+second*1000},async()=>{calls++;return {ok:true};});
    return calls;
   },second)));
   after+=counts.reduce((a,b)=>a+b,0);
  }
  expect(after).toBe(20);
  results.push({tabs:n,legacyExpected:60*n,sharedMeasured:after});
 }
 console.log('MULTITAB_TELEMETRY_AUDIT '+JSON.stringify(results));
 }finally{await Promise.all(pages.map(page=>page.close()));}
});
