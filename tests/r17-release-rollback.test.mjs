import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
test('R17 rollback retains R16c D1, Durable Object, secrets and all previous feature flags',()=>{
 const previous=read('wrangler.r16c.candidate.jsonc'),candidate=read('wrangler.r17.candidate.jsonc');
 assert.equal(candidate.vars.PLUGIN_TRACK_WS_ENABLED,'true');
 assert.equal(candidate.vars.RADIO_TELEMETRY_FIFTEEN_SECONDS_ENABLED,'true');
 assert.equal(candidate.build.command,'node scripts/build-realtime-release.mjs radio-r17');
 const restored=structuredClone(candidate);
 delete restored.vars.PLUGIN_TRACK_WS_ENABLED;
 delete restored.vars.RADIO_TELEMETRY_FIFTEEN_SECONDS_ENABLED;
 restored.build=previous.build;
 assert.deepEqual(restored,previous);
});
