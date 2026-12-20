import {test,expect} from '@playwright/test';
test('header background is generated once and refreshed on geometry changes',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.evaluate(()=>{
  // Preserve the original compositor contract independently of the desktop default.
  window.__OSRS_HEADER_FILTER_EXPERIMENT__=false;
  document.body.innerHTML='<div id="fixture" style="width:1440px;height:360px"><canvas id="headerBiomesCanvas"></canvas></div><canvas id="worldBgCanvas"></canvas>';
  window.headerEncodes=0;window.headerCopies=0;window.headerClears=0;
  const encode=HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL=function(...args){window.headerEncodes++;return encode.apply(this,args)};
  const draw=CanvasRenderingContext2D.prototype.drawImage,clear=CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.drawImage=function(...args){if(this.canvas.id==='headerBiomesCanvas')window.headerCopies++;return draw.apply(this,args)};
  CanvasRenderingContext2D.prototype.clearRect=function(...args){if(this.canvas.id==='headerBiomesCanvas')window.headerClears++;return clear.apply(this,args)};
 });
 await page.addScriptTag({url:'/js/background-effects.js'});
 await page.evaluate(()=>OSRS_WORLD_POLY_BG.init());
 await expect.poll(()=>page.evaluate(()=>window.headerClears)).toBeGreaterThan(3);
 const snapshot=()=>page.evaluate(()=>({encodes:window.headerEncodes,copies:window.headerCopies,background:document.querySelector('#headerBiomesCanvas').style.backgroundImage}));
 const first=await snapshot();
 expect(first.encodes).toBe(1);expect(first.copies).toBe(0);expect(first.background).toContain('data:image/png');
 await page.evaluate(()=>{document.querySelector('#fixture').style.width='1450px';window.dispatchEvent(new Event('resize'))});
 await expect.poll(()=>page.evaluate(()=>window.headerEncodes)).toBe(2);
 const second=await snapshot();
 expect(second.copies).toBe(0);expect(second.background).not.toBe(first.background);
});
