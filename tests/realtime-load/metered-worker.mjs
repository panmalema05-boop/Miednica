// Local-only metered Worker. Never deploy this test entrypoint.
import worker from '../../worker.js';
import {sha256} from '../../src/auth.mjs';
import {listenerUpsert} from '../../src/routes/radio-listeners.mjs';
import { RealtimeHub as ProductionHub } from '../../src/realtime/durable-object.mjs';
import { telemetryReporterSchema } from '../../scripts/radio-telemetry-reporter-schema.mjs';
import { exactListenerCountSchema } from '../../scripts/radio-exact-count-schema.mjs';
import { expiryGuardSchema, expiryGuardRemoveIndex } from '../../scripts/radio-expiry-guard-schema.mjs';

function measure(db, totals) {
  function record(result, sql) {
    const {rows_read,rows_written}=result.meta??{};
    if (![rows_read,rows_written].every(Number.isFinite)) throw Error('Missing D1 metadata');
    totals.read+=rows_read;totals.written+=rows_written;totals.statements++;
    if(sql?.startsWith('UPDATE radio_listener_expiry_guard SET lower_bound=COALESCE('))totals.guardMaintenanceWrites=(totals.guardMaintenanceWrites??0)+rows_written;
    return result;
  }
  function wrap(stmt,sql) {
    return {
      stmt,sql,
      bind(...args){return wrap(stmt.bind(...args),sql);},
      async run(){return record(await stmt.run(),sql);},
      async all(){return record(await stmt.all(),sql);},
      async first(column){
        // Native first() does not expose meta. For the audited endpoints this
        // uses all() and returns the first row; may overread if not unique/LIMIT 1.
        const row=record(await stmt.all(),sql).results[0]??null;
        return column===undefined||row===null?row:row[column];
      }
    };
  }
  return {
    prepare(sql){return wrap(db.prepare(sql),sql);},
    async batch(items){const results=await db.batch(items.map(i=>i.stmt));return results.map((r,i)=>record(r,items[i].sql));}
  };
}
// Test-only subclass: include D1 work done inside the Durable Object.
export class RealtimeHub extends ProductionHub {
  constructor(ctx,env){
    const totals={read:0,written:0,statements:0};
    super(ctx,{...env,DB:measure(env.DB,totals)});
    this.totals=totals;
  }
  // Test-only RPC: flip routing without reconnecting existing tagged sockets.
  scopeTags(enabled){
    this.core.env.REALTIME_SCOPE_TAGS_ENABLED=String(enabled);
    const ctx=this.core.ctx;
    return {all:ctx.getWebSockets().length,tagged:ctx.getWebSockets("scope-v1").length,allTopics:ctx.getWebSockets("scope-all-v1").length};
  }
  async publicAtomic(enabled){
    this.core.env.RADIO_PUBLIC_ATOMIC_READY=String(enabled);
    this.takeMetrics();
    const snapshot=await this.core.readRadioPublic();
    return {snapshot,d1:this.takeMetrics()};
  }
  takeMetrics(){const result={...this.totals};Object.assign(this.totals,{read:0,written:0,statements:0,guardMaintenanceWrites:0});return result;}
}
export default {
  async fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    // Test-only exact duplicate benchmark uses the real production upsert
    // helper with the already persisted millisecond, not browser clock guesses.
    if(path==='/__local-meter-dedup'&&request.method==='POST'){
      const rows=(await env.DB.prepare("SELECT client_id,last_seen FROM radio_listeners ORDER BY client_id").all()).results;
      const run=async(flag,advance=0)=>{
        const totals={read:0,written:0,statements:0};
        const measured={...env,DB:measure(env.DB,totals),RADIO_PRESENCE_DEDUP_ENABLED:String(flag)};
        for(let i=0;i<rows.length;i+=25)await measured.DB.batch(rows.slice(i,i+25).map(r=>listenerUpsert(measured,r.client_id,r.last_seen+advance)));
        return totals;
      };
      return Response.json({size:rows.length,before:await run(false),after:await run(true),renewal:await run(true,1),rollback:await run(false,1)});
    }
    if(path==='/__local-meter-queue-vote-seed'&&request.method==='POST'){
      const {variant}=await request.json();
      if(![0,1,2].includes(variant))return new Response('invalid variant',{status:400});
      const videoId=['queueTest01','queueTest02','queueTest03'][variant];
      const row=await env.DB.prepare("INSERT INTO radio_queue(video_id,title,thumbnail_url,requested_by,status,created_at) VALUES(?,?,NULL,?,'queued',?) RETURNING id").bind(videoId,'Synthetic vote fixture','Fixture',Date.now()).first();
      return Response.json({queueId:row.id});
    }
    if(path==='/__local-meter-skip-pairings'&&request.method==='POST'){
      const rows=(await env.DB.prepare("SELECT client_id FROM radio_listeners ORDER BY client_id").all()).results;
      for(let i=0;i<rows.length;i+=25){
        const statements=await Promise.all(rows.slice(i,i+25).map(async r=>env.DB.prepare("INSERT INTO radio_plugin_pairings(token_hash,client_id,created_at) VALUES(?,?,?)").bind(await sha256('local-rune-lite-token-'+r.client_id+'-0000000000'),r.client_id,Date.now())));
        await env.DB.batch(statements);
      }
      return Response.json({size:rows.length});
    }
    if(path==='/__local-meter-public-atomic'&&request.method==='POST'){
      const {enabled}=await request.json();
      const hub=env.REALTIME_HUB.get(env.REALTIME_HUB.idFromName('public-v1'));
      return Response.json(await hub.publicAtomic(enabled===true));
    }
    if(path==='/__local-meter-scope-tags'&&request.method==='POST'){
      const {enabled}=await request.json();
      const hub=env.REALTIME_HUB.get(env.REALTIME_HUB.idFromName('public-v1'));
      return Response.json(await hub.scopeTags(enabled===true));
    }
    if(path==='/__local-meter-publish'&&request.method==='POST'){
      const {topic}=await request.json();
      const hub=env.REALTIME_HUB.get(env.REALTIME_HUB.idFromName('public-v1'));
      return Response.json({delivered:await hub.publish(topic)});
    }
    if(path==='/__local-meter-do'&&request.method==='POST'){
      const hub=env.REALTIME_HUB.get(env.REALTIME_HUB.idFromName('public-v1'));
      return Response.json(await hub.takeMetrics());
    }
    if(path==='/__local-meter-setup'&&request.method==='POST'){
      await env.DB.batch([...exactListenerCountSchema,...expiryGuardSchema,telemetryReporterSchema].map(sql=>env.DB.prepare(sql)));
      return new Response('meter setup');
    }
    if(path==='/__local-meter-enable'&&request.method==='POST'){
      await env.DB.batch(expiryGuardRemoveIndex.map(sql=>env.DB.prepare(sql)));
      return new Response('guarded index ready');
    }
    if(request.headers.get('Upgrade')?.toLowerCase()==='websocket')return worker.fetch(request,env,ctx);
    const guarded=request.headers.get('X-Local-Guarded')==='true';
    const totals={read:0,written:0,statements:0};
    const response=await worker.fetch(request,{...env,DB:measure(env.DB,totals),RADIO_EXACT_COUNT_SCHEMA_READY:guarded?'true':'false',RADIO_EXPIRY_SCAN_GUARD_READY:guarded?'true':'false',RADIO_TELEMETRY_WS_ENABLED:request.headers.get('X-Local-Telemetry-WS')==='true'?'true':'false',RADIO_TELEMETRY_REPORTER_READY:request.headers.get('X-Local-Telemetry-Lease')==='true'?'true':'false',RADIO_PRESENCE_STEADY_READY:request.headers.get('X-Local-Presence-Steady')==='true'?'true':'false',RADIO_PUBLIC_COALESCE_ENABLED:request.headers.get('X-Local-Public-Coalesce')==='true'?'true':'false',RADIO_QUEUE_SKIP_SCHEMA_READY:request.headers.get('X-Local-Queue-Skip-Schema')==='true'?'true':'false',RADIO_SKIP_STATUS_EXACT_READY:request.headers.get('X-Local-Skip-Status-Exact')==='true'?'true':'false',RADIO_SNAPSHOT_STEADY_READY:request.headers.get('X-Local-Snapshot-Steady')==='true'?'true':'false',RADIO_SNAPSHOT_EXACT_COUNT_READY:request.headers.get('X-Local-Snapshot-Exact')==='false'?'false':guarded?'true':'false'},ctx);
    const headers=new Headers(response.headers);
    headers.set('X-Local-D1-Reads',String(totals.read));headers.set('X-Local-D1-Writes',String(totals.written));headers.set('X-Local-D1-SQL',String(totals.statements));headers.set('X-Local-D1-Guard-Writes',String(totals.guardMaintenanceWrites??0));
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};

