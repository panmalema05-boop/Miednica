# Clan coffer

Owner: public/js/clan-coffer.js and public/css/clan-coffer.css. Root #clanCoffer; trigger #clanCofferTrigger; value #clanCofferValue. Private amount, animation lock and timeout. Initialization guarded by data-initialized. GET /api/clan-coffer returns amount; invalid or negative amounts become zero. Fetch failure sets data-load-error and enables trigger. Clicking displays formatted GP for 3000 ms, updates aria-expanded and prevents concurrent animation. Writes belong to chat /kufer and Worker authorization, not this module. No shared global API.

## Open UI verification issue
Browser run 49632556456: desktop trigger not visible; mobile pointer intercepted by GE row, header and tbowOverlay. The fixture test now exercises the handler programmatically, not real pointer accessibility. This is not a fix for the layout issue. Reproduce against baseline and live layout before changing CSS; keep manual pointer verification open.

## Retirement decision (2026-12-15)
Repository owner confirms coffer is intentionally disabled and may be removed eventually. Desktop invisibility is expected; mobile interception is not a reason to restore it. Remove coffer from active UI regression requirements. Plan retirement separately: inventory markup, scripts, CSS, /kufer command, API and database dependencies; preserve stored data and do not drop tables without explicit approval. WOM fallback test remains active.

Frontend retirement step: removed coffer section and CSS/JS links from index.html, and removed root from shell test. Source assets, chat command, API and database retained for now; no schema changes. The page no longer initializes the coffer or requests its amount on load.

Retirement: removed /kufer and /api/clan-coffer together. Existing D1 table and data are retained; no DROP or DELETE migration. Unreferenced CSS/JS retained pending repository-wide reference audit.

## Frontend retirement completed
Removed unloaded legacy JS and CSS after checking all remaining public JS and HTML entrypoints for coffer references. Historical database data is untouched. External direct asset consumers were not audited. Backup retains the original files.
