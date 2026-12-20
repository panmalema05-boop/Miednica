/* ==========================================================================
 * TAB MODULE: HERBY — Grimy and clean herb reference tables.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.herby.
 * DOM scope: its panel root (#panel-herby) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.herby = OSRS_CORE.safeModule('herby', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-herby');
            const grimyState = {
                headers: [],
                rows: [],
                sortCol: -1,
                sortAsc: true,
                render() {
                    const q = (dom.byId('grimyHerbsSearch')?.value || '').toLowerCase().trim();
                    const filtered = q ? this.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q))) : this.rows;
                    renderGroupedTable('grimyHerbsThead', 'grimyHerbsTbody', 'Grimy Herb', this.headers, filtered, this);
                }
            };

            const cleanState = {
                headers: [],
                rows: [],
                sortCol: -1,
                sortAsc: true,
                render() {
                    const q = (dom.byId('cleanHerbsSearch')?.value || '').toLowerCase().trim();
                    const filtered = q ? this.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q))) : this.rows;
                    renderGroupedTable('cleanHerbsThead', 'cleanHerbsTbody', 'Clean Herbs', this.headers, filtered, this);
                }
            };

            function renderGroupedTable(theadId, tbodyId, herbColLabel, subHeaders, rows, stateObj) {
                const thead = dom.byId(theadId);
                const tbody = dom.byId(tbodyId);
                if (!thead || !tbody) return;

                const defaultSubHeaders = ['Herb', 'Seed', '8 Seeds', '52', '56', '60', '64', '68', '72', '76', '6', '7', '8', '9', '10'];
                const resolvedSubHeaders = defaultSubHeaders.map((defLabel, i) => {
                    const candidate = subHeaders && subHeaders[i] !== undefined ? String(subHeaders[i]).trim() : '';
                    return candidate || defLabel;
                });

                const HERB_FARMING_LEVELS = {
                    'guam leaf': '9',
                    'marrentill': '14',
                    'tarromin': '19',
                    'harralander': '26',
                    'ranarr weed': '32',
                    'toadflax': '38',
                    'irit leaf': '44',
                    'avantoe': '50',
                    'kwuarm': '56',
                    'snapdragon': '62',
                    'cadantine': '67',
                    'lantadyme': '73',
                    'dwarf weed': '79',
                    'torstol': '85'
                };

                const headers = ['LVL', herbColLabel, ...resolvedSubHeaders];

                thead.innerHTML = `
                    <tr>
                        <th rowspan="2" data-col-idx="0" style="vertical-align: middle; text-align: center;">LVL${stateObj.sortCol === 0 ? (stateObj.sortAsc ? ' ▲' : ' ▼') : ''}</th>
                        <th rowspan="2" data-col-idx="1" class="osrs-col-divider" style="vertical-align: middle;">${OSRS_CORE.escapeHtml(herbColLabel)}${stateObj.sortCol === 1 ? (stateObj.sortAsc ? ' ▲' : ' ▼') : ''}</th>
                        <th colspan="3" class="osrs-th-group osrs-col-divider" style="cursor: default;">Price</th>
                        <th colspan="7" class="osrs-th-group osrs-col-divider" style="cursor: default;">Per Run Profit (8 Patches)</th>
                        <th colspan="5" class="osrs-th-group" style="cursor: default;">Per Seed Profit</th>
                    </tr>
                    <tr>
                        ${headers.slice(2).map((h, i) => {
                            const colIdx = i + 2;
                            const arrow = stateObj.sortCol === colIdx ? (stateObj.sortAsc ? ' ▲' : ' ▼') : '';
                            const divider = (colIdx === 4 || colIdx === 11) ? ' class="osrs-col-divider"' : '';
                            return `<th data-col-idx="${colIdx}"${divider} style="min-width: 34px; text-align: center;">${OSRS_CORE.escapeHtml(OSRS_CORE.stripPolishDiacritics(String(h)))}${arrow}</th>`;
                        }).join('')}
                    </tr>
                `;

                thead.querySelectorAll('th[data-col-idx]').forEach(th => {
                    th.addEventListener('click', () => {
                        const colIdx = Number(th.getAttribute('data-col-idx'));
                        if (stateObj.sortCol === colIdx) {
                            stateObj.sortAsc = !stateObj.sortAsc;
                        } else {
                            stateObj.sortCol = colIdx;
                            stateObj.sortAsc = true;
                        }
                        stateObj.render();
                    });
                });

                let displayRows = rows.map(r => {
                    const base = Array.isArray(r) ? r.slice() : [];
                    const herbNameLower = String(base[0] || '').toLowerCase();
                    const matchedKey = Object.keys(HERB_FARMING_LEVELS).find(k => herbNameLower.includes(k));
                    const lvlVal = matchedKey ? HERB_FARMING_LEVELS[matchedKey] : '';
                    return [lvlVal, ...base];
                });

                if (typeof stateObj.sortCol === 'number' && stateObj.sortCol >= 0) {
                    const col = stateObj.sortCol;
                    const asc = stateObj.sortAsc ? 1 : -1;
                    displayRows.sort((a, b) => {
                        const va = a[col] || '';
                        const vb = b[col] || '';
                        const na = OSRS_CORE.parseNumericValue(va);
                        const nb = OSRS_CORE.parseNumericValue(vb);
                        if (!isNaN(na) && !isNaN(nb)) {
                            return (na - nb) * asc;
                        }
                        return String(va).localeCompare(String(vb)) * asc;
                    });
                }

                if (displayRows.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="17" style="text-align:center; color: var(--osrs-orange); padding: 12px;">Brak pasujacych wierszy.</td></tr>`;
                    return;
                }

                const maxPerCol = {};
                for (let col = 5; col <= 11; col++) {
                    let maxVal = -Infinity;
                    displayRows.forEach(r => {
                        const num = OSRS_CORE.parseNumericValue(r[col]);
                        if (!isNaN(num) && num > maxVal) {
                            maxVal = num;
                        }
                    });
                    if (maxVal > -Infinity) {
                        maxPerCol[col] = maxVal;
                    }
                }

                tbody.innerHTML = displayRows.map(r => {
                    const cells = Array.from({ length: 17 }, (_, idx) => {
                        const raw = r[idx] !== undefined ? String(r[idx]) : '';
                        const clean = OSRS_CORE.stripPolishDiacritics(raw);
                        const dividerClass = (idx === 1 || idx === 4 || idx === 11) ? ' osrs-col-divider' : '';
                        if (idx === 0) {
                            return `<td class="osrs-cell-num" style="text-align: center; color: var(--osrs-cyan) !important;">${OSRS_CORE.escapeHtml(clean)}</td>`;
                        }
                        if (idx === 1) {
                            return `<td class="osrs-cell-highlight${dividerClass}">${OSRS_CORE.escapeHtml(clean)}</td>`;
                        }
                        if (OSRS_CORE.isNumericLike(clean)) {
                            const numVal = OSRS_CORE.parseNumericValue(clean);
                            const isTopProfit = (idx >= 5 && idx <= 11 && maxPerCol[idx] !== undefined && numVal === maxPerCol[idx]);
                            const topClass = isTopProfit ? ' osrs-cell-top-profit' : '';
                            const negStyle = (!isTopProfit && numVal < 0) ? ' style="color: #ff4d4d !important;"' : '';
                            return `<td class="osrs-cell-num${topClass}${dividerClass}"${negStyle}>${OSRS_CORE.escapeHtml(clean)}</td>`;
                        }
                        return `<td class="${dividerClass.trim()}">${OSRS_CORE.escapeHtml(clean)}</td>`;
                    }).join('');
                    return `<tr>${cells}</tr>`;
                }).join('');
            }

            async function load(manual = false) {
                const grimyBody = dom.byId('grimyHerbsTbody');
                if (grimyBody && grimyState.rows.length === 0) {
                    grimyBody.innerHTML = `<tr><td colspan="17" style="padding:10px; color: var(--osrs-orange);">Ladowanie danych z arkusza Farming Herbs...</td></tr>`;
                }
                try {
                    const sheetCandidates = ['Farming Herbs', 'Farming Herbs ', 'Farming herbs'];
                    let rows = null;
                    for (const name of sheetCandidates) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                            if (res && res.length > 3 && res.some(r => r.some(c => /grimy|guam|ranarr|torstol/i.test(c))) && !res.some(r => r.some(c => /^potion$/i.test(String(c || '').trim())))) {
                                rows = res;
                                break;
                            }
                        } catch (e) {}
                    }

                    if (!rows) {
                        const farmingHerbsGid = await OSRS_CORE.discoverSheetGidByName(['farming herb']);
                        if (farmingHerbsGid) {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Farming Herbs', farmingHerbsGid, manual);
                            if (res && res.length > 3) rows = res;
                        }
                    }

                    if (!rows) throw new Error('Nie znaleziono arkusza Farming Herbs');

                    const herbNamesOrder = [
                        'guam leaf', 'marrentill', 'tarromin', 'harralander', 'ranarr weed',
                        'toadflax', 'irit leaf', 'avantoe', 'kwuarm', 'snapdragon',
                        'cadantine', 'lantadyme', 'dwarf weed', 'torstol'
                    ];

                    let subHeaderIdx = rows.findIndex(r =>
                        r.some(c => /^herb$/i.test(String(c || '').trim())) &&
                        r.some(c => /^seed$/i.test(String(c || '').trim()))
                    );
                    if (subHeaderIdx === -1) {
                        subHeaderIdx = rows.findIndex(r => r.some(c => /8\s*seeds/i.test(String(c || '').trim())));
                    }

                    const subRow = subHeaderIdx !== -1 ? rows[subHeaderIdx] : [];
                    const blockStarts = [];
                    for (let c = 0; c < subRow.length; c++) {
                        if (/^herb$/i.test(String(subRow[c] || '').trim()) && c > 0) {
                            blockStarts.push(c - 1);
                        }
                    }
                    if (blockStarts.length === 0) blockStarts.push(0);

                    const extract16ColSection = (startRowIdx, startCol) => {
                        const out = [];
                        const seen = new Set();
                        const subRowRef = subHeaderIdx !== -1 ? rows[subHeaderIdx] : [];
                        const firstRunCol = (() => {
                            for (let offset = 4; offset <= 7; offset++) {
                                if (/^52$/.test(String(subRowRef[startCol + offset] || '').trim())) {
                                    return offset;
                                }
                            }
                            return 5;
                        })();
                        const firstSeedCol = (() => {
                            for (let offset = firstRunCol + 6; offset <= firstRunCol + 9; offset++) {
                                if (/^6$/.test(String(subRowRef[startCol + offset] || '').trim())) {
                                    return offset;
                                }
                            }
                            return firstRunCol + 7;
                        })();

                        const colOffsets = [
                            0, 1, 2, 3,
                            firstRunCol, firstRunCol + 1, firstRunCol + 2, firstRunCol + 3, firstRunCol + 4, firstRunCol + 5, firstRunCol + 6,
                            firstSeedCol, firstSeedCol + 1, firstSeedCol + 2, firstSeedCol + 3, firstSeedCol + 4
                        ];

                        for (let r = startRowIdx; r < rows.length; r++) {
                            const row = rows[r];
                            const name = String(row[startCol] || '').trim();
                            if (!name) continue;
                            const lower = name.toLowerCase();
                            const matchedHerb = herbNamesOrder.find(h => lower === h || lower.includes(h));
                            if (!matchedHerb || seen.has(matchedHerb)) continue;

                            const slice = colOffsets.map(off => String(row[startCol + off] || '').trim());
                            if (slice.slice(1).some(v => v && v !== '-')) {
                                seen.add(matchedHerb);
                                out.push(slice);
                            }
                            if (matchedHerb === 'torstol') break;
                        }
                        return out;
                    };

                    const extractSubHeaders = (subRowSource, startCol) => {
                        const firstRunCol = (() => {
                            for (let offset = 4; offset <= 7; offset++) {
                                if (/^52$/.test(String(subRowSource[startCol + offset] || '').trim())) {
                                    return offset;
                                }
                            }
                            return 5;
                        })();
                        const firstSeedCol = (() => {
                            for (let offset = firstRunCol + 6; offset <= firstRunCol + 9; offset++) {
                                if (/^6$/.test(String(subRowSource[startCol + offset] || '').trim())) {
                                    return offset;
                                }
                            }
                            return firstRunCol + 7;
                        })();
                        const offsets = [
                            1, 2, 3,
                            firstRunCol, firstRunCol + 1, firstRunCol + 2, firstRunCol + 3, firstRunCol + 4, firstRunCol + 5, firstRunCol + 6,
                            firstSeedCol, firstSeedCol + 1, firstSeedCol + 2, firstSeedCol + 3, firstSeedCol + 4
                        ];
                        return offsets.map(off => String(subRowSource[startCol + off] || '').trim());
                    };

                    const dataStartRow = subHeaderIdx !== -1 ? subHeaderIdx + 1 : 0;
                    const grimyCol = blockStarts[0];
                    grimyState.headers = extractSubHeaders(subRow, grimyCol);
                    grimyState.rows = extract16ColSection(dataStartRow, grimyCol);

                    if (blockStarts.length >= 2) {
                        const cleanCol = blockStarts[1];
                        cleanState.headers = extractSubHeaders(subRow, cleanCol);
                        cleanState.rows = extract16ColSection(dataStartRow, cleanCol);
                    } else {
                        const secondSubHeaderIdx = rows.findIndex((r, idx) =>
                            idx > dataStartRow + 10 &&
                            r.some(c => /^herb$/i.test(String(c || '').trim())) &&
                            r.some(c => /^seed$/i.test(String(c || '').trim()))
                        );
                        if (secondSubHeaderIdx !== -1) {
                            const subRow2 = rows[secondSubHeaderIdx];
                            const c2 = Math.max(0, subRow2.findIndex(c => /^herb$/i.test(String(c || '').trim())) - 1);
                            cleanState.headers = extractSubHeaders(subRow2, c2);
                            cleanState.rows = extract16ColSection(secondSubHeaderIdx + 1, c2);
                        } else {
                            cleanState.headers = [...grimyState.headers];
                            cleanState.rows = grimyState.rows.map(r => r.slice());
                        }
                    }

                    grimyState.render();
                    cleanState.render();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Farming Herbs!');
                } catch (err) {
                    dom.renderError('grimyHerbsTbody', 17, 'Blad pobierania arkusza Farming Herbs.');
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filterGrimy: () => grimyState.render(),
                filterClean: () => cleanState.render()
            };
        })());
