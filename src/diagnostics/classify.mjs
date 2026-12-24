// Fixed labels only: never retain URLs, query strings, tokens, IPs or bodies.
const paths=new Set(['/api/radio','/api/radio/plugin/track-progress','/api/radio/plugin/current-track','/api/radio/listeners','/api/radio/advance','/api/radio/admin-status','/api/chat','/api/realtime','/api/realtime/plugin-events','/api/boss-week','/api/boss-week/session','/api/boss-week/kc','/api/boss-week/kc-direct','/api/clan/roster']);
for(const path of ["/api/admin/dj-password","/api/admin/login","/api/admin/logout","/api/admin/news","/api/admin/status","/api/clan-coffer","/api/clan/achievements","/api/clan/achievements/events","/api/discord/calendar","/api/dj/login","/api/dj/logout","/api/ge-prices","/api/news","/api/party-finder","/api/radio/admin","/api/radio/bans","/api/radio/plugin/discord-events","/api/radio/plugin/discord-webhook","/api/radio/plugin/events","/api/radio/plugin/events-batch","/api/radio/plugin/listener-events","/api/radio/plugin/pair/confirm","/api/radio/plugin/pair/revoke","/api/radio/plugin/pair/start","/api/radio/plugin/pair/status","/api/radio/plugin/skip","/api/radio/plugin/skip-status","/api/radio/plugin/snapshot","/api/radio/plugin/status","/api/radio/queue-skip","/api/radio/reorder","/api/radio/skip","/api/wom/activity","/api/wom/name-changes"])paths.add(path);
for(const path of ["/api/boss-week/admin","/api/discord/events","/api/discord/events/webhook","/api/clan/drops/share","/api/clan/drops/image","/api/admin/clan/achievements","/api/header-announcements","/api/clue/balance","/api/clue/draw","/api/clue/use","/api/trees","/api/vote","/api/admin/trees","/api/admin/clan/weekly-reset"])paths.add(path);
paths.add("/api/public/snapshot");
export function classifyDiagnostic(request){
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/api/')||path.startsWith('/api/boss-week/diagnostics'))return null;
 const endpoint=paths.has(path)?path:path.startsWith('/api/radio/plugin/')?'/api/radio/plugin/*':path.startsWith('/api/radio/')?'/api/radio/*':['/api/clan/','/api/boss-week/','/api/party/','/api/party-finder/','/api/coffer/','/api/chat/','/api/realtime/'].find(prefix=>path.startsWith(prefix))?.concat('*')??'/api/other';
 const agent=request.headers.get('User-Agent')||'';
 const source=/runelite|okhttp/i.test(agent)?'plugin-indicated':request.headers.get('Sec-Fetch-Site')?'browser-indicated':'unknown';
 const method=['GET','POST','PUT','DELETE','PATCH','OPTIONS','HEAD'].includes(request.method)?request.method:'OTHER';
 return {endpoint,source,method,upgrade:request.headers.get('Upgrade')?.toLowerCase()==='websocket'};
}
