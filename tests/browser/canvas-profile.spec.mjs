import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
test('profile independent canvas effects',async({browser},info)=>{
 test.setTimeout(120000);
 const results=[];
 for(const group of ['idle','snow','world','header','braziers','all']){
  const page=await browser.newPage({...info.project.use,baseURL:'http://127.0.0.1:4173'});
  try{
   await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
   await page.goto('/radio-banned.html');
   await page.evaluate(group=>{
    document.body.innerHTML='';document.body.style.margin='0';
    function canvas(id,parent=document.body){const c=document.createElement('canvas');c.id=id;c.width=308;c.height=472;parent.append(c);return c;}
    if(['world','header','all'].includes(group)){
     canvas('worldBgCanvas');
     if(group!=='world'){const h=document.createElement('div');h.style.cssText='width:100vw;height:360px';document.body.append(h);canvas('headerBiomesCanvas',h);}
    }
    if(group==='header')Object.defineProperty(window,'innerWidth',{configurable:true,value:899});
    if(['snow','all'].includes(group))canvas('snowCanvas');
    if(['braziers','all'].includes(group)){canvas('osrsBrazierLeft');canvas('osrsBrazierRight');}
    const native=requestAnimationFrame.bind(window);window.probe=native;window.profile={calls:0,total:0};
    window.requestAnimationFrame=fn=>native(t=>{const start=performance.now();try{fn(t)}finally{window.profile.calls++;window.profile.total+=performance.now()-start;}});
   },group);
   await page.addScriptTag({url:'/js/background-effects.js'});await page.addScriptTag({url:'/js/braziers.js'});
   await page.evaluate(()=>{OSRS_WORLD_POLY_BG.init();OSRS_SNOW.init();OSRS_BRAZIERS.init();});
   await page.waitForTimeout(500);
   const metrics=await page.evaluate(async()=>{
    const start=performance.now(),initial={...window.profile};let frames=0;
    await new Promise(resolve=>{function tick(){frames++;if(performance.now()-start>=2000)resolve();else window.probe(tick);}window.probe(tick);});
    const elapsed=performance.now()-start;
    return {fps:frames*1000/elapsed,callbackMsPerFrame:(window.profile.total-initial.total)/frames,callbackCount:window.profile.calls-initial.calls,viewport:{width:innerWidth,height:innerHeight},headerWidth:document.getElementById('headerBiomesCanvas')?.parentElement.clientWidth??0};
   });
   expect(metrics.fps).toBeGreaterThan(0);results.push({group,...metrics});
  }finally{await page.close();}
 }
 console.log('CANVAS_PROFILE '+info.project.name+' '+JSON.stringify(results));
 writeFileSync(info.outputPath('canvas-profile.json'),JSON.stringify(results,null,2));
});
