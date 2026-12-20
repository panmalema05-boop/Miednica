import test from "node:test";
import assert from "node:assert/strict";
import { RealtimeHub } from "../src/realtime/hub.mjs";
import { parseInvalidation } from "../src/realtime/protocol.mjs";

function socket(fail = false) {
  return { messages: [], closed: [], send(message) {
    if (fail) throw new Error("disconnected");
    this.messages.push(message);
  }, close(...args) { this.closed.push(args); } };
}
test("hub broadcasts only invalidation and isolates failed sockets", () => {
  const a = socket(), b = socket(true), c = socket();
  const hub = new RealtimeHub({getWebSockets: () => [a,b,c]}, {});
  assert.equal(hub.publish("radio"), 2);
  assert.deepEqual(parseInvalidation(a.messages[0]), {version:1,type:"invalidate",topic:"radio"});
  assert.deepEqual(a.messages,c.messages);
  assert.equal(b.closed[0][0],1011);
  assert.throws(() => hub.publish("admin"), TypeError);
  assert.equal(a.messages.length,1);
});
test("client messages cannot publish", () => {
  const a = socket(), b = socket();
  const hub = new RealtimeHub({getWebSockets: () => [a,b]}, {});
  hub.webSocketMessage(a, '{"topic":"radio"}');
  assert.equal(a.closed[0][0],1008);
  assert.equal(b.messages.length,0);
});
test("hub rejects unsupported HTTP routes and non-upgrade requests", async () => {
  const hub = new RealtimeHub({}, {});
  assert.equal((await hub.fetch(new Request("https://internal/publish",{method:"POST"}))).status,404);
  assert.equal((await hub.fetch(new Request("https://internal/connect"))).status,426);
});
test("hub handles close and error callbacks", () => {
  const a = socket(), b = socket();
  const hub = new RealtimeHub({}, {});
  hub.webSocketClose(a,1000,"done");
  hub.webSocketError(b,new Error("test"));
  assert.deepEqual(a.closed,[[1000,"done"]]);
  assert.equal(b.closed[0][0],1011);
});

test("telemetry hint is a public bounded schema and socket remains read only",()=>{
 const a=socket(),b=socket();const hub=new RealtimeHub({getWebSockets:()=>[a,b]},{});
 assert.equal(hub.publishTelemetryLease("abcdefghijk",123,10000),2);
 assert.deepEqual(JSON.parse(a.messages[0]),{version:1,type:"telemetry-lease",videoId:"abcdefghijk",startedAt:123,expiresAt:10000});
 assert.throws(()=>hub.publishTelemetryLease("invalid",123,10000),TypeError);
 hub.webSocketMessage(a,a.messages[0]);assert.equal(a.closed[0][0],1008);assert.equal(b.messages.length,1);
});


test("radio scope filters only unrelated fanout, survives reconstruction and rolls back",()=>{
 for(const size of [1,10,25,50,100]){
  const scoped=Array.from({length:size},()=>Object.assign(socket(),{deserializeAttachment:()=>({radioOnly:true,presence:true})}));
  const legacy=Array.from({length:size},()=>socket());
  const env={REALTIME_RADIO_SCOPE_ENABLED:"false"},ctx={getWebSockets:()=>[...scoped,...legacy]};
  let hub=new RealtimeHub(ctx,env);
  assert.equal(hub.publish("chat"),2*size);
  env.REALTIME_RADIO_SCOPE_ENABLED="true";
  hub=new RealtimeHub(ctx,env);
  for(const topic of ["chat","header-announcements","boss-week","discord-events"])assert.equal(hub.publish(topic),size);
  assert.equal(hub.publish("radio"),2*size);
  assert.equal(hub.publishTelemetryLease("abcdefghijk",123,10000),2*size);
  assert.ok(scoped.every(s=>s.messages.length===3&&JSON.parse(s.messages[1]).topic==="radio"));
  assert.ok(legacy.every(s=>s.messages.length===7));
  env.REALTIME_RADIO_SCOPE_ENABLED="false";
  assert.equal(hub.publish("chat"),2*size);
  console.log("RADIO_SCOPE_LOCAL_AUDIT "+JSON.stringify({size,unrelatedBefore:4*size,unrelatedAfter:0,radioAndTelemetryDelivered:2*size}));
 }
 const broken=Object.assign(socket(),{deserializeAttachment(){throw Error("bad attachment");}});
 const hub=new RealtimeHub({getWebSockets:()=>[broken]},{REALTIME_RADIO_SCOPE_ENABLED:"true"});
 assert.equal(hub.publish("chat"),1);
});

test("upgrade forwards only a recognized explicit radio scope under server flag",async()=>{
 const {connectRealtime}=await import('../src/realtime/adapter.mjs');
 const received=[];
 const env={REALTIME_ENABLED:"true",REALTIME_CONNECT_LIMITER:{limit:async()=>({success:true})},
 REALTIME_HUB:{idFromName:()=>1,get:()=>({fetch(req){received.push(req.url);return new Response('mock');}})}};
 const req=scope=>new Request('https://example.test/api/realtime?scope='+scope,{headers:{Upgrade:'websocket',Origin:'https://example.test','CF-Connecting-IP':'127.0.0.1'}});
 await connectRealtime(req('radio'),env);
 env.REALTIME_RADIO_SCOPE_ENABLED='true';
 await connectRealtime(req('radio'),env);
 await connectRealtime(req('private'),env);
 assert.deepEqual(received,['https://realtime.internal/connect','https://realtime.internal/connect?scope=radio','https://realtime.internal/connect']);
});

test("hibernation tags avoid attachment decoding, preserve mixed sockets and rollback",()=>{
 for(const size of [1,10,25,50,100]){
  let reads=0,enumerations=0;
  const make=(radioOnly,tagged=true)=>Object.assign(socket(),{
   tags:tagged?["scope-v1",...(radioOnly?[]:["scope-all-v1"])]:[],
   deserializeAttachment(){reads++;return {radioOnly};}
  });
  const radio=Array.from({length:size},()=>make(true));
  const all=Array.from({length:size},()=>make(false));
  const sockets=[...radio,...all];
  const ctx={getWebSockets(tag){enumerations++;return tag?sockets.filter(s=>s.tags.includes(tag)):sockets.slice();}};
  const env={REALTIME_RADIO_SCOPE_ENABLED:"true",REALTIME_SCOPE_TAGS_ENABLED:"false"};
  const topics=["chat","header-announcements","boss-week","discord-events"];
  let hub=new RealtimeHub(ctx,env);
  for(const topic of topics)assert.equal(hub.publish(topic),size);
  const before=reads,beforeEnumerations=enumerations;
  assert.equal(before,8*size);
  env.REALTIME_SCOPE_TAGS_ENABLED="true";
  hub=new RealtimeHub(ctx,env); // reconstruction, no cached routing state
  for(const topic of topics)assert.equal(hub.publish(topic),size);
  const after=reads-before,afterEnumerations=enumerations-beforeEnumerations;
  assert.equal(after,0);
  assert.equal(hub.publish("radio"),2*size);
  assert.equal(hub.publishTelemetryLease("abcdefghijk",123,10000),2*size);
  assert.ok(radio.every(s=>s.messages.length===2));
  assert.ok(all.every(s=>s.messages.length===10));
  const legacy=make(false,false),legacyRadio=make(true,false);
  sockets.push(legacy,legacyRadio);
  assert.equal(hub.publish("chat"),size+1);
  assert.equal(legacy.messages.length,1);
  assert.equal(legacyRadio.messages.length,0);
  sockets.splice(-2);
  env.REALTIME_SCOPE_TAGS_ENABLED="false";
  const rollbackStart=reads;
  for(const topic of topics)assert.equal(hub.publish(topic),size);
  assert.equal(reads-rollbackStart,before);
  env.REALTIME_SCOPE_TAGS_ENABLED="true";
  env.REALTIME_RADIO_SCOPE_ENABLED="false";
  assert.equal(hub.publish("chat"),2*size);
  console.log("SCOPE_TAG_LOCAL_AUDIT "+JSON.stringify({size,connections:2*size,attachmentBefore:before,attachmentAfter:after,attachmentRollback:before,enumerationsBefore:beforeEnumerations,enumerationsAfter:afterEnumerations}));
 }
 const broken=Object.assign(socket(),{deserializeAttachment:()=>({radioOnly:false})});
 const hub=new RealtimeHub({getWebSockets(tag){if(tag)throw Error("unsupported");return [broken];}},{REALTIME_SCOPE_TAGS_ENABLED:"true",REALTIME_RADIO_SCOPE_ENABLED:"true"});
 assert.equal(hub.publish("chat"),1);
});
