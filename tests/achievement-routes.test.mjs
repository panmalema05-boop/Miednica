import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAchievements} from '../src/routes/achievements.mjs';
test('empty achievement history retains response contract',async()=>{
 const url=new URL('https://example.test/api/clan/achievements');
 const stmt={run:async()=>({}),all:async()=>({results:[]}),first:async()=>null,bind(){return this}};
 const env={DB:{prepare:()=>stmt}};
 const r=await handleAchievements(new Request(url),env,url);
 assert.equal(r.status,200);
 const data=await r.json();
 assert.deepEqual(data.weeklyDropStats,{totalValueGp:0,dropCount:0});
 assert.deepEqual(data.achievements,[]);
 assert.deepEqual(data.dropPagination,{page:1,pages:1,total:0,pageSize:30});
 assert.deepEqual(data.collectionPagination,{page:1,pages:1,total:0,pageSize:30});
 assert.deepEqual(data.drops,[]);
 assert.equal(data.monthlyTopDropper,null);
});
test('invalid achievement event is rejected',async()=>{
 const url=new URL('https://example.test/api/clan/achievements/events');
 const env={DB:{prepare:()=>({run:async()=>{}})}};
 const r=await handleAchievements(new Request(url,{method:'POST',body:'{}'}),env,url);
 assert.equal(r.status,400);
});
