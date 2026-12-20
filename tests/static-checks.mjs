import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const html = readFileSync('public/index.html', 'utf8');
const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
assert.equal(new Set(ids).size, ids.length, 'Duplicate literal HTML IDs');
for (const m of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["'](\/(?:js|css)\/[^"']+)["']/g)) {
  readFileSync(join('public', m[1].slice(1)));
}
const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g)].map(m => m[1]);
const before = (a,b) => assert.ok(scripts.includes(a) && scripts.includes(b) && scripts.indexOf(a)<scripts.indexOf(b), a+' must precede '+b);
before('/js/site.js','/js/chat.js');
before('/js/tabs.js','/js/tabs-finalize.js');
before('/js/tabs-finalize.js','/js/tabs-ui.js');
before('/js/tabs-finalize.js','/js/chat.js');
for (const name of readdirSync('public/js').filter(n=>/^tabs-.*\.js$/.test(n)&&!['tabs-ui.js','tabs-finalize.js'].includes(n))) {
  before('/js/tabs.js','/js/'+name);
  before('/js/'+name,'/js/tabs-finalize.js');
}
for (const path of readdirSync('public/js').filter(n=>n.endsWith('.js')).map(n=>join('public/js',n))) {
  const result=spawnSync(process.execPath,['--check',path],{encoding:'utf8'});
  assert.equal(result.status,0,path+'\n'+result.stderr);
}
const worker=spawnSync(process.execPath,['--input-type=module','--check'],{input:readFileSync('worker.js','utf8'),encoding:'utf8'});
assert.equal(worker.status,0,worker.stderr);
console.log('Static checks passed; runtime and visual behavior are not tested.');

// Radio helpers are classic scripts and must execute before the orchestrator.
for (const name of readdirSync('public/js').filter(n=>/^radio-.*\.js$/.test(n)&&!['radio-bans.js'].includes(n))) {
  before('/js/'+name,'/js/radio.js');
}
before('/js/chat-commands.js','/js/chat.js');
assert.equal(new Set(scripts).size,scripts.length,'Duplicate script references');
const styles=[...html.matchAll(/<link\b[^>]*\bhref=["'](\/css\/[^"']+)["']/g)].map(m=>m[1]);
assert.equal(new Set(styles).size,styles.length,'Duplicate local stylesheet references');
for(const retired of ['/js/clan-coffer.js','/css/clan-coffer.css','id="clanCoffer"']) {
  assert.ok(!html.includes(retired),'Retired coffer must not be reintroduced: '+retired);
}
for(const consumer of ['/js/clan-roster.js','/js/wom-activity.js','/js/wom-name-changes.js','/js/wom-leaderboard.js','/js/clan-achievements.js','/js/boss-week.js','/js/radio-queue.js','/js/radio-track.js','/js/chat.js'])before('/js/clan-ranks.js',consumer);
