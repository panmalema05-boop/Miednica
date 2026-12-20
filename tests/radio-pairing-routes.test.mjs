import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioPairing} from '../src/routes/radio-pairing.mjs';
test('pairing validates requests before database access',async()=>{
 for(const [path,method,status] of [['pair/start','POST',400],['pair/confirm','POST',403],['pair/status','GET',400],['status','POST',400]]){
 const url=new URL('https://example.test/api/radio/plugin/'+path);
 const r=await handleRadioPairing(new Request(url,{method,...(method==='POST'?{body:'{}'}:{})}),{},url);
 assert.equal(r.status,status);
 }
});
test('expired pairing retains status contract',async()=>{
 const url=new URL('https://example.test/api/radio/plugin/pair/status?codeHash='+'a'.repeat(64));
 const env={DB:{prepare:()=>({bind(){return this},first:async()=>null,run:async()=>{}})}};
 const r=await handleRadioPairing(new Request(url),env,url);
 assert.equal(r.status,410);
 assert.deepEqual(await r.json(),{expired:true});
});
