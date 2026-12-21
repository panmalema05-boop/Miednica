import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleAchievements} from '../src/routes/achievements.mjs';
import {ensureClanAchievementTables} from '../src/storage/achievements.mjs';
import {stagingHtml} from '../scripts/staging-profile.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sizes=[1,10,25,50,100];
test('A8b profile retains A7b auth flags, only approved additions, exact config rollback',()=>{
 const html='<head></head>', before=stagingHtml(html,'radio-presence-reporter-auth-events'),after=stagingHtml(html,'radio-a8b');
 const flags=s=>[...s.matchAll(/OSRS_([A-Z0-9_]+)_ENABLED=true/g)].map(m=>m[1]);
 assert.deepEqual(flags(after),[...flags(before),'A8_REQUEST_REDUCTION','SHARED_HEARTBEAT','PUBLIC_DISCORD_SHARED']);
 const base=JSON.parse(read('wrangler.realtime-a7b.candidate.jsonc')),next=JSON.parse(read('wrangler.realtime-a8b.candidate.jsonc'));
 assert.equal(next.vars.ACHIEVEMENT_READ_FIRST_ENABLED,'true');delete next.vars.ACHIEVEMENT_READ_FIRST_ENABLED;
 next.build.command=base.build.command;assert.deepEqual(next,base);
 assert.match(read('src/realtime/durable-object.mjs'),/publishAuthStatus\(\)\{return this.core.publishAuthStatus\(\);\}/);
});
const presence=vm.runInNewContext(read('public/js/radio-presence.js')+';OSRS_RADIO_PRESENCE');
test('idle suppression only for known empty radio with confirmed disable and healthy socket; 60s bound',()=>{
 const base={periodic:true,browserEnabled:false,confirmed:true,observation:{count:0,at:0},now:15000,lastConfirmedAt:0,available:true};
 assert.equal(presence.shouldDeferIdleHeartbeat(base),true);
 for(const change of [{periodic:false},{browserEnabled:true},{confirmed:false},{observation:{count:1,at:0}},{observation:null},{now:60000},{lastConfirmedAt:null},{available:false},{now:-1},{now:80000,lastConfirmedAt:70000}])assert.equal(presence.shouldDeferIdleHeartbeat({...base,...change}),false,JSON.stringify(change));
});
function scheduler(healthyMs,fallbackMs,retryOnError=true){
 let now=0,id=0,calls=0,fail=false;
 const timers=new Map();
 const window={setTimeout(fn,delay){timers.set(++id,{fn,at:now+delay});return id;},clearTimeout(i){timers.delete(i);}};
 vm.runInNewContext(read('public/js/realtime-polling.js'),{window});
 const poll=window.OSRS_REALTIME_POLLING.create({refresh:async()=>{calls++;return !fail;},healthyMs,fallbackMs,retryOnError});
 const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
 return {poll,flush,calls:()=>calls,fail:v=>fail=v,async advance(ms){const end=now+ms;while(timers.size){const [i,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(t.at>end)break;now=t.at;timers.delete(i);t.fn();await flush();}now=end;}};
}
test('scheduler uses real candidate polls, immediate event, fallback on failed fetch or socket loss',async()=>{
 for(const [healthyMs,fallbackMs] of [[60000,3000],[300000,10000]]){
  const f=scheduler(healthyMs,fallbackMs);f.poll.start();await f.flush();f.poll.setAvailable(true);
  await f.advance(healthyMs-1);assert.equal(f.calls(),1);await f.advance(1);assert.equal(f.calls(),2);
  f.fail(true);f.poll.invalidate();await f.flush();assert.equal(f.calls(),3);
  await f.advance(fallbackMs);assert.equal(f.calls(),4);f.fail(false);await f.advance(fallbackMs);assert.equal(f.calls(),5);
  await f.advance(healthyMs-1);assert.equal(f.calls(),5);f.poll.setAvailable(false);await f.flush();assert.equal(f.calls(),6);
  await f.advance(fallbackMs);assert.equal(f.calls(),7);f.poll.stop();
 }
});
test('hourly modeled baseline/post HTTP counts use shipped scheduler and idle predicate at five scales',async()=>{
 async function count(healthyMs,fallbackMs){const f=scheduler(healthyMs,fallbackMs);f.poll.start();await f.flush();f.poll.setAvailable(true);const start=f.calls();await f.advance(3600000);return f.calls()-start;}
 const beforeRadio=await count(15000,3000),afterRadio=await count(60000,3000),beforeChat=await count(60000,10000),afterChat=await count(300000,10000);
 let idle=0,lastConfirmedAt=0;
 for(let now=15000;now<=3600000;now+=15000){
  const observation={count:0,at:Math.floor(now/60000)*60000};
  if(!presence.shouldDeferIdleHeartbeat({periodic:true,browserEnabled:false,confirmed:true,observation,now,lastConfirmedAt,available:true})){idle++;lastConfirmedAt=now;}
 }
 assert.deepEqual([beforeRadio,afterRadio,beforeChat,afterChat,idle],[240,60,60,12,60]);
 for(const size of sizes)console.log('A8B_HTTP_AUDIT '+JSON.stringify({size,before:size*(beforeRadio+beforeChat+240+46),after:size*(afterRadio+afterChat+idle+46),unaffected:46*size}));
});
function fixture(){
 const db=new DatabaseSync(':memory:');let stats={sql:0,changed:0,ddl:0},fault=false;
 const env={DB:{prepare(q){let p=[];const stmt=()=>{stats.sql++;if(/^CREATE/i.test(q))stats.ddl++;if(fault)throw Error('D1 quota exhausted');return db.prepare(q);};return {bind(...args){p=args;return this;},async first(){return stmt().get(...p)||null;},async all(){return {results:stmt().all(...p)};},async run(){const r=stmt().run(...p);if(/^(INSERT|UPDATE|DELETE)/i.test(q))stats.changed+=Number(r.changes);return {meta:{changes:Number(r.changes)}};}};}}};
 const url=new URL('https://example.test/api/clan/achievements?dropPage=1&collectionPage=1');
 return {db,env,reset(){stats={sql:0,changed:0,ddl:0};},stats:()=>({...stats}),fault:v=>fault=v,async call(on){const r=await handleAchievements(new Request(url),{...env,ACHIEVEMENT_READ_FIRST_ENABLED:String(on)},url);return {status:r.status,headers:r.headers.get('Cache-Control'),data:await r.json()};}};
}
test('actual SQLite statements: identical data, no steady DDL, exact rollback at five scales',async()=>{
 const f=fixture();
 try{
  await ensureClanAchievementTables(f.env);f.db.prepare("INSERT INTO clan_achievements(event_key,category,player_name,item_name,value_gp,raw_message,created_at) VALUES(?,?,?,?,?,?,?)").run('audit','DROP','Test','Item',10000,'Test',Date.now());
  await f.call(false);
  for(const size of sizes){
   async function run(on){f.reset();const data=[];for(let i=0;i<size;i++)data.push(await f.call(on));return {data,stats:f.stats()};}
   const before=await run(false),after=await run(true),rollback=await run(false);
   assert.deepEqual(after.data,before.data);assert.deepEqual(rollback,before);assert.equal(after.data[0].status,200);
   assert.deepEqual(before.stats,{sql:36*size,changed:0,ddl:12*size});assert.deepEqual(after.stats,{sql:20*size,changed:0,ddl:0});
   console.log('A8B_D1_AUDIT '+JSON.stringify({size,before:before.stats,after:after.stats,rollback:rollback.stats}));
  }
 }finally{f.db.close();}
});
test('empty schema bootstraps, missing monthly row preserved, operational failures never bootstrap',async()=>{
 const f=fixture();try{
  const fresh=await f.call(true);assert.equal(fresh.status,200);assert.deepEqual(fresh,await f.call(false));
  f.db.prepare("INSERT INTO clan_achievements(event_key,category,player_name,item_name,value_gp,raw_message,created_at) VALUES(?,?,?,?,?,?,?)").run('audit','DROP','Test','Item',10000,'Test',Date.now());
  const seeded=await f.call(true);assert.equal(seeded.data.monthlyTopEntryCount,1);assert.deepEqual(seeded,await f.call(false));
  f.fault(true);f.reset();assert.equal((await f.call(true)).status,500);assert.deepEqual(f.stats(),{sql:1,changed:0,ddl:0});
 }finally{f.db.close();}
});
test('public snapshots share only allowlisted endpoints across simultaneous tabs, no cookies, no private reads',async()=>{
 const payloads={"/api/header-announcements":{announcements:{left:"L",dragon:"D",rune:"R"},updated_at:1},"/api/boss-week":{round:{id:'r',title:'Test',start:1,end:100,phase:'active',goals:{Scurrius:10},scores:[{boss:'Scurrius',player:'Player',kc:2}],recent:[]}}};
 for(const size of sizes){
  const count={},channels=new Map(),held=new Set();
  class BC{constructor(name){this.name=name;if(!channels.has(name))channels.set(name,new Set());channels.get(name).add(this);}postMessage(data){for(const other of channels.get(this.name))if(other!==this)queueMicrotask(()=>other.onmessage?.({data:structuredClone(data)}));}}
  const locks={async request(name,opts,fn){assert.equal(opts.ifAvailable,true);if(held.has(name))return fn(null);held.add(name);try{return await fn({name});}finally{held.delete(name);}}};
  const client=(shared=true)=>{
   const window={OSRS_A8_REQUEST_REDUCTION_ENABLED:true,navigator:shared?{locks}:{},BroadcastChannel:BC,setTimeout,clearTimeout,fetch:async(path,opts)=>{assert.equal(opts.credentials,'omit');assert.ok(Object.hasOwn(payloads,path));count[path]=(count[path]||0)+1;await new Promise(r=>setTimeout(r,5));return Response.json(payloads[path]);}};
   vm.runInNewContext(read('public/js/realtime-shared.js'),{window});return window.OSRS_PUBLIC_DISCORD;
  };
  const clients=Array.from({length:size},()=>client());
  const out=await Promise.all(clients.map(c=>Promise.all(['announcements','boss'].map(k=>c.createReader(k).read()))));
  for(const result of out)assert.deepEqual(JSON.parse(JSON.stringify(result)),Object.values(payloads));
  assert.deepEqual(Object.values(count),[1,1]);
  await Promise.all(Array.from({length:size},()=>{const c=client(false);return Promise.all(['announcements','boss'].map(k=>c.createReader(k).read()));}));
  assert.deepEqual(Object.values(count),[size+1,size+1]);
  for(const k of ['radio','chat','/api/admin/status','/api/boss-week/admin','/api/radio/plugin/status'])assert.throws(()=>clients[0].createReader(k),/Unsupported/);
  console.log('A8B_SHARED_AUDIT '+JSON.stringify({size,sameBrowser:2,separate:2*size}));
 }
});
test('shared heartbeat coalesces confirmed browser sample only; explicit change and failed response cannot suppress a later request',async()=>{
 const memory=new Map(),storage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)},key='browser-id';
 let locked=Promise.resolve(),at=0,calls=0,enabled=true,ok=true;
 const locks={request(_key,_opts,fn){const run=locked.then(()=>fn({}));locked=run.catch(()=>{});return run;}};
 const helper=vm.runInNewContext(read('public/js/radio-presence.js')+';OSRS_RADIO_PRESENCE',{AbortController,setTimeout,clearTimeout});
 const report=()=>helper.reportSharedHeartbeat({storage,locks,key,clock:()=>at,readEnabled:()=>enabled,send:async()=>{calls++;return {success:ok,count:enabled?1:0};}});
 const result=await Promise.all(Array.from({length:10},()=>report()));
 assert.equal(calls,1);assert.ok(result.every(x=>x.count===1));
 at=1000;enabled=false;assert.equal((await report()).count,0);assert.equal(calls,2);
 at=16001;ok=false;await report();await report();assert.equal(calls,4);
 ok=true;await report();await report();assert.equal(calls,5);
});
