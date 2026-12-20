import {test,expect} from '@playwright/test';
test('brazier stand is cached and rebuilt on theme change',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.evaluate(()=>{
  for(const id of ['osrsBrazierLeft','osrsBrazierRight']){const c=document.createElement('canvas');c.id=id;c.width=308;c.height=472;document.body.append(c);}
  window.OSRS_CORE={showToast(){}};
  window.standGradients=0;
  const original=CanvasRenderingContext2D.prototype.createLinearGradient;
  CanvasRenderingContext2D.prototype.createLinearGradient=function(...args){if(!this.canvas.isConnected)window.standGradients++;return original.apply(this,args);};
 });
 await page.addScriptTag({url:'/js/braziers.js'});
 await page.evaluate(()=>OSRS_BRAZIERS.init());
 await expect.poll(()=>page.evaluate(()=>window.standGradients)).toBe(12);
 await page.waitForTimeout(200);
 expect(await page.evaluate(()=>window.standGradients)).toBe(12);
 await page.evaluate(()=>OSRS_BRAZIERS.cycleTheme());
 await expect.poll(()=>page.evaluate(()=>window.standGradients)).toBe(24);
});
