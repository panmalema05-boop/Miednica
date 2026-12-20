import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../public/js/realtime-client.js",import.meta.url),"utf8");
function fixture(){
 const sockets=[], timers=new Map(), changes=[], availability=[], leases=[];
 let id=0;
 class WS{
  constructor(url){this.url=url;sockets.push(this);}
  close(){this.closed=true;this.onclose?.();}
  send(raw){this.sent=JSON.parse(raw);}
 }
 const window={location:{href:"https://example.test/"},WebSocket:WS,
 setTimeout(fn,delay){timers.set(++id,{fn,delay});return id;},
 clearTimeout(id){timers.delete(id);}};
 vm.runInNewContext(source,{window,URL});
 const client=window.OSRS_REALTIME.createClient({onInvalidate:t=>changes.push(t),onAvailability:v=>availability.push(v),onTelemetryLease:m=>leases.push(JSON.stringify(m))});
 return {client,sockets,timers,changes,availability,leases};
}
test("client is opt-in and reconciles on connection",()=>{
 const f=fixture();assert.equal(f.sockets.length,0);
 f.client.start();f.client.start();assert.equal(f.sockets.length,1);
 assert.equal(f.sockets[0].url,"wss://example.test/api/realtime");
 f.sockets[0].onopen();assert.equal(f.client.isAvailable(),true);
 assert.equal(f.changes.length,5);
 f.sockets[0].onmessage({data:JSON.stringify({version:1,type:"invalidate",topic:"radio"})});
 assert.equal(f.changes.at(-1),"radio");
 f.sockets[0].onmessage({data:JSON.stringify({version:1,type:"invalidate",topic:"radio",secret:"x"})});
 assert.equal(f.changes.length,6);
});
test("disconnect retries and stop cancels pending reconnect",()=>{
 const f=fixture();f.client.start();f.sockets[0].onopen();f.sockets[0].close();
 assert.equal(f.client.isAvailable(),false);assert.equal(f.timers.size,1);
 const [id,t]=f.timers.entries().next().value;
 assert.ok(t.delay>=800&&t.delay<=1000);
 f.timers.delete(id);t.fn();assert.equal(f.sockets.length,2);
 f.sockets[1].onopen();assert.equal(f.changes.length,10);
 f.sockets[1].close();f.client.stop();assert.equal(f.timers.size,0);
 assert.deepEqual(f.availability,[true,false,true,false]);
});
test("stop closes active socket and ignores stale callbacks",()=>{
 const f=fixture();f.client.start();const ws=f.sockets[0];
 f.client.stop();ws.onopen();ws.onmessage({data:'{"version":1,"type":"invalidate","topic":"radio"}'});
 assert.equal(ws.closed,true);assert.equal(f.changes.length,0);assert.equal(f.timers.size,0);
});

test("stalled handshake closes socket and schedules retry",()=>{
 const f=fixture();f.client.start();const old=f.sockets[0];
 const [id,t]=f.timers.entries().next().value;assert.equal(t.delay,10000);
 f.timers.delete(id);t.fn();assert.equal(old.closed,true);assert.equal(f.timers.size,1);
 old.onopen();assert.equal(f.client.isAvailable(),false);
 const [next,retry]=f.timers.entries().next().value;f.timers.delete(next);retry.fn();
 f.sockets[1].onopen();assert.equal(f.client.isAvailable(),true);assert.equal(f.timers.size,0);
 f.client.stop();
});

test("public telemetry hint does not invalidate radio or accept extra fields",()=>{
 const f=fixture();f.client.start();const ws=f.sockets[0];ws.onopen();
 const m={version:1,type:"telemetry-lease",videoId:"abcdefghijk",startedAt:123,expiresAt:10000};
 ws.onmessage({data:JSON.stringify(m)});
 ws.onmessage({data:JSON.stringify({...m,reporterId:"private"})});
 ws.onmessage({data:JSON.stringify({...m,expiresAt:0})});
 assert.deepEqual(f.leases,[JSON.stringify(m)]);assert.equal(f.changes.length,5);
 f.client.stop();ws.onmessage({data:JSON.stringify(m)});assert.equal(f.leases.length,1);
});

test("presence uses confirmed socket capability, correlates ack and falls back on lost connection",async()=>{
 const f=fixture();f.client.start();const ws=f.sockets[0];ws.onopen();
 assert.equal(await f.client.refreshPresence('test-client-0001'),null);
 ws.onmessage({data:JSON.stringify({version:1,type:'presence-ready'})});
 const result=f.client.refreshPresence('test-client-0001');
 assert.equal(ws.sent.type,'presence-refresh');
 ws.onmessage({data:JSON.stringify({version:1,type:'presence-ack',requestId:999,success:true,count:9})});
 ws.onmessage({data:JSON.stringify({version:1,type:'presence-ack',requestId:ws.sent.requestId,success:true,count:3})});
 assert.equal((await result).count,3);
 const lost=f.client.refreshPresence('test-client-0001');ws.close();assert.equal(await lost,null);
 assert.equal(await f.client.refreshPresence('test-client-0001'),null);
 f.client.stop();
});


test("radio-only direct client requests restricted scope and ignores unrelated events even on legacy server",()=>{
 const sockets=[],changes=[],leases=[];
 class WS{constructor(url){this.url=url;sockets.push(this);}close(){}}
 const window={location:{href:"https://example.test/"},WebSocket:WS,setTimeout,clearTimeout};
 vm.runInNewContext(source,{window,URL});
 const client=window.OSRS_REALTIME.createClient({radioOnly:true,onInvalidate:t=>changes.push(t),onTelemetryLease:m=>leases.push(m)});
 client.start();const ws=sockets[0];
 assert.equal(ws.url,"wss://example.test/api/realtime?scope=radio");
 ws.onopen();
 ws.onmessage({data:'{"version":1,"type":"invalidate","topic":"chat"}'});
 ws.onmessage({data:'{"version":1,"type":"invalidate","topic":"radio"}'});
 ws.onmessage({data:'{"version":1,"type":"telemetry-lease","videoId":"abcdefghijk","startedAt":123,"expiresAt":10000}'});
 assert.deepEqual(changes,["radio","radio"]);assert.equal(leases.length,1);
 client.stop();
});
