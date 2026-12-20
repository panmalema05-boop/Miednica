import {test,expect} from '@playwright/test';
test('radio progress avoids repeated DOM writes',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-progress.js'});
 const result=await page.evaluate(()=>{
  const time=document.createElement('span'),progress=document.createElement('div');
  const observer=new MutationObserver(()=>{});
  observer.observe(time,{childList:true,characterData:true,subtree:true});
  observer.observe(progress,{attributes:true});
  let current=10;
  const args={player:{getDuration:()=>100,getCurrentTime:()=>current},track:{video_id:'fixture'},$:id=>id==='radioTime'?time:progress,fmt:String};
  OSRS_RADIO_PROGRESS.paint(args);
  observer.takeRecords();
  OSRS_RADIO_PROGRESS.paint(args);
  const repeated=observer.takeRecords().length;
  current=20;
  OSRS_RADIO_PROGRESS.paint(args);
  return {repeated,label:time.textContent,width:progress.style.width};
 });
 expect(result).toEqual({repeated:0,label:'20 / 100',width:'20%'});
});
