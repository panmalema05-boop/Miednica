// Fixed labels only: never retain URLs, query strings, tokens, IPs or bodies.
const paths=new Set(['/api/radio','/api/radio/plugin/track-progress','/api/radio/plugin/current-track','/api/radio/listeners','/api/radio/advance','/api/radio/admin-status','/api/chat','/api/realtime','/api/realtime/plugin-events','/api/boss-week','/api/boss-week/session','/api/boss-week/kc','/api/boss-week/kc-direct','/api/clan/roster']);
export function classifyDiagnostic(request){
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/api/')||path.startsWith('/api/boss-week/diagnostics'))return null;
 const endpoint=paths.has(path)?path:path.startsWith('/api/radio/plugin/')?'/api/radio/plugin/*':path.startsWith('/api/radio/')?'/api/radio/*':['/api/clan/','/api/boss-week/','/api/party/','/api/party-finder/','/api/coffer/','/api/chat/','/api/realtime/'].find(prefix=>path.startsWith(prefix))?.concat('*')??'/api/other';
 const agent=request.headers.get('User-Agent')||'';
 const source=/runelite|okhttp/i.test(agent)?'plugin-indicated':request.headers.get('Sec-Fetch-Site')?'browser-indicated':'unknown';
 const method=['GET','POST','PUT','DELETE','PATCH','OPTIONS','HEAD'].includes(request.method)?request.method:'OTHER';
 return {endpoint,source,method,upgrade:request.headers.get('Upgrade')?.toLowerCase()==='websocket'};
}
