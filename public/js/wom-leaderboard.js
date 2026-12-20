/* ==========================================================================
 * WOM MODULE — Wise Old Man weekly leaderboard loading and rendering.
 *
 * Dependency: OSRS_CORE from site.js (loaded before this file).
 * Public integration: OSRS_WOM_LEADERBOARD exposes init() to initAllOsrsModules().
 * DOM and network activity are owned by this module; do not modify chat,
 * radio or tab state here.
 * ========================================================================== */
'use strict';

// WISE OLD MAN LEADERBOARD (GRUPA #14406 - WEEKLY XP TOP 3)
        // =========================================================================
        const OSRS_WOM_LEADERBOARD = Object.freeze((() => {
            const WOM_GROUP_ID = '14406';
            const WOM_PAGE_URL = `https://wiseoldman.net/groups/${WOM_GROUP_ID}/gained`;
            const WOM_API_URL = `https://api.wiseoldman.net/v2/groups/${WOM_GROUP_ID}/gained?period=week&metric=overall&limit=3`;

            function formatXpCompact(xp) {
                const n = Number(xp);
                if (isNaN(n)) return String(xp || '0 XP');
                if (n >= 1_000_000) return '+' + (n / 1_000_000).toFixed(2) + 'M XP';
                if (n >= 1_000) return '+' + Math.round(n / 1_000).toLocaleString('en-US') + 'K XP';
                return '+' + n.toLocaleString('en-US') + ' XP';
            }

            function renderTop3(entries) {
                const rowScope = document.getElementById('osrsWomRow');
                if (!rowScope) return;
                for (let i = 0; i < 3; i++) {
                    const nameEl = rowScope.querySelector(`#wom-name-${i}`);
                    const xpEl = rowScope.querySelector(`#wom-xp-${i}`);
                    const item = entries[i];
                    if (!nameEl || !xpEl) continue;
                    if (item && item.name) {
                        window.OSRS_CLAN_RANKS.set(nameEl,item.name,OSRS_CORE.stripPolishDiacritics(item.name));
                        xpEl.textContent = item.xpLabel || formatXpCompact(item.gained);
                    } else {
                        nameEl.textContent = `Pozycja #${i + 1}`;
                        xpEl.textContent = 'Zobacz na WOM';
                    }
                }
            }

            function parseHtmlFallback(htmlText) {
                const doc = new DOMParser().parseFromString(htmlText, 'text/html');
                const rows = Array.from(doc.querySelectorAll('table tbody tr'));
                const parsed = [];
                for (const tr of rows) {
                    const cells = Array.from(tr.querySelectorAll('td')).map(td => td.textContent.replace(/\s+/g, ' ').trim());
                    if (cells.length >= 3) {
                        const playerName = cells[1].replace(/^#\d+\s*/, '').trim();
                        const xpText = cells.find(c => /^\+?[\d,.]+\s*[kmb]?$/i.test(c) && c !== cells[0]) || cells[2];
                        if (playerName) {
                            parsed.push({ name: playerName, xpLabel: xpText.includes('XP') ? xpText : `${xpText} XP` });
                        }
                    }
                    if (parsed.length >= 3) break;
                }
                return parsed;
            }

            async function loadLeaderboard() {
                const endpoints = [
                    WOM_API_URL,
                    `https://api.allorigins.win/raw?url=${encodeURIComponent(WOM_API_URL)}`,
                    `https://corsproxy.io/?${encodeURIComponent(WOM_API_URL)}`
                ];

                for (const url of endpoints) {
                    try {
                        const res = await OSRS_CORE.fetchWithTimeout(url, { headers: { 'Accept': 'application/json' } }, 7500);
                        if (!res.ok) continue;
                        const data = await res.json();
                        if (Array.isArray(data) && data.length > 0) {
                            const mapped = data.slice(0, 3).map(entry => ({
                                name: entry?.player?.displayName || entry?.player?.username || 'Gracz',
                                gained: entry?.data?.gained ?? entry?.gained ?? 0
                            }));
                            renderTop3(mapped);
                            return;
                        }
                    } catch (e) {}
                }

                try {
                    const proxyHtmlUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(WOM_PAGE_URL)}`;
                    const res = await OSRS_CORE.fetchWithTimeout(proxyHtmlUrl, {}, 8000);
                    if (res.ok) {
                        const html = await res.text();
                        const parsed = parseHtmlFallback(html);
                        if (parsed.length > 0) {
                            renderTop3(parsed);
                            return;
                        }
                    }
                } catch (e) {}

                renderTop3([]);
            }

            return { init: loadLeaderboard };
        })());

        // =========================================================================
        //
