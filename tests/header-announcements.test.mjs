import test from 'node:test';
import assert from 'node:assert/strict';
import {handleHeaderAnnouncements} from '../src/routes/header-announcements.mjs';
test('header announcements preserve defaults and deny anonymous writes',async()=>{
 const url=new URL('https://example.test/api/header-announcements');
 const env={DB:{prepare:()=>({run:async()=>{},first:async()=>null})}};
 const r=await handleHeaderAnnouncements(new Request(url),env,url);
 assert.deepEqual(await r.json(),{announcements:{left:'',dragon:'',rune:''},updated_at:null});
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal((await handleHeaderAnnouncements(new Request(url,{method:'POST'}),env,url)).status,401);
});
