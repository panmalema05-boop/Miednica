import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const base='https://miednica.site';
const jsonRequest=(url,init={})=>fetch(url,{...init,cache:'no-store',signal:AbortSignal.timeout(12000)});

// A successful version lookup does not prove that the public route has
// converged. The exact legacy R7 response is a distinct, bounded retry case.
// No other status or payload is ignored; the final response must be R12.
export async function verifyPartyPeek({request=jsonRequest,sleep=delay,attempts=4,token=randomBytes(36).toString('base64url')}={}){
 for(let attempt=1;attempt<=attempts;attempt++){
  const response=await request(base+'/api/party-finder',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'peek'})});
  const payload=await response.json().catch(()=>null);
  if(response.status===200){
   assert.ok(Array.isArray(payload?.parties),'R12 party response contract');
   console.log('R12_PARTY_PEEK_OK attempt='+attempt);
   return;
  }
  if(response.status===400&&payload?.error==='Unknown action'&&attempt<attempts){
   console.log('R12_LEGACY_PARTY_RESPONSE attempt='+attempt+'; awaiting route convergence');
   await sleep(8000);
   continue;
  }
  // Do not log bodies with live party names, tokens or unrelated edge data.
  throw new Error('R12 party peek failed: HTTP '+response.status+' legacyAction='+(payload?.error==='Unknown action')+' attempt='+attempt);
 }
 throw new Error('R12 party peek never confirmed');
}

async function verifySocket(query,expected){
 await new Promise((resolve,reject)=>{
  const ws=new WebSocket('wss://miednica.site/api/realtime/plugin-events'+query);
  const seen=new Set();let quiet,done=false;
  const finish=err=>{
   if(done)return;done=true;clearTimeout(timer);clearTimeout(quiet);ws.close();
   if(err)reject(err);else resolve();
  };
  const timer=setTimeout(()=>finish(new Error('Protocol timeout '+query+' seen='+[...seen].join(',')+' missing='+expected.filter(t=>!seen.has(t)).join(','))),12000);
  ws.addEventListener('message',e=>{
   try{
    const m=JSON.parse(String(e.data));
    assert.equal(m.version,1);
    if(!expected.includes('plugin-party-lease-ready'))assert.notEqual(m.type,'plugin-party-lease-ready','Lease unexpectedly enabled for legacy client');
    if(!expected.includes('private-session-ready'))assert.notEqual(m.type,'private-session-ready');
    if(!expected.includes('plugin-track-ready'))assert.notEqual(m.type,'plugin-track-ready');
    seen.add(m.type);
    // Keep listening briefly after all readiness messages: an unexpected
    // extra lease capability must not be hidden by an early successful close.
    if(expected.every(t=>seen.has(t))&&!quiet)quiet=setTimeout(()=>finish(),1000);
   }catch(err){finish(err);}
  });
  ws.addEventListener('error',()=>finish(new Error('Socket error '+query)),{once:true});
  ws.addEventListener('close',()=>{if(!done)finish(new Error('Unexpected socket close '+query));},{once:true});
 });
}

async function run(){
 execFileSync(process.execPath,['scripts/r7-production-smoke.mjs','7'],{stdio:'inherit'});
 const coffer=await jsonRequest(base+'/api/clan-coffer');
 assert.equal(coffer.status,200);
 assert.ok(Object.hasOwn(await coffer.json(),'value'));
 const boss=await jsonRequest(base+'/api/boss-week');
 assert.equal(boss.status,200);
 assert.ok(Object.hasOwn(await boss.json(),'round'));
 await verifyPartyPeek();
 for(const [query,expected] of [
  ['',['plugin-events-ready']],
  ['?coffer=1&party=1',['plugin-events-ready','plugin-coffer-ready','plugin-party-ready']],
  ['?coffer=1&party=1&lease=1',['plugin-events-ready','plugin-coffer-ready','plugin-party-ready']]
 ])await verifySocket(query,expected);
 await verifySocket('?coffer=1&party=1&lease=1&session=1',['plugin-events-ready','plugin-coffer-ready','plugin-party-ready','private-session-ready']);
 const trackQuery='?coffer=1&party=1&lease=1&session=1&track=1';
 const trackExpected=['plugin-events-ready','plugin-coffer-ready','plugin-party-ready','private-session-ready','plugin-track-ready'];
 for(let attempt=1;attempt<=3;attempt++){
  try{await verifySocket(trackQuery,trackExpected);break;}
  catch(error){
   // Retry only the exact old capability set during deployment convergence.
   if(attempt===3||!error.message.startsWith('Protocol timeout '+trackQuery+' seen=')||!error.message.endsWith(' missing=plugin-track-ready'))throw error;
   console.log('R17_TRACK_CAPABILITY_NOT_CONVERGED attempt='+attempt);
   await delay(8000);
  }
 }
 const track=await jsonRequest(base+'/api/radio/plugin/current-track');
 assert.equal(track.status,200);
 const payload=await track.json();
 assert.ok(Object.hasOwn(payload,'videoId'));
 if(process.argv.includes('--baseline')){console.log('R94_BASELINE_OK');return;}
 const snapshot=await jsonRequest(base+'/api/public/snapshot?include=announcements,boss');
 assert.equal(snapshot.status,200);
 assert.match(snapshot.headers.get('cache-control')||'',/no-store/i);
 await snapshot.json();
 console.log('R94_SMOKE_OK');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run();
