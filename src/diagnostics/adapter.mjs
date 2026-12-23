import {isAdmin} from '../auth.mjs';
import {classifyDiagnostic} from './classify.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const target=env=>env.REALTIME_HUB?.get(env.REALTIME_HUB.idFromName('diagnostics-v1'));
export async function diagnosticControl(request,env,url){
 if(url.pathname!=='/api/boss-week/diagnostics')return null;
 if(env.DIAGNOSTICS_ENABLED!=='true')return reply({error:'Diagnostyka wyłączona'},404);
 let authorized=false;try{authorized=await isAdmin(request,env);}catch{return reply({error:'Brak uprawnień'},403);}
 if(!authorized)return reply({error:'Brak uprawnień'},403);
 const hub=target(env);if(!hub)return reply({error:'Niedostępne'},503);
 if(request.method==='GET'&&request.headers.get('Upgrade')?.toLowerCase()==='websocket'){
  if(request.headers.get('Origin')!==url.origin)return reply({error:'Niedozwolone źródło'},403);
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip||!env.REALTIME_CONNECT_LIMITER)return reply({error:'Niedostępne'},503);
  if(!(await env.REALTIME_CONNECT_LIMITER.limit({key:'diagnostics:'+ip})).success)return reply({error:'Zbyt wiele połączeń'},429);
  return hub.fetch(new Request('https://diagnostics.internal/diagnostic-connect',{headers:{Upgrade:'websocket'}}));
 }
 if(request.method==='GET')return reply(await hub.diagnosticSnapshot());
 if(request.method!=='POST')return reply({error:'Metoda niedozwolona'},405);
 if(request.headers.get('Origin')!==url.origin)return reply({error:'Niedozwolone źródło'},403);
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return reply({error:'Wymagany JSON'},415);
 const reader=request.body?.getReader();if(!reader)return reply({error:'Brak danych'},400);
 let size=0;const chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>512){await reader.cancel();return reply({error:'Za duże dane'},413);}chunks.push(value);}}catch{return reply({error:'Błędne dane'},400);}
 let body;try{body=JSON.parse(await new Blob(chunks).text());}catch{return reply({error:'Błędny JSON'},400);}
 if(body?.action==='stop')return reply(await hub.diagnosticStop());
 if(body?.action!=='start'||![5,15,30,60].includes(body.minutes))return reply({error:'Nieprawidłowa operacja'},400);
 try{const result=await hub.diagnosticStart(body.minutes);inactiveUntil=0;return reply(result);}catch{return reply({error:'Pomiar już trwa lub jest niedostępny'},409);}
}
// Short per-isolate negative cache: avoid RPC for every request outside a measurement.
let inactiveUntil=0;
export function recordDiagnostic(request,env,ctx,status,metrics){
 if(env.DIAGNOSTICS_ENABLED!=='true'||typeof ctx?.waitUntil!=='function'||Date.now()<inactiveUntil)return;
 try{const label=classifyDiagnostic(request);if(!label)return;const hub=target(env);if(hub)ctx.waitUntil(Promise.resolve(hub.diagnosticRecord(label,status,metrics)).then(active=>{if(active===false)inactiveUntil=Date.now()+5000;}).catch(()=>{}));}catch{}
}
