import test from 'node:test';
import assert from 'node:assert/strict';
import {handleGePrices} from '../src/routes/ge-prices.mjs';
test('GE preserves tracked IDs and cache policy',async()=>{
 const url=new URL('https://example.test/api/ge-prices');
 const r=await handleGePrices(new Request(url),url,async()=>Response.json({data:{20997:{high:100},123:{high:2}}}));
 assert.deepEqual(await r.json(),{data:{20997:{high:100}}});
 assert.equal(r.headers.get('cache-control'),'public, max-age=60');
 const failed=await handleGePrices(new Request(url),url,async()=>new Response('',{status:503}));
 assert.equal(failed.status,502);
});
