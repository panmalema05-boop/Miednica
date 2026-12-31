import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleAchievements } from '../src/routes/achievements.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const url = new URL('https://example.test/api/clan/achievements/events');
const token = 'a'.repeat(48);
const rawMessage = 'Klanowicz received a drop: Abyssal whip (123,456 coins).';
const sourceTimestamp = 1800000000;
const eventKey = hash(sourceTimestamp + '|' + rawMessage);
const row = { id: 42, category: 'DROP', player_name: 'Klanowicz', item_name: 'Abyssal whip',
  value_gp: 123456, share_token_hash: null, share_owner_token_hash: null, share_token_used_at: null };
const body = { token, eventKey, category: 'DROP', playerName: 'Klanowicz', localPlayerName: 'Raportujacy',
  itemName: 'Abyssal whip', sourceName: '', rawMessage, sourceTimestamp, valueGp: 123456 };
function fixture({ fast = 'true', ready = 'true', paired = true, existing = row, insertChanges = 0 } = {}) {
  const calls = [];
  let lookupCount = 0, shareHashes = null;
  const env = {
    ACHIEVEMENT_INGEST_FAST_DUPLICATE_ENABLED: fast,
    ACHIEVEMENT_INGEST_SCHEMA_READY: ready,
    DB: { prepare(sql) {
      let args = [];
      const record = method => calls.push({ sql, method, args });
      return { bind(...values) { args = values; return this; },
        async first() {
          record('first');
          if (sql.startsWith('SELECT token_hash FROM radio_plugin_pairings')) return paired ? { token_hash: hash(token) } : null;
          if (sql.includes('FROM clan_achievements WHERE event_key = ?')) {
            lookupCount++;
            return (fast === 'true' && lookupCount === 1) ? existing : (existing || row);
          }
          if (sql.includes('SELECT share_token_hash, share_owner_token_hash')) return shareHashes;
          if (sql.includes('FROM clan_weekly_reset_state') || sql.includes("category IN ('DROP', 'RAID_DROP')")) return null;
          throw Error('Unexpected read: ' + sql);
        },
        async run() {
          record('run');
          if (sql.startsWith('CREATE ') || sql.includes('INSERT OR IGNORE INTO clan_monthly_gp_reset_state') ||
              sql.includes('INSERT OR IGNORE INTO clan_weekly_reset_state') || sql.includes('INSERT OR IGNORE INTO clan_weekly_record_reset_state'))
            return { meta: { changes: 0 } };
          if (sql.startsWith('INSERT OR IGNORE INTO clan_achievements')) return { meta: { changes: insertChanges } };
          if (sql.startsWith('UPDATE clan_achievements SET share_token_hash')) {
            shareHashes = { share_token_hash: args[0], share_owner_token_hash: args[1], share_token_used_at: null };
            return { meta: { changes: 1 } };
          }
          throw Error('Unexpected write: ' + sql);
        }
      };
    } }
  };
  return { calls, env };
}
async function submit(env, overrides = {}) {
  return handleAchievements(new Request(url, { method: 'POST', body: JSON.stringify({ ...body, ...overrides }) }), env, url);
}
test('R84b non-owner duplicate: two indexed reads and identical API response', async () => {
  const { env, calls } = fixture();
  const response = await submit(env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, achievementId: 42, duplicate: true, canShare: false, shareToken: null });
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.method === 'first'));
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});
test('R84b owner arriving after another reporter can still Share', async () => {
  const { env, calls } = fixture();
  const response = await submit(env, { localPlayerName: 'Klanowicz' });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, achievementId: 42, duplicate: true, canShare: true,
    shareToken: hash('mennica-clan-drop-share:' + eventKey + ':' + token) });
  assert.equal(calls.length, 4);
  assert.match(calls[2].sql, /^UPDATE clan_achievements/);
});
test('R84b invalid pairing stops before looking up an event', async () => {
  const { env, calls } = fixture({ paired: false });
  assert.equal((await submit(env)).status, 401);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /radio_plugin_pairings/);
});
test('R84b invalid event key does not read or write D1 with schema ready', async () => {
  const { env, calls } = fixture();
  assert.equal((await submit(env, { eventKey: 'b'.repeat(64) })).status, 400);
  assert.equal(calls.length, 0);
});
test('R84b no verified schema retains lazy initialization', async () => {
  const { env, calls } = fixture({ ready: 'false' });
  const response = await submit(env);
  assert.equal(response.status, 200);
  assert.equal(calls.length, 17);
  assert.match(calls[0].sql, /^CREATE TABLE IF NOT EXISTS clan_achievements/);
});
test('R84b flag off retains original duplicate path and initialization', async () => {
  const { env, calls } = fixture({ fast: 'false' });
  const response = await submit(env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).duplicate, true);
  assert.equal(calls.length, 21);
  assert.ok(calls.some(call => call.sql.startsWith('INSERT OR IGNORE INTO clan_achievements')));
});
test('R84b absent event keeps legacy insert and ranking path', async () => {
  const { env, calls } = fixture({ existing: null, insertChanges: 1 });
  const response = await submit(env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).duplicate, false);
  assert.ok(calls.some(call => call.sql.startsWith('INSERT OR IGNORE INTO clan_achievements')));
  assert.ok(calls.some(call => call.sql.startsWith('SELECT top_reset_at')));
  assert.equal(calls.filter(call => call.sql.includes('FROM clan_achievements WHERE event_key = ?')).length, 2);
});
test('R84b concurrently inserted event still uses UNIQUE insert outcome', async () => {
  const { env, calls } = fixture({ existing: null, insertChanges: 0 });
  const response = await submit(env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).duplicate, true);
  assert.equal(calls.filter(call => call.sql.startsWith('INSERT OR IGNORE INTO clan_achievements')).length, 1);
});
