import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

test('skip migration preserves votes and prevents duplicate votes',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const migration=readFileSync(new URL('../migrations/0003_radio_skip_schema.sql',import.meta.url),'utf8');
  db.exec(migration);
  const insert=db.prepare('INSERT INTO radio_skip_votes(client_id,video_id,started_at,voted_at) VALUES (?,?,?,?)');
  insert.run('client-a','video-a',100,101);
  db.exec(migration);
  assert.throws(()=>insert.run('client-a','video-a',100,102),/UNIQUE constraint failed/);
  insert.run('client-b','video-a',100,103);
  insert.run('client-a','video-a',200,201);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM radio_skip_votes WHERE video_id=? AND started_at=?').get('video-a',100).count,2);
  assert.equal(db.prepare('SELECT voted_at FROM radio_skip_votes WHERE client_id=? AND video_id=? AND started_at=?').get('client-a','video-a',100).voted_at,101);
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_radio_skip_votes_track'").get());
 }finally{db.close();}
});
