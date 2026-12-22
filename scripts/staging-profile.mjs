// Explicit staging-only public flags. No credentials, storage overrides or production HTML edits.
const scripts=['realtime-client','realtime-polling','realtime-shared'];
const radioChat=['REALTIME_RADIO','REALTIME_CHAT'];
const radioPresence=[...radioChat,'PRESENCE_WS'];
const radioTelemetry=[...radioPresence,'ADAPTIVE_TELEMETRY','TELEMETRY_FIVE_SECONDS'];
const radioReporter=[...radioTelemetry,'GLOBAL_TELEMETRY','TELEMETRY_WS'];
const radioPublic=[...radioReporter,'PUBLIC_DISCORD_SHARED'];
const radioAuth=[...radioReporter,'ADMIN_HIDDEN_PAUSE'];
const radioAuthEvents=[...radioAuth,'AUTH_STATUS_EVENTS'];
const radioA8=[...radioAuthEvents,'A8_REQUEST_REDUCTION','SHARED_HEARTBEAT','PUBLIC_DISCORD_SHARED'];
// Explicit opt-in rehearsal only. No flags are injected into production HTML.
const radioA11=[...radioA8,'A11_IDLE_ALARM'];
// R27 isolated rehearsal: only shared telemetry differs from R12.
const radioR27=[...radioA11,'SHARED_TELEMETRY'];
const requestReduction=[...radioChat,'REALTIME_BOSS_WEEK','REALTIME_ANNOUNCEMENTS','ADAPTIVE_ADMIN','SHARED_HEARTBEAT','IDLE_HEARTBEAT','PRESENCE_WS','REALTIME_RADIO_SCOPE','ADAPTIVE_TELEMETRY','SHARED_TELEMETRY','GLOBAL_TELEMETRY','TELEMETRY_WS','REALTIME_POLL_SPREAD'];
export function stagingHtml(html,profile='off'){
 if(profile==='off')return html;
 const flags=profile==='radio-chat'?radioChat:profile==='radio-presence'?radioPresence:profile==='radio-presence-telemetry'?radioTelemetry:profile==='radio-presence-reporter'?radioReporter:profile==='radio-presence-reporter-public'?radioPublic:profile==='radio-presence-reporter-auth'?radioAuth:profile==='radio-presence-reporter-auth-events'?radioAuthEvents:profile==='radio-a8b'?radioA8:profile==='radio-a11'?radioA11:profile==='radio-r27'?radioR27:profile==='request-reduction'?requestReduction:null;
 if(!flags)throw new Error('Unknown staging profile: '+profile);
 const marker='<head>';
 if(html.split(marker).length!==2||scripts.some(name=>html.includes('/js/'+name+'.js'))||html.includes('OSRS_REALTIME_RADIO_ENABLED')||html.includes('OSRS_REALTIME_CHAT_ENABLED'))throw new Error('Unexpected base HTML; review staging script order');
 const injection=['<script>'+flags.map(flag=>'window.OSRS_'+flag+'_ENABLED=true;').join('')+'</script>',...scripts.map(name=>'<script src="/js/'+name+'.js"></script>')].join('\n');
 return html.replace(marker,marker+'\n'+injection+'\n');
}
