import test from 'node:test';
import assert from 'node:assert/strict';
import {meterD1,newD1Metrics} from '../src/diagnostics/d1-meter.mjs';
test('D1 wrapper preserves bindings and results, marks missing metadata',async()=>{
 const statement={bind(){return this},async all(){return {results:[],meta:{rows_read:3,rows_written:0}}},async first(){return {value:1}}};
 const db={prepare(){return statement},async batch(items){assert.equal(items[0],statement);return [{meta:{rows_read:1,rows_written:2}}]}};
 const m=newD1Metrics(),wrapped=meterD1(db,m);
 await wrapped.prepare('secret').bind('secret').all();
 assert.deepEqual(await wrapped.prepare('secret').first(),{value:1});
 await wrapped.batch([wrapped.prepare('secret')]);
 assert.deepEqual(m,{statements:3,rowsRead:4,rowsWritten:2,unreported:1,errors:0});
});
