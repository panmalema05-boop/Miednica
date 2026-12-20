import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {releaseConfigs} from '../scripts/realtime-release-config.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
test('candidate files exactly match the guarded generator; root equals A1; only realtime flag and asset build change from A0',()=>{
 const base=read('tests/fixtures/wrangler.phase2.jsonc');
 // This is a local fixture comparison, not a verification of the account.
 const expected=releaseConfigs(base,{namespace:'161167096',tag:'mennica-realtime-20261220-a0',verified:true});
 assert.deepEqual(read('wrangler.realtime-a0.candidate.jsonc'),expected.http);
 assert.deepEqual(read('wrangler.realtime-a1.candidate.jsonc'),expected.radioChat);
 assert.deepEqual(read('wrangler.jsonc'),expected.radioChat);
 const normalized=structuredClone(read('wrangler.jsonc'));
 normalized.vars.REALTIME_ENABLED='false';
 normalized.build.command=expected.http.build.command;
 assert.deepEqual(normalized,expected.http);
 assert.equal(base.main,'worker.js');
 assert.equal(base.migrations,undefined);
});
