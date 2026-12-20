import {test,expect} from '@playwright/test';
import {writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
test('radio full page HTTP versus realtime, invalidation and recovery',async({page},info)=>{
 test.setTimeout(150000);
 let enabled=false, count=0, sockets=[], accept=true;
 const origin='http://127.0.0.1:4173';
 await page.routeWebSocket('**/*',ws=>{
   if(new URL(ws.url()).pathname!=='/api/realtime'||!accept){ws.close({code:1013});return;}
   sockets.push(ws);
 });
 await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==origin)return route.abort();
   if(u.pathname.startsWith('/api/')){
     if(u.pathname==='/api/radio')count++;
     return route.fulfill({status:503,contentType:'application/json',body:'{"error":"isolated fixture"}'});
   }
   if(u.pathname==='/'&&enabled){
     const response=await route.fetch();
     const html=(await response.text()).replace('<script src="/js/radio.js"></script>', '<script>window.OSRS_REALTIME_RADIO_ENABLED=true;</script><script src="/js/realtime-client.js"></script><script src="/js/realtime-polling.js"></script><script src="/js/radio.js"></script>');
     return route.fulfill({response,body:html});
   }
   return route.continue();
 });
 async function measure(){count=0;const start=Date.now();await page.waitForTimeout(32000);return {count,elapsedMs:Date.now()-start};}
 await page.goto('/');await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);await page.waitForTimeout(5000);
 const before=await measure();
 enabled=true;await page.reload();await expect.poll(()=>sockets.length).toBeGreaterThan(0);await page.waitForTimeout(5000);
 const after=await measure();
 expect(before.count).toBeGreaterThanOrEqual(9);expect(after.count).toBeLessThan(before.count);
 let previous=count;
 sockets.at(-1).send(JSON.stringify({version:1,type:'invalidate',topic:'radio'}));
 await expect.poll(()=>count,{timeout:5000}).toBeGreaterThan(previous);
 accept=false;sockets.at(-1).close({code:1012});
 await page.waitForTimeout(1000);previous=count;
 await expect.poll(()=>count,{timeout:12000}).toBeGreaterThanOrEqual(previous+2);
 accept=true;const old=sockets.length;
 await expect.poll(()=>sockets.length,{timeout:35000}).toBeGreaterThan(old);
 const report={scenario:'full page, isolated HTTP 503 and mocked websocket transport',project:info.project.name,before,after,reduction:1-(after.count/after.elapsedMs)/(before.count/before.elapsedMs),invalidation:true,fallback:true,reconnect:true};
 const path=info.outputPath('radio-realtime-integration.json');mkdirSync(dirname(path),{recursive:true});writeFileSync(path,JSON.stringify(report,null,2));console.log('RADIO_REALTIME_INTEGRATION '+JSON.stringify(report));
});
