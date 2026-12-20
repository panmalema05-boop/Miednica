import {test,expect} from '@playwright/test';
test('actual built profile preserves earlier flags and falls back when socket unavailable',async({page})=>{
 const profile=process.env.REALTIME_RELEASE_PROFILE;
 const active=profile==='radio-chat'||profile==='radio-presence';
 let sockets=0,radio=0;
 await page.routeWebSocket('**/*',ws=>{sockets++;ws.close({code:1013});});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='http://127.0.0.1:4173')return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.continue();
  if(u.pathname==='/api/radio')radio++;
  return route.fulfill({status:503,contentType:'application/json',body:'{"error":"isolated fixture"}'});
 });
 await page.goto('/');
 await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
 const flags=await page.evaluate(()=>({
  radio:window.OSRS_REALTIME_RADIO_ENABLED===true,chat:window.OSRS_REALTIME_CHAT_ENABLED===true,
  admin:window.OSRS_ADAPTIVE_ADMIN_ENABLED===true,telemetry:window.OSRS_ADAPTIVE_TELEMETRY_ENABLED===true,
  shared:window.OSRS_SHARED_TELEMETRY_ENABLED===true,idle:window.OSRS_IDLE_HEARTBEAT_ENABLED===true,
  presence:window.OSRS_PRESENCE_WS_ENABLED===true,global:window.OSRS_GLOBAL_TELEMETRY_ENABLED===true
 }));
 expect(flags).toEqual({radio:active,chat:active,admin:true,telemetry:true,shared:true,idle:true,presence:profile==='radio-presence',global:false});
 if(active)await expect.poll(()=>sockets).toBeGreaterThan(0);
 await expect.poll(()=>radio,{timeout:15000}).toBeGreaterThanOrEqual(2);
 if(!active)expect(sockets).toBe(0);
});
