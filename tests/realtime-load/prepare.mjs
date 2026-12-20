// Generate disposable local-only config and synthetic listener data. Never deploy.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const size=Number(process.argv[2]);
assert.ok([1,10,25,50,100].includes(size),'Unsupported load size');
const config=JSON.parse(readFileSync('wrangler.staging.local.jsonc','utf8').replace(/^\/\/[^\n]*\n/,''));
assert.equal(config.main,'worker.realtime.mjs');
assert.equal(config.d1_databases[0].database_id,'00000000-0000-4000-8000-000000000002');
config.main='tests/realtime-load/metered-worker.mjs';
config.name='miednica-realtime-load-local';
config.d1_databases[0].database_name='miednica-realtime-load-local-db';
config.d1_databases[0].database_id='00000000-0000-4000-8000-000000000003';
for(const flag of ['RADIO_HEARTBEAT_SCHEMA_READY','RADIO_MODERATION_SCHEMA_READY','RADIO_SKIP_SCHEMA_READY','RADIO_PAIRING_SCHEMA_READY','CLUE_WALLET_SCHEMA_READY','RADIO_TELEMETRY_SCHEMA_READY'])config.vars[flag]='true';
for(const flag of ['RADIO_EXACT_COUNT_SCHEMA_READY','RADIO_EXPIRY_SCAN_GUARD_READY','RADIO_PRESENCE_WS_ENABLED','RADIO_PUBLIC_COALESCE_ENABLED','RADIO_PRESENCE_STEADY_READY','REALTIME_RADIO_SCOPE_ENABLED','REALTIME_SCOPE_TAGS_ENABLED'])config.vars[flag]='true';
// All virtual browsers share one loopback runner IP. Capacity follows the real hub default.
// Only this generated local config has a higher per-IP limiter.
config.ratelimits=[{name:'REALTIME_CONNECT_LIMITER',namespace_id:'1004',simple:{limit:1000,period:60}}];
writeFileSync('wrangler.load.ci.jsonc',JSON.stringify(config,null,2));
writeFileSync('realtime-load-seed.sql',`
WITH RECURSIVE ids(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM ids WHERE i<${size})
INSERT INTO radio_listeners(client_id,last_seen) SELECT printf('load-client-%04d',i),unixepoch()*1000 FROM ids;
UPDATE radio_plugin_status SET listener_count=${Math.min(size,50)} WHERE id=1;
UPDATE radio_listener_status SET has_listeners=1 WHERE id=1;
`);

