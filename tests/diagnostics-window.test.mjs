import test from 'node:test';
import assert from 'node:assert/strict';
import {DiagnosticWindow} from '../src/diagnostics/window.mjs';
const label={source:'browser-indicated',method:'GET',endpoint:'/api/radio',upgrade:false};
test('window counts only active time and stops automatically',()=>{
 const w=new DiagnosticWindow();assert.equal(w.record(label,200,0),false);
 w.start(5,1000);assert.throws(()=>w.start(5,2000));
 w.record(label,200,1000);w.record(label,503,6000);
 assert.equal(w.record(label,200,301000),false);
 const s=w.snapshot(301000);assert.equal(s.total,2);assert.deepEqual(s.buckets,{0:1,1:1});assert.equal(s.active,false);
});
test('stop and snapshot isolation',()=>{
 const w=new DiagnosticWindow();w.start(5,0);w.record(label,200,1);
 const s=w.stop(2);s.total=99;assert.equal(w.snapshot(3).total,1);assert.equal(w.record(label,200,3),false);
});

test('D1 totals aggregate independently of request counts',()=>{
 const w=new DiagnosticWindow();w.start(5,1000);
 const label={source:'browser-indicated',method:'GET',endpoint:'/api/radio',upgrade:false};
 const m={statements:2,rowsRead:7,rowsWritten:1,unreported:1,errors:0};
 w.record(label,200,2000,m);w.record(label,200,3000,m);
 const result=w.snapshot(4000);assert.equal(result.total,2);assert.deepEqual(Object.values(result.d1)[0],{statements:4,rowsRead:14,rowsWritten:2,unreported:2,errors:0});
});
