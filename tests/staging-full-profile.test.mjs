import test from 'node:test';
import assert from 'node:assert/strict';
import {stagingHtml} from '../scripts/staging-profile.mjs';
test('request-reduction staging profile is explicit and original profiles unchanged',()=>{
 const original='<html><head></head><body></body></html>';
 assert.equal(stagingHtml(original,'off'),original);
 assert.equal(stagingHtml(original,'radio-chat'),original.replace('<head>','<head>\n<script>window.OSRS_REALTIME_RADIO_ENABLED=true;window.OSRS_REALTIME_CHAT_ENABLED=true;</script>\n<script src="/js/realtime-client.js"></script>\n<script src="/js/realtime-polling.js"></script>\n<script src="/js/realtime-shared.js"></script>\n'));
 const full=stagingHtml(original,'request-reduction');
 const flags=[...full.matchAll(/window\.OSRS_([A-Z_]+)_ENABLED=true;/g)].map(m=>m[1]);
 assert.deepEqual(flags,['REALTIME_RADIO','REALTIME_CHAT','REALTIME_BOSS_WEEK','REALTIME_ANNOUNCEMENTS','ADAPTIVE_ADMIN','SHARED_HEARTBEAT','IDLE_HEARTBEAT','PRESENCE_WS','REALTIME_RADIO_SCOPE','ADAPTIVE_TELEMETRY','SHARED_TELEMETRY','GLOBAL_TELEMETRY','TELEMETRY_WS','REALTIME_POLL_SPREAD']);
 assert.equal(full.match(/<script src=/g).length,3);
 assert.throws(()=>stagingHtml(full,'request-reduction'));
 assert.throws(()=>stagingHtml(original,'production'));
});
