import { expiryGuardSchema, expiryGuardRemoveIndex, expiryGuardRollback } from "../../scripts/radio-expiry-guard-schema.mjs";
import { cleanupRadioListeners } from "../../src/storage/radio-listener-expiry.mjs";
import { exactListenerCountSchema } from '../../scripts/radio-exact-count-schema.mjs';
import { handleRadioListeners } from '../../src/routes/radio-listeners.mjs';

const sizes = [1, 10, 25, 50, 100];
const client = i => 'audit-listener-' + i;

// Test-only instrumentation: first() is implemented with all() for the
// unique-row and aggregate SELECTs in this handler, to expose native D1 meta.
function measure(db, metrics) {
  function record(sql, result) {
    const { rows_read, rows_written, changes } = result.meta ?? {};
    if (![rows_read, rows_written, changes].every(Number.isFinite)) {
      throw new Error('D1 did not expose native row metadata for ' + sql);
    }
    metrics.push({ sql, read: rows_read, written: rows_written, changes });
    return result;
  }
  function wrap(sql, stmt) {
    return {
      sql, stmt,
      bind(...args) { return wrap(sql, stmt.bind(...args)); },
      async run() { return record(sql, await stmt.run()); },
      async first(column) {
        const row = record(sql, await stmt.all()).results[0] ?? null;
        return column === undefined || row === null ? row : row[column];
      }
    };
  }
  return {
    prepare(sql) { return wrap(sql, db.prepare(sql)); },
    async batch(items) {
      const results = await db.batch(items.map(item => item.stmt));
      return results.map((result, index) => record(items[index].sql, result));
    }
  };
}

export async function auditHeartbeat(env) {
  const db = env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS radio_listeners (client_id TEXT PRIMARY KEY, last_seen INTEGER NOT NULL)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_radio_listeners_last_seen ON radio_listeners(last_seen)').run();
  const report = [];
  // Native atomic bootstrap from existing rows, then repeat to prove idempotency.
  for (let i=0;i<2;i++) await db.batch(exactListenerCountSchema.map(sql=>db.prepare(sql)));
  const checkCounter = async () => {
    const actual = await db.prepare('SELECT COUNT(*) AS count FROM radio_listeners').first();
    const counter = await db.prepare('SELECT count FROM radio_listener_exact_count WHERE id=1').first();
    if (actual.count !== counter.count) throw Error('Exact counter drift: '+JSON.stringify({actual,counter}));
  };
  await checkCounter();
  for (const size of sizes) {
    for (const [ready, exact, profile] of [
      ['false', 'false', 'legacy'], ['true', 'false', 'ready'],
      ['true', 'true', 'exact'], ['true', 'false', 'rollback'],
      ['false', 'false', 'legacy-rollback']
    ]) {
      const now = Date.now();
      await db.prepare('DELETE FROM radio_listeners').run();
      await db.batch(Array.from({ length: size }, (_, i) =>
        db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(client(i), now - 1000)));
      await db.prepare('UPDATE radio_plugin_status SET listener_count=? WHERE id=1').bind(Math.min(size, 50)).run();
      await db.prepare('UPDATE radio_listener_status SET has_listeners=1 WHERE id=1').run();
      const metrics = [];
      const request = new Request('https://example.test/api/radio/listeners', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: client(0), enabled: true })
      });
      const response = await handleRadioListeners(request, {
        ...env, DB: measure(db, metrics), RADIO_HEARTBEAT_SCHEMA_READY: ready, RADIO_EXACT_COUNT_SCHEMA_READY: exact, REALTIME_ENABLED: 'false'
      }, new URL(request.url));
      const body = await response.json();
      const updated = await db.prepare('SELECT last_seen FROM radio_listeners WHERE client_id=?').bind(client(0)).first();
      if (response.status !== 200 || body.success !== true || body.count !== size ||
          response.headers.get('Cache-Control') !== 'no-store' || updated.last_seen < now) {
        throw new Error('Heartbeat response/state mismatch: ' + JSON.stringify({size, ready, body, updated}));
      }
      const total = metrics.reduce((t, m) => ({read:t.read+m.read, written:t.written+m.written}), {read:0,written:0});
      await checkCounter();
      report.push({size,ready,exact,profile,statements:metrics.length,...total,metrics});
    }
    const [legacy, optimized, exact, rollback, legacyRollback] = report.slice(-5);
    const same = (a,b) => ['statements','read','written'].every(k => a[k] === b[k]);
    if (!same(legacy,legacyRollback) || !same(optimized,rollback) ||
        legacy.statements - optimized.statements !== 6 ||
        exact.written !== optimized.written || exact.read > optimized.read || (size >= 10 && exact.read >= optimized.read)) {
      throw new Error('Unexpected heartbeat comparison: ' + JSON.stringify(report.slice(-5)));
    }
  }
  console.log('D1_LOCAL_HEARTBEAT_ROUTE_AUDIT', JSON.stringify(report));
  await auditTransitions(env);
  return Response.json(report);
}

async function auditTransitions(env, flags=['false','true','false']) {
  const db = env.DB;
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const count = async () => {
    const actual = (await db.prepare('SELECT COUNT(*) AS count FROM radio_listeners').first()).count;
    const stored = (await db.prepare('SELECT count FROM radio_listener_exact_count WHERE id=1').first()).count;
    assert(actual===stored,'Counter drift after mutation');
    return actual;
  };
  async function send(exact, id, enabled) {
    const url = new URL('https://example.test/api/radio/listeners');
    const req = new Request(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({clientId:id,enabled})});
    const res = await handleRadioListeners(req, {...env,RADIO_HEARTBEAT_SCHEMA_READY:'true',RADIO_EXACT_COUNT_SCHEMA_READY:exact,REALTIME_ENABLED:'false'},url);
    const body = await res.json();
    assert(res.status === 200 && body.success === true && res.headers.get('Cache-Control') === 'no-store', JSON.stringify(body));
    return body.count;
  }
  async function seed(size, previous) {
    await db.prepare('DELETE FROM radio_listeners').run();
    await db.prepare('DELETE FROM radio_plugin_listener_events').run();
    await db.prepare('DELETE FROM radio_plugin_events').run();
    await db.prepare('UPDATE radio_plugin_status SET listener_count=? WHERE id=1').bind(previous).run();
    await db.prepare('UPDATE radio_listener_status SET has_listeners=1 WHERE id=1').run();
    if (size) await db.batch(Array.from({length:size}, (_,i) => db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(client(i),Date.now())));
  }
  const transitions = [];
  for (const exact of flags) {
    await seed(1,1);
    // Expired entries must be removed, an active client refreshed, repeated
    // heartbeat idempotent and explicit departure immediately reflected.
    await db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(client(99),Date.now()-60000).run();
    const counts = [await send(exact,client(0),true),await send(exact,client(1),true),await send(exact,client(1),true),await send(exact,client(0),false)];
    assert(JSON.stringify(counts)==='[1,2,2,1]' && await count()===1,'Join, expiry or leave mismatch');
    await db.prepare('DELETE FROM radio_queue').run();
    await db.prepare("INSERT INTO radio_queue(id,video_id,status,queue_position,title) VALUES (1,'abcdefghijk','playing',1,'Track')").run();
    await db.prepare("UPDATE radio_state SET current_queue_id=1,video_id='abcdefghijk',started_at=123 WHERE id=1").run();
    assert(await send(exact,client(1),false)===0,'Last listener mismatch');
    assert(await send(exact,client(1),false)===0,'Duplicate leave mismatch');
    const state=await db.prepare('SELECT current_queue_id,video_id,started_at FROM radio_state WHERE id=1').first();
    const queue=await db.prepare('SELECT COUNT(*) AS count FROM radio_queue').first();
    const events=(await db.prepare('SELECT message FROM radio_plugin_events ORDER BY id').all()).results;
    const joins=(await db.prepare('SELECT message FROM radio_plugin_listener_events ORDER BY id').all()).results;
    assert(queue.count===0 && state.current_queue_id===null && state.video_id===null && state.started_at===null && events.length===1 && joins.length===1,'Queue/event transition mismatch');
    transitions.push({counts,state,events,joins});
    // Other radio readers (pairing/queue/skip) also purge directly; the trigger must track that write.
    await db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(client(99),Date.now()-60000).run();
    await db.prepare('DELETE FROM radio_listeners WHERE last_seen < ?').bind(Date.now()-45000).run();
    assert(await count()===0,'Direct external cleanup drift');
    await seed(50,50);
    // At the plugin announcement cap, simultaneous joins and leaves must
    // still give exact website counts without producing plugin events.
    const joinsConcurrent=await Promise.all(Array.from({length:10},(_,i)=>send(exact,client(50+i),true)));
    assert(await count()===60,'Concurrent joins lost');
    if(exact==='true') assert(JSON.stringify([...joinsConcurrent].sort((a,b)=>a-b))===JSON.stringify(Array.from({length:10},(_,i)=>51+i)),'Non-atomic count');
    const leavesConcurrent=await Promise.all(Array.from({length:10},(_,i)=>send(exact,client(50+i),false)));
    assert(await count()===50,'Concurrent leaves lost');
    if(exact==='true') assert(JSON.stringify([...leavesConcurrent].sort((a,b)=>a-b))===JSON.stringify(Array.from({length:10},(_,i)=>50+i)),'Non-atomic leave count');
    const status=await db.prepare('SELECT listener_count FROM radio_plugin_status WHERE id=1').first();
    const announcements=await db.prepare('SELECT COUNT(*) AS count FROM radio_plugin_listener_events').first();
    assert(status.listener_count===50 && announcements.count===0,'RuneLite cap mismatch');
  }
  assert(transitions.every(t=>JSON.stringify(t)===JSON.stringify(transitions[0])),'Rollback transition mismatch');
  console.log('D1_LOCAL_EXACT_COUNT_TRANSITIONS',JSON.stringify({profiles:flags.length,guarded:env.RADIO_EXPIRY_SCAN_GUARD_READY==='true',expiry:true,duplicate:true,lastListener:true,concurrent:true,pluginCap:true,rollback:true}));
}

export async function auditGuardedHeartbeat(env) {
  const db=env.DB, report=[];
  const apply=async stmts=>db.batch(stmts.map(sql=>db.prepare(sql)));
  const flags={...env,RADIO_HEARTBEAT_SCHEMA_READY:'true',RADIO_EXACT_COUNT_SCHEMA_READY:'true',REALTIME_ENABLED:'false'};
  const guarded={...flags,RADIO_EXPIRY_SCAN_GUARD_READY:'true'};
  const baseline={...flags,RADIO_EXPIRY_SCAN_GUARD_READY:'false'};
  const check=async expected=>{
    const row=await db.prepare('SELECT COUNT(*) AS count, MIN(last_seen) AS oldest FROM radio_listeners').first();
    const total=await db.prepare('SELECT count FROM radio_listener_exact_count WHERE id=1').first();
    if(row.count!==expected||total.count!==expected)throw Error('Count drift '+JSON.stringify({row,total,expected}));
    const bound=await db.prepare('SELECT lower_bound FROM radio_listener_expiry_guard WHERE id=1').first();
    if(row.oldest!==null&&bound&&bound.lower_bound>row.oldest)throw Error('Unsafe lower bound');
  };
  const measureProfile=async(size,profile,profileFlags)=>{
    const metrics=[], url=new URL('https://example.test/api/radio/listeners');
    const req=new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:client(0),enabled:true})});
    const res=await handleRadioListeners(req,{...profileFlags,DB:measure(db,metrics)},url);
    const body=await res.json();
    if(res.status!==200||body.success!==true||body.count!==size||res.headers.get('Cache-Control')!=='no-store')throw Error('Guard route mismatch '+JSON.stringify(body));
    return {size,profile,statements:metrics.length,read:metrics.reduce((a,m)=>a+m.read,0),written:metrics.reduce((a,m)=>a+m.written,0)};
  };
  try {
    await apply(exactListenerCountSchema);
    for(const size of sizes){
      await apply(expiryGuardRollback);
      await db.prepare('DELETE FROM radio_listeners').run();
      await db.batch(Array.from({length:size},(_,i)=>db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(client(i),Date.now()-1000)));
      await db.prepare('UPDATE radio_plugin_status SET listener_count=? WHERE id=1').bind(Math.min(size,50)).run();
      await db.prepare('UPDATE radio_listener_status SET has_listeners=1 WHERE id=1').run();
      const before=await measureProfile(size,'indexed',baseline);
      await apply(expiryGuardSchema);
      await apply(expiryGuardSchema);
      await apply(expiryGuardRemoveIndex);
      await check(size);
      const after=await measureProfile(size,'guarded',guarded);
      await check(size);
      await apply(expiryGuardRollback);
      const rollback=await measureProfile(size,'rollback',baseline);
      if(before.written!==2||after.written!==1||rollback.written!==2||before.read!==rollback.read)throw Error('Unexpected steady route cost '+JSON.stringify({before,after,rollback}));
      const index=await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_radio_listeners_last_seen'").first();
      if(!index)throw Error('Rollback did not restore timestamp index');
      report.push(before,after,rollback);
    }
    await apply(expiryGuardSchema);
    await apply(expiryGuardRemoveIndex);
    await auditTransitions(guarded,['true']);
    // Explicit deterministic cutoff: equality remains active, older row is purged.
    await db.prepare('DELETE FROM radio_listeners').run();
    const t=1000000, cutoff=t-45000;
    await db.batch([db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(client(0),cutoff),db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(client(1),cutoff-1)]);
    await cleanupRadioListeners(guarded,cutoff);
    await check(1);
    // Out-of-order direct timestamp update must lower the bound.
    await db.prepare('UPDATE radio_listeners SET last_seen=? WHERE client_id=?').bind(cutoff-100000,client(0)).run();
    await cleanupRadioListeners(guarded,cutoff);
    await check(0);
    // Missing singleton must conservatively scan, never hide expired rows.
    await db.prepare('DELETE FROM radio_listener_expiry_guard').run();
    await db.prepare('INSERT INTO radio_listeners VALUES (?,?)').bind(client(2),cutoff-1).run();
    await cleanupRadioListeners(guarded,cutoff);
    await check(0);
    await apply(expiryGuardSchema);
    await check(0);
    console.log('D1_LOCAL_GUARDED_HEARTBEAT_TOTALS',JSON.stringify(report));
    console.log('D1_LOCAL_GUARDED_HEARTBEAT_CHECKS',JSON.stringify({profiles:report.length,strictBoundary:true,backdated:true,missingSingleton:true,bootstrapReapply:true,rollback:true}));
    return Response.json(report);
  } finally { await apply(expiryGuardRollback); }
}
