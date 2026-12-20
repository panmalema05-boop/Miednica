import { test, expect } from '@playwright/test';

test('static preview: shell and independent module roots', async ({page}) => {
  const failures=[];
  page.on('response', r=>{if(r.url().startsWith('http://127.0.0.1:4173/') && /\/(js|css)\//.test(r.url()) && r.status()>=400) failures.push(r.url());});
  await page.route('**/*', async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='http://127.0.0.1:4173' || url.pathname.startsWith('/api/')) return route.abort();
    return route.continue();
  });
  await page.goto('/',{waitUntil:'domcontentloaded'});
  for(const id of ['mennicaRadioDock','osrsChat','clanAchievements','clan-roster-ticker']) await expect(page.locator('#'+id)).toHaveCount(1);
  expect(failures).toEqual([]);
  await page.screenshot({path:test.info().outputPath('shell.png'),animations:'disabled',fullPage:true});
});

test('static preview: ticker rules are applied', async ({page})=>{
  await page.route('**/*', route=>{
    const u=new URL(route.request().url());
    return u.origin==='http://127.0.0.1:4173'&&!u.pathname.startsWith('/api/')?route.continue():route.abort();
  });
  await page.goto('/',{waitUntil:'domcontentloaded'});
  const ticker=page.locator('#clan-roster-ticker');
  await expect(ticker).toHaveCSS('display','flex');
  await expect(ticker).toHaveCSS('overflow-x','hidden');
});

// Local fixture: no production API or third-party requests.
test('roster renders the single reduced-motion list without modifying other module roots', async ({page}) => {
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== 'http://127.0.0.1:4173' || u.pathname.startsWith('/api/')) return route.abort();
    if (u.pathname === '/clan-members.json') return route.fulfill({json:[{name:'Fixture Owner',rank:'Owner'},{name:'Fixture Captain',rank:'Captain'},{name:'Ignored',rank:'Unknown'}]});
    return route.continue();
  });
  await page.goto('/', {waitUntil:'domcontentloaded'});
  const group=page.locator('#clan-roster-group .ticker-member');
  const copy=page.locator('#clan-roster-copy .ticker-member');
  await expect(group).toHaveCount(3);
  await expect(copy).toHaveCount(0);
  expect((await group.allTextContents()).sort()).toEqual(['Fixture Captain','Fixture Owner','Ignored']);
  await expect(group.filter({hasText:'Ignored'}).locator('img')).not.toHaveAttribute('src', /.+/);
  await expect(page.locator('#osrsChat')).toHaveCount(1);
  await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
});

test('roster ignores duplicate script initialization', async ({page}) => {
 await page.route('**/*', route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='http://127.0.0.1:4173'||u.pathname.startsWith('/api/'))return route.abort();
  if(u.pathname==='/clan-members.json')return route.fulfill({json:[{name:'Fixture Owner',rank:'Owner'}]});
  return route.continue();
 });
 await page.goto('/',{waitUntil:'domcontentloaded'});
 const members=page.locator('#clan-roster-group .ticker-member');
 await expect(members).toHaveCount(1);
 await page.addScriptTag({url:'/js/clan-roster.js'});
 await expect(members).toHaveCount(1);
 await expect(page.locator('#clan-roster-copy .ticker-member')).toHaveCount(0);
});
