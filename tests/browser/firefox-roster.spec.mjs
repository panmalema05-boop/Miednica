import { test, expect, firefox } from '@playwright/test';

test('Firefox roster tiles move continuously, recycle offscreen and pause', async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'One dedicated Firefox fixture is sufficient');
  const browser = await firefox.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 300 }, reducedMotion: 'no-preference' });
    const base = testInfo.project.use.baseURL;
    await page.route('**/ticker-fixture', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/clan-roster.css"><style>body{margin:0}</style><div id="clan-roster-ticker"><div class="ticker-window"><div class="ticker-track" id="clan-roster-track"><div class="ticker-group" id="clan-roster-group"></div><div class="ticker-group" id="clan-roster-copy"></div></div></div></div><script src="/js/clan-ranks.js"></script><script src="/js/clan-roster.js"></script>'
    }));
    await page.route('**/clan-members.json', route => route.fulfill({
      json: Array.from({length: 60}, (_,i) => ({name: 'Member ' + i, rank: 'General'}))
    }));
    await page.goto(base + '/ticker-fixture');
    await page.mouse.move(150, 200);
    const root = page.locator('#clan-roster-ticker');
    await expect(root).toHaveAttribute('data-ticker-renderer', 'native-tiles');
    await expect(root.locator('.ticker-tile')).toHaveCount(3);
    await page.waitForFunction(() => [...document.querySelectorAll('.ticker-tile')].every(e => e.getAnimations().some(a => a.playState === 'running')));
    const sample = () => page.evaluate(() => ({
      time: performance.now(),
      window: document.querySelector('.ticker-window').getBoundingClientRect().width,
      tiles: [...document.querySelectorAll('.ticker-tile')].map(e => ({
        x: e.getBoundingClientRect().left,
        width: e.getBoundingClientRect().width,
        text: e.textContent
      }))
    }));
    const first = await sample();
    await page.waitForTimeout(500);
    const second = await sample();
    const moved = first.tiles[1].x - second.tiles[1].x;
    expect(moved).toBeGreaterThan(15);
    expect(Math.abs(moved - (second.time - first.time) * .045)).toBeLessThan(12);

    // Check an actual recycle, not merely an increasing animation clock.
    await page.waitForFunction(old => document.querySelector('.ticker-tile').textContent !== old, first.tiles[0].text, { timeout: 15000 });
    const recycled = await sample();
    const sorted = [...recycled.tiles].sort((a,b) => a.x-b.x);
    expect(sorted[0].x).toBeLessThanOrEqual(1);
    expect(sorted.at(-1).x + sorted.at(-1).width).toBeGreaterThan(recycled.window);
    for(let i=1;i<sorted.length;i++) expect(Math.abs(sorted[i].x - sorted[i-1].x - sorted[i-1].width)).toBeLessThan(2);

    await page.mouse.move(150, 15);
    await expect(root).not.toHaveClass(/ticker-running/);
    const paused = await sample();
    await page.waitForTimeout(250);
    const still = await sample();
    expect(Math.abs(still.tiles[1].x-paused.tiles[1].x)).toBeLessThan(1);
    await page.mouse.move(150, 200);
    await expect(root).toHaveClass(/ticker-running/);
    await page.waitForTimeout(300);
    const resumed = await sample();
    expect(still.tiles[1].x-resumed.tiles[1].x).toBeGreaterThan(10);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(root).toHaveClass(/ticker-manual/);
    await expect(root.locator('.ticker-member')).toHaveCount(60);
    await testInfo.attach('ticker-timing.json', {body: JSON.stringify({first,second,recycled,paused,still,resumed,estimatedCssPixelsPerSecond: moved/(second.time-first.time)*1000},null,2), contentType:'application/json'});
  } finally { await browser.close(); }
});
