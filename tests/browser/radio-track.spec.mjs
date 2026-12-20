import {test,expect} from '@playwright/test';
test('track metadata and administrator actions remain isolated',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/clan-ranks.js'});
 await page.addScriptTag({url:'/js/radio-track.js'});
 expect(await page.evaluate(()=>{
 const root=document.createElement('div'),calls=[];
 root.innerHTML='<div id="radioCurrentTitle"></div><div id="radioCurrentBy"></div>';
 const $=id=>root.querySelector('#'+id);
 const opts={$,t:{title:'Fixture',requested_by:'Player',video_id:'v'},isAdmin:true,removeCurrentSong:()=>calls.push('remove'),banTrack:(id,title)=>calls.push([id,title])};
 OSRS_RADIO_TRACK.render(opts);
 root.querySelectorAll('button').forEach(b=>b.click());
 const title=$('radioCurrentTitle').textContent;
 OSRS_RADIO_TRACK.render({...opts,isAdmin:false});
 const ordinary=root.querySelectorAll('button').length;
 OSRS_RADIO_TRACK.render({...opts,t:null});
 return {title,calls,ordinary,empty:$('radioCurrentTitle').textContent};
 })).toEqual({title:'Fixture',calls:['remove',['v','Fixture']],ordinary:0,empty:'Brak odtwarzanego utworu'});
});
