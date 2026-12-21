import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {sha256, isDJ, isAdmin} from '../src/auth.mjs';
import {handleRadioAdminStatus} from '../src/routes/radio-admin-status.mjs';
import {handleSessions} from '../src/routes/sessions.mjs';
import {RealtimeHub} from '../src/realtime/hub.mjs';
import {notifyAuthStatus} from '../src/realtime/adapter.mjs';
import {stagingHtml} from '../scripts/staging-profile.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const statusSource=read('public/js/admin-status.js'),clientSource=read('public/js/realtime-client.js');
async function database(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);CREATE TABLE dj_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER)');
 const expiry=Date.now()+3600000;
 db.prepare('INSERT INTO admin_sessions VALUES(?,?)').run(await sha256('admin-test'),expiry);
 db.prepare('INSERT INTO dj_sessions VALUES(?,?)').run(await sha256('dj-test'),expiry);
 let sql=0;
 const DB={prepare(q){let args=[];const stmt=()=>{sql++;return db.prepare(q)};return {bind(...v){args=v;return this;},first:async()=>stmt().get(...args)||null,run:async()=>({meta:{changes:Number(stmt().run(...args).changes)}})}}};
 const env={DB,CHAT_ADMIN_READ_OPTIMIZED:'true',AUTH_STATUS_EVENTS_ENABLED:'true',REALTIME_ENABLED:'true'};
 const status=async(cookie='',on=true)=>{const u=new URL('https://example.test/api/admin/status');return handleRadioAdminStatus(new Request(u,{headers:{Cookie:cookie}}),{...env,AUTH_STATUS_EVENTS_ENABLED:String(on)},u)};
 return {db,env,status,sql:()=>sql};
}
const admin='__Host-admin_session=admin-test',dj='__Host-dj_session=dj-test';
test('status contract, private deadline and expiry are live; no extra SQL or credentials in body',async t=>{
 const f=await database(t);
 let n=f.sql();const first=await f.status(admin+'; '+dj);
 assert.deepEqual(await first.json(),{isAdmin:true,isDJ:true});assert.equal(f.sql()-n,1);
 assert.ok(Number(first.headers.get('X-Mennica-Auth-Expires-In'))>0);assert.equal(first.headers.get('Cache-Control'),'no-store');assert.equal(first.headers.get('Vary'),'Cookie');
 const legacy=await f.status(dj,false);assert.equal(legacy.headers.get('X-Mennica-Auth-Expires-In'),null);assert.deepEqual(await legacy.json(),{isAdmin:false,isDJ:true});
 f.db.exec('UPDATE admin_sessions SET expires_at=0');assert.deepEqual(await (await f.status(admin+'; '+dj)).json(),{isAdmin:false,isDJ:true});
 f.db.exec('DELETE FROM dj_sessions');const revoked=await f.status(dj);assert.deepEqual(await revoked.json(),{isAdmin:false,isDJ:false});assert.equal(revoked.headers.get('X-Mennica-Auth-Expires-In'),'0');
 assert.equal(await isDJ(new Request('https://example.test',{headers:{Cookie:dj}}),f.env),false);
 assert.equal(await isAdmin(new Request('https://example.test',{headers:{Cookie:admin}}),f.env),false);
 n=f.sql();await f.status();assert.equal(f.sql(),n);
});
test('revocation publication is generic, only successful logout publishes, disabled rollback and spoofed WS rejected',async t=>{
 const f=await database(t),messages=[],closed=[],pending=[];
 const sock={send(x){messages.push(JSON.parse(x));},close(...x){closed.push(x);}};
 const hub=new RealtimeHub({getWebSockets:()=>[sock]},f.env);
 f.env.REALTIME_HUB={idFromName:()=>1,get:()=>hub};const ctx={waitUntil(p){pending.push(p);}};
 const u=new URL('https://example.test/api/dj/logout');
 const call=(cookie)=>handleSessions(new Request(u,{method:'POST',headers:{Cookie:cookie}}),f.env,u,ctx);
 assert.equal((await call('')).status,200);assert.equal(pending.length,0);
 assert.equal((await call(dj)).status,200);await Promise.all(pending);assert.deepEqual(messages,[{version:1,type:'auth-status-invalidated'}]);
 assert.equal((await call(dj)).status,200);assert.equal(pending.length,1);
 await hub.webSocketMessage(sock,JSON.stringify(messages[0]));assert.equal(closed[0][0],1008);assert.equal(messages.length,1);
 f.env.AUTH_STATUS_EVENTS_ENABLED='false';assert.equal(await notifyAuthStatus(f.env),false);assert.equal(hub.publishAuthStatus(),0);
});
function schedulerFixture({refresh,hidden=false,bc=true,bus=new Set()}={}){
 let time=0,id=0,calls=0;
 const timers=new Map(),listeners=new Set();
 const doc={hidden,addEventListener(_,fn){listeners.add(fn)},removeEventListener(_,fn){listeners.delete(fn)}};
 class BC{constructor(){bus.add(this)}postMessage(data){for(const x of bus)if(x!==this)x.onmessage?.({data})}close(){bus.delete(this)}}
 const window={document:doc,...(bc?{BroadcastChannel:BC}:{}),setTimeout(fn,delay){timers.set(++id,{fn,at:time+delay});return id;},clearTimeout(i){timers.delete(i)}};
 vm.runInNewContext(statusSource,{window,Date:{now:()=>time}});
 const poller=window.OSRS_ADMIN_STATUS.createEventPoller({refresh:async()=>{calls++;return refresh?refresh():{ok:true,privileged:false,expiresIn:0};}});
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
 async function advance(ms){await flush();const end=time+ms;while(true){const next=[...timers].filter(([,x])=>x.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;time=next[1].at;timers.delete(next[0]);next[1].fn();await flush();}time=end;await flush()}
 return {poller,advance,flush,calls:()=>calls,timers,visibility(v){doc.hidden=v;for(const f of listeners)f();},bus};
}
test('healthy capability stops periodic HTTP; reconnect, invalidation, hidden tab and fallback',async()=>{
 const f=schedulerFixture();f.poller.start();await f.flush();f.poller.setAvailable(true);await f.flush();const start=f.calls();
 await f.advance(600000);assert.equal(f.calls(),start);
 f.poller.invalidate();await f.flush();assert.equal(f.calls(),start+1);
 f.poller.setAvailable(false);await f.advance(59999);assert.equal(f.calls(),start+1);
 await f.advance(1);assert.equal(f.calls(),start+2);
 f.visibility(true);await f.advance(600000);assert.equal(f.calls(),start+2);
 f.poller.invalidate();f.poller.setAvailable(true);await f.flush();assert.equal(f.calls(),start+2);
 f.visibility(false);await f.flush();assert.equal(f.calls(),start+3);f.poller.stop();assert.equal(f.timers.size,0);
});
test('expiry is a one-shot; missing header, failure and absent BroadcastChannel keep 60s fallback',async()=>{
 let expired=false;
 const f=schedulerFixture({refresh:()=>expired?{ok:true,privileged:false,expiresIn:0}:{ok:true,privileged:true,expiresIn:1000}});
 f.poller.start();await f.flush();f.poller.setAvailable(true);await f.flush();const start=f.calls();expired=true;await f.advance(1250);assert.equal(f.calls(),start+1);await f.advance(60000);assert.equal(f.calls(),start+1);f.poller.stop();
 for(const opts of [{refresh:()=>({ok:false})},{refresh:()=>({ok:true,privileged:false,expiresIn:null})},{bc:false}]){
  const g=schedulerFixture(opts);g.poller.start();await g.flush();g.poller.setAvailable(true);await g.flush();const n=g.calls();await g.advance(60000);assert.equal(g.calls(),n+1);g.poller.stop();
 }
});
test('two tabs receive only an invalidation, not another tab role; no writes to browser storage',async()=>{
 const bus=new Set(),a=schedulerFixture({bus}),b=schedulerFixture({bus,refresh:()=>({ok:true,privileged:true,expiresIn:100000})});
 a.poller.start();b.poller.start();await a.flush();await b.flush();a.poller.setAvailable(true);b.poller.setAvailable(true);await a.flush();await b.flush();
 const x=a.calls(),y=b.calls();a.poller.sessionChanged();await a.flush();await b.flush();assert.equal(a.calls(),x+1);assert.equal(b.calls(),y+1);
 for(const ch of bus)ch.onmessage({data:{isAdmin:true}});await a.flush();await b.flush();assert.equal(a.calls(),x+1);assert.equal(b.calls(),y+1);
 a.poller.stop();b.poller.stop();assert.equal(bus.size,0);
});
test('client requires exact server capability, ignores malformed hints and resets on disconnect',()=>{
 const sockets=[],availability=[],hints=[];
 class WS{constructor(){sockets.push(this)}close(){this.onclose?.()}}
 const window={location:{href:'https://example.test/'},WebSocket:WS,setTimeout,clearTimeout};vm.runInNewContext(clientSource,{window,URL});
 const c=window.OSRS_REALTIME.createClient({onAuthAvailability:v=>availability.push(v),onAuthInvalidate:()=>hints.push(1)});c.start();const ws=sockets[0];ws.onopen();
 const send=o=>ws.onmessage({data:JSON.stringify(o)});
 send({version:1,type:'auth-status-invalidated'});send({version:1,type:'auth-status-ready',role:'admin'});assert.deepEqual(hints,[]);assert.deepEqual(availability,[]);
 send({version:1,type:'auth-status-ready'});send({version:1,type:'auth-status-invalidated',token:'x'});send({version:1,type:'auth-status-invalidated'});assert.deepEqual(hints,[1]);assert.deepEqual(availability,[true]);
 ws.close();assert.deepEqual(availability,[true,false]);c.stop();
});
test('isolated 1/10/25/50/100 users, steady-state HTTP and actual D1 statements per minute',async t=>{
 const f=await database(t);
 for(const n of [1,10,25,50,100]){
  const baseline=f.sql();for(let i=0;i<n*6;i++)await f.status(dj,false);
  const oldSql=f.sql()-baseline;
  const g=schedulerFixture();g.poller.start();await g.flush();g.poller.setAvailable(true);await g.flush();let before=g.calls();await g.advance(60000);const healthy=g.calls()-before;
  g.poller.setAvailable(false);before=g.calls();await g.advance(60000);const fallback=g.calls()-before;g.poller.stop();
  const after=f.sql();for(let i=0;i<n*fallback;i++)await f.status(dj);
  assert.equal(oldSql,n*6);assert.equal(healthy,0);assert.equal(fallback,1);assert.equal(f.sql()-after,n);
  console.log('A7B_STATUS_AUDIT '+JSON.stringify({users:n,httpBefore:n*6,httpHealthy:n*healthy,httpFallback:n*fallback,sqlBefore:oldSql,sqlHealthy:0,sqlFallback:f.sql()-after}));
 }
});
test('candidate independently opts in; A7 config and production unchanged',()=>{
 const a7=JSON.parse(read('wrangler.realtime-a7.candidate.jsonc')),a7b=JSON.parse(read('wrangler.realtime-a7b.candidate.jsonc'));a7.vars.AUTH_STATUS_EVENTS_ENABLED='true';a7.build.command+='-events';assert.deepEqual(a7b,a7);
 const html='<head></head>',old=stagingHtml(html,'radio-presence-reporter-auth'),next=stagingHtml(html,'radio-presence-reporter-auth-events');assert.equal(next,old.replace('</script>','window.OSRS_AUTH_STATUS_EVENTS_ENABLED=true;</script>'));
});
test('DJ password reset publishes only after admin authorization and DB revocation',async t=>{
 const f=await database(t),pending=[],published=[];
 f.env.REALTIME_HUB={idFromName:()=>1,get:()=>({publishAuthStatus(){assert.equal(f.db.prepare('SELECT count(*) AS n FROM dj_sessions').get().n,0);published.push('invalidate');}})};
 const ctx={waitUntil(p){pending.push(p)}},u=new URL('https://example.test/api/admin/dj-password');
 const call=cookie=>handleSessions(new Request(u,{method:'POST',headers:{Cookie:cookie},body:JSON.stringify({password:'fixture-new-dj'})}),f.env,u,ctx);
 assert.equal((await call(dj)).status,401);assert.equal(pending.length,0);
 assert.equal((await call(admin)).status,200);await Promise.all(pending);assert.deepEqual(published,['invalidate']);
 assert.equal((await (await f.status(dj)).json()).isDJ,false);
});
test('invalidation during pending check queues a single fresh follow-up',async()=>{
 const resolvers=[];const f=schedulerFixture({refresh:()=>new Promise(r=>resolvers.push(r))});
 f.poller.start();await f.flush();assert.equal(f.calls(),1);
 f.poller.setAvailable(true);f.poller.invalidate();f.poller.invalidate();assert.equal(f.calls(),1);
 resolvers.shift()({ok:true,privileged:false,expiresIn:0});await f.flush();assert.equal(f.calls(),2);
 resolvers.shift()({ok:true,privileged:false,expiresIn:0});await f.flush();assert.equal(f.timers.size,0);f.poller.stop();
});
