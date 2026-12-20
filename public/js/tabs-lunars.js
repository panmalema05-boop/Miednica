/* ==========================================================================
 * TAB MODULE: LUNARS — Lunar spellbook reference tables.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.lunars.
 * DOM scope: its panel root (#panel-lunars) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.lunars = OSRS_CORE.safeModule('lunars', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-lunars');
            let groupedData = [];

            function renderSeparatedTables() {
                const container = dom.byId('lunarsSeparatedContainer');
                if (!container) return;

                const q = (dom.byId('lunarsSheetSearch')?.value || '').toLowerCase().trim();
                container.innerHTML = '';

                groupedData.forEach((group, gIdx) => {
                    if (/superglass/i.test(group.spellName)) return;

                    const filteredRows = q
                        ? group.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q)))
                        : group.rows;

                    if (filteredRows.length === 0 && q) return;

                    const section = document.createElement('div');
                    section.className = 'prayer-sheet-section';
                    const theadId = `lunarsThead_${gIdx}`;
                    const tbodyId = `lunarsTbody_${gIdx}`;

                    section.innerHTML = `
                        <div class="prayer-sheet-header">
                            <div class="prayer-sheet-title osrs-text">
                                <span>${OSRS_CORE.escapeHtml(OSRS_CORE.stripPolishDiacritics(group.spellName))}</span>
                            </div>
                        </div>
                        <div class="prayer-table-wrapper">
                            <table class="osrs-data-table">
                                <thead id="${theadId}"></thead>
                                <tbody id="${tbodyId}"></tbody>
                            </table>
                        </div>
                    `;
                    container.appendChild(section);

                    OSRS_CORE.renderInteractiveOsrsTable(theadId, tbodyId, group.headers, filteredRows, group.sortState, dom);
                });

                if (container.children.length === 0) {
                    container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: var(--osrs-orange); font-family: var(--font-ui); font-size: 0.82rem;">Brak danych w zakladce Lunars.</div>`;
                }
            }

            async function load(manual = false) {
                const container = dom.byId('lunarsSeparatedContainer');
                if (container && groupedData.length === 0) {
                    container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: var(--osrs-orange); font-family: var(--font-ui); font-size: 0.82rem;">Ladowanie danych z arkusza Lunars...</div>`;
                }

                try {
                    const rows = await OSRS_CORE.fetchGoogleSheetCsv('Lunars', null, manual);
                    let headerIdx = rows.findIndex(r => r.some(c => /^spell$/i.test(c)) && r.some(c => /^material$/i.test(c)));
                    if (headerIdx === -1) headerIdx = rows.findIndex(r => r.filter(Boolean).length >= 6);
                    if (headerIdx === -1) throw new Error('Nie znaleziono naglowkow Lunars');

                    const rawHeaders = rows[headerIdx].slice(0, 12);
                    const keepColIndices = [];
                    let lvlColIndex = -1;

                    rawHeaders.forEach((h, idx) => {
                        if (idx === 0) return;
                        const label = String(h || '').trim();
                        if (/^(level|lvl)$/i.test(label)) {
                            lvlColIndex = idx;
                            return;
                        }
                        if (/spell\s*(cost|price)/i.test(label)) return;
                        if (/^required$/i.test(label)) return;
                        if (label) keepColIndices.push(idx);
                    });

                    if (lvlColIndex !== -1) {
                        keepColIndices.unshift(lvlColIndex);
                    }

                    const cleanHeaders = keepColIndices.map((i, pos) =>
                        (lvlColIndex !== -1 && pos === 0) ? 'LVL' : rawHeaders[i]
                    );
                    const groupsMap = new Map();
                    let currentSpell = 'Lunars';

                    for (let rIdx = headerIdx + 1; rIdx < rows.length; rIdx++) {
                        const row = rows[rIdx];
                        if (OSRS_CORE.isDescriptiveParagraphRow(row)) continue;

                        const spellCell = (row[0] || '').trim();
                        if (spellCell) currentSpell = spellCell;

                        if (/superglass/i.test(currentSpell)) continue;

                        const materialCell = (row[1] || '').trim();
                        if (!materialCell || /^material$/i.test(materialCell)) continue;

                        const extracted = keepColIndices.map(i => row[i] || '');
                        const checkSlice = lvlColIndex !== -1 ? extracted.slice(2) : extracted.slice(1);
                        if (!checkSlice.some(v => v && v !== '-')) continue;

                        if (/spin\s*flax/i.test(currentSpell) && extracted.some(cell => String(cell).trim() === '1,100')) continue;
                        if (/plank\s*make/i.test(currentSpell) && extracted.some(cell => String(cell).trim() === '1,850')) continue;
                        if (/tan\s*leather/i.test(currentSpell) && extracted.some(cell => String(cell).trim() === '1,600')) continue;

                        if (!groupsMap.has(currentSpell)) {
                            groupsMap.set(currentSpell, {
                                spellName: currentSpell,
                                headers: cleanHeaders.slice(),
                                rows: [],
                                sortState: {
                                    sortCol: -1,
                                    sortAsc: true,
                                    render() { renderSeparatedTables(); }
                                }
                            });
                        }
                        groupsMap.get(currentSpell).rows.push(extracted);
                    }

                    groupedData = Array.from(groupsMap.values());
                    renderSeparatedTables();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Lunars!');
                } catch (err) {
                    if (container) {
                        container.innerHTML = `<div class="prayer-sheet-section" style="padding: 12px; color: #ff6666; font-family: var(--font-ui); font-size: 0.82rem;">Blad pobierania arkusza Lunars.</div>`;
                    }
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filter: () => renderSeparatedTables()
            };
        })());
