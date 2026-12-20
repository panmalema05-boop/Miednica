import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stagingHtml} from '../scripts/staging-profile.mjs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('staging defaults off, rejects unknown profiles and preserves source HTML',()=>{
 assert.equal(stagingHtml(html),html);assert.equal(stagingHtml(html,'off'),html);
 assert.throws(()=>stagingHtml(html,'production'),/Unknown/);
 assert.throws(()=>stagingHtml('<html></html>','radio-chat'),/Unexpected/);
});
test('radio-chat loads public dependencies before every consumer without enabling unrelated flags',()=>{
 const out=stagingHtml(html,'radio-chat');
 const match=out.match(/<head>\n([\s\S]*?)\n/);
 const window={};vm.runInNewContext(match[1].slice(8,-9),{window});
 assert.deepEqual(window,{OSRS_REALTIME_RADIO_ENABLED:true,OSRS_REALTIME_CHAT_ENABLED:true});
 const scripts=['realtime-client','realtime-polling','realtime-shared','clan-ranks','boss-week','header-actors','chat','radio'];
 let prev=-1;for(const name of scripts){const next=out.indexOf('/js/'+name+'.js');assert.ok(next>prev,name);prev=next;}
 assert.equal(out.replace(/<head>\n<script>[\s\S]*?<\/script>\n(?:<script src="\/js\/realtime-[^"]+"><\/script>\n){3}/,'<head>'),html);
 assert.throws(()=>stagingHtml(out,'radio-chat'),/Unexpected/);
});
