/* ==========================================================================
 * TAB MODULE: TREES — Farming tree reference tables.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.trees.
 * DOM scope: its panel root (#panel-trees) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.trees = OSRS_CORE.safeModule('trees', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-trees');
            const woodState = { headers: [], rows: [], sortCol: -1, sortAsc: true, render() { renderFiltered(); } };
            const fruitState = { headers: [], rows: [], sortCol: -1, sortAsc: true, render() { renderFiltered(); } };
            const specialState = { headers: [], rows: [], sortCol: -1, sortAsc: true, render() { renderFiltered(); } };

            function renderFiltered() {
                const q = (dom.byId('farmingTreesSearch')?.value || '').toLowerCase().trim();
                const filterFn = list => q ? list.filter(r => r.some(c => String(c).toLowerCase().includes(q))) : list;

                OSRS_CORE.renderInteractiveOsrsTable('woodTreesThead', 'woodTreesTbody', woodState.headers, filterFn(woodState.rows), woodState, dom);
                OSRS_CORE.renderInteractiveOsrsTable('fruitTreesThead', 'fruitTreesTbody', fruitState.headers, filterFn(fruitState.rows), fruitState, dom);
                OSRS_CORE.renderInteractiveOsrsTable('specialTreesThead', 'specialTreesTbody', specialState.headers, filterFn(specialState.rows), specialState, dom);
            }

            async function load(manual = false) {
                const tbody = dom.byId('woodTreesTbody');
                if (tbody && woodState.rows.length === 0) {
                    tbody.innerHTML = `<tr><td style="padding:10px; color: var(--osrs-orange);">Ladowanie danych z arkusza Farming Trees...</td></tr>`;
                }
                try {
                    const sheetCandidates = ['Farming Trees', 'Farming Trees ', 'Farming trees'];
                    let rows = null;
                    for (const name of sheetCandidates) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                            if (res && res.length > 3 && res.some(r => r.some(c => /\b(oak|willow|maple|yew|magic|apple|papaya|dragonfruit|teak|mahogany|redwood)\b/i.test(c)))) {
                                rows = res;
                                break;
                            }
                        } catch (e) {}
                    }

                    if (!rows) {
                        const treesGid = await OSRS_CORE.discoverSheetGidByName(['farming tree']);
                        if (treesGid) {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Farming Trees', treesGid, manual);
                            if (res && res.length > 3) rows = res;
                        }
                    }

                    if (!rows) throw new Error('Brak danych Farming Trees');

                    let headerIdx = rows.findIndex(r => r.some(c => /^(tree|seed|sapling|crop)/i.test(String(c || '').trim())) && r.some(c => /(xp|exp|cost|gp|level|pay)/i.test(String(c || '').trim())));
                    if (headerIdx === -1) headerIdx = rows.findIndex(r => r.filter(Boolean).length >= 4);
                    const rawHeaders = rows[headerIdx] || [];
                    const validCols = rawHeaders.map((h, i) => h ? i : -1).filter(i => i !== -1).slice(0, 8);
                    let headers = validCols.map(i => rawHeaders[i]);

                    const normalizeTreeCell = (val, colHeader) => {
                        let s = String(val || '').trim();
                        if (!s || s === '-' || s === '—') return s;
                        const headerLower = String(colHeader || '').toLowerCase();
                        const isGpXpCol = /gp\s*\/\s*xp/.test(headerLower);
                        if (/^-?[\d,]+\.$/.test(s)) {
                            s = s.slice(0, -1);
                        }
                        if (isGpXpCol && OSRS_CORE.isNumericLike(s)) {
                            const num = OSRS_CORE.parseNumericValue(s);
                            if (!isNaN(num)) {
                                return num.toFixed(2);
                            }
                        }
                        return s;
                    };

                    let allTreeRows = rows.slice(headerIdx + 1)
                        .filter(r => !OSRS_CORE.isDescriptiveParagraphRow(r))
                        .map(r => validCols.map((i, colPos) => normalizeTreeCell(r[i], headers[colPos])))
                        .filter(r => r[0] && r.slice(1).some(v => v && v !== '-'));

                    const TREE_FARMING_LEVELS = {
                        'oak': '15',
                        'willow': '30',
                        'maple': '45',
                        'yew': '60',
                        'magic': '75',
                        'apple': '27',
                        'banana': '33',
                        'orange': '39',
                        'curry': '42',
                        'pineapple': '51',
                        'papaya': '57',
                        'palm': '68',
                        'dragonfruit': '81',
                        'teak': '35',
                        'mahogany': '55',
                        'celastrus': '85',
                        'redwood': '90'
                    };

                    const lvlIdx = headers.findIndex(h => /^(level|lvl)$/i.test(String(h || '').trim()));
                    if (lvlIdx !== -1) {
                        const reorderedIndices = [lvlIdx, ...headers.map((_, i) => i).filter(i => i !== lvlIdx)];
                        headers = reorderedIndices.map((i, pos) => (pos === 0 ? 'LVL' : headers[i]));
                        allTreeRows = allTreeRows.map(r => reorderedIndices.map(i => r[i] || ''));
                    } else {
                        headers = ['LVL', ...headers];
                        allTreeRows = allTreeRows.map(r => {
                            const treeNameLower = String(r[0] || '').toLowerCase();
                            const matchedKey = Object.keys(TREE_FARMING_LEVELS).find(k => treeNameLower.includes(k));
                            const lvlVal = matchedKey ? TREE_FARMING_LEVELS[matchedKey] : '-';
                            return [lvlVal, ...r];
                        });
                    }

                    const woodNames = ['oak', 'willow', 'maple', 'yew', 'magic'];
                    const fruitNames = ['apple', 'banana', 'orange', 'curry', 'pineapple', 'papaya', 'palm', 'dragonfruit'];
                    const specialNames = ['teak', 'mahogany', 'celastrus', 'redwood'];

                    const nameColAfterReorder = 1;
                    const pickAndSortByOrder = (orderList) => {
                        const matched = [];
                        orderList.forEach(key => {
                            const found = allTreeRows.find(r => String(r[nameColAfterReorder] || '').toLowerCase().includes(key) && !matched.includes(r));
                            if (found) matched.push(found.slice());
                        });
                        return matched;
                    };

                    woodState.headers = headers.slice();
                    fruitState.headers = headers.slice();
                    specialState.headers = headers.slice();

                    woodState.sortCol = -1;
                    fruitState.sortCol = -1;
                    specialState.sortCol = -1;

                    woodState.rows = pickAndSortByOrder(woodNames);
                    fruitState.rows = pickAndSortByOrder(fruitNames);
                    specialState.rows = pickAndSortByOrder(specialNames);

                    renderFiltered();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Farming Trees!');
                } catch (err) {
                    dom.renderError('woodTreesTbody', 8, 'Blad pobierania arkusza Farming Trees.');
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filter: () => renderFiltered()
            };
        })());
