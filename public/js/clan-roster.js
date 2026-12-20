/* CLAN ROSTER — cyclic viewport-sized window of the full shuffled roster.
 * Retains rank icons, names, edge fades and hover pause.
 * Chrome retains its existing 1800-second cycle; Firefox moves independent
 * viewport-sized tiles at a constant visual speed using the document timeline.
 */
(async function(){
 'use strict';
 const root=document.getElementById("clan-roster-ticker");
 if(!root || root.dataset.rosterInitialized==="true")return;
 const viewport=root.querySelector(".ticker-window");
 const track=root.querySelector("#clan-roster-track");
 const group=root.querySelector("#clan-roster-group");
 const copy=root.querySelector("#clan-roster-copy");
 if(!viewport||!track||!group||!copy)return;
 root.dataset.rosterInitialized="true";
 try{
  const source=await window.OSRS_CLAN_RANKS.ready;
  const members=source.slice(); // shuffle a local copy, never the canonical roster
  if(!members.length)return;
  for(let i=members.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));[members[i],members[j]]=[members[j],members[i]];
  }
  const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
  const measure=document.createElement("canvas").getContext("2d");
  let widths=[],cycleWidth=0,speed=0,index=0,offset=0,poolSize=0;
  let hover=root.matches(":hover"),frame=null,last=null,resizePending=false;
  const nativeMotion=/Firefox\//.test(navigator.userAgent)&&typeof track.animate==="function"&&!!document.timeline;
  // Three independent tiles allow a finished tile to be recycled well outside
  // the clip without stopping or rewriting the transforms of visible tiles.
  const NATIVE_VISUAL_SPEED=45, NATIVE_GUARD=24;
  let nativeTiles=[],nativeTail=0,nativeNextIndex=0,nativeDistance=0,nativeStart=null;
  if(nativeMotion)root.dataset.tickerRenderer="native-tiles";
  root.classList.add("ticker-virtual");
  copy.replaceChildren();
  function createItem(){
   const item=document.createElement("span");item.className="ticker-member";
   const icon=document.createElement("img");icon.decoding="async";icon.draggable=false;
   const name=document.createElement("span");item.append(icon,name);return item;
  }
  function bind(item,i,fixed){
   const member=members[i],icon=item.firstElementChild,name=item.lastElementChild;
   const src=window.OSRS_CLAN_RANKS.iconUrl(member.rank,"ticker");
   // Unknown title: keep the measured icon slot but never show an incorrect rank.
   if(src){if(icon.getAttribute("src")!==src)icon.src=src;}else icon.removeAttribute("src");
   icon.style.visibility=src?"":"hidden";
   icon.alt=src?member.rank:"";name.textContent=member.name;item.title=member.rank;
   if(fixed)item.style.width=widths[i]+"px";else item.style.removeProperty("width");
  }
  const px=v=>Number.parseFloat(v)||0;
  function measureWidths(){
   // Measure the font and box metrics once per resize/font change, not per animation frame.
   const probe=createItem();bind(probe,0,false);group.replaceChildren(probe);
   const itemStyle=getComputedStyle(probe),iconStyle=getComputedStyle(probe.firstElementChild),nameStyle=getComputedStyle(probe.lastElementChild);
   const chrome=px(itemStyle.paddingLeft)+px(itemStyle.paddingRight)+px(itemStyle.borderLeftWidth)+px(itemStyle.borderRightWidth)+px(itemStyle.columnGap)+px(iconStyle.width)+px(iconStyle.marginLeft)+px(iconStyle.marginRight)+px(nameStyle.marginLeft)+px(nameStyle.marginRight);
   if(measure){
    measure.font=[nameStyle.fontStyle,nameStyle.fontWeight,nameStyle.fontSize,nameStyle.fontFamily].join(" ");
    if("fontKerning" in measure)measure.fontKerning=nameStyle.fontKerning;
    if("letterSpacing" in measure)measure.letterSpacing=nameStyle.letterSpacing==="normal"?"0px":nameStyle.letterSpacing;
    widths=members.map(member=>Math.max(1,Math.ceil(chrome+measure.measureText(member.name).width+("letterSpacing" in measure?0:px(nameStyle.letterSpacing)*member.name.length))));
   }else{
    // Canvas-less fallback: measure one item at a time; never create a giant animated layer.
    widths=members.map((_,i)=>{bind(probe,i,false);return Math.max(1,probe.offsetWidth);});
   }
   cycleWidth=widths.reduce((sum,w)=>sum+w,0);
   // Normalize for the site's CSS zoom, but not devicePixelRatio: these are
   // visual CSS pixels, not physical monitor pixels.
   const visualScale=viewport.getBoundingClientRect().width/Math.max(1,viewport.clientWidth)||1;
   speed=nativeMotion?NATIVE_VISUAL_SPEED/(1000*visualScale):cycleWidth/1800000;
   return Math.max(1,probe.offsetHeight);
  }
  function draw(){
   track.style.transform="translate3d("+(-offset).toFixed(3)+"px,0,0)";
  }
  function stop(){
   if(frame!==null)cancelAnimationFrame(frame);
   frame=null;last=null;
   if(nativeMotion)pauseNative();
   root.classList.remove("ticker-running");
  }
  function advance(distance){
   offset+=distance;
   while(offset>=widths[index]){
    offset-=widths[index];index=(index+1)%members.length;
    const item=group.firstElementChild;
    bind(item,(index+poolSize-1)%members.length,true);
    group.append(item);
   }
  }
  function clock(){return Number(document.timeline.currentTime??performance.now());}
  function travelAt(stamp){return nativeDistance+(nativeStart===null?0:Math.max(0,stamp-nativeStart)*speed);}
  function transformAt(x){return "translate3d("+x+"px,0,0)";}
  function cancelTile(tile){
   if(tile.animation){tile.animation.onfinish=null;tile.animation.cancel();tile.animation=null;}
  }
  function fillTile(tile){
   cancelTile(tile);
   tile.left=nativeTail;tile.width=0;
   const fragment=document.createDocumentFragment();
   // Every tile is at least one viewport wide, with no gaps or split names.
   // Cached widths are used for geometry; no layout reads during recycling.
   while(tile.width<tile.target){
    const i=nativeNextIndex,item=createItem();
    bind(item,i,true);fragment.append(item);
    tile.width+=widths[i];nativeNextIndex=(i+1)%members.length;
   }
   tile.element.style.width=tile.width+"px";
   tile.element.replaceChildren(fragment);
   nativeTail+=tile.width;
  }
  function recycleExpired(stamp){
   const distance=travelAt(stamp),recycled=new Set();
   // A delayed finish callback must not cause overlaps, or reset the clock.
   // Process expired tiles in sequence, even if several completed together.
   for(;;){
    const first=nativeTiles.reduce((a,b)=>a.left<b.left?a:b);
    if(first.left+first.width+NATIVE_GUARD>distance+.5)break;
    fillTile(first);recycled.add(first);
   }
   return recycled;
  }
  function animateTile(tile,stamp){
   const x=tile.left-travelAt(stamp);
   const end=-tile.width-NATIVE_GUARD;
   const duration=Math.max(1,(x-end)/speed);
   tile.element.style.transform=transformAt(x);
   const animation=tile.element.animate([
    {transform:transformAt(x)}, {transform:transformAt(end)}
   ],{duration,easing:"linear",fill:"forwards"});
   tile.animation=animation;
   // All tiles share the same absolute clock, including after a late callback.
   animation.startTime=stamp;
   animation.onfinish=()=>{
    if(tile.animation!==animation||nativeStart===null)return;
    const now=clock();
    const recycled=recycleExpired(now);
    // Timer precision can put the callback just short of the end. The guard
    // ensures this tile is already fully clipped even in that case.
    if(!recycled.has(tile)){fillTile(tile);recycled.add(tile);}
    for(const next of recycled)animateTile(next,now);
   };
  }
  function pauseNative(){
   if(nativeStart===null)return;
   nativeDistance=travelAt(clock());nativeStart=null;
   for(const tile of nativeTiles){
    cancelTile(tile);
    tile.element.style.transform=transformAt(tile.left-nativeDistance);
   }
  }
  function startNative(){
   if(nativeStart!==null||!nativeTiles.length||!speed)return;
   const stamp=clock();nativeStart=stamp;
   recycleExpired(stamp);
   for(const tile of nativeTiles)animateTile(tile,stamp);
  }
  function buildNative(height){
   root.classList.add("ticker-native-tiles");
   group.style.height=height+"px";
   nativeTail=-offset;nativeNextIndex=index;
   const target=Math.max(1,viewport.clientWidth+NATIVE_GUARD*2);
   for(let i=0;i<3;i++){
    const element=document.createElement("div");element.className="ticker-tile";
    const tile={element,target,left:0,width:0,animation:null};
    fillTile(tile);
    element.style.transform=transformAt(tile.left);
    group.append(element);nativeTiles.push(tile);
   }
   poolSize=group.querySelectorAll(".ticker-member").length;
   sync();
  }
  function active(){return !hover&&!document.hidden&&!motion.matches&&poolSize>0;}
  function sync(){
   if(!active()){stop();return;}
   root.classList.add("ticker-running");
   if(nativeMotion){startNative();return;}
   if(frame===null)frame=requestAnimationFrame(tick);
  }
  function tick(now){
   frame=null;
   if(!active()){stop();return;}
   if(last!==null){
    advance((Math.max(0,now-last)*speed)%cycleWidth);
    draw();
   }
   last=now;frame=requestAnimationFrame(tick);
  }
  function rebuild(){
   stop();
   // Preserve the actual roster position across zoom/resize/motion changes.
   if(nativeMotion&&cycleWidth){
    offset+=nativeDistance%cycleWidth;
    while(offset>=widths[index]){offset-=widths[index];index=(index+1)%members.length;}
   }
   nativeDistance=0;nativeTiles=[];nativeTail=0;nativeStart=null;
   root.classList.remove("ticker-native-tiles");group.style.removeProperty("height");
   const fraction=widths[index]?offset/widths[index]:0;
   root.classList.toggle("ticker-manual",motion.matches);
   group.replaceChildren();
   if(motion.matches){
    // Reduced motion keeps a manually scrollable, single complete list.
    poolSize=0;track.style.transform="none";
    const fragment=document.createDocumentFragment();
    members.forEach((_,i)=>{const item=createItem();bind(item,i,false);fragment.append(item);});
    group.append(fragment);return;
   }
   viewport.scrollLeft=0;
   const height=measureWidths();
   offset=Math.min(widths[index]-.01,Math.max(0,fraction*widths[index]));
   if(nativeMotion){group.replaceChildren();track.style.transform="none";buildNative(height);return;}
   const min=Math.min(...widths),max=Math.max(...widths);
   // Enough items even when all consecutive entries are the shortest names.
   poolSize=Math.max(2,Math.ceil((viewport.clientWidth+2*max)/min)+1);
   const fragment=document.createDocumentFragment();
   for(let i=0;i<poolSize;i++){const item=createItem();bind(item,(index+i)%members.length,true);fragment.append(item);}
   group.replaceChildren(fragment);draw();sync();
  }
  function scheduleRebuild(){
   if(resizePending)return;
   resizePending=true;
   requestAnimationFrame(()=>{resizePending=false;rebuild();});
  }
  root.addEventListener("mouseenter",()=>{hover=true;sync();});
  root.addEventListener("mouseleave",()=>{hover=false;sync();});
  document.addEventListener("visibilitychange",sync);
  // Keep the roster moving while scrolled out of view. Returning to the top
  // must not restart its compositor clock. Hidden browser tabs still pause.
  if(typeof ResizeObserver==="function"){
   let previousWidth=viewport.clientWidth;
   new ResizeObserver(()=>{const w=viewport.clientWidth;if(w!==previousWidth){previousWidth=w;scheduleRebuild();}}).observe(viewport);
  }
  window.addEventListener("resize",scheduleRebuild,{passive:true});
  if(motion.addEventListener)motion.addEventListener("change",scheduleRebuild);
  else if(motion.addListener)motion.addListener(scheduleRebuild);
  if(document.fonts){
   document.fonts.ready.then(scheduleRebuild);
   if(document.fonts.addEventListener)document.fonts.addEventListener("loadingdone",scheduleRebuild);
  }
  rebuild();
 }catch(error){console.warn("Nie udało się wczytać listy członków klanu",error);}
})();
