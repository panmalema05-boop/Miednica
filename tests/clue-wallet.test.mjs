import test from 'node:test';
import assert from 'node:assert/strict';
import {handleClueWallet} from '../src/routes/clue-wallet.mjs';
test('wallet requires existing token for draw and use',async()=>{
 const env={DB:{prepare:()=>({run:async()=>{}})}};
 for(const [path,status] of [['draw',409],['use',403]]){
 const url=new URL('https://example.test/api/clue/'+path);
 const r=await handleClueWallet(new Request(url,{method:'POST',body:'{}'}),env,url,async()=>{});
 assert.equal(r.status,status);
 }
});
test('new wallet preserves cookie and balance contract',async()=>{
 const url=new URL('https://example.test/api/clue/balance');
 const env={DB:{prepare:()=>({bind(){return this},run:async()=>{},first:async()=>({balance:0,hard_balance:0})})}};
 const r=await handleClueWallet(new Request(url),env,url,async()=>{});
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{balance:0,hardBalance:0});
 assert.match(r.headers.get('set-cookie'),/^__Host-clue_wallet=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000$/);
});
