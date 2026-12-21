import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {sha256, isDJ} from '../src/auth.mjs';
import {handleRadioAdminStatus} from '../src/routes/radio-admin-status.mjs';
import {handleRadioModeration} from '../src/routes/radio-moderation.mjs';
import {handleChat} from '../src/routes/chat.mjs';
import {handleSessions} from '../src/routes/sessions.mjs';
import {stagingHtml} from '../scripts/staging-profile.mjs';

const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const admin='admin-test-session', dj='dj-test-session', paired='a'.repeat(64), pairing='pair-test-hash';
const aCookie='__Host-admin_session='+admin, dCookie='__Host-dj_session='+dj, cCookie='__Host-mennica_chat_session='+paired;
const cookie=(...values)=>values.join('; ');
const statusRoute='/api/admin/status', chatRoute='/api/chat', radioRoute='/api/radio/admin';
const time=1800000000000;
const originalNow=Date.now;
const handlers={
 [statusRoute]:handleRadioAdminStatus,[chatRoute]:handleChat,
 [radioRoute]:(req,env,url)=>handleRadioModeration(req,env,url,async()=>{}),
};
const delta=(before,after)=>Object.fromEntries(Object.keys(before).map(k=>[k,after[k]-before[k]]));
async function fixture({seed=true}={}){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
 CREATE TABLE messages(id INTEGER PRIMARY KEY, discord_id TEXT, username TEXT, content TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE radio_state(id INTEGER PRIMARY KEY,current_queue_id INTEGER,video_id TEXT,started_at INTEGER,updated_at INTEGER);
 CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,video_id TEXT,title TEXT,thumbnail_url TEXT,status TEXT,queue_position INTEGER);
 CREATE TABLE radio_banned_tracks(video_id TEXT PRIMARY KEY,title TEXT,thumbnail_url TEXT,banned_by_role TEXT,banned_at INTEGER);
 CREATE TABLE radio_ban_history(id INTEGER PRIMARY KEY,video_id TEXT,title TEXT,action TEXT,actor_role TEXT,created_at INTEGER);
 CREATE TABLE radio_queue_skip_votes(queue_id INTEGER);
 CREATE TABLE radio_skip_votes(video_id TEXT,started_at INTEGER);
 INSERT INTO radio_state(id) VALUES(1);`);
 if(seed){
  db.exec(`CREATE TABLE dj_sessions(token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
   CREATE TABLE chat_browser_sessions(session_hash TEXT PRIMARY KEY,pairing_token_hash TEXT NOT NULL UNIQUE,expires_at INTEGER NOT NULL);
   CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY,client_id TEXT NOT NULL,created_at INTEGER NOT NULL);
   CREATE TABLE radio_plugin_nicks(token_hash TEXT PRIMARY KEY,nick TEXT NOT NULL);
   CREATE TABLE radio_plugin_revocations(token_hash TEXT PRIMARY KEY,revoked_at INTEGER NOT NULL);`);
  db.prepare('INSERT INTO admin_sessions VALUES(?,?)').run(await sha256(admin),time+1000);
  db.prepare('INSERT INTO dj_sessions VALUES(?,?)').run(await sha256(dj),time+1000);
  db.prepare('INSERT INTO radio_plugin_pairings VALUES(?,?,?)').run(pairing,'client-1',time);
  db.prepare('INSERT INTO radio_plugin_nicks VALUES(?,?)').run(pairing,'Paired Nick');
  db.prepare('INSERT INTO chat_browser_sessions VALUES(?,?,?)').run(await sha256(paired),pairing,time+1000);
  const statement=db.prepare('INSERT INTO messages(id,discord_id,username,content,created_at) VALUES(?,?,?,?,?)');
  for(let i=1;i<=45;i++)statement.run(i,'seed','Clan','msg '+i,'2020-01-01');
 }
 let sql=0,ddl=0,writes=0,errors=0;
 let fault=()=>false;
 const DB={
  prepare(q){
   let params=[];
   const read=/^\s*(?:SELECT|WITH)\b/i.test(q),schema=/^\s*CREATE\b/i.test(q);
   const get=()=>{sql++;if(schema)ddl++;try{if(fault(q))throw Error('D1 quota exhausted');return db.prepare(q);}catch(e){errors++;throw e;}};
   return {read,bind(...v){params=v;return this;},
    async first(){return get().get(...params)||null;},
    async all(){return {results:get().all(...params)};},
    async run(){const x=get().run(...params);if(!schema)writes+=Number(x.changes);return {meta:{changes:Number(x.changes)}};}
   };
  },
  async batch(items){db.exec('BEGIN');try{const output=[];for(const item of items)output.push(item.read?await item.all():await item.run());db.exec('COMMIT');return output;}catch(e){db.exec('ROLLBACK');throw e;}},
 };
 function env(on){return {DB,CHAT_ADMIN_READ_OPTIMIZED:String(on)};}
 function request(path,{method='GET',cookies='',body,origin}={}){
  const u=new URL('https://example.test'+path),headers={Cookie:cookies};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(origin)headers.Origin=origin;
  return new Request(u,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 }
 async function call(path,on,options){
  const req=request(path,options),u=new URL(req.url);
  const res=await (handlers[path]||handleSessions)(req,env(on),u);
  return {status:res.status,cache:res.headers.get('Cache-Control'),vary:res.headers.get('Vary'),nick:res.headers.get('X-Mennica-Chat-Nick'),data:await res.json()};
 }
 return {db,env,request,call,metrics:()=>({sql,ddl,writes,errors}),fault(fn){fault=fn;}};
}
async function fixed(fn){Date.now=()=>time;try{await fn();}finally{Date.now=originalNow;}}

test('A7 candidate is independent of A4-A6 and production config; frontend enables only hidden pause',()=>{
 const root=read('wrangler.jsonc'),next=read('wrangler.realtime-a7.candidate.jsonc'),expected=structuredClone(root);
 assert.notEqual(root.vars.CHAT_ADMIN_READ_OPTIMIZED,'true');
 expected.vars.CHAT_ADMIN_READ_OPTIMIZED='true';
 expected.build.command='node scripts/build-realtime-release.mjs radio-presence-reporter-auth';
 assert.deepEqual(next,expected);
 const html='<html><head></head><body></body></html>';
 const previous=stagingHtml(html,'radio-presence-reporter');
 assert.ok(!previous.includes('ADMIN_HIDDEN_PAUSE'));
 assert.equal(stagingHtml(html,'radio-presence-reporter-auth'),previous.replace('</script>','window.OSRS_ADMIN_HIDDEN_PAUSE_ENABLED=true;</script>'));
});
test('1/10/25/50/100 paired DJ users: exact response parity and rollback; SQL measured independently of HTTP',async()=>fixed(async()=>{
 for(const size of [1,10,25,50,100]){
  const f=await fixture();try{
   const run=async on=>{const before=f.metrics(),responses=[];for(let i=0;i<size;i++){
    responses.push(await f.call(statusRoute,on,{cookies:cookie(dCookie,cCookie)}));
    responses.push(await f.call(chatRoute,on,{cookies:cookie(dCookie,cCookie)}));
   }return {responses,metrics:delta(before,f.metrics())};};
   const before=await run(false),after=await run(true),rollback=await run(false);
   assert.deepEqual(after.responses,before.responses);
   assert.deepEqual(rollback,before);
   assert.deepEqual(after.responses[0].data,{isAdmin:false,isDJ:true});
   const chat=after.responses[1];assert.equal(chat.nick,'Paired Nick');assert.equal(chat.cache,'no-store');assert.equal(chat.vary,'Cookie');
   assert.equal(chat.data.length,40);assert.deepEqual(chat.data.map(x=>x.id),Array.from({length:40},(_,i)=>i+6));
   assert.ok(chat.data.every(x=>Object.keys(x).sort().join(',')==='content,created_at,id,username'));
   assert.deepEqual(before.metrics,{sql:4*size,ddl:size,writes:0,errors:0});
   assert.deepEqual(after.metrics,{sql:2*size,ddl:0,writes:0,errors:0});
   console.log('A7_CHAT_ADMIN_AUDIT '+JSON.stringify({size,httpBefore:2*size,httpAfter:2*size,before:before.metrics,after:after.metrics,rollback:rollback.metrics}));
  }finally{f.db.close();}
 }
}));
test('status: anonymous, admin priority, DJ, expired, fabricated and both cookies; no cached grants',async()=>fixed(async()=>{
 const f=await fixture();try{
  const variants=[
   ['',false,false,0,0],[aCookie,true,true,1,1],[dCookie,false,true,2,1],
   [cookie(aCookie,dCookie),true,true,1,1],['__Host-admin_session=fake; '+dCookie,false,true,3,2],
   ['__Host-dj_session=fake',false,false,2,1],
  ];
  for(const [cookies,a,d,before,after] of variants){
   for(const [on,expected] of [[false,before],[true,after]]){
    const start=f.metrics(),r=await f.call(statusRoute,on,{cookies});
    assert.equal(r.cache,'no-store');assert.deepEqual(r.data,{isAdmin:a,isDJ:d});assert.equal(delta(start,f.metrics()).sql,expected);
   }
  }
  f.db.exec('UPDATE admin_sessions SET expires_at='+time);
  assert.deepEqual((await f.call(statusRoute,true,{cookies:aCookie})).data,{isAdmin:false,isDJ:false});
  assert.deepEqual((await f.call(statusRoute,true,{cookies:cookie(aCookie,dCookie)})).data,{isAdmin:false,isDJ:true});
  f.db.exec('UPDATE dj_sessions SET expires_at='+time);
  assert.deepEqual((await f.call(statusRoute,true,{cookies:dCookie})).data,{isAdmin:false,isDJ:false});
 }finally{f.db.close();}
}));
test('status: missing DJ schema fallback only, no table creation for quota errors',async()=>fixed(async()=>{
 const f=await fixture({seed:false});try{
  assert.deepEqual((await f.call(statusRoute,true,{cookies:dCookie})).data,{isAdmin:false,isDJ:false});
  assert.deepEqual(f.metrics(),{sql:3,ddl:1,writes:0,errors:1});
  f.fault(q=>q.includes('FROM dj_sessions'));
  const start=f.metrics();await assert.rejects(()=>f.call(statusRoute,true,{cookies:dCookie}),/quota exhausted/);
  assert.deepEqual(delta(start,f.metrics()),{sql:1,ddl:0,writes:0,errors:1});
 }finally{f.db.close();}
}));
test('chat: anonymous, malformed/forged/expired cookies, rename, revocation, replacement and empty history',async()=>fixed(async()=>{
 const f=await fixture();try{
  const compare=async(cookies,nick)=>{const a=await f.call(chatRoute,false,{cookies}),b=await f.call(chatRoute,true,{cookies});assert.deepEqual(b,a);assert.equal(b.nick,nick);return b;};
  await compare('',null);await compare('__Host-mennica_chat_session=%GG',null);
  await compare('__Host-mennica_chat_session='+('b'.repeat(64)),null);
  await compare('__Host-mennica_radio_client=public-listener',null);
  await compare(cCookie,'Paired Nick');
  f.db.exec("UPDATE radio_plugin_nicks SET nick='New Name'");await compare(cCookie,'New Name');
  f.db.exec('DELETE FROM messages');assert.deepEqual((await compare(cCookie,'New Name')).data,[]);
  f.db.exec('UPDATE chat_browser_sessions SET expires_at='+time);await compare(cCookie,null);
  f.db.exec('UPDATE chat_browser_sessions SET expires_at='+(time+1000));
  f.db.prepare('INSERT INTO radio_plugin_revocations VALUES(?,?)').run(pairing,time);await compare(cCookie,null);
  f.db.exec('DELETE FROM radio_plugin_revocations; DELETE FROM radio_plugin_pairings');await compare(cCookie,null);
 }finally{f.db.close();}
}));
test('chat: incomplete schema or operational identity failure preserves public history and denies identity',async()=>fixed(async()=>{
 const f=await fixture();try{
  f.fault(q=>q.includes('chat_browser_sessions'));
  const prior=await f.call(chatRoute,false,{cookies:cCookie}),next=await f.call(chatRoute,true,{cookies:cCookie});
  assert.deepEqual(next,prior);assert.equal(next.nick,null);assert.equal(next.data.length,40);
  f.fault(()=>false);f.db.exec('DROP TABLE radio_plugin_revocations');
  const start=f.metrics(),b=await f.call(chatRoute,true,{cookies:cCookie});
  assert.deepEqual(b,prior);assert.equal(delta(start,f.metrics()).ddl,0);
  f.db.exec('DROP TABLE messages');
  assert.equal((await f.call(chatRoute,true,{cookies:cCookie})).status,500);
 }finally{f.db.close();}
}));
test('mutations: logout, DJ password reset, chat role separation and fresh reauthorization',async()=>fixed(async()=>{
 for(const on of [false,true]){
  const f=await fixture();try{
   assert.equal(await isDJ(f.request(radioRoute,{cookies:dCookie}),f.env(on)),true);
   assert.equal((await f.call(chatRoute,on,{method:'POST',cookies:dCookie,body:{content:'DJ only'}})).status,401);
   assert.equal((await f.call(chatRoute,on,{method:'POST',cookies:cCookie,body:{content:'Hello',asAdmin:true}})).status,401);
   assert.equal((await f.call(chatRoute,on,{method:'POST',cookies:cCookie,body:{content:'Hello',asAdmin:false,expectedNick:'Wrong'}})).status,409);
   assert.equal((await f.call(chatRoute,on,{method:'POST',cookies:cCookie,body:{content:'Hello',asAdmin:false,expectedNick:'Paired Nick'}})).status,200);
   assert.equal(f.db.prepare('SELECT username FROM messages ORDER BY id DESC LIMIT 1').get().username,'Paired Nick');
   assert.equal((await f.call(chatRoute,on,{method:'DELETE',cookies:dCookie,body:{all:true}})).status,401);
   f.db.prepare('INSERT INTO radio_plugin_revocations VALUES(?,?)').run(pairing,time);
   assert.equal((await f.call(chatRoute,on,{method:'POST',cookies:cCookie,body:{content:'Denied'}})).status,401);
   assert.equal((await f.call('/api/admin/dj-password',on,{method:'POST',cookies:dCookie,body:{password:'new-dj'}})).status,401);
   assert.equal((await f.call('/api/admin/dj-password',on,{method:'POST',cookies:aCookie,body:{password:'new-dj'}})).status,200);
   assert.equal((await f.call(statusRoute,on,{cookies:dCookie})).data.isDJ,false);
   assert.equal((await f.call(radioRoute,on,{method:'POST',cookies:dCookie,body:{action:'skip'}})).status,401);
   assert.equal((await f.call('/api/admin/logout',on,{method:'POST',cookies:aCookie})).status,200);
   assert.equal((await f.call(chatRoute,on,{method:'DELETE',cookies:aCookie,body:{all:true}})).status,401);
  }finally{f.db.close();}
 }
}));
test('ban/unban records verified role once; legacy results, role and authorization parity',async()=>fixed(async()=>{
 for(const [cookies,role,saved] of [[aCookie,'Administrator',1],[cookie('__Host-admin_session=invalid',dCookie),'DJ',1],[dCookie,'DJ',0]]){
  async function run(on){
   const f=await fixture();try{
    f.db.prepare("INSERT INTO radio_queue VALUES(1,'abcDEF01234','Track',NULL,'queued',1)").run();
    const before=f.metrics(),ban=await f.call(radioRoute,on,{method:'POST',cookies,body:{action:'ban-track',videoId:'abcDEF01234'}});
    const unban=await f.call(radioRoute,on,{method:'POST',cookies,body:{action:'unban-track',videoId:'abcDEF01234'}});
    const metrics=delta(before,f.metrics()),history=f.db.prepare('SELECT action,actor_role FROM radio_ban_history ORDER BY id').all().map(row=>({...row}));
    assert.equal(ban.status,200);assert.equal(unban.status,200);
    assert.deepEqual(history,[{action:'ban',actor_role:role},{action:'unban',actor_role:role}]);
    return {ban,unban,metrics,history};
   }finally{f.db.close();}
  }
  const before=await run(false),after=await run(true);
  assert.deepEqual(after.ban,before.ban);assert.deepEqual(after.unban,before.unban);assert.deepEqual(after.history,before.history);
  assert.equal(before.metrics.sql-after.metrics.sql,2*saved);
  assert.equal(before.metrics.writes,after.metrics.writes);
 }
}));
