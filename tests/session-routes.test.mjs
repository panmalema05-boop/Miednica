import test from 'node:test';
import assert from 'node:assert/strict';
import {handleSessions} from '../src/routes/sessions.mjs';
test('invalid passwords and unauthorized DJ password change',async()=>{
 for(const [path,status] of [['admin/login',400],['dj/login',400],['admin/dj-password',401]]){
 const url=new URL('https://example.test/api/'+path);
 const r=await handleSessions(new Request(url,{method:'POST',body:'{}'}),{},url);
 assert.equal(r.status,status);
 }
});
test('anonymous logout clears secure cookies',async()=>{
 for(const role of ['admin','dj']){
 const url=new URL('https://example.test/api/'+role+'/logout');
 const r=await handleSessions(new Request(url,{method:'POST'}),{},url);
 assert.equal(r.status,200);
 assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
 assert.match(r.headers.get('set-cookie'),/HttpOnly/);
 }
});
