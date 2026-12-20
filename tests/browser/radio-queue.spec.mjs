import {test,expect} from '@playwright/test';
test('radio queue preserves controls and action callbacks',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/clan-ranks.js'});
 await page.addScriptTag({url:'/js/radio-queue.js'});
 expect(await page.evaluate(()=>{
 const list=document.createElement('div'),calls=[];
 const state={listenerCount:2,queue:[{id:7,title:'Fixture',requestedBy:'Player',videoId:'vid',skipVoteCount:1}]};
 OSRS_RADIO_QUEUE.render(list,{state,userEnabled:true,clueSkipBalance:1,isAdmin:true,voteQueueSong:id=>calls.push(['vote',id]),useClueSkip:(a,id)=>calls.push([a,id]),removeSong:id=>calls.push(['delete',id]),banTrack:(id,title)=>calls.push([id,title])});
 list.querySelectorAll('button').forEach(b=>b.click());
 return {title:list.querySelector('strong').textContent,buttons:list.querySelectorAll('button').length,calls};
 })).toEqual({title:'Fixture',buttons:4,calls:[['vote',7],['remove',7],['delete',7],['vid','Fixture']]});
});
