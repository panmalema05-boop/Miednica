import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {ensureRadioBanTables} from '../src/storage/radio-moderation.mjs';

for(const existingColumn of [false,true]){
 test('moderation migration preserves data; existing column='+existingColumn,async()=>{
  const db=new DatabaseSync(':memory:');
  try{
   db.exec('CREATE TABLE radio_queue(id INTEGER PRIMARY KEY'+(existingColumn?', queue_position INTEGER':'')+'); INSERT INTO radio_queue(id) VALUES (1)');
   let statements=0;
   const DB={prepare(sql){return {
    async all(){statements++;return {results:db.prepare(sql).all()};},
    async run(){statements++;return {meta:db.prepare(sql).run()};}
   };}};
   await ensureRadioBanTables({DB});
   assert.equal(statements,existingColumn?4:5);
   db.exec("UPDATE radio_queue SET queue_position=42 WHERE id=1; INSERT INTO radio_banned_tracks(video_id,title,banned_by_role,banned_at) VALUES ('video','title','admin',1); INSERT INTO radio_ban_history(video_id,title,action,actor_role,created_at) VALUES ('video','title','ban','admin',1)");
   const migration=readFileSync(new URL('../migrations/0002_radio_moderation_schema.sql',import.meta.url),'utf8');
   db.exec(migration);db.exec(migration);
   assert.equal(db.prepare('SELECT queue_position FROM radio_queue').get().queue_position,42);
   assert.equal(db.prepare('SELECT COUNT(*) AS count FROM radio_banned_tracks').get().count,1);
   assert.equal(db.prepare('SELECT COUNT(*) AS count FROM radio_ban_history').get().count,1);
   assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_radio_ban_history_created'").get());
   statements=0;
   await ensureRadioBanTables({DB});
   const legacy=statements;
   statements=0;
   await ensureRadioBanTables({DB,RADIO_MODERATION_SCHEMA_READY:'true'});
   assert.equal(legacy,4);assert.equal(statements,0);
   console.log('MODERATION_SQL_AUDIT',JSON.stringify({legacy,migrated:statements}));
  }finally{db.close();}
 });
}
