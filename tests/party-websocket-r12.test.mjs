import test from "node:test";
import assert from "node:assert/strict";
import { RealtimeHub } from "../src/realtime/hub.mjs";
function fixture(enabled=true){
 const hub=Object.create(RealtimeHub.prototype);
 hub.env={PLUGIN_PARTY_LEASE_ENABLED:String(enabled)};
 let attachment={pluginOnly:true,partyLease:true,partyOwner:null,partyLastAt:0};
 const sent=[],closed=[];
 const socket={deserializeAttachment:()=>attachment,serializeAttachment:a=>{attachment=a;},send:s=>sent.push(JSON.parse(s)),close:(...a)=>closed.push(a)};
 return {hub,socket,sent,closed,attachment:()=>attachment};
}
test("disabled feature rejects writes",async()=>{
 const f=fixture(false);
 await f.hub.webSocketMessage(f.socket,JSON.stringify({version:1,type:"party-renew",world:301}));
 assert.equal(f.closed[0][0],1008);
});
test("unauthenticated renewal rejected",async()=>{
 const f=fixture();
 await f.hub.webSocketMessage(f.socket,JSON.stringify({version:1,type:"party-renew",world:301}));
 assert.equal(f.closed[0][0],1008);
});
test("auth stores digest and throttles immediate renewal",async()=>{
 const f=fixture(),token="a".repeat(48);
 await f.hub.webSocketMessage(f.socket,JSON.stringify({version:1,type:"party-auth",token}));
 assert.equal(f.sent[0].success,true);
 assert.match(f.attachment().partyOwner,/^[a-f0-9]{64}$/);
 assert.ok(!JSON.stringify(f.attachment()).includes(token));
 await f.hub.webSocketMessage(f.socket,JSON.stringify({version:1,type:"party-renew",world:301}));
 assert.equal(f.sent.length,1);
});
