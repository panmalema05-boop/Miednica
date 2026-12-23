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
