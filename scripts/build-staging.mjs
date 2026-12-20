// Deliberately separate output from the ordinary production build.
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {stagingHtml} from './staging-profile.mjs';
const profile=process.argv[2]??'off';
if(process.argv.length>3||!['off','radio-chat','radio-presence','request-reduction'].includes(profile))throw new Error('Usage: node scripts/build-staging.mjs [off|radio-chat|radio-presence|request-reduction]');
const output='dist/staging-public';
const result=spawnSync(process.execPath,['scripts/build-frontend.mjs',output],{stdio:'inherit'});
if(result.status!==0)throw new Error('Base staging build failed');
const index=output+'/index.html';
for(const name of ['realtime-client','realtime-polling','realtime-shared'])readFileSync(output+'/js/'+name+'.js');
writeFileSync(index,stagingHtml(readFileSync(index,'utf8'),profile));
console.log('STAGING_PROFILE '+profile);

