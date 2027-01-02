import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
const mf=new Miniflare({modules:true,script:"export default { fetch(){return new Response('isolated')} }",compatibilityDate:"2025-01-01",d1Databases:{DB:"r85f-isolated"},d1Persist:false});
try {
  const db=await mf.getD1Database("DB");
  await db.prepare("CREATE TABLE events (event_key TEXT PRIMARY KEY)").run();
  await db.prepare("CREATE TABLE receipts (event_key TEXT PRIMARY KEY)").run();
  await db.prepare("CREATE TABLE counters (id INTEGER PRIMARY KEY, n INTEGER NOT NULL CHECK(n>=0))").run();
  await db.prepare("INSERT INTO counters VALUES (1,0)").run();
  const report=key=>db.batch([
    db.prepare("INSERT OR IGNORE INTO events VALUES (?)").bind(key),
    db.prepare("INSERT INTO receipts SELECT ? WHERE changes()=1").bind(key),
    db.prepare("UPDATE counters SET n=n+1 WHERE id=1 AND EXISTS (SELECT 1 FROM receipts WHERE event_key=?)").bind(key),
    db.prepare("DELETE FROM receipts WHERE event_key=?").bind(key)
  ]);
  for(const n of [1,5,10,25,50,100]){
    const key="same-"+n;
    await Promise.all(Array.from({length:n},()=>report(key)));
  }
  assert.equal(Number((await db.prepare("SELECT n FROM counters WHERE id=1").first()).n),6);
  assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM events").first()).n),6);
  assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM receipts").first()).n),0);
  await Promise.all(Array.from({length:25},(_,i)=>report("distinct-"+i)));
  assert.equal(Number((await db.prepare("SELECT n FROM counters WHERE id=1").first()).n),31);
  await assert.rejects(db.batch([
    db.prepare("INSERT INTO events VALUES ('rollback')"),
    db.prepare("INSERT INTO receipts VALUES ('rollback')"),
    db.prepare("UPDATE counters SET n=-1 WHERE id=1")
  ]));
  assert.equal(await db.prepare("SELECT event_key FROM events WHERE event_key='rollback'").first(),null);
  assert.equal(await db.prepare("SELECT event_key FROM receipts WHERE event_key='rollback'").first(),null);
  assert.equal(Number((await db.prepare("SELECT n FROM counters WHERE id=1").first()).n),31);
  console.log("R85F_D1_BATCH_PROBE PASS: concurrent ownership, distinct events, rollback");
} finally { await mf.dispose(); }
