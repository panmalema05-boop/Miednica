// Configuration generator only. Never creates resources, deploys or runs SQL.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

export const WORKER_NAME = 'miednica-optimization-staging';
export const DATABASE_NAME = 'miednica-optimization-staging-db';
export const OUTPUT = 'wrangler.staging.hosted.generated.jsonc';
const PRODUCTION_DB = '910d00e7-4932-4e1d-88c1-2418fc0296d7';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function makeHostedConfig(accountId, databases) {
  assert.match(accountId, /^[a-f0-9]{32}$/i, 'Explicit Cloudflare account ID required');
  assert.ok(Array.isArray(databases), 'Expected wrangler d1 list --json array');
  const matches = databases.filter(row => row?.name === DATABASE_NAME);
  assert.equal(matches.length, 1, 'Expected exactly one newly created staging database by name');
  const uuid = matches[0].uuid;
  assert.equal(typeof uuid, 'string', 'Missing staging D1 UUID');
  assert.match(uuid, UUID, 'Invalid staging D1 UUID');
  assert.notEqual(uuid.toLowerCase(), PRODUCTION_DB, 'Production D1 is forbidden');
  assert.ok(!uuid.startsWith('00000000-0000-'), 'Disposable local D1 UUID is forbidden');
  assert.equal(databases.filter(row => row?.uuid?.toLowerCase() === uuid.toLowerCase()).length, 1, 'Ambiguous database UUID');
  // Closed by default: do NOT expose a route or preview before protection is verified.
  // Readiness flags require a separate schema rehearsal on this exact database.
  return {
    name: WORKER_NAME,
    account_id: accountId,
    main: 'worker.realtime.mjs',
    compatibility_date: '2026-12-01',
    workers_dev: false,
    preview_urls: false,
    assets: { directory: './dist/staging-public', binding: 'ASSETS', run_worker_first: ['/radio-banned.html'] },
    vars: { REALTIME_ENABLED: 'false' },
    d1_databases: [{ binding: 'DB', database_name: DATABASE_NAME, database_id: uuid }],
    durable_objects: { bindings: [{ name: 'REALTIME_HUB', class_name: 'RealtimeHub' }] },
    migrations: [{ tag: 'v1', new_sqlite_classes: ['RealtimeHub'] }],
    ratelimits: [{ name: 'REALTIME_CONNECT_LIMITER', namespace_id: '20261220', simple: { limit: 10, period: 60 } }]
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert.equal(process.argv.length, 4, 'Usage: node scripts/prepare-hosted-staging.mjs ACCOUNT_ID D1_LIST_JSON_FILE');
  const result = makeHostedConfig(process.argv[2], JSON.parse(readFileSync(process.argv[3], 'utf8')));
  writeFileSync(OUTPUT, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  console.log('Prepared closed staging config only; no deploy or database mutation:', OUTPUT);
}
