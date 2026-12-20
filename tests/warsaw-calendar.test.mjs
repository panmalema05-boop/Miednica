import test from 'node:test';
import assert from 'node:assert/strict';
import {getWarsawWeekBounds,getWarsawMonthBounds} from '../src/warsaw-calendar.mjs';
test('Warsaw week spans spring clock change',()=>{
 const b=getWarsawWeekBounds(Date.parse('2026-03-29T12:00:00Z'));
 assert.equal(new Date(b.start).toISOString(),'2026-03-22T23:00:00.000Z');
 assert.equal(new Date(b.end).toISOString(),'2026-03-29T22:00:00.000Z');
});
test('Warsaw month spans autumn clock change',()=>{
 const b=getWarsawMonthBounds(Date.parse('2026-10-25T12:00:00Z'));
 assert.equal(new Date(b.start).toISOString(),'2026-09-30T22:00:00.000Z');
 assert.equal(new Date(b.end).toISOString(),'2026-10-31T23:00:00.000Z');
});
