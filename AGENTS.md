# Mennica — instructions for AI agents and contributors

## Branch policy
The primary working branch is member-rank-news-ticker. main is updated only on explicit owner instruction. Architecture work is staged on refactor/modular-architecture and may be fast-forwarded to member-rank-news-ticker after successful static and browser checks. The owner has authorized these working-branch updates without repeated approval; ask only for decisions that materially change behavior, data or scope. Never force-push or deploy without explicit approval.

## Read before editing
Read public/ARCHITECTURE.md, docs/MODULES.md and docs/REGRESSION.md. Inspect actual source; documentation may lag. Identify the owning module, DOM root, CSS selectors, API consumers, timers and data ownership before editing.

## Non-negotiable constraints
Preserve existing behavior, appearance, responsive layout, API URLs/methods/payloads/statuses, authentication, RuneLite and Discord compatibility. Do not modify production D1 data, secrets, migrations or deployment settings during refactoring. Do not weaken authorization. Do not expose secrets in docs.
Keep changes small and reversible; one module or boundary per commit. Do not combine formatting with behavior changes. Do not move CSS without checking cascade and stylesheet order. Do not rename DOM IDs or globals without checking every consumer. Prefer private state and root-scoped DOM/CSS; communicate through documented contracts. Shared theme and layout changes require cross-module checks.
Do not remove apparently unused code until references and runtime usage are checked. Preserve external plugin contracts.
## Verification
Record baseline and post-change results using docs/REGRESSION.md. Run relevant automated checks and browser tests where available. Report unrun tests explicitly; do not claim success based only on static inspection. Do not merge or deploy unverified changes. Update module documentation with each contract change.

For HTML edits, read docs/HTML-MAP.md and preserve DOM IDs, nesting, stylesheet cascade and script execution order.

## Visual design standard
Before designing or changing any UI, read docs/DESIGN-SYSTEM.md and the owning component's actual CSS. Reuse Mennica's existing palette, typography, textures, rivets, bevels, spacing, scrollbars and interaction patterns. Keep component styles isolated and preserve the 1080p/1440p profiles. Update the design system when the owner approves a new visual convention. Do not introduce an unrelated theme.

## Wspólny system rang klanowych
Przed dodaniem pola nicku gracza przeczytaj docs/modules/clan-roster.md i aktualną sekcję nicków w docs/DESIGN-SYSTEM.md. Używaj window.OSRS_CLAN_RANKS, a nie osobnych map ikon ani fetchowania per nick. Nie rozpoznawaj nicków w dowolnym tekście wiadomości. Nigdy nie używaj publicznej prezentacji rang jako mechanizmu autoryzacji. Plugin raportuje wyłącznie pełny skład i rangi raz po logowaniu; nie dodawaj światów, statusu online ani aktywności. Nie ingeruj w zgłoszenie Plugin Hub bez osobnej zgody.
