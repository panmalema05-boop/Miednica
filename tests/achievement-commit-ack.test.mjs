import test from "node:test";
import assert from "node:assert/strict";
import { AchievementReporterRegistry } from "../src/realtime/achievement-reporter-registry.mjs";

const key="a".repeat(64), owner="b".repeat(64);
function fixture(){
 const env={ACHIEVEMENT_REPORTER_REGISTRY_ENABLED:"true",PLUGIN_EVENTS_WS_ENABLED:"true",REALTIME_ENABLED:"true",ACHIEVEMENT_REPORTER_CLAN:"Mennica",ACHIEVEMENT_REPORTER_REGISTRY_EPOCH:"test",ACHIEVEMENT_COMMIT_ACK_ENABLED:"true"};
 function peer(id, token, epoch="test"){
  let attachment={achievementRegistry:true,achievementEpoch:epoch,achievementReporter:id?{id,owner:token}:null};
  return {readyState:1,messages:[],deserializeAttachment:()=>attachment,serializeAttachment:a=>{attachment=a;},send(raw){this.messages.push(JSON.parse(raw));}};
 }
 const sender=peer("1".repeat(32),owner), witness=peer("2".repeat(32),"c".repeat(64)), anonymous=peer(null,null), stale=peer("3".repeat(32),owner,"old");
 const registry=new AchievementReporterRegistry({getWebSockets:()=>[sender,witness,anonymous,stale]},env);
 return {registry,env,sender,witness,anonymous,stale};
}
test("committed ACK reaches only current registered peers",()=>{
 const {registry,sender,witness,anonymous,stale}=fixture();
 assert.equal(registry.committed(key,owner),true);
 for(const peer of [sender,witness]) assert.deepEqual(peer.messages,[{version:1,type:"achievement-committed",eventKey:key}]);
 assert.equal(anonymous.messages.length,0);
 assert.equal(stale.messages.length,0);
});
test("disabled capability, unknown sender and malformed key do not publish",()=>{
 const {registry,env,sender,witness}=fixture();
 assert.equal(registry.committed(key,"d".repeat(64)),false);
 assert.equal(registry.committed("bad",owner),false);
 env.ACHIEVEMENT_COMMIT_ACK_ENABLED="false";
 assert.equal(registry.committed(key,owner),false);
 assert.equal(sender.messages.length+witness.messages.length,0);
});
test("roster advertises ACK only when enabled",()=>{
 const {registry,env,sender}=fixture();
 registry.broadcast();
 assert.equal(sender.messages[0].commitAck,true);
 env.ACHIEVEMENT_COMMIT_ACK_ENABLED="false";
 registry.broadcast();
 assert.equal(Object.hasOwn(sender.messages[1],"commitAck"),false);
});

test("repeated exact ACK is bounded per socket identity",()=>{
 const {registry,sender,witness}=fixture();
 assert.equal(registry.committed(key,owner),true);
 assert.equal(registry.committed(key,owner),true);
 assert.equal(sender.messages.length,1);
 assert.equal(witness.messages.length,1);
 assert.equal(registry.committed("e".repeat(64),owner),true);
 assert.equal(sender.messages.length,2);
 assert.equal(witness.messages.length,2);
 const a=witness.deserializeAttachment();
 witness.serializeAttachment({...a,achievementReporter:{...a.achievementReporter,id:"4".repeat(32)}});
 assert.equal(registry.committed(key,owner),true);
 assert.equal(sender.messages.length,2);
 assert.equal(witness.messages.length,3);
});

test("identical roster is skipped but membership and capability changes publish",()=>{
 const {registry,env,sender,witness}=fixture();
 registry.broadcast();
 registry.broadcast();
 assert.equal(sender.messages.length,1);
 assert.equal(witness.messages.length,1);
 env.ACHIEVEMENT_COMMIT_ACK_ENABLED="false";
 registry.broadcast();
 assert.equal(sender.messages.length,2);
 registry.disconnect(witness);
 assert.equal(sender.messages.length,3);
 assert.deepEqual(sender.messages[2].members,["1".repeat(32)]);
});

test("failed ACK delivery removes failed peer and repairs roster",()=>{
 const {registry,sender,witness}=fixture();
 registry.broadcast();
 witness.send=()=>{throw Error("closed");};
 assert.equal(registry.committed(key,owner),true);
 assert.equal(witness.deserializeAttachment().achievementReporter,null);
 assert.deepEqual(sender.messages.at(-1).members,["1".repeat(32)]);
});
test("revoked pairing no longer publishes ACK",()=>{
 const {registry,sender,witness}=fixture();
 assert.equal(registry.invalidate(owner,null,null),1);
 assert.equal(sender.deserializeAttachment().achievementReporter,null);
 const before=witness.messages.length;
 assert.equal(registry.committed(key,owner),false);
 assert.equal(witness.messages.length,before);
});
