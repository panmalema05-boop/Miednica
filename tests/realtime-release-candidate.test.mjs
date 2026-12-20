import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {releaseConfigs} from '../scripts/realtime-release-config.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
test('historical A0/A1 candidates match the guarded generator; root is precisely released A3b',()=>{
 const base=read('tests/fixtures/wrangler.phase2.jsonc');
 // This is a local fixture comparison, not a verification of the account.
 const expected=releaseConfigs(base,{namespace:'161167096',tag:'mennica-realtime-20261220-a0',verified:true});
 assert.deepEqual(read('wrangler.realtime-a0.candidate.jsonc'),expected.http);
 assert.deepEqual(read('wrangler.realtime-a1.candidate.jsonc'),expected.radioChat);
 const a2b=structuredClone(expected.radioChat);
 for(const flag of ['RADIO_SKIP_SCHEMA_READY','RADIO_PUBLIC_COALESCE_ENABLED','RADIO_PUBLIC_ATOMIC_READY','RADIO_HEARTBEAT_SCHEMA_READY','RADIO_EXACT_COUNT_SCHEMA_READY','RADIO_PRESENCE_WS_ENABLED','RADIO_PRESENCE_STEADY_READY','RADIO_SNAPSHOT_EXACT_COUNT_READY','RADIO_SNAPSHOT_STEADY_READY'])a2b.vars[flag]='true';
 a2b.build.command='node scripts/build-realtime-release.mjs radio-presence';
 const a3a=structuredClone(a2b);
 a3a.vars.RADIO_TELEMETRY_SCHEMA_READY='true';
 a3a.build.command='node scripts/build-realtime-release.mjs radio-presence-telemetry';
 const a3b=structuredClone(a3a);
 a3b.vars.RADIO_TELEMETRY_REPORTER_READY='true';
 a3b.vars.RADIO_TELEMETRY_WS_ENABLED='true';
 a3b.build.command='node scripts/build-realtime-release.mjs radio-presence-reporter';
 assert.deepEqual(read('wrangler.jsonc'),a3b);
 const normalized=structuredClone(expected.radioChat);
 normalized.vars.REALTIME_ENABLED='false';
 normalized.build.command=expected.http.build.command;
 assert.deepEqual(normalized,expected.http);
 assert.equal(base.main,'worker.js');
 assert.equal(base.migrations,undefined);
});
