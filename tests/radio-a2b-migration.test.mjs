import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {exactListenerCountSchema} from '../scripts/radio-exact-count-schema.mjs';

const migration=readFileSync(new URL('../migrations-realtime-a2b/0001_radio_listener_exact_count.sql',import.meta.url),'utf8');
const config=JSON.parse(readFileSync(new URL('../wrangler.realtime-a2b-migration.jsonc',import.meta.url)));
const setup=db=>db.exec('CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL); CREATE INDEX idx_radio_listeners_last_seen ON radio_listeners(last_seen);');
const count=db=>db.prepare('SELECT count FROM radio_listener_exact_count WHERE id=1').get().count;
const verify=db=>assert.equal(count(db),db.prepare('SELECT COUNT(*) AS n FROM radio_listeners').get().n);
const atomic=(db,sql)=>{db.exec('BEGIN');try{db.exec(sql);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}};
test('manual SQL is the tested canonical schema; isolated config cannot deploy Worker',()=>{
 assert.equal(migration,exactListenerCountSchema.map(s=>s+';').join('\n')+'\n');
 assert.equal(config.main,undefined);
 assert.equal(config.d1_databases.length,1);
 assert.equal(config.d1_databases[0].migrations_dir,'migrations-realtime-a2b');
 assert.equal(config.d1_databases[0].migrations_table,'mennica_a2b_migrations');
});
for(const n of [0,1,10,25,50,100])test('atomic migration and parity at '+n+' listeners',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  setup(db);
  const insert=db.prepare('INSERT INTO radio_listeners VALUES (?,?) ON CONFLICT(client_id) DO UPDATE SET last_seen=excluded.last_seen');
  for(let i=0;i<n;i++)insert.run('old'+i,i);
  atomic(db,migration);verify(db);assert.equal(count(db),n);
  atomic(db,migration);verify(db);
  insert.run('new',1000);verify(db);assert.equal(count(db),n+1);
  insert.run('new',2000);verify(db);assert.equal(count(db),n+1);
  db.exec('DELETE FROM radio_listeners WHERE last_seen<1000');verify(db);assert.equal(count(db),1);
  db.exec("DELETE FROM radio_listeners WHERE client_id='new'");verify(db);assert.equal(count(db),0);
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name='idx_radio_listeners_last_seen'").get());
 }finally{db.close()}
});
test('migration errors roll back schema and preserve listeners',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  setup(db);db.exec("INSERT INTO radio_listeners VALUES ('a',1)");
  assert.throws(()=>atomic(db,migration+'\nINSERT INTO missing_table VALUES(1);'));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'radio_listener_exact_%'").get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM radio_listeners').get().n,1);
 }finally{db.close()}
});
