# Wise Old Man modules

Activity: public/js/wom-activity.js, root #clanActivityList, public/css/wom-activity.css. Direct WOM group 14406 activity endpoint then /api/wom/activity fallback. Renders up to five records, escapes text, refreshes every 60000 ms. Empty and error states distinct. Rank mapping is private and duplicated with roster; do not unify without tests.

Leaderboard: public/js/wom-leaderboard.js, root #osrsWomRow, child IDs wom-name-0..2 and wom-xp-0..2. Public lexical global OSRS_WOM_LEADERBOARD.init; depends on OSRS_CORE.fetchWithTimeout and stripPolishDiacritics. Direct weekly overall XP API, then JSON proxies, then HTML fallback, finally placeholders. Preserve order and XP formatting. Duck overlay is separate visual behavior. No production requests in browser fixtures.

Name changes: public/js/wom-name-changes.js owns #clanNameChangesPanel and its #clanNameChangesList. Worker endpoint first, direct WOM fallback, accepts array or nameChanges/data/results arrays. Refresh every 60s. Initialization guard prevents duplicate timers and fetches; DOM query scoped to panel. No change to rendering or cadence.

Activity initialization is now guarded on its list root, preventing duplicate polling when the script is loaded twice.
