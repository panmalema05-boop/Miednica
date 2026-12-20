import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureClanAchievementTables} from '../src/storage/achievements.mjs';
test('achievement storage preserves initialization sequence',async()=>{
 const sql=[];
 await ensureClanAchievementTables({DB:{prepare(q){sql.push(q);return {run:async()=>{}}}}});
 assert.equal(sql.length,15);
 assert.match(sql[5],/CREATE TABLE IF NOT EXISTS clan_monthly_gp_reset_state/);
 assert.match(sql[6],/INSERT OR IGNORE INTO clan_monthly_gp_reset_state/);
 assert.match(sql[0],/CREATE TABLE IF NOT EXISTS clan_achievements/);
 assert.match(sql.at(-1),/CREATE TABLE IF NOT EXISTS radio_plugin_pairings/);
 assert.ok(sql.every(q=>/^(CREATE|INSERT OR IGNORE)/.test(q)));
});
