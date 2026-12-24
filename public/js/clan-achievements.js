/* Clan Achievements module.
 * Root: #clanAchievements. API: GET /api/clan/achievements and
 * DELETE /api/admin/clan/achievements (admin session enforced by Worker).
 * Initialized once after the page markup has loaded.
 */
(() => {
    'use strict';
    const root = document.getElementById('clanAchievements');
    if (!root || root.dataset.initialized === 'true') return;

    const list = root.querySelector('#clanAchievementsList');
    const gallery = root.querySelector('#clanDropGallery');
    const collectionLog = root.querySelector('#clanCollectionLogList');
    const dropsTab = root.querySelector('#clanDropsTab');
    const collectionLogTab = root.querySelector('#clanCollectionLogTab');
    const weeklyDrop = root.querySelector('#clanWeeklyDropContent');
    const monthlyTop = root.querySelector('#clanMonthlyTopContent');
    const weeklyTab = root.querySelector('#clanWeeklyTab');
    const monthlyTab = root.querySelector('#clanMonthlyTab');
    const periodLabel = root.querySelector('#clanWeeklyDropPeriod');
    const weeklyStats = root.querySelector('#clanWeeklyDropStats');
    const weeklyRecord = root.querySelector('#clanWeeklyRecord');
    const refreshButton = root.querySelector('#clanAchievementsRefresh');
    // Only required elements: ranking tabs and period label are optional legacy markup.
    if (!list || !gallery || !collectionLog || !dropsTab || !collectionLogTab ||
        !weeklyDrop || !monthlyTop || !refreshButton) return;
    root.dataset.initialized = 'true';
    let isAdmin = false;
    let loading = false;
    let reloadAfterReset = false;
    let dropPage = 1;
    let collectionPage = 1;

    function setAchievementTableMode(mode) {
        const showCollectionLog = mode === 'collection';
        list.hidden = showCollectionLog;
        collectionLog.hidden = !showCollectionLog;
        dropsTab.classList.toggle('is-active', !showCollectionLog);
        collectionLogTab.classList.toggle('is-active', showCollectionLog);
        dropsTab.setAttribute('aria-pressed', String(!showCollectionLog));
        collectionLogTab.setAttribute('aria-pressed', String(showCollectionLog));
    }

    dropsTab?.addEventListener('click', () => setAchievementTableMode('drops'));
    collectionLogTab?.addEventListener('click', () => setAchievementTableMode('collection'));

    const categoryLabels = {
        DROP: 'RZADKI DROP',
        RAID_DROP: 'DROP Z RAJDU',
        PET_DROP: 'PET'
    };

    function formatDate(value) {
        const date = new Date(Number(value) || 0);
        if (!Number.isFinite(date.getTime()) || date.getTime() <= 0) return 'Data nieznana';
        return new Intl.DateTimeFormat('pl-PL', {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit'
        }).format(date);
    }

    function getIsoWeekNumber(value) {
        const date = new Date(Number(value) || 0);
        if (!Number.isFinite(date.getTime()) || date.getTime() <= 0) return null;
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(date);
        const part = type => parts.find(entry => entry.type === type)?.value;
        const utc = new Date(Date.UTC(Number(part('year')), Number(part('month')) - 1, Number(part('day'))));
        const day = utc.getUTCDay() || 7;
        utc.setUTCDate(utc.getUTCDate() + 4 - day);
        const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
        return Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    }

    function state(target, message, error = false) {
        const p = document.createElement('p');
        p.className = 'clan-achievements-state' + (error ? ' is-error' : '');
        p.textContent = message;
        target.replaceChildren(p);
    }

    function makeDeleteButton(achievementId) {
        if (!isAdmin) return null;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'clan-achievements-delete';
        button.textContent = 'USUN';
        button.setAttribute('aria-label', 'Usun osiagniecie');
        button.addEventListener('click', async () => {
            if (!window.confirm('Usunac to osiagniecie i powiazany screenshot?')) return;
            button.disabled = true;
            try {
                const response = await fetch('/api/admin/clan/achievements', {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: achievementId }),
                    cache: 'no-store'
                });
                const payload = await response.json();
                if (!response.ok) throw new Error(payload.error || 'Nie udalo sie usunac osiagniecia.');
                await load();
            } catch (error) {
                button.disabled = false;
                window.alert(error.message || 'Blad usuwania osiagniecia.');
            }
        });
        return button;
    }

    const COINS_ICON = 'https://oldschool.runescape.wiki/wiki/Special:FilePath/Coins_detail.png';

    function appendCoinsValue(container, amount, suffix = ' GP') {
        const wrap = document.createElement('span');
        wrap.className = 'clan-coins-value';
        const image = document.createElement('img');
        image.src = COINS_ICON;
        image.alt = '';
        image.loading = 'lazy';
        image.width = 20;
        image.height = 20;
        const text = document.createElement('strong');
        text.className = 'clan-coins-amount';
        text.textContent = Number(amount || 0).toLocaleString('en-US');
        const gp = document.createElement('span');
        gp.className = 'clan-coins-gp';
        gp.textContent = suffix.trim();
        wrap.append(image, text, gp);
        container.append(wrap);
    }

    const WIKI_API = 'https://oldschool.runescape.wiki/api.php';
    const WIKI_ITEM_IMAGES = {
        'twisted bow': 'https://oldschool.runescape.wiki/wiki/Special:FilePath/Twisted_bow_detail.png',
        'heron': 'https://oldschool.runescape.wiki/wiki/Special:FilePath/Heron_chathead.png'
    };
    const wikiImageCache = new Map();

    function normalizeWikiName(value) {
        return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    }

    function getWikiSearchName(itemName) {
        // Remove a leading stack quantity (e.g. "3 x ", "7x ", "12 × ")
        // for Wiki lookup only; the original drop label remains unchanged.
        return String(itemName || '').trim().replace(/^\s*\d[\d,.\u00a0 ]*\s*[x×]\s*/i, '').trim();
    }

    async function findWikiItemImage(itemName, category = '') {
        const name = getWikiSearchName(itemName);
        if (!name) return '';
        const normalized = normalizeWikiName(name);
        const isPet = category === 'PET_DROP' || /pet|heron|beaver|bloodhound|chinchompa|rock golem|rift guardian|phoenix|tangleroot|rocky/i.test(name);
        const known = WIKI_ITEM_IMAGES[normalized];
        if (known) return known;
        const cacheKey = (isPet ? 'pet:' : 'item:') + normalized;
        if (wikiImageCache.has(cacheKey)) return wikiImageCache.get(cacheKey);

        const lookup = (async () => {
            const api = async params => {
                const response = await fetch(WIKI_API + '?' + params.toString(), { mode: 'cors', credentials: 'omit' });
                if (!response.ok) throw new Error('Wiki API request failed');
                return response.json();
            };
            const getFileUrl = async fileTitle => {
                const params = new URLSearchParams({
                    action: 'query', titles: fileTitle, prop: 'imageinfo',
                    iiprop: 'url', format: 'json', origin: '*'
                });
                const data = await api(params);
                const page = Object.values(data?.query?.pages || {})[0];
                return page?.imageinfo?.[0]?.url || '';
            };
            const fileBase = title => normalizeWikiName(
                String(title || '').replace(/^file\s*:/i, '').replace(/\.[a-z0-9]{2,5}$/i, '')
            );
            const excluded = isPet ? /concept|old|unused|historical|map/i : /\b(body|chaps|concept|old|unused|historical|map)\b/i;
            const preferred = normalized + ' detail';

            try {
                // First resolve the actual item page, then inspect files attached to that page.
                const pageParams = new URLSearchParams({
                    action: 'query', titles: name.replace(/\s+/g, '_'),
                    prop: 'images', imlimit: 'max', format: 'json', origin: '*'
                });
                const pageData = await api(pageParams);
                const pages = Object.values(pageData?.query?.pages || {});
                const page = pages.find(entry => entry && !entry.missing);
                if (page) {
                    const files = (page.images || []).map(entry => entry.title).filter(Boolean);
                    const eligible = files.filter(title => !excluded.test(fileBase(title)));
                    const exactDetail = eligible.find(title => fileBase(title) === preferred);
                    const exactItem = eligible.find(title => fileBase(title) === normalized);
                    const candidates = eligible.map(title => {
                        const base = fileBase(title);
                        const tokens = base.split(' ');
                        let score = base === preferred ? 1000 : base === normalized ? 900 : 0;
                        if (base.startsWith(preferred)) score += 250;
                        if (!isPet && /\b(detail|inventory|icon)\b/.test(base)) score += 35;
                        score -= Math.max(0, tokens.length - preferred.split(' ').length) * 12;
                        return { title, score };
                    }).sort((a, b) => b.score - a.score);
                    const chosen = exactDetail || exactItem || (candidates[0]?.score > 0 && (candidates.length === 1 || candidates[0].score > candidates[1].score) ? candidates[0].title : '');
                    if (chosen) {
                        const url = await getFileUrl(chosen);
                        if (url) return url;
                    }
                }
            } catch (_) {
                // Continue with the file-search fallback if page lookup is unavailable.
            }

            try {
                // Fallback: search files, but penalize unrelated variants and avoid ambiguous ties.
                const params = new URLSearchParams({
                    action: 'query', generator: 'search', gsrsearch: name,
                    gsrnamespace: '6', gsrlimit: '30', prop: 'imageinfo',
                    iiprop: 'url', format: 'json', origin: '*'
                });
                const data = await api(params);
                const ranked = Object.values(data?.query?.pages || {}).map(page => {
                    const base = fileBase(page.title);
                    const info = page.imageinfo?.[0];
                    if (!info?.url || excluded.test(base)) return null;
                    const tokens = base.split(' ');
                    let score = base === preferred ? 1000 : base === normalized ? 900 : 0;
                    if (base.startsWith(preferred)) score += 250;
                    else if (base.includes(preferred)) score += 100;
                    else if (base.includes(normalized)) score += 35;
                    if (!isPet && /\b(detail|inventory|icon)\b/.test(base)) score += 25;
                    if (isPet && /chathead|pet|follower/i.test(base)) score += 35;
                    score -= Math.max(0, tokens.length - preferred.split(' ').length) * 18;
                    return { score, url: info.url };
                }).filter(Boolean).sort((a, b) => b.score - a.score);
                if (ranked.length && ranked[0].score > 0 &&
                    (ranked.length === 1 || ranked[0].score > ranked[1].score)) return ranked[0].url;
            } catch (_) {}
            return '';
        })();
        wikiImageCache.set(cacheKey, lookup);
        return lookup;
    }

    function createWikiItemArt(itemName, category = '') {
        if (!itemName) return null;
        const frame = document.createElement('div');
        frame.className = 'clan-wiki-item-art' + (category === 'PET_DROP' ? ' is-pet' : '');
        frame.setAttribute('aria-hidden', 'true');
        const image = document.createElement('img');
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.referrerPolicy = 'no-referrer';
        image.addEventListener('error', () => frame.remove(), { once: true });
        frame.append(image);
        findWikiItemImage(itemName, category).then(url => {
            if (url && frame.isConnected) image.src = url;
            else frame.remove();
        });
        return frame;
    }

    function createPlayerLabel(name) {
        const player = document.createElement('span');
        player.className = 'clan-weekly-drop-player';
        const label = name || 'Nieznany gracz';
        window.OSRS_CLAN_RANKS.set(player,label);
        return player;
    }

    function renderWeeklyDrop(item, entryCount) {
        weeklyDrop.replaceChildren();
        if (!item || Number(item.valueGp) <= 0) {
            const emptyValue = document.createElement('span');
            emptyValue.className = 'clan-weekly-drop-value clan-weekly-empty-value';
            appendCoinsValue(emptyValue, 0);
            weeklyDrop.append(emptyValue);
            return;
        }
        const player = createPlayerLabel(item.playerName);
        const itemName = document.createElement('span');
        itemName.className = 'clan-weekly-drop-item clan-weekly-drop-item-highlight';
        itemName.textContent = item.itemName || 'Nieznany przedmiot';
        const value = document.createElement('span');
        value.className = 'clan-weekly-drop-value';
        appendCoinsValue(value, item.valueGp);
        const details = document.createElement('div');
        details.className = 'clan-weekly-drop-details';
        details.append(player, itemName, value);
        const counter = document.createElement('small');
        counter.className = 'clan-weekly-entry-counter clan-monthly-entry-counter';
        counter.append('To ' + Number(entryCount || 0).toLocaleString('pl-PL') + ' wpis ', window.OSRS_CLAN_RANKS.create(item.playerName || 'Nieznany gracz'), ' do dropa tygodnia!');
        weeklyDrop.append(details, counter);
    }

    function createDropHover(amount, details, ariaLabel, emptyText) {
        const hover = document.createElement('div');
        hover.className = 'clan-weekly-total-hover';
        hover.tabIndex = 0;
        hover.setAttribute('role', 'group');
        hover.setAttribute('aria-label', ariaLabel);
        const trigger = document.createElement('div');
        appendCoinsValue(trigger, amount);
        trigger.classList.add('clan-weekly-total-trigger');
        const tooltip = document.createElement('div');
        tooltip.className = 'clan-weekly-total-tooltip';
        tooltip.setAttribute('role', 'region');
        tooltip.setAttribute('aria-label', ariaLabel);
        const entries = Array.isArray(details) ? details : [];
        if (!entries.length) {
            const empty = document.createElement('p');
            empty.className = 'clan-weekly-total-empty';
            empty.textContent = emptyText;
            tooltip.append(empty);
        } else {
            for (const drop of entries) {
                const row = document.createElement('div');
                row.className = 'clan-weekly-total-entry';
                const nick = document.createElement('span');
                nick.className = 'clan-weekly-total-entry-player';
                window.OSRS_CLAN_RANKS.set(nick,drop.playerName || 'Nieznany gracz');
                const value = document.createElement('span');
                value.className = 'clan-weekly-drop-value clan-weekly-total-entry-value';
                appendCoinsValue(value, drop.valueGp);
                const date = document.createElement('time');
                date.className = 'clan-weekly-total-entry-date';
                const timestamp = Number(drop.createdAt) || 0;
                if (timestamp > 0) date.dateTime = new Date(timestamp).toISOString();
                date.textContent = formatDate(drop.createdAt);
                const item = document.createElement('span');
                item.className = 'clan-drop-item-highlight clan-weekly-total-entry-item';
                item.textContent = drop.itemName || '';
                row.append(nick, item, value, date);
                tooltip.append(row);
            }
        }
        hover.append(trigger, tooltip);
        return hover;
    }

    function renderWeeklyStats(stats, details, record) {
        if (!weeklyStats) return;
        const data = stats || {};
        const total = Number(data.totalValueGp) || 0;
        const count = Number(data.dropCount) || 0;
        weeklyStats.replaceChildren();
        const card = document.createElement('div');
        card.className = 'clan-weekly-stat clan-weekly-stat-total';
        const hover = createDropHover(total, details, 'Szczegoly dropow skladajacych sie na laczna wartosc tygodnia', 'Brak dropow w tym tygodniu.');
        const countLabel = document.createElement('span');
        countLabel.className = 'clan-weekly-drop-count clan-weekly-entry-counter clan-monthly-entry-counter';
        countLabel.textContent = 'Liczba dropow: ' + count.toLocaleString('pl-PL');
        card.append(hover, countLabel);
        weeklyStats.append(card);

        if (weeklyRecord) {
            weeklyRecord.replaceChildren();
            const recordCard = document.createElement('div');
            recordCard.className = 'clan-weekly-record-card';
            const recordHover = createDropHover(
                Number(record?.totalValueGp || 0),
                record?.details || [],
                'Dropy skladajace sie na historyczny rekord tygodniowy',
                'Brak zapisanych dropow dla rekordu.'
            );
            recordHover.classList.add('clan-weekly-record-hover');
            const trigger = recordHover.querySelector('.clan-weekly-total-trigger');
            const value = document.createElement('span');
            value.className = 'clan-weekly-record-value';
            appendCoinsValue(value, Number(record?.totalValueGp || 0));
            const recordWeek = getIsoWeekNumber(record?.weekStart);
            const weekLabel = document.createElement('small');
            weekLabel.className = 'clan-weekly-entry-counter clan-monthly-entry-counter clan-weekly-record-week';
            weekLabel.textContent = recordWeek ? 'Tydzień #' + recordWeek : 'Tydzień #—';
            const recordLine = document.createElement('div');
            recordLine.className = 'clan-weekly-record-line';
            recordLine.append(value, weekLabel);
            trigger.replaceChildren(recordLine);
            trigger.classList.add('clan-weekly-record-trigger');
            recordCard.append(recordHover);
            weeklyRecord.append(recordCard);
        }
    }

    function renderMonthlyTop(item, details, entryCount) {
        if (!monthlyTop) return;
        monthlyTop.replaceChildren();
        if (!item || Number(item.totalValueGp) <= 0) {
            const emptyValue = document.createElement('span');
            emptyValue.className = 'clan-weekly-drop-value clan-weekly-empty-value';
            appendCoinsValue(emptyValue, 0);
            monthlyTop.append(emptyValue);
            return;
        }
        const player = createPlayerLabel(item.playerName);
        const hover = createDropHover(item.totalValueGp, details, 'Dropy gracza skladajace sie na zarobek miesiaca', 'Brak dropow tego gracza w tym miesiacu.');
        hover.classList.add('clan-monthly-total-hover');
        const totalLabel = document.createElement('span');
        totalLabel.className = 'clan-weekly-drop-item';
        totalLabel.textContent = 'ŁĄCZNIE W MIESIĄCU';
        const content = document.createElement('div');
        content.className = 'clan-weekly-drop-details clan-monthly-top-details';
        content.append(player, totalLabel, hover);
        const counter = document.createElement('small');
        counter.className = 'clan-weekly-entry-counter clan-monthly-entry-counter';
        counter.append('To ' + Number(entryCount || 0).toLocaleString('pl-PL') + ' wpis ', window.OSRS_CLAN_RANKS.create(item.playerName || 'Nieznany gracz'), ' do zarobasa miesiąca!');
        monthlyTop.append(content, counter);
    }

    function setRankingTab() {
        if (weeklyDrop) weeklyDrop.hidden = false;
        if (monthlyTop) monthlyTop.hidden = false;
    }

    function attachGalleryImagePreview(link, image) {
        let preview = null;
        link.addEventListener('pointerenter', event => {
            if (event.pointerType === 'touch' || !image.naturalWidth) return;
            const rect = image.getBoundingClientRect();
            const floating = document.createElement('div');
            floating.className = 'discord-event-floating-preview';
            const enlarged = document.createElement('img');
            enlarged.src = image.currentSrc || image.src;
            enlarged.alt = image.alt || '';
            const width = Math.min(rect.width * 6, window.innerWidth - 32, (window.innerHeight - 32) * image.naturalWidth / image.naturalHeight);
            enlarged.style.width = width + 'px';
            enlarged.style.maxWidth = (window.innerWidth - 32) + 'px';
            enlarged.style.maxHeight = (window.innerHeight - 32) + 'px';
            floating.appendChild(enlarged);
            document.body.appendChild(floating);
            const height = width * image.naturalHeight / image.naturalWidth;
            let left = rect.left;
            let top = rect.top;
            if (left + width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - width - 12);
            if (top + height > window.innerHeight - 12) top = Math.max(12, window.innerHeight - height - 12);
            floating.style.left = left + 'px';
            floating.style.top = top + 'px';
            preview = floating;
            requestAnimationFrame(() => floating.classList.add('is-visible'));
        });
        const clear = () => { if (preview) { preview.remove(); preview = null; } };
        link.addEventListener('pointerleave', clear);
        link.addEventListener('blur', clear);
        return clear;
    }

    function renderAchievements(items) {
        list.replaceChildren();
        if (!items.length) {
            state(list, 'Brak zapisanych osiagniec.');
            return;
        }
        for (const item of items) {
            const card = document.createElement('article');
            card.className = 'clan-achievement-card';
            const main = document.createElement('div');
            main.className = 'clan-achievement-copy';
            const heading = document.createElement('h4');
            const playerHeading = ['DROP', 'RAID_DROP', 'PET_DROP'].includes(item.category) && item.player_name;
            if (playerHeading) {
                heading.className = 'clan-weekly-drop-player';
                window.OSRS_CLAN_RANKS.set(heading,item.player_name);
            } else {
                heading.textContent = categoryLabels[item.category] || 'WYDARZENIE KLANU';
            }
            const summary = document.createElement('p');
            if (item.player_name && !playerHeading) summary.append(createPlayerLabel(item.player_name));
            if (item.item_name) {
                if (item.player_name && !playerHeading) summary.append(document.createTextNode(' - '));
                const itemName = document.createElement('span');
                itemName.className = 'clan-drop-item-highlight';
                itemName.textContent = item.item_name;
                summary.append(itemName);
            }
            if (Number(item.value_gp) > 0) {
                if (item.item_name || item.player_name) summary.append(document.createTextNode(' - '));
                const amount = document.createElement('span');
                amount.className = 'clan-drop-value-text';
                amount.textContent = Number(item.value_gp).toLocaleString('en-US');
                const gp = document.createElement('span');
                gp.className = 'clan-drop-gp-text';
                gp.textContent = ' GP';
                summary.append(amount, gp);
            }
            if (!item.player_name && !item.item_name && !(Number(item.value_gp) > 0)) summary.textContent = item.raw_message || 'Wydarzenie klanu';
            const meta = document.createElement('small');
            const sourceName = String(item.source_name || '').trim();
            const knownSource = sourceName && !/^unknown source$/i.test(sourceName) && !(item.category === 'PET_DROP' && /^clan chat$/i.test(sourceName)) ? sourceName : '';
            meta.textContent = [knownSource, formatDate(item.created_at)].filter(Boolean).join(' | ');
            main.append(heading, summary, meta);
            card.append(main);
            const art = createWikiItemArt(item.item_name, item.category);
            if (art) card.append(art);
            const remove = makeDeleteButton(item.id);
            if (remove) card.append(remove);
            list.append(card);
        }
    }

    function renderCollectionLog(items) {
        if (!collectionLog) return;
        collectionLog.replaceChildren();
        const entries = items.filter(item => item.category === 'COLLECTION_LOG');
        if (!entries.length) {
            state(collectionLog, 'Nie zapisano jeszcze zadnych wpisow Collection Log.');
            return;
        }
        for (const item of entries) {
            const card = document.createElement('article');
            card.className = 'clan-achievement-card clan-collection-log-card';
            const main = document.createElement('div');
            main.className = 'clan-achievement-copy';
            const heading = document.createElement('h4');
            heading.className = 'clan-weekly-drop-player';
            const label = item.player_name || 'Nieznany gracz';
            window.OSRS_CLAN_RANKS.set(heading,label);
            const summary = document.createElement('p');
            const itemName = document.createElement('span');
            itemName.className = 'clan-drop-item-highlight';
            itemName.textContent = item.item_name || 'Nieznany przedmiot';
            summary.append(itemName);
            const meta = document.createElement('small');
            meta.textContent = [item.source_name || 'Collection Log', formatDate(item.created_at)].join(' | ');
            main.append(heading, summary, meta);
            card.append(main);

            const counterMatch = String(item.raw_message || '').match(/\((\d[\d,]*)\s*\/\s*(\d[\d,]*)\)\s*$/);
            if (counterMatch) {
                const counter = document.createElement('span');
                counter.className = 'clan-collection-log-counter';
                counter.textContent = counterMatch[1] + '/' + counterMatch[2];
                card.append(counter);
            }

            const remove = makeDeleteButton(item.id);
            if (remove) card.append(remove);
            collectionLog.append(card);
        }
    }

    const galleryCardState = new WeakMap();
    function clearGalleryPreviews() {
        for (const card of gallery.children) galleryCardState.get(card)?.clearPreview();
    }
    function renderGallery(items) {
        const visible = items.slice(0, 12);
        if (!visible.length) {
            clearGalleryPreviews();
            state(gallery, 'Nie udostepniono jeszcze zadnych screenshotow dropow.');
            return;
        }
        const previous = new Map([...gallery.children].map(card => [galleryCardState.get(card)?.key, card]));
        const desired = [];
        for (const item of visible) {
            const key = JSON.stringify([isAdmin, item]);
            const existing = previous.get(key);
            const oldImage = existing?.querySelector('.clan-drop-image-link img');
            if (existing && oldImage && !(oldImage.complete && !oldImage.naturalWidth) &&
                !existing.querySelector('.clan-achievements-delete:disabled')) {
                desired.push(existing);
                previous.delete(key);
                continue;
            }
            const card = document.createElement('article');
            card.className = 'clan-drop-card';
            const content = document.createElement('div');
            content.className = 'clan-drop-gallery-content';
            const imageLink = document.createElement('a');
            imageLink.href = item.imageUrl;
            imageLink.target = '_blank';
            imageLink.rel = 'noopener noreferrer';
            imageLink.className = 'clan-drop-image-link';
            const image = document.createElement('img');
            image.src = item.imageUrl;
            image.alt = 'Screenshot dropu: ' + (item.itemName || 'drop');
            image.loading = 'lazy';
            imageLink.append(image);
            const clearPreview = attachGalleryImagePreview(imageLink, image);

            const copy = document.createElement('div');
            copy.className = 'clan-drop-copy';
            const heading = document.createElement('div');
            heading.className = 'clan-drop-heading';
            const owner = document.createElement('span');
            owner.className = 'clan-drop-owner';
            window.OSRS_CLAN_RANKS.set(owner,item.playerName || 'Nieznany gracz');
            const title = document.createElement('span');
            title.className = 'clan-drop-item-highlight';
            title.textContent = item.itemName || 'Drop';
            heading.append(owner, title);

            const meta = document.createElement('div');
            meta.className = 'clan-drop-meta';
            if (Number(item.valueGp) > 0) {
                const amount = document.createElement('span');
                amount.className = 'clan-drop-value-text';
                amount.textContent = Number(item.valueGp).toLocaleString('en-US');
                const gp = document.createElement('span');
                gp.className = 'clan-drop-gp-text';
                gp.textContent = ' GP';
                meta.append(amount, gp);
            }
            const sourceDate = document.createElement('small');
            sourceDate.className = 'clan-drop-source-date';
            sourceDate.textContent = [item.category === 'PET_DROP' && /^clan chat$/i.test(String(item.sourceName || '').trim()) ? '' : item.sourceName, formatDate(item.sharedAt)].filter(Boolean).join(' | ');
            copy.append(heading, meta, sourceDate);
            content.append(imageLink, copy);
            card.append(content);
            const remove = makeDeleteButton(item.achievementId);
            if (remove) card.append(remove);
            galleryCardState.set(card, {key, clearPreview});
            desired.push(card);
        }
        // Remove stale cards before moving surviving cards; never recreate a loaded image unnecessarily.
        const retained = new Set(desired);
        for (const card of [...gallery.children]) {
            if (!retained.has(card)) { galleryCardState.get(card)?.clearPreview(); card.remove(); }
        }
        desired.forEach((card, index) => {
            if (gallery.children[index] !== card) gallery.insertBefore(card, gallery.children[index] || null);
        });
    }

    function renderDropPagination(info, targetList, onPageChange, labelText) {
        if (!info) return;
        const nav = document.createElement('nav');
        nav.className = 'clan-drop-pagination';
        nav.setAttribute('aria-label', labelText);
        const label = document.createElement('span');
        label.textContent = 'Wpisy ' + (info.total ? ((info.page - 1) * info.pageSize + 1) + '–' + Math.min(info.total, info.page * info.pageSize) + ' z ' + info.total : '0 z 0');
        nav.append(label);
        const first = Math.max(1, Math.min(info.page - 2, info.pages - 4));
        const numbers = Array.from({length: Math.min(5, info.pages)}, (_, i) => [String(first + i), first + i]);
        for (const [title, target] of [['‹', info.page - 1], ...numbers, ['›', info.page + 1]]) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = title;
            button.setAttribute('aria-label', title === '‹' ? 'Poprzednia strona' : title === '›' ? 'Następna strona' : 'Strona ' + title);
            if (target === info.page) button.setAttribute('aria-current', 'page');
            button.disabled = target === info.page || target < 1 || target > info.pages;
            button.addEventListener('click', () => {
                if (loading) return;
                onPageChange(target);
                load(true, targetList);
            });
            nav.append(button);
        }
        targetList.append(nav);
    }

    async function load(scrollToTop = false, scrollTarget = list) {
        if (loading) return;
        loading = true;
        refreshButton.disabled = true;
        try {
            const [statusResponse, dataResponse] = await Promise.all([
                (window.OSRS_ADMIN_STATUS ? window.OSRS_ADMIN_STATUS.fetchStatus() : fetch('/api/admin/status', { cache: 'no-store' })),
                fetch('/api/clan/achievements?dropPage=' + dropPage + '&collectionPage=' + collectionPage, { cache: 'no-store' })
            ]);
            if (statusResponse.ok) {
                const status = await statusResponse.json();
                isAdmin = status.isAdmin === true;
            } else {
                isAdmin = false;
            }
            const data = await dataResponse.json();
            if (!dataResponse.ok) throw new Error(data.error || 'Nie udalo sie pobrac danych.');
            renderWeeklyDrop(data.weeklyBestDrop || null, data.weeklyBestEntryCount || 0);
            renderWeeklyStats(data.weeklyDropStats || null, data.weeklyDropDetails || [], data.weeklyAggregateRecord || null);
            renderMonthlyTop(data.monthlyTopDropper || null, data.monthlyDropDetails || [], data.monthlyTopEntryCount || 0);
            const achievements = Array.isArray(data.achievements) ? data.achievements : [];
            renderAchievements(achievements.filter(item => item.category !== 'COLLECTION_LOG'));
            if (data.dropPagination) dropPage = data.dropPagination.page;
            renderDropPagination(data.dropPagination, list, page => { dropPage = page; }, 'Strony dropów');
            renderCollectionLog(achievements);
            if (data.collectionPagination) collectionPage = data.collectionPagination.page;
            renderDropPagination(data.collectionPagination, collectionLog, page => { collectionPage = page; }, 'Strony Collection Log');
            if (scrollToTop === true) scrollTarget.scrollTop = 0;
            renderGallery(Array.isArray(data.drops) ? data.drops : []);
        } catch (error) {
            state(weeklyDrop, 'Nie udalo sie pobrac Dropu tygodnia.', true);
            state(list, error.message || 'Nie udalo sie pobrac osiagniec.', true);
            state(collectionLog, 'Collection Log jest chwilowo niedostepny.', true);
            clearGalleryPreviews();
            state(gallery, 'Galeria jest chwilowo niedostepna.', true);
        } finally {
            loading = false;
            refreshButton.disabled = false;
            if (reloadAfterReset) {
                reloadAfterReset = false;
                void load();
            }
        }
    }

    window.addEventListener('mennica:clan-reset', event => {
        if (event.detail?.mode === 'all') {
            dropPage = 1;
            collectionPage = 1;
        }
        if (loading) reloadAfterReset = true;
        else void load();
    });
    setRankingTab();
    refreshButton.addEventListener('click', () => load());
    load();
})();
