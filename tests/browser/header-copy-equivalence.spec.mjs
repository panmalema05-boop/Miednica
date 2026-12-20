import {test,expect} from '@playwright/test';
test('header copy matches clear and redraw for translucent pixels',async({page})=>{
 await page.goto('/radio-banned.html');
 const result=await page.evaluate(()=>{
  const make=()=>{const c=document.createElement('canvas');c.width=128;c.height=64;return c.getContext('2d')};
  const source=make(),a=make(),b=make();
  const g=source.createLinearGradient(0,0,128,64);
  g.addColorStop(0,'rgba(100,50,20,0)');g.addColorStop(1,'rgba(200,150,90,1)');
  source.fillStyle=g;source.fillRect(0,0,128,64);
  for(const c of [a,b]){c.fillStyle='#ff00ff';c.fillRect(0,0,128,64)}
  a.clearRect(0,0,128,64);a.drawImage(source.canvas,0,0);
  b.globalCompositeOperation='copy';b.drawImage(source.canvas,0,0);b.globalCompositeOperation='source-over';
  const x=a.getImageData(0,0,128,64).data,y=b.getImageData(0,0,128,64).data;
  let max=0;for(let i=0;i<x.length;i++)max=Math.max(max,Math.abs(x[i]-y[i]));
  return {max,operation:b.globalCompositeOperation};
 });
 expect(result.max).toBeLessThanOrEqual(1);
 expect(result.operation).toBe('source-over');
});
