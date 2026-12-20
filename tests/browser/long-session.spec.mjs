import {test,expect} from '@playwright/test';
import {stagingHtml} from '../../scripts/staging-profile.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';

// Real-time isolated 16 minutes: cross the 15 minute WOM interval with margin.
// One profile per CI job, not two sequential 16-minute windows.
test('long website session with slow modules and listener transitions',async({page},info)=>{
 test.setTimeout(1100000);
 const profile=process.env.LONG_PROFILE;
 expect(['off','request-reduction']).toContain(profile);
 const origin='http://127.0.0.1:4173',records=[],socketRecords=[],renewals=[],expiries=[],sockets=[];
 let enabled=false,lastSeen=0,phase='startup',started=0,activeEnd=0;
 const live=()=>enabled&&Date.now()-lastSeen<=45000;
 const renew=transport=>{lastSeen=Date.now();renewals.push({phase,transport,at:lastSeen});};
 const fixtures={
  '/api/admin/status':{isAdmin:false,isDJ:false},
  '/api/chat':[], '/api/clue/balance':{balance:0,hardBalance:0},
  '/api/clan/roster':[{name:'Fixture',rank:'Recruit'}],
  '/api/header-announcements':{announcements:{}},'/api/boss-week':{round:null},
  '/api/discord/calendar':{events:[]},'/api/discord/events':{events:[]},
  '/api/clan/achievements':{achievements:[],drops:[]},
  '/api/wom/activity':[], '/api/wom/name-changes':[], '/api/news':[],
  '/api/ge-prices':{data:{}}
 };
 const externalAttempts=[];
 await page.routeWebSocket('**/*',ws=>{
  const u=new URL(ws.url());
  if(u.origin!=='ws://127.0.0.1:4173'||u.pathname!=='/api/realtime'){ws.close({code:1013});return;}
  const entry={ws,scope:u.searchParams.get('scope')};sockets.push(entry);
  ws.onMessage(raw=>{
   try{
    const m=JSON.parse(String(raw));
    if(m.type!=='presence-refresh'||entry.scope!=='radio')return;
    const success=live();socketRecords.push({phase,success,at:Date.now()});
    if(success)renew('ws');else expiries.push({phase,source:'ws',at:Date.now()});
    ws.send(JSON.stringify({version:1,type:'presence-ack',requestId:m.requestId,success,count:success?1:0}));
   }catch{}
  });
 });
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),method=route.request().method();
  if(u.origin!==origin){
   if(['fetch','xhr'].includes(route.request().resourceType()))externalAttempts.push({phase,host:u.host});
   return route.abort();
  }
  if(u.pathname.startsWith('/api/')){
   let body,status=200;
   if(u.pathname==='/api/radio/listeners'&&method==='POST'){
    enabled=route.request().postDataJSON().enabled===true;
    if(enabled)renew('http');else lastSeen=0;
    body={success:true,count:live()?1:0};
   }else if(u.pathname==='/api/radio'&&method==='GET'){
    if(enabled&&!live())expiries.push({phase,source:'snapshot',at:Date.now()});
    body={state:null,queue:[],listenerCount:live()?1:0,pairedNick:null,serverNow:Date.now(),clueStandardSkipBalance:0,clueHardSkipBalance:0};
   }else if(method==='GET'&&Object.hasOwn(fixtures,u.pathname))body=fixtures[u.pathname];
   else{status=503;body={error:'unmodelled isolated endpoint'};}
   records.push({phase,key:method+' '+u.pathname,status,at:Date.now()});
   return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  }
  if(u.pathname==='/'&&profile!=='off'){
   const response=await route.fetch();
   return route.fulfill({response,body:stagingHtml(await response.text(),profile)});
  }
  return route.continue();
 });
 function summary(items){
  const counts={},unmodelled=[];
  for(const r of items){counts[r.key]=(counts[r.key]||0)+1;if(r.status!==200)unmodelled.push(r.key);}
  return {counts,total:items.length,unmodelled};
 }
 async function waitTo(ms){const remaining=started+ms-Date.now();if(remaining>0)await page.waitForTimeout(remaining);}
 async function toggle(wanted){
  await page.locator('#radioPowerBtn').evaluate(el=>el.click());
  await expect.poll(()=>enabled).toBe(wanted);
  await expect(page.locator('#radioListenerCount')).toHaveText(wanted?'1':'0');
 }
 const path=info.outputPath('long-session-audit.json');mkdirSync(dirname(path),{recursive:true});
 function report(){
  const stages=Object.fromEntries(['startup','idle-before','active','idle-after','manual'].map(p=>[p,summary(records.filter(r=>r.phase===p))]));
  const times=renewals.filter(r=>r.phase==='active').map(r=>r.at);
  const boundaries=activeEnd&&times.length?[...times,activeEnd]:times;
  const gap=boundaries.length>1?Math.max(...boundaries.slice(1).map((t,i)=>t-boundaries[i])):null;
  return {profile,project:info.project.name,elapsedMs:started?Date.now()-started:0,stages,total:summary(records.filter(r=>r.phase!=='startup')),wsRenewals:socketRecords.filter(r=>r.success).length,failedWs:socketRecords.filter(r=>!r.success).length,scopedConnections:sockets.filter(s=>s.scope==='radio').length,maxActiveRenewalGapMs:gap,expiries,externalAttempts,records,renewals};
 }
 try{
  await page.goto('/');await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
  if(profile==='request-reduction'){
   await expect.poll(()=>sockets.some(s=>s.scope==='radio')).toBe(true);
   await page.waitForTimeout(2000);
   for(const s of sockets.filter(s=>s.scope==='radio'))s.ws.send(JSON.stringify({version:1,type:'presence-ready'}));
  }
  await expect(page.locator('#radioListenerCount')).toHaveText('0');
  started=Date.now();phase='idle-before';
  await waitTo(120000);
  phase='active';await toggle(true);
  await waitTo(420000);
  expect(live()).toBe(true);activeEnd=Date.now();
  phase='idle-after';await toggle(false);
  await waitTo(600000);
  phase='manual';
  for(const [selector,endpoint] of [['#clanAchievementsRefresh','GET /api/clan/achievements'],['#discordEventBoardRefresh','GET /api/discord/events']]){
   const before=records.filter(r=>r.phase==='manual'&&r.key===endpoint).length;
   await expect(page.locator(selector)).toBeEnabled();
   await page.locator(selector).evaluate(el=>el.click());
   await expect.poll(()=>records.filter(r=>r.phase==='manual'&&r.key===endpoint).length).toBeGreaterThan(before);
  }
  phase='idle-after';
  await waitTo(960000);
  const result=report(),steady=result.total.counts;
  for(const endpoint of ['/api/boss-week','/api/header-announcements','/api/discord/events'])expect(steady['GET '+endpoint]||0,endpoint).toBeGreaterThanOrEqual(3);
  for(const endpoint of ['/api/discord/calendar','/api/wom/activity','/api/wom/name-changes'])expect(steady['GET '+endpoint]||0,endpoint).toBeGreaterThanOrEqual(1);
  expect(result.maxActiveRenewalGapMs).not.toBeNull();
  expect(result.maxActiveRenewalGapMs).toBeLessThan(45000);
  expect(result.expiries).toEqual([]);
  expect(result.failedWs).toBe(0);
  expect(result.total.unmodelled).toEqual([]);
  if(profile==='request-reduction'){
   expect(result.wsRenewals).toBeGreaterThanOrEqual(9);
   // One explicit HTTP enable; all active periodic renewals use WS.
   expect(result.stages.active.counts['POST /api/radio/listeners']).toBe(1);
  }else expect(result.stages.active.counts['POST /api/radio/listeners']).toBeGreaterThanOrEqual(19);
 }finally{
  const result=report();writeFileSync(path,JSON.stringify(result,null,2));
  const {records:raw,renewals:rawRenewals,externalAttempts:external,...summaryOnly}=result;
  console.log('LONG_SESSION_AUDIT '+JSON.stringify({...summaryOnly,externalAttempts:external.length}));
 }
});
