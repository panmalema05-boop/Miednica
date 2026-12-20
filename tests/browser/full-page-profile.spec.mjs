import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
test('profile full page without selected canvas modules',async({browser},info)=>{
 test.setTimeout(1080000);
 const results=[];
 const groups=['default','all','prefiltered-header','prefiltered-no-world-bosses','prefiltered-no-world-embers','prefiltered-no-world-copy','prefiltered-no-world-paint','prefiltered-no-braziers','prefiltered-brazier-no-filter','prefiltered-brazier-no-shadow','prefiltered-brazier-no-blend','prefiltered-no-snow','no-braziers','no-world','no-world-paint','no-header-paint','no-header-filter','no-header-blur','no-header-brightness','no-header-saturation','no-header-color','no-header-transform','no-snow','no-canvas'];
 const samplesByGroup=new Map(groups.map(group=>[group,[]]));
 // Interleave variants across rounds to reduce bias from changing runner load.
 for(let i=0;i<3;i++){
  const order=i===1?[...groups].reverse():i===2?[...groups.slice(14),...groups.slice(0,14)]:groups;
  for(const group of order){
   const samples=samplesByGroup.get(group);
   const page=await browser.newPage({...info.project.use,baseURL:'http://127.0.0.1:4173'});
   try{
    await page.route('**/*',async r=>{
     const u=new URL(r.request().url());
     if(u.hostname!=='127.0.0.1'||u.pathname.startsWith('/api/'))return r.abort();
     const markers=[];
     if(u.pathname==='/js/braziers.js'&&['no-braziers','no-canvas','prefiltered-no-braziers'].includes(group))markers.push('function init() {');
     if(u.pathname==='/js/background-effects.js'){
      if(['no-world','no-canvas'].includes(group))markers.push('function initWorldBg() {');
      if(['no-snow','no-canvas','prefiltered-no-snow'].includes(group))markers.push('function initSnow() {');
     }
     if(markers.length || (u.pathname==='/js/background-effects.js' && ['no-world-paint','no-header-paint','prefiltered-no-world-paint','prefiltered-no-world-bosses','prefiltered-no-world-embers','prefiltered-no-world-copy'].includes(group))){
      const response=await r.fetch();let body=await response.text();
      for(const marker of markers){if(!body.includes(marker))throw new Error('Initializer marker changed: '+marker);body=body.replace(marker,marker+' return;');}
      if(u.pathname==='/js/background-effects.js'){
      const diagnosticMarkers = group==='prefiltered-no-world-bosses' ? ['drawGreatOlm(ctx, x0, baseY, scale, t);','drawZulrah(ctx, x1, baseY, scale * 1.04, t);','drawVerzik(ctx, x2, baseY, scale * 1.02, t);','drawVorkath(ctx, x3, baseY, scale * 1.03, t);','drawWardens(ctx, x4, baseY, scale, t);'] : group==='prefiltered-no-world-embers' ? ['for (let i = 0; i < embers.length; i++) {'] : group==='prefiltered-no-world-copy' ? ['ctx.drawImage(staticLayer, 0, 0, width, height);'] : [];
      for(const marker of diagnosticMarkers){if(!body.includes(marker))throw new Error('Diagnostic marker changed: '+marker);body=body.replace(marker,group==='prefiltered-no-world-embers'?'for (let i = 0; i < 0; i++) {':group==='prefiltered-no-world-copy'?'if (!staticWorldPainted) '+marker:'');}
      const paintMarker=['no-world-paint','prefiltered-no-world-paint'].includes(group)?'if (width >= 900 || !staticWorldPainted) {':group==='no-header-paint'?'if (headerCtx && headerStaticLayer && ((headerVisible && headerW >= 1120) || !staticHeaderPainted)) {':null;
      if(paintMarker){if(!body.includes(paintMarker))throw new Error('Paint marker changed: '+paintMarker);body=body.replace(paintMarker,'if (false) {');}
      }
      return r.fulfill({response,body});
     }
     return r.continue();
    });
    if(['prefiltered-header','prefiltered-no-world-bosses','prefiltered-no-world-embers','prefiltered-no-world-copy','prefiltered-no-world-paint','prefiltered-no-braziers','prefiltered-brazier-no-filter','prefiltered-brazier-no-shadow','prefiltered-brazier-no-blend','prefiltered-no-snow'].includes(group))await page.addInitScript(()=>{window.__OSRS_HEADER_FILTER_EXPERIMENT__=true;});
    else if(group!=='default')await page.addInitScript(()=>{window.__OSRS_HEADER_FILTER_EXPERIMENT__=false;});
    await page.goto('/',{waitUntil:'load'});
    await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
    if(['no-header-filter','no-header-blur','no-header-brightness','no-header-saturation','no-header-color','no-header-transform'].includes(group)){
     await page.locator('#headerBiomesCanvas').evaluate((canvas,mode)=>{
      const style=getComputedStyle(canvas);
      if(mode==='no-header-filter')canvas.style.setProperty('filter','none','important');
      if(mode==='no-header-blur')canvas.style.setProperty('filter',style.filter.replace(/blur\([^)]*\)/g,'').trim()||'none','important');
      if(mode==='no-header-brightness')canvas.style.setProperty('filter',style.filter.replace(/brightness\([^)]*\)/g,'').trim()||'none','important');
      if(mode==='no-header-saturation')canvas.style.setProperty('filter',style.filter.replace(/saturate\([^)]*\)/g,'').trim()||'none','important');
      if(mode==='no-header-color')canvas.style.setProperty('filter',style.filter.replace(/(?:brightness|saturate)\([^)]*\)/g,'').trim()||'none','important');
      if(mode==='no-header-transform')canvas.style.setProperty('transform','none','important');
     },group);
    }
    if(group.startsWith('prefiltered-brazier-no-')){
     await page.locator('#osrsBrazierLeft,#osrsBrazierRight').evaluateAll((canvases,mode)=>{
      for(const canvas of canvases){
       const property=mode.endsWith('filter')?'filter':mode.endsWith('shadow')?'box-shadow':'mix-blend-mode';
       canvas.style.setProperty(property,property==='mix-blend-mode'?'normal':'none','important');
      }
     },group);
    }
    if(group==='prefiltered-header'||group==='default'){
     const wide=await page.locator('#headerBiomesCanvas').evaluate(c=>c.parentElement.clientWidth>=1120);
     if(wide)await expect(page.locator('#headerBiomesCanvas')).toHaveCSS('filter','none');
     else await expect(page.locator('#headerBiomesCanvas')).not.toHaveCSS('filter','none');
    }
    await page.waitForTimeout(500);
    samples.push(await page.evaluate(async()=>{
     let frames=0;const start=performance.now();
     await new Promise(resolve=>{function tick(){frames++;if(performance.now()-start>=1500)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick);});
     const nav=performance.getEntriesByType('navigation')[0];
     const canvas=document.querySelector('#headerBiomesCanvas');
     return {fps:frames*1000/(performance.now()-start),loadMs:nav.loadEventEnd,headerWidth:canvas.parentElement.clientWidth,headerFilter:getComputedStyle(canvas).filter,domContentLoadedMs:nav.domContentLoadedEventEnd,resourceCount:performance.getEntriesByType('resource').length,viewportWidth:window.innerWidth,viewportHeight:window.innerHeight,pageScale:getComputedStyle(document.documentElement).zoom,scaleMode:document.documentElement.dataset.mennicaScale,resourcesByType:Object.fromEntries([...new Set(performance.getEntriesByType('resource').map(e=>e.initiatorType))].map(type=>{const entries=performance.getEntriesByType('resource').filter(e=>e.initiatorType===type);return [type,{count:entries.length,bytes:entries.reduce((sum,e)=>sum+e.transferSize,0),lastEndMs:Math.max(...entries.map(e=>e.responseEnd))}]})),fetchDuplicates:Object.entries(performance.getEntriesByType('resource').filter(e=>e.initiatorType==='fetch').reduce((counts,e)=>{const u=new URL(e.name);const key=u.origin+u.pathname;counts[key]=(counts[key]||0)+1;return counts;},{})).filter(([,count])=>count>1).sort((a,b)=>b[1]-a[1]).slice(0,20),slowResources:performance.getEntriesByType('resource').filter(e=>e.transferSize>0).sort((a,b)=>b.duration-a.duration).slice(0,8).map(e=>({path:new URL(e.name).pathname,type:e.initiatorType,durationMs:e.duration,startMs:e.startTime,bytes:e.transferSize}))};
    }));
   }finally{await page.close();}
  }
 }
 for(const group of groups){
  const samples=samplesByGroup.get(group);
  const median=k=>samples.map(x=>x[k]).sort((a,b)=>a-b)[1];
  results.push({group,fps:median('fps'),loadMs:median('loadMs'),samples});
 }
 console.log('FULL_PAGE_PROFILE '+info.project.name+' '+JSON.stringify(results));
 writeFileSync(info.outputPath('full-page-profile.json'),JSON.stringify(results,null,2));
});
