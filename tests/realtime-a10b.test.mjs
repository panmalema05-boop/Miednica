import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from '../worker.js';
import {sha256} from '../src/auth.mjs';
import {readPublicRadioSnapshot} from '../src/storage/radio-public-read.mjs';
import {exactListenerCountSchema} from '../scripts/radio-exact-count-schema.mjs';
import {a9bIndexSchema,a9bIndexRollback} from '../scripts/radio-a9b-index-schema.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../wrangler.realtime-'+name+'.candidate.jsonc',import.meta.url)));
const baseline=read('a9b'),candidate=read('a10b');
const switches=['RADIO_PAIRING_SCHEMA_READY','RADIO_PLUGIN_STATUS_ATOMIC_READY','RADIO_SKIP_STATUS_EXACT_READY','DISCORD_FEED_SCHEMA_READY','PUBLIC_CLAN_READ_FIRST_ENABLED'];
const sizes=[1,5,10,25], now=1800000000000;
const token=i=>'a10b-synthetic-'+String(i).padStart(30,'0'),id=i=>'a10b-client-'+String(i).padStart(4,'0'),chat=i=>i.toString(16).padStart(64,'0');
const admin='synthetic-admin',dj='synthetic-dj',member=[{name:'Owner',rank:'Owner'}];
const round={id:'a10b-round',title:'Fixture',start:now-60000,end:now+60000,since:now-60000,goals:{Scurrius:10}};
const useD1=process.env.A10B_D1_LOCAL==='1';
const migrationNames=['0001_radio_heartbeat_schema','0003_radio_skip_schema','0004_radio_pairing_schema'];
const migrationSql=migrationNames.flatMap(name=>readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8').replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean));

test('A10b changes only five approved flags and disposable infrastructure',()=>{
 const expected=structuredClone(baseline);
 for(const k of switches){assert.notEqual(expected.vars[k],'true');expected.vars[k]='true';}
 expected.name='miednica-a10b-local';
 expected.d1_databases[0].database_name='miednica-a10b-disposable';
 expected.d1_databases[0].database_id='00000000-0000-4000-8000-000000000010';
 expected.ratelimits[0].namespace_id='1010';
 assert.deepEqual(candidate,expected);
 assert.equal(candidate.workers_dev,false);assert.equal(candidate.preview_urls,false);
 assert.equal(candidate.secrets,undefined);assert.equal(candidate.keep_vars,undefined);
});

function sqliteBinding(){
 const db=new DatabaseSync(':memory:');
 const wrap=(q,args=[])=>({q,args,bind(...a){return wrap(q,a);},
  async run(){const x=db.prepare(q).run(...args);return {meta:{changes:/^(CREATE|DROP)/i.test(q.trim())?0:Number(x.changes)}};},
  async all(){return {results:db.prepare(q).all(...args),meta:{changes:0}};}});
 return {DB:{prepare:q=>wrap(q),async batch(items){db.exec('BEGIN');try{const out=[];for(const x of items)out.push(/^\s*(SELECT|PRAGMA|WITH)\b/i.test(x.q)?await x.all():await x.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}},close:()=>db.close()};
}
async function binding(){
 if(!useD1)return sqliteBinding();
 const {getPlatformProxy}=await import('wrangler');
 const dir=mkdtempSync(join(tmpdir(),'mennica-a10b-'));
 const configPath=join(dir,'wrangler.jsonc');
 writeFileSync(configPath,JSON.stringify({name:'mennica-a10b-test',compatibility_date:'2026-12-01',workers_dev:false,d1_databases:candidate.d1_databases}));
 try{
  const proxy=await getPlatformProxy({configPath,persist:false});
  return {DB:proxy.env.DB,close:async()=>{try{await proxy.dispose();}finally{rmSync(dir,{recursive:true,force:true});}}};
 }catch(e){rmSync(dir,{recursive:true,force:true});throw e;}
}
async function fixture(size){
 const f=await binding(),raw=f.DB;
 const run=(q,...args)=>raw.prepare(q).bind(...args).run();
 const rows=async(q,...args)=>(await raw.prepare(q).bind(...args).all()).results;
 const batch=queries=>raw.batch(queries.map(q=>raw.prepare(q)));
 try{
 await batch([
  ...migrationSql,
  'CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL)',
  'CREATE INDEX idx_radio_listeners_last_seen ON radio_listeners(last_seen)',
  'CREATE TABLE radio_state(id INTEGER PRIMARY KEY,current_queue_id INTEGER,video_id TEXT,started_at INTEGER,updated_at INTEGER)',
  'CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,video_id TEXT,title TEXT,thumbnail_url TEXT,requested_by TEXT,created_at INTEGER,status TEXT,queue_position INTEGER)',
  'CREATE INDEX idx_radio_queue_status_id ON radio_queue(status,id)',
  'CREATE TABLE radio_queue_skip_votes(client_id TEXT,queue_id INTEGER,voted_at INTEGER,PRIMARY KEY(client_id,queue_id))',
  'CREATE INDEX idx_radio_queue_skip_votes_queue ON radio_queue_skip_votes(queue_id)',
  'CREATE TABLE radio_banned_tracks(video_id TEXT PRIMARY KEY,title TEXT,thumbnail_url TEXT,banned_by_role TEXT,banned_at INTEGER)',
  'CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER NOT NULL)',
  'CREATE TABLE dj_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER NOT NULL)',
  'CREATE TABLE chat_browser_sessions(session_hash TEXT PRIMARY KEY,pairing_token_hash TEXT NOT NULL UNIQUE,expires_at INTEGER NOT NULL)',
  'CREATE TABLE messages(id INTEGER PRIMARY KEY,discord_id TEXT,username TEXT,content TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)',
  'CREATE TABLE header_announcements(id INTEGER PRIMARY KEY CHECK(id=1),left_text TEXT NOT NULL DEFAULT \'\',dragon_text TEXT NOT NULL DEFAULT \'\',rune_text TEXT NOT NULL DEFAULT \'\',updated_at INTEGER NOT NULL)',
  'CREATE TABLE clan_roster_snapshot(id INTEGER PRIMARY KEY CHECK(id=1),members TEXT NOT NULL,member_count INTEGER NOT NULL)',
  'CREATE TABLE bw_config(id INTEGER PRIMARY KEY,rev INTEGER,data TEXT)',
  'CREATE TABLE bw_log(id INTEGER PRIMARY KEY,contest TEXT,ts INTEGER,player TEXT,boss TEXT,delta INTEGER,reason TEXT,event TEXT UNIQUE)',
  'CREATE INDEX bw_by_contest ON bw_log(contest,ts)',
  "CREATE TABLE discord_event_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,discord_message_id TEXT UNIQUE,content TEXT NOT NULL,author_name TEXT NOT NULL,author_id TEXT,author_avatar_url TEXT,channel_id TEXT,channel_name TEXT,message_url TEXT,attachments_json TEXT NOT NULL DEFAULT '[]',created_at INTEGER NOT NULL,received_at INTEGER NOT NULL)",
  'CREATE INDEX idx_discord_event_posts_created ON discord_event_posts(created_at DESC,id DESC)',
  "INSERT INTO radio_state VALUES(1,1,'abcdefghijk',123,123)",
  "INSERT INTO radio_queue VALUES(1,'abcdefghijk','Playing',NULL,'Public',123,'playing',1),(2,'lmnopqrstuv','Queued',NULL,'Public',124,'queued',2)",
  "INSERT INTO messages VALUES(1,'seed','Clan','Hello','2020-01-01')",
  "INSERT INTO header_announcements VALUES(1,'Left','Dragon','Rune',100)",
  "INSERT INTO discord_event_posts(discord_message_id,content,author_name,created_at,received_at) VALUES('fixture','Event','Author',1,1)"
 ]);
 await run('UPDATE radio_plugin_status SET listener_count=? WHERE id=1',size);
 await run('INSERT INTO clan_roster_snapshot VALUES(1,?,1)',JSON.stringify(member));
 await run('INSERT INTO bw_config VALUES(1,0,?)',JSON.stringify({members:[],sync:0,rounds:[round]}));
 await run("INSERT INTO bw_log(contest,ts,player,boss,delta,reason,event) VALUES(?,?, 'nick0','Scurrius',1,'RuneLite','first')",round.id,now-1);
 await run('INSERT INTO admin_sessions VALUES(?,?)',await sha256(admin),now+3600000);
 await run('INSERT INTO dj_sessions VALUES(?,?)',await sha256(dj),now+3600000);
 for(let i=0;i<size;i++){
  const hash=await sha256(token(i));
  await raw.batch([
   raw.prepare('INSERT INTO radio_plugin_pairings VALUES(?,?,?)').bind(hash,id(i),now),
   raw.prepare('INSERT INTO radio_plugin_nicks VALUES(?,?)').bind(hash,'Nick'+i),
   raw.prepare('INSERT INTO chat_browser_sessions VALUES(?,?,?)').bind(await sha256(chat(i)),hash,now+3600000),
   raw.prepare('INSERT INTO radio_listeners VALUES(?,?)').bind(id(i),now),
   ...(i%2===0?[raw.prepare('INSERT INTO radio_skip_votes VALUES(?,?,?,?)').bind(id(i),'abcdefghijk',123,now),raw.prepare('INSERT INTO radio_queue_skip_votes VALUES(?,?,?)').bind(id(i),2,now)]:[])
  ]);
 }
 await batch(exactListenerCountSchema);
 const schemaSnapshot=()=>rows("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name");
 const before=await schemaSnapshot(); await batch(migrationSql);assert.deepEqual(await schemaSnapshot(),before);
 const tableNames=new Set(before.filter(r=>r.type==='table').map(r=>r.name));
 for(const name of ['radio_plugin_pairings','radio_plugin_nicks','radio_plugin_revocations','radio_skip_votes','radio_listener_exact_count','discord_event_posts'])assert.ok(tableNames.has(name));
 assert.ok((await rows('PRAGMA table_info(discord_event_posts)')).some(c=>c.name==='author_avatar_url'));
 for(const name of ['radio_listener_exact_insert','radio_listener_exact_delete','idx_radio_skip_votes_track','idx_discord_event_posts_created'])assert.ok(before.some(r=>r.name===name));
 assert.equal((await rows('SELECT count FROM radio_listener_exact_count WHERE id=1'))[0].count,size);
 const snapshot=async()=>{const out={};for(const table of tableNames)out[table]=await rows('SELECT * FROM '+table+' ORDER BY rowid');return out;};
 let metrics;
 const reset=()=>{metrics={http:0,sql:0,changes:0,...(useD1?{rowsRead:0,rowsWritten:0}:{})};};reset();
 const record=r=>{metrics.sql++;metrics.changes+=Number(r.meta.changes||0);if(useD1){assert.ok(Number.isFinite(r.meta.rows_read)&&Number.isFinite(r.meta.rows_written));metrics.rowsRead+=r.meta.rows_read;metrics.rowsWritten+=r.meta.rows_written;}return r;};
 function wrap(stmt){return {stmt,bind(...a){return wrap(stmt.bind(...a));},async run(){return record(await stmt.run());},async all(){return record(await stmt.all());},async first(){return (await this.all()).results[0]??null;}};}
 const DB={prepare:q=>wrap(raw.prepare(q)),batch:async items=>(await raw.batch(items.map(i=>i.stmt))).map(record)};
 // Prime the baseline warm Boss Week binding, then use that same DB throughout.
 const env={...baseline.vars,DB,ASSETS:{fetch:async()=>Response.json(member)},REALTIME_HUB:{idFromName:()=>1,get:()=>({readRadioPublic:()=>readPublicRadioSnapshot(DB,true)})}};
 const configure=on=>{for(const k of switches)env[k]=(on?candidate:baseline).vars[k]??'false';};
 const call=async(path,{body,method=body?'POST':'GET',cookie='',status=200}={})=>{
  metrics.http++;
  const res=await worker.fetch(new Request('https://example.test'+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json',Origin:'https://example.test'},...(body?{body:JSON.stringify(body)}:{})}),env);
  const data=await res.json();assert.equal(res.status,status,path+' '+JSON.stringify(data));
  if(data&&typeof data==='object'&&!Array.isArray(data))delete data.serverNow;
  return {data,cache:res.headers.get('Cache-Control'),vary:res.headers.get('Vary'),nick:res.headers.get('X-Mennica-Chat-Nick'),expiry:res.headers.get('X-Mennica-Auth-Expires-In'),cookie:res.headers.get('Set-Cookie')};
 };
 await call('/api/boss-week');
 const measure=async(fn)=>{reset();const data=await fn();return {data,metrics:{...metrics}};};
 return {...f,run,rows,batch,configure,call,measure,snapshot,schemaSnapshot};
 }catch(e){await f.close();throw e;}
}
const pluginBody=i=>({token:token(i),nick:'Nick'+i});
const skipBody=i=>({token:token(i),videoId:'abcdefghijk',startedAt:123});
const chatCookie=i=>'__Host-mennica_chat_session='+chat(i);
const djCookie='__Host-dj_session='+dj,adminCookie='__Host-admin_session='+admin;

test('one shared database: four scales, all candidate flags, API parity, readiness, rollback and isolation',async()=>{
 const realNow=Date.now;Date.now=()=>now;
 try{for(const size of sizes){
  const f=await fixture(size);
  try{
   const sweep=async()=>{const out=[];for(let i=0;i<size;i++){
    const [status,skip,radio,board,header,roster,boss,chatRead,auth]=[
     await f.call('/api/radio/plugin/status',{body:pluginBody(i)}),
     await f.call('/api/radio/plugin/skip-status',{body:skipBody(i)}),
     await f.call('/api/radio?clientId='+id(i)),
     await f.call('/api/discord/events?limit=50'),
     await f.call('/api/header-announcements'),
     await f.call('/api/clan/roster'),
     await f.call('/api/boss-week'),
     await f.call('/api/chat',{cookie:chatCookie(i)}),
     await f.call('/api/admin/status',{cookie:i%2?adminCookie:djCookie})
    ];
    assert.deepEqual(status.data,{paired:true,active:true,videoId:'abcdefghijk',startedAt:123});
    assert.deepEqual(skip.data,{active:true,votes:Math.ceil(size/2),listeners:size,voted:i%2===0});
    assert.equal(radio.data.pairedNick,'Nick'+i);assert.equal(radio.data.skipVotedByMe,i%2===0);
    assert.equal(chatRead.nick,'Nick'+i);assert.equal(chatRead.vary,'Cookie');assert.equal(chatRead.data.length,1);
    assert.deepEqual(auth.data,{isAdmin:!!(i%2),isDJ:true});assert.equal(auth.expiry,'3600000');
    assert.ok([status,skip,radio,board,header,roster,boss,chatRead,auth].every(x=>x.cache==='no-store'));
    assert.equal(board.data.events[0].content,'Event');assert.deepEqual(roster.data,member);assert.equal(boss.data.round.scores[0].kc,1);
    out.push({status,skip,radio,board,header,roster,boss,chatRead,auth});
   }return out;};
   const saved=await f.snapshot();
   f.configure(false);const before=await f.measure(sweep);
   f.configure(true);const after=await f.measure(sweep);
   f.configure(false);const rollback=await f.measure(sweep);
   assert.deepEqual(after.data,before.data);assert.deepEqual(rollback,before);
   assert.equal(before.metrics.http,9*size);assert.equal(after.metrics.http,9*size);
   assert.equal(before.metrics.sql,33*size);assert.equal(after.metrics.sql,21*size);
   assert.equal(before.metrics.changes,0);assert.equal(after.metrics.changes,0);assert.deepEqual(await f.snapshot(),saved);
   // Apply optional A9b indexes only to this fixture; regressions and data parity.
   const schema=await f.schemaSnapshot();
   await f.batch(a9bIndexSchema);f.configure(true);const indexed=await f.measure(sweep);assert.deepEqual(indexed.data,after.data);
   await f.batch(a9bIndexRollback);assert.deepEqual(await f.schemaSnapshot(),schema);
   assert.deepEqual(await f.snapshot(),saved);
   // A10b parity includes actual rejection of forged and revoked credentials.
   const unauthorized=async()=>{
    assert.deepEqual((await f.call('/api/admin/status',{cookie:'__Host-admin_session=forged; __Host-dj_session=forged'})).data,{isAdmin:false,isDJ:false});
    assert.equal((await f.call('/api/chat',{cookie:'__Host-mennica_radio_client='+id(0)})).nick,null);
    await f.call('/api/chat',{method:'DELETE',body:{id:1},cookie:djCookie,status:401});
    await f.call('/api/header-announcements',{body:{slot:'left',text:'Unauthorized'},cookie:djCookie,status:401});
    await f.call('/api/boss-week/admin',{cookie:djCookie,status:403});
    await f.call('/api/clan/roster?admin=1',{cookie:djCookie,status:403});
    await f.call('/api/radio/admin',{method:'DELETE',body:{id:2},cookie:'__Host-dj_session=forged',status:401});
    assert.deepEqual((await f.call('/api/radio/plugin/status',{body:{token:token(99),nick:'Intruder'}})).data,{paired:false,active:false});
   };
   await unauthorized();assert.deepEqual(await f.snapshot(),saved);
   await f.run('DELETE FROM dj_sessions');
   assert.deepEqual((await f.call('/api/admin/status',{cookie:djCookie})).data,{isAdmin:false,isDJ:false});
   await f.call('/api/radio/admin',{method:'DELETE',body:{id:2},cookie:djCookie,status:401});
   const hash=await sha256(token(0));
   await f.run('INSERT INTO radio_plugin_revocations VALUES(?,?)',hash,now);
   await f.run('DELETE FROM radio_plugin_pairings WHERE token_hash=?',hash);
   assert.equal((await f.call('/api/chat',{cookie:chatCookie(0)})).nick,null);
   await f.call('/api/chat',{body:{content:'Unauthorized'},cookie:chatCookie(0),status:401});
   assert.deepEqual((await f.call('/api/radio/plugin/status',{body:pluginBody(0)})).data,{paired:false,active:false});
   assert.equal((await f.rows('SELECT COUNT(*) AS n FROM messages'))[0].n,1);
   console.log('A10B_COMBINED_AUDIT '+JSON.stringify({runtime:useD1?'local-d1':'sqlite',size,before:before.metrics,after:after.metrics,indexed:indexed.metrics,rollback:rollback.metrics,security:'pass'}));
  }finally{await f.close();}
 }}finally{Date.now=realNow;}
});
