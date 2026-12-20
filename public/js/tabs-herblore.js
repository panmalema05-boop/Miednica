/* ==========================================================================
 * TAB MODULE: HERBLORE — Herblore calculator and reference table.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.herblore.
 * DOM scope: its panel root (#panel-herblore) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.herblore = OSRS_CORE.safeModule('herblore', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-herblore');
            const state = {
                headers: ['LVL', 'Potion', 'Primary (unf pot)', 'Secondary', 'Profit', 'XP', 'GP/XP', 'XP/Hour'],
                rows: [],
                sortCol: -1,
                sortAsc: true,
                render() {
                    const q = (dom.byId('herbloreSheetSearch')?.value || '').toLowerCase().trim();
                    const filtered = q
                        ? this.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q)))
                        : this.rows;
                    renderHerbloreTable(filtered);
                }
            };

            function formatCombinedIngredient(name, price) {
                const cleanName = OSRS_CORE.escapeHtml(OSRS_CORE.stripPolishDiacritics(name || ''));
                const cleanPrice = OSRS_CORE.stripPolishDiacritics(price || '').trim();
                if (!cleanPrice || cleanPrice === '-') return cleanName;
                const zeroStyle = cleanPrice === '0' ? ' style="color: #ff4d4d;"' : '';
                return `${cleanName}<span class="osrs-cell-subprice"${zeroStyle}>${OSRS_CORE.escapeHtml(cleanPrice)}</span>`;
            }

            function renderHerbloreTable(rowsToShow) {
                const thead = dom.byId('herbloreSheetThead');
                const tbody = dom.byId('herbloreSheetTbody');
                if (!thead || !tbody) return;

                thead.innerHTML = `<tr>${state.headers.map((h, idx) => {
                    const arrow = state.sortCol === idx ? (state.sortAsc ? ' ▲' : ' ▼') : '';
                    const divider = idx === 3 ? ' class="osrs-col-divider"' : '';
                    return `<th data-col-idx="${idx}"${divider}>${OSRS_CORE.escapeHtml(h)}${arrow}</th>`;
                }).join('')}</tr>`;

                thead.querySelectorAll('th').forEach(th => {
                    th.addEventListener('click', () => {
                        const colIdx = Number(th.getAttribute('data-col-idx'));
                        if (state.sortCol === colIdx) {
                            state.sortAsc = !state.sortAsc;
                        } else {
                            state.sortCol = colIdx;
                            state.sortAsc = true;
                        }
                        state.render();
                    });
                });

                let displayRows = rowsToShow.map(r => r.slice());
                if (typeof state.sortCol === 'number' && state.sortCol >= 0) {
                    const col = state.sortCol;
                    const asc = state.sortAsc ? 1 : -1;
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
                    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color: var(--osrs-orange); padding: 12px;">Brak pasujacych mikstur.</td></tr>`;
                    return;
                }

                let maxGpXp = -Infinity;
                displayRows.forEach(r => {
                    const val = OSRS_CORE.parseNumericValue(r[6]);
                    if (!isNaN(val) && val > maxGpXp) maxGpXp = val;
                });

                tbody.innerHTML = displayRows.map(r => {
                    const lvl = OSRS_CORE.escapeHtml(OSRS_CORE.stripPolishDiacritics(r[0] || ''));
                    const potionHtml = formatCombinedIngredient(r[1], r[8]);
                    const primaryHtml = formatCombinedIngredient(r[2], r[9]);
                    const secondaryHtml = formatCombinedIngredient(r[3], r[10]);

                    const profitClean = OSRS_CORE.stripPolishDiacritics(r[4] || '');
                    const profitNum = OSRS_CORE.parseNumericValue(profitClean);
                    const profitStyle = (!isNaN(profitNum) && profitNum < 0) ? ' style="color: #ff4d4d !important;"' : '';

                    const xpClean = OSRS_CORE.stripPolishDiacritics(r[5] || '');

                    const gpXpClean = OSRS_CORE.stripPolishDiacritics(r[6] || '');
                    const gpXpNum = OSRS_CORE.parseNumericValue(gpXpClean);
                    const isTopGpXp = !isNaN(gpXpNum) && gpXpNum === maxGpXp && maxGpXp > -Infinity;
                    const gpXpClass = isTopGpXp ? 'osrs-cell-num osrs-cell-top-profit' : 'osrs-cell-num';
                    const gpXpStyle = (!isTopGpXp && !isNaN(gpXpNum) && gpXpNum < 0) ? ' style="color: #ff4d4d !important;"' : '';

                    const xpHourClean = OSRS_CORE.stripPolishDiacritics(r[7] || '');

                    return `
                        <tr>
                            <td class="osrs-cell-num" style="text-align: center; color: var(--osrs-cyan) !important;">${lvl}</td>
                            <td class="osrs-cell-highlight">${potionHtml}</td>
                            <td>${primaryHtml}</td>
                            <td class="osrs-col-divider">${secondaryHtml}</td>
                            <td class="osrs-cell-num"${profitStyle}>${OSRS_CORE.escapeHtml(profitClean)}</td>
                            <td class="osrs-cell-num">${OSRS_CORE.escapeHtml(xpClean)}</td>
                            <td class="${gpXpClass}"${gpXpStyle}>${OSRS_CORE.escapeHtml(gpXpClean)}</td>
                            <td class="osrs-cell-num">${OSRS_CORE.escapeHtml(xpHourClean)}</td>
                        </tr>
                    `;
                }).join('');
            }

            async function load(manual = false) {
                const tbody = dom.byId('herbloreSheetTbody');
                if (tbody && state.rows.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="8" style="padding:10px; color: var(--osrs-orange);">Ladowanie danych z arkusza Herblore...</td></tr>`;
                }

                try {
                    let rows = null;
                    const herbloreGid = await OSRS_CORE.discoverSheetGidByName(['herblore']);
                    if (herbloreGid) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Herblore', herbloreGid, manual);
                            if (res && res.length > 3) rows = res;
                        } catch (e) {}
                    }

                    if (!rows) {
                        for (const name of ['Herblore', 'Herblore ']) {
                            try {
                                const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                                if (res && res.length > 3 && res.some(r => r.some(c => /^potion$/i.test(String(c || '').trim())))) {
                                    rows = res;
                                    break;
                                }
                            } catch (e) {}
                        }
                    }

                    if (!rows) throw new Error('Nie znaleziono arkusza Herblore');

                    let headerIdx = -1;
                    let levelColIdx = -1;
                    let potionColIdx = -1;

                    for (let r = 0; r < rows.length; r++) {
                        const row = rows[r];
                        const pIdx = row.findIndex(c => /^potion$/i.test(String(c || '').trim()));
                        if (pIdx !== -1) {
                            headerIdx = r;
                            potionColIdx = pIdx;
                            for (let c = Math.max(0, pIdx - 2); c < pIdx; c++) {
                                if (/^(level|lvl)$/i.test(String(row[c] || '').trim())) {
                                    levelColIdx = c;
                                    break;
                                }
                            }
                            if (levelColIdx === -1 && pIdx > 0) levelColIdx = pIdx - 1;
                            break;
                        }
                    }

                    if (headerIdx === -1 || potionColIdx === -1) {
                        throw new Error('Nie znaleziono naglowkow tabeli Herblore');
                    }

                    const headerRow = rows[headerIdx];
                    const findCol = (regex, fallback) => {
                        for (let c = potionColIdx; c < headerRow.length; c++) {
                            if (regex.test(String(headerRow[c] || '').trim())) return c;
                        }
                        return fallback;
                    };

                    const primaryColIdx = findCol(/^primary/i, potionColIdx + 2);
                    const secondaryColIdx = findCol(/^secondary/i, potionColIdx + 4);
                    const profitColIdx = findCol(/^profit$/i, potionColIdx + 6);
                    const xpColIdx = findCol(/^xp$/i, potionColIdx + 7);
                    const gpXpColIdx = findCol(/gp\s*\/\s*xp/i, potionColIdx + 8);
                    const xpHourColIdx = findCol(/xp\s*\/\s*(hour|hr)/i, potionColIdx + 9);

                    const parsed = [];
                    for (let r = headerIdx + 1; r < rows.length; r++) {
                        const row = rows[r];
                        if (!row || OSRS_CORE.isDescriptiveParagraphRow(row)) continue;

                        const lvlStr = String(row[levelColIdx] || '').trim();
                        const potionName = String(row[potionColIdx] || '').trim();
                        if (!potionName) {
                            if (parsed.length > 0) break;
                            continue;
                        }
                        if (/^(level|potion|cleaning|grimy|unfinished|tar|herb)/i.test(potionName)) {
                            if (parsed.length > 0) break;
                            continue;
                        }
                        if (!OSRS_CORE.isNumericLike(lvlStr)) continue;

                        const potionPrice = (potionColIdx + 1 < primaryColIdx) ? String(row[potionColIdx + 1] || '').trim() : '';
                        const primaryName = String(row[primaryColIdx] || '').trim();
                        const primaryPrice = (primaryColIdx + 1 < secondaryColIdx) ? String(row[primaryColIdx + 1] || '').trim() : '';
                        const secondaryName = String(row[secondaryColIdx] || '').trim();
                        const secondaryPrice = (secondaryColIdx + 1 < profitColIdx) ? String(row[secondaryColIdx + 1] || '').trim() : '';

                        const profit = String(row[profitColIdx] || '').trim();
                        const xp = String(row[xpColIdx] || '').trim();
                        const gpXp = String(row[gpXpColIdx] || '').trim();
                        const xpHour = String(row[xpHourColIdx] || '').trim();

                        parsed.push([
                            lvlStr,
                            potionName,
                            primaryName,
                            secondaryName,
                            profit,
                            xp,
                            gpXp,
                            xpHour,
                            potionPrice,
                            primaryPrice,
                            secondaryPrice
                        ]);
                    }

                    state.rows = parsed;
                    state.render();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Herblore!');
                } catch (err) {
                    dom.renderError('herbloreSheetTbody', 8, 'Blad pobierania arkusza Herblore. Kliknij Odswiez lub otworz Arkusz.');
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filter: () => state.render()
            };
        })());
