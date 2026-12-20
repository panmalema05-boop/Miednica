import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
test('capture local frontend performance evidence',async({page},testInfo)=>{
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(!['127.0.0.1','localhost'].includes(u.hostname)||u.pathname.startsWith('/api/'))return route.abort();
  return route.continue();
 });
 test.setTimeout(90000);
 const samples=[];
 for(let i=0;i<5;i++){
 await page.goto('/',{waitUntil:'load'});
 await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
 const metrics=await page.evaluate(async()=>{
  const start=performance.now();
  let frames=0;
  await new Promise(resolve=>{
   function frame(now){frames++;if(now-start>=1000)resolve();else requestAnimationFrame(frame);}
   requestAnimationFrame(frame);
  });
  const elapsed=performance.now()-start;
  const resources=performance.getEntriesByType('resource').filter(r=>r.name.startsWith(location.origin+'/'));
  const navigation=performance.getEntriesByType('navigation')[0];
  return {viewport:{width:innerWidth,height:innerHeight},sampleMs:elapsed,frames,estimatedFps:frames*1000/elapsed,localResourceCount:resources.length,localTransferBytes:resources.reduce((a,r)=>a+r.transferSize,0),domElements:document.querySelectorAll('*').length,domContentLoadedMs:navigation?.domContentLoadedEventEnd,loadMs:navigation?.loadEventEnd};
 });
 samples.push(metrics);
 expect(metrics.frames).toBeGreaterThan(0);
 }
 const median=key=>samples.map(s=>s[key]).sort((a,b)=>a-b)[2];
 const summary={samples:samples.length,estimatedFps:median('estimatedFps'),loadMs:median('loadMs'),localTransferBytes:median('localTransferBytes'),localResourceCount:median('localResourceCount'),domElements:median('domElements'),viewport:samples[0].viewport};
 console.log('PERFORMANCE_EVIDENCE '+testInfo.project.name+' '+JSON.stringify(summary));
 writeFileSync(testInfo.outputPath('performance.json'),JSON.stringify({summary,samples},null,2));
 await page.screenshot({path:testInfo.outputPath('performance-viewport.png')});
});
