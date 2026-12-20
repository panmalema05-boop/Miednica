import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioTelemetry} from '../src/routes/radio-telemetry.mjs';
test('telemetry schema flag preserves API and reduces SQL statements',async()=>{
 const results=[];
 for(const ready of ['false','true','false']){
  const sql=[];
  const row={videoId:'abcdefghijk',startedAt:123,title:'Track',duration:180,currentTime:42,playing:1,progressUpdatedAt:456};
  const DB={prepare(statement){sql.push(statement);return {first:async()=>row,run:async()=>({meta:{changes:1}}),bind(){return this;}};}};
  const env={DB,RADIO_TELEMETRY_SCHEMA_READY:ready};
  const origin='https://miednica.site';
  const post=new Request(origin+'/api/radio/plugin/track-progress',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({videoId:row.videoId,startedAt:123,duration:180,currentTime:42,playing:true})});
  const response=await handleRadioTelemetry(post,env,new URL(post.url));
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{success:true});
  const write=sql.length;
  const get=new Request(origin+'/api/radio/plugin/current-track');
  const readResponse=await handleRadioTelemetry(get,env,new URL(get.url));
  assert.equal(readResponse.status,200);assert.equal(readResponse.headers.get('Cache-Control'),'no-store');assert.equal(readResponse.headers.get('Access-Control-Allow-Origin'),'*');
  assert.deepEqual(await readResponse.json(),{...row,playing:true});
  results.push({ready,write,read:sql.length-write});
 }
 assert.deepEqual(results,[{ready:'false',write:3,read:2},{ready:'true',write:2,read:1},{ready:'false',write:3,read:2}]);
 console.log('TELEMETRY_SQL_STATEMENT_AUDIT',JSON.stringify(results));
});
