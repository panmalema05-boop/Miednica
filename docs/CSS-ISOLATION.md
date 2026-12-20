# CSS isolation plan

Baseline source: 5d42b90. Static checks passed in Actions run 49628121695; no visual baseline yet.

## Observed overlap in site.css
- Lines 2509–2519: clan roster ticker and animation; candidate for first extraction.
- Lines 2522–2629 approximately: classic chat appearance; later chat overrides at 2664–2698 and 2758–2764. Preserve order and specificity relative to chat.css.
- Around 2630–2662: legacy radio dock rules; radio.css loads near the end of index.html. Do not remove earlier rules merely because later rules exist.
- Around 2701–2719: toast appearance.
- Around 2722: deliberately hidden header actors.
- Around 2725–2755: repeated WOM duck rules and edit overlay; later rules override earlier positions. Preserve animation and mobile behavior.

## Extraction policy
First capture desktop/mobile screenshots and computed styles on a preview. Extract one contiguous, scoped rule block at a time, retaining its original cascade position (e.g. split the parent stylesheet into ordered pieces with a verified build or ordered links). Do not add @layer, increase selector specificity, consolidate duplicate rules or change declarations in the same commit. Check all consumers of site.css, including secondary pages. Verify network asset loading and reduced-motion behavior. No production deployment until reviewed.

## Static inventory

- public/css/site.css: 2764 lines; 31 !important tokens (lexical count).

- public/css/chat.css: 107 lines; 4 !important tokens (lexical count).

- public/css/radio.css: 927 lines; 220 !important tokens (lexical count).

- public/css/osrs-skin.css: 173 lines; 11 !important tokens (lexical count).

- public/css/responsive-scale.css: 216 lines; 18 !important tokens (lexical count).

### Stylesheet link order in index.html

