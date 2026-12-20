# HTML ownership map

The deployed entrypoint remains public/index.html. Do not fetch HTML fragments at runtime or reorder scripts merely to shorten this file. IDs, nesting and execution order are compatibility contracts.

| Section / root | JavaScript owner | CSS owner |
| --- | --- | --- |
| Header and canvas | site.js, background-effects.js, header-actors.js, braziers.js | world-background-layout.css, header-actors.css, braziers.css, header-seasonal.css |
| clanActivityPanel / clanNameChangesPanel | wom-activity.js, wom-name-changes.js | wom-activity.css |
| WOM podium | wom-leaderboard.js | wom-podium.css, wom-ducks.css |
| GE row | ge-widgets.js | ge-layout.css |
| clan-roster-ticker | clan-roster.js | clan-roster.css |
| panel-news / clanAchievements | tabs-news.js, clan-achievements.js | news-board.css, clan-achievements.css |
| panel-* calculators | corresponding tabs-*.js | calculator-tables.css |
| Workspace navigation | tabs.js, tabs-finalize.js, tabs-ui.js | workspace-tabs.css |
| osrsChat | chat.js, chat-commands.js | chat-shell.css, chat.css and chat override files |
| Seasonal popups | seasonal-popups.js, tbow-popup.js | seasonal-popups.css |
| mennicaRadioDock | radio.js and radio-* helpers | radio.css, radio-legacy.css |
| Discord event board | discord-event-board.js | discord-event-board.css |

Shared styles: site.css, osrs-skin.css and responsive-scale.css. Ownership is primary, not proof of selector isolation.

## Execution contracts
- Preserve the existing stylesheet cascade, including late radio.css.
- Load clan-ranks.js before nickname consumers (including deferred boss-week.js); load clan-ranks.css on the main and Boss Week admin pages.
- Load tabs.js before individual tab modules, tabs-finalize.js before tabs-ui.js.
- Load chat-commands.js before chat.js.
- Load radio helpers before radio.js; retain deferred YouTube API.
- Keep existing deferred scripts deferred.
- Use tests/static-checks.mjs and browser smoke checks after edits.
- See docs/MODULES.md, docs/CONTRACTS.md and docs/CSS-EXTRACTIONS.md for cross-module contracts.
