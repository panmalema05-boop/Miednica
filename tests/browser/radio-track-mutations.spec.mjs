import {test,expect} from '@playwright/test';
test('radio track preserves display and removes admin controls on role change',async({page})=>{
 await page.goto('/radio-banned.html');
 await page.addScriptTag({url:'/js/clan-ranks.js'});
 await page.addScriptTag({url:'/js/radio-track.js'});
 const result=await page.evaluate(()=>{
  const title=document.createElement('span'),by=document.createElement('div');
  const args={$:id=>id==='radioCurrentTitle'?title:by,t:{video_id:'fixture',title:'Fixture',requested_by:'Player'},isAdmin:false,removeCurrentSong:()=>{},banTrack:()=>{}};
  OSRS_RADIO_TRACK.render(args);
  const original=by.firstChild;
  OSRS_RADIO_TRACK.render(args);
  const stable=original===by.firstChild;
  OSRS_RADIO_TRACK.render({...args,isAdmin:true});
  const admin=by.querySelectorAll('button').length;
  OSRS_RADIO_TRACK.render(args);
  return {stable,admin,remaining:by.querySelectorAll('button').length,title:title.textContent,by:by.textContent};
 });
 expect(result).toEqual({stable:true,admin:2,remaining:0,title:'Fixture',by:'Dodał: Player • YouTube'});
});
