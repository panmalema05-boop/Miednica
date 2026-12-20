import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureRadioBanTables} from '../src/storage/radio-moderation.mjs';
test('moderation storage retains three idempotent statements',async()=>{
 const statements=[];
 await ensureRadioBanTables({DB:{prepare(q){statements.push(q);return {run:async()=>{}}}}});
 assert.equal(statements.length,3);
 assert.match(statements[0],/CREATE TABLE IF NOT EXISTS radio_banned_tracks/);
 assert.match(statements[1],/CREATE TABLE IF NOT EXISTS radio_ban_history/);
 assert.match(statements[2],/CREATE INDEX IF NOT EXISTS idx_radio_ban_history_created/);
});
