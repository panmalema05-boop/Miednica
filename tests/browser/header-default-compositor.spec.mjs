import {test,expect} from '@playwright/test';
test('default desktop compositor restores fallback across responsive resize',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.evaluate(()=>{
  document.body.innerHTML='<div id="fixture" style="width:1440px;height:360px"><canvas id="headerBiomesCanvas" style="filter:blur(1.4px) brightness(0.76) saturate(0.88)"></canvas></div><canvas id="worldBgCanvas"></canvas>';
  const style=document.createElement('style');style.textContent='#headerBiomesCanvas{filter:blur(1.4px) brightness(0.76) saturate(0.88)}';document.head.append(style);
  delete window.__OSRS_HEADER_FILTER_EXPERIMENT__;
 });
 await page.addScriptTag({url:'/js/background-effects.js'});
 await page.evaluate(()=>OSRS_WORLD_POLY_BG.init());
 const canvas=page.locator('#headerBiomesCanvas');
 await expect(canvas).toHaveCSS('filter','none');
 const resize=width=>page.evaluate(width=>{document.querySelector('#fixture').style.width=width+'px';window.dispatchEvent(new Event('resize'));},width);
 await resize(1119);
 await expect(canvas).not.toHaveCSS('filter','none');
 await resize(1120);
 await expect(canvas).toHaveCSS('filter','none');
 await expect.poll(()=>canvas.evaluate(c=>c.style.backgroundImage)).toContain('data:image/png');
});
