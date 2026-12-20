import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureRadioBanTables} from '../src/storage/radio-moderation.mjs';

for (const existing of [true,false]) {
 test('moderation storage preserves schema with queue_position '+(existing?'present':'missing'),async()=>{
  const statements=[];
  await ensureRadioBanTables({DB:{prepare(q){return {
   all:async()=>{statements.push(q);assert.equal(q,'PRAGMA table_info(radio_queue)');return {results:existing?[{name:'queue_position'}]:[]};},
   run:async()=>{statements.push(q);}
  };}}});
  assert.equal(statements.length,existing?4:5);
  if(!existing) assert.match(statements[1],/ALTER TABLE radio_queue ADD COLUMN queue_position INTEGER/);
  assert.match(statements.at(-3),/CREATE TABLE IF NOT EXISTS radio_banned_tracks/);
  assert.match(statements.at(-2),/CREATE TABLE IF NOT EXISTS radio_ban_history/);
  assert.match(statements.at(-1),/CREATE INDEX IF NOT EXISTS idx_radio_ban_history_created/);
 });
}
