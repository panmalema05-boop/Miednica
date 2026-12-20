import {test,expect} from '@playwright/test';
test('current track skip controls respect votes and earned balance',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-controls.js'});
 expect(await page.evaluate(()=>{
 const root=document.createElement('div');
 root.innerHTML='<button id="radioSkipBtn"></button><button id="radioDjSkipBtn"></button><span id="radioSkipVotes"></span><button id="radioEarnedSkipBtn"></button>';
 const $=id=>root.querySelector('#'+id);
 const opts={$,state:{listenerCount:3,skipVoteCount:1,skipVotedByMe:true},userEnabled:true,t:{video_id:'v'},clueSkipBalance:1};
 OSRS_RADIO_CONTROLS.renderSkip(opts);
 return {disabled:$('radioSkipBtn').disabled,pressed:$('radioSkipBtn').getAttribute('aria-pressed'),votes:$('radioSkipVotes').textContent,earned:$('radioEarnedSkipBtn').disabled,dj:$('radioDjSkipBtn').hidden};
 })).toEqual({disabled:true,pressed:'true',votes:'1/3',earned:false,dj:true});
});
