import test from 'node:test';
import assert from 'node:assert/strict';
import {RealtimeHub} from '../src/realtime/hub.mjs';

const flags={RADIO_PRESENCE_ALARM_ENABLED:'true',RADIO_PRESENCE_WS_ENABLED:'true',RADIO_EXACT_COUNT_SCHEMA_READY:'true',RADIO_HEARTBEAT_SCHEMA_READY:'true'};
function fixture(env){
 let alarm=null,writes=0;
 const hub=new RealtimeHub({storage:{async getAlarm(){return alarm;},async setAlarm(value){alarm=value;writes++;}}},env);
 return {hub,alarm:()=>alarm,writes:()=>writes};
}
test('A11 schedules a single shared alarm for sequential refreshes',async()=>{
 const f=fixture(flags),before=Date.now();
 assert.equal(await f.hub.ensurePresenceAlarm(),true);
 assert.ok(f.alarm()>=before+45001);
 await f.hub.ensurePresenceAlarm();
 assert.equal(f.writes(),1);
});
test('A11 rollback and missing prerequisites never schedule alarms',async()=>{
 for(const key of Object.keys(flags)){
  const f=fixture({...flags,[key]:'false'});
  assert.equal(await f.hub.ensurePresenceAlarm(),false);
  await f.hub.alarm();
  assert.equal(f.writes(),0);
 }
});
