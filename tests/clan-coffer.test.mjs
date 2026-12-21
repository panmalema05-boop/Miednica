import test from 'node:test';
import assert from 'node:assert/strict';
import {handleClanCoffer} from '../src/routes/clan-coffer.mjs';
test('clan coffer is persistent, administrator-only and readable without login',async()=>{
 const url=new URL('https://example.test/api/clan-coffer');
 let row=null;
 const env={DB:{prepare(q){return {
   args:[],bind(...args){this.args=args;return this;},
   async run(){if(q.startsWith('INSERT INTO clan_coffer'))row={value:this.args[0],updated_at:this.args[1]};},
   async first(){return q.includes('admin_sessions')?{token_hash:'valid'}:row;}
 };}}};
 const get=()=>handleClanCoffer(new Request(url),env,url);
 const post=(value,admin)=>handleClanCoffer(new Request(url,{method:'POST',headers:{'Content-Type':'application/json',...(admin?{Cookie:'__Host-admin_session=test-session'}:{})},body:JSON.stringify({value})}),env,url);
 assert.deepEqual(await (await get()).json(),{value:null,updated_at:null});
 assert.equal((await post('100 GP',false)).status,401);
 assert.equal((await post('<img>',true)).status,400);
 assert.equal((await post('1.5B GP',true)).status,200);
 assert.equal((await post('0 GP',true)).status,200);
 const r=await get();
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal((await r.json()).value,'0 GP');
});

test('coffer initializes once for concurrent reads and retries failed initialization',async()=>{
 const url=new URL('https://example.test/api/clan-coffer');
 let creates=0,reads=0;
 const env={DB:{prepare(q){return {
  async run(){if(q.startsWith('CREATE TABLE')&&++creates===1)throw Error('temporary');},
  async first(){reads++;return null;}
 };}}};
 const get=()=>handleClanCoffer(new Request(url),env,url);
 assert.equal((await get()).status,500);
 const responses=await Promise.all([get(),get(),get()]);
 assert.deepEqual(responses.map(r=>r.status),[200,200,200]);
 assert.equal(creates,2);
 assert.equal(reads,3);
});
