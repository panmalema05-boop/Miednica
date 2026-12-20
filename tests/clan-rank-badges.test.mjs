import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = path => fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source = read('public/js/clan-ranks.js');
const ranks = [[3063,"Owner"],[3064,"Deputy Owner"],[3065,"Administrator"],[3067,"Kitten"],[3077,"Imp"],[3100,"Lieutenant"],[3101,"Proselyte"],[3102,"Captain"],[3103,"Major"],[3104,"General"],[3105,"Master"],[3287,"Defiler"]];
function fixture() {
 let calls=0, release;
 const response = new Promise(resolve=>{release=resolve;});
 const labels=[];
 const node=tag=>({tag,dataset:{},children:[],textContent:'',querySelector(sel){return this.children.find(x=>x.className===sel.slice(1));},prepend(child){child.remove=()=>{this.children=this.children.filter(x=>x!==child);};this.children.unshift(child);},replaceChildren(...children){this.children=children;}});
 const context={window:{},document:{createElement:node,querySelectorAll:()=>labels},fetch:()=>{calls++;return response;}};
 vm.runInNewContext(source,context);
 return {api:context.window.OSRS_CLAN_RANKS,labels,node,calls:()=>calls,release:()=>release({ok:true,json:async()=>ranks.map(([id,rank])=>({name:'Player '+id,rank}))})};
}
test('all 12 ranks use SVG by default and original WebP in the ticker',()=>{
 const {api}=fixture();
 for(const [id,rank] of ranks){
  assert.equal(api.iconUrl(rank,'ticker'),'/images/clan-ranks/'+id+'.webp');
  assert.equal(api.iconUrl(rank),'/images/clan-ranks/mennica/'+id+'.svg');
  const svg=read('public'+api.iconUrl(rank));
  assert.match(svg,/viewBox="0 0 13 13"/);
  assert.match(svg,new RegExp('<title>'+rank+' – Mennica'));
  assert.doesNotMatch(svg,/<(?:script|image|foreignObject)\b|\bhref=/i);
 }
 assert.equal(api.iconUrl('Future rank'),'');
 assert.equal(api.iconUrl('constructor'),'');
});
test('async hydration, set and HTML use SVG; one fetch',async()=>{
 const f=fixture(), {api}=f;
 const a=api.create('Player_3063','Owner alias');
 const b=api.create('Player 3064');
 const mystery=api.create('Unknown',undefined);
 f.labels.push(a,b,mystery);
 f.release();await api.ready;
 assert.equal(a.children[0].src,'/images/clan-ranks/mennica/3063.svg');
 assert.equal(a.textContent,'Owner alias');assert.equal(a.children[0].title,'Owner');
 assert.equal(b.children[0].src,'/images/clan-ranks/mennica/3064.svg');
 assert.equal(mystery.children.length,0);
 const target=f.node('p');api.set(target,'Player 3065',undefined);
 assert.equal(target.children[0].children[0].src,'/images/clan-ranks/mennica/3065.svg');
 assert.match(api.html('Player 3063','<alias>'),/3063\.svg.*&lt;alias&gt;/);
 assert.doesNotMatch(api.html('Player 3063'),/data-rank-style/);
 assert.equal(f.calls(),1);
});
test('ticker explicitly requests WebP and activity uses smooth vector rendering',()=>{
 assert.match(read('public/js/clan-roster.js'),/iconUrl\(member\.rank,"ticker"\)/);
 assert.match(read('public/js/wom-activity.js'),/iconUrl\(role\)/);
 assert.match(read('public/css/wom-activity.css'),/\.clan-activity-rank-icon\{[^}]*image-rendering:auto/);
 assert.match(read('public/css/clan-ranks.css'),/image-rendering: auto/);
});
