import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

test('capture isolated API request attempts', async ({ page }, testInfo) => {
  test.setTimeout(150000);
  const records = [];
  let phase = 'startup';
  let started = Date.now();
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4173' || !url.pathname.startsWith('/api/')) return;
    records.push({ phase, elapsedMs: Date.now() - started, method: request.method(), path: url.pathname });
  });
  // Never send traffic to production or external services.
  // This scenario measures failure-mode request attempts, not successful API traffic.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"isolated audit fixture"}' });
    return route.continue();
  });
  await page.goto('/', { waitUntil: 'load' });
  await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
  await page.waitForTimeout(10000);
  phase = 'steady';
  started = Date.now();
  await page.waitForTimeout(65000);
  const elapsedMs = Date.now() - started;
  phase = 'finished';
  const counts = {};
  for (const r of records.filter(r => r.phase === 'steady')) {
    const key = r.method + ' ' + r.path;
    counts[key] = (counts[key] || 0) + 1;
  }
  const total = Object.values(counts).reduce((a,b) => a+b, 0);
  const report = { scenario: 'isolated HTTP 503 fixture; not production usage', project: testInfo.project.name, elapsedMs, total, requestsPerMinute: total * 60000 / elapsedMs, counts, records };
  const path = testInfo.outputPath('request-audit.json');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(report, null, 2));
  console.log('REQUEST_AUDIT ' + JSON.stringify(report));
  expect(records.length).toBeGreaterThan(0);
});

test('compare combined opt-in HTTP polling and shared realtime', async ({page},info)=>{
 test.setTimeout(220000);
 const origin='http://127.0.0.1:4173';
 let enabled=false,counts={},connections=0;
 await page.routeWebSocket('**/*',ws=>{if(new URL(ws.url()).pathname==='/api/realtime')connections++;else ws.close();});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin)return route.abort();
  if(u.pathname.startsWith('/api/')){
   const key=route.request().method()+' '+u.pathname;counts[key]=(counts[key]||0)+1;
   return route.fulfill({status:503,contentType:'application/json',body:'{"error":"isolated audit fixture"}'});
  }
  return route.continue();
 });
 await page.addInitScript(()=>{if(sessionStorage.getItem('combined-audit')==='true'){
  for(const flag of ['REALTIME_RADIO','REALTIME_CHAT','REALTIME_BOSS_WEEK','REALTIME_ANNOUNCEMENTS','ADAPTIVE_ADMIN','SHARED_HEARTBEAT','ADAPTIVE_TELEMETRY','SHARED_TELEMETRY'])window['OSRS_'+flag+'_ENABLED']=true;
 }});
 await page.route(origin+'/',async route=>{
  if(!enabled)return route.fallback();
  const response=await route.fetch();
  const html=(await response.text()).replace(/<head[^>]*>/i,m=>m+'<script src="/js/realtime-client.js"></script><script src="/js/realtime-polling.js"></script><script src="/js/realtime-shared.js"></script>');
  return route.fulfill({response,body:html});
 });
 async function measure(){await page.waitForTimeout(10000);counts={};const start=Date.now();await page.waitForTimeout(65000);const elapsedMs=Date.now()-start;return {counts:{...counts},elapsedMs,total:Object.values(counts).reduce((a,b)=>a+b,0),connections};}
 await page.goto('/');await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
 const before=await measure();
 enabled=true;await page.evaluate(()=>sessionStorage.setItem('combined-audit','true'));await page.reload();
 await expect.poll(()=>connections).toBeGreaterThan(0);
 const after=await measure();
 expect(after.total).toBeLessThan(before.total);
 const report={scenario:'combined opt-in, HTTP 503 fixture, mocked websocket, no active player',project:info.project.name,before,after,reduction:1-(after.total/after.elapsedMs)/(before.total/before.elapsedMs)};
 const path=info.outputPath('combined-request-audit.json');mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify(report,null,2));console.log('COMBINED_REQUEST_AUDIT '+JSON.stringify(report));
});


// Successful, deterministic empty-site fixture. No production, external
// network, actual YouTube playback or privileged login is involved.
test('full request-reduction profile: successful idle and active presence plus HTTP recovery',async({page},info)=>{
 test.setTimeout(420000);
 const {stagingHtml}=await import('../../scripts/staging-profile.mjs');
 const origin='http://127.0.0.1:4173',records=[],socketRecords=[],sockets=[];
 let profile='off',phase='startup',active=false,accept=true,lastSeen=0;
 const renewals=[],expiredSnapshots=[];
 const live=()=>active&&Date.now()-lastSeen<=45000;
 const renew=transport=>{lastSeen=Date.now();renewals.push({phase,transport,at:lastSeen});};
 const successBodies={
  '/api/admin/status':{isAdmin:false,isDJ:false},
  '/api/chat':[], '/api/clue/balance':{balance:0,hardBalance:0},
  '/api/clan/roster':[{name:'Fixture',rank:'Recruit'}],
  '/api/header-announcements':{announcements:{}},'/api/boss-week':{round:null},
  '/api/discord/calendar':{events:[]},'/api/discord/events':{events:[]},
  '/api/clan/achievements':{achievements:[],drops:[]},
  '/api/wom/activity':[], '/api/wom/name-changes':[], '/api/news':[],
  '/api/ge-prices':{data:{}}
 };
 await page.routeWebSocket('**/*',ws=>{
  const u=new URL(ws.url());
  if(u.pathname!=='/api/realtime'||!accept){ws.close({code:1013});return;}
  const entry={ws,scope:u.searchParams.get('scope')};sockets.push(entry);
  ws.onMessage(raw=>{
   try{
    const m=JSON.parse(String(raw));
    if(m.type==='presence-refresh'&&entry.scope==='radio'){
     const success=live();
     socketRecords.push({phase,type:m.type,success});
     if(success)renew('ws');
     ws.send(JSON.stringify({version:1,type:'presence-ack',requestId:m.requestId,success,count:success?1:0}));
    }
   }catch{}
  });
 });
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),method=route.request().method();
  if(u.origin!==origin)return route.abort();
  if(u.pathname.startsWith('/api/')){
   let body,status=200;
   if(u.pathname==='/api/radio/listeners'&&method==='POST'){
    active=route.request().postDataJSON().enabled===true;
    if(active)renew('http');else lastSeen=0;
    body={success:true,count:live()?1:0};
   }else if(u.pathname==='/api/radio'&&method==='GET'){
    if(active&&!live())expiredSnapshots.push({phase,at:Date.now()});
    body={state:null,queue:[],listenerCount:live()?1:0,pairedNick:null,serverNow:Date.now(),clueStandardSkipBalance:0,clueHardSkipBalance:0};
   }else if(method==='GET'&&Object.hasOwn(successBodies,u.pathname))body=successBodies[u.pathname];
   else{status=503;body={error:'unmodelled isolated endpoint'};}
   records.push({phase,key:method+' '+u.pathname,status});
   return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  }
  if(u.pathname==='/'&&profile!=='off'){
   const response=await route.fetch();
   return route.fulfill({response,body:stagingHtml(await response.text(),profile)});
  }
  return route.continue();
 });
 async function measure(label,duration){
  phase=label;const start=Date.now(),initialSeen=lastSeen,wasActive=active;await page.waitForTimeout(duration);
  const elapsedMs=Date.now()-start;phase='transition';
  const counts={},unmodelled=[];
  for(const r of records.filter(r=>r.phase===label)){counts[r.key]=(counts[r.key]||0)+1;if(r.status!==200)unmodelled.push(r.key);}
  const times=renewals.filter(r=>r.phase===label).map(r=>r.at);
  const boundaries=wasActive?[initialSeen,...times,Date.now()]:[];
  const maxRenewalGapMs=boundaries.length?Math.max(...boundaries.slice(1).map((v,i)=>v-boundaries[i])):null;
  const result={elapsedMs,counts,total:Object.values(counts).reduce((a,b)=>a+b,0),wsRenewals:socketRecords.filter(r=>r.phase===label&&r.success).length,failedWS:socketRecords.filter(r=>r.phase===label&&!r.success).length,maxRenewalGapMs,expiredSnapshots:expiredSnapshots.filter(r=>r.phase===label).length,unmodelled};
  console.log('FULL_PROFILE_PHASE '+JSON.stringify({project:info.project.name,label,...result}));return result;
 }
 async function toggleActive(){
  await page.locator('#radioPowerBtn').evaluate(el=>el.click());
  await expect.poll(()=>active).toBe(true);
  await expect(page.locator('#radioListenerCount')).toHaveText('1');
 }
 await page.goto('/');await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
 await page.waitForTimeout(10000);
 const beforeIdle=await measure('before-idle',65000);
 await toggleActive();
 const beforeActive=await measure('before-active',65000);
 // Reset mock session explicitly before navigation; old pagehide also disables.
 await page.locator('#radioPowerBtn').evaluate(el=>el.click());
 await expect.poll(()=>active).toBe(false);
 profile='request-reduction';await page.reload();
 await expect.poll(()=>sockets.some(s=>s.scope==='radio')).toBe(true);
 await page.waitForTimeout(2000);
 for(const s of sockets.filter(s=>s.scope==='radio'))s.ws.send(JSON.stringify({version:1,type:'presence-ready'}));
 await expect(page.locator('#radioListenerCount')).toHaveText('0');
 await page.waitForTimeout(8000);
 const afterIdle=await measure('after-idle',65000);
 await toggleActive();
 const afterActive=await measure('after-active',65000);
 expect(beforeIdle.counts['POST /api/radio/listeners']).toBeGreaterThanOrEqual(4);
 expect(afterIdle.total).toBeLessThan(beforeIdle.total);
 expect(afterIdle.counts['POST /api/radio/listeners']||0).toBeLessThan(beforeIdle.counts['POST /api/radio/listeners']);
 expect(beforeActive.counts['POST /api/radio/listeners']).toBeGreaterThanOrEqual(4);
 expect(afterActive.wsRenewals).toBeGreaterThanOrEqual(2);
 expect(afterActive.counts['POST /api/radio/listeners']||0).toBe(0);
 for(const sample of [beforeActive,afterActive]){expect(sample.maxRenewalGapMs).toBeLessThan(45000);expect(sample.expiredSnapshots).toBe(0);expect(sample.failedWS).toBe(0);}
 // Disconnect all transports and require the legacy HTTP heartbeat again.
 accept=false;for(const s of sockets)s.ws.close({code:1012});
 const fallback=await measure('fallback',40000);
 expect(fallback.counts['POST /api/radio/listeners']).toBeGreaterThanOrEqual(1);
 expect(fallback.maxRenewalGapMs).toBeLessThan(45000);expect(fallback.expiredSnapshots).toBe(0);
 await expect(page.locator('#radioListenerCount')).toHaveText('1');
 const report={scenario:'successful isolated empty-site fixture; active presence without player; external network blocked',project:info.project.name,beforeIdle,afterIdle,beforeActive,afterActive,fallback,scopedConnections:sockets.filter(s=>s.scope==='radio').length};
 const path=info.outputPath('full-profile-request-audit.json');mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify(report,null,2));console.log('FULL_PROFILE_REQUEST_AUDIT '+JSON.stringify(report));
});
