import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {handleRadioQueue} from '../src/routes/radio-queue.mjs';
import {handleRadioAdminStatus} from '../src/routes/radio-admin-status.mjs';
import {handleClueWallet} from '../src/routes/clue-wallet.mjs';
import {handleDropPhotos} from '../src/routes/drop-photos.mjs';
import {ensureRadioBanTables} from '../src/storage/radio-moderation.mjs';
import {sha256} from '../src/auth.mjs';

function fixture(t) {
 const db=new DatabaseSync(':memory:'), logs=[];
 t.after(()=>db.close());
 const env={DB:{prepare(sql){
  let args=[];
  const runop=(type)=>{const entry={sql,type,changes:0};logs.push(entry);const statement=db.prepare(sql);if(type==='first')return statement.get(...args)??null;if(type==='all')return {results:statement.all(...args)};const result=statement.run(...args);entry.changes=Number(result.changes);return {meta:{changes:entry.changes,last_row_id:Number(result.lastInsertRowid)}};};
  return {bind(...values){args=values;return this;},async first(){return runop('first')},async all(){return runop('all')},async run(){return runop('run')}};
 },async batch(statements){db.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}}};
 return {db,env,logs};
}
function request(path,cookie=''){const url=new URL('https://example.test'+path);return [new Request(url,{headers:cookie?{Cookie:cookie}:{}}),url];}
const walletToken='a'.repeat(64);
const client='listener-00000001';
async function seedRadio(f,n) {
 const {db}=f;
 db.exec("CREATE TABLE radio_queue (id INTEGER PRIMARY KEY, video_id TEXT, title TEXT, thumbnail_url TEXT, requested_by TEXT, status TEXT, created_at INTEGER); CREATE TABLE radio_state (id INTEGER PRIMARY KEY, current_queue_id INTEGER, video_id TEXT, started_at INTEGER, updated_at INTEGER); CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER);");
 const now=Date.now();db.prepare("INSERT INTO radio_queue VALUES(1,'abcdefghijk','Current',NULL,'Player','playing',?)").run(now);
 db.prepare("INSERT INTO radio_queue VALUES(2,'lmnopqrstuv','Next',NULL,'Player','queued',?)").run(now);
 db.prepare("INSERT INTO radio_state VALUES(1,1,'abcdefghijk',?,?)").run(now,now);
 for(let i=0;i<n;i++)db.prepare('INSERT INTO radio_listeners VALUES(?,?)').run(i===0?client:'listener-'+String(i+1).padStart(8,'0'),now);
}
async function callRadio(f,handler=handleRadioQueue){
 const [req,url]=request('/api/radio?clientId='+client,'__Host-clue_wallet='+walletToken);
 const response=await handler(req,f.env,url,()=>ensureRadioBanTables(f.env));
 assert.equal(response.status,200,await response.clone().text());assert.equal(response.headers.get('cache-control'),'no-store');return response.json();
}
test('legacy cold schema restores itself; warm snapshots retain exact count, private wallet and votes',async t=>{
 const f=fixture(t);await seedRadio(f,2);
 const first=await callRadio(f);assert.equal(first.listenerCount,2);assert.equal(first.queue.length,1);
 f.db.prepare('INSERT INTO clue_skip_balances(token_hash,balance,hard_balance,updated_at) VALUES(?,?,?,?)').run(await sha256(walletToken),2,1,Date.now());
 f.db.prepare('INSERT INTO radio_plugin_pairings VALUES(?,?,?)').run('pair-hash',client,Date.now());f.db.prepare('INSERT INTO radio_plugin_nicks VALUES(?,?)').run('pair-hash','Player');
 const start=f.db.prepare('SELECT started_at FROM radio_state').get().started_at;
 f.db.prepare('INSERT INTO radio_skip_votes VALUES(?,?,?,?)').run(client,'abcdefghijk',start,Date.now());
 f.db.prepare('INSERT INTO radio_queue_skip_votes VALUES(?,?,?)').run(client,2,Date.now());
 f.logs.length=0;
 const second=await callRadio(f);assert.equal(second.listenerCount,2);assert.equal(second.clueSkipBalance,3);assert.equal(second.pairedNick,'Player');assert.equal(second.skipVotedByMe,true);assert.equal(second.queue[0].skipVotedByMe,1);assert.equal(second.queue[0].skipVoteCount,1);
 assert.equal(f.logs.length,10);
 assert.ok(!f.logs.some(l=>/^(CREATE|ALTER|PRAGMA|INSERT OR IGNORE)/i.test(l.sql)));
 assert.equal(f.logs.find(l=>l.sql.startsWith('UPDATE radio_listener_status')).changes,0);
 // A different browser cannot inherit the first browser's votes, pairing or wallet.
 const [other,otherUrl]=request('/api/radio?clientId=listener-other-123');
 const privateResult=await (await handleRadioQueue(other,f.env,otherUrl,()=>ensureRadioBanTables(f.env))).json();
 assert.equal(privateResult.pairedNick,undefined);assert.equal(privateResult.clueSkipBalance,0);assert.equal(privateResult.skipVotedByMe,false);assert.equal(privateResult.queue[0].skipVotedByMe,0);
 // Revocation and last-listener cleanup continue to be reflected immediately.
 f.db.exec("DELETE FROM radio_plugin_pairings; DELETE FROM radio_listeners;");
 const last=await callRadio(f);assert.equal(last.listenerCount,0);assert.equal(last.state,null);assert.deepEqual(last.queue,[]);assert.equal(last.pairedNick,undefined);
});
test('photo fast path preserves byte ordering, 404 for orphan, and repairs missing tables',async t=>{
 const f=fixture(t);
 const [req,url]=request('/api/clan/drops/image?id=1');
 assert.equal((await handleDropPhotos(req,f.env,url)).status,404);
 f.db.exec("INSERT INTO clan_drop_photos VALUES(1,1,'d1:fixture',1);");
 f.db.prepare('INSERT INTO clan_drop_photo_chunks VALUES(?,?,?)').run(1,1,Uint8Array.from([13,10,26,10]));
 f.db.prepare('INSERT INTO clan_drop_photo_chunks VALUES(?,?,?)').run(1,0,Uint8Array.from([137,80,78,71]));
 f.logs.length=0;
 const response=await handleDropPhotos(req,f.env,url);assert.equal(response.status,200);assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[137,80,78,71,13,10,26,10]);assert.equal(response.headers.get('cache-control'),'public, max-age=60');assert.equal(f.logs.length,1);
 f.db.exec('DELETE FROM clan_drop_photos;');f.logs.length=0;
 assert.equal((await handleDropPhotos(req,f.env,url)).status,404);assert.equal(f.logs.length,1);
});
test('wallet cold legacy column, creation and warm no-write read; anonymous admin and expired admin/DJ',async t=>{
 const f=fixture(t);
 f.db.exec('CREATE TABLE clue_skip_balances(token_hash TEXT PRIMARY KEY,balance INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL); CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER); CREATE TABLE dj_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);');
 const [req,url]=request('/api/clue/balance','__Host-clue_wallet='+walletToken);
 assert.deepEqual(await (await handleClueWallet(req,f.env,url,async()=>{})).json(),{balance:0,hardBalance:0});
 f.db.exec('UPDATE clue_skip_balances SET balance=2,hard_balance=1;');f.logs.length=0;
 assert.deepEqual(await (await handleClueWallet(req,f.env,url,async()=>{})).json(),{balance:2,hardBalance:1});assert.equal(f.logs.length,1);
 f.db.prepare('INSERT INTO admin_sessions VALUES(?,?)').run(await sha256('admin'),Date.now()+10000);
 f.db.prepare('INSERT INTO dj_sessions VALUES(?,?)').run(await sha256('dj'),Date.now()+10000);
 const status=async cookie=>{const [r,u]=request('/api/admin/status',cookie);return (await handleRadioAdminStatus(r,f.env,u)).json()};
 f.logs.length=0;assert.deepEqual(await status('__Host-admin_session=admin'),{isAdmin:true,isDJ:true});assert.equal(f.logs.length,1);
 f.db.exec('UPDATE admin_sessions SET expires_at=0;');f.logs.length=0;
 assert.deepEqual(await status('__Host-admin_session=admin; __Host-dj_session=dj'),{isAdmin:false,isDJ:true});assert.equal(f.logs.filter(l=>l.sql.includes('FROM admin_sessions')).length,1);
 f.db.exec('UPDATE dj_sessions SET expires_at=0;');
 assert.deepEqual(await status('__Host-admin_session=admin; __Host-dj_session=dj'),{isAdmin:false,isDJ:false});
});
test('unrelated errors are not mistaken for schema misses',async()=>{
 const [req,url]=request('/api/clan/drops/image?id=1');let calls=0;
 const response=await handleDropPhotos(req,{DB:{prepare(){calls++;throw Error('D1 quota exceeded');}}},url);
 assert.equal(response.status,500);assert.equal(calls,1);
});
for(const n of [1,10,25,50,100])test('steady radio statement matrix '+n,async t=>{
 const f=fixture(t);await seedRadio(f,n);await callRadio(f);f.logs.length=0;
 for(let i=0;i<n;i++){const result=await callRadio(f);assert.equal(result.listenerCount,n);}
 const after=f.logs.length;assert.equal(after,10*n);
 let before=null;
 if(process.env.PHASE2_BASELINE){
  const base=await import(pathToFileURL(resolve(process.env.PHASE2_BASELINE,'src/routes/radio-queue.mjs')).href);
  f.logs.length=0;
  for(let i=0;i<n;i++){const result=await callRadio(f,base.handleRadioQueue);assert.equal(result.listenerCount,n);}
  before=f.logs.length;assert.equal(before,23*n);
 }
 console.log('HTTP_PHASE2_SQL_AUDIT '+JSON.stringify({users:n,before,after,scope:'warm radio GET with track and wallet cookie; sequential, local SQLite statements'}));
});
