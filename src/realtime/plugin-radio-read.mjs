import {handleRadioPairing} from "../routes/radio-pairing.mjs";
import {handleRadioTelemetry} from "../routes/radio-telemetry.mjs";

export async function readPluginRadioSession(env,token,handler=handleRadioPairing){
 const url=new URL("https://realtime.internal/api/radio/plugin/status");
 const res=await handler(new Request(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token})}),env,url);
 if(!res?.ok)throw Error("Session unavailable");
 const data=await res.json();
 if(typeof data?.paired!=="boolean"||typeof data.active!=="boolean")throw Error("Invalid session");
 return {paired:data.paired,active:data.paired&&data.active,videoId:data.paired?data.videoId??null:null,startedAt:data.paired?data.startedAt??null:null};
}
export async function readPluginRadioTrack(env,ctx,handler=handleRadioTelemetry){
 const url=new URL("https://realtime.internal/api/radio/plugin/current-track");
 const res=await handler(new Request(url),env,url,ctx);
 if(!res?.ok)throw Error("Track unavailable");
 const data=await res.json();
 if(!data||!["videoId","title","startedAt","playing"].every(k=>Object.hasOwn(data,k)))throw Error("Invalid track");
 return data;
}

 // Public track only; never cache private pairing or skip state.
export function createSharedPluginTrackRead(read,clock=Date.now){
 let pending=null,cached=null,expires=0;
 return async function(){
   if(cached!==null&&clock()<expires)return cached;
   if(pending)return pending;
   pending=Promise.resolve().then(read).then(value=>{
     cached=value;expires=clock()+1000;return value;
   }).finally(()=>{pending=null;});
   return pending;
 };
}
