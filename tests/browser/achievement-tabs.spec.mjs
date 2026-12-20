import {test,expect} from '@playwright/test';
test('achievement tabs switch local panels without removing radio or chat',async({page})=>{
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='http://127.0.0.1:4173'||u.pathname.startsWith('/api/'))return route.abort();
  return route.continue();
 });
 await page.goto('/',{waitUntil:'domcontentloaded'});
 const root=page.locator('#clanAchievements');
 const drops=root.locator('#clanDropsTab'), collection=root.locator('#clanCollectionLogTab');
 await collection.evaluate(el=>el.click());
 await expect(collection).toHaveAttribute('aria-pressed','true');
 await expect(root.locator('#clanAchievementsList')).toHaveAttribute('hidden','');
 await drops.evaluate(el=>el.click());
 await expect(drops).toHaveAttribute('aria-pressed','true');
 await expect(root.locator('#clanCollectionLogList')).toHaveAttribute('hidden','');
 await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
 await expect(page.locator('#osrsChat')).toHaveCount(1);
});
