# CSS extractions

## Clan roster ticker
Split site.css into three contiguous files in original order: site.css, clan-roster.css, site-legacy-tail.css. Concatenation is byte-for-byte identical to original source text. All remain in the same directory, preserving relative URLs. Only index.html references site.css among the three HTML pages. No declarations or selectors changed. Keep the three links adjacent and ordered until further extraction. Browser tests and visual review remain necessary.

## Toast appearance
Extracted contiguous toast override block into toast.css; following rules remain in site-legacy-effects.css. Original CSS text and link cascade order preserved. Earlier toast rules remain untouched. No selector or declaration changes.

## Header actors, WOM ducks, final chat overrides
Split legacy effects into header-actors-override.css, wom-ducks.css and chat-final-overrides.css in the original order. No rules removed or consolidated; concatenation equals the previous stylesheet. Earlier styles remain untouched.

## Chat and radio legacy overrides
Split site-legacy-tail.css into chat-classic-overrides.css, radio-legacy.css and chat-compact-overrides.css in original order. Concatenation equals previous source. No declarations changed. Existing chat.css and radio.css remain untouched; consolidation requires computed-style and visual tests.

## Seasonal popup styles
Extracted the contiguous final popup section of site.css into seasonal-popups.css, immediately after site.css in index.html. Exact concatenation verified; selectors, media queries, animations and order unchanged. Includes elf, popup stack, Twisted Bow overlay and newspaper styles.

## Chat shell and seasonal header
Extracted the contiguous chatbox section into chat-shell.css and remaining header styles into header-seasonal.css. Both links immediately follow site.css, before seasonal-popups.css. Exact concatenation verified; no CSS rules or cascade order changed.

## Workspace, news and calculator tables
Split the contiguous workspace, news and calculator sections of site.css into workspace-tabs.css, news-board.css and calculator-tables.css. Exact concatenation verified; original link cascade retained. No selector or declaration changes.

## Background, braziers, header actors, WOM and GE
Extracted six contiguous sections from site.css, preserving exact concatenation and link order: world-background-layout.css, braziers.css, header-actors.css, wom-podium.css, header-divider.css, ge-layout.css. Section names describe primary ownership, not strict selector isolation; shared layout rules remain unchanged pending audit.
