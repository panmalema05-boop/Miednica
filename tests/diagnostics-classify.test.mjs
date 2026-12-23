import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyDiagnostic} from '../src/diagnostics/classify.mjs';
test('diagnostic labels omit query and arbitrary paths',()=>{
 const r=classifyDiagnostic(new Request('https://miednica.site/api/radio/plugin/private-secret?token=secret',{headers:{'User-Agent':'RuneLite'}}));
 assert.deepEqual(r,{endpoint:'/api/radio/plugin/*',source:'plugin-indicated',method:'GET',upgrade:false});
});
test('diagnostic control traffic and assets excluded',()=>{
 for(const path of ['/api/boss-week/diagnostics','/api/boss-week/diagnostics/start','/image.png'])assert.equal(classifyDiagnostic(new Request('https://miednica.site'+path)),null);
});
test('browser telemetry is not classified as plugin merely by route',()=>{
 assert.equal(classifyDiagnostic(new Request('https://miednica.site/api/radio/plugin/track-progress',{headers:{'Sec-Fetch-Site':'same-origin'}})).source,'browser-indicated');
});

test('known routes are individually classified without query data',()=>{
 for(const path of ['/api/radio/plugin/status','/api/radio/plugin/listener-events','/api/radio/plugin/pair/status','/api/radio/plugin/snapshot','/api/admin/status','/api/clan-coffer','/api/party-finder','/api/ge-prices','/api/wom/activity']){
 const result=classifyDiagnostic(new Request('https://miednica.site'+path+'?token=private',{method:'POST',headers:{'User-Agent':'okhttp'}}));
 assert.deepEqual(result,{endpoint:path,source:'plugin-indicated',method:'POST',upgrade:false});
 }
});
test('unknown paths remain bounded labels',()=>{
 for(const path of ['/api/radio/plugin/pair/private-id','/api/private-id','/api/clan/private-id']){
 const result=classifyDiagnostic(new Request('https://miednica.site'+path));
 assert.ok(!JSON.stringify(result).includes('private-id'));
 }
});

test('R76 remaining static routes retain fixed labels and omit sensitive query data',()=>{
 for(const path of ['/api/boss-week/admin','/api/discord/events','/api/discord/events/webhook','/api/clan/drops/share','/api/clan/drops/image','/api/admin/clan/achievements','/api/header-announcements','/api/clue/balance','/api/clue/draw','/api/clue/use','/api/trees','/api/vote','/api/admin/trees','/api/admin/clan/weekly-reset']){
  const result=classifyDiagnostic(new Request('https://miednica.site'+path+'?secret=private'));
  assert.equal(result.endpoint,path);assert.ok(!JSON.stringify(result).includes('private'));
 }
 assert.equal(classifyDiagnostic(new Request('https://miednica.site/api/users/private-id')).endpoint,'/api/other');
});
