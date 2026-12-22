import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
execFileSync(process.execPath,['scripts/r7-production-smoke.mjs','7'],{stdio:'inherit'});
const base='https://miednica.site';
const coffer=await fetch(base+'/api/clan-coffer',{signal:AbortSignal.timeout(12000),cache:'no-store'});
assert.equal(coffer.status,200);
const data=await coffer.json();
assert.ok(Object.hasOwn(data,'value'));
const party=await fetch(base+'/api/party-finder',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:randomBytes(36).toString('base64url'),action:'peek'}),signal:AbortSignal.timeout(12000)});
assert.equal(party.status,200);
await party.json();
for(const [query,expected] of [['',['plugin-events-ready']],['?coffer=1&party=1',['plugin-events-ready','plugin-coffer-ready','plugin-party-ready']],['?coffer=1&party=1&lease=1',['plugin-events-ready','plugin-coffer-ready','plugin-party-ready']]]){
 await new Promise((resolve,reject)=>{
 const ws=new WebSocket('wss://miednica.site/api/realtime/plugin-events'+query);
 const seen=new Set();
 const timer=setTimeout(()=>{ws.close();reject(new Error('Protocol timeout '+query));},12000);
 ws.addEventListener('message',e=>{try{const m=JSON.parse(String(e.data));assert.equal(m.version,1);assert.notEqual(m.type,'plugin-party-lease-ready');seen.add(m.type);if(expected.every(t=>seen.has(t))){clearTimeout(timer);ws.close();resolve();}}catch(err){clearTimeout(timer);ws.close();reject(err);}});
 ws.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Socket error '+query));},{once:true});
 });
}
console.log('R12_SMOKE_OK');
