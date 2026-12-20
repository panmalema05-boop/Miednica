/* ==========================================================================
 * TAB MODULE: COOKING — Cooking reference and calculator tables.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.cooking.
 * DOM scope: its panel root (#panel-cooking) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.cooking = OSRS_CORE.safeModule('cooking', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-cooking');
            const state = {
                headers: ['Food', 'XP', 'Raw', 'Cooked', 'Profit', 'XP/Hr', 'GP/Hr'],
                rows: [],
                sortCol: -1,
                sortAsc: true,
                render() {
                    const q = (dom.byId('cookingSheetSearch')?.value || '').toLowerCase().trim();
                    const filtered = q
                        ? this.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q)))
                        : this.rows;
                    OSRS_CORE.renderInteractiveOsrsTable('cookingSheetThead', 'cookingSheetTbody', this.headers, filtered, this, dom);
                }
            };

            function normalizeCookingCell(val) {
                let s = String(val || '').trim();
                if (!s || s === '-' || s === '—') return s;
                if (/^-?[\d,]+\.$/.test(s)) {
                    s = s.slice(0, -1);
                }
                return s;
            }

            async function load(manual = false) {
                const tbody = dom.byId('cookingSheetTbody');
                if (tbody && state.rows.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="7" style="padding:10px; color: var(--osrs-orange);">Ladowanie danych z arkusza Cooking...</td></tr>`;
                }

                try {
                    let rows = null;
                    const cookGid = await OSRS_CORE.discoverSheetGidByName(['cooking']);
                    if (cookGid) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Cooking', cookGid, manual);
                            if (res && res.length > 2) rows = res;
                        } catch (e) {}
                    }

                    if (!rows) {
                        for (const name of ['Cooking', 'Cooking ']) {
                            try {
                                const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                                if (res && res.length > 2 && res.some(r => r.some(c => /^food$/i.test(String(c || '').trim())))) {
                                    rows = res;
                                    break;
                                }
                            } catch (e) {}
                        }
                    }

                    if (!rows) throw new Error('Nie znaleziono arkusza Cooking');

                    let headerIdx = -1;
                    let foodColIdx = -1;

                    for (let r = 0; r < rows.length; r++) {
                        const row = rows[r];
                        const fIdx = row.findIndex(c => /^food$/i.test(String(c || '').trim()));
                        if (fIdx !== -1) {
                            headerIdx = r;
                            foodColIdx = fIdx;
                            break;
                        }
                    }

                    if (headerIdx === -1 || foodColIdx === -1) {
                        throw new Error('Nie znaleziono naglowkow tabeli Cooking');
                    }

                    const headerRow = rows[headerIdx];
                    const findCol = (regex, fallback) => {
                        for (let c = foodColIdx + 1; c < headerRow.length; c++) {
                            if (regex.test(String(headerRow[c] || '').trim())) return c;
                        }
                        return fallback;
                    };

                    const colIndices = [
                        foodColIdx,
                        findCol(/^xp$/i, foodColIdx + 1),
                        findCol(/^raw$/i, foodColIdx + 2),
                        findCol(/^cooked$/i, foodColIdx + 3),
                        findCol(/^profit$/i, foodColIdx + 4),
                        findCol(/xp\s*\/\s*(hr|hour)/i, foodColIdx + 5),
                        findCol(/(gp|profit)\s*\/\s*(hr|hour)/i, foodColIdx + 6)
                    ];

                    const parsed = [];
                    for (let r = headerIdx + 1; r < rows.length; r++) {
                        const row = rows[r];
                        if (!row || OSRS_CORE.isDescriptiveParagraphRow(row)) continue;

                        const foodName = String(row[foodColIdx] || '').trim();
                        if (!foodName) {
                            if (parsed.length > 0) break;
                            continue;
                        }
                        if (/^(food|level|target|starting|current|difference|xp|raw|cooked|profit)/i.test(foodName)) {
                            if (parsed.length > 0) break;
                            continue;
                        }

                        const extracted = colIndices.map((colIdx, pos) => {
                            const val = normalizeCookingCell(row[colIdx]);
                            return pos === 0 ? foodName : val;
                        });

                        if (extracted.slice(1).some(v => v && v !== '-')) {
                            parsed.push(extracted);
                        }
                    }

                    state.rows = parsed;
                    state.render();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Cooking!');
                } catch (err) {
                    dom.renderError('cookingSheetTbody', 7, 'Blad pobierania arkusza Cooking. Kliknij Odswiez lub otworz Arkusz.');
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filter: () => state.render()
            };
        })());
