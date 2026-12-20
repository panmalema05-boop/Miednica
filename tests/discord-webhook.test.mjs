import test from 'node:test';
import assert from 'node:assert/strict';
import {handleDiscordWebhook} from '../src/routes/discord-webhook.mjs';
test('Discord webhook rejects missing secret, oversized body and wrong channel',async()=>{
 const url=new URL('https://example.test/api/discord/events/webhook');
 const req=(body,key='fixture')=>new Request(url,{method:'POST',headers:{'X-Mennica-Webhook-Key':key},body});
 const env={DISCORD_EVENTS_WEBHOOK_SECRET:'fixture',DISCORD_EVENTS_CHANNEL_ID:'expected'};
 assert.equal((await handleDiscordWebhook(req('{}','wrong'),env,url)).status,401);
 assert.equal((await handleDiscordWebhook(req('x'.repeat(65537)),env,url)).status,413);
 assert.equal((await handleDiscordWebhook(req(JSON.stringify({channel_id:'other',content:'test'})),env,url)).status,403);
 assert.equal((await handleDiscordWebhook(req(JSON.stringify({channel_id:'expected'})),env,url)).status,400);
 assert.equal(await handleDiscordWebhook(new Request(url),env,url),null);
});
