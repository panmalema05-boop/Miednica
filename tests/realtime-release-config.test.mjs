import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {releaseConfigs} from '../scripts/realtime-release-config.mjs';
const base=JSON.parse(readFileSync(new URL('./fixtures/wrangler.phase2.jsonc',import.meta.url)));
const options={namespace:'987654321',tag:'ci-only-realtime',verified:true};
test('explicit preflight, reject test IDs, existing lifecycle and unverified settings',()=>{
 assert.throws(()=>releaseConfigs(base,{}));
 for(const namespace of ['1001','1003','1004','0','-1','abc'])assert.throws(()=>releaseConfigs(base,{...options,namespace}));
 assert.throws(()=>releaseConfigs(base,{...options,tag:'?'}));
 for(const key of ['migrations','exports','durable_objects','ratelimits','env'])assert.throws(()=>releaseConfigs({...base,[key]:{}},options));
 assert.throws(()=>releaseConfigs({...base,vars:{REALTIME_ENABLED:'true'}},options));
});
test('HTTP rollback and WebSocket version preserve identical bindings; schema and presence disabled',()=>{
 const {http,radioChat}=releaseConfigs(base,options);
 for(const c of [http,radioChat]){
  assert.equal(c.name,base.name);
  assert.equal(c.main,'worker.realtime.mjs');
  assert.deepEqual(c.d1_databases,base.d1_databases);
  assert.deepEqual(c.assets,base.assets);
  assert.deepEqual(c.secrets,base.secrets);
  for(const [k,v] of Object.entries(base.vars))assert.equal(c.vars[k],v);
  for(const [k,v] of Object.entries(c.vars))if(k!=='REALTIME_ENABLED'&&!(k in base.vars))assert.equal(v,'false');
  assert.equal(c.keep_vars,true);
 }
 assert.deepEqual(http.durable_objects,radioChat.durable_objects);
 assert.deepEqual(http.migrations,radioChat.migrations);
 assert.deepEqual(http.ratelimits,radioChat.ratelimits);
 assert.equal(http.vars.REALTIME_ENABLED,'false');
 assert.equal(radioChat.vars.REALTIME_ENABLED,'true');
 assert.match(http.build.command,/ http$/);
 assert.match(radioChat.build.command,/ radio-chat$/);
 assert.equal(base.main,'worker.js');
 assert.equal(base.migrations,undefined);
});
