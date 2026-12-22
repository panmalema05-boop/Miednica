import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {renewPartyLease} from "../src/storage/party-lease.mjs";
for(const count of [1,5,10,25])test("duplicate sockets: "+count+" leaders",async()=>{
 const sql=new DatabaseSync(":memory:");
 try{
 sql.exec("CREATE TABLE party_finder(id TEXT PRIMARY KEY,owner TEXT,expires INTEGER,members TEXT)");
 const owners=Array.from({length:count},(_,i)=>(i+1).toString(16).padStart(64,"0"));
 const insert=sql.prepare("INSERT INTO party_finder VALUES(?,?,?,?)");
 owners.forEach((owner,i)=>insert.run(String(i),owner,130000,'[{"world":301}]'));
 let updates=0,reads=0,changes=0;
 const db={prepare:q=>({bind:(...args)=>({first:async()=>{
 const result=sql.prepare(q).get(...args);
 if(q.startsWith("UPDATE")){updates++;if(result)changes++;}else reads++;
 return result;
 }})})};
 for(let tick=1;tick<=360;tick++){
 const now=100000+tick*10000;
 const results=await Promise.all(owners.flatMap(owner=>[renewPartyLease(db,owner,301,now),renewPartyLease(db,owner,301,now+1)]));
 results.forEach((r,i)=>assert.deepEqual(r,{id:String(Math.floor(i/2)),expires:now+30000,world:301}));
 }
 assert.equal(changes,count*360);
 assert.equal(updates,count*720);
 assert.equal(reads,count*360);
 console.log("R13_DUPLICATE_LOAD",JSON.stringify({count,updates,reads,changes}));
 }finally{sql.close();}
});
