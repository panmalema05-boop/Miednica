import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../public/js/realtime-polling.js",import.meta.url),"utf8");
const flush=async()=>{await Promise.resolve();await Promise.resolve();};
function fixture(refresh,healthySpreadMs=0){
 let id=0,calls=0;
 const timers=new Map();
 const window={setTimeout(fn,delay){timers.set(++id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);}};
 vm.runInNewContext(source,{window,Math:Object.assign(Object.create(Math),{random:()=>0.5})});
 const scheduler=window.OSRS_REALTIME_POLLING.create({refresh:()=>{calls++;return refresh?.();},fallbackMs:3000,healthyMs:60000,healthySpreadMs});
 return {scheduler,timers,calls:()=>calls,delay:()=>[...timers.values()][0]?.delay};
}
test("healthy socket reduces polling and disconnect restores fallback immediately",async()=>{
 const f=fixture();f.scheduler.start();await flush();
 assert.equal(f.calls(),1);assert.equal(f.delay(),3000);
 f.scheduler.setAvailable(true);assert.equal(f.delay(),60000);
 f.scheduler.invalidate();await flush();assert.equal(f.calls(),2);assert.equal(f.delay(),60000);
 f.scheduler.setAvailable(false);await flush();assert.equal(f.calls(),3);assert.equal(f.delay(),3000);
 f.scheduler.stop();assert.equal(f.timers.size,0);
});
test("concurrent invalidations coalesce into one follow-up",async()=>{
 let release;
 const f=fixture(()=>new Promise(r=>{release=r;}));
 f.scheduler.start();f.scheduler.invalidate();f.scheduler.invalidate();
 assert.equal(f.calls(),1);release();await flush();assert.equal(f.calls(),2);
 f.scheduler.stop();release();await flush();assert.equal(f.timers.size,0);
});
test("failed refresh preserves scheduled fallback",async()=>{
 const f=fixture(()=>Promise.reject(new Error("offline")));
 f.scheduler.start();await flush();assert.equal(f.delay(),3000);
 f.scheduler.stop();assert.equal(f.timers.size,0);
});

test("healthy rephasing spreads only the first deadline, with immediate push and fallback",async()=>{
 const f=fixture(undefined,6000);f.scheduler.start();await flush();assert.equal(f.delay(),3000);
 f.scheduler.setAvailable(true);assert.equal(f.delay(),57000);
 const [id,timer]=[...f.timers.entries()][0];f.timers.delete(id);timer.fn();await flush();
 assert.equal(f.calls(),2);assert.equal(f.delay(),60000);
 f.scheduler.invalidate();await flush();assert.equal(f.calls(),3);assert.equal(f.delay(),57000);
 f.scheduler.setAvailable(false);await flush();assert.equal(f.calls(),4);assert.equal(f.delay(),3000);
 f.scheduler.stop();assert.equal(f.timers.size,0);
});
test("spread cannot exceed the healthy-to-fallback interval",()=>{
 assert.throws(()=>fixture(undefined,57001),/Invalid polling configuration/);
 assert.throws(()=>fixture(undefined,-1),/Invalid polling configuration/);
});
