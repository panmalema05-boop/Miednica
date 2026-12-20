import {handleRadioTelemetry} from '../../src/routes/radio-telemetry.mjs';
import {handleRadioSkip} from '../../src/routes/radio-skip.mjs';
import {sha256} from '../../src/auth.mjs';
import {ensureRadioBanTables} from '../../src/storage/radio-moderation.mjs';
import {auditHeartbeat,auditGuardedHeartbeat} from './heartbeat-audit.mjs';
import {auditHeartbeatWrites} from './heartbeat-write-audit.mjs';
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==='/heartbeat-write-audit')return auditHeartbeatWrites(env);
  if(url.pathname==='/guarded-heartbeat-audit')return auditGuardedHeartbeat(env);
  if(url.pathname==='/heartbeat-audit')return auditHeartbeat(env);
  if(url.pathname!=='/rehearsal')return new Response('Not found',{status:404});
  const token='a'.repeat(48),client='client-test-123',video='abcdefghijk';
  const db=env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS radio_state(id INTEGER PRIMARY KEY,video_id TEXT,started_at INTEGER)').run();
  await db.prepare('INSERT OR REPLACE INTO radio_listeners VALUES (?,?)').bind(client,Date.now()).run();
  await db.prepare('INSERT OR REPLACE INTO radio_state VALUES (1,?,123)').bind(video).run();
  await db.prepare('INSERT OR REPLACE INTO radio_plugin_pairings VALUES (?,?,100)').bind(await sha256(token),client).run();
  await db.prepare('INSERT OR REPLACE INTO radio_skip_votes VALUES (?,?,123,124)').bind(client,video).run();
  const results=[];
  for(const ready of ['false','true','false']){
   const flags={...env,RADIO_HEARTBEAT_SCHEMA_READY:ready,RADIO_MODERATION_SCHEMA_READY:ready,RADIO_SKIP_SCHEMA_READY:ready,RADIO_PAIRING_SCHEMA_READY:ready,CLUE_WALLET_SCHEMA_READY:ready};
   const req=new Request('https://example.test/api/radio/plugin/skip-status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,videoId:video,startedAt:123})});
   const response=await handleRadioSkip(req,flags,new URL(req.url),()=>ensureRadioBanTables(flags));
   results.push({status:response.status,cache:response.headers.get('Cache-Control'),body:await response.json()});
  }
  const voteResults=[];
  const sqlAudit=[];
  await db.prepare('ALTER TABLE radio_state ADD COLUMN current_queue_id INTEGER').run();
  await db.prepare('ALTER TABLE radio_state ADD COLUMN updated_at INTEGER').run();
  await db.prepare('CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,video_id TEXT,status TEXT,queue_position INTEGER)').run();
  for(const ready of ['false','true','false']){
   const flags={...env,RADIO_MODERATION_SCHEMA_READY:ready,RADIO_SKIP_SCHEMA_READY:ready};
   await db.prepare('DELETE FROM radio_skip_votes').run();
   await db.prepare('DELETE FROM radio_listeners').run();
   for(const id of [client,'client-test-456'])await db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(id,Date.now()).run();
   await db.prepare('DELETE FROM radio_queue').run();
   await db.prepare("INSERT INTO radio_queue VALUES (1,?,'playing',1),(2,'zyxwvutsrqp','queued',2)").bind(video).run();
   await db.prepare('UPDATE radio_state SET current_queue_id=1,video_id=?,started_at=123 WHERE id=1').bind(video).run();
   let statements=0;
   const countedDB={prepare(sql){statements++;return db.prepare(sql);},batch(items){return db.batch(items);},exec(sql){statements++;return db.exec(sql);}};
   flags.DB=countedDB;
   const vote=async(path,body)=>{
    const req=new Request('https://example.test'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const res=await handleRadioSkip(req,flags,new URL(req.url),()=>ensureRadioBanTables(flags));
    return {status:res.status,body:await res.json()};
   };
   const first=await vote('/api/radio/plugin/skip',{token,videoId:video,startedAt:123});
   const duplicate=await vote('/api/radio/plugin/skip',{token,videoId:video,startedAt:123});
   const browser=await vote('/api/radio/skip',{clientId:'client-test-456',videoId:video,startedAt:123});
   sqlAudit.push({ready,statements});
   const state=await db.prepare('SELECT current_queue_id,video_id FROM radio_state WHERE id=1').first();
   const queue=(await db.prepare('SELECT id,status FROM radio_queue ORDER BY id').all()).results;
   const votes=await db.prepare('SELECT COUNT(*) AS count FROM radio_skip_votes').first();
   voteResults.push({first,duplicate,browser,state,queue,votes});
  }
  console.log('D1_LOCAL_VOTE_SQL_AUDIT',JSON.stringify(sqlAudit));
  await db.prepare('ALTER TABLE radio_queue ADD COLUMN title TEXT').run();
  await db.prepare("UPDATE radio_queue SET title='Track' WHERE id=2").run();
  const telemetryAudit=[];
  for(const ready of ['false','true','false']){
   const metrics=[];
   const measured={prepare(sql){
    const wrap=stmt=>({bind(...args){return wrap(stmt.bind(...args));},async run(){const r=await stmt.run();metrics.push({sql:sql.split(' ')[0],read:r.meta?.rows_read??null,written:r.meta?.rows_written??null});return r;},async first(){const r=await stmt.all();metrics.push({sql:sql.split(' ')[0],read:r.meta?.rows_read??null,written:r.meta?.rows_written??null});return r.results[0]??null;}});
    return wrap(db.prepare(sql));
   }};
   const flags={...env,DB:measured,RADIO_TELEMETRY_SCHEMA_READY:ready};
   const state=await db.prepare('SELECT video_id,started_at FROM radio_state WHERE id=1').first();
   const origin='https://example.test';
   const post=new Request(origin+'/api/radio/plugin/track-progress',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({videoId:state.video_id,startedAt:state.started_at,duration:180,currentTime:42,playing:true})});
   const response=await handleRadioTelemetry(post,flags,new URL(post.url));
   const get=new Request(origin+'/api/radio/plugin/current-track');
   const read=await handleRadioTelemetry(get,flags,new URL(get.url));
   const body=await read.json();
   if(response.status!==200||read.status!==200||body.currentTime!==42||body.videoId!==state.video_id)throw Error('Telemetry API mismatch');
   telemetryAudit.push({ready,metrics});
  }
  console.log('D1_LOCAL_TELEMETRY_SQL_AUDIT',JSON.stringify(telemetryAudit));
  const listenerIndexAudit=[];
  for(const size of [10,25,50,100,200]){
   for(const expired of [0,Math.floor(size/10)]){
    for(const indexed of [false,true]){
     const table='listener_bench_'+size+'_'+expired+'_'+Number(indexed);
     await db.prepare('CREATE TABLE '+table+'(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL)').run();
     await db.batch(Array.from({length:size},(_,i)=>db.prepare('INSERT INTO '+table+' VALUES (?,?)').bind('client-'+i,i<expired?100:1000)));
     if(indexed)await db.prepare('CREATE INDEX '+table+'_seen ON '+table+'(last_seen)').run();
     const metrics=[];
     for(const [name,sql,args] of [
      ['heartbeat','UPDATE '+table+' SET last_seen=? WHERE client_id=?',[1100,'client-'+(size-1)]],
      ['cleanup','DELETE FROM '+table+' WHERE last_seen < ?',[500]],
      ['count','SELECT COUNT(*) AS count FROM '+table+' WHERE last_seen >= ?',[500]]
     ]){
      const plan=(await db.prepare('EXPLAIN QUERY PLAN '+sql).bind(...args).all()).results;
      if(name!=='heartbeat'&&plan.some(p=>p.detail.includes(table+'_seen'))!==indexed)throw Error('Unexpected index plan: '+table+' '+name);
      const stmt=db.prepare(sql).bind(...args);
      const r=name==='count'?await stmt.all():await stmt.run();
      if(name==='count'&&r.results[0].count!==size-expired)throw Error('Listener count mismatch');
      metrics.push({name,read:r.meta?.rows_read??null,written:r.meta?.rows_written??null,plan});
     }
     listenerIndexAudit.push({size,expired,indexed,metrics});
    }
   }
  }
  console.log('D1_LOCAL_LISTENER_INDEX_AUDIT',JSON.stringify(listenerIndexAudit));
  const retentionAudit=[];
  for(const size of [0,4999,5000,5001,5100]){
   for(const optimized of [false,true]){
    const table='retention_'+size+'_'+Number(optimized);
    await db.prepare('CREATE TABLE '+table+'(id INTEGER PRIMARY KEY AUTOINCREMENT,message TEXT NOT NULL,created_at INTEGER NOT NULL)').run();
    await db.prepare('WITH RECURSIVE seq(n) AS (SELECT 1 WHERE ?>0 UNION ALL SELECT n+1 FROM seq WHERE n<?) INSERT INTO '+table+'(id,message,created_at) SELECT n*2,\'event\',n FROM seq').bind(size,size).run();
    const sql=optimized?'DELETE FROM '+table+' WHERE id < (SELECT id FROM '+table+' ORDER BY id DESC LIMIT 1 OFFSET 4999)':'DELETE FROM '+table+' WHERE id NOT IN (SELECT id FROM '+table+' ORDER BY id DESC LIMIT 5000)';
    const r=await db.prepare(sql).run();
    const state=await db.prepare('SELECT COUNT(*) AS count,MIN(id) AS oldest,MAX(id) AS newest FROM '+table).first();
    if(state.count!==Math.min(size,5000)||state.oldest!==(size?2*Math.max(1,size-4999):null)||state.newest!==(size?size*2:null))throw Error('Retention mismatch');
    retentionAudit.push({size,optimized,read:r.meta?.rows_read??null,written:r.meta?.rows_written??null,state});
   }
  }
  console.log('D1_LOCAL_RETENTION_AUDIT',JSON.stringify(retentionAudit));
  return Response.json({statusResults:results,voteResults,sqlAudit,telemetryAudit,listenerIndexAudit,retentionAudit});
 }
};
