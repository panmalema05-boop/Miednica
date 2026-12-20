# Clan roster module

Owner: `public/js/clan-ranks.js` (shared data/icon mapping/labels), `public/css/clan-ranks.css` (shared icon size), `public/js/clan-roster.js` and `public/css/clan-roster.css` (ticker). Root: #clan-roster-ticker; children #clan-roster-group and #clan-roster-copy. Data: GET /api/clan/roster, array of name/rank records; GET /clan-members.json is the fallback until a valid persisted snapshot exists or the API is unavailable. Shared loader runs once per page. Unknown ranks keep the name without an incorrect icon. Fisher-Yates shuffle runs once on a copy of the roster. Public integration: window.OSRS_CLAN_RANKS (ready, normalize, iconUrl, create, set, html). Do not use the roster to authorize any action.


Chrome and other browsers retain the viewport-sized virtual list and 1800-second cycle. Firefox uses three independent viewport-sized DOM tiles, each animated using WAAPI linear transforms on the same document timeline. The visible tiles are never rebound while moving; a tile is populated again only after it has left the clip with a 24px guard. All tiles follow an absolute travel clock to prevent accumulated timing drift or a global restart. Speed is 45 visual CSS px/s (normalized for the site's layout zoom); display refresh rate remains browser controlled. Hover and hidden tab pause freeze travel; scrolling offscreen does not stop the ticker; resize/font changes retain the roster position. Reduced motion uses a manually scrollable single list.

References: https://source.firefox.dev/docs/performance/bestpractices.html and https://developer.mozilla.org/en-US/docs/Web/API/Animation/startTime . A compositor transform avoids frame-by-frame script writes, but actual presented FPS depends on browser, GPU and other content. Verify on real Firefox hardware before claiming a frame rate.

Initialization checks the local root and child nodes, then sets data-roster-initialized to prevent duplicate rendering. If neither source returns a roster, nickname labels remain plain and the ticker stays empty.

## Synchronizacja z RuneLite (feature/clan-rank-sync)

- Plugin `ClanRosterSync` uses `Client.getClanSettings(ClanID.CLAN).getMembers()` (full roster including offline members). It compares two identical snapshots of the Polska clan, checks local membership and one owner, and sends one POST after pairing and at most one per subsequent login (no repeat on hopping, no network retries until next login; starting plugin in an existing session permits one snapshot).
- Payload: `{"members":[{"name":"Example","rank":"Captain"}]}`; Authorization: Bearer existing pairing token. Only name and clan title, no world, online status, join date, activity or own name field. HTTPS-only.
- Every active pairing automatically enables roster synchronization; no additional administrator approval or toggle. Unpairing or replacement invalidates access.
- API route `src/routes/clan-roster.mjs`: GET public array or 404 before initial sync; POST validates maximum 500 members, names, unique normalized keys, one owner, allowed title text, request size, active pairing, and no revocation. A greater than 20% decrease is rejected; initial baseline is the static public JSON. Canonical full snapshot is atomically replaced in D1 only when changed. No auto-deletion on failed/empty data. A genuine large membership change requires a separate administrator-reviewed reset procedure; no bypass in the plugin. Snapshot table: clan_roster_snapshot (lazy create, no production migration run here). Neither public response nor logs expose token hashes. Authorized client reports are trusted but not independently Jagex-verified.
- Website reads once per document load; an already-open page shows its last loaded roster until refresh. No tracking or periodic client requests.
- Current nickname consumers: ticker, WOM activity/name changes/podium, achievement/drop/collection log lists and counters/hover/gallery, Boss Week ranking/recent/admin tables, chat author/prompt, current radio track and queue. Free-form chat/Discord content and input fields are not decorated. A name-change row deliberately uses the new name's rank for the historical old alias.
- New future rank titles may need a corresponding local SVG and matching ticker WebP and centralized mapping. Never assign a guessed rank icon.
- Existing admin/contest permissions are unchanged; this public roster is display-only, not identity verification.

## Release and verification
Both repositories use feature/clan-rank-sync (plugin based on plugin-hub-full); original Hub PR unchanged. Validate site backend against isolated fixtures, 1080p/1440p layouts, Firefox ticker, and actual RuneLite login/opt-out before releasing. The feature requires review of additional data disclosure before a Plugin Hub submission.

## Wariant wektorowy odznak Mennicy
Wszystkie etykiety nicków (`create`, `set`, `html`) i historyczne rangi WOM używają domyślnie SVG z `iconUrl(rank)`. Dotyczy to również etykiet uzupełnianych po pobraniu składu. Tylko górny pasek w `clan-roster.js` wywołuje `iconUrl(member.rank, "ticker")`, aby zachować oryginalne WebP i własne wymiary. Oba warianty korzystają z jednej mapy ID. Nieznana ranga pozostaje bez ikony.

Admin Boss Week: GET /api/clan/roster?admin=1 requires an administrator session and returns source, members and syncedAt. The timestamp is recorded atomically with every accepted report, including unchanged snapshots. Existing snapshots without a recorded timestamp display an unknown date. Public GET remains an array.
