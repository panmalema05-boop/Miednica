// Native D1 experiment only. Does not touch radio_listeners or application routes.
const SIZES = [1,10,25,50,100];
const BUCKETS = [0,30000,60000,-1]; // -1: guarded unindexed expiry scan
const ROUND = 15000, TTL = 45000, ROUNDS = 8, BASE = 3600000;
const fail = msg => { throw Error(msg); };
const eq = (a,b,msg) => { if (JSON.stringify(a)!==JSON.stringify(b)) fail(msg+': '+JSON.stringify({a,b})); };

async function fixture(db, prefix, width) {
  const table = prefix+'_listeners', total = prefix+'_total';
  const gated=width===-1, bucketed=width>0, sentinel=9007199254740991;
  const statements=[
    db.prepare('CREATE TABLE '+table+'(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL'+(bucketed?',bucket INTEGER NOT NULL CHECK(bucket = last_seen / '+width+')':'')+')'),
    ...(gated?[]:[db.prepare('CREATE INDEX '+prefix+'_expiry ON '+table+'('+(bucketed?'bucket':'last_seen')+')')]),
    db.prepare('CREATE TABLE '+total+'(id INTEGER PRIMARY KEY CHECK(id=1), count INTEGER NOT NULL CHECK(count>=0)'+(gated?',lower_bound INTEGER NOT NULL':'')+')'),
    db.prepare('INSERT INTO '+total+' VALUES(1,0'+(gated?','+sentinel:'')+')'),
    db.prepare('CREATE TRIGGER '+prefix+'_ins AFTER INSERT ON '+table+' BEGIN UPDATE '+total+' SET count=count+1'+(gated?',lower_bound=MIN(lower_bound,NEW.last_seen)':'')+' WHERE id=1; END'),
    db.prepare('CREATE TRIGGER '+prefix+'_del AFTER DELETE ON '+table+' BEGIN UPDATE '+total+' SET count=count-1 WHERE id=1; END'),
    ...(gated?[db.prepare('CREATE TRIGGER '+prefix+'_backdated AFTER UPDATE OF last_seen ON '+table+' WHEN NEW.last_seen<OLD.last_seen BEGIN UPDATE '+total+' SET lower_bound=NEW.last_seen WHERE id=1 AND NEW.last_seen<lower_bound; END')]:[])
  ];
  await db.batch(statements);
  const bucket = t => Math.floor(t/width);
  const seed = (id,t) => bucketed ? db.prepare('INSERT INTO '+table+' VALUES(?,?,?)').bind(id,t,bucket(t)) : db.prepare('INSERT INTO '+table+' VALUES(?,?)').bind(id,t);
  const cleanup = t => gated
    // CROSS JOIN forces singleton guard before the table scan. A conservative
    // lower bound may cause an early scan but never hides an expired row.
    ? db.prepare('DELETE FROM '+table+' WHERE rowid IN (SELECT l.rowid FROM '+total+' AS g CROSS JOIN '+table+' AS l WHERE g.id=1 AND g.lower_bound < ? AND l.last_seen < ?)').bind(t-TTL,t-TTL)
    : bucketed
      ? db.prepare('DELETE FROM '+table+' WHERE bucket <= ? AND last_seen < ?').bind(bucket(t-TTL),t-TTL)
      : db.prepare('DELETE FROM '+table+' WHERE last_seen < ?').bind(t-TTL);
  const upsert=(id,t)=>db.prepare('INSERT INTO '+table+'(client_id,last_seen) VALUES(?,?) ON CONFLICT(client_id) DO UPDATE SET last_seen=excluded.last_seen').bind(id,t);
  const count=()=>db.prepare('SELECT count FROM '+total+' WHERE id=1');
  const heartbeat = (id,t) => gated ? [
    upsert(id,t),cleanup(t),
    db.prepare('UPDATE '+total+' SET lower_bound=COALESCE((SELECT MIN(last_seen) FROM '+table+'),'+sentinel+') WHERE id=1 AND lower_bound < ?').bind(t-TTL),
    count()
  ] : bucketed ? [
    db.prepare('UPDATE '+table+' SET last_seen=? WHERE client_id=? AND bucket=?').bind(t,id,bucket(t)),
    db.prepare('INSERT INTO '+table+'(client_id,last_seen,bucket) VALUES(?,?,?) ON CONFLICT(client_id) DO UPDATE SET last_seen=excluded.last_seen,bucket=excluded.bucket WHERE '+table+'.bucket != excluded.bucket').bind(id,t,bucket(t)),
    cleanup(t), count()
  ] : [upsert(id,t),cleanup(t),count()];
  async function check(now,expected) {
    const rows=(await db.prepare('SELECT client_id,last_seen FROM '+table+' ORDER BY client_id').all()).results;
    eq(rows,expected,'Timestamp/identity mismatch');
    eq((await db.prepare('SELECT count FROM '+total+' WHERE id=1').first()).count,rows.length,'Counter mismatch');
    if(gated&&rows.length){const lower=(await db.prepare('SELECT lower_bound FROM '+total+' WHERE id=1').first()).lower_bound;if(lower>Math.min(...rows.map(r=>r.last_seen)))fail('Unsafe expiry lower bound');}
    eq((await db.prepare('SELECT COUNT(*) AS count FROM '+table+' WHERE last_seen >= ?').bind(now-TTL).first()).count,rows.length,'Expired row retained');
  }
  async function destroy() { await db.batch([db.prepare('DROP TABLE '+table),db.prepare('DROP TABLE '+total)]); }
  return {table,seed,heartbeat,cleanup,check,destroy};
}

function addMetric(acc,result) {
  const {rows_read,rows_written}=result.meta??{};
  if (![rows_read,rows_written].every(Number.isFinite)) fail('Native metadata missing');
  acc.read+=rows_read;acc.written+=rows_written;acc.statements++;
}

async function profile(db,size,width,staggered) {
  const prefix='write_audit_'+size+'_'+(width===-1?'gated':width)+'_'+Number(staggered);
  const f=await fixture(db,prefix,width);
  try {
    const id=i=>'listener-'+String(i).padStart(3,'0');
    const offset=i=>staggered?Math.floor(i*ROUND/size):0;
    const steps=width?4:3;
    await db.batch(Array.from({length:size},(_,i)=>f.seed(id(i),BASE-ROUND+offset(i))));
    const metrics={read:0,written:0,statements:0}, perRound=[];
    for(let round=0;round<ROUNDS;round++){
      const totals={read:0,written:0,statements:0};
      // Small batches keep local statement limits bounded; each logical heartbeat
      // still has its own mutation, exact cleanup and count snapshot, in time order.
      for(let start=0;start<size;start+=10){
        const len=Math.min(10,size-start);
        const statements=Array.from({length:len},(_,j)=>{
          const i=start+j;return f.heartbeat(id(i),BASE+round*ROUND+offset(i));
        }).flat();
        const results=await db.batch(statements);
        for(let j=0;j<results.length;j++){
          addMetric(totals,results[j]);
          if (j%steps===steps-1) eq(results[j].results[0].count,size,'Steady count mismatch');
        }
      }
      for(const k of Object.keys(metrics)) metrics[k]+=totals[k];
      perRound.push(totals);
    }
    const last=BASE+(ROUNDS-1)*ROUND;
    await f.check(last+offset(size-1),Array.from({length:size},(_,i)=>({client_id:id(i),last_seen:last+offset(i)})));
    // Exact boundary and state despite missed, duplicate, out-of-order heartbeats,
    // direct deletion from another consumer, and reconnect.
    await db.prepare('DELETE FROM '+f.table).run();
    const t=BASE+900000;
    await db.batch([f.seed('at-boundary',t-TTL),f.seed('expired',t-TTL-1),f.seed('recent',t-2000)]);
    let results=await db.batch(f.heartbeat('recent',t));
    eq(results.at(-1).results[0].count,2,'Strict expiry mismatch');
    await f.check(t,[{client_id:'at-boundary',last_seen:t-TTL},{client_id:'recent',last_seen:t}]);
    results=await db.batch(f.heartbeat('recent',t));
    eq(results.at(-1).results[0].count,2,'Duplicate heartbeat');
    results=await db.batch(f.heartbeat('recent',t-10));
    eq(results.at(-1).results[0].count,2,'Out-of-order heartbeat');
    await f.check(t,[{client_id:'at-boundary',last_seen:t-TTL},{client_id:'recent',last_seen:t-10}]);
    await db.batch([f.cleanup(t+1),db.prepare('DELETE FROM '+f.table+' WHERE client_id=?').bind('recent')]);
    await f.check(t+1,[]);
    results=await db.batch(f.heartbeat('recent',t+2));
    eq(results.at(-1).results[0].count,1,'Reconnect');
    await f.check(t+2,[{client_id:'recent',last_seen:t+2}]);
    // Force backdated update well below the previous lower bound, then clean it.
    results=await db.batch(f.heartbeat('recent',t-100000));
    eq(results.at(-1).results[0].count,1,'Backdated update');
    await db.batch([f.cleanup(t+3)]);
    await f.check(t+3,[]);
    return {size,width,staggered,heartbeats:size*ROUNDS,...metrics,perRound,transitionChecks:true};
  } finally { await f.destroy(); }
}

export async function auditHeartbeatWrites(env) {
  const report=[];
  for(const size of SIZES) for(const staggered of [false,true]) for(const width of BUCKETS){
    report.push(await profile(env.DB,size,width,staggered));
  }
  console.log('D1_LOCAL_HEARTBEAT_WRITE_AUDIT', JSON.stringify(report.map(({perRound,...r})=>r)));
  return Response.json(report);
}
