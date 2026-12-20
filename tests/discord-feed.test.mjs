import test from 'node:test';
import assert from 'node:assert/strict';
import {handleDiscordFeed} from '../src/routes/discord-feed.mjs';
test('Discord feed preserves limit, attachments and headers',async()=>{
 const url=new URL('https://example.test/api/discord/events?limit=999');
 const env={DB:{prepare(sql){return {run:async()=>{},all:async()=>({results:[{name:'author_avatar_url'}]}),bind(limit){assert.equal(limit,50);return {all:async()=>({results:[{id:1,attachments_json:'["fixture"]'},{id:2,attachments_json:'invalid'}]})}}}}}};
 const r=await handleDiscordFeed(new Request(url),env,url);
 assert.equal(r.status,200);
 assert.equal(r.headers.get('access-control-allow-origin'),'*');
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.deepEqual((await r.json()).events.map(e=>e.attachments),[['fixture'],[]]);
 assert.equal(await handleDiscordFeed(new Request(url,{method:'POST'}),{},url),null);
});
