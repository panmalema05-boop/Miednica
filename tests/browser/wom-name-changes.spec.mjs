import {test,expect} from '@playwright/test';
test('name changes render locally and duplicate initialization does not fetch again',async({page})=>{
 let calls=0;
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='http://127.0.0.1:4173')return route.abort();
  if(u.pathname==='/api/wom/name-changes'){calls++;return route.fulfill({json:[{oldName:'Old Fixture',newName:'New Fixture'}]});}
  if(u.pathname.startsWith('/api/'))return route.abort();
  return route.continue();
 });
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#clanNameChangesList')).toContainText('New Fixture');
 await page.addScriptTag({url:'/js/wom-name-changes.js'});
 expect(calls).toBe(1);
 await expect(page.locator('#clanNameChangesList .clan-name-changes-row')).toHaveCount(1);
});
