import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHostedConfig, WORKER_NAME, DATABASE_NAME } from '../scripts/prepare-hosted-staging.mjs';
const account = 'a'.repeat(32);
const uuid = '11223344-5566-4777-8899-aabbccddeeff';
const fixture = {name:DATABASE_NAME,uuid};

test('hosted staging config is closed, isolated and explicitly points to the intended account', () => {
  const c = makeHostedConfig(account,[fixture]);
  assert.equal(c.account_id,account);
  assert.equal(c.name,WORKER_NAME);
  assert.equal(c.workers_dev,false);
  assert.equal(c.preview_urls,false);
  assert.equal(c.routes,undefined);
  assert.equal(c.secrets,undefined);
  assert.equal(c.vars.REALTIME_ENABLED,'false');
  assert.deepEqual(Object.keys(c.vars),['REALTIME_ENABLED']);
  assert.deepEqual(c.d1_databases,[{binding:'DB',database_name:DATABASE_NAME,database_id:uuid}]);
  assert.deepEqual(c.durable_objects.bindings,[{name:'REALTIME_HUB',class_name:'RealtimeHub'}]);
  assert.equal(c.assets.directory,'./dist/staging-public');
});
test('refuses production, local, missing, duplicate and ambiguous DB identities', () => {
  for (const list of [
    [],
    [{name:'choinki-db',uuid}],
    [{name:DATABASE_NAME,uuid:'910d00e7-4932-4e1d-88c1-2418fc0296d7'}],
    [{name:DATABASE_NAME,uuid:'00000000-0000-4000-8000-000000000002'}],
    [{name:DATABASE_NAME,uuid:'invalid'}],
    [fixture,fixture],
    [fixture,{name:'unexpected',uuid}]
  ]) assert.throws(()=>makeHostedConfig(account,list));
  assert.throws(()=>makeHostedConfig('',[fixture]));
  assert.throws(()=>makeHostedConfig(account,{result:[fixture]}));
});
