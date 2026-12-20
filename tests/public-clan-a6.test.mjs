import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleHeaderAnnouncements} from '../src/routes/header-announcements.mjs';
import {handleClanRoster} from '../src/routes/clan-roster.mjs';
import {handleBoss} from '../src/routes/boss-week.mjs';
import {sha256} from '../src/auth.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const now=1800000000000;
const members=[{name:'Owner',rank:'Owner'},{name:'Player',rank:'Recruit'}];
const round={id:'round-a6',title:'Test',start:now-10000,end:now+10000,since:now-10000,goals:{Scurrius:10}};
const token='a6-plugin-token-00000000000000000000000000000';
const routes=[['/api/header-announcements',handleHeaderAnnouncements],['/api/clan/roster',handleClanRoster],['/api/boss-week',handleBoss]];
function fixture({seed=true}={}){
 const db=new DatabaseSync(':memory:');
 if(seed){
  db.exec(`CREATE TABLE header_announcements(id INTEGER PRIMARY KEY CHECK(id=1),left_text TEXT NOT NULL DEFAULT '',dragon_text TEXT NOT NULL DEFAULT '',rune_text TEXT NOT NULL DEFAULT '',updated_at INTEGER NOT NULL);
  INSERT INTO header_announcements VALUES(1,'Left','Dragon','Rune',100);
  CREATE TABLE clan_roster_snapshot(id INTEGER PRIMARY KEY CHECK(id=1),members TEXT NOT NULL,member_count INTEGER NOT NULL);
  CREATE TABLE bw_config(id INTEGER PRIMARY KEY, rev INTEGER, data TEXT);
  CREATE TABLE bw_log(id INTEGER PRIMARY KEY,contest TEXT,ts INTEGER,player TEXT,boss TEXT,delta INTEGER,reason TEXT,event TEXT UNIQUE);
  CREATE INDEX bw_by_contest ON bw_log(contest,ts);
  CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY,client_id TEXT NOT NULL,created_at INTEGER NOT NULL);
  CREATE TABLE radio_plugin_nicks(token_hash TEXT PRIMARY KEY,nick TEXT NOT NULL);
  CREATE TABLE radio_plugin_revocations(token_hash TEXT PRIMARY KEY,revoked_at INTEGER NOT NULL);
  CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER NOT NULL);`);
  db.prepare('INSERT INTO clan_roster_snapshot VALUES(1,?,?)').run(JSON.stringify(members),members.length);
  db.prepare('INSERT INTO bw_config VALUES(1,0,?)').run(JSON.stringify({members:[],sync:0,rounds:[round]}));
  db.prepare("INSERT INTO bw_log(contest,ts,player,boss,delta,reason,event) VALUES(?,?,?,?,1,'RuneLite',?)").run(round.id,now-1,'player','Scurrius','first');
 }
 let sql=0,writes=0,errors=0;
 let failQuery=false;
 function binding(){
  return {prepare(q){
   let params=[];const prepare=()=>{sql++;if(failQuery&&/^SELECT/i.test(q)){errors++;throw Error('D1 quota exhausted');}return db.prepare(q);};
   return {read:/^SELECT/i.test(q),bind(...v){params=v;return this;},
    async first(){return prepare().get(...params)||null;},
    async all(){return {results:prepare().all(...params)};},
    async run(){const x=prepare().run(...params);const changes=/^CREATE/i.test(q)?0:Number(x.changes);writes+=changes;return {meta:{changes}};}
   };
  },async batch(items){
   db.exec('BEGIN');try{const result=[];for(const item of items)result.push(item.read?await item.all():await item.run());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
  }};
 }
 const warm=binding();
 function env(on,cold){return {DB:cold?binding():warm,PUBLIC_CLAN_READ_FIRST_ENABLED:String(on),ASSETS:{fetch:async()=>Response.json(members)}};}
 async function call(path,handler,on,{cold=true,method='GET',body,headers}={}){
  const u=new URL('https://example.test'+path),res=await handler(new Request(u,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env(on,cold),u);
  return {status:res.status,cache:res.headers.get('Cache-Control'),data:await res.json()};
 }
 return {db,call,metrics:()=>({sql,writes,errors}),fault(v){failQuery=v;}};
}
const delta=(a,b)=>Object.fromEntries(Object.keys(a).map(k=>[k,b[k]-a[k]]));
test('A6 enables only public read-first, no A4/A5 flags or production profile changes',()=>{
 const root=read('wrangler.jsonc'),next=read('wrangler.realtime-a6.candidate.jsonc'),expected=structuredClone(root);
 assert.notEqual(root.vars.PUBLIC_CLAN_READ_FIRST_ENABLED,'true');expected.vars.PUBLIC_CLAN_READ_FIRST_ENABLED='true';assert.deepEqual(next,expected);
});
test('five sizes: identical header, roster, public boss results; cold and warm SQL and rollback',async()=>{
 const original=Date.now;Date.now=()=>now;
 try{for(const size of [1,10,25,50,100]){
  const f=fixture();
  const run=async(on,cold)=>{const a=f.metrics(),data=[];for(let i=0;i<size;i++)for(const [p,h] of routes)data.push(await f.call(p,h,on,{cold}));return {data,metrics:delta(a,f.metrics())};};
  try{
   const before=await run(false,true),after=await run(true,true),rollback=await run(false,true);
   assert.deepEqual(after.data,before.data);assert.deepEqual(rollback,before);
   assert.ok(after.data.every(x=>x.status===200&&x.cache==='no-store'));
   assert.deepEqual(after.data[0].data,{announcements:{left:'Left',dragon:'Dragon',rune:'Rune'},updated_at:100});
   assert.deepEqual(after.data[1].data,members);
   assert.equal(after.data[2].data.round.scores[0].kc,1);
   assert.equal(after.data[2].data.round.recent.length,1);
   assert.deepEqual(before.metrics,{sql:11*size,writes:0,errors:0});assert.deepEqual(after.metrics,{sql:5*size,writes:0,errors:0});
   // Warm binding has an existing WeakSet setup guard for boss. Prime it
   // before timing so the four setup statements are not counted again.
   await f.call('/api/boss-week',handleBoss,false,{cold:false});
   const warmBefore=await run(false,false),warmAfter=await run(true,false);
   assert.deepEqual(warmBefore.data,warmAfter.data);
   assert.deepEqual(warmBefore.metrics,{sql:7*size,writes:0,errors:0});assert.deepEqual(warmAfter.metrics,{sql:5*size,writes:0,errors:0});
   console.log('A6_PUBLIC_CLAN_AUDIT '+JSON.stringify({size,http:3*size,coldBefore:before.metrics,coldAfter:after.metrics,warmBefore:warmBefore.metrics,warmAfter:warmAfter.metrics,rollback:rollback.metrics}));
  }finally{f.db.close();}
 }}finally{Date.now=original;}
});
test('missing table, empty config, hidden round and operational errors do not bypass legacy rules',async()=>{
 const f=fixture({seed:false});
 try{
  const header=await f.call(...routes[0],true);assert.equal(header.status,200);assert.deepEqual(header.data.announcements,{left:'',dragon:'',rune:''});
  const roster=await f.call(...routes[1],true);assert.equal(roster.status,404);
  const boss=await f.call(...routes[2],true);assert.deepEqual(boss.data,{round:null});
  f.db.exec('DELETE FROM bw_config');assert.deepEqual((await f.call(...routes[2],true)).data,{round:null});
  f.db.prepare('UPDATE bw_config SET data=? WHERE id=1').run(JSON.stringify({members:[],sync:0,rounds:[{...round,hidden:true}]}));
  assert.deepEqual((await f.call(...routes[2],true)).data,{round:null});
  f.fault(true);const start=f.metrics();
  assert.equal((await f.call(...routes[0],true)).status,500);
  assert.equal((await f.call(...routes[1],true)).status,503);
  await assert.rejects(()=>f.call(...routes[2],true),/quota exhausted/);
  assert.deepEqual(delta(start,f.metrics()),{sql:3,writes:0,errors:3});
 }finally{f.db.close();}
});
test('admin and RuneLite session/KC routes preserve original behavior; missing log recovers public read',async()=>{
 const original=Date.now;Date.now=()=>now;
 const f=fixture();
 try{
  const hash=await sha256(token);f.db.prepare('INSERT INTO radio_plugin_pairings VALUES(?,?,?)').run(hash,'test-client',now);
  f.db.prepare('INSERT INTO radio_plugin_nicks VALUES(?,?)').run(hash,'Player');
  const session={method:'POST',headers:{'Content-Type':'application/json'},body:{token,player:'Player'}};
  const first=await f.call('/api/boss-week/session',handleBoss,false,session),next=await f.call('/api/boss-week/session',handleBoss,true,session);
  assert.deepEqual(next,first);assert.equal(next.data.round.id,round.id);
  const kill={...session,body:{...session.body,boss:'Scurrius',contest:round.id,kc:123,ts:now}};
  assert.deepEqual((await f.call('/api/boss-week/kc',handleBoss,true,kill)).data,{credited:true});
  assert.deepEqual((await f.call('/api/boss-week/kc',handleBoss,false,kill)).data,{credited:false});
  assert.equal((await f.call('/api/boss-week/admin',handleBoss,true)).status,403);
  assert.equal((await f.call('/api/clan/roster?admin=1',handleClanRoster,true)).status,403);
  assert.equal((await f.call('/api/header-announcements',handleHeaderAnnouncements,true,{method:'POST',body:{slot:'left',text:'Hi'}})).status,401);
  f.db.exec('DROP TABLE bw_log');
  const recovered=await f.call('/api/boss-week',handleBoss,true);assert.equal(recovered.status,200);assert.deepEqual(recovered.data.round.scores,[]);
 }finally{f.db.close();Date.now=original;}
});
