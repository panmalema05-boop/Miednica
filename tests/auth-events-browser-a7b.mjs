// Isolated real-browser smoke of the two production JS modules; no live endpoints.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const scripts=['admin-status','realtime-client'].map(name=>readFileSync(new URL('../public/js/'+name+'.js',import.meta.url),'utf8'));
const html='<html><head></head><body><script>'+scripts.join('\n')+'\n'+`
window.state=null;
window.poller=OSRS_ADMIN_STATUS.createEventPoller({refresh:async()=>{
 const r=await OSRS_ADMIN_STATUS.fetchStatus({fresh:true});
 const d=await r.json();window.state=d;
 return {ok:r.ok,privileged:d.isDJ,expiresIn:Number(r.headers.get('X-Mennica-Auth-Expires-In'))};
}});
window.client=OSRS_REALTIME.createClient({onAuthAvailability:v=>poller.setAvailable(v),onAuthInvalidate:()=>poller.invalidate()});
poller.start();client.start();
`+'</script></body></html>';
const server=createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const context=await browser.newContext(),a=await context.newPage(),b=await context.newPage();
 const origin='http://127.0.0.1:'+server.address().port;
 const counts=[0,0],roles=[false,true],sockets=[];
 for(const [i,page] of [a,b].entries()){
  await page.addInitScript(()=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>false}));
  await page.clock.install();
  await page.route('**/api/admin/status',async route=>{
   counts[i]++;await route.fulfill({json:{isAdmin:false,isDJ:roles[i]},headers:{'X-Mennica-Auth-Expires-In':roles[i]?'3600000':'0','Cache-Control':'no-store'}});
  });
  await page.routeWebSocket('**/api/realtime',ws=>{sockets[i]=ws;ws.send(JSON.stringify({version:1,type:'auth-status-ready'}));});
  await page.goto(origin);await page.waitForFunction(()=>window.state!==null);
 }
 await a.waitForTimeout(300);
 assert.deepEqual(await a.evaluate(()=>window.state),{isAdmin:false,isDJ:false});
 assert.deepEqual(await b.evaluate(()=>window.state),{isAdmin:false,isDJ:true});
 const old=[...counts];await a.clock.fastForward(65000);await b.clock.fastForward(65000);
 await a.waitForTimeout(200);assert.deepEqual(counts,old);
 roles[1]=false;sockets[1].send(JSON.stringify({version:1,type:'auth-status-invalidated'}));
 await b.waitForFunction(()=>window.state?.isDJ===false);assert.equal(counts[1],old[1]+1);
 const first=counts[0];await b.evaluate(()=>window.poller.sessionChanged());
 await a.waitForFunction(()=>window.state?.isDJ===false);for(let i=0;i<30&&counts[0]===first;i++)await a.waitForTimeout(50);
 assert.equal(counts[0],first+1);console.log('A7B_BROWSER_SMOKE passed: real Chromium, two tabs, native BroadcastChannel, zero periodic HTTP, generic WS revocation.');
 await context.close();
}finally{await browser?.close();await new Promise(r=>server.close(r))}
