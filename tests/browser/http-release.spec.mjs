import {test,expect} from '@playwright/test';
test('release HTTP-only profile preserves active presence and reduces anonymous status polling',async({page})=>{
 test.setTimeout(140000);
 const origin='http://127.0.0.1:4173',records=[];
 let active=false,seen=0,sockets=0;
 const live=()=>active&&Date.now()-seen<45000;
 const bodies={
  '/api/admin/status':{isAdmin:false,isDJ:false},'/api/chat':[], '/api/clue/balance':{balance:0,hardBalance:0},
  '/api/clan/roster':[{name:'Fixture',rank:'Recruit'}],'/api/header-announcements':{announcements:{}},'/api/boss-week':{round:null},
  '/api/discord/calendar':{events:[]},'/api/discord/events':{events:[]},'/api/clan/achievements':{achievements:[],drops:[]},
  '/api/wom/activity':[], '/api/wom/name-changes':[], '/api/news':[], '/api/ge-prices':{data:{}}
 };
 await page.routeWebSocket('**/*',ws=>{sockets++;ws.close();});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),method=route.request().method();
  if(u.origin!==origin)return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.continue();
  let body,status=200;
  if(u.pathname==='/api/radio/listeners'&&method==='POST'){
   active=route.request().postDataJSON().enabled===true;seen=active?Date.now():0;
   body={success:true,count:live()?1:0};
  }else if(u.pathname==='/api/radio'&&method==='GET'){
   body={state:null,queue:[],listenerCount:live()?1:0,pairedNick:null,serverNow:Date.now(),clueStandardSkipBalance:0,clueHardSkipBalance:0};
  }else if(method==='GET'&&Object.hasOwn(bodies,u.pathname))body=bodies[u.pathname];
  else{status=503;body={error:'unmodelled isolated endpoint'};}
  records.push({method,path:u.pathname,at:Date.now(),active,live:live(),status});
  return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/');
 await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
 expect(await page.evaluate(()=>({admin:window.OSRS_ADAPTIVE_ADMIN_ENABLED,telemetry:window.OSRS_ADAPTIVE_TELEMETRY_ENABLED,ws:window.OSRS_REALTIME_RADIO_ENABLED===true,global:window.OSRS_GLOBAL_TELEMETRY_ENABLED===true}))).toEqual({admin:true,telemetry:true,ws:false,global:false});
 await page.waitForTimeout(14000);
 await page.locator('#radioPowerBtn').evaluate(el=>el.click());
 await expect.poll(()=>active).toBe(true);
 await expect(page.locator('#radioListenerCount')).toHaveText('1');
 const start=Date.now();
 await page.waitForTimeout(65000);
 const sample=records.filter(r=>r.at>=start);
 const counts={};for(const r of sample){const key=r.method+' '+r.path;counts[key]=(counts[key]||0)+1;}
 expect(counts['GET /api/admin/status']||0).toBeLessThanOrEqual(2);
 expect(counts['GET /api/radio']).toBeGreaterThanOrEqual(18);
 expect(counts['POST /api/radio/listeners']).toBeGreaterThanOrEqual(4);
 expect(sample.filter(r=>r.path==='/api/radio'&&r.active&&!r.live)).toHaveLength(0);
 expect(sockets).toBe(0);
 await expect(page.locator('#radioListenerCount')).toHaveText('1');
 await page.locator('#radioPowerBtn').evaluate(el=>el.click());
 await expect.poll(()=>active).toBe(false);
 await expect(page.locator('#radioListenerCount')).toHaveText('0');
 expect(await page.evaluate(()=>({shared:window.OSRS_SHARED_TELEMETRY_ENABLED,idle:window.OSRS_IDLE_HEARTBEAT_ENABLED}))).toEqual({shared:true,idle:true});
 const idleStart=Date.now();
 await page.waitForTimeout(17000);
 expect(records.filter(r=>r.at>=idleStart&&r.path==='/api/radio/listeners')).toHaveLength(0);
 console.log('HTTP_RELEASE_AUDIT '+JSON.stringify({windowSeconds:65,counts,websockets:sockets}));
});
