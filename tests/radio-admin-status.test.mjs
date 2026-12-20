import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioAdminStatus} from '../src/routes/radio-admin-status.mjs';
test('anonymous radio admin status preserves response',async()=>{
 const url=new URL('https://example.test/api/admin/status');
 const r=await handleRadioAdminStatus(new Request(url),{},url);
 assert.deepEqual(await r.json(),{isAdmin:false,isDJ:false});
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal(await handleRadioAdminStatus(new Request(url,{method:'POST'}),{},url),null);
});
