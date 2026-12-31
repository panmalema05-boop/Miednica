import { isAdmin } from "../auth.mjs";
import { grantAchievementReporter, revokeAchievementReporter } from "../realtime/achievement-reporter-grants.mjs";
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function handleAchievementReporterAdmin(request,env,url) {
  if(url.pathname!=="/api/admin/achievement-reporters") return null;
  if(env.ACHIEVEMENT_REPORTER_ADMIN_ENABLED!=="true") return reply({error:"Not found"},404);
  if(request.method!=="POST") return reply({error:"Method not allowed"},405);
  if(request.headers.get("Origin")!==url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||"")) return reply({error:"Forbidden"},403);
  try {
    if(!await isAdmin(request,env)) return reply({error:"Forbidden"},403);
    if(!request.body) return reply({error:"Invalid request"},400);
    const reader=request.body.getReader();
    let size=0; const chunks=[];
    try {
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>512){await reader.cancel();return reply({error:"Too large"},413);}chunks.push(value);}
    } finally {reader.releaseLock();}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    let body;try{body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return reply({error:"Invalid JSON"},400);}
    if(!body || !["grant","revoke"].includes(body.action) || typeof body.pairingHash!=="string" || !/^[a-f0-9]{64}$/.test(body.pairingHash)) return reply({error:"Invalid request"},400);
    if(body.action==="grant") return reply({changed:await grantAchievementReporter(env,body.pairingHash)});
    const result=await revokeAchievementReporter(env,body.pairingHash);
    return reply(result,result.invalidated?200:503);
  } catch {return reply({error:"Reporter administration unavailable"},503);}
}
