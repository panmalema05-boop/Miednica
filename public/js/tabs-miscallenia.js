/* ==========================================================================
 * TAB MODULE: MISCELLANIA — Miscellania kingdom management reference.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.miscallenia.
 * DOM scope: its panel root (#panel-miscallenia) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.miscallenia = OSRS_CORE.safeModule('miscallenia', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-miscallenia');

            function extractBest(rows) {
                if (!rows || rows.length === 0) return null;

                let activityCol = -1;
                let incomeCol = -1;
                let startRow = 0;

                for (let r = 0; r < Math.min(rows.length, 25); r++) {
                    const row = rows[r];
                    const actIdx = row.findIndex(c => /^activity$/i.test(String(c || '').trim()));
                    if (actIdx !== -1) {
                        activityCol = actIdx;
                        for (let c = actIdx + 1; c < row.length; c++) {
                            if (/income|profit|daily|gp/i.test(String(row[c] || '').trim())) {
                                incomeCol = c;
                                break;
                            }
                        }
                        if (incomeCol === -1) incomeCol = actIdx + 1;
                        startRow = r + 1;
                        break;
                    }
                }

                const entries = [];
                if (activityCol !== -1) {
                    for (let r = startRow; r < rows.length; r++) {
                        const row = rows[r];
                        const name = String(row[activityCol] || '').trim();
                        if (!name) continue;
                        if (/max\s*daily\s*income|total|coffer|approval|activity/i.test(name)) break;

                        const rawIncome = String(row[incomeCol] || '').trim();
                        const val = OSRS_CORE.parseNumericValue(rawIncome);
                        if (!isNaN(val)) {
                            entries.push({ name, val, formatted: rawIncome });
                        }
                    }
                }

                if (entries.length > 0) {
                    entries.sort((a, b) => b.val - a.val);
                    return { first: entries[0], second: entries[1] || null };
                }
                return null;
            }

            async function load(manual = false) {
                const actEl = dom.byId('miscalleniaBestActivity');
                const incEl = dom.byId('miscalleniaBestIncome');
                const secActEl = dom.byId('miscalleniaSecondActivity');
                const secIncEl = dom.byId('miscalleniaSecondIncome');
                try {
                    let result = null;
                    const candidateNames = ['Miscellania', 'Miscellania ', 'Miscallenia', 'Miscalenia'];
                    for (const name of candidateNames) {
                        try {
                            const rows = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                            result = extractBest(rows);
                            if (result) break;
                        } catch (e) {}
                    }

                    if (!result) {
                        const catalog = await OSRS_CORE.getSheetGidCatalog();
                        const miscTab = catalog.find(t => t.name.includes('misc'));
                        const candidateGids = miscTab ? [miscTab.gid] : catalog.map(t => t.gid);
                        for (const gid of candidateGids) {
                            try {
                                const rows = await OSRS_CORE.fetchGoogleSheetCsv('Miscellania', gid, manual);
                                result = extractBest(rows);
                                if (result) break;
                            } catch (e) {}
                        }
                    }

                    if (result && result.first) {
                        if (actEl) actEl.textContent = OSRS_CORE.stripPolishDiacritics(result.first.name);
                        if (incEl) incEl.textContent = `${OSRS_CORE.stripPolishDiacritics(result.first.formatted)} gp`;

                        if (result.second) {
                            if (secActEl) secActEl.textContent = OSRS_CORE.stripPolishDiacritics(result.second.name);
                            if (secIncEl) secIncEl.textContent = `${OSRS_CORE.stripPolishDiacritics(result.second.formatted)} gp`;
                        } else {
                            if (secActEl) secActEl.textContent = '-';
                            if (secIncEl) secIncEl.textContent = '-';
                        }
                    } else {
                        if (actEl) actEl.textContent = 'Nie znaleziono danych Activity';
                        if (incEl) incEl.textContent = 'Sprawdz zakladke Miscellania w arkuszu';
                        if (secActEl) secActEl.textContent = '-';
                        if (secIncEl) secIncEl.textContent = '-';
                    }
                    if (manual) OSRS_CORE.showToast('Odswiezono dane Miscellania!');
                } catch (err) {
                    if (actEl) actEl.textContent = 'Blad polaczenia z arkuszem';
                    if (incEl) incEl.textContent = 'Sprobuj odswiezyc';
                    if (secActEl) secActEl.textContent = '-';
                    if (secIncEl) secIncEl.textContent = '-';
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true)
            };
        })());
