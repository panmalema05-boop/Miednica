import test from 'node:test';
import assert from 'node:assert/strict';
import {DiagnosticWindow} from '../src/diagnostics/window.mjs';
import {classifyDiagnostic} from '../src/diagnostics/classify.mjs';
for(const users of [1,5,10,25,50,100]){
 test('diagnostic aggregation: '+users+' clients, 15 minutes',()=>{
  const w=new DiagnosticWindow();w.start(15,0);
  const label=classifyDiagnostic(new Request('https://miednica.site/api/radio',{headers:{'Sec-Fetch-Site':'same-origin'}}));
  const metrics={statements:2,rowsRead:3,rowsWritten:0,unreported:0,errors:0};
  for(let second=0;second<900;second+=2)for(let user=0;user<users;user++)assert.equal(w.record(label,200,second*1000,metrics),true);
  const result=w.snapshot(900000);
  assert.equal(result.total,450*users);assert.equal(result.active,false);
  assert.equal(Object.values(result.d1)[0].statements,900*users);
  assert.equal(Object.keys(result.buckets).length,180);
  assert.ok(JSON.stringify(result).length<16000);
  assert.equal(w.record(label,200,900000,metrics),false);
 });
}
