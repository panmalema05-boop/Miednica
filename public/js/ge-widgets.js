/* ==========================================================================
 * GE MODULE — Grand Exchange live prices and widget rendering.
 *
 * Dependency: OSRS_CORE from site.js (loaded before this file).
 * Public integration: OSRS_GE exposes init() to initAllOsrsModules().
 * DOM and network activity are owned by this module; do not modify chat,
 * radio or tab state here.
 * ========================================================================== */
'use strict';

// IZOLOWANY MODUL GRAND EXCHANGE LIVE WIDGETS
        // =========================================================================
        const OSRS_GE = Object.freeze((() => {
            function formatGpCompact(num) {
                if (typeof num !== 'number' || isNaN(num)) return '?';
                if (num >= 1_000_000_000) return (num / 1_000_000_000).toFixed(2) + 'B';
                if (num >= 1_000_000) return (num / 1_000_000).toFixed(1) + 'M';
                if (num >= 10_000) return Math.round(num / 1_000) + 'K';
                return num.toLocaleString('en-US');
            }

            async function fetchGeItemPrices() {
                const headerScope = document.querySelector('header .osrs-ge-row');
                if (!headerScope) return;
                const itemIds = ['20997', '22486', '27277', '34717'];
                try {
                    let data;
                    try {
                        const res = await OSRS_CORE.fetchWithTimeout('/api/ge-prices', {}, 8000);
                        if (!res.ok) throw new Error('GE proxy HTTP ' + res.status);
                        const json = await res.json();
                        if (!json.data || !itemIds.every(id => json.data[id])) throw new Error('Incomplete GE proxy data');
                        data = json.data;
                    } catch (_) {
                        const res = await OSRS_CORE.fetchWithTimeout('https://prices.runescape.wiki/api/v1/osrs/latest', {
                            headers: { 'User-Agent': 'PortalOSRS-LivePrices' }
                        }, 8000);
                        if (!res.ok) throw new Error('GE API HTTP ' + res.status);
                        const json = await res.json();
                        data = json.data || {};
                    }

                    itemIds.forEach(id => {
                        const entry = data[id];
                        const stackEl = headerScope.querySelector(`#stack-${id}`);
                        const highEl = headerScope.querySelector(`#high-${id}`);
                        const lowEl = headerScope.querySelector(`#low-${id}`);
                        if (!entry || !highEl || !lowEl) return;

                        const high = entry.high || entry.low || 0;
                        const low = entry.low || entry.high || 0;
                        if (stackEl) stackEl.textContent = formatGpCompact(high);
                        highEl.textContent = high ? `${high.toLocaleString('en-US')} gp` : 'Brak danych';
                        lowEl.textContent = low ? `Low: ${low.toLocaleString('en-US')} gp` : 'OSRS Wiki';
                    });
                } catch (err) {
                    itemIds.forEach(id => {
                        const highEl = headerScope.querySelector(`#high-${id}`);
                        const lowEl = headerScope.querySelector(`#low-${id}`);
                        if (highEl && highEl.textContent === 'Ladowanie...') {
                            highEl.textContent = 'GE Wiki';
                            if (lowEl) lowEl.textContent = 'Kliknij po cene';
                        }
                    });
                }
            }

            return { init: fetchGeItemPrices };
        })());

        // =========================================================================
        //
