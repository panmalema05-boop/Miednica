import {cpSync,readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
const output=resolve(process.argv[2]||'dist/public');
if(output===resolve('public')||!output.startsWith(resolve('dist')+'/'))throw Error('Output must be inside dist/');
if(existsSync(output))throw Error('Output already exists; choose a fresh directory');
mkdirSync(dirname(output),{recursive:true});cpSync('public',output,{recursive:true});
let html=readFileSync('public/index.html','utf8');
let count=0;
function bundle(pattern,ext,folder,tag){
 html=html.replace(pattern,run=>{
  const paths=[...run.matchAll(ext==='css'?/href="(\/css\/[^"]+)"/g:/src="(\/js\/[^"]+)"/g)].map(m=>m[1]);
  if(paths.length<2)return run;
  const parts=paths.map(p=>readFileSync('public'+p,'utf8'));
  if(ext==='css'&&parts.some(s=>/@(?:import|charset)\b/i.test(s)))return run;
  // Classic script directive prologues must remain per-file; only combine
  // scripts with matching strictness and no document.currentScript dependency.
  if(ext==='js'&&(parts.some(s=>/document\s*\.\s*currentScript|document\s*\.\s*write\s*\(/.test(s))||parts.some(s=>/^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use strict['"]/.test(s))))return run;
  const name='bundle-'+(++count)+'.'+ext;
  writeFileSync(output+'/'+folder+'/'+name,parts.join(ext==='js'?'\n;\n':'\n'));
  return tag('/'+folder+'/'+name);
 });
}
bundle(/(?:<link rel="stylesheet" href="\/css\/[^"]+">[ \t\r\n]*){2,}/g,'css','css',p=>'<link rel="stylesheet" href="'+p+'">\n');
bundle(/(?:<script src="\/js\/[^"]+"><\/script>[ \t\r\n]*){2,}/g,'js','js',p=>'<script src="'+p+'"></script>\n');
writeFileSync(output+'/index.html',html);
console.log('Created '+count+' bundles in '+output);
