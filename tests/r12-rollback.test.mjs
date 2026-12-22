import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const old='11111111-1111-1111-1111-111111111111',candidate='22222222-2222-2222-2222-222222222222',external='33333333-3333-3333-3333-333333333333';
for(const active of [candidate,external])test('rollback guard '+active,()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r12-'));
 try{
 fs.mkdirSync(path.join(dir,'node_modules/.bin'),{recursive:true});
 fs.mkdirSync(path.join(dir,'scripts'));
 fs.copyFileSync('scripts/r12-version-rollback.sh',path.join(dir,'scripts/rollback.sh'));
 fs.writeFileSync(path.join(dir,'scripts/r7-production-smoke.mjs'),'console.log("FAKE_SMOKE_OK");');
 fs.writeFileSync(path.join(dir,'active'),active);
 fs.writeFileSync(path.join(dir,'node_modules/.bin/wrangler'),'#!/bin/bash\nset -eu\ncase "$1" in deployments) echo "Version(s): (100%) $(cat active)";; rollback) echo "$2" > active; touch rollback-called;; *) exit 99;; esac\n',{mode:0o755});
 const result=spawnSync('bash',['scripts/rollback.sh',old,candidate],{cwd:dir,encoding:'utf8'});
 assert.equal(result.status===0,active===candidate,result.stderr);
 assert.equal(fs.existsSync(path.join(dir,'rollback-called')),active===candidate);
 assert.equal(fs.readFileSync(path.join(dir,'active'),'utf8').trim(),active===candidate?old:external);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
