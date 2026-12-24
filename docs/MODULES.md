# Module map — initial inventory
Baseline: 5d42b90e88e83ad34534d79c040eb43ce65fef94 on member-rank-news-ticker.
This is a preliminary source inventory, not a fully verified dependency graph. See public/ARCHITECTURE.md for existing detailed contracts.

| Domain | Browser files (under public/) | Server / dependencies |
|---|---|---|
| Shell and theme | index.html, js/site.js, css/site.css, css/osrs-skin.css, css/responsive-scale.css, js/responsive-scale.js | Worker assets; OSRS_CORE |
| Radio | js/radio.js, css/radio.css | /api/radio*, /api/admin/status, YouTube, RuneLite; #mennicaRadioDock |
| Radio bans | radio-banned.html, js/radio-bans.js, css/radio-bans.css | protected Worker routes; DJ/admin |
| Chat | js/chat.js, js/chat-commands.js, css/chat.css | /api/chat, OSRS_CORE, OSRS_TABS.news; #osrsChat |
| Achievements | js/clan-achievements.js, css/clan-achievements.css | /api/clan/achievements*, /api/clan/drops/*, admin deletion |
| Coffer | js/clan-coffer.js, css/clan-coffer.css | /api/clan-coffer, /api/admin/status; #clanCoffer |
| Roster / shared ranks | js/clan-ranks.js, css/clan-ranks.css, js/clan-roster.js, css/clan-roster.css | GET/POST /api/clan/roster; static public/clan-members.json fallback; admin-approved RuneLite pairing for writes |
| Discord events | js/discord-event-board.js, css/discord-event-board.css | /api/discord/events and webhook; separate from radio Discord |
| WOM | js/wom-leaderboard.js, js/wom-activity.js, js/wom-name-changes.js, css/wom-activity.css | WOM integrations; /api/wom/activity, /api/wom/name-changes |
| GE | js/ge-widgets.js | OSRS_CORE; external prices |
| Tabs/calculators | js/tabs.js, js/tabs-*.js | registry -> tab modules -> tabs-finalize.js -> tabs-ui.js; chat consumes news |
| Visual effects | js/background-effects.js, js/braziers.js, js/header-actors.js, js/seasonal-popups.js, js/tbow-popup.js | shell and theme; animation lifecycle |
| Administration | admin.html, worker.js | admin/DJ sessions and protected routes |
| Backend | worker.js, wrangler.jsonc, schema.sql, migration_*.sql | Cloudflare Worker, D1, assets, external integrations |

## Confirmed coupling / risk
- radio.js refreshAdmin calls window.OSRS_AUTH_CHAT.setDJChatAccess; preserve behavior before extracting a shared auth contract.
- radio.js has 3s refresh, 10s admin refresh and 15s presence timers. Do not change cadence before synchronization tests.
- site.css contains chat and roster styles despite separate chat.css; preserve cascade before moving rules.
- index.html loads scripts in a specific order; tabs registry/finalizer is an explicit dependency.
- worker.js combines routing, auth, database and integration logic. Extract one route family at a time; preserve routing precedence and asset handling.
- Root and public copies of clan-members.json and osrs-skin.css require source-of-truth investigation before deletion.
- The draft Java plugin is a separate project; do not change it during website refactoring.

## Next inventory steps
Record exact DOM IDs, public globals, event payloads, localStorage keys, endpoints, database table ownership and initialization/cleanup per module. Mark unknowns until verified. Move documentation outside public only after confirming references and deployment behavior.

## Boss tygodnia
`#mennicaBoss`, `public/js/boss-week.js`, `public/css/boss-week.css` replace the GE row. `/admin/boss-tygodnia` and `/api/boss-week` are owned by `src/routes/boss-week.mjs`. See docs/BOSS-WEEK.md.

## R87 — public reads and screenshots (candidate)
`public/js/realtime-shared.js` batches concurrent public reader network misses via `src/routes/public-snapshot.mjs`; existing consumers and per-resource endpoints remain. `clan-achievements.js` retains unchanged gallery nodes. See `docs/R87-PUBLIC-SNAPSHOT.md` for contract and rollback.
