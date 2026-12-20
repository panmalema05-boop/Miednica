/* TWISTED BOW POPUP — osobny popup promocyjny i jego animacja.
 * DOM: elementy o prefiksie/ID tbow*. Nie współdzieli stanu z sezonowymi popupami.
 */
(function () {
            var DISMISSED_KEY = 'mennica_osrs_dismissed_popups_v1';
            var dismissed = {};
            try {
                dismissed = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '{}') || {};
            } catch (e) {
                dismissed = {};
            }

            var overlay = document.getElementById('tbowOverlay');
            var flash = document.getElementById('tbowFlash');
            var closeBtn = document.getElementById('tbowClose');
            var nopeBtn = document.getElementById('tbowNope');
            if (!overlay || !closeBtn || !nopeBtn || dismissed.tbow) return;
            var timer = setTimeout(show, 11000);

            function show() {
                if (dismissed.tbow) return;
                overlay.classList.add('show');
                setTimeout(function () {
                    document.body.classList.add('screen-shake');
                    if (flash) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); }
                    setTimeout(function () { document.body.classList.remove('screen-shake'); }, 550);
                }, 380);
            }
            function hide() {
                dismissed.tbow = true;
                try {
                    localStorage.setItem(DISMISSED_KEY, JSON.stringify(dismissed));
                } catch (e) {}
                clearTimeout(timer);
                overlay.classList.remove('show');
            }
            closeBtn.addEventListener('click', hide);
            nopeBtn.addEventListener('click', hide);
            overlay.addEventListener('click', function (e) { if (e.target === overlay) hide(); });
            window.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && overlay.classList.contains('show')) {
                    e.stopPropagation();
                    hide();
                }
            }, true);
        })();
