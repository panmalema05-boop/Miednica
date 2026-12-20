// Explicit production profiles, never enable presence/telemetry WS or readiness flags here.
import {rmSync,readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {stagingHtml} from './staging-profile.mjs';
const [profile,...rest]=process.argv.slice(2);
if(!['http','radio-chat'].includes(profile)||rest.length)throw Error('Usage: node scripts/build-realtime-release.mjs http|radio-chat');
const output='dist/public';
rmSync(output,{recursive:true,force:true});
const result=spawnSync(process.execPath,['scripts/build-frontend.mjs',output],{stdio:'inherit'});
if(result.status!==0)throw Error('Base production build failed');
const index=output+'/index.html';
const html=readFileSync(index,'utf8');
for(const name of ['realtime-client','realtime-polling','realtime-shared'])readFileSync(output+'/js/'+name+'.js');
if(profile==='radio-chat')writeFileSync(index,stagingHtml(html,'radio-chat'));
console.log('REALTIME_RELEASE_PROFILE '+profile);
