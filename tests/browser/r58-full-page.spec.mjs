import {test,expect} from '@playwright/test';
for(const healthy of [false,true,'recovery'])test('R58 full page active playback endpoint inventory '+(healthy==='recovery'?'WS loss and recovery':healthy?'healthy WS':'HTTP fallback'),async({page})=>{
 test.setTimeout(healthy==='recovery'?240000:120000);
 const origin='http://127.0.0.1:4173',counts={},buckets={},track={video_id:'abcdefghijk',started_at:Date.now(),title:'Fixture',duration:600};
 let measuring=false,measurementStart=0,allowSocket=true;const sockets=new Set();
 await page.routeWebSocket('**/*',ws=>{
  if(!healthy||!allowSocket||new URL(ws.url()).pathname!=='/api/realtime'){ws.close({code:1013});return;}
  sockets.add(ws);ws.onClose(()=>sockets.delete(ws));
  setTimeout(()=>{ws.send(JSON.stringify({version:1,type:'presence-ready',alarmSupported:true}));ws.send(JSON.stringify({version:1,type:'auth-status-ready'}));},100);
  ws.onMessage(raw=>{try{const m=JSON.parse(raw);if(m.type==='presence-refresh')ws.send(JSON.stringify({version:1,type:'presence-ack',requestId:m.requestId,success:true,count:1}));}catch{}});
 });
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin)return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.continue();
  if(measuring){const key=route.request().method()+' '+u.pathname;counts[key]=(counts[key]||0)+1;const bucket=Math.floor((Date.now()-measurementStart)/5000);buckets[bucket]=(buckets[bucket]||0)+1;}
  let body={},status=200;
  if(u.pathname==='/api/radio')body={state:track,queue:[],listenerCount:1,serverNow:Date.now()};
  else if(u.pathname==='/api/radio/plugin/track-progress')body={reporter:true,leaseMs:22000};
  else if(u.pathname==='/api/radio/listeners')body={success:true,count:1};
  else if(u.pathname==='/api/chat')body=[];
  else if(u.pathname==='/api/admin/status')body={isAdmin:false,isDJ:false};
  else if(u.pathname==='/api/clue/balance')body={balance:0,hardBalance:0};
  else{status=503;body={error:'isolated fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/?radioDiagnostics=1');
 await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
 await page.evaluate(()=>{
  window.YT={PlayerState:{PLAYING:1,PAUSED:2,ENDED:0,BUFFERING:3,CUED:5,UNSTARTED:-1},Player:class{
   constructor(id,opts){this.id='';this.pos=0;this.started=Date.now();this.ps=-1;setTimeout(()=>opts.events.onReady(),0);}
   setVolume(){} stopVideo(){this.ps=-1;} clearVideo(){this.id='';} getVideoData(){return {video_id:this.id};}
   getDuration(){return 600;} getCurrentTime(){return this.pos+(Date.now()-this.started)/1000;}
   getPlayerState(){return this.ps;} loadVideoById(o){this.id=o.videoId;this.pos=o.startSeconds||0;this.started=Date.now();this.ps=1;window.r58Playing=true;}
   playVideo(){this.ps=1;} pauseVideo(){this.ps=2;} seekTo(p){this.pos=p;this.started=Date.now();}
  }};
  window.onYouTubeIframeAPIReady();
 });
 await page.locator('#radioPowerBtn').evaluate(el=>el.click());
 await expect.poll(()=>page.evaluate(()=>window.r58Playing===true)).toBe(true);
 await page.waitForTimeout(5000);
 measurementStart=Date.now();measuring=true;
 if(healthy==='recovery'){
  await page.waitForTimeout(20000);allowSocket=false;
  for(const ws of sockets)ws.close({code:1013});
  await page.waitForTimeout(20000);allowSocket=true;
  await page.waitForTimeout(100000);measuring=false;
  console.log('R59_RECOVERY '+JSON.stringify({counts,buckets}));
  expect(counts['GET /api/radio']).toBeGreaterThan(2);
  expect(counts['POST /api/radio/plugin/track-progress']).toBeGreaterThanOrEqual(8);
  expect(counts['POST /api/radio/plugin/track-progress']).toBeLessThanOrEqual(12);
  return;
 }
 await page.waitForTimeout(60000);measuring=false;
 console.log((healthy?'R58_FULL_PAGE_HEALTHY ':'R58_FULL_PAGE_FALLBACK ')+JSON.stringify(counts));
 console.log('R58_FIVE_SECOND_PEAK '+JSON.stringify({healthy,buckets,peak:Math.max(0,...Object.values(buckets))}));
 expect(counts['POST /api/radio/plugin/track-progress']).toBeGreaterThanOrEqual(3);
 expect(counts['POST /api/radio/plugin/track-progress']).toBeLessThanOrEqual(5);
 if(healthy){expect(Object.values(counts).reduce((a,b)=>a+b,0)).toBeLessThanOrEqual(10);expect(counts['GET /api/radio']||0).toBeLessThanOrEqual(2);expect(counts['GET /api/chat']||0).toBeLessThanOrEqual(1);}else expect(counts['GET /api/radio']).toBeGreaterThan(0);
});
