/* SEASONAL POPUPS — niezależne, sezonowe okna postaci.
 * Własny stan ukrycia przechowywany lokalnie; nie ingeruje w chat/radio.
 */
(function () {
            var DISMISSED_KEY = 'mennica_osrs_dismissed_popups_v1';
            var dismissed = {};
            try {
                dismissed = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '{}') || {};
            } catch (e) {
                dismissed = {};
            }

            function markDismissed(id) {
                dismissed[id] = true;
                try {
                    localStorage.setItem(DISMISSED_KEY, JSON.stringify(dismissed));
                } catch (e) {}
            }

            var stack = [
                { id: 'elf', slot: document.getElementById('slotElf'), popup: document.getElementById('elfPopup'), close: document.getElementById('elfPopupClose'), delay: 5000 },
                { id: 'santa', slot: document.getElementById('slotSanta'), popup: document.getElementById('santaPopup'), close: document.getElementById('santaPopupClose'), delay: 8000 }
            ];
            var timers = [];

            function openItem(item) {
                if (dismissed[item.id]) return;
                item.slot.classList.add('open');
                item.popup.classList.add('show');
                setTimeout(function () {
                    if (item.slot.classList.contains('open')) item.slot.classList.add('settled');
                }, 650);
            }

            function closeItem(item) {
                markDismissed(item.id);
                item.slot.classList.remove('settled');
                item.popup.classList.remove('show');
                item.slot.classList.remove('open');
            }

            stack.forEach(function (item, i) {
                if (!item.slot || !item.popup || !item.close || dismissed[item.id]) return;
                timers[i] = setTimeout(function () { openItem(item); }, item.delay);
                item.close.addEventListener('click', function () {
                    clearTimeout(timers[i]);
                    closeItem(item);
                });
            });

            document.addEventListener('keydown', function (e) {
                if (e.key !== 'Escape') return;
                for (var i = stack.length - 1; i >= 0; i--) {
                    if (stack[i].slot && stack[i].slot.classList.contains('open')) {
                        closeItem(stack[i]);
                        return;
                    }
                }
            });
        })();
