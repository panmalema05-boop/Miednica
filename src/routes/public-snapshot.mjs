// R87a: bounded, anonymous aggregation of existing public GET contracts.
// Never forward caller headers, cookies, query parameters, or private routes.
import { handleDiscordCalendar } from "./discord-calendar.mjs";
import { handleDiscordFeed } from "./discord-feed.mjs";
import { handleHeaderAnnouncements } from "./header-announcements.mjs";
import { handleBoss } from "./boss-week.mjs";

const resources=Object.freeze({
  calendar:["/api/discord/calendar",handleDiscordCalendar],
  board:["/api/discord/events?limit=50",handleDiscordFeed],
  announcements:["/api/header-announcements",handleHeaderAnnouncements],
  boss:["/api/boss-week",handleBoss]
});
const headers={"Cache-Control":"no-store"};
export async function handlePublicSnapshot(request,env,url){
  if(url.pathname!=="/api/public/snapshot")return null;
  if(request.method!=="GET")return Response.json({error:"Method not allowed"},{status:405,headers:{...headers,Allow:"GET"}});
  const raw=url.searchParams.get("include")||"";
  const kinds=raw.split(",");
  if(url.searchParams.getAll("include").length!==1||[...url.searchParams.keys()].some(k=>k!=="include")||
    kinds.length<1||kinds.length>4||new Set(kinds).size!==kinds.length||!kinds.every(k=>Object.hasOwn(resources,k))){
    return Response.json({error:"Invalid include"},{status:400,headers});
  }
  const entries=await Promise.all(kinds.map(async kind=>{
    const [path,handler]=resources[kind];
    try{
      const target=new URL(path,url.origin);
      const anonymous=new Request(target,{method:"GET",headers:{Accept:"application/json"}});
      const response=await handler(anonymous,env,target);
      if(!response?.ok)return [kind,{ok:false,status:response?.status||503}];
      return [kind,{ok:true,data:await response.json()}];
    }catch{return [kind,{ok:false,status:503}];}
  }));
  return Response.json({version:1,resources:Object.fromEntries(entries)},{headers});
}
