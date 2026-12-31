import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { AchievementReporterRegistry, ACHIEVEMENT_REGISTRY_TAG, achievementRegistryEnabled,
  parseAchievementRegistryMessage, rankAchievementReporters } from "../src/realtime/achievement-reporter-registry.mjs";

const hash = value => createHash("sha256").update(value).digest("hex");
const token = n => String(n).padStart(48,"a");
const clientId = n => "client-report-" + String(n).padStart(3,"0");
const register = n => ({version:1,type:"achievement-register",token:token(n),clan:"Mennica"});
function fixture(n, overrides={}) {
  const sockets=Array.from({length:n},()=>({
    messages:[], readyState:1,
    attachment:{pluginOnly:true,achievementRegistry:true,achievementEpoch:"test1",radioTrack:true},
    deserializeAttachment(){return structuredClone(this.attachment);},
    serializeAttachment(value){this.attachment=structuredClone(value);},
    send(value){this.messages.push(JSON.parse(value));},
    close(){this.readyState=3;}
  }));
  const clients=new Map(Array.from({length:n},(_,i)=>[hash(token(i)),clientId(i)]));
  const reads=[];
  const env={REALTIME_ENABLED:"true",PLUGIN_EVENTS_WS_ENABLED:"true",
    ACHIEVEMENT_REPORTER_REGISTRY_ENABLED:"true",ACHIEVEMENT_REPORTER_CLAN:"Mennica",
    ACHIEVEMENT_REPORTER_REGISTRY_EPOCH:"test1",DB:{prepare(sql){
      assert.equal(sql,"SELECT client_id FROM radio_plugin_pairings WHERE token_hash = ?");
      return {bind(key){return {async first(){reads.push(key);return clients.has(key)?{client_id:clients.get(key)}:null;}};}};
    }},...overrides};
  const ctx={getWebSockets(tag){assert.equal(tag,ACHIEVEMENT_REGISTRY_TAG);return sockets;}};
  return {registry:new AchievementReporterRegistry(ctx,env),sockets,env,ctx,reads,clients};
}
test("R84c exact opt-in parser rejects malformed, extra fields and publish commands",()=>{
  assert.deepEqual(parseAchievementRegistryMessage(JSON.stringify(register(0))),register(0));
  assert.equal(parseAchievementRegistryMessage(JSON.stringify({...register(0),extra:1})),null);
  assert.equal(parseAchievementRegistryMessage(JSON.stringify({...register(0),token:"invalid"})),null);
  assert.equal(parseAchievementRegistryMessage('{"version":1,"type":"achievement-ack","eventKey":"fake"}'),null);
});
test("R84c disabled or mismatched clan/epoch uses no D1",async()=>{
  for(const overrides of [{ACHIEVEMENT_REPORTER_REGISTRY_ENABLED:"false"},{ACHIEVEMENT_REPORTER_CLAN:"Different"},
    {ACHIEVEMENT_REPORTER_REGISTRY_EPOCH:"test2"}]){
    const f=fixture(1,overrides);
    await f.registry.handle(f.sockets[0],register(0));
    assert.equal(f.reads.length,0);
    assert.equal(f.sockets[0].messages.at(-1).type,"achievement-registry-disabled");
  }
  assert.equal(achievementRegistryEnabled({}),false);
});
test("R84c 100 reporters: registration only, consistent private opaque roster, hibernation restoration",async()=>{
  const f=fixture(100);
  await Promise.all(f.sockets.map((s,i)=>f.registry.handle(s,register(i))));
  assert.equal(f.reads.length,100);
  const roster=f.sockets[0].messages.at(-1).members;
  assert.equal(roster.length,100);
  assert.equal(new Set(roster).size,100);
  assert.ok(roster.every(id=>/^[a-f0-9]{32}$/.test(id)));
  for(const s of f.sockets){
    const m=s.messages.at(-1);
    assert.deepEqual(m.members,roster);
    assert.deepEqual(Object.keys(m).sort(),["members","self","type","version"]);
    assert.ok(roster.includes(m.self));
    assert.equal(s.attachment.radioTrack,true);
  }
  const recovered=new AchievementReporterRegistry(f.ctx,f.env);
  assert.equal(recovered.members().length,100);
  const key="1".repeat(64);
  assert.deepEqual(await rankAchievementReporters(key,roster),await rankAchievementReporters(key,[...roster].reverse()));
  assert.equal(f.reads.length,100);
  recovered.disconnect(f.sockets[0]);
  assert.equal(f.sockets[1].messages.at(-1).members.length,99);
  assert.equal(f.reads.length,100);
});
test("R84c rejects unpaired token and duplicate paired identity",async()=>{
  const f=fixture(3);
  await f.registry.handle(f.sockets[0],register(0));
  await f.registry.handle(f.sockets[1],register(0));
  await f.registry.handle(f.sockets[2],register(999));
  assert.equal(f.registry.members().length,1);
  assert.equal(f.sockets[1].messages.at(-1).type,"achievement-registry-disabled");
  assert.equal(f.sockets[2].messages.at(-1).type,"achievement-registry-disabled");
});
test("R84c token revoke and re-pair invalidation remove only targeted registered reporters",async()=>{
  const f=fixture(3);
  await Promise.all(f.sockets.map((s,i)=>f.registry.handle(s,register(i))));
  assert.equal(f.registry.invalidate(hash(token(0)),null,null),1);
  assert.equal(f.registry.members().length,2);
  assert.equal(f.registry.invalidate(null,clientId(1),hash(token(123))),1);
  assert.equal(f.registry.members().length,1);
  assert.equal(f.sockets[2].messages.at(-1).members.length,1);
  assert.equal(f.reads.length,3);
});
test("R84c in-flight registration cannot resurrect after pairing mutation",async()=>{
  const f=fixture(1);
  let resolveQuery, started;
  const queryStarted=new Promise(r=>{started=r;});
  f.env.DB={prepare(){return {bind(){return {first(){started();return new Promise(r=>{resolveQuery=r;});}};}};}};
  const pending=f.registry.handle(f.sockets[0],register(0));
  await queryStarted;
  f.registry.invalidate(hash(token(0)),null,null);
  resolveQuery({client_id:clientId(0)});
  await pending;
  assert.equal(f.registry.members().length,0);
  assert.equal(f.sockets[0].messages.at(-1).type,"achievement-registry-disabled");
});
test("R84c locally calculated rendezvous rank has no network operations",async()=>{
  const ids=["1".repeat(32),"2".repeat(32),"3".repeat(32)], key="a".repeat(64);
  const expected=[...ids].sort((a,b)=>{const x=hash(key+":"+a),y=hash(key+":"+b);return x>y?-1:x<y?1:a.localeCompare(b);});
  assert.deepEqual(await rankAchievementReporters(key,ids),expected);
  await assert.rejects(rankAchievementReporters(key,[ids[0],ids[0]]));
});
