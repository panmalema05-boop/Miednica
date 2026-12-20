/* ==========================================================================
 * CHAT COMMANDS — registry of slash commands.
 * Public: /pomoc. Administrator-only: /ogloszenia, /kufer and /reset.
 * Permissions are checked in the UI for discoverability and again by Worker
 * for writes. Do not add a command here without implementing its action.
 * ========================================================================== */
(() => {
  'use strict';
  const commands = [
    {
      name: '/pomoc',
      insertText: '/pomoc',
      usage: '/pomoc',
      description: 'Lista dostepnych komend.',
      adminOnly: false,
      async execute({ notify }) {
        notify('Brak dodatkowych komend.');
      }
    },
    {
      name: '/ogloszenia',
      insertText: '/ogloszenia ',
      usage: '/ogloszenia <1|2|3> <tekst>',
      description: 'Ustaw pelny dialog jednej z trzech kaczek na belce leaderboardu.',
      adminOnly: true,
      async execute({ args, notify }) {
        const slotNumber = args.shift();
        const slots = { '1': 'left', '2': 'dragon', '3': 'rune' };
        const slot = slots[slotNumber], text = args.join(' ').trim();
        if (!slot || !text) throw new Error('Uzycie: /ogloszenia <1|2|3> <tekst>.');
        const response = await fetch('/api/header-announcements', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slot, text }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.success !== true) throw new Error(result.error || 'Nie udalo sie ustawic dialogu.');
        notify('Zapisano dialog kaczki ' + slotNumber + ': ' + result.text);
      }
    },
    {
      name: '/kufer',
      insertText: '/kufer ',
      usage: '/kufer <wartosc>',
      description: 'Ustaw wartosc kufra klanowego na tablicy ogloszen w grze.',
      adminOnly: true,
      async execute({ args, notify }) {
        const value = args.join(' ').trim();
        if (!value || value.length > 40 || /[<>\x00-\x1f\x7f]/.test(value)) throw new Error('Uzycie: /kufer <wartosc> (1-40 znakow).');
        const response = await fetch('/api/clan-coffer', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ value })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.success !== true) throw new Error(result.error || 'Nie udalo sie zapisac kufra.');
        notify('Kufer klanowy: ' + result.value);
      }
    },
    {
      name: '/reset',
      insertText: '/reset ',
      usage: '/reset <topweekly|allweekly|weeklyrecord|liczniki|all>',
      description: 'Resetuje statystyki; all usuwa tez wszystkie dropy, zdjecia i Collection Log.',
      adminOnly: true,
      async execute({ args, notify }) {
        const mode = String(args[0] || '').toLowerCase();
        if (args.length !== 1 || !['topweekly', 'allweekly', 'weeklyrecord', 'liczniki', 'all'].includes(mode)) {
          throw new Error('Uzycie: /reset <topweekly|allweekly|weeklyrecord|liczniki|all>.');
        }
        if (mode === 'all' && !window.confirm('UWAGA: /reset all trwale usunie wszystkie dropy, pety, zdjecia i Collection Log oraz wyzeruje liczniki. Kontynuowac?')) {
          notify('Anulowano reset.');
          return;
        }
        const response = await fetch('/api/admin/clan/weekly-reset', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, confirm: mode === 'all' })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.success !== true) throw new Error(result.error || 'Nie udalo sie wykonac resetu.');
        window.dispatchEvent(new CustomEvent('mennica:clan-reset', { detail: { mode } }));
        notify(mode === 'all' ? 'Usunieto wszystkie dropy, pety, zdjecia i Collection Log. Zresetowano liczniki.' : mode === 'liczniki' ? 'Zresetowano liczniki GP na stronie.' : mode === 'topweekly'
          ? 'Zresetowano Drop tygodnia.'
          : mode === 'allweekly'
            ? 'Zresetowano Drop tygodnia i laczna wartosc dropow.'
            : 'Zresetowano Nasz tygodniowy rekord.');
      }
    }

  ];

  window.OSRS_CHAT_COMMANDS = Object.freeze({
    suggestions(query, isAdmin) {
      const normalized = String(query || '').trim().toLowerCase();
      return commands.filter(command => (!command.adminOnly || isAdmin) &&
        (command.name.startsWith(normalized) || command.usage.toLowerCase().startsWith(normalized)));
    },
    async execute(raw, isAdmin, notify) {
      const parts = String(raw || '').trim().split(/\s+/);
      const name = (parts.shift() || '').toLowerCase();
      if (!name.startsWith('/')) return false;
      const command = commands.find(item => item.name === name);
      if (!command || (command.adminOnly && !isAdmin)) {
        throw new Error('Nieznana lub niedostepna komenda. Wpisz /pomoc.');
      }
      await command.execute({ args: parts, notify });
      return true;
    }
  });
})();
