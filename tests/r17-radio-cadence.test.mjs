import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readRealtimeSkipStatus} from '../src/realtime/skip-status.mjs';
test('R17 SKIP: scoped votes, expired listeners, revoked token and changed track, no writes',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec("CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER); CREATE TABLE radio_state(id INTEGER PRIMARY KEY,video_id TEXT,started_at INTEGER); CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY,client_id TEXT); CREATE TABLE radio_plugin_revocations(token_hash TEXT PRIMARY KEY); CREATE TABLE radio_skip_votes(client_id TEXT,video_id TEXT,started_at INTEGER); INSERT INTO radio_state VALUES(1,'abcdefghijk',1000); INSERT INTO radio_listeners VALUES('a',100000),('b',100000),('c',54999); INSERT INTO radio_skip_votes VALUES('a','abcdefghijk',1000),('c','abcdefghijk',1000);");
 const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64);
 for(const [hash,id] of [[a,'a'],[b,'b'],[c,'c']])sql.prepare('INSERT INTO radio_plugin_pairings VALUES(?,?)').run(hash,id);
 let reads=0;
 const db={prepare(q){assert.match(q,/^SELECT /);reads++;return {bind(...args){return {first:async()=>sql.prepare(q).get(...args)}}}}};
 assert.deepEqual(await readRealtimeSkipStatus(db,a,'abcdefghijk',1000,100000),{active:true,votes:1,listeners:2,voted:true});
 assert.deepEqual(await readRealtimeSkipStatus(db,b,'abcdefghijk',1000,100000),{active:true,votes:1,listeners:2,voted:false});
 assert.equal((await readRealtimeSkipStatus(db,c,'abcdefghijk',1000,100000)).active,false);
 assert.equal((await readRealtimeSkipStatus(db,a,'abcdefghijk',1001,100000)).trackChanged,true);
 sql.prepare('INSERT INTO radio_plugin_revocations VALUES(?)').run(a);
 assert.equal((await readRealtimeSkipStatus(db,a,'abcdefghijk',1000,100000)).active,false);
 assert.equal(reads,5);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM radio_skip_votes').get().n,2);
 await assert.rejects(readRealtimeSkipStatus(db,'invalid','abcdefghijk',1000,100000));
 sql.close();
});
test('R17 steady telemetry workload arithmetic (not live load)',()=>{
 for(const clients of [1,5,10,25]){
 const before=clients*720,after=clients*240;
 assert.equal(before-after,clients*480);
 console.log(JSON.stringify({clients,before,after,saved:before-after,assumption:'one independent reporter per client; stable playback for one hour'}));
 }
});
