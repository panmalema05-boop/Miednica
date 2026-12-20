/* ==========================================================================
 * TAB MODULE: FLETCHING — Fletching reference tables.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.fletching.
 * DOM scope: its panel root (#panel-fletching) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.fletching = OSRS_CORE.safeModule('fletching', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-fletching');
            let sectionsData = [];

            function normalizeFletchCell(val) {
                let s = String(val || '').trim();
                if (!s || s === '-' || s === '—') return s;
                if (/^-?[\d,]+\.$/.test(s)) {
                    s = s.slice(0, -1);
                }
                return s;
            }

            function renderSections() {
                const container = dom.byId('fletchingSeparatedContainer');
                if (!container) return;

                const q = (dom.byId('fletchingSheetSearch')?.value || '').toLowerCase().trim();
                container.innerHTML = '';

                sectionsData.forEach((sec, idx) => {
                    const filteredRows = q
                        ? sec.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q)))
                        : sec.rows;

                    if (filteredRows.length === 0 && q) return;

                    const box = document.createElement('div');
                    box.className = 'prayer-sheet-section';
                    const theadId = `fletchingThead_${idx}`;
                    const tbodyId = `fletchingTbody_${idx}`;

                    box.innerHTML = `
                        <div class="prayer-sheet-header">
                            <div class="prayer-sheet-title osrs-text">
                                <span>${OSRS_CORE.escapeHtml(sec.title)}</span>
                            </div>
                        </div>
                        <div class="prayer-table-wrapper" style="max-height: none; overflow-y: visible;">
                            <table class="osrs-data-table">
                                <thead id="${theadId}"></thead>
                                <tbody id="${tbodyId}"></tbody>
                            </table>
                        </div>
                    `;
                    container.appendChild(box);

                    OSRS_CORE.renderInteractiveOsrsTable(theadId, tbodyId, sec.headers, filteredRows, sec.sortState, dom);

                    if (sec.title === 'Bows') {
                        const tbody = dom.byId(tbodyId);
                        if (tbody) {
                            [4, 5].forEach(colIdx => {
                                let maxVal = -Infinity;
                                const cellPairs = [];
                                Array.from(tbody.querySelectorAll('tr')).forEach(tr => {
                                    const td = tr.children[colIdx];
                                    if (!td) return;
                                    const num = OSRS_CORE.parseNumericValue(td.textContent);
                                    if (!isNaN(num)) {
                                        if (num > maxVal) maxVal = num;
                                        cellPairs.push({ td, num });
                                    }
                                });
                                if (maxVal > -Infinity) {
                                    cellPairs.forEach(({ td, num }) => {
                                        if (num === maxVal) {
                                            td.classList.add('osrs-cell-top-profit');
                                        }
                                    });
                                }
                            });
                        }
                    }
                });

                if (container.children.length === 0) {
                    container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: var(--osrs-orange); font-family: var(--font-ui); font-size: 0.82rem;">Brak pasujacych danych w zakladce Fletching.</div>`;
                }
            }

            function parseBowSection(rows) {
                let headerRowIdx = -1;
                let bowColIdx = -1;
                let levelColIdx = -1;

                for (let r = 0; r < rows.length; r++) {
                    const row = rows[r];
                    const bIdx = row.findIndex(c => /^bow$/i.test(String(c || '').trim()));
                    if (bIdx !== -1) {
                        for (let lc = bIdx + 1; lc <= Math.min(row.length - 1, bIdx + 5); lc++) {
                            if (/^(level|lvl)$/i.test(String(row[lc] || '').trim())) {
                                headerRowIdx = r;
                                bowColIdx = bIdx;
                                levelColIdx = lc;
                                break;
                            }
                        }
                    }
                    if (headerRowIdx !== -1) break;
                }

                if (headerRowIdx === -1 || bowColIdx === -1 || levelColIdx === -1) return null;

                const headerRow = rows[headerRowIdx];
                const findCol = (regex, fallback) => {
                    for (let c = levelColIdx + 1; c < headerRow.length; c++) {
                        if (regex.test(String(headerRow[c] || '').trim())) return c;
                    }
                    return fallback;
                };

                const xpCol = findCol(/^xp$/i, levelColIdx + 1);
                const profitCol = findCol(/^profit$/i, levelColIdx + 2);
                const xpHrCol = findCol(/xp\s*\/\s*(hr|hour)/i, levelColIdx + 3);
                const profitHrCol = findCol(/profit\s*\/\s*(hr|hour)/i, levelColIdx + 4);

                const parsedRows = [];
                let currentWood = '';
                let currentType = '';
                let currentLvl = '';

                for (let r = headerRowIdx + 1; r < rows.length; r++) {
                    const row = rows[r];
                    if (!row || OSRS_CORE.isDescriptiveParagraphRow(row)) continue;

                    const c0 = String(row[bowColIdx] || '').trim();
                    const c1 = (bowColIdx + 1 < levelColIdx) ? String(row[bowColIdx + 1] || '').trim() : '';
                    const c2 = (bowColIdx + 2 < levelColIdx) ? String(row[bowColIdx + 2] || '').trim() : '';

                    if (/^(darts|bolts|arrows|bow|level|target|starting|current|difference)/i.test(c0)) {
                        if (parsedRows.length > 0) break;
                        continue;
                    }

                    if (c0) currentWood = c0;
                    if (c1) currentType = c1;
                    const methodVal = c2 || (levelColIdx - bowColIdx === 2 ? c1 : '');
                    if (!methodVal && !c0 && !c1) {
                        if (parsedRows.length > 0) break;
                        continue;
                    }

                    const rawLvl = String(row[levelColIdx] || '').trim();
                    if (OSRS_CORE.isNumericLike(rawLvl)) {
                        currentLvl = rawLvl;
                    }

                    const xpVal = normalizeFletchCell(row[xpCol]);
                    const profitVal = normalizeFletchCell(row[profitCol]);
                    const xpHrVal = normalizeFletchCell(row[xpHrCol]);
                    const profitHrVal = normalizeFletchCell(row[profitHrCol]);

                    if (!xpVal && !profitVal && !xpHrVal && !profitHrVal) {
                        if (parsedRows.length > 0) break;
                        continue;
                    }

                    const labelParts = [currentWood];
                    if (currentType && currentType !== methodVal) labelParts.push(currentType);
                    if (methodVal) labelParts.push(`(${methodVal})`);

                    parsedRows.push([
                        currentLvl || '-',
                        labelParts.join(' '),
                        xpVal,
                        profitVal,
                        xpHrVal,
                        profitHrVal
                    ]);
                }

                return {
                    title: 'Bows',
                    headers: ['LVL', 'Bow', 'XP', 'Profit', 'XP/Hr', 'Profit/Hr'],
                    rows: parsedRows,
                    sortState: {
                        sortCol: -1,
                        sortAsc: true,
                        render() { renderSections(); }
                    }
                };
            }

            function parseSimpleSection(rows, sectionTitle, headerRegex, itemHintRegex, fallbackHeaders) {
                let headerRowIdx = -1;
                let nameColIdx = -1;
                let levelColIdx = -1;

                for (let r = 0; r < rows.length; r++) {
                    const row = rows[r];
                    for (let c = 0; c < row.length; c++) {
                        const rawCell = String(row[c] || '').replace(/\s+/g, ' ').trim();
                        const cleanCell = rawCell.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
                        if (headerRegex.test(rawCell) || headerRegex.test(cleanCell)) {
                            for (let lc = c + 1; lc <= Math.min(row.length - 1, c + 4); lc++) {
                                if (/^(level|lvl)$/i.test(String(row[lc] || '').trim())) {
                                    headerRowIdx = r;
                                    nameColIdx = c;
                                    levelColIdx = lc;
                                    break;
                                }
                            }
                            if (headerRowIdx === -1 && r + 1 < rows.length) {
                                const nextRow = rows[r + 1];
                                for (let lc = c + 1; lc <= Math.min(nextRow.length - 1, c + 4); lc++) {
                                    if (/^(level|lvl)$/i.test(String(nextRow[lc] || '').trim())) {
                                        headerRowIdx = r + 1;
                                        nameColIdx = c;
                                        levelColIdx = lc;
                                        break;
                                    }
                                }
                            }
                        }
                        if (headerRowIdx !== -1) break;
                    }
                    if (headerRowIdx !== -1) break;
                }

                if (headerRowIdx === -1 && itemHintRegex) {
                    for (let r = 1; r < rows.length; r++) {
                        const row = rows[r];
                        for (let c = 0; c < row.length; c++) {
                            const cand = String(row[c] || '').trim();
                            if (itemHintRegex.test(cand)) {
                                for (let up = 1; up <= 2 && r - up >= 0; up++) {
                                    const upRow = rows[r - up];
                                    for (let lc = c + 1; lc <= Math.min(upRow.length - 1, c + 3); lc++) {
                                        if (/^(level|lvl)$/i.test(String(upRow[lc] || '').trim())) {
                                            headerRowIdx = r - up;
                                            nameColIdx = c;
                                            levelColIdx = lc;
                                            break;
                                        }
                                    }
                                    if (headerRowIdx !== -1) break;
                                }
                            }
                            if (headerRowIdx !== -1) break;
                        }
                        if (headerRowIdx !== -1) break;
                    }
                }

                if (headerRowIdx === -1 || nameColIdx === -1 || levelColIdx === -1) return null;

                const headerRow = rows[headerRowIdx];
                const extraCols = [];
                const extraHeaders = [];

                for (let c = levelColIdx + 1; c < headerRow.length; c++) {
                    const h = String(headerRow[c] || '').replace(/\s+/g, ' ').trim();
                    if (!h) continue;
                    if (/^(bow|darts|bolts|arrows|level|lvl|required|hours|total)/i.test(h)) break;
                    extraCols.push(c);
                    extraHeaders.push(h);
                    if (extraCols.length >= fallbackHeaders.length) break;
                }

                let resolvedExtraHeaders = extraHeaders.length >= fallbackHeaders.length
                    ? extraHeaders.slice(0, fallbackHeaders.length)
                    : fallbackHeaders.slice();

                let resolvedExtraCols = extraCols.slice();
                if (resolvedExtraCols.length < fallbackHeaders.length && headerRowIdx + 1 < rows.length) {
                    const sampleRow = rows[headerRowIdx + 1] || [];
                    const numericColsAfterLvl = [];
                    for (let c = levelColIdx + 1; c < sampleRow.length; c++) {
                        const cellVal = String(sampleRow[c] || '').trim();
                        if (cellVal && OSRS_CORE.isNumericLike(cellVal)) {
                            numericColsAfterLvl.push(c);
                            if (numericColsAfterLvl.length >= fallbackHeaders.length) break;
                        }
                    }
                    if (numericColsAfterLvl.length >= fallbackHeaders.length) {
                        resolvedExtraCols = numericColsAfterLvl;
                    }
                }

                if (resolvedExtraCols.length < fallbackHeaders.length) {
                    resolvedExtraCols = fallbackHeaders.map((_, i) => levelColIdx + 1 + i);
                }

                const parsedRows = [];
                let emptyStreak = 0;
                for (let r = headerRowIdx + 1; r < rows.length; r++) {
                    const row = rows[r];
                    if (!row) continue;

                    const itemName = String(row[nameColIdx] || '').replace(/\s+/g, ' ').trim();
                    const lvlVal = String(row[levelColIdx] || '').trim();

                    if (!itemName && !lvlVal) {
                        emptyStreak++;
                        if (parsedRows.length > 0 && emptyStreak >= 2) break;
                        continue;
                    }
                    emptyStreak = 0;

                    if (!itemName) continue;
                    const cleanItemName = itemName.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
                    if (/^(bow|darts|bolts|arrows|level|lvl|target|starting|current|difference)/i.test(cleanItemName)) {
                        if (parsedRows.length > 0) break;
                        continue;
                    }
                    if (!OSRS_CORE.isNumericLike(lvlVal)) {
                        if (parsedRows.length > 0) break;
                        continue;
                    }

                    const values = resolvedExtraCols.map(c => normalizeFletchCell(row[c]));
                    if (values.some(v => v && v !== '-')) {
                        parsedRows.push([lvlVal, itemName, ...values]);
                    }
                }

                return {
                    title: sectionTitle,
                    headers: ['LVL', sectionTitle, ...resolvedExtraHeaders],
                    rows: parsedRows,
                    sortState: {
                        sortCol: -1,
                        sortAsc: true,
                        render() { renderSections(); }
                    }
                };
            }

            async function load(manual = false) {
                const container = dom.byId('fletchingSeparatedContainer');
                if (container && sectionsData.length === 0) {
                    container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: var(--osrs-orange); font-family: var(--font-ui); font-size: 0.82rem;">Ladowanie danych z arkusza Fletching...</div>`;
                }

                try {
                    let rows = null;
                    const fletchGid = await OSRS_CORE.discoverSheetGidByName(['fletching']);
                    if (fletchGid) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Fletching', fletchGid, manual);
                            if (res && res.length > 3) rows = res;
                        } catch (e) {}
                    }

                    if (!rows) {
                        for (const name of ['Fletching', 'Fletching ']) {
                            try {
                                const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                                if (res && res.length > 3) {
                                    rows = res;
                                    break;
                                }
                            } catch (e) {}
                        }
                    }

                    if (!rows) throw new Error('Nie znaleziono arkusza Fletching');

                    const builtSections = [];
                    const bowSec = parseBowSection(rows);
                    if (bowSec && bowSec.rows.length > 0) builtSections.push(bowSec);

                    const dartsSec = parseSimpleSection(rows, 'Darts', /^darts$/i, null, ['XP/Action', 'XP', 'Profit', 'GP/XP']);
                    if (dartsSec && dartsSec.rows.length > 0) builtSections.push(dartsSec);

                    const boltsSec = parseSimpleSection(rows, 'Bolts', /^bolts$/i, /^broad$/i, ['XP/Action', 'XP', 'Profit', 'GP/XP']);
                    if (boltsSec && boltsSec.rows.length > 0) builtSections.push(boltsSec);

                    const arrowsSec = parseSimpleSection(rows, 'Arrows', /^arrows$/i, /^amethyst$/i, ['XP/Action', 'XP', 'Profit', 'GP/XP', 'XP/Hr', 'Profit/Hr']);
                    if (arrowsSec && arrowsSec.rows.length > 0) builtSections.push(arrowsSec);

                    sectionsData = builtSections;
                    renderSections();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Fletching!');
                } catch (err) {
                    if (container) {
                        container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: #ff6666; font-family: var(--font-ui); font-size: 0.82rem;">Blad pobierania arkusza Fletching. Kliknij Odswiez lub otworz Arkusz.</div>`;
                    }
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filter: () => renderSections()
            };
        })());
