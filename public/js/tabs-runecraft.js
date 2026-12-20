/* ==========================================================================
 * TAB MODULE: RUNECRAFT — Runecraft reference tables.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.runecraft.
 * DOM scope: its panel root (#panel-runecraft) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.runecraft = OSRS_CORE.safeModule('runecraft', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-runecraft');
            const state = {
                headers: ['LVL', 'Rune', 'XP/Essence', 'Profit', 'Essence/Hr', 'Profit/Hr', 'XP/Hr', 'GP/XP'],
                rows: [],
                sortCol: -1,
                sortAsc: true,
                render() {
                    const q = (dom.byId('runecraftSheetSearch')?.value || '').toLowerCase().trim();
                    const filtered = q
                        ? this.rows.filter(r => r.some(c => String(c).toLowerCase().includes(q)))
                        : this.rows;
                    OSRS_CORE.renderInteractiveOsrsTable('runecraftSheetThead', 'runecraftSheetTbody', this.headers, filtered, this, dom);
                }
            };

            function normalizeRunecraftCell(val) {
                let s = String(val || '').trim();
                if (!s || s === '-' || s === '—') return s;
                if (/^-?[\d,]+\.$/.test(s)) {
                    s = s.slice(0, -1);
                }
                return s;
            }

            async function load(manual = false) {
                const tbody = dom.byId('runecraftSheetTbody');
                if (tbody && state.rows.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="8" style="padding:10px; color: var(--osrs-orange);">Ladowanie danych z arkusza Runecraft...</td></tr>`;
                }

                try {
                    let rows = null;
                    const rcGid = await OSRS_CORE.discoverSheetGidByName(['runecraft']);
                    if (rcGid) {
                        try {
                            const res = await OSRS_CORE.fetchGoogleSheetCsv('Runecraft', rcGid, manual);
                            if (res && res.length > 3) rows = res;
                        } catch (e) {}
                    }

                    if (!rows) {
                        for (const name of ['Runecraft', 'Runecraft ', 'Runecrafting']) {
                            try {
                                const res = await OSRS_CORE.fetchGoogleSheetCsv(name, null, manual);
                                if (res && res.length > 3 && res.some(r => r.some(c => /^rune$/i.test(String(c || '').trim())))) {
                                    rows = res;
                                    break;
                                }
                            } catch (e) {}
                        }
                    }

                    if (!rows) throw new Error('Nie znaleziono arkusza Runecraft');

                    let headerIdx = -1;
                    let runeColIdx = -1;
                    let levelColIdx = -1;

                    for (let r = 0; r < rows.length; r++) {
                        const row = rows[r];
                        const rIdx = row.findIndex(c => /^rune$/i.test(String(c || '').trim()));
                        if (rIdx !== -1) {
                            headerIdx = r;
                            runeColIdx = rIdx;
                            for (let c = Math.max(0, rIdx - 2); c < rIdx; c++) {
                                if (/^(level|lvl)$/i.test(String(row[c] || '').trim())) {
                                    levelColIdx = c;
                                    break;
                                }
                            }
                            if (levelColIdx === -1 && rIdx > 0) levelColIdx = rIdx - 1;
                            break;
                        }
                    }

                    if (headerIdx === -1 || runeColIdx === -1) {
                        throw new Error('Nie znaleziono naglowkow tabeli Runecraft');
                    }

                    const headerRow = rows[headerIdx];
                    const findCol = (regex, fallback) => {
                        for (let c = runeColIdx + 1; c < headerRow.length; c++) {
                            if (regex.test(String(headerRow[c] || '').trim())) return c;
                        }
                        return fallback;
                    };

                    const colIndices = [
                        levelColIdx,
                        runeColIdx,
                        findCol(/xp\s*\/\s*ess/i, runeColIdx + 1),
                        findCol(/^profit$/i, runeColIdx + 2),
                        findCol(/ess.*\/\s*h/i, runeColIdx + 3),
                        findCol(/profit\s*\/\s*h/i, runeColIdx + 4),
                        findCol(/xp\s*\/\s*h/i, runeColIdx + 5),
                        findCol(/gp\s*\/\s*xp/i, runeColIdx + 6)
                    ];

                    const parsed = [];
                    for (let r = headerIdx + 1; r < rows.length; r++) {
                        const row = rows[r];
                        if (!row || OSRS_CORE.isDescriptiveParagraphRow(row)) continue;

                        const lvlStr = String(row[levelColIdx] || '').trim();
                        const runeName = String(row[runeColIdx] || '').trim();

                        if (!runeName) {
                            if (parsed.length > 0) break;
                            continue;
                        }
                        if (/^(level|rune|blood\s*essence|pouch|ourania|zmi|gotr|guardians|target|starting|current|difference)/i.test(runeName) && !OSRS_CORE.isNumericLike(lvlStr)) {
                            if (parsed.length > 0) break;
                            continue;
                        }
                        if (!OSRS_CORE.isNumericLike(lvlStr)) continue;

                        const extracted = colIndices.map((colIdx, pos) => {
                            const val = normalizeRunecraftCell(row[colIdx]);
                            return pos === 0 ? lvlStr : val;
                        });

                        if (extracted.slice(2).some(v => v && v !== '-')) {
                            parsed.push(extracted);
                        }
                    }

                    state.rows = parsed;
                    state.render();
                    if (manual) OSRS_CORE.showToast('Odswiezono tabele Runecraft!');
                } catch (err) {
                    dom.renderError('runecraftSheetTbody', 8, 'Blad pobierania arkusza Runecraft. Kliknij Odswiez lub otworz Arkusz.');
                }
            }

            return {
                init: () => load(false),
                refresh: () => load(true),
                filter: () => state.render()
            };
        })());
