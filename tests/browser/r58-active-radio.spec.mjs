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
