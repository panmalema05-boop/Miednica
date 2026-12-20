import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioQueue} from '../src/routes/radio-queue.mjs';

for (const previous of [0,1]) {
 test('radio listener status with previous '+previous, async()=>{
  let status=previous, writes=0, updates=0;
  const DB={prepare(sql){
   let args=[];
   return {bind(...values){args=values;return this;},
    async first(){
     if(sql.includes('COUNT(*) AS count FROM radio_listeners')) return {count:2};
     if(sql.includes('SELECT has_listeners')) return {has_listeners:status};
     return null;
    },
    async all(){return {results:[]};},
    async run(){
     if(sql.startsWith('UPDATE radio_listener_status')){
      updates++;
      assert.match(sql,/AND has_listeners IS NOT \?/);
      assert.deepEqual(args,[1,1]);
      if(status!==args[1]){status=args[0];writes++;}
     }
     return {meta:{changes:0}};
    }
   };
  }};
  const url=new URL('https://example.test/api/radio');
  const response=await handleRadioQueue(new Request(url),{DB},url,async()=>{});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.listenerCount,2);
  assert.deepEqual(body.queue,[]);
  assert.equal(body.state,null);
  assert.equal(updates,1);
  assert.equal(writes,previous===1?0:1);
  assert.equal(status,1);
 });
}
