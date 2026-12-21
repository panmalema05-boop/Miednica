import test from 'node:test';
import assert from 'node:assert/strict';
import {handleBoss} from '../src/routes/boss-week.mjs';

const token='A'.repeat(43);
const now=()=>Date.now();
function fixture({hidden=true,syncAge=0}={}){
 const time=now();
 const state={
  members:['player'],
  sync:time-syncAge,
  rounds:[{
   id:'round-1',title:'Boss tygodnia',start:time-60000,end:time+3600000,
   since:time-60000,goals:{Scurrius:1000},hidden,closed:false,paused:false
  }]
 };
 let kcWrites=0;
 const db={
  prepare(sql){
   return {
    args:[],
    bind(...args){this.args=args;return this;},
    async first(){
     if(sql.includes('SELECT rev,data FROM bw_config'))return{rev:4,data:JSON.stringify(state)};
     if(sql.includes('SELECT nick FROM radio_plugin_nicks JOIN radio_plugin_pairings'))return{nick:'Player'};
     return null;
    },
    async all(){return{results:[]};},
    async run(){
     if(sql.includes('INSERT OR IGNORE INTO bw_log'))return{meta:{changes:kcWrites++===0?1:0}};
     return{meta:{changes:1}};
    }
   };
  },
  async batch(items){return items.map(()=>({success:true,meta:{changes:1}}));}
 };
 return{env:{DB:db},state};
}
function post(path,body){
 const url=new URL('https://example.test'+path);
 return [new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),url];
}
test('paired session can read a hidden active round while public API keeps it hidden',async()=>{
 const {env}=fixture();
 const [session,url]=post('/api/boss-week/session',{token,player:'Player',clan:'Mennica',member:true});
 const privateResponse=await handleBoss(session,env,url);
 assert.equal(privateResponse.status,200);
 assert.equal((await privateResponse.json()).round.id,'round-1');

 const publicUrl=new URL('https://example.test/api/boss-week');
 const publicResponse=await handleBoss(new Request(publicUrl),env,publicUrl);
 assert.deepEqual(await publicResponse.json(),{round:null});
});
test('paired session preserves access with a stale administrator roster',async()=>{
 const {env}=fixture({syncAge:86400001});
 const [request,url]=post('/api/boss-week/session',{token,player:'Player',clan:'Mennica',member:true});
 const response=await handleBoss(request,env,url);
 assert.equal(response.status,200);
 assert.equal((await response.json()).round.id,'round-1');
});
test('KC submission accepts one paired member event and deduplicates its retry',async()=>{
 const {env}=fixture();
 const body={token,player:'Player',clan:'Mennica',member:true,contest:'round-1',boss:'Scurrius',kc:25,ts:now()};
 const [firstRequest,url]=post('/api/boss-week/kc',body);
 const first=await handleBoss(firstRequest,env,url);
 assert.equal(first.status,200);
 assert.deepEqual(await first.json(),{credited:true});

 const [retryRequest,retryUrl]=post('/api/boss-week/kc',body);
 const retry=await handleBoss(retryRequest,env,retryUrl);
 assert.equal(retry.status,200);
 assert.deepEqual(await retry.json(),{credited:false});
});

test('paired session rejects malformed token and mismatched nick',async()=>{
 const {env}=fixture();
 for(const body of [{token:'invalid',player:'Player'},{token,player:'Other'}]){
  const [request,url]=post('/api/boss-week/session',body);
  assert.equal((await handleBoss(request,env,url)).status,403);
 }
});

test('direct KC validates and deduplicates without a session request',async()=>{
 const {env}=fixture();
 const body={token,player:'Player',boss:'Scurrius',kc:25,ts:now()};
 for(const credited of [true,false]){
  const [request,url]=post('/api/boss-week/kc-direct',body);
  const response=await handleBoss(request,env,url);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{credited});
 }
});
test('direct KC rejects invalid identity, boss and stale timestamp',async()=>{
 const {env}=fixture();
 const body={token,player:'Player',boss:'Scurrius',kc:25,ts:now()};
 for(const [patch,status] of [[{token:'invalid'},403],[{player:'Other'},403],[{boss:'Zulrah'},409],[{ts:now()-180000},400]]){
  const [request,url]=post('/api/boss-week/kc-direct',{...body,...patch});
  assert.equal((await handleBoss(request,env,url)).status,status);
 }
});
test('legacy KC still requires the correct contest',async()=>{
 const {env}=fixture();
 const [request,url]=post('/api/boss-week/kc',{token,player:'Player',boss:'Scurrius',kc:25,ts:now()});
 assert.equal((await handleBoss(request,env,url)).status,409);
});
