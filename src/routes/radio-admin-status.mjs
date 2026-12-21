import { radioAccess, radioAccessDeadline } from "../auth.mjs";
export async function handleRadioAdminStatus(request,env,url){
    // Mennica Radio: status sesji administratora dla kontrolek moderacji
    if (url.pathname === "/api/admin/status" && request.method === "GET") {
      if(env.AUTH_STATUS_EVENTS_ENABLED==="true"){
        const {access,expiresAt}=await radioAccessDeadline(request,env,{readFirst:env.CHAT_ADMIN_READ_OPTIMIZED==="true"});
        const headers={"Cache-Control":"no-store","Vary":"Cookie"};
        if(!access.isDJ)headers["X-Mennica-Auth-Expires-In"]="0";
        else if(Number.isSafeInteger(expiresAt))headers["X-Mennica-Auth-Expires-In"]=String(Math.max(0,expiresAt-Date.now()));
        return Response.json(access,{headers});
      }
      const access = await radioAccess(request, env, { readFirst: env.CHAT_ADMIN_READ_OPTIMIZED === "true" });
      return Response.json(access, {
        headers: { "Cache-Control": "no-store" }
      });
    }

  return null;
}
