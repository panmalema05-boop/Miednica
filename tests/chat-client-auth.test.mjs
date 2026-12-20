import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/js/chat.js', import.meta.url), 'utf8');
const commands = readFileSync(new URL('../public/js/chat-commands.js', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const elements = new Map();
  const events = new Map();
  const requests = [];
  const toasts = [];
  let nick = null;
  let admin = false;
  function element(id) {
    if (!elements.has(id)) {
      const listeners = {};
      elements.set(id, {
        value: '', dataset: {}, hidden: false, disabled: false, type: '', textContent: '', innerHTML: '',
        addEventListener(name, callback) { listeners[name] = callback; },
        click() { return listeners.click?.({ preventDefault() {} }); },
        focus() {}, replaceChildren() {}, setAttribute() {}, querySelectorAll: () => [],
        querySelector(selector) { return element(selector.slice(1)); }
      });
    }
    return elements.get(id);
  }
  const context = {
    console, Response, CustomEvent, Event,
    document: { getElementById: element },
    OSRS_CORE: {
      escapeHtml: text => String(text).replace(/</g, '&lt;').replace(/>/g, '&gt;'),
      stripPolishDiacritics: text => text,
      showToast: msg => toasts.push(msg)
    },
    OSRS_TABS: { news: {
      isUnlocked: () => admin,
      async verifyPassword(password) {
        requests.push({ path: '/api/admin/login', body: { password } });
        if (password !== 'admin-secret') return false;
        admin = true; context.window.OSRS_AUTH_CHAT.setAdminChatAccess(true); return true;
      },
      async lockAdmin() { admin = false; context.window.OSRS_AUTH_CHAT.setAdminChatAccess(false); }
    } },
    fetch: async (path, opts = {}) => {
      requests.push({ path, method: opts.method, body: opts.body ? JSON.parse(opts.body) : null });
      if (path === '/api/chat' && opts.method === 'GET') return Response.json([{ id: 1, username: 'Alice', content: '<b>hello</b>' }], { headers: nick ? { 'X-Mennica-Chat-Nick': nick } : {} });
      if (path === '/api/chat' && opts.method === 'POST') return nick || admin ? Response.json({ success: true }) : Response.json({ error: 'revoked' }, { status: 401 });
      if (path === '/api/dj/login') return Response.json({ success: true });
      if (path === '/api/dj/logout') return Response.json({ success: true });
      throw Error('Unexpected request: ' + path);
    },
    window: {
      OSRS_CLAN_RANKS: { set: (node, name, display) => { node.textContent = display; node.rankName = name; }, html: (name, display) => display },
      addEventListener(name, callback) { events.set(name, callback); },
      dispatchEvent(event) { events.get(event.type)?.(event); },
      setInterval() { return 1; }
    }
  };
  vm.runInNewContext(commands, context); vm.runInNewContext(source, context);
  context.window.OSRS_AUTH_CHAT.init();
  return {
    element, requests, toasts, context,
    async setNick(value) { nick = value; context.window.dispatchEvent(new Event('mennica-radio-paired')); await flush(); },
    async send(content) { element('chatInput').value = content; await context.window.sendChatMessage({ preventDefault() {} }); },
    messagePosts() { return requests.filter(r => r.path === '/api/chat' && r.method === 'POST'); }
  };
}

test('pairing switches the prompt safely, uses shared rank renderer, and keeps admin commands private', async () => {
  const f = fixture();
  await flush();
  assert.equal(f.element('chatInput').type, 'password');
  assert.match(f.element('chatMessages').innerHTML, /&lt;b&gt;hello&lt;\/b&gt;/);
  f.element('chatInput').value = 'unfinished-password';
  await f.setNick('Alice');
  assert.equal(f.element('chatInput').type, 'text');
  assert.equal(f.element('chatInput').value, '');
  assert.equal(f.element('chatUserLabel').rankName, 'Alice');
  assert.equal(f.element('chatRoleLoginBtn').hidden, false);
  assert.equal(f.element('chatClearBtn').hidden, true);
  await f.send('hello');
  assert.deepEqual(f.messagePosts()[0].body, { content: 'hello', asAdmin: false, expectedNick: 'Alice' });
  await f.send('/reset all');
  assert.equal(f.messagePosts().length, 1);
  assert.match(f.toasts.at(-1), /niedostepna/);

  f.element('chatRoleLoginBtn').click();
  assert.equal(f.element('chatInput').type, 'password');
  await f.send('admin-secret');
  assert.equal(f.messagePosts().length, 1, 'password must never be posted');
  assert.equal(f.element('chatUserLabel').rankName, '30zl');
  assert.equal(f.element('chatClearBtn').hidden, false);
  await f.send('admin message');
  assert.deepEqual(f.messagePosts()[1].body, { content: 'admin message', asAdmin: true });
  await f.context.window.logoutAdmin();
  assert.equal(f.element('chatUserLabel').rankName, 'Alice');
  assert.equal(f.element('chatClearBtn').hidden, true);

  f.element('chatRoleLoginBtn').click();
  await f.send('dj-secret');
  assert.equal(f.element('chatUserLabel').rankName, 'Alice');
  assert.equal(f.element('chatLogoutBtn').hidden, false);
  assert.equal(f.messagePosts().length, 2);
  await f.send('DJ chat');
  assert.deepEqual(f.messagePosts()[2].body, { content: 'DJ chat', asAdmin: false, expectedNick: 'Alice' });
  await f.context.window.logoutAdmin();
  assert.equal(f.element('chatLogoutBtn').hidden, true);

  await f.setNick('Bob');
  assert.equal(f.element('chatUserLabel').rankName, 'Bob');
  f.element('chatInput').value = 'draft';
  await f.setNick(null);
  assert.equal(f.element('chatInput').value, '');
  assert.equal(f.element('chatInput').type, 'password');
  assert.equal(f.element('chatRoleLoginBtn').hidden, true);
  await f.send('guest-password');
  assert.equal(f.messagePosts().length, 3);
});
