import {test,expect} from '@playwright/test';

test('Boss week replaces live GE row and renders clan progress',async({page})=>{
 const fixture={
  round:{
   id:'fixture-round',
   title:'Boss tygodnia',
   phase:'active',
   start:Date.now()-60000,
   end:Date.now()+3600000,
   goals:{Scurrius:1000,Zulrah:500,Vorkath:400},
   scores:[{player:'MennicaMember',boss:'Scurrius',kc:250}],
   recent:[],
   stale:false
  }
 };
 let requests=0;
 await page.route('**/api/boss-week',async route=>{
  requests++;
  await route.fulfill({status:200,json:fixture});
 });
 await page.goto('/');
 await expect(page.locator('#bwTitle')).toContainText('Boss tygodnia');
 await expect(page.locator('#mennicaBoss .bw-card')).toHaveCount(3);
 const scurrius=page.locator('#mennicaBoss [data-name="Scurrius"]');
 await expect(scurrius).toContainText('250');
 await expect(scurrius.locator('.bw-track b')).toHaveText('25%');
 await expect(page.locator('.osrs-ge-row')).toHaveCount(0);
 expect(requests).toBeGreaterThan(0);
});
