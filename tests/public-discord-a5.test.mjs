import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleDiscordFeed} from '../src/routes/discord-feed.mjs';
import {stagingHtml} from '../scripts/staging-profile.mjs';
const source=readFileSync(new URL('../public/js/realtime-shared.js',import.meta.url),'utf8');
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const calendar={events:[{name:'Test',start:'2026-12-20T12:00:00Z',url:'https://discord.com/events/111111111111111111/222222222222222222'}]};
const feedSchema="CREATE TABLE discord_event_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, discord_message_id TEXT UNIQUE, content TEXT NOT NULL, author_name TEXT NOT NULL, author_id TEXT, author_avatar_url TEXT, channel_id TEXT, channel_name TEXT, message_url TEXT, attachments_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, received_at INTEGER NOT NULL); CREATE INDEX idx_discord_event_posts_created ON discord_event_posts(created_at DESC,id DESC);";
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(feedSchema);
 db.prepare("INSERT INTO discord_event_posts(discord_message_id,content,author_name,attachments_json,created_at,received_at) VALUES(?,?,?,?,?,?)").run('id','Test event','Author','[]',1,1);
 let sql=0;
 const env={DISCORD_FEED_SCHEMA_READY:'false',DB:{prepare(q){const stmt=db.prepare(q);let params=[];return {bind(...args){params=args;return this;},async run(){sql++;return stmt.run(...params);},async all(){sql++;return {results:stmt.all(...params)};}};}}};
 const counts={calendar:0,board:0};let time=100000;
 const channels=new Map(),held=new Set();
 class BC{
  constructor(name){this.name=name;if(!channels.has(name))channels.set(name,new Set());channels.get(name).add(this);}
  postMessage(data){for(const c of channels.get(this.name))if(c!==this)queueMicrotask(()=>c.onmessage?.({data:structuredClone(data)}));}
  close(){channels.get(this.name).delete(this);}
 }
 const locks={async request(name,opts,fn){assert.equal(opts.ifAvailable,true);if(held.has(name))return fn(null);held.add(name);try{return await fn({name});}finally{held.delete(name);}}};
 const fetch=async (path,options)=>{
  if(path==='/api/discord/calendar'){counts.calendar++;await new Promise(r=>setTimeout(r,5));return Response.json(calendar);}
  assert.equal(path,'/api/discord/events?limit=50');counts.board++;await new Promise(r=>setTimeout(r,5));
  const req=new Request('https://example.test'+path);return handleDiscordFeed(req,env,new URL(req.url));
 };
 function client({noLocks=false,noChannel=false,rejectLocks=false}={}){
  const window={navigator:noLocks?{}:{locks:rejectLocks?{request(){return Promise.reject(Error('denied'));}}:locks},BroadcastChannel:noChannel?undefined:BC,fetch:(path,opts)=>{assert.equal(opts.credentials,'omit');return fetch(path,opts);},setTimeout:(fn,ms)=>setTimeout(fn,ms===2000?50:ms),clearTimeout};
  vm.runInNewContext(source,{window,Date:{now:()=>time}});
  return window.OSRS_PUBLIC_DISCORD;
 }
 return {db,env,counts,sql:()=>sql,fetch,client,held,BC,setTime(v){time=v;}};
}
const plain=x=>JSON.parse(JSON.stringify(x));
test('A5 candidate opt-in only, no A4 activation and preceding release profile unchanged',()=>{
 const root=read('wrangler.jsonc'),next=read('wrangler.realtime-a5.candidate.jsonc'),expected=structuredClone(root);
 expected.vars.DISCORD_FEED_SCHEMA_READY='true';expected.build.command='node scripts/build-realtime-release.mjs radio-presence-reporter-public';
 assert.deepEqual(next,expected);assert.notEqual(root.vars.DISCORD_FEED_SCHEMA_READY,'true');
 assert.notEqual(next.vars.RADIO_PAIRING_SCHEMA_READY,'true');
 const before=stagingHtml('<head></head>','radio-presence-reporter'),after=stagingHtml('<head></head>','radio-presence-reporter-public');
 assert.equal(after.replace('window.OSRS_PUBLIC_DISCORD_SHARED_ENABLED=true;',''),before);
});
test('five sizes: overlapping automatic calendar and board bursts within one browser, separate profiles and old flags',async()=>{
 for(const size of [1,10,25,50,100]){
  const f=fixture();
  try{
   const direct=async path=>(await (await f.fetch(path)).json());
   const before=await Promise.all(Array.from({length:size},()=>Promise.all([direct('/api/discord/calendar'),direct('/api/discord/events?limit=50')])));
   assert.deepEqual(f.counts,{calendar:size,board:size});assert.equal(f.sql(),4*size);
   f.env.DISCORD_FEED_SCHEMA_READY='true';
   const readers=Array.from({length:size},()=>{const c=f.client();return [c.createReader('calendar'),c.createReader('board')];});
   const after=await Promise.all(readers.map(r=>Promise.all(r.map(x=>x.read()))));
   assert.deepEqual(plain(after),before);
   assert.deepEqual(f.counts,{calendar:size+1,board:size+1});assert.equal(f.sql(),4*size+1);
   // No shared browser capabilities: every client fetches its own response.
   const separate=await Promise.all(Array.from({length:size},()=>{const c=f.client({noLocks:true});return Promise.all(['calendar','board'].map(k=>c.createReader(k).read()));}));
   assert.deepEqual(plain(separate),before);
   assert.deepEqual(f.counts,{calendar:2*size+1,board:2*size+1});assert.equal(f.sql(),5*size+1);
   f.env.DISCORD_FEED_SCHEMA_READY='false';const sql=f.sql();assert.deepEqual(await direct('/api/discord/events?limit=50'),before[0][1]);assert.equal(f.sql()-sql,4);
   console.log('A5_PUBLIC_DISCORD_AUDIT '+JSON.stringify({size,before:{http:2*size,sql:4*size},sameBrowser:{http:2,sql:1},separate:{http:2*size,sql:size},rollbackBoardSql:4}));
  }finally{f.db.close();}
 }
});
test('manual bypass, missing APIs, rejected locks, stalled leader, invalid/stale channel messages and visibility due',async()=>{
 const f=fixture();
 try{
  const c=f.client(),reader=c.createReader('board');
  await reader.read();await reader.read({manual:true});assert.equal(f.counts.board,2);
  assert.equal(c.due(null,300000),true);assert.equal(c.due(100000,300000,399999),false);assert.equal(c.due(100000,300000,400000),true);assert.equal(c.due(100000,600000,99999),true);
  await f.client({noChannel:true}).createReader('calendar').read();await f.client({rejectLocks:true}).createReader('calendar').read();assert.equal(f.counts.calendar,2);
  // No valid peer response: independently fetch after bounded wait.
  f.setTime(110001);f.held.add('mennica-public-discord-a5-calendar');const channel=new f.BC('mennica-public-discord-a5-calendar');
  const pending=f.client().createReader('calendar').read();
  channel.postMessage({type:'snapshot',at:110001,payload:{events:[{url:'javascript:alert(1)'}]}});
  channel.postMessage({type:'snapshot',at:1,payload:calendar});
  assert.deepEqual(plain(await pending),calendar);assert.equal(f.counts.calendar,3);
  assert.throws(()=>c.createReader('/api/radio/plugin/status'),/Unsupported/);
 }finally{f.db.close();}
});
