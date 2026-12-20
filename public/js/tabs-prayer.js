/* ==========================================================================
 * TAB MODULE: PRAYER — Prayer calculator and searchable reference table.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.prayer.
 * DOM scope: its panel root (#panel-prayer) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.prayer = OSRS_CORE.safeModule('prayer', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-prayer');
            const state = {
                headers: [],
                rows: [],
                sortCol: -1,
                sortAsc: true,
                render() {
                    const q = (dom.byId('prayerSheetSearch')?.value || '').toLowerCase().trim();
                    const filtered = q ? this.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q))) : this.rows;
                    OSRS_CORE.renderInteractiveOsrsTable('prayerSheetThead', 'prayerSheetTbody', this.headers, filtered, this, dom);
                }
            };

            async function load(manual = false) {
                const tbody = dom.byId('prayerSheetTbody');
                if (tbody && state.rows.length === 0) {
                    tbody.innerHTML = `<tr><td style="padding:10px; color: var(--osrs-orange);">Ladowanie danych z arkusza Prayer...</td></tr>`;
                }
                try {
                    let rows = null;
                    const prayerGid = await OSRS_CORE.discoverSheetGidByName(['prayer']);
                    if (prayerGid) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Prayer', prayerGid, manual);
                            if (res && res.length > 3) rows = res;
                        } catch (e) {}
                    }

                    if (!rows) {
                        for (const name of ['Prayer', 'Prayer ']) {
                            try {
                                const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                                if (res && res.length > 3) {
                                    rows = res;
                                    break;
                                }
                            } catch (e) {}
                        }
                    }

                    if (!rows) throw new Error('Nie znaleziono arkusza Prayer');

                    let headerIdx = -1;
                    let headTypeColIdx = -1;
                    for (let r = 0; r < rows.length; r++) {
                        const colIdx = rows[r].findIndex(c => /head\s*type/i.test(String(c || '').trim()));
                        if (colIdx !== -1) {
                            headerIdx = r;
                            headTypeColIdx = colIdx;
                            break;
                        }
                    }

                    if (headerIdx === -1 || headTypeColIdx === -1) {
                        throw new Error('Nie znaleziono tabeli Head Type w arkuszu Prayer');
                    }

                    const headerRow = rows[headerIdx];
                    const defaultHeaders = ['Head Type', 'Cost', 'Experience', 'Gp/xp', 'XP/H (no cannon)', 'XP/H (cannon)'];

                    const findColAfter = (regex, fallbackOffset) => {
                        for (let c = headTypeColIdx; c < Math.min(headerRow.length, headTypeColIdx + 12); c++) {
                            if (regex.test(String(headerRow[c] || '').trim())) return c;
                        }
                        return headTypeColIdx + fallbackOffset;
                    };

                    let lvlColIdx = -1;
                    for (let c = Math.max(0, headTypeColIdx - 2); c < Math.min(headerRow.length, headTypeColIdx + 12); c++) {
                        if (/^(level|lvl)$/i.test(String(headerRow[c] || '').trim())) {
                            lvlColIdx = c;
                            break;
                        }
                    }

                    const finalCols = [
                        headTypeColIdx,
                        findColAfter(/^cost$/i, 1),
                        findColAfter(/^(experience|exp|xp)$/i, 2),
                        findColAfter(/gp\s*\/\s*(xp|exp)/i, 3),
                        findColAfter(/no\s*cannon/i, 4),
                        findColAfter(/(^|[^a-z])cannon/i, 5)
                    ];

                    if (lvlColIdx !== -1) {
                        finalCols.unshift(lvlColIdx);
                        state.headers = ['LVL', ...defaultHeaders];
                    } else {
                        state.headers = defaultHeaders;
                    }

                    const parsedRows = [];
                    for (let r = headerIdx + 1; r < rows.length; r++) {
                        const row = rows[r];
                        if (!row || OSRS_CORE.isDescriptiveParagraphRow(row)) continue;

                        const headName = String(row[headTypeColIdx] || '').trim();
                        if (!headName) {
                            if (parsedRows.length > 0) break;
                            continue;
                        }
                        if (/^(head\s*type|bone|ashes|method|prayer|level|target|starting|current|difference|total|required|hours)/i.test(headName)) {
                            break;
                        }

                        const extracted = finalCols.map(c => String(row[c] || '').trim());
                        const checkSlice = lvlColIdx !== -1 ? extracted.slice(2) : extracted.slice(1);
                        if (checkSlice.some(v => v && v !== '-')) {
                            parsedRows.push(extracted);
                        }
                    }

                    state.rows = parsedRows;
                    state.render();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Prayer!');
                } catch (err) {
                    dom.renderError('prayerSheetTbody', 7, 'Blad pobierania arkusza Prayer. Kliknij Odswiez lub otworz Arkusz.');
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filter: () => state.render()
            };
        })());
