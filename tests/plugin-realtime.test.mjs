import test from "node:test";
import assert from "node:assert/strict";
import { connectPluginEvents, notifyPluginEvents } from "../src/realtime/adapter.mjs";
import { RealtimeHub } from "../src/realtime/hub.mjs";
const url="https://miednica.site/api/realtime/plugin-events";
function fixture() {
  let calls=[],keys=[],publishes=0;
  const env={REALTIME_ENABLED:"true",PLUGIN_EVENTS_WS_ENABLED:"true",REALTIME_CONNECT_LIMITER:{async limit(x){keys.push(x.key);return {success:true}}},
    REALTIME_HUB:{idFromName(x){calls.push(x);return x},get(){return{async fetch(r){calls.push(r.url);return new Response("ok")},async publishPluginEvents(){publishes++}}}}};
  const get=(headers={},suffix="")=>connectPluginEvents(new Request(url+suffix,{headers:{Upgrade:"websocket","CF-Connecting-IP":"192.0.2.1",...headers}}),env);
  return{env,get,calls,keys,count:()=>publishes};
}
test("native route gated, rejects foreign origin, query and missing edge IP",async()=>{
  const f=fixture();f.env.PLUGIN_EVENTS_WS_ENABLED="false";assert.equal((await f.get()).status,404);
  f.env.PLUGIN_EVENTS_WS_ENABLED="true";assert.equal((await f.get({Origin:"https://other.invalid"})).status,403);
  assert.equal((await f.get({},"?token=x")).status,400);
  assert.equal((await connectPluginEvents(new Request(url,{headers:{Upgrade:"websocket"}}),f.env)).status,503);
  assert.equal((await f.get()).status,200);assert.deepEqual(f.keys,["plugin:192.0.2.1"]);assert.deepEqual(f.calls,["plugin-notifications-v1","https://realtime.internal/connect-plugin"]);
});
test("limiter failure and disabled publication",async()=>{
  const f=fixture();f.env.REALTIME_CONNECT_LIMITER={limit:async()=>({success:false})};
  assert.equal((await f.get()).status,429);
  f.env.PLUGIN_EVENTS_WS_ENABLED="false";await notifyPluginEvents(f.env);assert.equal(f.count(),0);
  f.env.PLUGIN_EVENTS_WS_ENABLED="true";await notifyPluginEvents(f.env);assert.equal(f.count(),1);
});
test("plugin-only tag receives read-only hints; client messages rejected",async()=>{
  let sends=[],closed=[];
  const socket={send(x){sends.push(JSON.parse(x))},close(...x){closed.push(x)},deserializeAttachment(){return {pluginOnly:true}}};
  const hub=new RealtimeHub({getWebSockets(tag){assert.equal(tag,"plugin-events-v1");return [socket]}},{PLUGIN_EVENTS_WS_ENABLED:"true"});
  assert.equal(hub.publishPluginEvents(),1);assert.deepEqual(sends,[{version:1,type:"plugin-events-invalidated"}]);
  await hub.webSocketMessage(socket,'{"type":"presence-refresh"}');assert.equal(closed[0][0],1008);
});

test("extended native negotiation is opt-in and does not accept credentials in URL",async()=>{
 const f=fixture(),query="?coffer=1&party=1&lease=1&session=1&track=1";
 assert.equal((await f.get({},query)).status,400);
 f.env.PLUGIN_RADIO_WS_ENABLED="true";
 assert.equal((await f.get({},query)).status,200);
 assert.equal((await f.get({},query+"&token=secret")).status,400);
 assert.equal((await f.get({},"?coffer=1&party=1")).status,200);
});
test("targeted revocation isolates 100 sockets including pending authentication",()=>{
 const owner="a".repeat(64);
 const sockets=Array.from({length:100},(_,i)=>{
 let a={pluginOnly:true,radioSession:true,radioOwner:i===0?owner:"b".repeat(64),radioPendingOwner:i===1?owner:null};
 return {messages:[],deserializeAttachment:()=>a,serializeAttachment:v=>{a=v},send(x){this.messages.push(JSON.parse(x))}};
 });
 const hub=new RealtimeHub({getWebSockets:()=>sockets},{PLUGIN_RADIO_WS_ENABLED:"true"});
 assert.equal(hub.invalidatePluginRadioSessions(owner),2);
 assert.equal(sockets[0].deserializeAttachment().radioOwner,null);
 assert.equal(sockets[1].deserializeAttachment().radioPendingOwner,null);
 assert.equal(sockets.slice(2).reduce((n,s)=>n+s.messages.length,0),0);
 assert.equal(sockets[0].messages[0].type,"private-session-invalidated");
});
