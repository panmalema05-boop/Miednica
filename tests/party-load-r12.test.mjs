import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { renewPartyLease } from "../src/storage/party-lease.mjs";
for(const count of [1,5,10,25]) test("lease load: "+count+" leaders",async()=>{
 const sql=new DatabaseSync(":memory:");
 try{
 sql.exec("CREATE TABLE party_finder(id TEXT PRIMARY KEY,owner TEXT,expires INTEGER,members TEXT)");
 const owners=Array.from({length:count},(_,i)=>(i+1).toString(16).padStart(64,"0"));
 const insert=sql.prepare("INSERT INTO party_finder VALUES(?,?,?,?)");
 owners.forEach((owner,i)=>insert.run(String(i),owner,130000,'[{"world":301}]'));
 let writes=0;
 const db={prepare:q=>({bind:(...args)=>({first:async()=>{writes++;return sql.prepare(q).get(...args);}})})};
 for(let tick=1;tick<=360;tick++){
 const now=100000+tick*10000;
 const results=await Promise.all(owners.map(owner=>renewPartyLease(db,owner,301,now)));
 results.forEach((r,i)=>assert.deepEqual(r,{id:String(i),expires:now+30000,world:301}));
 }
 assert.equal(writes,count*360);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM party_finder").get().n,count);
 }finally{sql.close();}
});
