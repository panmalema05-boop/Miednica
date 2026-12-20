import {test,expect} from '@playwright/test';
test('compare complete page with default and fallback header compositor',async({browser},info)=>{
 test.setTimeout(120000);
 const captures=[];
 for(const fallback of [true,false]){
  const page=await browser.newPage({...info.project.use,baseURL:'http://127.0.0.1:4173'});
  try{
   await page.route('**/*',r=>{const u=new URL(r.request().url());return u.hostname!=='127.0.0.1'||u.pathname.startsWith('/api/')?r.abort():r.continue();});
   await page.addInitScript(fallback=>{
    if(fallback)window.__OSRS_HEADER_FILTER_EXPERIMENT__=false;
    let seed=123456;
    Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
    window.visualFrames=new Map();let id=0;
    window.requestAnimationFrame=cb=>{window.visualFrames.set(++id,cb);return id};
    window.cancelAnimationFrame=id=>window.visualFrames.delete(id);
   },fallback);
   await page.clock.install({time:new Date('2026-12-16T12:00:00Z')});
   await page.goto('/',{waitUntil:'load'});
   await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
   await page.evaluate(async()=>{await document.fonts.ready;});
   await page.clock.pauseAt(new Date('2026-12-16T12:00:10Z'));
   await page.evaluate(()=>{for(const t of [1000,2370,5110]){const frames=[...window.visualFrames.values()];window.visualFrames.clear();frames.forEach(cb=>cb(t));}});
   const shot=await page.screenshot({fullPage:true,scale:'css',animations:'disabled',timeout:15000});
   captures.push(shot.toString('base64'));
   await info.attach(fallback?'page-fallback':'page-default',{body:shot,contentType:'image/png'});
  }finally{await page.close();}
 }
 const page=await browser.newPage();
 try{
  const metrics=await page.evaluate(async([a,b])=>{
   async function decode(s){const im=new Image();im.src='data:image/png;base64,'+s;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);return {width:c.width,height:c.height,data:ctx.getImageData(0,0,c.width,c.height).data};}
   const x=await decode(a),y=await decode(b);
   if(x.width!==y.width||x.height!==y.height)return {dimensionsMatch:false,original:[x.width,x.height],optimized:[y.width,y.height]};
   let sum=0,changed=0;
   for(let j=0;j<x.data.length;j+=4){let d=0;for(let k=0;k<3;k++){const v=Math.abs(x.data[j+k]-y.data[j+k]);sum+=v;d=Math.max(d,v);}if(d>8)changed++;}
   return {dimensionsMatch:true,width:x.width,height:x.height,meanAbsoluteError:sum/(x.data.length/4*3),pixelsAbove8:changed/(x.data.length/4)};
  },captures);
  console.log('FULL_PAGE_VISUAL '+info.project.name+' '+JSON.stringify(metrics));
  expect(metrics.dimensionsMatch).toBe(true);
  // Diagnostic first: establish repeatability before setting a pixel threshold.
 }finally{await page.close();}
});
