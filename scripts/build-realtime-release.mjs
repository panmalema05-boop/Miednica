// Explicit production profiles, presence is a separate explicit opt-in; reporter mode is a separate explicit opt-in; no D1 readiness flags here.
import {rmSync,readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {stagingHtml} from './staging-profile.mjs';
const [profile,...rest]=process.argv.slice(2);
if(!['http','radio-chat','radio-presence','radio-presence-telemetry','radio-presence-reporter','radio-presence-reporter-public','radio-presence-reporter-auth','radio-presence-reporter-auth-events','radio-a8b','radio-a11','radio-r17'].includes(profile)||rest.length)throw Error('Usage: node scripts/build-realtime-release.mjs http|radio-chat|radio-presence|radio-presence-telemetry|radio-presence-reporter|radio-presence-reporter-public|radio-presence-reporter-auth|radio-presence-reporter-auth-events|radio-a8b|radio-a11|radio-r17');
const output='dist/public';
rmSync(output,{recursive:true,force:true});
const result=spawnSync(process.execPath,['scripts/build-frontend.mjs',output],{stdio:'inherit'});
if(result.status!==0)throw Error('Base production build failed');
const index=output+'/index.html';
const html=readFileSync(index,'utf8');
for(const name of ['realtime-client','realtime-polling','realtime-shared'])readFileSync(output+'/js/'+name+'.js');
if(profile!=='http')writeFileSync(index,stagingHtml(html,profile));
console.log('REALTIME_RELEASE_PROFILE '+profile);
