import {test,expect} from '@playwright/test';
test('static canvas layers are not redrawn on every frame',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.evaluate(()=>{
  Object.defineProperty(window,'innerWidth',{configurable:true,value:700});
  Object.defineProperty(window,'innerHeight',{configurable:true,value:900});
  Object.defineProperty(window,'devicePixelRatio',{configurable:true,value:1});
  const c=document.createElement('canvas');c.id='worldBgCanvas';document.body.append(c);
  const ctx=c.getContext('2d');const original=ctx.drawImage.bind(ctx);
  window.worldPaints=0;ctx.drawImage=(...args)=>{window.worldPaints++;return original(...args)};
 });
 await page.addScriptTag({url:'/js/background-effects.js'});
 await page.evaluate(()=>OSRS_WORLD_POLY_BG.init());
 await expect.poll(()=>page.evaluate(()=>window.worldPaints)).toBe(1);
 await page.waitForTimeout(200);
 expect(await page.evaluate(()=>window.worldPaints)).toBe(1);
 await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
 await page.waitForTimeout(100);
 expect(await page.evaluate(()=>window.worldPaints)).toBe(1);
 await page.evaluate(()=>{Object.defineProperty(window,'innerWidth',{configurable:true,value:710});window.dispatchEvent(new Event('resize'))});
 await expect.poll(()=>page.evaluate(()=>window.worldPaints)).toBe(2);
});
