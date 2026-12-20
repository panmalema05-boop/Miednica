import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('only confirmed idle presence may skip; active, stale, failed and explicit transitions still send',()=>{
 const helper=vm.runInNewContext(readFileSync(new URL('../public/js/radio-presence.js',import.meta.url),'utf8')+';OSRS_RADIO_PRESENCE');
 const base={periodic:true,browserEnabled:false,confirmed:true,observation:{count:0,at:1000},now:16000};
 assert.equal(helper.shouldSkipIdleHeartbeat(base),true);
 for(const override of [{periodic:false},{browserEnabled:true},{confirmed:false},{observation:null},{observation:{count:1,at:1000}},{now:21000},{now:0}]){
  assert.equal(helper.shouldSkipIdleHeartbeat({...base,...override}),false);
 }
});
