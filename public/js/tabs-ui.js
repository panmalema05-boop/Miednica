/* ==========================================================================
 * TABS UI EFFECTS — interaction feedback for the OSRS tab bar.
 *
 * Responsibility: switch active tab panels and play tab-specific visual/audio
 * feedback (woodcutting, smithing, prayer).
 * DOM: #tabBtn-* and #panel-*; decorative effects are attached to the page.
 * Public compatibility API: window.switchSideTab(tabName, event), used by
 * inline handlers in index.html. Does not own table data or tab fetching.
 * ========================================================================== */
'use strict';

// =========================================================================
        // PRZELACZANIE ZAKLADEK + EFEKTY WIZUALNE / DZWIEKOWE
        // =========================================================================
        function switchSideTab(tabName, evt) {
            document.querySelectorAll('.osrs-stone-tab').forEach(btn => btn.classList.remove('active'));
            document.querySelectorAll('.osrs-tab-panel').forEach(panel => panel.classList.remove('active'));

            const activeBtn = document.getElementById(`tabBtn-${tabName}`);
            const activePanel = document.getElementById(`panel-${tabName}`);
            if (activeBtn) activeBtn.classList.add('active');
            if (activePanel) activePanel.classList.add('active');

            try {
                if (tabName === 'trees') {
                    spawnWoodChopChips(evt);
                    playWoodChopSound();
                } else if (tabName === 'smithing') {
                    spawnSmithingSparks(evt);
                    playSmithingAnvilSound();
                } else if (tabName === 'prayer') {
                    spawnPrayerAmenFly(evt);
                }
            } catch (err) {}
        }
        window.switchSideTab = switchSideTab;

        function getClickOrigin(evt, fallbackBtnId) {
            if (evt && typeof evt.clientX === 'number' && typeof evt.clientY === 'number' && (evt.clientX !== 0 || evt.clientY !== 0)) {
                return { x: evt.clientX, y: evt.clientY };
            }
            const btn = document.getElementById(fallbackBtnId);
            if (btn) {
                const rect = btn.getBoundingClientRect();
                return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
            }
            return { x: 110, y: 320 };
        }

        function playWoodChopSound() {
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                const ctx = new AudioCtx();
                const now = ctx.currentTime;

                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(165, now);
                osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
                gain.gain.setValueAtTime(0.32, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.14);

                const bufSize = Math.floor(ctx.sampleRate * 0.09);
                const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
                const data = buf.getChannelData(0);
                for (let i = 0; i < bufSize; i++) {
                    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
                }
                const noise = ctx.createBufferSource();
                noise.buffer = buf;
                const filter = ctx.createBiquadFilter();
                filter.type = 'bandpass';
                filter.frequency.setValueAtTime(950, now);
                filter.Q.setValueAtTime(1.6, now);
                const nGain = ctx.createGain();
                nGain.gain.setValueAtTime(0.35, now);
                nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
                noise.connect(filter);
                filter.connect(nGain);
                nGain.connect(ctx.destination);
                noise.start(now);
            } catch (e) {}
        }

        function playSmithingAnvilSound() {
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                const ctx = new AudioCtx();
                const now = ctx.currentTime;

                [1180, 1760, 2640].forEach((freq, idx) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = idx === 0 ? 'triangle' : 'sine';
                    osc.frequency.setValueAtTime(freq, now);
                    osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.28);
                    gain.gain.setValueAtTime(idx === 0 ? 0.18 : 0.08, now);
                    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.3);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(now);
                    osc.stop(now + 0.31);
                });
            } catch (e) {}
        }

        function spawnWoodChopChips(evt) {
            const origin = getClickOrigin(evt, 'tabBtn-trees');
            const colors = ['#7a491e', '#593312', '#9c622b', '#b87a3d', '#3e220a'];
            const count = 22;

            for (let i = 0; i < count; i++) {
                const chip = document.createElement('div');
                chip.className = 'wood-chip-particle';
                const w = 4 + Math.floor(Math.random() * 6);
                const h = 3 + Math.floor(Math.random() * 4);
                chip.style.width = w + 'px';
                chip.style.height = h + 'px';
                chip.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
                chip.style.border = '1px solid #1d1005';
                chip.style.left = origin.x + 'px';
                chip.style.top = origin.y + 'px';
                document.body.appendChild(chip);

                let x = origin.x;
                let y = origin.y;
                let vx = (Math.random() - 0.35) * 7.5;
                let vy = -2.5 - Math.random() * 4.5;
                let rot = Math.random() * 360;
                let vrot = (Math.random() - 0.5) * 18;
                let alpha = 1;

                function step() {
                    vy += 0.32;
                    x += vx;
                    y += vy;
                    rot += vrot;
                    if (y > window.innerHeight - 60) {
                        alpha -= 0.04;
                    }
                    chip.style.transform = `translate3d(${x - origin.x}px, ${y - origin.y}px, 0) rotate(${rot}deg)`;
                    chip.style.opacity = Math.max(0, alpha);

                    if (y < window.innerHeight + 30 && alpha > 0) {
                        requestAnimationFrame(step);
                    } else {
                        chip.remove();
                    }
                }
                requestAnimationFrame(step);
            }
        }

        function spawnSmithingSparks(evt) {
            const origin = getClickOrigin(evt, 'tabBtn-smithing');
            const colors = ['#ffffff', '#ffff66', '#ffaa00', '#ff5500', '#ff2200'];
            const count = 26;

            for (let i = 0; i < count; i++) {
                const spark = document.createElement('div');
                spark.className = 'wood-chip-particle';
                const size = 2 + Math.floor(Math.random() * 3);
                spark.style.width = size + 'px';
                spark.style.height = size + 'px';
                spark.style.backgroundColor = colors[0];
                spark.style.boxShadow = '0 0 6px #ff981f';
                spark.style.left = origin.x + 'px';
                spark.style.top = origin.y + 'px';
                document.body.appendChild(spark);

                let x = origin.x;
                let y = origin.y;
                const angle = Math.random() * Math.PI * 2;
                const speed = 2.2 + Math.random() * 5.8;
                let vx = Math.cos(angle) * speed;
                let vy = Math.sin(angle) * speed - 1.5;
                let life = 0;
                const maxLife = 36 + Math.floor(Math.random() * 22);

                function step() {
                    life++;
                    vy += 0.24;
                    vx *= 0.98;
                    x += vx;
                    y += vy;
                    const colorIdx = Math.min(colors.length - 1, Math.floor((life / maxLife) * colors.length));
                    spark.style.backgroundColor = colors[colorIdx];
                    spark.style.opacity = Math.max(0, 1 - life / maxLife);
                    spark.style.transform = `translate3d(${x - origin.x}px, ${y - origin.y}px, 0)`;

                    if (life < maxLife) {
                        requestAnimationFrame(step);
                    } else {
                        spark.remove();
                    }
                }
                requestAnimationFrame(step);
            }
        }

        function spawnPrayerAmenFly(evt) {
            const origin = getClickOrigin(evt, 'tabBtn-prayer');
            const amen = document.createElement('div');
            amen.className = 'prayer-amen-fly';
            amen.textContent = 'Amen';
            amen.style.left = origin.x + 'px';
            amen.style.top = origin.y + 'px';
            document.body.appendChild(amen);

            let x = origin.x;
            let y = origin.y;
            let vx = 0.8 + Math.random() * 0.9;
            let vy = -0.8;
            let rot = -4;
            let alpha = 1;

            function step() {
                vy = Math.min(1.65, vy + 0.035);
                x += vx;
                y += vy;
                rot += 0.14;
                if (y > window.innerHeight - 110) {
                    alpha -= 0.025;
                }
                amen.style.transform = `translate3d(${x - origin.x}px, ${y - origin.y}px, 0) rotate(${rot}deg)`;
                amen.style.opacity = Math.max(0, alpha);

                if (y < window.innerHeight + 30 && alpha > 0) {
                    requestAnimationFrame(step);
                } else {
                    amen.remove();
                }
            }
            requestAnimationFrame(step);
        }
