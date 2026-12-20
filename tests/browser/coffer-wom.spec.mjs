import {test,expect} from '@playwright/test';
test('WOM activity uses local fallback',async({page})=>{
 let calls=0;
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='http://127.0.0.1:4173')return route.abort();
  if(u.pathname==='/api/wom/activity'){calls++;return route.fulfill({json:[{type:'joined',player:{displayName:'Fixture Player'}}]});}
  if(u.pathname.startsWith('/api/'))return route.abort();
  return route.continue();
 });
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#clanActivityList')).toContainText('Fixture Player');
 await page.addScriptTag({url:'/js/wom-activity.js'});
 expect(calls).toBe(1);
});
