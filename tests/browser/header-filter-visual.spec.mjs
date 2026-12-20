import {test,expect} from '@playwright/test';

// Compare the actual browser-composited header, including CSS blur and transform,
// at identical random seeds and animation times. Keep the experiment opt-in.
test('measure visual differences in prefiltered header',async({browser},info)=>{
 test.setTimeout(240000);
 const results=[];
 for(const [width,height] of [[1440,120],[1440,360],[1440,600],[390,120],[768,360],[1119,360],[1120,360]]){
  const captures=[];
  for(const experimental of [false,true]){
   const page=await browser.newPage({...info.project.use,viewport:{width:width+20,height:800},baseURL:'http://127.0.0.1:4173'});
   try{
    await page.goto('/radio-banned.html');
    await page.evaluate(({width,height,experimental})=>{
     document.body.innerHTML='<div id="fixture" style="position:relative;width:'+width+'px;height:'+height+'px;background:#171717;overflow:hidden"><canvas id="headerBiomesCanvas" style="position:absolute;inset:0;width:100%;height:100%;display:block;filter:blur(1.4px) brightness(0.76) saturate(0.88);transform:scale(1.015)"></canvas></div><canvas id="worldBgCanvas" style="display:none"></canvas>';
     let seed=123456;
     Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
     window.__OSRS_HEADER_FILTER_EXPERIMENT__=experimental;
     window.frames=[];window.requestAnimationFrame=cb=>{window.frames.push(cb);return window.frames.length};
     window.IntersectionObserver=class{constructor(){}observe(){}};
    },{width,height,experimental});
    await page.addScriptTag({url:'/js/background-effects.js'});
    await page.evaluate(()=>OSRS_WORLD_POLY_BG.init());
    if(experimental && width>=1120)await expect(page.locator('#headerBiomesCanvas')).toHaveCSS('filter','none');
    if(width<1120)await expect(page.locator('#headerBiomesCanvas')).not.toHaveCSS('filter','none');
    const frames=[];
    for(const time of [1000,2370,5110]){
     await page.evaluate(time=>window.frames.splice(0).forEach(cb=>cb(time)),time);
     frames.push((await page.locator('#fixture').screenshot({scale:'css'})).toString('base64'));
    }
    captures.push(frames);
   }finally{await page.close();}
  }
  const page=await browser.newPage();
  try{
   for(let i=0;i<3;i++){
    const metrics=await page.evaluate(async({a,b})=>{
     async function decode(s){const im=new Image();im.src='data:image/png;base64,'+s;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);return ctx.getImageData(0,0,c.width,c.height).data;}
     const x=await decode(a),y=await decode(b);let sum=0,max=0,changed=0;
     for(let j=0;j<x.length;j+=4){let d=0;for(let k=0;k<3;k++){const v=Math.abs(x[j+k]-y[j+k]);sum+=v;d=Math.max(d,v);}max=Math.max(max,d);if(d>8)changed++;}
     return {meanAbsoluteError:sum/(x.length/4*3),maxChannelDifference:max,pixelsAbove8:changed/(x.length/4)};
    },{a:captures[0][i],b:captures[1][i]});
    results.push({width,height,frame:i,...metrics});
    await info.attach('header-'+width+'-'+height+'-'+i+'-original',{body:Buffer.from(captures[0][i],'base64'),contentType:'image/png'});
    await info.attach('header-'+width+'-'+height+'-'+i+'-experiment',{body:Buffer.from(captures[1][i],'base64'),contentType:'image/png'});
   }
  }finally{await page.close();}
 }
 console.log('HEADER_VISUAL_PROFILE '+info.project.name+' '+JSON.stringify(results));
 expect(results).toHaveLength(21);
 for(const result of results){expect(result.meanAbsoluteError).toBeLessThan(1);expect(result.pixelsAbove8).toBeLessThan(0.005);}
});
