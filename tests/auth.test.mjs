import test from 'node:test';
import assert from 'node:assert/strict';
import {cookieValue,sessionCookie,isAdmin,isDJ,sha256,hashPassword} from '../src/auth.mjs';
test('auth cookie contract and missing credentials',async()=>{
 const req=new Request('https://example.test',{headers:{Cookie:'other=x; __Host-admin_session=abc%20def'}});
 assert.equal(cookieValue(req,'__Host-admin_session'),'abc def');
 assert.equal(sessionCookie('abc def',60),'__Host-admin_session=abc%20def; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=60');
 const empty=new Request('https://example.test');
 assert.equal(await isAdmin(empty,{}),false);
 assert.equal(await isDJ(empty,{}),false);
});
test('admin session lookup retains hashed token and expiry check',async()=>{
 const req=new Request('https://example.test',{headers:{Cookie:'__Host-admin_session=fixture'}});
 const hash=await sha256('fixture');
 const env={DB:{prepare(sql){assert.match(sql,/expires_at > \?/);return {bind(token,now){assert.equal(token,hash);assert.ok(Number.isFinite(now));return {first:async()=>({token_hash:hash})}}}}}};
 assert.equal(await isAdmin(req,env),true);
 assert.equal(await isDJ(req,env),true);
});
test('password derivation is deterministic',async()=>{
 const a=await hashPassword('fixture-password','00112233445566778899aabbccddeeff');
 assert.match(a,/^[0-9a-f]{64}$/);
 assert.equal(a,await hashPassword('fixture-password','00112233445566778899aabbccddeeff'));
});
