// Generate two configurations with identical DO lifecycle. No API calls or deploys.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const expectedWorker='konkurs-choinkowy';
const disabled=['CLUE_WALLET_SCHEMA_READY','RADIO_EXACT_COUNT_SCHEMA_READY','RADIO_EXPIRY_SCAN_GUARD_READY','RADIO_HEARTBEAT_SCHEMA_READY','RADIO_MODERATION_SCHEMA_READY','RADIO_PAIRING_SCHEMA_READY','RADIO_PRESENCE_DEDUP_ENABLED','RADIO_PRESENCE_STEADY_READY','RADIO_PRESENCE_WS_ENABLED','RADIO_PUBLIC_ATOMIC_READY','RADIO_PUBLIC_COALESCE_ENABLED','RADIO_QUEUE_SKIP_SCHEMA_READY','RADIO_SKIP_SCHEMA_READY','RADIO_SKIP_STATUS_EXACT_READY','RADIO_SNAPSHOT_EXACT_COUNT_READY','RADIO_SNAPSHOT_STEADY_READY','RADIO_TELEMETRY_REPORTER_READY','RADIO_TELEMETRY_SCHEMA_READY','RADIO_TELEMETRY_WS_ENABLED','REALTIME_RADIO_SCOPE_ENABLED','REALTIME_SCOPE_TAGS_ENABLED'];
export function releaseConfigs(base,{namespace,tag,verified}={}){
 if(verified!==true)throw Error('Live production config, DO history and unused rate limit namespace must be verified first.');
 if(typeof namespace!=='string'||!/^[1-9][0-9]{0,14}$/.test(namespace)||['1001','1003','1004'].includes(namespace))throw Error('Use an independently verified production rate limit namespace, not a local test ID.');
 if(typeof tag!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.test(tag))throw Error('Specify a verified unique production migration tag.');
 if(base.name!==expectedWorker||base.main!=='worker.js'||base.assets?.directory!=='./dist/public'||base.d1_databases?.length!==1||base.d1_databases[0].binding!=='DB'||base.d1_databases[0].database_name!=='choinki-db'||!base.d1_databases[0].database_id||base.d1_databases[0].database_id.startsWith('00000000-'))throw Error('Unexpected base production config; stop and review.');
 if(base.durable_objects||base.migrations||base.exports||base.ratelimits||base.env)throw Error('Existing DO/limiter/environment configuration needs manual reconciliation.');
 if(Object.keys(base.vars??{}).some(k=>k==='REALTIME_ENABLED'||disabled.includes(k)))throw Error('Existing realtime settings need manual reconciliation.');
 const make=(enabled)=>{
   const config=structuredClone(base);
   config.main='worker.realtime.mjs';
   config.durable_objects={bindings:[{name:'REALTIME_HUB',class_name:'RealtimeHub'}]};
   config.migrations=[{tag,new_sqlite_classes:['RealtimeHub']}];
   config.ratelimits=[{name:'REALTIME_CONNECT_LIMITER',namespace_id:namespace,simple:{limit:10,period:60}}];
   config.vars={...config.vars,...Object.fromEntries(disabled.map(k=>[k,'false'])),REALTIME_ENABLED:String(enabled)};
   config.keep_vars=true;
   config.build={...config.build,command:'node scripts/build-realtime-release.mjs '+(enabled?'radio-chat':'http')};
   return config;
 };
 return {http:make(false),radioChat:make(true)};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [approved,namespace,tag,...rest]=process.argv.slice(2);
 if(approved!=='--verified-production' || rest.length)throw Error('Usage: node scripts/realtime-release-config.mjs --verified-production NAMESPACE_ID MIGRATION_TAG');
 const base=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
 const configs=releaseConfigs(base,{namespace,tag,verified:true});
 const outputs=[['wrangler.realtime-http.generated.jsonc',configs.http],['wrangler.realtime-radio-chat.generated.jsonc',configs.radioChat]];
 if(outputs.some(([path])=>existsSync(path)))throw Error('Generated file exists; review and remove it manually before regeneration.');
 for(const [path,value] of outputs)writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
 console.log('Prepared HTTP rollback and radio-chat configs; nothing deployed.');
}
