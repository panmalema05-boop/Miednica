import { test, expect } from '@playwright/test';

test('desktop reference scales proportionally and retains compact mobile fit', async ({page}) => {
  await page.goto('/radio-banned.html');
  const source = await page.evaluate(async () => (await fetch('/js/responsive-scale.js')).text());
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}#sample{position:absolute;left:400px;top:200px;width:800px;height:100px}</style><div id="sample"></div>');
  await page.setViewportSize({width:2560,height:1440});
  await page.addScriptTag({content:source});
  const root=page.locator('html');
  await expect(root).toHaveAttribute('data-mennica-scale','desktop-reference');
  await expect(root).toHaveCSS('zoom','1');
  const reference=await page.locator('#sample').boundingBox();
  await page.setViewportSize({width:1920,height:1080});
  await expect(root).toHaveCSS('zoom','0.75');
  const scaled=await page.locator('#sample').boundingBox();
  for(const key of ['x','y','width','height']) expect(scaled[key]).toBeCloseTo(reference[key]*0.75,1);
  await page.setViewportSize({width:390,height:844});
  await expect(root).toHaveAttribute('data-mennica-scale','scroll');
  await expect(root).toHaveCSS('zoom','0.55');
});

test('main page panels preserve reference geometry at 1080p', async ({page}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop viewport comparison');
  await page.route('**/*', route => {
    const url=new URL(route.request().url());
    return url.hostname==='127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  const selectors=['header','.title-wrapper','.header-corner','.container','.osrs-workspace','.osrs-side-stones','#osrsChat','#mennicaRadioDock'];
  async function capture(width,height,zoom) {
    await page.setViewportSize({width,height});
    await page.goto('/');
    await expect(page.locator('html')).toHaveCSS('zoom',String(zoom));
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(500);
    const geometry=await page.evaluate(selectors=>Object.fromEntries(selectors.map(selector=>{
      const element=document.querySelector(selector);
      if(!element) throw new Error('Missing '+selector);
      const r=element.getBoundingClientRect();
      return [selector,{x:r.x,y:r.y,width:r.width,height:r.height}];
    })),selectors);
    await testInfo.attach('layout-'+width,{body:await page.screenshot({animations:'disabled'}),contentType:'image/png'});
    return geometry;
  }
  const reference=await capture(2560,1440,1);
  const scaled=await capture(1920,1080,.75);
  const differences=selectors.map(selector=>({selector,...Object.fromEntries(['x','y','width','height'].map(key=>[key,scaled[selector][key]-reference[selector][key]*.75]))}));
  console.log('DESKTOP_LAYOUT_GEOMETRY '+JSON.stringify({reference,scaled,differences}));
  await testInfo.attach('geometry',{body:JSON.stringify({reference,scaled,differences},null,2),contentType:'application/json'});
  for(const entry of differences) for(const key of ['x','y','width','height']) expect.soft(Math.abs(entry[key]),entry.selector+' '+key).toBeLessThanOrEqual(4);
});
