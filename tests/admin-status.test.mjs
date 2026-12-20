import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../public/js/admin-status.js",import.meta.url),"utf8");
function fixture(){
 const requests=[];
 const window={fetch(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}};
 vm.runInNewContext(source,{window,AbortSignal});
 return {api:window.OSRS_ADMIN_STATUS,requests};
}
const response=value=>new Response(JSON.stringify(value),{headers:{"Content-Type":"application/json"}});
test("concurrent status calls share fetch but have independent bodies",async()=>{
 const {api,requests}=fixture();const a=api.fetchStatus(),b=api.fetchStatus();
 await Promise.resolve();assert.equal(requests.length,1);
 assert.equal(requests[0].options.credentials,"same-origin");
 requests[0].resolve(response({isAdmin:false}));
 assert.deepEqual(await (await a).json(),{isAdmin:false});
 assert.deepEqual(await (await b).json(),{isAdmin:false});
 const c=api.fetchStatus();await Promise.resolve();assert.equal(requests.length,2);
 requests[1].resolve(response({isAdmin:true}));assert.equal((await (await c).json()).isAdmin,true);
});
test("fresh verification bypasses older request without clearing newer pending",async()=>{
 const {api,requests}=fixture();const a=api.fetchStatus(),b=api.fetchStatus({fresh:true});
 await Promise.resolve();assert.equal(requests.length,2);
 requests[0].resolve(response({isAdmin:false}));await a;
 const c=api.fetchStatus();await Promise.resolve();assert.equal(requests.length,2);
 requests[1].resolve(response({isAdmin:true}));
 assert.equal((await (await b).json()).isAdmin,true);
 assert.equal((await (await c).json()).isAdmin,true);
});
test("failed request is not retained",async()=>{
 const {api,requests}=fixture();const a=api.fetchStatus();await Promise.resolve();
 requests[0].reject(Error("network"));await assert.rejects(a,/network/);
 const b=api.fetchStatus();await Promise.resolve();assert.equal(requests.length,2);
 requests[1].resolve(response({isAdmin:false}));await b;
});
