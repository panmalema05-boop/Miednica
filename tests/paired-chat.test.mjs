import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { sha256 } from '../src/auth.mjs';
import { handleChat } from '../src/routes/chat.mjs';
import { handleRadioPairing } from '../src/routes/radio-pairing.mjs';

const origin = 'https://example.test';
const cookieName = '__Host-mennica_chat_session';
function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, discord_id TEXT NOT NULL, username TEXT NOT NULL, content TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER);
    CREATE TABLE dj_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER);
    CREATE TABLE radio_listeners (client_id TEXT PRIMARY KEY, last_seen INTEGER);
    CREATE TABLE radio_state (id INTEGER PRIMARY KEY, video_id TEXT, started_at INTEGER);
  `);
  const env = { DB: {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async first() { return db.prepare(sql).get(...args) ?? null; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
        async run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; }
      };
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        db.exec('COMMIT'); return results;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    }
  } };
  function invoke(handler, path, method = 'GET', body, cookie = '', siteOrigin = origin) {
    const url = new URL(path, origin);
    const headers = { ...(cookie ? { Cookie: cookie } : {}), ...(method !== 'GET' ? { Origin: siteOrigin, 'Content-Type': 'application/json' } : {}) };
    return handler(new Request(url, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }), env, url);
  }
  const radio = (path, method, body, cookie) => invoke(handleRadioPairing, '/api/radio/plugin/' + path, method, body, cookie);
  const chat = (method, body, cookie, siteOrigin) => invoke(handleChat, '/api/chat', method, body, cookie, siteOrigin);
  async function pair(letter, nick, clientId = 'client-' + letter.repeat(20)) {
    const token = letter.repeat(43), code = letter.toUpperCase().repeat(43);
    const started = await radio('pair/start', 'POST', { code, tokenHash: await sha256(token), nick });
    assert.equal(started.status, 200);
    const confirmed = await radio('pair/confirm', 'POST', { code, clientId });
    assert.equal(confirmed.status, 200, await confirmed.clone().text());
    const cookies = confirmed.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    const chatCookie = cookies.find(value => value.startsWith(cookieName + '='));
    assert.match(chatCookie, /; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=31536000$/);
    const cookie = chatCookie.split(';')[0];
    const radioCookie = cookies.find(value => value.startsWith('__Host-mennica_radio_client=')).split(';')[0];
    const stored = db.prepare('SELECT * FROM chat_browser_sessions WHERE pairing_token_hash=?').get(await sha256(token));
    assert.equal(stored.session_hash, await sha256(cookie.split('=')[1]));
    assert.notEqual(stored.session_hash, cookie.split('=')[1]);
    return { token, code, clientId, cookie, radioCookie };
  }
  return { db, env, radio, chat, pair };
}

test('existing public history and legacy pairing identifiers cannot authorize chat writes', async t => {
  const f = fixture(t);
  const legacyToken = 'q'.repeat(43);
  await f.radio('pair/start', 'POST', { code: 'Q'.repeat(43), tokenHash: await sha256(legacyToken), nick: 'Legacy' });
  f.db.prepare('INSERT INTO radio_plugin_pairings VALUES (?,?,?)').run(await sha256(legacyToken), 'legacy-client-12345', Date.now());
  const legacyCookie = '__Host-mennica_radio_client=legacy-client-12345';
  const response = await f.chat('GET', undefined, legacyCookie);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Mennica-Chat-Nick'), null);
  assert.deepEqual(await response.json(), []);
  for (const cookie of ['', legacyCookie, cookieName + '=bad', cookieName + '=' + 'a'.repeat(64)]) {
    const reply = await f.chat('POST', { content: 'hello', username: 'Legacy', clientId: 'legacy-client-12345' }, cookie);
    assert.equal(reply.status, 401);
  }
});

test('pairing grants independent chat access, server assigns nick, per-nick limit is atomic', async t => {
  const f = fixture(t);
  const alice = await f.pair('a', 'Alice');
  const bob = await f.pair('b', 'Bob');
  assert.equal((await f.chat('GET', undefined, alice.cookie)).headers.get('X-Mennica-Chat-Nick'), 'Alice');
  assert.equal((await f.chat('GET', undefined, alice.radioCookie)).headers.get('X-Mennica-Chat-Nick'), null);
  assert.equal((await f.chat('POST', { content: 'bad origin' }, alice.cookie, 'https://foreign.test')).status, 403);
  assert.equal((await f.chat('POST', { content: ' ', asAdmin: false }, alice.cookie)).status, 400);
  assert.equal((await f.chat('POST', { content: 'x'.repeat(141) }, alice.cookie)).status, 400);
  assert.equal((await f.chat('POST', { content: 'wrong nick', expectedNick: 'Bob' }, alice.cookie)).status, 409);
  const responses = await Promise.all([
    f.chat('POST', { content: 'hello', username: '30zl', clientId: bob.clientId }, alice.cookie),
    f.chat('POST', { content: 'second message' }, alice.cookie)
  ]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 429]);
  assert.equal((await f.chat('POST', { content: 'hello Alice' }, bob.cookie)).status, 200);
  const publicHistory = await f.chat('GET');
  assert.equal(publicHistory.headers.get('X-Mennica-Chat-Nick'), null);
  assert.equal(publicHistory.headers.get('cache-control'), 'no-store');
  assert.equal(publicHistory.headers.get('vary'), 'Cookie');
  const data = await publicHistory.json();
  assert.deepEqual(data.map(x => x.username), ['Alice', 'Bob']);
  assert.ok(data.every(x => !('discord_id' in x)));
  assert.equal((await f.chat('DELETE', { all: true }, alice.cookie)).status, 401);
  assert.equal((await f.chat('POST', { content: 'admin impersonation', asAdmin: true }, alice.cookie)).status, 401);
  assert.equal((await f.radio('pair/confirm', 'POST', { code: alice.code, clientId: alice.clientId })).status, 410);
  assert.equal((await f.chat('GET', undefined, alice.cookie)).headers.get('X-Mennica-Chat-Nick'), 'Alice');
});

test('nickname updates while radio is off; replacement, revocation and expiry invalidate chat', async t => {
  const f = fixture(t);
  const unknown = await f.pair('u', '');
  assert.equal((await f.chat('GET', undefined, unknown.cookie)).headers.get('X-Mennica-Chat-Nick'), null);
  const status = await f.radio('status', 'POST', { token: unknown.token, nick: 'New Name' });
  assert.deepEqual(await status.json(), { paired: true, active: false, videoId: null, startedAt: null });
  assert.equal((await f.chat('GET', undefined, unknown.cookie)).headers.get('X-Mennica-Chat-Nick'), 'New Name');
  assert.equal((await f.chat('POST', { content: 'new name', expectedNick: 'New Name' }, unknown.cookie)).status, 200);

  const replaced = await f.pair('v', 'Other Name', unknown.clientId);
  assert.equal((await f.chat('POST', { content: 'stale' }, unknown.cookie)).status, 401);
  // A previously consumed code cannot restore a pairing replaced in this browser.
  assert.equal((await f.radio('pair/confirm', 'POST', { code: unknown.code, clientId: unknown.clientId })).status, 410);
  assert.equal((await f.chat('GET', undefined, replaced.cookie)).headers.get('X-Mennica-Chat-Nick'), 'Other Name');
  const revoked = await f.radio('pair/revoke', 'POST', { token: replaced.token });
  assert.equal(revoked.status, 200);
  assert.equal((await f.chat('POST', { content: 'revoked' }, replaced.cookie)).status, 401);
  assert.equal((await f.chat('GET', undefined, replaced.cookie)).headers.get('X-Mennica-Chat-Nick'), null);

  const expired = await f.pair('w', 'Expired');
  f.db.prepare('UPDATE chat_browser_sessions SET expires_at=0').run();
  assert.equal((await f.chat('POST', { content: 'expired' }, expired.cookie)).status, 401);
  assert.equal((await f.chat('GET', undefined, expired.cookie)).headers.get('X-Mennica-Chat-Nick'), null);
});

test('admin and DJ sessions are independent of paired chat and moderation stays admin-only', async t => {
  const f = fixture(t);
  const paired = await f.pair('p', 'Clan Member');
  const adminToken = 'admin-fixture';
  const djToken = 'dj-fixture';
  f.db.prepare('INSERT INTO admin_sessions VALUES (?,?)').run(await sha256(adminToken), Date.now() + 60000);
  f.db.prepare('INSERT INTO dj_sessions VALUES (?,?)').run(await sha256(djToken), Date.now() + 60000);
  const adminCookie = '__Host-admin_session=' + adminToken;
  const djCookie = '__Host-dj_session=' + djToken;
  assert.equal((await f.chat('POST', { content: 'DJ only' }, djCookie)).status, 401);
  assert.equal((await f.chat('POST', { content: 'DJ paired' }, djCookie + '; ' + paired.cookie)).status, 200);
  assert.equal((await f.chat('POST', { content: 'Admin' }, adminCookie)).status, 200);
  assert.equal((await f.chat('POST', { content: 'Admin second' }, adminCookie + '; ' + paired.cookie)).status, 429);
  assert.deepEqual((await (await f.chat('GET')).json()).map(x => x.username), ['Clan Member', '30zl']);
  assert.equal((await f.chat('DELETE', { id: 1 }, djCookie + '; ' + paired.cookie)).status, 401);
  assert.equal((await f.chat('DELETE', { id: 1 }, adminCookie)).status, 200);
  f.db.prepare('DELETE FROM admin_sessions').run();
  assert.equal((await f.chat('POST', { content: 'expired admin', asAdmin: true }, adminCookie + '; ' + paired.cookie)).status, 401);
  assert.equal((await f.chat('DELETE', { all: true }, adminCookie + '; ' + paired.cookie)).status, 401);
});
