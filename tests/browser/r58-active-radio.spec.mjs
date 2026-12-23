import {test,expect} from '@playwright/test';
test('R58 real browser fetch cadence with simulated playing player and negotiated lease',async({page})=>{
 test.setTimeout(90000);
 const requests=[];
 await page.route('**/api/radio/plugin/track-progress',async route=>{
  requests.push(route.request().postDataJSON());
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({reporter:true,leaseMs:22000})});
 });
 await page.goto('/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-telemetry.js'});
 await page.evaluate(async()=>{
  window.OSRS_ADAPTIVE_TELEMETRY_ENABLED=true;
  window.OSRS_TELEMETRY_FIVE_SECONDS_ENABLED=true;
  window.OSRS_GLOBAL_TELEMETRY_ENABLED=true;
  let now=100000,pos=0;
  Date.now=()=>now;
  const player={getVideoData:()=>({video_id:'abcdefghijk'}),getDuration:()=>180,getCurrentTime:()=>pos,getPlayerState:()=>1};
  let pending;
  const opts={player,reporterId:'r58-browser-client',track:{video_id:'abcdefghijk',started_at:123},playingState:()=>1,send:(url,init)=>pending=fetch(url,init)};
  for(let i=0;i<60;i++){
   now=100000+i*1000;pos=i;pending=null;
   OSRS_RADIO_TELEMETRY.report(opts);
   if(pending)await pending;
   await new Promise(resolve=>setTimeout(resolve,10));
  }
 });
 console.log('R58_BROWSER_TELEMETRY '+JSON.stringify({count:requests.length,positions:requests.map(x=>x.currentTime)}));
 expect(requests.map(x=>x.currentTime)).toEqual([0,15,30,45]);
});

test('R58 browser track transitions and pause bypass stable cadence',async({page})=>{
 const requests=[];
 await page.route('**/api/radio/plugin/track-progress',async route=>{
  requests.push(route.request().postDataJSON());
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({reporter:true,leaseMs:22000})});
 });
 await page.goto('/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-telemetry.js'});
 await page.evaluate(async()=>{
  Object.assign(window,{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true});
  let now=100000,pos=0,playing=true,pending;
  Date.now=()=>now;
  const track={video_id:'abcdefghijk',started_at:123};
  const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>180,getCurrentTime:()=>pos,getPlayerState:()=>playing?1:2};
  const opts={player,reporterId:'r58-browser-client',track,playingState:()=>1,send:(url,init)=>pending=fetch(url,init)};
  for(let i=0;i<60;i++){
   now=100000+i*1000;pos=i;pending=null;
   if(i===20)playing=false;
   if(i===21)playing=true;
   if(i===40)track.started_at=456;
   if(i>=40)pos=i-40;
   OSRS_RADIO_TELEMETRY.report(opts);
   if(pending)await pending;
   await new Promise(resolve=>setTimeout(resolve,10));
  }
 });
 console.log('R58_BROWSER_TRANSITIONS '+JSON.stringify(requests));
 expect(requests.some(x=>x.playing===false)).toBe(true);
 expect(requests.some(x=>x.startedAt===456&&x.currentTime===0)).toBe(true);
 expect(requests.length).toBeLessThanOrEqual(8);
});

test('R58 shared established owner suppresses redundant HTTP in five real tabs',async({context})=>{
 test.setTimeout(120000);
 const pages=[],requests=[];
 await context.route('**/api/radio/plugin/track-progress',async route=>{
  requests.push(route.request().postDataJSON());
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({reporter:true,leaseMs:22000})});
 });
 try{
  for(let i=0;i<5;i++){
   const page=await context.newPage();pages.push(page);
   await page.goto('/radio-banned.html');
   await page.addScriptTag({url:'/js/radio-telemetry.js'});
  }
  await pages[0].evaluate(()=>localStorage.removeItem('mennicaRadioTelemetry:v1'));
  const sample=(page,second,owner)=>page.evaluate(async({second,owner})=>{
   const at=100000+second*1000;Date.now=()=>at;
   await reportSharedRadioTelemetry({id:'abcdefghijk',startedAt:123,playing:true,duration:180,currentTime:second,at,leased:true,ownsTrack:owner},()=>fetch('/api/radio/plugin/track-progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentTime:second})}));
  },{second,owner});
  for(let i=0;i<60;i++){
   if(i%15===0)await sample(pages[0],i,true);
   await Promise.all(pages.slice(1).map(page=>sample(page,i,false)));
  }
  console.log('R58_BROWSER_MULTITAB '+JSON.stringify({tabs:5,count:requests.length}));
  expect(requests.map(x=>x.currentTime)).toEqual([0,15,30,45]);
 }finally{await Promise.all(pages.map(page=>page.close()));}
});
