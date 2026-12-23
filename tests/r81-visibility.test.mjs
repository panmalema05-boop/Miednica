import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('boss visibility retains freshness and pending invalidations',()=>{
 const source=readFileSync(new URL('../public/js/boss-week.js',import.meta.url),'utf8');
 const line=source.split('\n').find(l=>l.includes("document.addEventListener('visibilitychange',()=>"));
 assert.ok(line);
 for(const [hidden,age,pending,loading,expected] of [[true,100,false,false,0],[false,100,false,false,0],[false,300000,false,false,1],[false,100,true,false,1],[false,-100,false,false,1],[false,100,false,true,0]]){
 let handler,calls=0,delay=null;
 const context={document:{hidden,addEventListener:(n,fn)=>handler=fn},timer:null,clearTimeout(){},setTimeout(fn,ms){delay=ms;return 1;},refresh(){calls++;},Date:{now:()=>1000000},lastSuccess:1000000-age,realtimePending:pending,realtimeAvailable:false,realtimeRecoveryPending:false,loading};
 vm.runInNewContext(line,context);calls=0;handler();assert.equal(calls,expected);
 if(!hidden&&!pending&&!loading&&age===100)assert.equal(delay,299900);
 }
});
test('calendar freshness skips recent snapshots and recovers clock changes',()=>{
 const source=readFileSync(new URL('../public/js/discord-calendar.js',import.meta.url),'utf8');
 const line=source.split('\n').find(l=>l.includes('const due=()=>lastSuccessfulAt'));
 assert.ok(line);
 for(const [stamp,expected] of [[null,true],[999999,false],[400001,false],[400000,true],[1000001,true]]){
 assert.equal(vm.runInNewContext(line+';due()',{lastSuccessfulAt:stamp,Date:{now:()=>1000000}}),expected);
 }
});

test('boss reconnect reconciles only after outage and preserves hidden invalidations',()=>{
 const source=readFileSync(new URL('../public/js/boss-week.js',import.meta.url),'utf8');
 const line=source.split('\n').find(l=>l.includes('onAvailability(value){const changed=realtimeAvailable'));
 assert.ok(line);
 let callbacks,calls=0;
 const context={realtimeEnabled:true,realtimeAvailable:false,realtimePending:false,realtimeRecoveryPending:false,document:{hidden:false},refresh(){calls++;},window:{OSRS_REALTIME_SHARED:{createClient(c){callbacks=c;return {start(){}};}}}};
 vm.runInNewContext(line,context);
 callbacks.onAvailability(true);assert.equal(calls,0);
 callbacks.onAvailability(false);assert.equal(context.realtimeRecoveryPending,true);context.realtimePending=false;
 callbacks.onAvailability(true);assert.equal(calls,1);assert.equal(context.realtimeRecoveryPending,false);
 context.document.hidden=true;callbacks.onAvailability(false);callbacks.onAvailability(true);assert.equal(calls,1);assert.equal(context.realtimeRecoveryPending,true);
 callbacks.onInvalidate('boss-week');assert.equal(context.realtimePending,true);
});

test('R79 calendar schedules relative to response and pauses hidden tabs',()=>{
 const source=readFileSync(new URL('../public/js/discord-calendar.js',import.meta.url),'utf8');
 const start=source.indexOf('  const due=()=>lastSuccessfulAt');
 const end=source.indexOf('  render();load();',start);
 assert.ok(start>=0&&end>start);
 for(const [hidden,loading,failed,stamp,expected] of [[false,false,false,999000,599000],[false,false,false,400000,0],[false,false,true,null,600000],[true,false,false,999000,null],[false,true,false,999000,null]]){
  let delay=null;
  vm.runInNewContext(source.slice(start,end)+';scheduleCalendar();',{document:{hidden},loading,failed,lastSuccessfulAt:stamp,Date:{now:()=>1000000},clearTimeout(){},setTimeout(fn,ms){delay=ms;return 1;},load(){}});
  assert.equal(delay,expected);
 }
});
