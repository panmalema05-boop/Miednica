/* ==========================================================================
 * TAB MODULE: SMITHING — Smithing and Blast Furnace reference tables.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.smithing.
 * DOM scope: its panel root (#panel-smithing) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.smithing = OSRS_CORE.safeModule('smithing', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-smithing');
            const bfState = {
                headers: [],
                rows: [],
                sortCol: -1,
                sortAsc: true,
                render() {
                    const q = (dom.byId('blastFurnaceSearch')?.value || '').toLowerCase().trim();
                    const filtered = q ? this.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q))) : this.rows;
                    OSRS_CORE.renderInteractiveOsrsTable('blastFurnaceThead', 'blastFurnaceTbody', this.headers, filtered, this, dom);
                }
            };

            const itemsState = {
                headers: [],
                rows: [],
                sortCol: -1,
                sortAsc: true,
                render() {
                    const q = (dom.byId('smithingItemsSearch')?.value || '').toLowerCase().trim();
                    const filtered = q ? this.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q))) : this.rows;
                    OSRS_CORE.renderInteractiveOsrsTable('smithingItemsThead', 'smithingItemsTbody', this.headers, filtered, this, dom);
                }
            };

            async function load(manual = false) {
                const bfBody = dom.byId('blastFurnaceTbody');
                if (bfBody && bfState.rows.length === 0) {
                    bfBody.innerHTML = `<tr><td style="padding:10px; color: var(--osrs-orange);">Ladowanie danych z arkusza Smithing...</td></tr>`;
                }

                try {
                    let rows = null;
                    for (const name of ['Smithing', 'Smithing ']) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                            if (res && res.length > 3) {
                                rows = res;
                                break;
                            }
                        } catch (e) {}
                    }

                    if (!rows) {
                        const smithingGid = await OSRS_CORE.discoverSheetGidByName(['smithing']);
                        if (smithingGid) {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Smithing', smithingGid, manual);
                            if (res && res.length > 3) rows = res;
                        }
                    }

                    if (!rows) throw new Error('Nie znaleziono arkusza Smithing');

                    const extract7ColsFromHeader = (headerRow, startCol) => {
                        const cols = [];
                        for (let c = startCol; c < headerRow.length; c++) {
                            const cell = String(headerRow[c] || '').trim();
                            if (cell && cols.length < 7) cols.push(c);
                        }
                        return cols;
                    };

                    const parseSectionTable = (headerRowIdx, headerColIdx, endRowIdx, fallbackHeaders) => {
                        const headerRow = rows[headerRowIdx] || [];
                        const cols = extract7ColsFromHeader(headerRow, headerColIdx);
                        const headers = cols.length >= 7
                            ? cols.map((c, idx) => String(headerRow[c] || '').trim() || fallbackHeaders[idx])
                            : fallbackHeaders.slice();

                        const dataRows = [];
                        for (let r = headerRowIdx + 1; r < endRowIdx; r++) {
                            const row = rows[r];
                            if (!row || OSRS_CORE.isDescriptiveParagraphRow(row)) continue;
                            const name = String(row[headerColIdx] || '').trim();
                            if (!name || /^(blast\s*furnace|smithing)$/i.test(name)) continue;
                            if (/^(target\s*(lvl|level)|current\s*(lvl|level)|starting\s*(lvl|level)|target\s*(xp|exp)|current\s*(xp|exp)|starting\s*(xp|exp)|(xp|exp)\s*(needed|remaining|left)|difference)$/i.test(name)) continue;

                            const extracted = cols.length >= 7
                                ? cols.map(c => String(row[c] || '').trim())
                                : [3, 4, 5, 7, 8, 9, 10].map(c => String(row[c] || '').trim());

                            if (extracted.slice(1).some(v => v && v !== '-')) {
                                dataRows.push(extracted);
                            }
                        }
                        return { headers, rows: dataRows };
                    };

                    let bfHeaderPos = null;
                    let smHeaderPos = null;

                    for (let r = 0; r < rows.length; r++) {
                        for (let c = 0; c < rows[r].length; c++) {
                            const cell = String(rows[r][c] || '').trim();
                            if (!bfHeaderPos && /^blast\s*furnace$/i.test(cell)) {
                                bfHeaderPos = { r, c };
                            } else if (!smHeaderPos && /^smithing$/i.test(cell)) {
                                smHeaderPos = { r, c };
                            }
                        }
                    }

                    const defaultBfHeaders = ['Blast Furnace', 'Bar Profit', 'XP', 'Bars/Hr*', 'Profit/Hr', 'Xp/Hr', 'GP/XP'];
                    const defaultSmHeaders = ['Smithing', 'Profit', 'XP', 'Items/Hr', 'Profit/Hr', 'XP/Hr', 'GP/XP'];

                    if (bfHeaderPos && smHeaderPos) {
                        const bfParsed = parseSectionTable(bfHeaderPos.r, bfHeaderPos.c, smHeaderPos.r, defaultBfHeaders);
                        const smParsed = parseSectionTable(smHeaderPos.r, smHeaderPos.c, rows.length, defaultSmHeaders);

                        bfState.headers = bfParsed.headers;
                        bfState.rows = bfParsed.rows;

                        itemsState.headers = smParsed.headers;
                        itemsState.rows = smParsed.rows;
                    }

                    bfState.render();
                    itemsState.render();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Blast Furnace i Smithing!');
                } catch (err) {
                    dom.renderError('blastFurnaceTbody', 7, 'Blad pobierania arkusza Smithing.');
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filterBlastFurnace: () => bfState.render(),
                filterSmithingItems: () => itemsState.render()
            };
        })());
