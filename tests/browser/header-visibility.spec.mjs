import {test,expect} from '@playwright/test';
test('offscreen header stops drawing and resumes when visible',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.evaluate(()=>{
  document.body.innerHTML='<div style="width:1440px;height:360px"><canvas id="headerBiomesCanvas"></canvas></div><canvas id="worldBgCanvas"></canvas>';
  window.headerDraws=0;
  window.IntersectionObserver=class{constructor(cb){window.visibilityCallback=cb;}observe(){}};
  const original=CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.clearRect=function(...args){if(this.canvas.id==='headerBiomesCanvas')window.headerDraws++;return original.apply(this,args);};
 });
 await page.addScriptTag({url:'/js/background-effects.js'});
 await page.evaluate(()=>OSRS_WORLD_POLY_BG.init());
 await expect.poll(()=>page.evaluate(()=>window.headerDraws)).toBeGreaterThan(1);
 await page.evaluate(()=>window.visibilityCallback([{isIntersecting:false}]));
 const count=await page.evaluate(()=>window.headerDraws);
 await page.waitForTimeout(200);
 expect(await page.evaluate(()=>window.headerDraws)).toBe(count);
 await page.evaluate(()=>window.visibilityCallback([{isIntersecting:true}]));
 await expect.poll(()=>page.evaluate(()=>window.headerDraws)).toBeGreaterThan(count);
});
