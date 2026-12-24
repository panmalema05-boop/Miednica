import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/js/radio-telemetry.js',import.meta.url),'utf8');
test('confirmed shared owner suppresses duplicate tab samples until bounded interval',async()=>{
 let now=100000,stored=null,sends=0;
 const window={OSRS_R80_TELEMETRY_ENABLED:true,navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:()=>stored,setItem:(k,v)=>{stored=v;}}};
 const c=vm.createContext({window,Date:{now:()=>now}});
 const report=vm.runInContext(source+'\nreportSharedRadioTelemetry',c);
 const send=async()=>{sends++;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};};
 const sample={id:'video',startedAt:1,playing:true,duration:200,currentTime:10,at:now,leased:true,ownsTrack:true};
 await report(sample,send);
 assert.equal(JSON.parse(stored).ownsTrack,true);
 for(const elapsed of [3000,5000,15000,17999]){now=100000+elapsed;await report({...sample,ownsTrack:false,at:now,currentTime:10+elapsed/1000},send);}
 assert.equal(sends,1);
 now=118000;await report({...sample,ownsTrack:false,at:now,currentTime:28},send);
 assert.equal(sends,2);
});
