import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioListeners} from '../src/routes/radio-listeners.mjs';

for(const [previous,count] of [[0,1],[1,2],[4,5],[9,10],[14,15],[24,25],[49,51],[50,52],[2,2],[1,0]]){
 test('heartbeat announcements '+previous+' -> '+count,async()=>{
  const events=[],endEvents=[];
  let statusWrites=0, pluginCount=previous;
  const DB={prepare(sql){
   let args=[];
   return {bind(...values){args=values;return this;},
    async first(){
     if(sql.includes('COUNT(*) AS count FROM radio_listeners'))return {count};
     if(sql.includes('SELECT listener_count FROM radio_plugin_status'))return {listener_count:pluginCount};
     if(sql.includes('SELECT has_listeners'))return {has_listeners:previous>0?1:0};
     throw Error('Unexpected read: '+sql);
    },
    async run(){
     if(sql.startsWith('UPDATE radio_plugin_status')){assert.equal(args[1],pluginCount);pluginCount=args[0];return {meta:{changes:1}};}
     if(sql.startsWith('INSERT INTO radio_plugin_listener_events'))events.push(args[0]);
     if(sql.startsWith('INSERT INTO radio_plugin_events'))endEvents.push(args[0]);
     if(sql.startsWith('UPDATE radio_listener_status')){
      assert.match(sql,/AND has_listeners IS NOT \?/);
      assert.deepEqual(args,[count>0?1:0,count>0?1:0]);
      statusWrites+=Number((previous>0)!==(count>0));
     }
     return {meta:{changes:0}};
    }
   };
  },async batch(){return [];}};
  const url=new URL('https://example.test/api/radio/listeners');
  const response=await handleRadioListeners(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:'test-client-123',enabled:count>0})}),{DB},url);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{success:true,count});
  assert.equal(events.length,Math.max(0,Math.min(count,50)-Math.min(previous,50)));
  assert.equal(pluginCount,Math.min(count,50));
  assert.equal(endEvents.length,previous>0&&count===0?1:0);
  assert.equal(statusWrites,Number((previous>0)!==(count>0)));
  if(count===1)assert.match(events[0],/Ktos rozkreca imprezke/);
  if(count===2&&previous===1)assert.match(events[0],/Impreza sie rozkreca/);
  if(count===25)assert.match(events[0],/Ale tlumy/);
  if(count===51)assert.match(events[0],/Mennica w najlepsze/);
  if(count===0)assert.match(endEvents[0],/Imprezka dobiegla konca/);
 });
}
