import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioSkip} from '../src/routes/radio-skip.mjs';
test('invalid skip requests preserve validation and initialization',async()=>{
 let initialized=0;
 for(const path of ['plugin/skip-status','plugin/skip','skip']){
 const url=new URL('https://example.test/api/radio/'+path);
 const r=await handleRadioSkip(new Request(url,{method:'POST',body:'{}'}),{},url,async()=>{initialized++});
 assert.equal(r.status,400);
 }
 assert.equal(initialized,2);
});
test('unpaired plugin cannot vote',async()=>{
 const url=new URL('https://example.test/api/radio/plugin/skip');
 const env={DB:{prepare:()=>({bind(){return this},first:async()=>null})}};
 const r=await handleRadioSkip(new Request(url,{method:'POST',body:JSON.stringify({token:'a'.repeat(40),videoId:'a'.repeat(11),startedAt:1})}),env,url,async()=>{});
 assert.equal(r.status,403);
});
