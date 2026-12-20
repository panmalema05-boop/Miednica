import {test,expect} from '@playwright/test';
test('opaque world copy replaces frame without redundant clear',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.evaluate(()=>{
  document.body.innerHTML='<canvas id="worldBgCanvas"></canvas>';
  Object.defineProperty(window,'innerWidth',{value:1000,configurable:true});
  Object.defineProperty(window,'innerHeight',{value:700,configurable:true});
  Object.defineProperty(window,'devicePixelRatio',{value:1,configurable:true});
  window.worldCopies=0;window.worldClears=0;window.opaqueCopy=false;
  const draw=CanvasRenderingContext2D.prototype.drawImage;
  const clear=CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.drawImage=function(...args){
   if(this.canvas.id==='worldBgCanvas'){
    window.worldCopies++;
    if(window.worldCopies===1){
     const source=args[0],data=source.getContext('2d').getImageData(0,0,source.width,source.height).data;
     window.opaqueCopy=true;
     for(let i=3;i<data.length;i+=4)if(data[i]!==255){window.opaqueCopy=false;break;}
    }
   }
   return draw.apply(this,args);
  };
  CanvasRenderingContext2D.prototype.clearRect=function(...args){if(this.canvas.id==='worldBgCanvas')window.worldClears++;return clear.apply(this,args);};
 });
 await page.addScriptTag({url:'/js/background-effects.js'});
 await page.evaluate(()=>OSRS_WORLD_POLY_BG.init());
 await expect.poll(()=>page.evaluate(()=>window.worldCopies)).toBeGreaterThan(2);
 expect(await page.evaluate(()=>window.opaqueCopy)).toBe(true);
 expect(await page.evaluate(()=>window.worldClears)).toBe(0);
});
