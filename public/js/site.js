'use strict';

/* SITE CORE — wspólne narzędzia, rejestr OSRS_TABS, dane/tabele zakładek,
 * przełączanie paneli i efekty tła. Nie dodawaj tu logiki czatu, radia ani
 * popupów: te obszary mają własne moduły. Zależności: DOM strony i API /api/*.
 * Publiczne kontrakty: OSRS_CORE, OSRS_TABS, switchSideTab; część legacy API
 * jest wystawiona na window dla istniejących onclick w index.html.
 */

        // =========================================================================
        // RDZEN WSPOLNYCH NARZEDZI (NIEMUTOWALNY + SCOPED DOM + DEFENSIVE CLONING)
        // =========================================================================
        const OSRS_CORE = (() => {
            const MAIN_SHEET_ID = '1SlxbHJokMGsPGqIHcY4SXvzouuYdbZ8TYHYCbFRTWXA';
            let cachedSheetGidMap = null;
            let pendingSheetGidCatalog = null;
            const sheetCsvCache = new Map();
            const pendingSheetCsv = new Map();

            function deepCloneRows(rows) {
                if (!Array.isArray(rows)) return [];
                return rows.map(r => (Array.isArray(r) ? r.slice() : []));
            }

            function createPanelScope(panelId) {
                const getRoot = () => document.getElementById(panelId);
                return Object.freeze({
                    byId(id) {
                        const root = getRoot();
                        if (!root) return null;
                        return root.querySelector(`#${CSS.escape(id)}`);
                    },
                    query(selector) {
                        const root = getRoot();
                        return root ? root.querySelector(selector) : null;
                    },
                    queryAll(selector) {
                        const root = getRoot();
                        return root ? Array.from(root.querySelectorAll(selector)) : [];
                    },
                    renderError(tbodyId, colSpan, message) {
                        const tbody = this.byId(tbodyId);
                        if (tbody) {
                            tbody.innerHTML = `<tr><td colspan="${Math.max(1, colSpan)}" style="padding:10px; color:#ff6666;">${escapeHtml(message)}</td></tr>`;
                        }
                    }
                });
            }

            function stripPolishDiacritics(str) {
                if (!str) return '';
                const map = {
                    'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z',
                    'Ą': 'A', 'Ć': 'C', 'Ę': 'E', 'Ł': 'L', 'Ń': 'N', 'Ó': 'O', 'Ś': 'S', 'Ź': 'Z', 'Ż': 'Z'
                };
                return String(str).replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, ch => map[ch] || ch);
            }

            function escapeHtml(text) {
                const div = document.createElement('div');
                div.textContent = text == null ? '' : String(text);
                return div.innerHTML;
            }

            function showToast(msg) {
                const toast = document.getElementById('osrsToast');
                if (!toast) return;
                toast.textContent = stripPolishDiacritics(msg);
                toast.style.display = 'block';
                clearTimeout(window._toastTimer);
                window._toastTimer = setTimeout(() => {
                    toast.style.display = 'none';
                }, 3000);
            }

            function isDescriptiveParagraphRow(row) {
                if (!row) return true;
                const nonEmpty = row.map(c => String(c || '').trim()).filter(Boolean);
                if (nonEmpty.length === 0) return true;
                if (nonEmpty.length === 1 && nonEmpty[0].length > 25) return true;
                if (nonEmpty.some(cell => cell.length > 65)) return true;
                const joined = nonEmpty.join(' ').toLowerCase();
                return (
                    joined.includes('over several hundred') ||
                    joined.includes('ultracompost update') ||
                    joined.includes('mean yield') ||
                    joined.includes('assuming') ||
                    joined.includes('approval') ||
                    joined.includes('coffer') ||
                    joined.includes('note:')
                );
            }

            async function fetchWithTimeout(url, options = {}, timeoutMs = 8500) {
                const controller = new AbortController();
                const id = setTimeout(() => controller.abort(), timeoutMs);
                try {
                    return await fetch(url, { ...options, signal: controller.signal });
                } finally {
                    clearTimeout(id);
                }
            }

            function parseCsvRows(csvText) {
                const rows = [];
                let row = [];
                let field = '';
                let inQuotes = false;

                for (let i = 0; i < csvText.length; i++) {
                    const ch = csvText[i];
                    const next = csvText[i + 1];

                    if (inQuotes) {
                        if (ch === '"' && next === '"') {
                            field += '"';
                            i++;
                        } else if (ch === '"') {
                            inQuotes = false;
                        } else {
                            field += ch;
                        }
                    } else {
                        if (ch === '"') {
                            inQuotes = true;
                        } else if (ch === ',') {
                            row.push(field.trim());
                            field = '';
                        } else if (ch === '\r' && next === '\n') {
                            row.push(field.trim());
                            rows.push(row);
                            row = [];
                            field = '';
                            i++;
                        } else if (ch === '\n' || ch === '\r') {
                            row.push(field.trim());
                            rows.push(row);
                            row = [];
                            field = '';
                        } else {
                            field += ch;
                        }
                    }
                }
                if (field.length > 0 || row.length > 0) {
                    row.push(field.trim());
                    rows.push(row);
                }
                return rows;
            }

            function isNumericLike(val) {
                if (val === null || val === undefined) return false;
                const s = String(val).trim().replace(/,/g, '').replace(/gp/gi, '').replace(/%/g, '');
                if (!s || s === '-' || s === '—') return false;
                return !isNaN(Number(s));
            }

            function parseNumericValue(val) {
                if (val === null || val === undefined) return NaN;
                const s = String(val).trim().replace(/,/g, '').replace(/gp/gi, '').replace(/%/g, '');
                if (!s || s === '-' || s === '—') return NaN;
                return Number(s);
            }

            async function getSheetGidCatalog() {
                if (cachedSheetGidMap) return cachedSheetGidMap.map(item => ({ ...item }));
                if (!pendingSheetGidCatalog) pendingSheetGidCatalog = loadSheetGidCatalog().finally(() => { pendingSheetGidCatalog = null; });
                const catalog = await pendingSheetGidCatalog;
                return catalog.map(item => ({ ...item }));
            }

            async function loadSheetGidCatalog() {
                const htmlUrl = `https://docs.google.com/spreadsheets/d/${MAIN_SHEET_ID}/htmlview`;
                const endpoints = [
                    htmlUrl,
                    `https://api.allorigins.win/raw?url=${encodeURIComponent(htmlUrl)}`,
                    `https://corsproxy.io/?${encodeURIComponent(htmlUrl)}`
                ];
                for (const url of endpoints) {
                    try {
                        const res = await fetchWithTimeout(url, {}, 7500);
                        if (!res.ok) continue;
                        const html = await res.text();
                        const regex = /name:\s*["']([^"']+)["'][^}]*?gid:\s*["'](\d+)["']/gi;
                        const map = [];
                        let match;
                        while ((match = regex.exec(html)) !== null) {
                            map.push(Object.freeze({ name: match[1].trim().toLowerCase(), gid: match[2] }));
                        }
                        if (map.length > 0) {
                            cachedSheetGidMap = Object.freeze(map);
                            return cachedSheetGidMap.map(item => ({ ...item }));
                        }
                    } catch (e) {}
                }
                return [];
            }

            async function discoverSheetGidByName(keywords) {
                const catalog = await getSheetGidCatalog();
                for (const item of catalog) {
                    if (keywords.some(kw => item.name.includes(kw.toLowerCase()))) {
                        return item.gid;
                    }
                }
                return null;
            }

            async function fetchGoogleSheetCsv(sheetName, gidOverride = null, forceRefresh = false) {
                const cacheKey = gidOverride !== null ? `gid:${gidOverride}` : `sheet:${sheetName}`;
                if (!forceRefresh && sheetCsvCache.has(cacheKey)) {
                    return deepCloneRows(sheetCsvCache.get(cacheKey));
                }

                // Explicit refreshes keep their original independent request semantics.
                if (forceRefresh) return loadGoogleSheetCsv(sheetName, gidOverride, cacheKey);
                if (!pendingSheetCsv.has(cacheKey)) {
                    pendingSheetCsv.set(cacheKey, loadGoogleSheetCsv(sheetName, gidOverride, cacheKey).finally(() => pendingSheetCsv.delete(cacheKey)));
                }
                return deepCloneRows(await pendingSheetCsv.get(cacheKey));
            }

            async function loadGoogleSheetCsv(sheetName, gidOverride, cacheKey) {
                const directUrl = gidOverride !== null
                    ? `https://docs.google.com/spreadsheets/d/${MAIN_SHEET_ID}/gviz/tq?tqx=out:csv&gid=${encodeURIComponent(gidOverride)}`
                    : `https://docs.google.com/spreadsheets/d/${MAIN_SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
                const endpoints = [
                    directUrl,
                    `https://api.allorigins.win/raw?url=${encodeURIComponent(directUrl)}`,
                    `https://corsproxy.io/?${encodeURIComponent(directUrl)}`
                ];

                let lastErr = null;
                for (const url of endpoints) {
                    try {
                        const res = await fetchWithTimeout(url, {}, 9000);
                        if (!res.ok) continue;
                        const text = await res.text();
                        if (text && !text.trim().startsWith('<!DOCTYPE') && !text.trim().startsWith('<html')) {
                            const parsed = parseCsvRows(text);
                            if (parsed && parsed.length > 0) {
                                sheetCsvCache.set(cacheKey, deepCloneRows(parsed));
                                return deepCloneRows(parsed);
                            }
                        }
                    } catch (err) {
                        lastErr = err;
                    }
                }
                throw lastErr || new Error(`Nie udalo sie pobrac arkusza: ${sheetName}`);
            }

            function renderInteractiveOsrsTable(theadId, tbodyId, headers, rows, stateObj, scope = null) {
                const thead = scope ? scope.byId(theadId) : document.getElementById(theadId);
                const tbody = scope ? scope.byId(tbodyId) : document.getElementById(tbodyId);
                if (!thead || !tbody) return;

                thead.innerHTML = `<tr>${headers.map((h, idx) => {
                    let arrow = '';
                    if (stateObj && stateObj.sortCol === idx) {
                        arrow = stateObj.sortAsc ? ' ▲' : ' ▼';
                    }
                    return `<th data-col-idx="${idx}">${escapeHtml(stripPolishDiacritics(h || ''))}${arrow}</th>`;
                }).join('')}</tr>`;

                thead.querySelectorAll('th').forEach(th => {
                    th.addEventListener('click', () => {
                        const colIdx = Number(th.getAttribute('data-col-idx'));
                        if (stateObj) {
                            if (stateObj.sortCol === colIdx) {
                                stateObj.sortAsc = !stateObj.sortAsc;
                            } else {
                                stateObj.sortCol = colIdx;
                                stateObj.sortAsc = true;
                            }
                            stateObj.render();
                        }
                    });
                });

                let displayRows = rows.map(r => (Array.isArray(r) ? r.slice() : []));
                if (stateObj && typeof stateObj.sortCol === 'number' && stateObj.sortCol >= 0) {
                    const col = stateObj.sortCol;
                    const asc = stateObj.sortAsc ? 1 : -1;
                    displayRows.sort((a, b) => {
                        const va = a[col] || '';
                        const vb = b[col] || '';
                        const na = parseNumericValue(va);
                        const nb = parseNumericValue(vb);
                        if (!isNaN(na) && !isNaN(nb)) {
                            return (na - nb) * asc;
                        }
                        return String(va).localeCompare(String(vb)) * asc;
                    });
                }

                if (displayRows.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="${Math.max(1, headers.length)}" style="text-align:center; color: var(--osrs-orange); padding: 12px;">Brak pasujacych wierszy.</td></tr>`;
                    return;
                }

                const hasLvlFirstCol = String(headers[0] || '').trim().toUpperCase() === 'LVL';
                const gpXpMaxMap = {};
                headers.forEach((h, colIdx) => {
                    if (/gp\s*\/\s*(xp|hr|hour)/i.test(String(h || '').trim())) {
                        let maxVal = -Infinity;
                        displayRows.forEach(r => {
                            const num = parseNumericValue(r[colIdx]);
                            if (!isNaN(num) && num > maxVal) {
                                maxVal = num;
                            }
                        });
                        if (maxVal > -Infinity) {
                            gpXpMaxMap[colIdx] = maxVal;
                        }
                    }
                });

                tbody.innerHTML = displayRows.map(r => {
                    const cells = headers.map((_, idx) => {
                        const raw = r[idx] !== undefined ? String(r[idx]) : '';
                        const clean = stripPolishDiacritics(raw);
                        if (hasLvlFirstCol && idx === 0) {
                            return `<td class="osrs-cell-num" style="text-align: center; color: var(--osrs-cyan) !important;">${escapeHtml(clean)}</td>`;
                        }
                        if ((hasLvlFirstCol && idx === 1) || (!hasLvlFirstCol && idx === 0)) {
                            return `<td class="osrs-cell-highlight">${escapeHtml(clean)}</td>`;
                        }
                        if (isNumericLike(clean)) {
                            const numVal = parseNumericValue(clean);
                            const isTopGpXp = (gpXpMaxMap[idx] !== undefined && numVal === gpXpMaxMap[idx]);
                            const topClass = isTopGpXp ? ' osrs-cell-top-profit' : '';
                            const negStyle = (!isTopGpXp && numVal < 0) ? ' style="color: #ff4d4d !important;"' : '';
                            return `<td class="osrs-cell-num${topClass}"${negStyle}>${escapeHtml(clean)}</td>`;
                        }
                        return `<td>${escapeHtml(clean)}</td>`;
                    }).join('');
                    return `<tr>${cells}</tr>`;
                }).join('');
            }

            function safeModule(tabName, apiObj) {
                const wrapped = {};
                Object.entries(apiObj).forEach(([fnName, fn]) => {
                    if (typeof fn === 'function') {
                        wrapped[fnName] = (...args) => {
                            try {
                                return fn(...args);
                            } catch (err) {
                                console.error(`[OSRS_TABS.${tabName}.${fnName}] Blad izolowany:`, err);
                            }
                        };
                    }
                });
                return Object.freeze(wrapped);
            }

            return Object.freeze({
                createPanelScope,
                stripPolishDiacritics,
                escapeHtml,
                showToast,
                isDescriptiveParagraphRow,
                fetchWithTimeout,
                isNumericLike,
                parseNumericValue,
                getSheetGidCatalog,
                discoverSheetGidByName,
                fetchGoogleSheetCsv,
                renderInteractiveOsrsTable,
                safeModule
            });
        })();



        // =========================================================================
        // IZOLOWANA INICJALIZACJA WSZYSTKICH MODULOW I ZAKLADEK
        // =========================================================================
        let osrsModulesInitialized = false;
        function initAllOsrsModules() {
            if (osrsModulesInitialized) return;
            osrsModulesInitialized = true;
            const chats = document.querySelectorAll('.osrs-chat-wrapper');
            if (chats.length > 1) {
                for (let i = 1; i < chats.length; i++) {
                    chats[i].remove();
                }
            }

            Object.entries(OSRS_TABS).forEach(([tabKey, tabModule]) => {
                try {
                    if (tabModule && typeof tabModule.init === 'function') {
                        Promise.resolve(tabModule.init()).catch(err => {
                            console.error(`Izolowany blad zakladki [${tabKey}]:`, err);
                        });
                    }
                } catch (err) {
                    console.error(`Blad inicjalizacji zakladki [${tabKey}]:`, err);
                }
            });

            [OSRS_WORLD_POLY_BG, OSRS_BRAZIERS, OSRS_SNOW, OSRS_AUTH_CHAT, OSRS_GE, OSRS_WOM_LEADERBOARD].forEach(mod => {
                try {
                    if (mod && typeof mod.init === 'function') {
                        Promise.resolve(mod.init()).catch(err => {
                            console.error('Izolowany blad modulu naglowka:', err);
                        });
                    }
                } catch (err) {
                    console.error('Blad inicjalizacji elementu glownego:', err);
                }
            });
        }

        if (document.readyState === 'loading') {
            window.addEventListener('DOMContentLoaded', initAllOsrsModules);
        } else {
            initAllOsrsModules();
        }
