/* ==========================================================================
 * TAB MODULE: NEWS — News board and administrator controls.
 *
 * Dependency: OSRS_CORE from site.js and OSRS_TABS_REGISTRY from tabs.js.
 * Registration: owns only OSRS_TABS_REGISTRY.news.
 * DOM scope: its panel root (#panel-news) and related controls/tables.
 * Keep data fetching, rendering and local state inside this module.
 * ========================================================================== */
'use strict';

OSRS_TABS_REGISTRY.news = OSRS_CORE.safeModule('news', (() => {
            const dom = OSRS_CORE.createPanelScope('panel-news');
            const STORAGE_POSTS_KEY = 'mennica_osrs_news_posts_v1';
            const STORAGE_PASS_KEY = 'mennica_osrs_news_admin_pass_v1';
            const DEFAULT_ADMIN_PASS = 'osrsadmin123';
            const ADMIN_DISCORD_IDS = [];

            let isAdminUnlocked = false;
            let selectedImageData = '';
            let postsList = [];

            function hasHttpBackend() {
                return /^https?:$/i.test(window.location.protocol);
            }

            function getSavedAdminPass() {
                try {
                    return localStorage.getItem(STORAGE_PASS_KEY) || DEFAULT_ADMIN_PASS;
                } catch (e) {
                    return DEFAULT_ADMIN_PASS;
                }
            }

            function saveLocalPosts(list) {
                try {
                    localStorage.setItem(STORAGE_POSTS_KEY, JSON.stringify(list));
                } catch (e) {}
            }

            function loadLocalPosts() {
                try {
                    const parsed = JSON.parse(localStorage.getItem(STORAGE_POSTS_KEY) || '[]');
                    return Array.isArray(parsed) ? parsed : [];
                } catch (e) {
                    return [];
                }
            }

            function checkDiscordAdminAccess() {
                try {
                    const savedUser = JSON.parse(localStorage.getItem('osrsDiscordUser') || 'null');
                    if (savedUser && savedUser.id && ADMIN_DISCORD_IDS.includes(String(savedUser.id))) {
                        isAdminUnlocked = true;
                    }
                } catch (e) {}
            }

            function updateAdminUi() {
                checkDiscordAdminAccess();
                const loginBox = dom.byId('newsAdminLoginBox');
                const editorBox = dom.byId('newsAdminEditorBox');
                const toggleBtn = dom.byId('btnToggleNewsAdmin');
                const wrapper = dom.byId('newsAdminWrapper');
                if (toggleBtn) {
                    toggleBtn.style.display = isAdminUnlocked ? 'inline-block' : 'none';
                }
                if (wrapper && !isAdminUnlocked) {
                    wrapper.style.display = 'none';
                }
                if (loginBox && editorBox) {
                    if (isAdminUnlocked) {
                        loginBox.style.display = 'none';
                        editorBox.style.display = 'block';
                    } else {
                        loginBox.style.display = 'flex';
                        editorBox.style.display = 'none';
                    }
                }
                if (window.OSRS_AUTH_CHAT && typeof window.OSRS_AUTH_CHAT.setAdminChatAccess === 'function') {
                    window.OSRS_AUTH_CHAT.setAdminChatAccess(isAdminUnlocked);
                }
                renderPosts();
            }

            function toggleAdminBar() {
                if (!isAdminUnlocked) {
                    OSRS_CORE.showToast('Wpisz haslo admina na czacie w lewym dolnym rogu!');
                    return;
                }
                const wrapper = dom.byId('newsAdminWrapper');
                if (!wrapper) return;
                const willShow = wrapper.style.display === 'none';
                wrapper.style.display = willShow ? 'block' : 'none';
                if (willShow) updateAdminUi();
            }

            async function verifyPassword(rawPassword) {
                const typed = String(rawPassword || '').trim();
                if (!typed) return false;

                if (hasHttpBackend()) {
                    try {
                        const response = await fetch('/api/admin/login', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ password: typed })
                        });
                        if (response.ok) {
                            isAdminUnlocked = true;
                            updateAdminUi();
                            if(window.OSRS_AUTH_STATUS_EVENTS_ENABLED===true)window.OSRS_RADIO_AUTH_CHANGED?.();
                            return true;
                        }
                    } catch (e) {}
                }

                if (window.OSRS_AUTH_STATUS_EVENTS_ENABLED===true && hasHttpBackend()) return false;
                if (typed === getSavedAdminPass()) {
                    isAdminUnlocked = true;
                    updateAdminUi();
                    return true;
                }
                return false;
            }

            async function unlockAdmin() {
                const input = dom.byId('newsAdminPasswordInput');
                if (!input) return;
                const typed = input.value.trim();
                if (!typed) {
                    OSRS_CORE.showToast('Wpisz haslo administratora!');
                    return;
                }

                const ok = await verifyPassword(typed);
                if (ok) {
                    input.value = '';
                    OSRS_CORE.showToast('Zalogowano jako administrator oraz DJ radia! Możesz pauzować i pomijać utwory.');
                } else {
                    OSRS_CORE.showToast('Nieprawidlowe haslo administratora!');
                }
            }

            async function lockAdmin() {
                try {
                    const response = await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' });
                    if (!response.ok) throw new Error('Nie udało się unieważnić sesji administratora.');
                } catch (error) {
                    OSRS_CORE.showToast(error.message || 'Błąd wylogowania. Spróbuj ponownie.');
                    return false;
                }
                isAdminUnlocked = false;
                updateAdminUi();
                if(window.OSRS_AUTH_STATUS_EVENTS_ENABLED===true)window.OSRS_RADIO_AUTH_CHANGED?.();
                OSRS_CORE.showToast('Wylogowano z panelu administratora, czatu i DJ radia.');
                return true;
            }

            function changeAdminPassword() {
                if (!isAdminUnlocked) return;
                const candidate = dom.byId('newsPostTitleInput')?.value.trim();
                if (candidate && candidate.length >= 4) {
                    try {
                        localStorage.setItem(STORAGE_PASS_KEY, candidate);
                    } catch (e) {}
                    dom.byId('newsPostTitleInput').value = '';
                    OSRS_CORE.showToast('Zapisano nowe haslo administratora!');
                } else {
                    OSRS_CORE.showToast('Wpisz nowe haslo (min. 4 znaki) w pole Tytul i kliknij Zmien haslo.');
                }
            }

            function compressImageToDataUrl(file) {
                return new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onerror = () => reject(new Error('Blad odczytu pliku'));
                    reader.onload = ev => {
                        const img = new Image();
                        img.onerror = () => reject(new Error('Nieprawidlowy format obrazu'));
                        img.onload = () => {
                            const maxDim = 960;
                            let w = img.width;
                            let h = img.height;
                            if (w > maxDim || h > maxDim) {
                                if (w > h) {
                                    h = Math.round((h * maxDim) / w);
                                    w = maxDim;
                                } else {
                                    w = Math.round((w * maxDim) / h);
                                    h = maxDim;
                                }
                            }
                            const canvas = document.createElement('canvas');
                            canvas.width = w;
                            canvas.height = h;
                            const ctx = canvas.getContext('2d');
                            ctx.drawImage(img, 0, 0, w, h);
                            resolve(canvas.toDataURL('image/jpeg', 0.82));
                        };
                        img.src = ev.target.result;
                    };
                    reader.readAsDataURL(file);
                });
            }

            async function handleImageFileSelect(event) {
                const file = event?.target?.files?.[0];
                if (!file) return;
                try {
                    const dataUrl = await compressImageToDataUrl(file);
                    selectedImageData = dataUrl;
                    const urlInput = dom.byId('newsPostUrlInput');
                    if (urlInput) urlInput.value = '';
                    const preview = dom.byId('newsPostPreviewImg');
                    if (preview) {
                        preview.src = dataUrl;
                        preview.style.display = 'block';
                    }
                    OSRS_CORE.showToast('Zaladowano zdjecie z dysku!');
                } catch (err) {
                    OSRS_CORE.showToast('Nie udalo sie wczytac zdjecia.');
                }
            }

            function handleImageUrlInput(event) {
                const url = (event?.target?.value || '').trim();
                selectedImageData = url;
                const preview = dom.byId('newsPostPreviewImg');
                if (!preview) return;
                if (url) {
                    preview.src = url;
                    preview.style.display = 'block';
                } else {
                    preview.style.display = 'none';
                    preview.removeAttribute('src');
                }
            }

            function resetForm() {
                const titleEl = dom.byId('newsPostTitleInput');
                const fileEl = dom.byId('newsPostFileInput');
                const urlEl = dom.byId('newsPostUrlInput');
                const capEl = dom.byId('newsPostCaptionInput');
                const preview = dom.byId('newsPostPreviewImg');
                if (titleEl) titleEl.value = '';
                if (fileEl) fileEl.value = '';
                if (urlEl) urlEl.value = '';
                if (capEl) capEl.value = '';
                selectedImageData = '';
                if (preview) {
                    preview.style.display = 'none';
                    preview.removeAttribute('src');
                }
            }

            function renderPosts() {
                const listEl = dom.byId('newsListContainer');
                const statusEl = dom.byId('newsSyncStatus');
                if (!listEl) return;

                if (statusEl) {
                    statusEl.textContent = `Wpisy: ${postsList.length}`;
                }

                if (!postsList || postsList.length === 0) {
                    listEl.innerHTML = `
                        <article class="news-glass-card no-image is-empty">
                            <div class="news-glass-content">
                                <h3 class="news-glass-title">Brak wpisow</h3>
                                <p class="news-glass-body">Kliknij "Panel Admina" u gory, aby dodac pierwsze zdjecie z podpisem.</p>
                            </div>
                        </article>
                    `;
                    return;
                }

                const sorted = [...postsList].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                listEl.innerHTML = sorted.map(post => {
                    const displayTitle = OSRS_CORE.stripPolishDiacritics(post.title || '');
                    const hasImage = Boolean(post.imageUrl);
                    const imgHtml = hasImage
                        ? `<div class="news-glass-media">
                               <img src="${OSRS_CORE.escapeHtml(post.imageUrl)}" loading="lazy" onerror="this.onerror=null;this.src='https://placehold.co/800x500/2b241b/c2b29b?text=Brak+zdjecia';" alt="${OSRS_CORE.escapeHtml(displayTitle || 'Zdjecie')}">
                           </div>`
                        : '';
                    const titleHtml = displayTitle
                        ? `<h3 class="news-glass-title">${OSRS_CORE.escapeHtml(displayTitle)}</h3>`
                        : '';
                    const deleteBtnHtml = isAdminUnlocked
                        ? `<button type="button" class="news-glass-delete" onclick="OSRS_TABS.news.deletePost('${OSRS_CORE.escapeHtml(post.id)}')">Usun</button>`
                        : '';

                    return `
                        <article class="news-glass-card${hasImage ? '' : ' no-image'}">
                            ${imgHtml}
                            <div class="news-glass-content">
                                <div class="news-glass-meta">
                                    <span class="news-glass-date">${OSRS_CORE.escapeHtml(post.dateLabel || '')}</span>
                                    ${deleteBtnHtml}
                                </div>
                                ${titleHtml}
                                <p class="news-glass-body">${OSRS_CORE.escapeHtml(OSRS_CORE.stripPolishDiacritics(post.caption || ''))}</p>
                            </div>
                        </article>
                    `;
                }).join('');
            }

            async function publishPost(event) {
                event.preventDefault();
                if (!isAdminUnlocked) {
                    OSRS_CORE.showToast('Brak uprawnien administratora!');
                    return;
                }

                const title = (dom.byId('newsPostTitleInput')?.value || '').trim();
                const caption = (dom.byId('newsPostCaptionInput')?.value || '').trim();
                const imageUrl = (selectedImageData || dom.byId('newsPostUrlInput')?.value || '').trim();

                if (!imageUrl) {
                    OSRS_CORE.showToast('Wybierz zdjecie z dysku lub podaj link URL!');
                    return;
                }
                if (!caption) {
                    OSRS_CORE.showToast('Wpisz podpis pod zdjeciem!');
                    return;
                }

                const now = new Date();
                const dateLabel = now.toLocaleDateString('pl-PL', {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit'
                });

                const newPost = {
                    id: 'post_' + Date.now(),
                    title,
                    caption,
                    imageUrl,
                    dateLabel,
                    createdAt: Date.now()
                };

                const btn = dom.byId('btnPublishNewsPost');
                if (btn) btn.disabled = true;

                try {
                    if (hasHttpBackend()) {
                        try {
                            const res = await fetch('/api/admin/news', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(newPost)
                            });
                            if (res.ok) {
                                await loadPosts();
                                resetForm();
                                OSRS_CORE.showToast('Opublikowano zdjecie z podpisem!');
                                return;
                            }
                        } catch (e) {}
                    }

                    postsList.unshift(newPost);
                    saveLocalPosts(postsList);
                    renderPosts();
                    resetForm();
                    OSRS_CORE.showToast('Opublikowano i zapisano zdjecie z podpisem!');
                } finally {
                    if (btn) btn.disabled = false;
                }
            }

            async function deletePost(postId) {
                if (!isAdminUnlocked || !postId) return;

                if (hasHttpBackend()) {
                    try {
                        const res = await fetch('/api/admin/news', {
                            method: 'DELETE',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: postId })
                        });
                        if (res.ok) {
                            await loadPosts();
                            OSRS_CORE.showToast('Usunieto wpis z zakladki Newsy.');
                            return;
                        }
                    } catch (e) {}
                }

                postsList = postsList.filter(p => p.id !== postId);
                saveLocalPosts(postsList);
                renderPosts();
                OSRS_CORE.showToast('Usunieto wpis z zakladki Newsy.');
            }

            async function loadPosts() {
                if (hasHttpBackend()) {
                    try {
                        const response = await fetch('/api/news', { cache: 'no-store' });
                        if (response.ok) {
                            const remote = await response.json();
                            if (Array.isArray(remote)) {
                                postsList = remote;
                                renderPosts();
                                return;
                            }
                        }
                    } catch (e) {}
                }
                postsList = loadLocalPosts();
                renderPosts();
            }

            async function initStorage() {
                checkDiscordAdminAccess();
                updateAdminUi();
                await loadPosts();
            }

            return {
                init: initStorage,
                isUnlocked: () => isAdminUnlocked,
                applyServerAuth(value){if(window.OSRS_AUTH_STATUS_EVENTS_ENABLED===true && isAdminUnlocked!==Boolean(value)){isAdminUnlocked=Boolean(value);updateAdminUi();}},
                verifyPassword,
                toggleAdminBar,
                unlockAdmin,
                lockAdmin,
                changeAdminPassword,
                handleImageFileSelect,
                handleImageUrlInput,
                resetForm,
                publishPost,
                deletePost
            };
        })());
