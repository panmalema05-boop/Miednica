import {test,expect} from '@playwright/test';
test('RuneLite telemetry reports only matching valid tracks',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-telemetry.js'});
 expect(await page.evaluate(()=>{
 const calls=[],player={getVideoData:()=>({video_id:'v'}),getDuration:()=>100,getCurrentTime:()=>20,getPlayerState:()=>1};
 const opts={player,track:{video_id:'v',started_at:123},playingState:()=>1,send:(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return Promise.resolve()}};
 OSRS_RADIO_TELEMETRY.report({...opts,track:{video_id:'other'}});
 OSRS_RADIO_TELEMETRY.report(opts);
 return calls;
 })).toEqual([{url:'/api/radio/plugin/track-progress',body:{videoId:'v',startedAt:123,duration:100,currentTime:20,playing:true}}]);
});
