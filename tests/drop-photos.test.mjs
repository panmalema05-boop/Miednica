import test from 'node:test';
import assert from 'node:assert/strict';
import {handleDropPhotos} from '../src/routes/drop-photos.mjs';
test('drop photo validation and admin deletion guard',async()=>{
 const env={DB:{prepare:()=>({run:async()=>{}})}};
 for(const [path,method,status] of [['/api/clan/drops/share','POST',400],['/api/clan/drops/image?id=0','GET',404],['/api/admin/clan/achievements','DELETE',401]]){
 const url=new URL('https://example.test'+path);
 const r=await handleDropPhotos(new Request(url,{method,...(method==='POST'?{body:'{}'}:{})}),env,url);
 assert.equal(r.status,status);
 }
});
test('image chunks are assembled in order',async()=>{
 const url=new URL('https://example.test/api/clan/drops/image?id=1');
 const env={DB:{prepare(sql){return {run:async()=>{},bind(){return this},first:async()=>({id:1}),all:async()=>({results:[{chunk_data:[137,80,78,71]},{chunk_data:[13,10,26,10]}]})}}}};
 const r=await handleDropPhotos(new Request(url),env,url);
 assert.equal(r.status,200);
 assert.equal(r.headers.get('content-type'),'image/png');
 assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[137,80,78,71,13,10,26,10]);
});
