/* ==========================================================================
 * PUBLIC CHAT — logika i autoryzacja okna czatu.
 *
 * Odpowiedzialność: render wiadomości, wysyłanie/usuwanie, logowanie admina
 * i DJ, pisanie pod sparowanym nickiem, zegar, zwijanie oraz zmiana rozmiaru okna czatu.
 * DOM root: #osrsChat. Wszystkie selektory DOM tego modułu dotyczą czatu.
 * Zależności: OSRS_CORE (escape/format/toast) i OSRS_TABS.news (autoryzacja
 * administratora). Oba obiekty są dostarczane wcześniej przez site.js.
 * Publiczne API: window.OSRS_AUTH_CHAT; legacy inline handlers na window.
 * Inicjalizacja: init() wywoływane przez initAllOsrsModules po DOMContentLoaded.
 *
 * Nie modyfikuj DOM radia ani zakładek. Komunikacja z panelem News ogranicza
 * się do metod isUnlocked(), verifyPassword() i lockAdmin().
 * ========================================================================== */
'use strict';

// =========================================================================
        // CZAT OSRS (LOGOWANIE HASLEM ADMINA BEZPOSREDNIO W OKNIE CZATU)
        // =========================================================================
        const OSRS_AUTH_CHAT = Object.freeze((() => {
            const CHAT_NICK = '30zl';
            // Resolve children only inside this module; never touch another widget.
            function chatElement(id) {
                return document.getElementById('osrsChat')?.querySelector('#' + id) ?? null;
            }
            let isChatUnlocked = false;
            const chatMessagesData = [];
            let chatRefreshTimer = null;
            let chatClockTimer = null;
            let chatLoading = false, chatLoadPending = false;

            let isDJChatUnlocked = false;
            let pairedNick = null;
            let roleLoginOpen = false;
            let renderedMode = null;
            let sending = false;
            function chatMode() {
                if (isChatUnlocked) return 'admin';
                if (pairedNick && !roleLoginOpen) return 'paired';
                if (isDJChatUnlocked) return 'dj';
                return 'login';
            }
            let commandSuggestionIndex = -1;

            function hideCommandSuggestions() {
                const list = chatElement('chatCommandSuggestions');
                if (list) { list.hidden = true; list.replaceChildren(); }
                commandSuggestionIndex = -1;
            }

            function refreshCommandSuggestions() {
                const input = chatElement('chatInput');
                const list = chatElement('chatCommandSuggestions');
                if (!input || !list || !window.OSRS_CHAT_COMMANDS) return;
                const value = input.value.trimStart();
                if (!value.startsWith('/') || value.includes(' ')) { hideCommandSuggestions(); return; }
                const suggestions = window.OSRS_CHAT_COMMANDS.suggestions(value, isChatUnlocked);
                if (!suggestions.length) { hideCommandSuggestions(); return; }
                list.replaceChildren();
                suggestions.forEach((command, index) => {
                    const option = document.createElement('button');
                    option.type = 'button';
                    option.className = 'chat-command-option';
                    option.setAttribute('role', 'option');
                    option.setAttribute('aria-selected', String(index === commandSuggestionIndex));
                    const name = document.createElement('strong');
                    name.textContent = command.usage;
                    const description = document.createElement('span');
                    description.textContent = command.description;
                    option.append(name, description);
                    option.addEventListener('mousedown', event => event.preventDefault());
                    option.addEventListener('click', () => {
                        input.value = command.insertText;
                        hideCommandSuggestions();
                        input.focus();
                    });
                    list.appendChild(option);
                });
                list.hidden = false;
                commandSuggestionIndex = -1;
            }

            function initChatCommands() {
                const input = chatElement('chatInput');
                if (!input || input.dataset.commandsInitialized === 'true') return;
                input.dataset.commandsInitialized = 'true';
                input.addEventListener('input', () => {
                    if (chatMode() === 'login') {
                        input.type = input.value.startsWith('/') ? 'text' : 'password';
                    }
                    refreshCommandSuggestions();
                });
                input.addEventListener('keydown', event => {
                    const list = chatElement('chatCommandSuggestions');
                    if (!list || list.hidden) return;
                    const options = [...list.querySelectorAll('.chat-command-option')];
                    if (!options.length) return;
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        commandSuggestionIndex = event.key === 'ArrowDown'
                            ? (commandSuggestionIndex + 1) % options.length
                            : (commandSuggestionIndex <= 0 ? options.length - 1 : commandSuggestionIndex - 1);
                        options.forEach((option, index) => option.setAttribute('aria-selected', String(index === commandSuggestionIndex)));
                    } else if (event.key === 'Enter' && commandSuggestionIndex >= 0) {
                        event.preventDefault();
                        options[commandSuggestionIndex].click();
                    } else if (event.key === 'Escape') {
                        hideCommandSuggestions();
                    }
                });
            }

            async function runChatCommand(content) {
                if (!content.startsWith('/')) return false;
                const input = chatElement('chatInput');
                hideCommandSuggestions();
                if (input) {
                    input.value = '';
                    if (chatMode() === 'login') input.type = 'password';
                }
                try {
                    const handled = await window.OSRS_CHAT_COMMANDS.execute(
                        content, isChatUnlocked,
                        message => OSRS_CORE.showToast(message)
                    );
                    return handled;
                } catch (error) {
                    OSRS_CORE.showToast(error.message || 'Nie udalo sie wykonac komendy.');
                    return true;
                }
            }

            function renderAuth() {
                const chatInput = chatElement('chatInput');
                const chatSendBtn = chatElement('chatSendBtn');
                const chatUserLabel = chatElement('chatUserLabel');
                const chatLogoutBtn = chatElement('chatLogoutBtn');
                const roleButton = chatElement('chatRoleLoginBtn');
                if (!chatInput || !chatSendBtn || !chatUserLabel) return;
                const mode = chatMode();
                // Never expose or send a draft password as a public message
                // when pairing completes, expires or roles change mid-typing.
                if (mode !== renderedMode) {
                    chatInput.value = '';
                    hideCommandSuggestions();
                    renderedMode = mode;
                }
                if (chatLogoutBtn) chatLogoutBtn.hidden = !(isChatUnlocked || isDJChatUnlocked);
                if (roleButton) {
                    roleButton.hidden = !pairedNick || isChatUnlocked || isDJChatUnlocked;
                    roleButton.textContent = roleLoginOpen ? 'Wroc' : 'Admin/DJ';
                    roleButton.title = roleLoginOpen ? 'Wroc do pisania na czacie' : 'Zaloguj jako administrator lub DJ';
                    roleButton.disabled = sending;
                }
                chatInput.disabled = sending || mode === 'dj';
                chatSendBtn.disabled = sending || mode === 'dj';
                if (mode === 'admin' || mode === 'paired') {
                    const nick = mode === 'admin' ? CHAT_NICK : pairedNick;
                    window.OSRS_CLAN_RANKS.set(chatUserLabel, nick, nick + ':');
                    chatInput.type = 'text';
                    chatInput.autocomplete = 'off';
                    chatInput.placeholder = 'Napisz wiadomosc (np. wave:Super!)...';
                    chatInput.title = 'Wiadomosc publiczna';
                    chatSendBtn.textContent = 'Wyslij';
                } else if (mode === 'dj') {
                    chatUserLabel.textContent = 'DJ:';
                    chatInput.type = 'text';
                    chatInput.placeholder = 'Zalogowano jako DJ — dostep tylko do radia';
                    chatInput.title = 'Sparuj RuneLite, aby pisac pod swoim nickiem.';
                    chatSendBtn.textContent = 'DJ';
                } else {
                    chatUserLabel.textContent = 'Haslo:';
                    chatInput.type = chatInput.value.startsWith('/') ? 'text' : 'password';
                    chatInput.autocomplete = 'current-password';
                    chatInput.placeholder = pairedNick ? 'Wpisz haslo admina lub DJ...' : 'Sparuj RuneLite lub wpisz haslo admina/DJ';
                    chatInput.title = 'Polacz z strona Mennicy w RuneLite, aby pisac na czacie. Po aktualizacji starsze parowanie wymaga jednorazowego ponownego polaczenia.';
                    chatSendBtn.textContent = 'Zaloguj';
                }
            }

            function updatePairedNick(nick) {
                const next = /^[A-Za-z0-9 _-]{1,12}$/.test(nick || '') ? nick : null;
                if (pairedNick === next) return;
                pairedNick = next;
                if (!pairedNick) roleLoginOpen = false;
                renderAuth();
            }

            function notifyAdminAuthChange() {
                window.dispatchEvent(new CustomEvent('osrs-admin-auth-change', { detail: { authenticated: isChatUnlocked } }));
            }

            function setAdminChatAccess(unlocked) {
                const changed = isChatUnlocked !== Boolean(unlocked);
                isChatUnlocked = Boolean(unlocked);
                if (isChatUnlocked) {
                    isDJChatUnlocked = false;
                    roleLoginOpen = false;
                }
                renderAuth();
                if (changed) renderChatMessages();
                notifyAdminAuthChange();
            }

            function setDJChatAccess(unlocked) {
                isDJChatUnlocked = Boolean(unlocked) && !isChatUnlocked;
                if (isDJChatUnlocked) roleLoginOpen = false;
                renderAuth();
                notifyAdminAuthChange();
            }

            function formatOsrsText(rawText) {
                let text = OSRS_CORE.escapeHtml(OSRS_CORE.stripPolishDiacritics(rawText));
                let classes = ['chat-msg-text'];
                let inlineStyle = '';

                const prefixes = [
                    { prefix: 'wave:', className: 'osrs-wave' },
                    { prefix: 'flash1:', className: 'osrs-flash1' },
                    { prefix: 'glow1:', className: 'osrs-glow1' },
                    { prefix: 'red:', style: 'color: #cc0000;' },
                    { prefix: 'green:', style: 'color: #007a00;' },
                    { prefix: 'cyan:', style: 'color: #007a7a;' },
                    { prefix: 'purple:', style: 'color: #6a0dad;' }
                ];

                let changed = true;
                while (changed) {
                    changed = false;
                    for (const p of prefixes) {
                        if (text.toLowerCase().startsWith(p.prefix)) {
                            text = text.slice(p.prefix.length);
                            if (p.className) classes.push(p.className);
                            if (p.style) inlineStyle += p.style;
                            changed = true;
                        }
                    }
                }

                return `<span class="${classes.join(' ')}" style="${inlineStyle}">${text}</span>`;
            }

            function updateChatClock() {
                const clock = chatElement('chatClock');
                if (!clock) return;
                clock.textContent = new Intl.DateTimeFormat('pl-PL', {
                    hour: '2-digit',
                    minute: '2-digit'
                }).format(new Date());
            }

            function renderChatMessages() {
                const box = chatElement('chatMessages');
                if (!box) return;
                box.innerHTML = chatMessagesData.map(m => `
                    <div class="chat-line">
                        <span class="chat-user">${window.OSRS_CLAN_RANKS.html(m.username || 'Guest', OSRS_CORE.stripPolishDiacritics(m.username || 'Guest'))}:</span> ${formatOsrsText(m.content || '')}
                        ${isChatUnlocked ? `<button type="button" class="chat-delete-btn" data-chat-delete="${Number(m.id)}" title="Usuń wiadomość" aria-label="Usuń wiadomość">X</button>` : ''}
                    </div>
                `).join('');
                box.querySelectorAll('[data-chat-delete]').forEach(button => {
                    button.addEventListener('click', () => deleteChatMessage(button.dataset.chatDelete));
                });
                box.scrollTop = box.scrollHeight;
                const clearBtn = chatElement('chatClearBtn');
                if (clearBtn) clearBtn.hidden = !isChatUnlocked;
            }

            let lastChatSnapshotAt=0;
            async function loadChatMessages() {
                if (chatLoading) { if(window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true)chatLoadPending=true; return; }
                chatLoading = true;
                try {
                    const response = await fetch('/api/chat', {
                        method: 'GET',
                        cache: 'no-store',
                        credentials: 'same-origin',
                        ...(window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true?{signal:AbortSignal.timeout(10000)}:{})
                    });
                    if (!response.ok) throw new Error('HTTP ' + response.status);
                    const messages = await response.json();
                    if (!Array.isArray(messages)) throw new Error('Nieprawidłowa odpowiedź serwera.');
                    updatePairedNick(response.headers.get('X-Mennica-Chat-Nick'));
                    chatMessagesData.splice(0, chatMessagesData.length, ...messages);
                    renderChatMessages();
                    lastChatSnapshotAt=Date.now();
                    return true;
                } catch (error) {
                    const box = chatElement('chatMessages');
                    if (box && !chatMessagesData.length) {
                        box.innerHTML = '<div class="chat-line">Nie udało się połączyć z czatem. Spróbuj ponownie później.</div>';
                    }
                    console.error('OSRS chat load error:', error);
                    return false;
                } finally {
                    chatLoading = false;
                    if(chatLoadPending){chatLoadPending=false;void loadChatMessages();}
                }
            }

            async function deleteChatMessage(id) {
                if (!isChatUnlocked || !id || !window.confirm('Usunąć tę wiadomość z czatu?')) return;
                try {
                    const response = await fetch('/api/chat', {
                        method: 'DELETE',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'same-origin',
                        body: JSON.stringify({ id: Number(id) })
                    });
                    const result = await response.json().catch(() => ({}));
                    if (!response.ok) throw new Error(result.error || 'Nie udało się usunąć wiadomości.');
                    await loadChatMessages();
                } catch (error) {
                    OSRS_CORE.showToast(error.message || 'Błąd usuwania wiadomości.');
                }
            }

            async function clearChatMessages() {
                if (!isChatUnlocked || !window.confirm('Usunąć WSZYSTKIE dotychczasowe wiadomości z czatu? Tej operacji nie można cofnąć.')) return;
                try {
                    const response = await fetch('/api/chat', {
                        method: 'DELETE',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'same-origin',
                        body: JSON.stringify({ all: true })
                    });
                    const result = await response.json().catch(() => ({}));
                    if (!response.ok) throw new Error(result.error || 'Nie udało się wyczyścić czatu.');
                    await loadChatMessages();
                    OSRS_CORE.showToast('Historia czatu została wyczyszczona.');
                } catch (error) {
                    OSRS_CORE.showToast(error.message || 'Błąd czyszczenia czatu.');
                }
            }

            async function sendChatMessage(event) {
                event.preventDefault();

                const input = chatElement('chatInput');
                if (!input || input.disabled || sending) return;
                const content = input.value.trim();
                if (!content) return;
                const mode = chatMode();
                if (content.startsWith('/')) { await runChatCommand(content); return; }

                sending = true;
                renderAuth();
                try {
                    if (mode === 'login') {
                        // This explicit password mode cannot fall through to POST /api/chat.
                        input.value = '';
                        if (OSRS_TABS && OSRS_TABS.news && typeof OSRS_TABS.news.verifyPassword === 'function') {
                            const ok = await OSRS_TABS.news.verifyPassword(content);
                            if (ok) {
                                OSRS_CORE.showToast('Zalogowano jako administrator.');
                                return;
                            }
                        }
                        const response = await fetch('/api/dj/login', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'same-origin',
                            body: JSON.stringify({ password: content })
                        });
                        const result = await response.json().catch(() => ({}));
                        if (!response.ok) throw new Error(result.error || 'Nieprawidłowe hasło administratora lub DJ.');
                        setDJChatAccess(true);
                        if(window.OSRS_AUTH_STATUS_EVENTS_ENABLED===true)window.OSRS_RADIO_AUTH_CHANGED?.();
                        else if(window.OSRS_ADMIN_HIDDEN_PAUSE_ENABLED===true)window.OSRS_RADIO_AUTH_REFRESH?.();
                        OSRS_CORE.showToast(pairedNick ? 'Zalogowano jako DJ. Czat uzywa sparowanego nicku.' : 'Zalogowano jako DJ. Dostep wylacznie do radia.');
                        return;
                    }

                    const response = await fetch('/api/chat', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'same-origin',
                        body: JSON.stringify({
                            content: OSRS_CORE.stripPolishDiacritics(content),
                            asAdmin: mode === 'admin',
                            ...(mode === 'paired' ? { expectedNick: pairedNick } : {})
                        })
                    });
                    const result = await response.json().catch(() => ({}));
                    if (!response.ok) {
                        if (response.status === 401) {
                            if (mode === 'admin') {
                                setAdminChatAccess(false);
                                window.OSRS_RADIO_AUTH_REFRESH?.();
                            } else {
                                updatePairedNick(null);
                            }
                        }
                        if (response.status === 401 || response.status === 409) await loadChatMessages();
                        throw new Error(result.error || 'Nie udało się wysłać wiadomości.');
                    }
                    input.value = '';
                    await loadChatMessages();
                } catch (error) {
                    OSRS_CORE.showToast(error.message || 'Błąd wysyłania wiadomości.');
                } finally {
                    sending = false;
                    renderAuth();
                    if (!input.disabled) input.focus();
                }
            }

            function toggleChat() {
                const chat = document.getElementById('osrsChat');
                const toggleText = chatElement('chatToggleText');
                const toggleButton = chatElement('chatToggleButton');
                if (!chat || !toggleText) return;
                chat.classList.toggle('minimized');
                const isMinimized = chat.classList.contains('minimized');
                toggleText.textContent = isMinimized ? '+' : '−';
                if (toggleButton) {
                    toggleButton.setAttribute('aria-expanded', String(!isMinimized));
                    toggleButton.setAttribute('aria-label', isMinimized ? 'Rozwiń czat' : 'Zwiń czat');
                }
                if (!isMinimized) {
                    const box = chatElement('chatMessages');
                    if (box) box.scrollTop = box.scrollHeight;
                }
            }

            function initChatResize() {
                const chat = document.getElementById('osrsChat');
                const handle = chatElement('chatResizeHandle');
                const body = chatElement('chatMessages');
                if (!chat || !handle || !body || handle.dataset.bound === '1') return;
                handle.dataset.bound = '1';

                let isResizing = false;
                let startX = 0;
                let startY = 0;
                let startWidth = 0;
                let startHeight = 0;

                const onStart = (clientX, clientY) => {
                    isResizing = true;
                    startX = clientX;
                    startY = clientY;
                    startWidth = chat.offsetWidth;
                    startHeight = body.offsetHeight;
                };

                const onMove = (clientX, clientY) => {
                    if (!isResizing) return;
                    const newWidth = Math.min(window.innerWidth - 28, Math.max(300, startWidth + (clientX - startX)));
                    const newHeight = Math.min(420, Math.max(70, startHeight + (startY - clientY)));
                    chat.style.width = newWidth + 'px';
                    body.style.height = newHeight + 'px';
                };

                const onEnd = () => {
                    isResizing = false;
                };

                handle.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onStart(e.clientX, e.clientY);
                });
                window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
                window.addEventListener('mouseup', onEnd);

                handle.addEventListener('touchstart', (e) => {
                    if (!e.touches.length) return;
                    e.stopPropagation();
                    onStart(e.touches[0].clientX, e.touches[0].clientY);
                }, { passive: true });
                window.addEventListener('touchmove', (e) => {
                    if (!isResizing || !e.touches.length) return;
                    onMove(e.touches[0].clientX, e.touches[0].clientY);
                }, { passive: true });
                window.addEventListener('touchend', onEnd);
            }

            window.toggleChat = toggleChat;
            window.sendChatMessage = sendChatMessage;
            window.clearChatMessages = clearChatMessages;
            window.logoutAdmin = async function() {
                if (isChatUnlocked) {
                    if (OSRS_TABS && OSRS_TABS.news && typeof OSRS_TABS.news.lockAdmin === 'function') {
                        await OSRS_TABS.news.lockAdmin();
                    }
                    return;
                }
                if (isDJChatUnlocked) {
                    try {
                        const response = await fetch('/api/dj/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' });
                        const result = await response.json().catch(() => ({}));
                        if (!response.ok) throw new Error(result.error || 'Nie udało się wylogować DJ.');
                        isDJChatUnlocked = false;
                        renderAuth();
                        OSRS_CORE.showToast('Wylogowano z konta DJ.');
                        if(window.OSRS_AUTH_STATUS_EVENTS_ENABLED===true)window.OSRS_RADIO_AUTH_CHANGED?.();
                        else if (window.OSRS_RADIO_AUTH_REFRESH) window.OSRS_RADIO_AUTH_REFRESH();
                    } catch (error) {
                        OSRS_CORE.showToast(error.message || 'Błąd wylogowania DJ.');
                    }
                }
            };

            const api = Object.freeze({
                setAdminChatAccess,
                setDJChatAccess,
                isAdminUnlocked() { return isChatUnlocked; },
                init() {
                    if (!document.getElementById('osrsChat')) return;
                    if (OSRS_TABS && OSRS_TABS.news && typeof OSRS_TABS.news.isUnlocked === 'function') {
                        isChatUnlocked = Boolean(OSRS_TABS.news.isUnlocked());
                    }
                    renderAuth();
                    notifyAdminAuthChange();
                    initChatCommands();
                    const roleButton = chatElement('chatRoleLoginBtn');
                    if (roleButton && roleButton.dataset.bound !== '1') {
                        roleButton.dataset.bound = '1';
                        roleButton.addEventListener('click', () => {
                            if (sending || !pairedNick || isChatUnlocked || isDJChatUnlocked) return;
                            roleLoginOpen = !roleLoginOpen;
                            renderAuth();
                            chatElement('chatInput')?.focus();
                        });
                        window.addEventListener('mennica-radio-paired', loadChatMessages);
                    }
                    if (!chatRefreshTimer) {
                        if (window.OSRS_REALTIME_CHAT_ENABLED === true &&
                            window.OSRS_REALTIME && window.OSRS_REALTIME_POLLING) {
                            const polling = window.OSRS_REALTIME_POLLING.create({
                                refresh: loadChatMessages, fallbackMs: 10000, reuseInFlightOnDisconnect:true, healthyMs: window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true?300000:60000, retryOnError:window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true,
                                healthySpreadMs: window.OSRS_REALTIME_POLL_SPREAD_ENABLED === true ? 6000 : 0
                            });
                            const realtime = window.OSRS_REALTIME_SHARED || window.OSRS_REALTIME;
                            let chatRealtimeAvailable=false;
                            const client = realtime.createClient({
                                onInvalidate(topic) { if (topic === 'chat') polling.invalidate(); },
                                onAvailability(value) { chatRealtimeAvailable=value===true; polling.setAvailable(value); }
                            });
                            chatRefreshTimer = { polling, client };
                            polling.start();
                            client.start();
                            if(window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true)document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!chatLoading&&(Date.now()<lastChatSnapshotAt||Date.now()-lastChatSnapshotAt>=(chatRealtimeAvailable?60000:10000)))polling.invalidate();});
                        } else {
                            loadChatMessages();
                            chatRefreshTimer = window.setInterval(loadChatMessages, 10000);
                        }
                    } else {
                        loadChatMessages();
                    }
                    updateChatClock();
                    if (!chatClockTimer) {
                        chatClockTimer = window.setInterval(updateChatClock, 1000);
                    }
                    initChatResize();
                }
            });
            window.OSRS_AUTH_CHAT = api;
            return api;
        })());
