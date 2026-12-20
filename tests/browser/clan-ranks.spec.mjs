import {test,expect} from '@playwright/test';
test('one shared snapshot, normalized names, safe markup and proportional icon',async({page})=>{
 let calls=0;
 await page.route('**/rank-fixture',r=>r.fulfill({contentType:'text/html',body:
  '<!doctype html><link rel="stylesheet" href="/css/clan-ranks.css"><span id="small" style="font-size:10px"></span><span id="large" style="font-size:20px"></span><span id="unknown"></span><span id="safe"></span><script src="/js/clan-ranks.js"></script>'}));
 await page.route('**/api/clan/roster',r=>{calls++;return r.fulfill({json:[{name:'30zl',rank:'Owner'},{name:'A B',rank:'Captain'}]});});
 await page.goto('/rank-fixture');
 await page.evaluate(async()=>{
  const api=window.OSRS_CLAN_RANKS;
  api.set(document.getElementById('small'),'30ZL');
  api.set(document.getElementById('large'),'A_B');
  api.set(document.getElementById('unknown'),'Unknown');
  document.getElementById('safe').innerHTML=api.html('<img src=x>');
  await api.ready;
 });
 await expect(page.locator('#small img')).toHaveAttribute('src','/images/clan-ranks/mennica/3063.svg');
 await expect(page.locator('#large img')).toHaveAttribute('src','/images/clan-ranks/mennica/3102.svg');
 await expect(page.locator('#unknown img,#safe img')).toHaveCount(0);
 await expect(page.locator('#safe')).toHaveText('<img src=x>');
 const sizes=await page.locator('#small img,#large img').evaluateAll(imgs=>imgs.map(i=>parseFloat(getComputedStyle(i).width)));
 expect(sizes[1]/sizes[0]).toBeCloseTo(2);
 expect(calls).toBe(1);
});

test('vector badges in cards, counters and other labels, including late hydration',async({page})=>{
 let calls=0;
 await page.route('**/rank-achievement-fixture',r=>r.fulfill({contentType:'text/html',body:
  '<!doctype html><link rel="stylesheet" href="/css/clan-ranks.css"><div id="clanAchievements"><div id="clanAchievementsList"><article class="clan-achievement-card" id="drop" style="font-size:18px"></article></div><div id="clanCollectionLogList"><article class="clan-achievement-card" id="collection" style="font-size:22px"></article></div><div id="counter"></div></div><div id="outside"></div><script src="/js/clan-ranks.js"></script>'}));
 await page.route('**/api/clan/roster',async r=>{calls++;await new Promise(resolve=>setTimeout(resolve,300));return r.fulfill({json:[{name:'30zl',rank:'Owner'},{name:'A B',rank:'Captain'}]});});
 await page.goto('/rank-achievement-fixture');
 await page.evaluate(async()=>{
  const api=window.OSRS_CLAN_RANKS;
  api.set(document.getElementById('drop'),'30ZL');
  api.set(document.getElementById('collection'),'A_B');
  api.set(document.getElementById('counter'),'30zl');
  await api.ready;
  api.set(document.getElementById('outside'),'A B');
 });
 await expect(page.locator('#drop img')).toHaveAttribute('src','/images/clan-ranks/mennica/3063.svg');
 await expect(page.locator('#collection img')).toHaveAttribute('src','/images/clan-ranks/mennica/3102.svg');
 await expect(page.locator('#counter img')).toHaveAttribute('src','/images/clan-ranks/mennica/3063.svg');
 await expect(page.locator('#outside img')).toHaveAttribute('src','/images/clan-ranks/mennica/3102.svg');
 await expect(page.locator('#drop img')).toHaveCSS('image-rendering','auto');
 await expect(page.locator('#counter img')).toHaveCSS('image-rendering','auto');
 await expect.poll(()=>page.locator('#drop img,#collection img,#counter img,#outside img').evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0))).toBe(true);
 const sizes=await page.locator('#drop img,#collection img').evaluateAll(imgs=>imgs.map(i=>parseFloat(getComputedStyle(i).width)));
 expect(sizes).toEqual([18,22]);
 for (const id of ['counter','outside']) {
  const ratio=await page.locator('#'+id+' img').evaluate(img=>parseFloat(getComputedStyle(img).width)/parseFloat(getComputedStyle(img).fontSize));
  expect(ratio).toBeCloseTo(1.15);
 }
 expect(calls).toBe(1);
});
