import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../public/js/realtime-shared.js",import.meta.url),"utf8");
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const channels=new Set(),clients=[],queue=[];
 let locked=false;
 function pump(){if(locked||!queue.length)return;const job=queue.shift();if(job.signal.aborted){job.reject(Error("aborted"));pump();return;}locked=true;Promise.resolve().then(job.fn).then(job.resolve,job.reject).finally(()=>{locked=false;pump();});}
 const locks={request(name,{signal},fn){return new Promise((resolve,reject)=>{queue.push({signal,fn,resolve,reject});pump();});}};
 class Channel{constructor(){channels.add(this);}postMessage(data){for(const c of channels)if(c!==this)c.onmessage?.({data});}close(){channels.delete(this);}}
 function tab(shared=true){
  const events=[],states=[],leases=[];
  const window={navigator:shared?{locks}:{},BroadcastChannel:Channel,setInterval:()=>1,clearInterval(){},OSRS_REALTIME:{validTelemetryLease:m=>m?.type==='telemetry-lease'&&Object.keys(m).length===5,createClient(callbacks){const c={callbacks,running:false,start(){this.running=true;callbacks.onAvailability(true);},stop(){this.running=false;callbacks.onAvailability(false);},isAvailable(){return this.running;}};clients.push(c);return c;}}};
  vm.runInNewContext(source,{window,AbortController,Date});
  const client=window.OSRS_REALTIME_SHARED.createClient({onInvalidate:t=>events.push(t),onAvailability:v=>states.push(v),onTelemetryLease:m=>leases.push(JSON.stringify(m))});
  return {client,events,states,leases};
 }
 return {tab,clients};
}
test("two tabs share one leader and transfer leadership on stop",async()=>{
 const f=fixture(),a=f.tab(),b=f.tab();
 a.client.start();b.client.start();await flush();
 assert.equal(f.clients.filter(c=>c.running).length,1);
 f.clients[0].callbacks.onInvalidate("chat");
 assert.deepEqual(a.events,["chat"]);assert.deepEqual(b.events,["radio","chat","header-announcements","boss-week","discord-events","chat"]);
 a.client.stop();await flush();
 assert.equal(f.clients.filter(c=>c.running).length,1);
 assert.equal(b.client.isAvailable(),true);
 b.client.stop();await flush();assert.equal(f.clients.filter(c=>c.running).length,0);
});
test("unsupported browser uses independent direct client",()=>{
 const f=fixture(),a=f.tab(false);a.client.start();
 assert.equal(f.clients.length,1);assert.equal(a.client.isAvailable(),true);a.client.stop();
});

test("follower reconciles after availability returns",async()=>{
 const f=fixture(),a=f.tab(),b=f.tab();a.client.start();b.client.start();await flush();
 b.events.length=0;f.clients[0].callbacks.onAvailability(false);f.clients[0].callbacks.onAvailability(true);
 assert.deepEqual(b.events,["radio","chat","header-announcements","boss-week","discord-events"]);
 a.client.stop();b.client.stop();await flush();
});

test("leader relays only validated telemetry hints; no new socket or invalidation",async()=>{
 const f=fixture(),a=f.tab(),b=f.tab();a.client.start();b.client.start();await flush();
 const m={version:1,type:"telemetry-lease",videoId:"abcdefghijk",startedAt:123,expiresAt:10000};
 const events=b.events.length;
 f.clients[0].callbacks.onTelemetryLease(m);
 f.clients[0].callbacks.onTelemetryLease({...m,token:"invalid"});
 assert.deepEqual(a.leases,[JSON.stringify(m)]);assert.deepEqual(b.leases,[JSON.stringify(m)]);
 assert.equal(b.events.length,events);assert.equal(f.clients.filter(c=>c.running).length,1);
 a.client.stop();b.client.stop();await flush();
});
