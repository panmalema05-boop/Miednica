import test from "node:test";
import assert from "node:assert/strict";
import { connectPluginEvents } from "../src/realtime/adapter.mjs";

const base = {
  REALTIME_ENABLED:"true", PLUGIN_EVENTS_WS_ENABLED:"true",
  ACHIEVEMENT_REPORTER_REGISTRY_ENABLED:"true",
  ACHIEVEMENT_REPORTER_CLAN:"Fixture Clan", ACHIEVEMENT_REPORTER_REGISTRY_EPOCH:"test",
  REALTIME_CONNECT_LIMITER:{limit:async()=>({success:true})},
  REALTIME_HUB:{idFromName:x=>x,get:()=>({fetch:async req=>new Response(new URL(req.url).search)})}
};
const legacy=["","?coffer=1","?party=1","?coffer=1&party=1","?coffer=1&party=1&lease=1","?party=1&lease=1"];
const radio=["?coffer=1&party=1&lease=1&session=1","?coffer=1&party=1&lease=1&session=1&track=1"];
function connect(query,env) {
  return connectPluginEvents(new Request("https://fixture.invalid/api/realtime/plugin-events"+query,{
    headers:{Upgrade:"websocket","CF-Connecting-IP":"192.0.2.1"}
  }),env);
}
for(const enabled of [false,true]) for(const radioEnabled of [false,true]) {
  test("registry="+enabled+" radio="+radioEnabled,async()=>{
    const env={...base,ACHIEVEMENT_REPORTER_REGISTRY_ENABLED:String(enabled),PLUGIN_RADIO_WS_ENABLED:String(radioEnabled)};
    for(const q of [...legacy,...radio]) {
      const supported=legacy.includes(q)||radioEnabled;
      const achievement=q?q+"&achievements=1":"?achievements=1";
      for(const [query,ok] of [[q,supported],[achievement,supported&&enabled],[achievement+"&achievementMessageAck=1",supported&&enabled]]) {
        const res=await connect(query,env);
        assert.equal(res.status,ok?200:400,query);
        if(ok)assert.equal(await res.text(),query);
      }
    }
    for(const q of ["?achievementMessageAck=1","?achievements=1&achievementMessageAck=0","?achievements=1&achievements=1","?achievements=1&unknown=1"])
      assert.equal((await connect(q,env)).status,400,q);
  });
}
