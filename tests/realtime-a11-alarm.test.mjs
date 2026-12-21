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

for(const count of [0,1,5,10,25]){
 test('A11 expiry reconciliation count '+count,async()=>{
  const statements=[];
  const DB={prepare(sql){statements.push(sql);return {bind(){return this;},async first(){if(sql.includes("listener_count"))return {listener_count:count};if(sql.includes("has_listeners"))return {has_listeners:Number(count>0)};throw Error(sql);},async run(){return {meta:{changes:0}};}};},async batch(items){
   return items.map((_,i)=>i===items.length-1?{results:[{count,plugin_count:count,has_listeners:Number(count>0)}]}:{meta:{changes:0}});
  }};
  const f=fixture({...flags,DB,RADIO_EMPTY_STEADY_READY:'true',RADIO_PRESENCE_STEADY_READY:'true'});
  await f.hub.alarm();
  assert.equal(f.writes(),Number(count>0));
  assert.ok(statements.some(sql=>sql.includes('radio_listener_exact_count')));
 });
}

for(const clients of [1,5,10,25]){
 test('A11 coalesces '+clients+' simultaneous alarm requests',async()=>{
  const f=fixture(flags);
  const results=await Promise.all(Array.from({length:clients},()=>f.hub.ensurePresenceAlarm()));
  assert.ok(results.every(result=>result===true));
  assert.equal(f.writes(),1);
 });
}

import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
test('A11 browser handshake supports legacy and optional capability, resets on disconnect',()=>{
 let ws;
 const window={location:{href:'https://example.test/'},WebSocket:class{constructor(){ws=this;}close(){}},setTimeout:()=>1,clearTimeout(){}};
 runInNewContext(readFileSync(new URL('../public/js/realtime-client.js',import.meta.url),'utf8'),{window,URL});
 const client=window.OSRS_REALTIME.createClient();
 client.start();ws.onopen();
 const message=m=>ws.onmessage({data:JSON.stringify(m)});
 message({version:1,type:'presence-ready'});
 assert.equal(client.isPresenceAlarmSupported(),false);
 message({version:1,type:'presence-ready',alarmSupported:true});
 assert.equal(client.isPresenceAlarmSupported(),true);
 ws.onclose();
 assert.equal(client.isPresenceAlarmSupported(),false);
 client.stop();client.start();ws.onopen();
 message({version:1,type:'presence-ready'});
 assert.equal(client.isPresenceAlarmSupported(),false);
 client.stop();
});

test('A11 shared follower rejects stale or unavailable alarm capability',()=>{
 let channel,tick,now=100000;
 const window={navigator:{locks:{request:()=>new Promise(()=>{})}},BroadcastChannel:class{constructor(){channel=this;}close(){}},setInterval(fn){tick=fn;return 1;},clearInterval(){},OSRS_REALTIME:{}};
 runInNewContext(readFileSync(new URL('../public/js/realtime-shared.js',import.meta.url),'utf8'),{window,AbortController,Date:{now:()=>now}});
 const client=window.OSRS_REALTIME_SHARED.createClient();
 client.start();
 const status=(available,alarmSupported)=>channel.onmessage({data:{type:'status',available,alarmSupported}});
 status(true,true);assert.equal(client.isPresenceAlarmSupported(),true);
 now+=15001;assert.equal(client.isPresenceAlarmSupported(),false);
 tick();assert.equal(client.isAvailable(),false);
 status(true,true);assert.equal(client.isPresenceAlarmSupported(),true);
 status(false,true);assert.equal(client.isPresenceAlarmSupported(),false);
 status(true,undefined);assert.equal(client.isPresenceAlarmSupported(),false);
 client.stop();assert.equal(client.isPresenceAlarmSupported(),false);
});

test('A11 idle deferral guard preserves explicit transitions and bounded fallback',()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const guard=source.split('\n').find(line=>line.includes('if(window.OSRS_A11_IDLE_ALARM_ENABLED'));
 assert.ok(guard);
 const evaluate=(overrides={})=>runInNewContext('(function(){'+guard+';return false;})()',{
 window:{OSRS_A11_IDLE_ALARM_ENABLED:true},periodic:true,browserEnabled:false,lastDisabledPresenceConfirmed:true,lastListenerObservation:{count:0,at:990000},lastDisabledPresenceAt:750000,Date:{now:()=>1000000},radioRealtime:{isPresenceAlarmSupported:()=>true},...overrides});
 assert.equal(evaluate(),true);
 for(const overrides of [{periodic:false},{browserEnabled:true},{lastDisabledPresenceConfirmed:false},{lastListenerObservation:{count:1,at:990000}},{lastListenerObservation:{count:0,at:925000}},{lastDisabledPresenceAt:700000},{lastDisabledPresenceAt:1000001},{radioRealtime:{isPresenceAlarmSupported:()=>false}},{window:{OSRS_A11_IDLE_ALARM_ENABLED:false}}])assert.equal(evaluate(overrides),false);
});

test('A11 simulated hour of idle presence with fresh observations',()=>{
 const guard=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8').split('\n').find(line=>line.includes('if(window.OSRS_A11_IDLE_ALARM_ENABLED'));
 for(const size of [1,5,10,25]){
  const simulate=enabled=>{
   let requests=0,last=0;
   for(let now=15000;now<=3600000;now+=15000){
    const defer=runInNewContext('(function(){'+guard+';return false;})()',{
     window:{OSRS_A11_IDLE_ALARM_ENABLED:enabled},periodic:true,browserEnabled:false,lastDisabledPresenceConfirmed:true,lastListenerObservation:{count:0,at:now},lastDisabledPresenceAt:last,Date:{now:()=>now},radioRealtime:{isPresenceAlarmSupported:()=>true}});
    if(!defer&&now-last>=60000){requests+=size;last=now;}
   }
   return requests;
  };
  const before=simulate(false),after=simulate(true);
  assert.equal(before,60*size);assert.equal(after,12*size);
  console.log('A11_IDLE_MODEL '+JSON.stringify({size,before,after,saved:before-after}));
 }
});

test('A11 counts SQL statements for stable idle and active alarm paths',async()=>{
 const {handleRadioListeners}=await import('../src/routes/radio-listeners.mjs');
 for(const count of [0,1,5,10,25]){
  let sql=0;
  const DB={prepare(q){return {bind(){return this;},async first(){sql++;return q.includes('listener_count')?{listener_count:count}:{has_listeners:Number(count>0)};},async run(){sql++;return {meta:{changes:0}};}};},async batch(items){sql+=items.length;return items.map((_,i)=>i===items.length-1?{results:[{count,plugin_count:count,has_listeners:Number(count>0)}]}:{meta:{changes:0}});}};
  const env={...flags,DB,RADIO_EMPTY_STEADY_READY:'true',RADIO_PRESENCE_STEADY_READY:'true'};
  const url=new URL('https://example.test/api/radio/listeners');
  const call=async expiryOnly=>{sql=0;const res=await handleRadioListeners(new Request(url,{method:'POST',body:JSON.stringify({clientId:'synthetic-client-0001',enabled:count>0})}),env,url,null,{expiryOnly});assert.equal(res.status,200);assert.equal((await res.json()).count,count);return sql;};
  const heartbeat=await call(false),alarm=await call(true);
  assert.equal(heartbeat,3);assert.equal(alarm,2);
  console.log('A11_SQL_MODEL '+JSON.stringify({count,heartbeat,alarm}));
 }
});

test('A11 alarm retains reconciliation on cleanup changes or inconsistent status',async()=>{
 const {handleRadioListeners}=await import('../src/routes/radio-listeners.mjs');
 for(const [changes,plugin_count,has_listeners] of [[1,5,1],[0,4,1],[0,5,0]]){
 let reconciled=false;
 const DB={prepare(q){return {bind(){return this;},async first(){reconciled=true;return q.includes('listener_count')?{listener_count:plugin_count}:{has_listeners};},async run(){return {meta:{changes:0}};}};},async batch(items){return items.map((_,i)=>i===items.length-1?{results:[{count:5,plugin_count,has_listeners}]}:{meta:{changes}});}};
 const url=new URL('https://example.test/api/radio/listeners');
 const res=await handleRadioListeners(new Request(url,{method:'POST'}),{...flags,DB,RADIO_EMPTY_STEADY_READY:'true',RADIO_PRESENCE_STEADY_READY:'true'},url,null,{expiryOnly:true});
 assert.equal(res.status,200);assert.equal(reconciled,true);
 }
});
