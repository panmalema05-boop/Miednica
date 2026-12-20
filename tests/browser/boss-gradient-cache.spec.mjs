import {test,expect} from '@playwright/test';
test('all header boss gradients are reused until resize',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.evaluate(()=>{
  // This test asserts the original compositor's internal contract.
  window.__OSRS_HEADER_FILTER_EXPERIMENT__=false;
  document.body.innerHTML='<div id="fixture" style="width:1440px;height:360px"><canvas id="headerBiomesCanvas"></canvas></div><canvas id="worldBgCanvas"></canvas>';
  window.bossGlows=0;
  const original=CanvasRenderingContext2D.prototype.createRadialGradient;
  CanvasRenderingContext2D.prototype.createRadialGradient=function(...args){
   if(this.canvas.id==='headerBiomesCanvas' && args[0]===0 && args[2]===8 && [-64,-68,-70,-66].includes(args[1]))window.bossGlows++;
   return original.apply(this,args);
  };
 });
 await page.addScriptTag({url:'/js/background-effects.js'});
 await page.evaluate(()=>OSRS_WORLD_POLY_BG.init());
 await expect.poll(()=>page.evaluate(()=>window.bossGlows)).toBe(5);
 const waitFrames=()=>page.evaluate(()=>new Promise(resolve=>{let n=0;function frame(){if(++n===12)resolve();else requestAnimationFrame(frame)}requestAnimationFrame(frame)}));
 await waitFrames();
 expect(await page.evaluate(()=>window.bossGlows)).toBe(5);
 await page.evaluate(()=>{document.querySelector('#fixture').style.width='1450px';window.dispatchEvent(new Event('resize'));});
 await expect.poll(()=>page.evaluate(()=>window.bossGlows)).toBe(10);
 await waitFrames();
 expect(await page.evaluate(()=>window.bossGlows)).toBe(10);
});
