/* OSRS DUCK ANNOUNCEMENTS — ducks anchored to the top edge of the WOM leaderboard. */
'use strict';
(() => {
  const root = document.getElementById('osrsWomDucks');
  if (!root) return;
  const ducks = [...root.querySelectorAll('[data-duck-slot]')];
  const panel = document.getElementById('duckEditActions');
  const state = { announcements: { left: '', dragon: '', rune: '' }, version: '', timer: null };
  const slotMap = { '1': 'left', '2': 'dragon', '3': 'rune' };
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, c => c === 'Ł' ? 'L' : 'l');
  const durationFor = value => Math.min(11000, Math.max(5200, 3600 + value.length * 38));

  // Identical positions for every visitor; only the duck's facing direction varies.
  [16, 50, 84].forEach((x, index) => {
    const duck = ducks.find(item => item.dataset.duckSlot === String(index + 1));
    if (!duck) return;
    duck.style.setProperty('--duck-x', x + '%');
    duck.style.setProperty('--duck-direction', Math.random() < .5 ? '-1' : '1');
  });

  function updateAdminPanel(authenticated) {
    if (panel) panel.hidden = !authenticated;
  }
  window.addEventListener('osrs-admin-auth-change', event => {
    updateAdminPanel(Boolean(event.detail && event.detail.authenticated));
  });
  updateAdminPanel(Boolean(window.OSRS_AUTH_CHAT && typeof window.OSRS_AUTH_CHAT.isAdminUnlocked === 'function' && window.OSRS_AUTH_CHAT.isAdminUnlocked()));

  function hideAll() {
    ducks.forEach(duck => { const bubble = duck.querySelector('.osrs-wom-duck-speech'); if (bubble) { bubble.hidden = true; bubble.textContent = ''; bubble.classList.remove('is-speaking'); } });
  }
  function show(duck) {
    const message = state.announcements[slotMap[duck.dataset.duckSlot]];
    const bubble = duck.querySelector('.osrs-wom-duck-speech');
    if (!bubble || !message) return;
    bubble.textContent = message; bubble.hidden = false; bubble.classList.remove('is-speaking'); void bubble.offsetWidth; bubble.classList.add('is-speaking');
  }
  function startSequence() {
    if (state.timer) clearTimeout(state.timer);
    hideAll();
    let index = 0;
    const speakNext = () => {
      while (index < ducks.length && !state.announcements[slotMap[ducks[index].dataset.duckSlot]]) index++;
      if (index >= ducks.length) { state.timer = setTimeout(startSequence, 2500); return; }
      const duck = ducks[index++], message = state.announcements[slotMap[duck.dataset.duckSlot]];
      show(duck);
      state.timer = setTimeout(() => {
        const bubble = duck.querySelector('.osrs-wom-duck-speech');
        if (bubble) { bubble.hidden = true; bubble.classList.remove('is-speaking'); }
        state.timer = setTimeout(speakNext, 1100);
      }, durationFor(message));
    };
    speakNext();
  }
  async function loadAnnouncements() {
    try {
      const response = await fetch('/api/header-announcements', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const result = await response.json(), next = result.announcements || {};
      const normalized = { left: normalize(next.left), dragon: normalize(next.dragon), rune: normalize(next.rune) };
      const version = JSON.stringify(normalized);
      if (version === state.version) return;
      state.version = version; state.announcements = normalized; startSequence();
    } catch (_) { /* Keep last successfully loaded announcements during brief network failures. */ }
  }
  loadAnnouncements();
  window.setInterval(loadAnnouncements, 12000);
})();
