import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handlePluginEventsBatch } from "../src/routes/plugin-events-batch.mjs";

function fixture() {
  const sql=new DatabaseSync(":memory:"); let batches=0, statements=0;
  sql.exec("CREATE TABLE radio_plugin_events(id INTEGER PRIMARY KEY,message TEXT); CREATE TABLE radio_plugin_listener_events(id INTEGER PRIMARY KEY,message TEXT); CREATE TABLE radio_plugin_discord_events(id INTEGER PRIMARY KEY);");
  for(let i=1;i<=55;i++) sql.prepare("INSERT INTO radio_plugin_events VALUES(?,?)").run(i,"radio "+i);
  sql.exec("INSERT INTO radio_plugin_listener_events VALUES(8,'listener'); INSERT INTO radio_plugin_discord_events VALUES(17)");
  const env={DB:{prepare(q){assert.match(q,/^SELECT /);return {query:q,args:[],bind(...args){this.args=args;return this;}}},async batch(items){batches++;statements+=items.length;return items.map(x=>({success:true,results:sql.prepare(x.query).all(...x.args)}));}}};
  const get=async (query,method="GET")=>{const url=new URL("https://miednica.site/api/radio/plugin/events-batch"+query);return handlePluginEventsBatch(new Request(url,{method}),env,url);};
  return {sql,get,counts:()=>({batches,statements})};
}
test("one read-only batch, independent cursors and 50-row pagination",async()=>{
  const f=fixture(),r=await f.get("?radio=0&listeners=-1&discord=16");
  assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"no-store");
  const p=await r.json();assert.equal(p.version,1);assert.equal(p.streams.radio.events.length,50);assert.equal(p.streams.radio.cursor,50);
  assert.deepEqual(p.streams.listeners,{events:[],cursor:8});assert.deepEqual(p.streams.discord,{events:[{id:17}],cursor:17});
  assert.deepEqual(f.counts(),{batches:1,statements:3});
  const next=await (await f.get("?radio=50&listeners=8")).json();assert.equal(next.streams.radio.events.length,5);assert.equal(next.streams.radio.cursor,55);assert.deepEqual(next.streams.listeners,{events:[],cursor:8});assert.equal(next.streams.discord,undefined);
});
test("reject malformed and duplicate cursors, unknown params and POST without D1",async()=>{
  const f=fixture();for(const q of ["","?radio=-2","?radio=1.5","?radio=9999999999999999","?radio=0&radio=1","?token=abc","?constructor=0","?radio=0&bad=0"]) assert.equal((await f.get(q)).status,400);
  assert.equal((await f.get("?radio=0","POST")).status,405);assert.deepEqual(f.counts(),{batches:0,statements:0});
});
test("missing table produces recoverable error without partial cursors",async()=>{
  const f=fixture();f.sql.exec("DROP TABLE radio_plugin_discord_events");
  const r=await f.get("?radio=0&discord=0");assert.equal(r.status,503);assert.equal((await r.json()).streams,undefined);
});
