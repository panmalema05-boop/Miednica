import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { renewPartyLease } from "../src/storage/party-lease.mjs";
test("lease renewal is owner scoped and never resurrects expired parties",async()=>{
 const sql=new DatabaseSync(":memory:");
 try {
 sql.exec("CREATE TABLE party_finder(id TEXT PRIMARY KEY,owner TEXT,expires INTEGER,members TEXT)");
 const insert=sql.prepare("INSERT INTO party_finder VALUES(?,?,?,?)");
 const a="a".repeat(64),b="b".repeat(64),c="c".repeat(64),now=100000;
 insert.run("one",a,now+1,'[{"world":301}]');
 insert.run("two",b,now+1,'[{"world":302}]');
 insert.run("expired",c,now,'[{"world":303}]');
 const db={prepare:q=>({bind:(...args)=>({first:async()=>sql.prepare(q).get(...args)})})};
 assert.equal(await renewPartyLease(db,"invalid",301,now),null);
 assert.equal(await renewPartyLease(db,c,301,now),null);
 assert.deepEqual(await renewPartyLease(db,a,330,now),{id:"one",expires:130000,world:330});
 assert.equal(sql.prepare("SELECT expires FROM party_finder WHERE id='two'").get().expires,now+1);
 assert.equal(sql.prepare("SELECT expires FROM party_finder WHERE id='expired'").get().expires,now);
 assert.deepEqual(await renewPartyLease(db,a,9999,now+1000),{id:"one",expires:130000,world:330});
 assert.equal(sql.prepare("SELECT expires FROM party_finder WHERE id='one'").get().expires,130000);
 assert.deepEqual(await renewPartyLease(db,a,9999,now+8000),{id:"one",expires:138000,world:null});
 assert.deepEqual(await renewPartyLease(db,a,301,now+8001),{id:"one",expires:138000,world:null});
 assert.equal(await renewPartyLease(db,a,301,138000),null);
 } finally {sql.close();}
});
