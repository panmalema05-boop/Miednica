import test from "node:test";
import assert from "node:assert/strict";
import {RealtimeHub} from "../src/realtime/hub.mjs";
const upgrade=()=>new Request("https://realtime.internal/connect",{headers:{Upgrade:"websocket"}});
test("full hub rejects upgrade without allocating a socket",async()=>{
 const hub=new RealtimeHub({getWebSockets:()=>[{},{}],acceptWebSocket(){assert.fail("must not accept");}},{REALTIME_MAX_CONNECTIONS:"2"});
 const r=await hub.fetch(upgrade());
 assert.equal(r.status,503);
 assert.equal(r.headers.get("Retry-After"),"30");
 assert.equal(r.headers.get("Cache-Control"),"no-store");
});
test("invalid limits fall back to bounded default",async()=>{
 for(const value of ["0","-1","NaN","5001","1.5"]){
  const hub=new RealtimeHub({getWebSockets:()=>Array(500).fill({})},{REALTIME_MAX_CONNECTIONS:value});
  assert.equal((await hub.fetch(upgrade())).status,503);
  assert.equal(hub.maxConnections,500);
 }
});
test("capacity does not interrupt publication to existing sockets",()=>{
 const received=[];
 const hub=new RealtimeHub({getWebSockets:()=>[{send:m=>received.push(JSON.parse(m))}]},{REALTIME_MAX_CONNECTIONS:"1"});
 assert.equal(hub.publish("chat"),1);
 assert.deepEqual(received,[{version:1,type:"invalidate",topic:"chat"}]);
});
