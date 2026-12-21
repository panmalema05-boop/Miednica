import { radioAccess } from "../auth.mjs";
export async function handleRadioAdminStatus(request,env,url){
    // Mennica Radio: status sesji administratora dla kontrolek moderacji
    if (url.pathname === "/api/admin/status" && request.method === "GET") {
      const access = await radioAccess(request, env, { readFirst: env.CHAT_ADMIN_READ_OPTIMIZED === "true" });
      return Response.json(access, {
        headers: { "Cache-Control": "no-store" }
      });
    }

  return null;
}
