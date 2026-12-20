import test from 'node:test';
import assert from 'node:assert/strict';
import {handleWeeklyReset} from '../src/routes/weekly-reset.mjs';
test('weekly reset requires admin before database writes',async()=>{
 const url=new URL('https://example.test/api/admin/clan/weekly-reset');
 const r=await handleWeeklyReset(new Request(url,{method:'POST',body:'{}'}),{},url);
 assert.equal(r.status,401);
 assert.equal(await handleWeeklyReset(new Request(url),{},url),null);
});

function mockDatabase() {
 const batches = [];
 const statements = [];
 const DB = {
  prepare(sql) {
   statements.push(sql);
   return {
    sql, args: [],
    bind(...args) { this.args = args; return this; },
    async first() { return sql.includes('admin_sessions') ? { token_hash: 'valid' } : null; },
    async run() { return { success: true }; }
   };
  },
  async batch(items) { batches.push(items); return items.map(() => ({ success: true })); }
 };
 return { DB, batches, statements };
}
const resetUrl = new URL('https://example.test/api/admin/clan/weekly-reset');
function adminReset(mode, confirm = false) {
 return new Request(resetUrl, { method: 'POST', headers: { Cookie: '__Host-admin_session=test-token', 'Content-Type': 'application/json' }, body: JSON.stringify({mode, confirm}) });
}
test('all requires explicit confirmation', async () => {
 const env = mockDatabase();
 const r = await handleWeeklyReset(adminReset('all'), env, resetUrl);
 assert.equal(r.status, 400);
 assert.equal(env.batches.length, 0);
 assert.equal(env.statements.some(sql => /^DELETE FROM/.test(sql)), false);
});
test('all deletes achievement and photo data and resets counters atomically', async () => {
 const env = mockDatabase();
 const r = await handleWeeklyReset(adminReset('all', true), env, resetUrl);
 assert.equal(r.status, 200);
 assert.equal((await r.json()).mode, 'all');
 assert.equal(env.batches.length, 1);
 const sql = env.batches[0].map(x => x.sql);
 assert.deepEqual(sql.slice(0,5), [
  'DELETE FROM clan_drop_photo_chunks', 'DELETE FROM clan_drop_photos',
  'DELETE FROM clan_achievements', 'DELETE FROM clan_weekly_player_entries',
  'DELETE FROM clan_monthly_player_entries'
 ]);
 assert.equal(sql.length, 9);
 for (const table of ['clan_weekly_reset_state','clan_weekly_aggregate_record','clan_weekly_record_reset_state','clan_monthly_gp_reset_state']) {
  assert.ok(sql.some(s => s.startsWith('UPDATE ' + table + ' ')));
 }
 assert.ok(sql.every(s => !s.includes('radio_plugin_pairings') && !s.includes('sqlite_sequence')));
});
test('liczniki preserves history and screenshots', async () => {
 const env = mockDatabase();
 const r = await handleWeeklyReset(adminReset('liczniki'), env, resetUrl);
 assert.equal(r.status, 200);
 assert.equal(env.batches.length, 1);
 assert.equal(env.batches[0].length, 4);
 assert.ok(env.batches[0].every(s => s.sql.startsWith('UPDATE ')));
});
