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
 const context={document:{hidden,addEventListener:(n,fn)=>handler=fn},timer:null,clearTimeout(){},setTimeout(fn,ms){delay=ms;return 1;},refresh(){calls++;},Date:{now:()=>1000000},lastSuccess:1000000-age,realtimePending:pending,loading};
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
