import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/js/admin-status.js',import.meta.url),'utf8');
function fixture({defer=false,hidden=false}={}){
 const listeners=new Set(),calls=[],timers=new Map();
 let time=0,serial=0;
 const doc={hidden,addEventListener(type,fn){assert.equal(type,'visibilitychange');listeners.add(fn);},removeEventListener(type,fn){assert.equal(type,'visibilitychange');listeners.delete(fn);}};
 const window={document:doc,setTimeout(fn,delay){const id=++serial;timers.set(id,{fn,at:time+delay});return id;},clearTimeout(id){timers.delete(id);}};
 vm.runInNewContext(source,{window,AbortSignal});
 const poller=window.OSRS_ADMIN_STATUS.createHiddenPausedPoller({refresh(fresh){const entry={time,fresh};calls.push(entry);if(defer)return new Promise(resolve=>entry.resolve=resolve);},doc});
 async function advance(ms){await Promise.resolve();await Promise.resolve();const end=time+ms;while(true){const next=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;time=next[1].at;timers.delete(next[0]);next[1].fn();await Promise.resolve();await Promise.resolve();}time=end;await Promise.resolve();}
 function visibility(hidden){doc.hidden=hidden;for(const fn of listeners)fn();}
 return {poller,advance,visibility,calls,timers,listeners};
}
test('visible keeps original 10s cadence; hidden zero periodic status HTTP, return immediately fresh',async()=>{
 const f=fixture();f.poller.start();f.poller.start();
 await f.advance(60000);assert.equal(f.calls.length,6);assert.ok(f.calls.every(c=>!c.fresh));
 f.visibility(true);await f.advance(60000);assert.equal(f.calls.length,6);assert.equal(f.timers.size,0);
 f.visibility(false);assert.equal(f.calls.length,7);assert.equal(f.calls.at(-1).fresh,true);
 await f.advance(10000);assert.equal(f.calls.length,8);
 f.poller.stop();await f.advance(60000);assert.equal(f.calls.length,8);assert.equal(f.listeners.size,0);
 console.log('A7_HIDDEN_ADMIN_AUDIT '+JSON.stringify({visibleBeforePerMinute:6,visibleAfterPerMinute:6,hiddenBeforePerMinute:6,hiddenAfterPerMinute:0,returnFresh:1}));
});
test('resume while an older read runs schedules exactly one fresh follow-up',async()=>{
 const f=fixture({defer:true});f.poller.start();
 await f.advance(10000);assert.equal(f.calls.length,1);
 f.visibility(true);f.visibility(false);assert.equal(f.calls.length,1);
 await f.advance(30000);assert.equal(f.calls.length,1);
 f.calls[0].resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(f.calls.length,2);assert.equal(f.calls[1].fresh,true);
 f.visibility(true);f.calls[1].resolve();await Promise.resolve();await f.advance(60000);assert.equal(f.calls.length,2);
 f.poller.stop();
});
test('initially hidden never polls before visible',async()=>{
 const f=fixture({hidden:true});f.poller.start();await f.advance(60000);assert.equal(f.calls.length,0);
 f.visibility(false);assert.equal(f.calls.length,1);assert.equal(f.calls[0].fresh,true);f.poller.stop();
});
