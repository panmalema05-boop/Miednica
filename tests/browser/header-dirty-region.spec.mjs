import {test,expect} from '@playwright/test';
test('animated header never paints outside its clear region',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.evaluate(()=>{
  // This test asserts the original compositor's internal contract.
  window.__OSRS_HEADER_FILTER_EXPERIMENT__=false;
  document.body.innerHTML='<div id="fixture" style="width:1440px;height:360px"><canvas id="headerBiomesCanvas"></canvas></div><canvas id="worldBgCanvas"></canvas>';
  window.frames=[];window.requestAnimationFrame=cb=>{window.frames.push(cb);return window.frames.length};
  window.IntersectionObserver=class{constructor(){}observe(){}};
 });
 await page.addScriptTag({url:'/js/background-effects.js'});
 await page.evaluate(()=>OSRS_WORLD_POLY_BG.init());
 const results=await page.evaluate(()=>{
  const canvas=document.querySelector('#headerBiomesCanvas'),fixture=document.querySelector('#fixture'),ctx=canvas.getContext('2d');
  const results=[];
  for(const height of [120,360,600]){
   fixture.style.height=height+'px';window.dispatchEvent(new Event('resize'));
   let outside=0,inside=0;
   for(let i=0;i<24;i++){
    const callbacks=window.frames.splice(0);callbacks.forEach(cb=>cb(1000+i*137));
    const bottom=Math.min(height,Math.ceil(Math.max(height*.22+40,74+40)+4));
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const split=Math.min(canvas.height,Math.ceil(bottom*canvas.height/height))*canvas.width*4;
    for(let j=3;j<pixels.length;j+=4){if(pixels[j]){if(j>=split)outside++;else inside++;}}
   }
   results.push({height,outside,inside});
  }
  return results;
 });
 for(const result of results){expect(result.outside).toBe(0);expect(result.inside).toBeGreaterThan(0);}
});
