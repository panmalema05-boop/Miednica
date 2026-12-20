/* ==========================================================================
 * TAB MODULE: CRAFTING — Crafting reference and calculator tables.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.crafting.
 * DOM scope: its panel root (#panel-crafting) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.crafting = OSRS_CORE.safeModule('crafting', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-crafting');
            let sectionsData = [];

            const SECTION_SPECS = Object.freeze([
                {
                    key: 'battlestaves',
                    title: 'Battlestaves',
                    headerRegex: /^battlestaves$/i,
                    itemRegex: /^(water|earth|fire|air)$/i,
                    defaultHeaders: ['LVL', 'Battlestaves', 'XP', 'Profit (Sell)', 'Profit (Alch)', 'XP/Hr', 'Profit/Hr', 'GP/XP']
                },
                {
                    key: 'gems',
                    title: 'Gems',
                    headerRegex: /^gems$/i,
                    itemRegex: /^(sapphire|emerald|ruby|diamond|dragonstone)$/i,
                    defaultHeaders: ['LVL', 'Gems', 'XP', 'Profit', 'XP/Hr', 'Profit/Hr', 'GP/XP']
                },
                {
                    key: 'dragonhide',
                    title: 'Dragonhide',
                    headerRegex: /^dragonhide$/i,
                    itemRegex: /^(green|blue|red|black)\s*body$/i,
                    defaultHeaders: ['LVL', 'Dragonhide', 'XP', 'Profit (Sell)', 'Profit (Alch)', 'XP/Hr', 'Profit/Hr', 'GP/XP']
                },
                {
                    key: 'glassblowing',
                    title: 'Glass Blowing',
                    headerRegex: /^glass\s*blowing/i,
                    itemRegex: /^(unpow\.?\s*orb|lantern\s*lens|light\s*orb)$/i,
                    defaultHeaders: ['LVL', 'Glass Blowing', 'XP', 'Profit', 'XP/Hr', 'Profit/Hr', 'GP/XP']
                },
                {
                    key: 'amethyst',
                    title: 'Amethyst',
                    headerRegex: /^amethyst$/i,
                    itemRegex: /^(15\s*bolt\s*tips|15\s*arrowtips|5\s*jav\s*heads|8\s*dart\s*tips)$/i,
                    defaultHeaders: ['LVL', 'Amethyst', 'XP', 'Profit', 'XP/Hr', 'Profit/Hr', 'GP/XP']
                },
                {
                    key: 'birdhouses',
                    title: 'Bird Houses',
                    headerRegex: /^bird\s*houses?$/i,
                    itemRegex: /^(regular|oak|willow|teak|maple|mahogany|yew|magic|redwood)$/i,
                    defaultHeaders: ['LVL', 'Bird Houses', 'XP', 'Profit', 'XP/Hr', 'Profit/Hr', 'GP/XP']
                }
            ]);

            function renderSections() {
                const container = dom.byId('craftingSeparatedContainer');
                if (!container) return;

                const q = (dom.byId('craftingSheetSearch')?.value || '').toLowerCase().trim();
                container.innerHTML = '';

                sectionsData.forEach((sec, idx) => {
                    const filteredRows = q
                        ? sec.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q)))
                        : sec.rows;

                    if (filteredRows.length === 0 && q) return;

                    const box = document.createElement('div');
                    box.className = 'prayer-sheet-section';
                    const theadId = `craftingThead_${idx}`;
                    const tbodyId = `craftingTbody_${idx}`;

                    box.innerHTML = `
                        <div class="prayer-sheet-header">
                            <div class="prayer-sheet-title osrs-text">
                                <span>${OSRS_CORE.escapeHtml(sec.title)}</span>
                            </div>
                        </div>
                        <div class="prayer-table-wrapper">
                            <table class="osrs-data-table">
                                <thead id="${theadId}"></thead>
                                <tbody id="${tbodyId}"></tbody>
                            </table>
                        </div>
                    `;
                    container.appendChild(box);

                    OSRS_CORE.renderInteractiveOsrsTable(theadId, tbodyId, sec.headers, filteredRows, sec.sortState, dom);
                });

                if (container.children.length === 0) {
                    container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: var(--osrs-orange); font-family: var(--font-ui); font-size: 0.82rem;">Brak pasujacych danych w zakladce Crafting.</div>`;
                }
            }

            function parseCraftingSheet(rows) {
                const results = [];

                SECTION_SPECS.forEach(spec => {
                    let headerRowIdx = -1;
                    let levelColIdx = -1;
                    let nameColIdx = -1;

                    for (let r = 0; r < rows.length; r++) {
                        const row = rows[r];
                        for (let c = 0; c < row.length; c++) {
                            const rawCell = String(row[c] || '').replace(/\s+/g, ' ').trim();
                            const strippedCell = rawCell.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
                            if (spec.headerRegex.test(rawCell) || spec.headerRegex.test(strippedCell)) {
                                for (let lc = c + 1; lc <= Math.min(row.length - 1, c + 5); lc++) {
                                    const hCell = String(row[lc] || '').trim();
                                    if (/^(level|lvl)$/i.test(hCell)) {
                                        headerRowIdx = r;
                                        nameColIdx = c;
                                        levelColIdx = lc;
                                        break;
                                    }
                                }
                                if (headerRowIdx === -1 && r + 1 < rows.length) {
                                    const nextRow = rows[r + 1];
                                    for (let lc = c + 1; lc <= Math.min(nextRow.length - 1, c + 5); lc++) {
                                        if (/^(level|lvl)$/i.test(String(nextRow[lc] || '').trim())) {
                                            headerRowIdx = r + 1;
                                            nameColIdx = c;
                                            levelColIdx = lc;
                                            break;
                                        }
                                    }
                                }
                                if (headerRowIdx === -1 && r + 1 < rows.length) {
                                    const nextRow = rows[r + 1];
                                    const candName = String(nextRow[c] || '').replace(/\s+/g, ' ').trim();
                                    if (spec.itemRegex.test(candName)) {
                                        headerRowIdx = r;
                                        nameColIdx = c;
                                        levelColIdx = c + 1;
                                    }
                                }
                            }
                            if (headerRowIdx !== -1) break;
                        }
                        if (headerRowIdx !== -1) break;
                    }

                    if (headerRowIdx === -1) {
                        for (let r = 1; r < rows.length; r++) {
                            const row = rows[r];
                            for (let c = 0; c < row.length; c++) {
                                const candName = String(row[c] || '').replace(/\s+/g, ' ').trim();
                                if (spec.itemRegex.test(candName)) {
                                    for (let up = 1; up <= 2 && r - up >= 0; up++) {
                                        const upRow = rows[r - up];
                                        for (let lc = c + 1; lc <= Math.min(upRow.length - 1, c + 4); lc++) {
                                            if (/^(level|lvl)$/i.test(String(upRow[lc] || '').trim())) {
                                                headerRowIdx = r - up;
                                                nameColIdx = c;
                                                levelColIdx = lc;
                                                break;
                                            }
                                        }
                                        if (headerRowIdx !== -1) break;
                                    }
                                    if (headerRowIdx === -1) {
                                        headerRowIdx = r - 1;
                                        nameColIdx = c;
                                        levelColIdx = c + 1;
                                    }
                                    break;
                                }
                            }
                            if (headerRowIdx !== -1) break;
                        }
                    }

                    const parsedRows = [];
                    let resolvedHeaders = [...spec.defaultHeaders];

                    if (headerRowIdx !== -1 && levelColIdx !== -1) {
                        const headerRow = rows[headerRowIdx] || [];
                        const keepCols = [levelColIdx, nameColIdx];
                        const dynamicHeaders = ['LVL', spec.title];

                        for (let c = levelColIdx + 1; c < headerRow.length; c++) {
                            const hText = String(headerRow[c] || '').replace(/\s+/g, ' ').trim();
                            if (!hText) continue;
                            if (/^(required|hours|total\s*cost|opp\.?\s*cost)$/i.test(hText)) break;
                            keepCols.push(c);
                            dynamicHeaders.push(hText);
                        }

                        if (dynamicHeaders.length >= 6) {
                            resolvedHeaders = dynamicHeaders;
                        } else {
                            keepCols.length = 2;
                            for (let offset = 1; offset < spec.defaultHeaders.length - 1; offset++) {
                                keepCols.push(levelColIdx + offset);
                            }
                            resolvedHeaders = ['LVL', spec.title, ...spec.defaultHeaders.slice(2)];
                        }

                        let emptyStreak = 0;
                        for (let r = headerRowIdx + 1; r < rows.length; r++) {
                            const row = rows[r];
                            if (!row) continue;

                            let itemName = String(row[nameColIdx] || '').replace(/\s+/g, ' ').trim();
                            if (!itemName) {
                                for (let c = Math.max(0, levelColIdx - 3); c < levelColIdx; c++) {
                                    const candidate = String(row[c] || '').replace(/\s+/g, ' ').trim();
                                    if (candidate) {
                                        itemName = candidate;
                                        break;
                                    }
                                }
                            }

                            if (!itemName) {
                                emptyStreak++;
                                if (parsedRows.length > 0 && emptyStreak >= 2) break;
                                continue;
                            }
                            emptyStreak = 0;

                            const cleanItemName = itemName.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
                            if (/^(battlestaves|gems|dragonhide|glass\s*blowing|amethyst|bird\s*houses?|level|target|starting|current|difference)$/i.test(cleanItemName)) {
                                break;
                            }

                            const lvlVal = String(row[levelColIdx] || '').trim();
                            if (!OSRS_CORE.isNumericLike(lvlVal)) {
                                if (parsedRows.length > 0) break;
                                continue;
                            }

                            const extracted = keepCols.map((colIdx, idx) => {
                                if (idx === 0) return lvlVal;
                                if (idx === 1) return itemName;
                                return String(row[colIdx] || '').trim();
                            });

                            if (extracted.slice(2).some(v => v && v !== '-')) {
                                parsedRows.push(extracted);
                            }
                        }
                    }

                    results.push({
                        title: spec.title,
                        headers: resolvedHeaders,
                        rows: parsedRows,
                        sortState: {
                            sortCol: -1,
                            sortAsc: true,
                            render() { renderSections(); }
                        }
                    });
                });

                return results;
            }

            async function load(manual = false) {
                const container = dom.byId('craftingSeparatedContainer');
                if (container && sectionsData.length === 0) {
                    container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: var(--osrs-orange); font-family: var(--font-ui); font-size: 0.82rem;">Ladowanie danych z arkusza Crafting...</div>`;
                }

                try {
                    let rows = null;
                    const craftingGid = await OSRS_CORE.discoverSheetGidByName(['crafting']);
                    if (craftingGid) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Crafting', craftingGid, manual);
                            if (res && res.length > 3) rows = res;
                        } catch (e) {}
                    }

                    if (!rows) {
                        for (const name of ['Crafting', 'Crafting ']) {
                            try {
                                const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                                if (res && res.length > 3) {
                                    rows = res;
                                    break;
                                }
                            } catch (e) {}
                        }
                    }

                    if (!rows) throw new Error('Nie znaleziono arkusza Crafting');

                    sectionsData = parseCraftingSheet(rows);
                    renderSections();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Crafting!');
                } catch (err) {
                    if (container) {
                        container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: #ff6666; font-family: var(--font-ui); font-size: 0.82rem;">Blad pobierania arkusza Crafting. Kliknij Odswiez lub otworz Arkusz.</div>`;
                    }
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filter: () => renderSections()
            };
        })());
