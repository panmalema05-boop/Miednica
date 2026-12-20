import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('paired chat, rank sizing, explicit admin/DJ login and logout', async ({page}) => {
  const html = readFileSync('public/index.html', 'utf8');
  const chat = html.slice(html.indexOf('<div class="osrs-chat-wrapper minimized"'), html.indexOf('<!-- SCRIPT ORDER:'));
  let nick = null;
  let posts = [];
  await page.route('**/paired-chat-fixture', route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/chat-shell.css"><link rel="stylesheet" href="/css/chat.css"><link rel="stylesheet" href="/css/clan-ranks.css">' + chat +
    '<script>window.OSRS_CORE={escapeHtml:s=>s.replace(/</g,"&lt;"),stripPolishDiacritics:s=>s,showToast:s=>window.notice=s};window.OSRS_TABS={news:{isUnlocked:()=>false,verifyPassword:async p=>{if(p!=="admin-secret")return false;OSRS_AUTH_CHAT.setAdminChatAccess(true);return true},lockAdmin:async()=>OSRS_AUTH_CHAT.setAdminChatAccess(false)}};</script><script src="/js/clan-ranks.js"></script><script src="/js/chat-commands.js"></script><script src="/js/chat.js"></script><script>window.OSRS_AUTH_CHAT.init();toggleChat();</script>'
  }));
  await page.route('**/api/clan/roster', route => route.fulfill({json:[{name:'Alice',rank:'Captain'},{name:'30zl',rank:'Owner'}]}));
  await page.route('**/api/chat', route => {
    if (route.request().method() === 'POST') { posts.push(route.request().postDataJSON()); return route.fulfill({json:{success:true}}); }
    return route.fulfill({json:[{id:1,username:'Alice',content:'Hello'}],headers:nick?{'X-Mennica-Chat-Nick':nick}:{}});
  });
  await page.route('**/api/dj/login', route => route.fulfill({json:{success:true}}));
  await page.route('**/api/dj/logout', route => route.fulfill({json:{success:true}}));
  await page.goto('/paired-chat-fixture');
  const input = page.locator('#chatInput');
  await expect(page.locator('#chatMessages')).toContainText('Hello');
  await expect(input).toHaveAttribute('type','password');
  await input.fill('draft-password');
  nick = 'Alice';
  await page.evaluate(()=>window.dispatchEvent(new Event('mennica-radio-paired')));
  await expect(input).toHaveAttribute('type','text');
  await expect(input).toHaveValue('');
  await expect(page.locator('#chatUserLabel')).toHaveText('Alice:');
  await expect(page.locator('#chatUserLabel img')).toHaveAttribute('src','/images/clan-ranks/mennica/3102.svg');
  await expect(page.locator('#chatMessages .chat-user img')).toHaveAttribute('src','/images/clan-ranks/mennica/3102.svg');
  await expect(page.locator('#chatClearBtn')).toBeHidden();
  await input.fill('Hello clan');
  await input.press('Enter');
  await expect.poll(()=>posts.length).toBe(1);
  expect(posts[0]).toEqual({content:'Hello clan',asAdmin:false,expectedNick:'Alice'});
  await page.locator('#chatRoleLoginBtn').click();
  await expect(input).toHaveAttribute('type','password');
  await input.fill('admin-secret');
  await input.press('Enter');
  await expect(page.locator('#chatClearBtn')).toBeVisible();
  expect(posts.length).toBe(1);
  await page.locator('#chatLogoutBtn').click();
  await expect(page.locator('#chatUserLabel')).toHaveText('Alice:');
  await expect(page.locator('#chatClearBtn')).toBeHidden();
  await page.locator('#chatRoleLoginBtn').click();
  await input.fill('dj-secret');
  await input.press('Enter');
  await expect(page.locator('#chatLogoutBtn')).toBeVisible();
  await expect(input).toHaveAttribute('type','text');
  await expect(page.locator('#chatUserLabel')).toHaveText('Alice:');
  expect(posts.length).toBe(1);
  await page.locator('#chatLogoutBtn').click();
  await expect(page.locator('#chatLogoutBtn')).toBeHidden();
  nick = null;
  await page.evaluate(()=>window.dispatchEvent(new Event('mennica-radio-paired')));
  await expect(input).toHaveAttribute('type','password');
  await expect(page.locator('#chatRoleLoginBtn')).toBeHidden();
});
