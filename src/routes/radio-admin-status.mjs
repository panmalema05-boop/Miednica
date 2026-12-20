import { isAdmin, isDJSession } from "../auth.mjs";
export async function handleRadioAdminStatus(request,env,url){
    // Mennica Radio: status sesji administratora dla kontrolek moderacji
    if (url.pathname === "/api/admin/status" && request.method === "GET") {
      const admin = await isAdmin(request, env);
      const dj = admin || await isDJSession(request, env);
      return Response.json({ isAdmin: admin, isDJ: dj }, {
        headers: { "Cache-Control": "no-store" }
      });
    }

  return null;
}
