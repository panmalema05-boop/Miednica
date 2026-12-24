import test from 'node:test';
import assert from 'node:assert/strict';
import {handlePublicSnapshot} from '../src/routes/public-snapshot.mjs';
test('public snapshot rejects private, duplicate and unexpected inputs before accessing storage',async()=>{
 for(const query of ['','include=private','include=boss,boss','include=boss&include=calendar','include=boss&token=secret','include=boss,calendar,board,announcements,private']){
  const url=new URL('https://example.test/api/public/snapshot?'+query);
  const response=await handlePublicSnapshot(new Request(url),{},url);
  assert.equal(response.status,400,query);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
 }
 const url=new URL('https://example.test/api/public/snapshot?include=boss');
 const response=await handlePublicSnapshot(new Request(url,{method:'POST'}),{},url);
 assert.equal(response.status,405);
 assert.equal(response.headers.get('Allow'),'GET');
});
