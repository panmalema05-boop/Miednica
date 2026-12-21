// Local only: actual browser clock, native BroadcastChannel/Web Locks, no production URLs.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const scripts=['realtime-polling','realtime-shared'].map(name=>readFileSync(new URL('../public/js/'+name+'.js',import.meta.url),'utf8'));
const html='<html><head></head><body><script>window.OSRS_A8_REQUEST_REDUCTION_ENABLED=true;\n'+scripts.join('\n')+'\nwindow.readers=[OSRS_PUBLIC_DISCORD.createReader("announcements"),OSRS_PUBLIC_DISCORD.createReader("boss")];window.poll=OSRS_REALTIME_POLLING.create({refresh:async()=>{const r=await fetch("/test-poll");return r.ok;},healthyMs:60000,fallbackMs:3000,retryOnError:true});</script></body></html>';
const counts={poll:0,announcements:0,boss:0};let fail=false;
const server=createServer((req,res)=>{
 if(req.url==='/test-poll'){counts.poll++;res.writeHead(fail?503:200);return res.end();}
 if(req.url==='/api/header-announcements'||req.url==='/api/boss-week'){
  if(req.headers.cookie){res.writeHead(400);return res.end('cookies not permitted');}
  const key=req.url.includes('announcements')?'announcements':'boss';counts[key]++;
  setTimeout(()=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(key==='boss'?{round:null}:{announcements:{left:'L',dragon:'D',rune:'R'}}));},150);return;
 }
 res.writeHead(200,{'Content-Type':'text/html'});res.end(html);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext(),a=await ctx.newPage(),b=await ctx.newPage();
 const origin='http://127.0.0.1:'+server.address().port;
 await ctx.addCookies([{name:'testPrivate',value:'not-shared',url:origin}]);
 await Promise.all([a.goto(origin),b.goto(origin)]);
 const results=await Promise.all([a,b].map(p=>p.evaluate(()=>Promise.all(readers.map(r=>r.read())))));
 assert.deepEqual(results[0],results[1]);assert.equal(counts.announcements,1);assert.equal(counts.boss,1);
 await a.clock.install();await a.evaluate(()=>{poll.start();poll.setAvailable(true);});
 for(let i=0;i<30&&counts.poll===0;i++)await a.waitForTimeout(20);
 await a.waitForTimeout(100);assert.equal(counts.poll,1);
 await a.clock.fastForward(59000);await a.waitForTimeout(50);assert.equal(counts.poll,1);
 await a.clock.fastForward(1000);await a.waitForTimeout(100);assert.equal(counts.poll,2);
 fail=true;await a.evaluate(()=>poll.invalidate());await a.waitForTimeout(100);assert.equal(counts.poll,3);
 await a.clock.fastForward(3000);await a.waitForTimeout(100);assert.equal(counts.poll,4);
 await a.evaluate(()=>poll.stop());
 await ctx.close();console.log('A8B_BROWSER_SMOKE passed: two real tabs, public-only reads, no cookies, scheduler deadline and failed-read fallback.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
