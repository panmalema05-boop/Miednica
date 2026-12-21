import { isAdmin } from "../auth.mjs";
import { notifyPluginCoffer } from "../realtime/adapter.mjs";

const reply = (data,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const initialized = new WeakMap();
function ensureCoffer(db){
  let pending=initialized.get(db);
  if(!pending){
    pending=Promise.resolve().then(()=>db.prepare("CREATE TABLE IF NOT EXISTS clan_coffer (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL, updated_at INTEGER NOT NULL)").run()).catch(error=>{
      initialized.delete(db);
      throw error;
    });
    initialized.set(db,pending);
  }
  return pending;
}
export async function handleClanCoffer(request,env,url){
  if(url.pathname!=="/api/clan-coffer") return null;
  if(!["GET","POST"].includes(request.method)) return reply({error:"Metoda niedozwolona."},405);
  try{
    if(request.method==="POST" && !(await isAdmin(request,env))) return reply({error:"Tylko administrator moze zmieniac kufer klanowy."},401);
    let value;
    if(request.method==="POST"){
      let body;
      try{body=await request.json();}catch{return reply({error:"Nieprawidlowe dane."},400);}
      value=typeof body?.value==="string"?body.value.trim():"";
      if(!value || value.length>40 || /[<>\x00-\x1f\x7f]/.test(value)) return reply({error:"Podaj wartosc kufra (1-40 znakow)."},400);
    }
    await ensureCoffer(env.DB);
    if(request.method==="GET"){
      const row=await env.DB.prepare("SELECT value,updated_at FROM clan_coffer WHERE id=1").first();
      return reply({value:row?.value??null,updated_at:row?.updated_at??null});
    }
    const now=Date.now();
    await env.DB.prepare("INSERT INTO clan_coffer (id,value,updated_at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(value,now).run();
    await notifyPluginCoffer(env,value,now);
    return reply({success:true,value,updated_at:now});
  }catch{return reply({error:"Nie udalo sie pobrac lub zapisac kufra."},500);}
}
