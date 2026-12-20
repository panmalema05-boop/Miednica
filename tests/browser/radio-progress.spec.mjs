import {test,expect} from '@playwright/test';
test('radio progress renders elapsed time and bounded progress',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-progress.js'});
 expect(await page.evaluate(()=>{
 const root=document.createElement('div');root.innerHTML='<span id="radioTime"></span><div id="radioProgress"></div>';
 const $=id=>root.querySelector('#'+id);
 const opts={player:{getDuration:()=>100,getCurrentTime:()=>25},track:{video_id:'v'},$,fmt:String};
 OSRS_RADIO_PROGRESS.paint(opts);
 const first=[$('radioTime').textContent,$('radioProgress').style.width];
 OSRS_RADIO_PROGRESS.paint({...opts,player:{getDuration:()=>100,getCurrentTime:()=>120}});
 return {first,max:$('radioProgress').style.width};
 })).toEqual({first:['25 / 100','25%'],max:'100%'});
});
