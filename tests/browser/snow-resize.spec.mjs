import {test,expect} from '@playwright/test';
test('snow resize preserves canvas when viewport is unchanged',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.addScriptTag({url:'/js/background-effects.js'});
 const result=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.id='snowCanvas';
  document.body.append(canvas);
  OSRS_SNOW.init();
  const observer=new MutationObserver(()=>{});
  observer.observe(canvas,{attributes:true,attributeFilter:['width','height']});
  window.dispatchEvent(new Event('resize'));
  return {writes:observer.takeRecords().length,width:canvas.width,expected:innerWidth};
 });
 expect(result.writes).toBe(0);
 expect(result.width).toBe(result.expected);
});
