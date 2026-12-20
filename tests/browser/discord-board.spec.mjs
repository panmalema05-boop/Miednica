import {test,expect} from '@playwright/test';
test('Discord board does not duplicate initial requests or toggle handlers',async({page})=>{
 let calls=0;
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='http://127.0.0.1:4173')return route.abort();
  if(u.pathname==='/api/discord/events'){calls++;return route.fulfill({json:{events:[]}});}
  if(u.pathname.startsWith('/api/'))return route.abort();
  return route.continue();
 });
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#discordEventBoardList')).toContainText('Tablica jest pusta');
 await page.addScriptTag({url:'/js/discord-event-board.js'});
 expect(calls).toBe(1);
 const toggle=page.locator('#discordEventBoardToggle');
 const before=await toggle.getAttribute('aria-expanded');
 await toggle.evaluate(el=>el.click());
 await expect(toggle).toHaveAttribute('aria-expanded',before==='true'?'false':'true');
});
