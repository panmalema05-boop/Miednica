import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioEvents} from '../src/routes/radio-events.mjs';
test('Discord webhook rejects invalid secret and preserves empty notification',async()=>{
 const url=new URL('https://example.test/api/radio/plugin/discord-webhook?key=test');
 assert.equal((await handleRadioEvents(new Request(url,{method:'POST'}),{},url)).status,401);
 const sql=[];
 const env={DISCORD_WEBHOOK_SECRET:'test',DB:{prepare(q){sql.push(q);return {bind(){return this},run:async()=>{}}}}};
 const r=await handleRadioEvents(new Request(url,{method:'POST'}),env,url);
 assert.deepEqual(await r.json(),{success:true,board_post_stored:false});
 assert.ok(sql.some(q=>q.startsWith('INSERT INTO radio_plugin_discord_events')));
});
test('both event feeds preserve initial cursor',async()=>{
 const env={DB:{prepare:()=>({run:async()=>{},first:async()=>({cursor:42})})}};
 for(const path of ['events','discord-events']){
 const url=new URL('https://example.test/api/radio/plugin/'+path+'?after=-1');
 const r=await handleRadioEvents(new Request(url),env,url);
 assert.deepEqual(await r.json(),{events:[],cursor:42});
 }
});
