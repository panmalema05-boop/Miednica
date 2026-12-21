import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const stage=Number(process.argv[2]);
assert.ok([0,5,6,7].includes(stage));
const base='https://miednica.site';
const request=(path,init={})=>fetch(base+path,{...init,cache:'no-store',signal:AbortSignal.timeout(12000)});
async function check(){
  const homepage=await request('/');
  assert.equal(homepage.status,200,'Homepage unavailable');
  assert.match(homepage.headers.get('content-type')||'',/text\/html/i);
  const old=await request('/api/radio/plugin/current-track');
  assert.equal(old.status,200,'Legacy track unavailable');
  const track=await old.json(); assert.ok(Object.hasOwn(track,'videoId'),'Legacy track format');
  if(stage===0)return;
  const feed=await request('/api/radio/plugin/events-batch?radio=-1&listeners=-1&discord=-1');
  assert.equal(feed.status,200,'R5b batch unavailable');
  const payload=await feed.json();
  assert.equal(payload.version,1);
  for(const name of ['radio','listeners','discord']){
    assert.ok(Number.isSafeInteger(payload.streams[name].cursor));
    assert.deepEqual(payload.streams[name].events,[]);
  }
  const route=await request('/api/realtime/plugin-events');
  assert.equal(route.status,stage>=6?426:404,'R6 feature gate mismatch');
  if(stage>=6){
    await new Promise((resolve,reject)=>{
      const socket=new WebSocket('wss://miednica.site/api/realtime/plugin-events');
      const timer=setTimeout(()=>{socket.close();reject(new Error('R6 ready timeout'));},12000);
      socket.addEventListener('message',e=>{
        try{
          const body=JSON.parse(String(e.data));
          assert.equal(body.version,1);assert.equal(body.type,'plugin-events-ready');
          clearTimeout(timer);socket.close();resolve();
        }catch(error){clearTimeout(timer);socket.close();reject(error);}
      },{once:true});
      socket.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('R6 WSS handshake failed'));},{once:true});
    });
  }
  const post=await request('/api/radio/plugin/snapshot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:randomBytes(36).toString('base64url'),status:true,track:true,skip:false})});
  assert.equal(post.status,stage>=7?200:404,'R7 feature gate mismatch');
  if(stage>=7){
    const data=await post.json();assert.equal(data.version,1);
    assert.equal(data.status.paired,false);assert.equal(data.status.active,false);
    assert.ok(Object.hasOwn(data.track,'videoId'));
    assert.equal(Object.hasOwn(data,'skip'),false);
  }
}
let last;
for(let i=0;i<3;i++){
  try{await check();console.log('PRODUCTION_SMOKE_STAGE_'+stage+'_OK');process.exit(0);}
  catch(e){last=e;if(i<2)await new Promise(r=>setTimeout(r,6000));}
}
console.error('Production smoke failed:',last?.message);process.exit(1);
