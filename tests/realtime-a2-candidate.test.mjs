import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stagingHtml} from '../scripts/staging-profile.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
test('A2 remains optional; public-only A2a and exact presence A2b keep all bindings',()=>{
 const base=read('wrangler.jsonc'),a=read('wrangler.realtime-a2a.candidate.jsonc'),b=read('wrangler.realtime-a2b.candidate.jsonc');
 assert.equal(base.vars.REALTIME_ENABLED,'true');
 assert.equal(base.vars.RADIO_PUBLIC_COALESCE_ENABLED,'false');assert.equal(base.vars.RADIO_PRESENCE_WS_ENABLED,'false');
 const enabledA=['RADIO_SKIP_SCHEMA_READY','RADIO_PUBLIC_COALESCE_ENABLED','RADIO_PUBLIC_ATOMIC_READY'];
 const enabledB=['RADIO_HEARTBEAT_SCHEMA_READY','RADIO_EXACT_COUNT_SCHEMA_READY','RADIO_PRESENCE_WS_ENABLED','RADIO_PRESENCE_STEADY_READY','RADIO_SNAPSHOT_EXACT_COUNT_READY','RADIO_SNAPSHOT_STEADY_READY'];
 const expectedA=structuredClone(base);for(const k of enabledA)expectedA.vars[k]='true';assert.deepEqual(a,expectedA);
 const expectedB=structuredClone(a);for(const k of enabledB)expectedB.vars[k]='true';expectedB.build.command='node scripts/build-realtime-release.mjs radio-presence';assert.deepEqual(b,expectedB);
 const html=stagingHtml('<html><head></head></html>','radio-presence');
 assert.deepEqual([...html.matchAll(/window\.OSRS_([A-Z_]+)_ENABLED=true;/g)].map(m=>m[1]),['REALTIME_RADIO','REALTIME_CHAT','PRESENCE_WS']);
});
