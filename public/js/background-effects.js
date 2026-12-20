/* ==========================================================================
 * BACKGROUND EFFECTS — independent canvas layers for the site backdrop.
 *
 * Responsibility: snowfall and the low-poly Gielinor world canvas.
 * DOM: #snowCanvas and #worldBgCanvas.
 * Public integration: OSRS_SNOW and OSRS_WORLD_POLY_BG expose init() to the
 * site's module initializer. No dependencies on tabs, chat or radio.
 * ========================================================================== */
'use strict';

// =========================================================================
        // DELIKATNIE PADAJACY SNIEG (#snowCanvas)
        // =========================================================================
        const OSRS_SNOW = Object.freeze((() => {
            function initSnow() {
                const canvas = document.getElementById('snowCanvas');
                if (!canvas || canvas.dataset.snowInit === '1') return;
                canvas.dataset.snowInit = '1';

                const ctx = canvas.getContext('2d');
                if (!ctx) return;

                let width = (canvas.width = window.innerWidth);
                let height = (canvas.height = window.innerHeight);

                const flakeCount = Math.min(65, Math.max(28, Math.floor((width * height) / 28000)));
                const flakes = Array.from({ length: flakeCount }, () => ({
                    x: Math.random() * width,
                    y: Math.random() * height,
                    r: 1.1 + Math.random() * 1.9,
                    vy: 0.28 + Math.random() * 0.55,
                    vx: (Math.random() - 0.5) * 0.25,
                    driftOffset: Math.random() * Math.PI * 2,
                    alpha: 0.22 + Math.random() * 0.35
                }));

                window.addEventListener('resize', () => {
                    if (width === window.innerWidth && height === window.innerHeight) return;
                    width = canvas.width = window.innerWidth;
                    height = canvas.height = window.innerHeight;
                });

                // Preserve the original 60-Hz movement rate even on slower browsers.
                for (const f of flakes) f.color = `rgba(240, 246, 255, ${f.alpha})`;
                let tick = 0;
                let lastSnowFrame = null;
                document.addEventListener('visibilitychange', () => { lastSnowFrame = null; });
                function animate(nowMs) {
                    const step = lastSnowFrame === null ? 1 : Math.min(6, Math.max(0, (nowMs - lastSnowFrame) * 0.06));
                    lastSnowFrame = nowMs;
                    tick += 0.012 * step;
                    ctx.clearRect(0, 0, width, height);

                    for (let i = 0; i < flakes.length; i++) {
                        const f = flakes[i];
                        f.y += f.vy * step;
                        f.x += (f.vx + Math.sin(tick + f.driftOffset) * 0.22) * step;

                        if (f.y > height + 6) {
                            f.y = -6;
                            f.x = Math.random() * width;
                        }
                        if (f.x > width + 6) f.x = -6;
                        if (f.x < -6) f.x = width + 6;

                        ctx.beginPath();
                        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
                        ctx.fillStyle = f.color;
                        ctx.fill();
                    }

                    requestAnimationFrame(animate);
                }
                requestAnimationFrame(animate);
            }

            return { init: initSnow };
        })());

        // =========================================================================
        // EPICKIE NISKOPOLIGONALNE TLO SWIATA GIELINOR (CANVAS LOW-POLY ENGINE)
        // =========================================================================
        const OSRS_WORLD_POLY_BG = Object.freeze((() => {
            function initWorldBg() {
                const canvas = document.getElementById('worldBgCanvas');
                if (!canvas || canvas.dataset.worldInit === '1') return;
                canvas.dataset.worldInit = '1';

                const ctx = canvas.getContext('2d');
                if (!ctx) return;

                let width = 0;
                let height = 0;
                let dpr = 1;
                let staticLayer = null;
                const firefox = /Firefox\//.test(navigator.userAgent);
                let headerRawPatch = null;

                // Deterministyczny generator pseudo-losowy dla powtarzalnych faset
                function seeded(seed) {
                    let s = seed % 2147483647;
                    if (s <= 0) s += 2147483646;
                    return () => {
                        s = (s * 16807) % 2147483647;
                        return (s - 1) / 2147483646;
                    };
                }

                // Rysowanie pojedynczego fasetowanego trojkata low-poly z delikatnym obrysem
                function poly(targetCtx, pts, fill, stroke = null, lineWidth = 0.7) {
                    targetCtx.beginPath();
                    targetCtx.moveTo(pts[0][0], pts[0][1]);
                    for (let i = 1; i < pts.length; i++) {
                        targetCtx.lineTo(pts[i][0], pts[i][1]);
                    }
                    targetCtx.closePath();
                    targetCtx.fillStyle = fill;
                    targetCtx.fill();
                    if (stroke) {
                        targetCtx.strokeStyle = stroke;
                        targetCtx.lineWidth = lineWidth;
                        targetCtx.lineJoin = 'round';
                        targetCtx.stroke();
                    }
                }

                // Rysuje zloze rudy OSRS w stylu low-poly (Runite, Gold, Adamant, Mithril, Amethyst)
                function drawOreNode(targetCtx, cx, cy, scale, palette) {
                    targetCtx.save();
                    targetCtx.translate(cx, cy);
                    targetCtx.scale(scale, scale);

                    // Cien pod skala
                    poly(targetCtx, [[-34, 24], [36, 24], [44, 32], [-28, 32]], 'rgba(0,0,0,0.6)');

                    // Fasetowana skala bazowa
                    poly(targetCtx, [[-30, 24], [-36, 4], [-18, -22], [10, -26], [34, -6], [30, 24]], '#3b3530', '#120f0c', 1.4);
                    poly(targetCtx, [[-18, -22], [10, -26], [4, -4], [-22, -6]], '#574e47', '#120f0c', 0.9);
                    poly(targetCtx, [[10, -26], [34, -6], [16, 8], [4, -4]], '#47403a', '#120f0c', 0.9);
                    poly(targetCtx, [[-36, 4], [-18, -22], [-22, -6], [-30, 24]], '#4f4740', '#120f0c', 0.9);
                    poly(targetCtx, [[-22, -6], [4, -4], [16, 8], [30, 24], [-30, 24]], '#2d2824', '#120f0c', 0.9);

                    // Byszczace zyly rudy
                    poly(targetCtx, [[-15, -16], [-2, -18], [-6, -7], [-18, -9]], palette.bright, palette.dark, 0.9);
                    poly(targetCtx, [[12, -10], [26, -3], [20, 9], [9, 3]], palette.mid, palette.dark, 0.9);
                    poly(targetCtx, [[-22, 6], [-8, 4], [-11, 17], [-24, 15]], palette.bright, palette.dark, 0.9);
                    poly(targetCtx, [[2, 10], [16, 12], [12, 21], [-1, 19]], palette.mid, palette.dark, 0.9);

                    targetCtx.restore();
                }


                // =========================================================
                // 5 BIOMOW GOD WARS DUNGEON (W SAMYM NAGLOWKU)
                // =========================================================
                function drawGodWarsHeaderBiomes(c, w, topH) {
                    const glow = (x, y, rx, ry, color) => {
                        c.save();
                        c.translate(x, y);
                        c.scale(1, ry / Math.max(1, rx));
                        const g = c.createRadialGradient(0, 0, 1, 0, 0, rx);
                        g.addColorStop(0, color);
                        g.addColorStop(0.55, color.replace(/[\d.]+\)$/, '0.08)'));
                        g.addColorStop(1, 'rgba(0,0,0,0)');
                        c.fillStyle = g;
                        c.beginPath();
                        c.arc(0, 0, rx, 0, Math.PI * 2);
                        c.fill();
                        c.restore();
                    };

                    const midX = [0.095, 0.295, 0.50, 0.705, 0.905].map(v => w * v);
                    const auraCols = [
                        'rgba(184, 134, 72, 0.24)',  // Bandos
                        'rgba(255, 68, 28, 0.24)',   // Zamorak
                        'rgba(168, 76, 255, 0.24)',  // Zaros / Nex
                        'rgba(235, 218, 175, 0.22)', // Armadyl
                        'rgba(78, 178, 255, 0.24)'   // Saradomin
                    ];
                    midX.forEach((cx, i) => glow(cx, topH * 0.45, w * 0.17, topH * 0.55, auraCols[i]));

                    // 1. BIOM BANDOSA (0% - 23%): lewy szczyt gorski naglowka
                    poly(c, [[0, topH], [0, topH * 0.22], [w * 0.055, topH * 0.14], [w * 0.125, topH * 0.30], [w * 0.22, topH * 0.52], [w * 0.24, topH]], 'rgba(74, 60, 44, 0.92)');
                    poly(c, [[0, topH * 0.22], [w * 0.055, topH * 0.14], [w * 0.085, topH * 0.62], [0, topH * 0.58]], 'rgba(99, 81, 60, 0.86)');
                    poly(c, [[w * 0.055, topH * 0.14], [w * 0.125, topH * 0.30], [w * 0.11, topH * 0.70], [w * 0.085, topH * 0.62]], 'rgba(59, 47, 34, 0.86)');
                    const bTotem = midX[0] - 42;
                    poly(c, [[bTotem - 4, topH * 0.44], [bTotem, topH * 0.12], [bTotem + 4, topH * 0.44]], '#382514', '#0f0904', 1);
                    poly(c, [[bTotem - 13, topH * 0.19], [bTotem + 13, topH * 0.19], [bTotem + 10, topH * 0.23], [bTotem - 10, topH * 0.23]], '#876846');

                    // 2. BIOM ZAMORAKA (14% - 42%): lewy wulkaniczny szczyt w gornej strefie naglowka
                    poly(c, [[w * 0.14, topH], [w * 0.17, topH * 0.46], [w * 0.25, topH * 0.18], [w * 0.33, topH * 0.34], [w * 0.42, topH * 0.54], [w * 0.42, topH]], 'rgba(43, 18, 18, 0.88)');
                    poly(c, [[w * 0.25, topH * 0.18], [w * 0.33, topH * 0.34], [w * 0.29, topH * 0.72], [w * 0.22, topH * 0.68]], 'rgba(69, 26, 26, 0.85)');
                    poly(c, [[w * 0.19, topH * 0.30], [w * 0.25, topH * 0.22], [w * 0.31, topH * 0.31], [w * 0.28, topH * 0.46], [w * 0.21, topH * 0.44]], 'rgba(255, 72, 18, 0.42)');

                    // 3. BIOM ZAROSA / ANCIENT PRISON (34% - 66%): gorny krystaliczny szczyt nad logo MENNICA
                    poly(c, [[w * 0.34, topH], [w * 0.38, topH * 0.48], [w * 0.50, topH * 0.17], [w * 0.62, topH * 0.48], [w * 0.66, topH]], 'rgba(35, 23, 51, 0.86)');
                    poly(c, [[w * 0.445, topH * 0.28], [w * 0.458, topH * 0.08], [w * 0.471, topH * 0.28]], 'rgba(143, 71, 235, 0.88)');
                    poly(c, [[w * 0.529, topH * 0.28], [w * 0.542, topH * 0.07], [w * 0.555, topH * 0.28]], 'rgba(179, 117, 255, 0.88)');

                    // 4. BIOM ARMADYLA (58% - 86%): prawy podniebny szczyt w gornej strefie naglowka
                    poly(c, [[w * 0.58, topH], [w * 0.60, topH * 0.52], [w * 0.70, topH * 0.28], [w * 0.755, topH * 0.18], [w * 0.85, topH * 0.46], [w * 0.86, topH]], 'rgba(92, 82, 66, 0.86)');
                    poly(c, [[w * 0.755, topH * 0.18], [w * 0.85, topH * 0.46], [w * 0.77, topH * 0.70], [w * 0.71, topH * 0.66]], 'rgba(133, 119, 97, 0.82)');
                    const aSpire = midX[3] + 44;
                    poly(c, [[aSpire - 7, topH * 0.34], [aSpire, topH * 0.10], [aSpire + 7, topH * 0.34]], 'rgba(223, 210, 181, 0.90)');

                    // 5. BIOM SARADOMINA (77% - 100%): prawy szczyt swiatynny naglowka
                    poly(c, [[w * 0.77, topH], [w * 0.79, topH * 0.52], [w * 0.89, topH * 0.30], [w * 0.945, topH * 0.16], [w, topH * 0.26], [w, topH]], 'rgba(38, 57, 77, 0.90)');
                    poly(c, [[w * 0.945, topH * 0.16], [w, topH * 0.26], [w, topH * 0.64], [w * 0.92, topH * 0.62]], 'rgba(60, 91, 122, 0.85)');
                    const sPillar = midX[4] + 38;
                    poly(c, [[sPillar - 6, topH * 0.32], [sPillar, topH * 0.10], [sPillar + 6, topH * 0.32]], 'rgba(203, 227, 247, 0.90)');

                    // Zloza rud na skalnych zboczach naglowka, poza glownym tlem bossow.
                    if (w >= 1180) {
                        const oreScale = Math.min(0.65, topH / 420);
                        drawOreNode(c, w * 0.075, topH * 0.35, oreScale * 0.8, { bright: '#6b9cff', mid: '#3b5fa8', dark: '#101d3b' });
                        drawOreNode(c, w * 0.17, topH * 0.69, oreScale * 0.85, { bright: '#66d96b', mid: '#3b8c3f', dark: '#113313' });
                        drawOreNode(c, w * 0.925, topH * 0.35, oreScale * 0.8, { bright: '#ffe866', mid: '#e5b822', dark: '#5e4600' });
                        drawOreNode(c, w * 0.83, topH * 0.69, oreScale * 0.85, { bright: '#b983ff', mid: '#8051b5', dark: '#38204d' });
                        drawOreNode(c, w * 0.035, topH * 0.49, oreScale, { bright: '#52ecff', mid: '#2eb5c9', dark: '#0c3b42' });
                        drawOreNode(c, w * 0.115, topH * 0.58, oreScale, { bright: '#ffe866', mid: '#e5b822', dark: '#5e4600' });
                        drawOreNode(c, w * 0.965, topH * 0.49, oreScale, { bright: '#66d96b', mid: '#3b8c3f', dark: '#113313' });
                        drawOreNode(c, w * 0.885, topH * 0.58, oreScale, { bright: '#6b9cff', mid: '#3b5fa8', dark: '#101d3b' });
                    }

                    // Plynne mgly lacznikowe na granicach biomow GWD
                    [0.19, 0.39, 0.61, 0.81].forEach(bx => {
                        glow(w * bx, topH * 0.52, w * 0.085, topH * 0.48, 'rgba(28, 23, 18, 0.36)');
                    });

                    // Ciemna podstawa skalna naglowka
                    poly(c, [[0, topH], [0, topH * 0.82], [w * 0.25, topH * 0.78], [w * 0.50, topH * 0.84], [w * 0.75, topH * 0.78], [w, topH * 0.82], [w, topH]], 'rgba(18, 14, 10, 0.92)');
                }

                // =========================================================
                // PELNOEKRANOWE 5 BIOMOW RAIDOW I BOSSOW (GLOWNE TLO STRONY)
                // =========================================================
                function drawBossBiomes(c, w, h) {
                    const glow = (x, y, rx, ry, color) => {
                        c.save();
                        c.translate(x, y);
                        c.scale(1, ry / Math.max(1, rx));
                        const g = c.createRadialGradient(0, 0, 1, 0, 0, rx);
                        g.addColorStop(0, color);
                        g.addColorStop(0.55, color.replace(/[\d.]+\)$/, '0.07)'));
                        g.addColorStop(1, 'rgba(0,0,0,0)');
                        c.fillStyle = g;
                        c.beginPath();
                        c.arc(0, 0, rx, 0, Math.PI * 2);
                        c.fill();
                        c.restore();
                    };

                    const centers = [0.105, 0.30, 0.50, 0.70, 0.895];
                    const palettes = [
                        ['rgba(60,255,170,.24)', '#0d261f'],
                        ['rgba(0,225,164,.22)', '#092922'],
                        ['rgba(235,42,88,.22)', '#24111a'],
                        ['rgba(105,207,255,.24)', '#112738'],
                        ['rgba(244,184,99,.24)', '#2b2014']
                    ];

                    const ground = c.createLinearGradient(0, h * 0.12, 0, h);
                    ground.addColorStop(0, 'rgba(8,10,12,0)');
                    ground.addColorStop(0.35, 'rgba(8,10,12,.22)');
                    ground.addColorStop(1, 'rgba(5,7,9,.90)');
                    c.fillStyle = ground;
                    c.fillRect(0, h * 0.12, w, h * 0.88);

                    centers.forEach((v, i) => {
                        const x = w * v, r = w * 0.22;
                        glow(x, h * 0.56, r, h * 0.38, palettes[i][0]);
                        const g = c.createLinearGradient(0, h * 0.50, 0, h);
                        g.addColorStop(0, 'rgba(0,0,0,0)');
                        g.addColorStop(1, palettes[i][1]);
                        c.fillStyle = g;
                        c.fillRect(x - r, h * 0.50, r * 2, h * 0.50);
                    });
                    const X = centers.map(v => w * v);

                    // 1. CHAMBERS OF XERIC (0% - 24%): szmaragdowe skaly i krysztaly Olma
                    poly(c, [[0, h * 0.86], [0, h * 0.34], [X[0] - w * 0.05, h * 0.25], [X[0], h * 0.19], [X[0] + w * 0.06, h * 0.28], [X[0] + w * 0.145, h * 0.48], [X[0] + w * 0.15, h * 0.86]], 'rgba(23, 55, 45, 0.86)');
                    poly(c, [[0, h * 0.42], [X[0] - w * 0.03, h * 0.34], [X[0] + w * 0.04, h * 0.56], [0, h * 0.62]], 'rgba(49, 91, 72, 0.78)');
                    poly(c, [[X[0], h * 0.19], [X[0] + w * 0.06, h * 0.28], [X[0] + w * 0.135, h * 0.64], [X[0] + w * 0.02, h * 0.60]], 'rgba(36, 77, 59, 0.78)');
                    for (let i = -2; i <= 2; i++) {
                        const q = X[0] + i * w * 0.036;
                        poly(c, [[q - w * 0.012, h * 0.85], [q, h * (0.64 - Math.abs(i % 2) * 0.04)], [q + w * 0.014, h * 0.85]], i % 2 ? 'rgba(81, 233, 167, 0.85)' : 'rgba(155, 255, 213, 0.85)');
                    }

                    // 2. ZUL-ANDRA (17% - 43%): toksyczne moczary i mangrowce Zulraha
                    poly(c, [[X[1] - w * 0.135, h * 0.86], [X[1] - w * 0.09, h * 0.52], [X[1] - w * 0.03, h * 0.44], [X[1] + w * 0.04, h * 0.48], [X[1] + w * 0.13, h * 0.62], [X[1] + w * 0.135, h * 0.86]], 'rgba(18, 56, 45, 0.82)');
                    poly(c, [[X[1] - w * 0.13, h * 0.78], [X[1] - w * 0.05, h * 0.71], [X[1] + w * 0.03, h * 0.75], [X[1] + w * 0.13, h * 0.70], [X[1] + w * 0.135, h * 0.92], [X[1] - w * 0.135, h * 0.92]], 'rgba(22, 77, 61, 0.88)');
                    poly(c, [[X[1] - w * 0.11, h * 0.83], [X[1] - w * 0.03, h * 0.79], [X[1] + w * 0.04, h * 0.84], [X[1] + w * 0.11, h * 0.80]], 'rgba(42, 224, 158, 0.42)');
                    for (let i = -2; i <= 2; i++) {
                        const q = X[1] + i * w * 0.036;
                        poly(c, [[q, h * 0.82], [q - w * 0.009, h * 0.62], [q + w * 0.004, h * 0.69], [q + w * 0.015, h * 0.59], [q + w * 0.012, h * 0.84]], 'rgba(40, 109, 75, 0.86)');
                    }

                    // 3. THEATRE OF BLOOD (37% - 63%): krwawe niebo, gotyckie wieze i czerwony ksiezyc Verzik
                    glow(X[2], h * 0.44, w * 0.13, h * 0.24, 'rgba(255,45,79,.16)');
                    c.fillStyle = 'rgba(153,20,48,.22)';
                    c.beginPath();
                    c.arc(X[2], h * 0.36, w * 0.038, 0, Math.PI * 2);
                    c.fill();
                    for (let i = -2; i <= 2; i++) {
                        const q = X[2] + i * w * 0.045, hh = i === 0 ? 0.32 : (Math.abs(i) === 1 ? 0.24 : 0.18);
                        poly(c, [[q - w * 0.018, h * 0.85], [q - w * 0.018, h * (0.85 - hh)], [q, h * (0.85 - hh - 0.065)], [q + w * 0.018, h * (0.85 - hh)], [q + w * 0.018, h * 0.85]], i % 2 ? 'rgba(67, 32, 47, 0.88)' : 'rgba(48, 23, 36, 0.88)');
                    }
                    for (let i = -3; i <= 3; i++) {
                        const q = X[2] + i * w * 0.026;
                        poly(c, [[q - w * 0.006, h * 0.68], [q + w * 0.006, h * 0.68], [q + w * 0.006, h * 0.75], [q - w * 0.006, h * 0.75]], 'rgba(255,71,112,.76)');
                    }

                    // 4. UNGAEL (57% - 83%): lodowe urwiska i blekitne szczeliny Vorkatha
                    poly(c, [[X[3] - w * 0.135, h * 0.86], [X[3] - w * 0.09, h * 0.56], [X[3] - w * 0.05, h * 0.65], [X[3] - w * 0.01, h * 0.38], [X[3] + w * 0.035, h * 0.60], [X[3] + w * 0.08, h * 0.48], [X[3] + w * 0.135, h * 0.86]], 'rgba(49, 90, 117, 0.86)');
                    poly(c, [[X[3] - w * 0.01, h * 0.38], [X[3] + w * 0.035, h * 0.60], [X[3] + w * 0.055, h * 0.52]], 'rgba(216, 246, 255, 0.88)');
                    poly(c, [[X[3] - w * 0.09, h * 0.56], [X[3] - w * 0.05, h * 0.65], [X[3] - w * 0.03, h * 0.59]], 'rgba(168, 232, 247, 0.84)');
                    poly(c, [[X[3] - w * 0.13, h * 0.82], [X[3] - w * 0.04, h * 0.78], [X[3] + w * 0.04, h * 0.83], [X[3] + w * 0.13, h * 0.79], [X[3] + w * 0.135, h * 0.92], [X[3] - w * 0.135, h * 0.92]], 'rgba(107,185,219,.44)');

                    // 5. TOMBS OF AMASCUT (76% - 100%): zlote wydmy, obeliski i piramida Wardens
                    poly(c, [[X[4] - w * 0.145, h * 0.86], [X[4] - w * 0.08, h * 0.64], [X[4] - w * 0.02, h * 0.70], [X[4] + w * 0.03, h * 0.62], [X[4] + w * 0.09, h * 0.68], [w, h * 0.60], [w, h * 0.86]], 'rgba(118, 86, 50, 0.86)');
                    poly(c, [[X[4] - w * 0.075, h * 0.84], [X[4] - w * 0.045, h * 0.54], [X[4], h * 0.42], [X[4] + w * 0.045, h * 0.54], [X[4] + w * 0.075, h * 0.84]], 'rgba(155, 117, 69, 0.90)');
                    poly(c, [[X[4] - w * 0.045, h * 0.84], [X[4], h * 0.42], [X[4], h * 0.84]], 'rgba(209, 169, 107, 0.88)');
                    for (let i = -2; i <= 2; i++) {
                        const q = X[4] + i * w * 0.042;
                        poly(c, [[q - w * 0.009, h * 0.85], [q - w * 0.007, h * 0.62], [q, h * 0.56], [q + w * 0.007, h * 0.62], [q + w * 0.009, h * 0.85]], 'rgba(198, 155, 93, 0.86)');
                    }

                    // Szerokie, delikatne mgly laczace strefy pogranicza wszystkich 5 biomow
                    [0.20, 0.40, 0.60, 0.80].forEach(bx => {
                        glow(w * bx, h * 0.64, w * 0.11, h * 0.36, 'rgba(18, 22, 24, 0.46)');
                    });

                    // Ciemna ziemia u dolu ekranu pod bossami
                    const floorGrad = c.createLinearGradient(0, h * 0.78, 0, h);
                    floorGrad.addColorStop(0, 'rgba(8, 10, 12, 0)');
                    floorGrad.addColorStop(0.45, 'rgba(8, 10, 12, 0.72)');
                    floorGrad.addColorStop(1, 'rgba(5, 6, 8, 0.98)');
                    c.fillStyle = floorGrad;
                    c.fillRect(0, h * 0.78, w, h * 0.22);
                }

                // Buduje statyczna scene biomow dla obu plotien (naglowek + tlo strony)
                let headerCanvas = document.getElementById('headerBiomesCanvas');
                let headerCtx = headerCanvas ? headerCanvas.getContext('2d') : null;
                let headerW = 0;
                let headerH = 0;
                let headerStaticLayer = null;
                let headerVisible = true;
                // Experimental compositor, enabled explicitly by the performance harness.
                let headerFilterBuffer = null;
                let headerFilterCtx = null;
                let headerFilterValue = '';

                if (headerCanvas && typeof IntersectionObserver === 'function') {
                    const observer = new IntersectionObserver(entries => {
                        headerVisible = entries[0].isIntersecting;
                    });
                    observer.observe(headerCanvas);
                }

                function rebuildHeaderStaticScene() {
                    if (!headerCanvas || !headerCtx) return;
                    const headerEl = headerCanvas.parentElement;
                    headerW = headerEl ? headerEl.clientWidth : width;
                    headerH = headerEl ? headerEl.clientHeight : 360;
                    headerCanvas.width = Math.max(1, Math.floor(headerW * dpr));
                    headerCanvas.height = Math.max(1, Math.floor(headerH * dpr));

                    const hoff = document.createElement('canvas');
                    hoff.width = Math.max(1, Math.floor(headerW * dpr));
                    hoff.height = Math.max(1, Math.floor(headerH * dpr));
                    const hoctx = hoff.getContext('2d');
                    hoctx.scale(dpr, dpr);

                    drawGodWarsHeaderBiomes(hoctx, headerW, headerH);
                    headerStaticLayer = hoff;
                    headerFilterBuffer = null;
                    headerFilterCtx = null;
                    headerRawPatch = null;
                    if (headerCanvas.style.filter === 'none') headerCanvas.style.removeProperty('filter');
                    // Firefox: use the existing CSS compositor path rather than applying
                    // CanvasRenderingContext2D.filter to a copied bitmap on every frame.
                    // Keep the original shared CSS filter and canvas geometry unchanged.
                    // Chromium retains the existing cropped Canvas compositor.
                    if (!firefox && window.__OSRS_HEADER_FILTER_EXPERIMENT__ !== false && headerW >= 1120) {
                        const filtered = document.createElement('canvas');
                        filtered.width = hoff.width;
                        filtered.height = hoff.height;
                        const fc = filtered.getContext('2d');
                        const filter = 'blur(' + (1.4 * dpr) + 'px) brightness(0.76) saturate(0.88)';
                        if (fc && typeof fc.filter === 'string') {
                            fc.filter = filter;
                            if (fc.filter !== 'none') {
                                fc.drawImage(hoff, 0, 0);
                                // The CSS background must not be composited twice under the filtered animated patch.
                                const patchHeight = Math.min(hoff.height, Math.ceil((Math.min(headerH, Math.ceil(Math.max(headerH * 0.22 + 40, 114) + 4)) + 6) * dpr));
                                fc.clearRect(0, 0, hoff.width, patchHeight);
                                headerFilterValue = filter;
                                headerFilterBuffer = document.createElement('canvas');
                                headerFilterBuffer.width = hoff.width;
                                headerFilterBuffer.height = Math.min(hoff.height, Math.ceil((Math.max(headerH * 0.22 + 40, 114) + 20) * dpr));
                                headerFilterCtx = headerFilterBuffer.getContext('2d');
                                if (headerFilterCtx) {
                                    if (firefox) {
                                        headerRawPatch = document.createElement('canvas');
                                        headerRawPatch.width = headerFilterBuffer.width;
                                        headerRawPatch.height = headerFilterBuffer.height;
                                        headerRawPatch.getContext('2d').drawImage(hoff, 0, 0);
                                    }
                                    // The animated crop replaces this region, including its alpha.
                                    // Leaving the filtered static background underneath would
                                    // composite translucent biome pixels twice.
                                    const animatedBottom = Math.min(headerH, Math.ceil(Math.max(headerH * 0.22 + 40, 74 + 40) + 4));
                                    const paintHeight = Math.min(headerFilterBuffer.height, Math.ceil((animatedBottom + 6) * dpr));
                                    if (headerW >= 1120) {
                                        fc.filter = 'none';
                                        fc.clearRect(0, 0, filtered.width, paintHeight);
                                    }
                                    headerCanvas.style.filter = 'none';
                                    headerCanvas.style.backgroundImage = 'url("' + filtered.toDataURL('image/png') + '")';
                                    headerCanvas.style.backgroundSize = '100% 100%';
                                    headerCanvas.style.backgroundRepeat = 'no-repeat';
                                    return;
                                }
                            }
                        }
                    }

                    // Keep the static bitmap as a CSS background on the same filtered element.
                    // This preserves the shared filter, transform and stacking of both layers.
                    headerCanvas.style.backgroundImage = 'url("' + hoff.toDataURL('image/png') + '")';
                    headerCanvas.style.backgroundSize = '100% 100%';
                    headerCanvas.style.backgroundRepeat = 'no-repeat';
                }

                function rebuildStaticScene() {
                    const off = document.createElement('canvas');
                    off.width = Math.max(1, Math.floor(width * dpr));
                    off.height = Math.max(1, Math.floor(height * dpr));
                    const octx = off.getContext('2d');
                    octx.scale(dpr, dpr);

                    // 1. Glebokie epickie niebo Gielinor + promienista luna na horyzoncie
                    const sky = octx.createLinearGradient(0, 0, 0, height);
                    sky.addColorStop(0, '#090705');
                    sky.addColorStop(0.24, '#1b140d');
                    sky.addColorStop(0.55, '#15100b');
                    sky.addColorStop(0.85, '#100c08');
                    sky.addColorStop(1, '#080604');
                    octx.fillStyle = sky;
                    octx.fillRect(0, 0, width, height);

                    const sunGlow = octx.createRadialGradient(width * 0.5, height * 0.25, 10, width * 0.5, height * 0.25, Math.max(width, height) * 0.62);
                    sunGlow.addColorStop(0, 'rgba(255, 178, 64, 0.19)');
                    sunGlow.addColorStop(0.35, 'rgba(184, 92, 28, 0.09)');
                    sunGlow.addColorStop(0.7, 'rgba(58, 36, 18, 0.03)');
                    sunGlow.addColorStop(1, 'rgba(10, 8, 6, 0)');
                    octx.fillStyle = sunGlow;
                    octx.fillRect(0, 0, width, height);

                    // Subtelne gwiazdy na gornym niebie
                    const starRand = seeded(9001);
                    for (let i = 0; i < 95; i++) {
                        const sx = starRand() * width;
                        const sy = starRand() * (height * 0.36);
                        const sr = 0.6 + starRand() * 1.3;
                        octx.fillStyle = `rgba(255, 244, 214, ${0.15 + starRand() * 0.45})`;
                        octx.fillRect(sx, sy, sr, sr);
                    }

                    // 2. Pelnoekranowe 5 biomow raidow i bossow swiata (Chambers of Xeric, Zul-Andra, ToB, Ungael, ToA)
                    drawBossBiomes(octx, width, height);

                    // 4. Miekka, radialna winieta
                    const vig = octx.createRadialGradient(width * 0.5, height * 0.5, width * 0.24, width * 0.5, height * 0.5, width * 0.80);
                    vig.addColorStop(0, 'rgba(12, 9, 6, 0.14)');
                    vig.addColorStop(1, 'rgba(6, 5, 3, 0.46)');
                    octx.fillStyle = vig;
                    octx.fillRect(0, 0, width, height);

                    staticLayer = off;
                    rebuildHeaderStaticScene();
                }

                // =========================================================
                // RENDEROWANIE LEGENDARNYCH BOSSOW OSRS W STYLU LOW-POLY
                // =========================================================

                // BOSS GWD 1: GENERAL GRAARDOR (Bandos Stronghold)
                // Constant boss gradients are valid until the canvas geometry changes.
                const bossGlowCache = new Map();
                function constantBossGlow(c, key, y, radius, color) {
                    if (!bossGlowCache.has(key)) {
                        const gradient = c.createRadialGradient(0, y, 8, 0, y, radius);
                        gradient.addColorStop(0, color);
                        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
                        bossGlowCache.set(key, gradient);
                    }
                    return bossGlowCache.get(key);
                }

                function drawGeneralGraardor(c, x, y, sc, t) {
                    const stomp = Math.sin(t * 2.0) * 2.5;
                    c.save();
                    c.translate(x, y);
                    c.scale(sc, sc);

                    const glow = constantBossGlow(c, 'graardor', -64, 120, 'rgba(205, 148, 72, 0.28)');
                    c.fillStyle = glow;
                    c.beginPath();
                    c.arc(0, -64, 120, 0, Math.PI * 2);
                    c.fill();

                    poly(c, [[-62, 6], [62, 6], [74, 15], [-74, 15]], 'rgba(0,0,0,0.68)');
                    // Masywne nogi Ourga i Bandos tassets
                    poly(c, [[-44, -40], [-20, -40], [-26, 2], [-50, 2]], '#5c4e3c', '#140f0a', 1.4);
                    poly(c, [[20, -40], [44, -40], [50, 2], [26, 2]], '#473c2e', '#140f0a', 1.4);
                    poly(c, [[-50, -66 + stomp], [50, -66 + stomp], [56, -32], [-56, -32]], '#6b5a45', '#140f0a', 1.5);
                    poly(c, [[-44, -62 + stomp], [44, -62 + stomp], [42, -55 + stomp], [-42, -55 + stomp]], '#b88c46');

                    // Szeroki tors Bandosa
                    poly(c, [[-54, -114 + stomp], [54, -114 + stomp], [48, -64 + stomp], [-48, -64 + stomp]], '#73624d', '#140f0a', 1.6);
                    poly(c, [[-34, -104 + stomp], [0, -110 + stomp], [-4, -68 + stomp], [-30, -68 + stomp]], '#8f7b62');
                    poly(c, [[0, -110 + stomp], [34, -104 + stomp], [30, -68 + stomp], [-4, -68 + stomp]], '#5e4f3d');

                    // Kultowy wielki naramiennik z kolcami na lewym ramieniu
                    poly(c, [[-76, -118 + stomp], [-38, -124 + stomp], [-42, -84 + stomp], [-78, -90 + stomp]], '#8c7250', '#140f0a', 1.5);
                    poly(c, [[-68, -118 + stomp], [-78, -138 + stomp], [-56, -120 + stomp]], '#e8dec8', '#140f0a', 1.1);
                    poly(c, [[-52, -121 + stomp], [-56, -142 + stomp], [-42, -122 + stomp]], '#d4c7ae', '#140f0a', 1.1);
                    // Prawa reka i piesc
                    poly(c, [[48, -110 + stomp], [76, -104 + stomp], [82, -52 + stomp * 0.5], [54, -56 + stomp * 0.5]], '#635340', '#140f0a', 1.4);
                    poly(c, [[-78, -90 + stomp], [-54, -90 + stomp], [-58, -46 + stomp * 0.5], [-84, -50 + stomp * 0.5]], '#6e5d48', '#140f0a', 1.4);

                    // Glowa Ourga, szczeka i zolte oczy
                    poly(c, [[-26, -142 + stomp], [26, -142 + stomp], [32, -114 + stomp], [-32, -114 + stomp]], '#7d6b54', '#140f0a', 1.5);
                    poly(c, [[-18, -130 + stomp], [-7, -130 + stomp], [-8, -125 + stomp], [-17, -125 + stomp]], '#ffd700');
                    poly(c, [[7, -130 + stomp], [18, -130 + stomp], [17, -125 + stomp], [8, -125 + stomp]], '#ffd700');
                    // Kly
                    poly(c, [[-20, -120 + stomp], [-25, -130 + stomp], [-15, -120 + stomp]], '#f5efe2');
                    poly(c, [[20, -120 + stomp], [25, -130 + stomp], [15, -120 + stomp]], '#f5efe2');

                    c.restore();
                }

                // BOSS GWD 2: K'RIL TSUTSAROTH (Zamorak Fortress)
                function drawKrilTsutsaroth(c, x, y, sc, t) {
                    const flame = 0.76 + Math.sin(t * 4.0) * 0.24;
                    const bob = Math.sin(t * 2.2) * 3;
                    c.save();
                    c.translate(x, y);
                    c.scale(sc, sc);

                    const glow = constantBossGlow(c, 'kril', -68, 125, 'rgba(255, 52, 20, 0.32)');
                    c.save();
                    c.globalAlpha *= flame;
                    c.fillStyle = glow;
                    c.beginPath();
                    c.arc(0, -68, 125, 0, Math.PI * 2);
                    c.fill();
                    c.restore();

                    poly(c, [[-58, 6], [58, 6], [70, 14], [-70, 14]], 'rgba(0,0,0,0.68)');
                    // Nogi demona i kopyta
                    poly(c, [[-40, -44], [-18, -44], [-26, 2], [-48, 2]], '#590d0d', '#140303', 1.4);
                    poly(c, [[18, -44], [40, -44], [48, 2], [26, 2]], '#450909', '#140303', 1.4);

                    // Karmazynowy tors demona
                    poly(c, [[-48, -112 + bob], [48, -112 + bob], [38, -42], [-38, -42]], '#8c1414', '#140303', 1.6);
                    poly(c, [[-34, -102 + bob], [0, -108 + bob], [-4, -48], [-28, -48]], '#b31d1d');
                    poly(c, [[0, -108 + bob], [34, -102 + bob], [28, -48], [-4, -48]], '#6e0e0e');

                    // Cztery ramiona i ogniste miecze Zamoraka
                    poly(c, [[-74, -104 + bob], [-46, -108 + bob], [-52, -62 + bob], [-78, -66 + bob]], '#7a1010', '#140303', 1.3);
                    poly(c, [[46, -108 + bob], [74, -104 + bob], [78, -66 + bob], [52, -62 + bob]], '#610c0c', '#140303', 1.3);
                    // Scimitary ognia
                    poly(c, [[-78, -66 + bob], [-104, -116 + bob], [-94, -120 + bob], [-72, -68 + bob]], `rgba(255, 110, 20, ${flame})`, '#3b0808', 1);
                    poly(c, [[78, -66 + bob], [104, -116 + bob], [94, -120 + bob], [72, -68 + bob]], `rgba(255, 110, 20, ${flame})`, '#3b0808', 1);

                    // Glowa demona, wielkie zakrzywione rogi i zolta broda
                    poly(c, [[-26, -142 + bob], [26, -142 + bob], [30, -112 + bob], [-30, -112 + bob]], '#9e1717', '#140303', 1.5);
                    poly(c, [[-24, -140 + bob], [-54, -166 + bob], [-38, -134 + bob], [-16, -142 + bob]], '#2b1b17', '#0d0404', 1.2);
                    poly(c, [[24, -140 + bob], [54, -166 + bob], [38, -134 + bob], [16, -142 + bob]], '#1f1310', '#0d0404', 1.2);
                    poly(c, [[-17, -130 + bob], [-6, -130 + bob], [-8, -124 + bob], [-16, -124 + bob]], '#ffff00');
                    poly(c, [[6, -130 + bob], [17, -130 + bob], [16, -124 + bob], [8, -124 + bob]], '#ffff00');

                    c.restore();
                }

                // BOSS GWD 3: NEX (Ancient Prison / Zaros)
                function drawNex(c, x, y, sc, t) {
                    const hover = Math.sin(t * 2.4) * 5;
                    const wing = Math.sin(t * 3.0) * 7;
                    const pulse = 0.75 + Math.cos(t * 3.5) * 0.25;
                    c.save();
                    c.translate(x, y + hover);
                    c.scale(sc, sc);

                    const glow = constantBossGlow(c, 'nex', -68, 130, 'rgba(176, 82, 255, 0.32)');
                    c.save();
                    c.globalAlpha *= pulse;
                    c.fillStyle = glow;
                    c.beginPath();
                    c.arc(0, -68, 130, 0, Math.PI * 2);
                    c.fill();
                    c.restore();

                    // Antyczne purpurowe skrzydla Zarosa
                    poly(c, [[-24, -92], [-96, -136 + wing], [-78, -76 + wing * 0.5], [-30, -64]], '#4d1f7a', '#160726', 1.4);
                    poly(c, [[-96, -136 + wing], [-64, -108 + wing * 0.6], [-78, -76 + wing * 0.5]], '#8c42d6');
                    poly(c, [[24, -92], [96, -136 + wing], [78, -76 + wing * 0.5], [30, -64]], '#3b1661', '#160726', 1.4);
                    poly(c, [[96, -136 + wing], [64, -108 + wing * 0.6], [78, -76 + wing * 0.5]], '#7532b8');

                    // Smukla sylwetka w starozytnej zbroi Zarosa
                    poly(c, [[-28, -98], [28, -98], [34, -34], [0, -18], [-34, -34]], '#36224a', '#12081c', 1.5);
                    poly(c, [[-18, -92], [18, -92], [22, -42], [-22, -42]], '#643c8c');
                    // Symbol Zarosa na piersi
                    poly(c, [[0, -82], [10, -70], [0, -58], [-10, -70]], '#d580ff');

                    // Ramiona i krysztalowe pazury
                    poly(c, [[-46, -94], [-26, -98], [-32, -52], [-50, -56]], '#4a2b69', '#12081c', 1.2);
                    poly(c, [[26, -98], [46, -94], [50, -56], [32, -52]], '#381f52', '#12081c', 1.2);

                    // Glowa w masce, rogi i swiecace fioletowe oczy
                    poly(c, [[-18, -128], [18, -128], [22, -100], [-22, -100]], '#59357d', '#12081c', 1.4);
                    poly(c, [[-16, -126], [-32, -148], [-8, -128]], '#b366ff', '#12081c', 1.1);
                    poly(c, [[16, -126], [32, -148], [8, -128]], '#9933ff', '#12081c', 1.1);
                    poly(c, [[-12, -116], [-4, -116], [-5, -111], [-11, -111]], '#f0b3ff');
                    poly(c, [[4, -116], [12, -116], [11, -111], [5, -111]], '#f0b3ff');

                    c.restore();
                }

                // BOSS GWD 4: KREE'ARRA (Armadyl Eyrie)
                function drawKreeArra(c, x, y, sc, t) {
                    const hover = Math.sin(t * 2.1 + 0.8) * 4;
                    const wing = Math.sin(t * 2.8) * 8;
                    c.save();
                    c.translate(x, y + hover);
                    c.scale(sc, sc);

                    const glow = constantBossGlow(c, 'kree', -70, 130, 'rgba(235, 220, 185, 0.25)');
                    c.fillStyle = glow;
                    c.beginPath();
                    c.arc(0, -70, 130, 0, Math.PI * 2);
                    c.fill();

                    // Potezne bialo-zlote skrzydla Aviansie
                    poly(c, [[-32, -98], [-112, -144 + wing], [-92, -74 + wing * 0.5], [-40, -64]], '#e6dec8', '#292218', 1.5);
                    poly(c, [[-112, -144 + wing], [-76, -112 + wing * 0.6], [-92, -74 + wing * 0.5]], '#ffffff');
                    poly(c, [[32, -98], [112, -144 + wing], [92, -74 + wing * 0.5], [40, -64]], '#cfc4a8', '#292218', 1.5);
                    poly(c, [[112, -144 + wing], [76, -112 + wing * 0.6], [92, -74 + wing * 0.5]], '#f5f0e1');

                    // Szpony i nogi ptaka
                    poly(c, [[-34, -38], [-16, -38], [-24, 4], [-42, 4]], '#d4a024', '#292218', 1.3);
                    poly(c, [[16, -38], [34, -38], [42, 4], [24, 4]], '#b88618', '#292218', 1.3);

                    // Zbroja Armadyla na torsie
                    poly(c, [[-44, -108], [44, -108], [36, -36], [-36, -36]], '#bfb293', '#292218', 1.6);
                    poly(c, [[-28, -98], [28, -98], [22, -46], [-22, -46]], '#e8dec3');
                    poly(c, [[-14, -84], [14, -84], [0, -60]], '#e5b822');

                    // Orla glowa Kree'arry, dziob i helm
                    poly(c, [[-24, -140], [24, -140], [28, -108], [-28, -108]], '#f5f2eb', '#292218', 1.5);
                    poly(c, [[-10, -124], [10, -124], [0, -108]], '#f2b718', '#292218', 1.2);
                    poly(c, [[-16, -130], [-7, -130], [-8, -125], [-15, -125]], '#00ffff');
                    poly(c, [[7, -130], [16, -130], [15, -125], [8, -125]], '#00ffff');

                    c.restore();
                }

                // BOSS GWD 5: COMMANDER ZILYANA (Saradomin Encampment)
                function drawCommanderZilyana(c, x, y, sc, t) {
                    const hover = Math.sin(t * 2.3 + 1.5) * 3.5;
                    const wing = Math.sin(t * 2.9) * 5;
                    c.save();
                    c.translate(x, y + hover);
                    c.scale(sc, sc);

                    const glow = constantBossGlow(c, 'zilyana', -66, 120, 'rgba(72, 178, 255, 0.28)');
                    c.fillStyle = glow;
                    c.beginPath();
                    c.arc(0, -66, 120, 0, Math.PI * 2);
                    c.fill();

                    // Anielskie skrzydla Icyene
                    poly(c, [[-22, -94], [-82, -132 + wing], [-66, -74 + wing * 0.5], [-26, -66]], '#e6f3ff', '#162c42', 1.4);
                    poly(c, [[22, -94], [82, -132 + wing], [66, -74 + wing * 0.5], [26, -66]], '#cce6ff', '#162c42', 1.4);

                    // Bialo-niebieska zbroja Saradomina
                    poly(c, [[-26, -96], [26, -96], [34, -22], [-34, -22]], '#f0f7ff', '#162c42', 1.5);
                    poly(c, [[-18, -90], [18, -90], [22, -36], [-22, -36]], '#2b7de0');
                    // Gwiazda Saradomina
                    poly(c, [[0, -82], [6, -68], [0, -54], [-6, -68]], '#ffd700');
                    poly(c, [[-12, -68], [12, -68], [0, -64]], '#ffd700');

                    // Saradomin Sword w prawej rece i tarcza w lewej
                    poly(c, [[-44, -92], [-48, -148], [-40, -148], [-38, -92]], '#99e6ff', '#0f2b45', 1.1);
                    poly(c, [[28, -86], [52, -86], [52, -56], [40, -42], [28, -56]], '#2b7de0', '#0f2b45', 1.3);
                    poly(c, [[40, -80], [44, -64], [40, -48], [36, -64]], '#ffd700');

                    // Glowa i zlote wlosy
                    poly(c, [[-16, -124], [16, -124], [18, -98], [-18, -98]], '#ffe0bd', '#162c42', 1.3);
                    poly(c, [[-19, -128], [19, -128], [22, -104], [16, -116], [-16, -116], [-22, -104]], '#ffd700', '#162c42', 1.1);

                    c.restore();
                }

                // BOSS: VERZIK VITUR — pajecza krolowa Theatre of Blood
                function drawVerzik(c, x, y, sc, t) {
                    const pulse = .72 + Math.sin(t*3.1)*.18;
                    const wing = Math.sin(t*2.2)*9;
                    c.save(); c.translate(x,y); c.scale(sc,sc);
                    const aura=constantBossGlow(c, 'verzik', -86, 145, 'rgba(225,35,83,.30)');
                    c.save(); c.globalAlpha *= pulse;
                    c.fillStyle=aura; c.beginPath(); c.arc(0,-86,145,0,Math.PI*2); c.fill();
                    c.restore();
                    poly(c,[[-70,8],[-35,3],[0,9],[38,3],[72,8],[54,18],[-54,18]],'rgba(0,0,0,.62)');
                    // pajecze konczyny
                    poly(c,[[-34,-70],[-62,-48],[-112,-20],[-106,-12],[-55,-35],[-20,-42]],'#4b1729','#160710',2);
                    poly(c,[[34,-70],[62,-48],[112,-20],[106,-12],[55,-35],[20,-42]],'#64182e','#160710',2);
                    poly(c,[[-42,-45],[-78,-25],[-94,16],[-84,18],[-60,-12],[-20,-24]],'#351321','#160710',2);
                    poly(c,[[42,-45],[78,-25],[94,16],[84,18],[60,-12],[20,-24]],'#4a1427','#160710',2);
                    // skrzydla nietoperza
                    poly(c,[[-30,-105],[-104,-155+wing],[-84,-89+wing*.4],[-44,-67]],'#5a1b37','#1a0710',1.5);
                    poly(c,[[-104,-155+wing],[-65,-120+wing*.5],[-84,-89+wing*.4]],'#a52c50');
                    poly(c,[[30,-105],[104,-155-wing],[84,-89-wing*.4],[44,-67]],'#3d1429','#1a0710',1.5);
                    poly(c,[[104,-155-wing],[65,-120-wing*.5],[84,-89-wing*.4]],'#8e2346');
                    // korpus i suknia
                    poly(c,[[-39,-108],[39,-108],[49,-42],[67,7],[-67,7],[-49,-42]],'#701d37','#1b0811',1.8);
                    poly(c,[[-36,-100],[0,-112],[0,-40],[-42,-38]],'#b83255','#35101e',1);
                    poly(c,[[0,-112],[36,-100],[42,-38],[0,-40]],'#4b152b','#1b0811',1);
                    // twarz i korona
                    poly(c,[[-25,-145],[25,-145],[31,-111],[0,-98],[-31,-111]],'#d6a5a0','#3d1821',1.4);
                    poly(c,[[-27,-144],[-42,-169],[-12,-153],[0,-178],[13,-153],[42,-169],[27,-144]],'#9c3150','#3b1020',1.2);
                    poly(c,[[-17,-130],[-5,-130],[-7,-124],[-16,-124]],'#ff3b77');
                    poly(c,[[5,-130],[17,-130],[16,-124],[7,-124]],'#ff3b77');
                    poly(c,[[-10,-111],[10,-111],[0,-103]],'#4b152b');
                    // swiecace czerwone serce
                    poly(c,[[-12,-78],[0,-91],[12,-78],[0,-60]],`rgba(255,54,102,${pulse})`,'#ff9bb5',.8);
                    c.restore();
                }

                // BOSS: WARDENS — kamienny straznik Tombs of Amascut
                function drawWardens(c, x, y, sc, t) {
                    const pulse=.68+Math.sin(t*2.7)*.25, rise=Math.sin(t*1.4)*2.5;
                    c.save(); c.translate(x,y); c.scale(sc,sc);
                    const aura=c.createRadialGradient(0,-78,8,0,-78,150);
                    aura.addColorStop(0,`rgba(239,174,79,${.24*pulse})`); aura.addColorStop(.55,'rgba(34,174,190,.08)'); aura.addColorStop(1,'rgba(0,0,0,0)');
                    c.fillStyle=aura; c.beginPath(); c.arc(0,-78,150,0,Math.PI*2); c.fill();
                    poly(c,[[-72,8],[-42,0],[42,0],[72,8],[52,19],[-52,19]],'rgba(0,0,0,.65)');
                    // nogi i masywne kamienne stopy
                    poly(c,[[-38,-40],[-8,-40],[-13,3],[-48,8],[-58,-2]],'#65513a','#21180f',1.7);
                    poly(c,[[8,-40],[38,-40],[58,-2],[48,8],[13,3]],'#493b2c','#21180f',1.7);
                    poly(c,[[-52,-3],[-16,-5],[-12,8],[-62,11]],'#a17c4d','#21180f',1);
                    poly(c,[[16,-5],[52,-3],[62,11],[12,8]],'#80613d','#21180f',1);
                    // tulow jak monumentalny posag
                    poly(c,[[-47,-112+rise],[47,-112+rise],[58,-42],[34,-25],[-34,-25],[-58,-42]],'#80613f','#21180f',2);
                    poly(c,[[-42,-105+rise],[0,-115+rise],[0,-37],[-35,-32]],'#b18b52','#342515',1);
                    poly(c,[[0,-115+rise],[42,-105+rise],[35,-32],[0,-37]],'#59452f','#21180f',1);
                    // naramienniki i ramiona
                    poly(c,[[-49,-102+rise],[-78,-91],[-87,-38],[-64,-29],[-43,-67]],'#8c6b43','#241a10',1.5);
                    poly(c,[[49,-102+rise],[78,-91],[87,-38],[64,-29],[43,-67]],'#6b5338','#241a10',1.5);
                    poly(c,[[-82,-43],[-91,-25],[-70,-17],[-60,-33]],'#c19a5c','#3b2a17',1);
                    poly(c,[[82,-43],[91,-25],[70,-17],[60,-33]],'#967447','#3b2a17',1);
                    // faraonski helm i korona
                    poly(c,[[-37,-150+rise],[37,-150+rise],[48,-112+rise],[0,-96+rise],[-48,-112+rise]],'#b38b4e','#2b1c0d',1.7);
                    poly(c,[[-37,-148+rise],[-61,-126+rise],[-48,-105+rise],[-27,-111+rise]],'#d2ad69','#4a3218',1);
                    poly(c,[[37,-148+rise],[61,-126+rise],[48,-105+rise],[27,-111+rise]],'#81633d','#2b1c0d',1);
                    poly(c,[[0,-171+rise],[13,-146+rise],[0,-133+rise],[-13,-146+rise]],'#e3bd70','#4a3218',1);
                    // twarz i oczy
                    poly(c,[[-25,-139+rise],[25,-139+rise],[20,-111+rise],[0,-102+rise],[-20,-111+rise]],'#d2ae70','#4a3218',1.2);
                    poly(c,[[-19,-128+rise],[-5,-128+rise],[-7,-121+rise],[-18,-121+rise]],`rgba(63,246,255,${pulse})`);
                    poly(c,[[5,-128+rise],[19,-128+rise],[18,-121+rise],[7,-121+rise]],`rgba(63,246,255,${pulse})`);
                    // rdzen pradawnej energii
                    poly(c,[[-17,-83+rise],[0,-101+rise],[17,-83+rise],[0,-57+rise]],'#163c4c','#63efff',1.2);
                    poly(c,[[-7,-82+rise],[0,-92+rise],[7,-82+rise],[0,-68+rise]],`rgba(111,255,246,${pulse})`);
                    c.restore();
                }

                // BOSS 2: VORKATH (Lodowy smok z Ungael)
                function drawVorkath(c, x, y, sc, t) {
                    const breath = Math.sin(t * 1.9 + 1) * 3.5;
                    const wingFlap = Math.sin(t * 2.5) * 6;
                    const frost = 0.72 + Math.cos(t * 3.6) * 0.28;
                    c.save();
                    c.translate(x, y);
                    c.scale(sc, sc);

                    // Lodowa poswiata
                    const glow = c.createRadialGradient(0, -70, 10, 0, -70, 140);
                    glow.addColorStop(0, `rgba(0, 216, 255, ${0.28 * frost})`);
                    glow.addColorStop(0.6, 'rgba(31, 107, 153, 0.10)');
                    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
                    c.fillStyle = glow;
                    c.beginPath();
                    c.arc(0, -70, 140, 0, Math.PI * 2);
                    c.fill();

                    poly(c, [[-68, 6], [68, 6], [80, 16], [-80, 16]], 'rgba(0,0,0,0.68)');

                    // Rozpostarte skrzydla
                    poly(c, [[-38, -96 + breath], [-102, -142 + wingFlap], [-84, -84 + wingFlap * 0.5], [-46, -72 + breath]], '#1e4e7d', '#091929', 1.4);
                    poly(c, [[-102, -142 + wingFlap], [-74, -114 + wingFlap * 0.6], [-84, -84 + wingFlap * 0.5]], '#3b82c4');
                    poly(c, [[38, -96 + breath], [102, -142 + wingFlap], [84, -84 + wingFlap * 0.5], [46, -72 + breath]], '#183f66', '#091929', 1.4);
                    poly(c, [[102, -142 + wingFlap], [74, -114 + wingFlap * 0.6], [84, -84 + wingFlap * 0.5]], '#2e6da8');

                    // Smocze lapy
                    poly(c, [[-38, -44], [-18, -44], [-24, 2], [-48, 2]], '#2b6cb0', '#091929', 1.3);
                    poly(c, [[18, -44], [38, -44], [48, 2], [24, 2]], '#21548a', '#091929', 1.3);

                    // Tulow + jasnoniebieskie luski piersiowe
                    poly(c, [[-44, -106 + breath], [44, -106 + breath], [36, -40], [-36, -40]], '#2c6fb5', '#091929', 1.6);
                    poly(c, [[-24, -98 + breath], [24, -98 + breath], [18, -48], [-18, -48]], '#85c7f7', '#1a4973', 1);

                    // Szyja i glowa z bialymi rogami
                    poly(c, [[-22, -136 + breath], [22, -136 + breath], [28, -104 + breath], [-28, -104 + breath]], '#3182ce', '#091929', 1.4);
                    poly(c, [[-30, -158 + breath], [30, -158 + breath], [36, -128 + breath], [-36, -128 + breath]], '#3b8ed9', '#091929', 1.5);
                    poly(c, [[-26, -158 + breath], [-42, -176 + breath], [-16, -158 + breath]], '#e6f0fa', '#091929', 1.1);
                    poly(c, [[26, -158 + breath], [42, -176 + breath], [16, -158 + breath]], '#cbd9e6', '#091929', 1.1);
                    poly(c, [[-22, -147 + breath], [-8, -147 + breath], [-10, -141 + breath], [-20, -141 + breath]], '#00ffff');
                    poly(c, [[8, -147 + breath], [22, -147 + breath], [20, -141 + breath], [10, -141 + breath]], '#00ffff');

                    c.restore();
                }

                // BOSS 3: GREAT OLM — pradawny smok Chambers of Xeric
                function drawGreatOlm(c, x, y, sc, t) {
                    const sway=Math.sin(t*1.25)*3, pulse=.72+Math.sin(t*2.8)*.22;
                    c.save(); c.translate(x,y); c.scale(sc,sc);
                    const glow=constantBossGlow(c, 'olm', -80, 155, 'rgba(62,255,166,.27)');
                    c.save(); c.globalAlpha *= pulse;
                    c.fillStyle=glow; c.beginPath(); c.arc(0,-80,155,0,Math.PI*2); c.fill();
                    c.restore();
                    poly(c,[[-94,9],[-55,0],[50,0],[94,9],[70,20],[-70,20]],'rgba(0,0,0,.68)');
                    // rozlozyste smocze lapy i pazury
                    poly(c,[[-60,-56],[-35,-53],[-50,3],[-77,8]],'#aebdb6','#17251e',1.6);
                    poly(c,[[35,-53],[60,-56],[77,8],[50,3]],'#849c90','#17251e',1.6);
                    poly(c,[[-75,3],[-49,0],[-46,12],[-84,14]],'#e5eee8','#263b30',1);
                    poly(c,[[49,0],[75,3],[84,14],[46,12]],'#b9c9c0','#263b30',1);
                    // dlugi, masywny korpus
                    poly(c,[[-66,-100+sway],[-32,-126+sway],[38,-122+sway],[75,-84+sway],[61,-38],[28,-20],[-47,-25],[-75,-57]],'#d9e5de','#1a3025',1.8);
                    poly(c,[[-66,-100+sway],[-32,-126+sway],[-5,-66],[-47,-25],[-75,-57]],'#f5faf6','#294236',1);
                    poly(c,[[-32,-126+sway],[38,-122+sway],[61,-84+sway],[-5,-66]],'#b5c9bf','#294236',1);
                    poly(c,[[-5,-66],[61,-84+sway],[75,-38],[28,-20]],'#82998d','#1a3025',1);
                    // grzbietowe krysztaly
                    for(let i=0;i<5;i++){const xx=-35+i*18; poly(c,[[xx,-112+sway],[xx+8,-137-(i%2)*9+sway],[xx+17,-111+sway]],i%2?'#5affad':'#28c982','#0b5637',.9);}
                    // wielka smocza glowa i rogi
                    poly(c,[[-35,-147+sway],[24,-151+sway],[53,-126+sway],[42,-99+sway],[-12,-91+sway],[-45,-112+sway]],'#edf5f0','#233c30',1.7);
                    poly(c,[[-30,-145+sway],[-62,-176+sway],[-17,-155+sway]],'#45e99a','#0d5435',1.2);
                    poly(c,[[12,-149+sway],[43,-181+sway],[32,-145+sway]],'#2fcf83','#0d5435',1.2);
                    poly(c,[[18,-130+sway],[36,-128+sway],[32,-120+sway],[17,-122+sway]],`rgba(0,255,111,${pulse})`);
                    poly(c,[[-7,-107+sway],[17,-103+sway],[7,-96+sway],[-9,-99+sway]],'#526b5e');
                    // kryształowy blask na skroni
                    poly(c,[[47,-91+sway],[58,-111+sway],[67,-91+sway],[57,-73+sway]],'#43ffad','#0b5637',1);
                    c.restore();
                }

                // BOSS 5: ZULRAH (Waz morski / kobra z bagien Zul-Andra)
                function drawZulrah(c, x, y, sc, t) {
                    const slither = Math.sin(t * 2.2) * 5;
                    const bob = Math.cos(t * 2.5) * 3.5;
                    const venom = 0.72 + Math.sin(t * 3.8) * 0.28;
                    c.save();
                    c.translate(x, y);
                    c.scale(sc, sc);

                    // Toksyczna aura bagna i plusk wody
                    const glow = constantBossGlow(c, 'zulrah', -68, 125, 'rgba(0, 235, 145, 0.26)');
                    c.save();
                    c.globalAlpha *= venom;
                    c.fillStyle = glow;
                    c.beginPath();
                    c.arc(0, -68, 125, 0, Math.PI * 2);
                    c.fill();
                    c.restore();

                    // Kregi na wodzie u podstawy weza
                    c.strokeStyle = 'rgba(72, 235, 178, 0.42)';
                    c.lineWidth = 2;
                    c.beginPath();
                    c.ellipse(-4, 6, 62 + slither * 0.6, 10, 0, 0, Math.PI * 2);
                    c.stroke();

                    // Ogon weza wynurzajacy sie z bagna po prawej
                    poly(c, [[34, 6], [56, -42 - bob * 0.6], [74, -68 - bob], [66, -34], [52, 6]], '#136e53', '#05241b', 1.4);
                    poly(c, [[56, -42 - bob * 0.6], [74, -68 - bob], [62, -46]], '#2ec497');

                    // Wygięte w ksztalt litery "S" wezowe cialo z luskami
                    poly(c, [[-34, 8], [-54, -28 + bob * 0.4], [-38, -68 + bob * 0.6], [-8, -62 + bob * 0.6], [-18, -22 + bob * 0.3], [4, 8]], '#147a5c', '#05241b', 1.5);
                    // Jasny brzuch weza w poprzeczne segmenty
                    poly(c, [[-26, 4], [-42, -26 + bob * 0.4], [-30, -56 + bob * 0.6], [-20, -52 + bob * 0.6], [-30, -24 + bob * 0.3], [-14, 4]], '#47cfa4');
                    // Grzbietowe kolce / pletwy wezowe
                    poly(c, [[-54, -28 + bob * 0.4], [-68, -36 + bob * 0.4], [-50, -44 + bob * 0.5]], '#ffd166', '#05241b', 0.9);
                    poly(c, [[-44, -56 + bob * 0.6], [-60, -66 + bob * 0.6], [-38, -68 + bob * 0.6]], '#ffd166', '#05241b', 0.9);

                    // Wygieta szyja kobry
                    poly(c, [[-36, -66 + bob * 0.6], [-22, -108 + bob + slither * 0.4], [14, -106 + bob + slither * 0.4], [2, -62 + bob * 0.6]], '#188c6a', '#05241b', 1.5);

                    // Szeroki kolnierz / kaptur kobry (charakterystyczna grzywa Zulraha)
                    poly(c, [[-42 + slither * 0.5, -128 + bob], [-24 + slither * 0.4, -152 + bob], [22 + slither * 0.4, -150 + bob], [38 + slither * 0.5, -124 + bob], [26 + slither * 0.4, -98 + bob], [-28 + slither * 0.4, -100 + bob]], '#11634b', '#05241b', 1.6);
                    poly(c, [[-32 + slither * 0.5, -124 + bob], [-18 + slither * 0.4, -142 + bob], [16 + slither * 0.4, -140 + bob], [28 + slither * 0.5, -120 + bob], [18 + slither * 0.4, -104 + bob], [-20 + slither * 0.4, -106 + bob]], '#26b388');
                    // Zlote kolce na kapturze
                    poly(c, [[-36 + slither * 0.5, -134 + bob], [-52 + slither * 0.6, -146 + bob], [-28 + slither * 0.4, -146 + bob]], '#ffcf56', '#05241b', 1);
                    poly(c, [[34 + slither * 0.5, -132 + bob], [50 + slither * 0.6, -144 + bob], [26 + slither * 0.4, -144 + bob]], '#ffcf56', '#05241b', 1);

                    // Wydluzony wezowy pysk kobry
                    poly(c, [[-16 + slither * 0.6, -138 + bob], [24 + slither * 0.6, -136 + bob], [34 + slither * 0.7, -120 + bob], [-14 + slither * 0.6, -116 + bob]], '#1fa37b', '#05241b', 1.5);
                    poly(c, [[-10 + slither * 0.6, -134 + bob], [20 + slither * 0.6, -132 + bob], [26 + slither * 0.7, -122 + bob], [-8 + slither * 0.6, -120 + bob]], '#52e0b4');

                    // Gadzina zrenica / zolte oczy
                    poly(c, [[4 + slither * 0.65, -130 + bob], [15 + slither * 0.65, -129 + bob], [13 + slither * 0.65, -124 + bob], [3 + slither * 0.65, -125 + bob]], '#ffff00');

                    // Ostre biale kly jadowe
                    poly(c, [[10 + slither * 0.7, -118 + bob], [13 + slither * 0.7, -105 + bob], [16 + slither * 0.7, -118 + bob]], '#ffffff', '#05241b', 0.8);
                    poly(c, [[22 + slither * 0.7, -118 + bob], [25 + slither * 0.7, -106 + bob], [28 + slither * 0.7, -118 + bob]], '#ffffff', '#05241b', 0.8);

                    // Rozdwojony czerwony jezyk weza
                    const tongueOut = 6 + Math.sin(t * 6.5) * 4;
                    c.strokeStyle = '#ff3b5c';
                    c.lineWidth = 2;
                    c.beginPath();
                    c.moveTo(28 + slither * 0.7, -116 + bob);
                    c.lineTo(34 + slither * 0.7 + tongueOut, -110 + bob);
                    c.lineTo(40 + slither * 0.7 + tongueOut, -113 + bob);
                    c.moveTo(34 + slither * 0.7 + tongueOut, -110 + bob);
                    c.lineTo(39 + slither * 0.7 + tongueOut, -106 + bob);
                    c.stroke();

                    c.restore();
                }

                // Dynamiczne drobiny energii unoszace sie nad biomami
                const embers = Array.from({ length: 44 }, () => ({
                    rx: Math.random(),
                    y: 0.45 + Math.random() * 0.50,
                    vy: 0.0007 + Math.random() * 0.0012,
                    size: 1.5 + Math.random() * 2.0,
                    phase: Math.random() * Math.PI * 2
                }));

                let staticWorldPainted = false;
                let staticHeaderPainted = false;
                function resize() {
                    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
                    const nextWidth = window.innerWidth;
                    const nextHeight = window.innerHeight;
                    const parent = headerCanvas?.parentElement;
                    const nextHeaderW = parent ? parent.clientWidth : nextWidth;
                    const nextHeaderH = parent ? parent.clientHeight : 360;
                    if (staticLayer && nextDpr === dpr && nextWidth === width && nextHeight === height && (!headerCtx || (nextHeaderW === headerW && nextHeaderH === headerH))) return;
                    bossGlowCache.clear();
                    staticWorldPainted = false;
                    staticHeaderPainted = false;
                    dpr = nextDpr;
                    width = nextWidth;
                    height = nextHeight;
                    canvas.width = Math.floor(width * dpr);
                    canvas.height = Math.floor(height * dpr);
                    rebuildStaticScene();
                }

                window.addEventListener('resize', resize);
                resize();
                // Header content can resize after fonts, ticker or asynchronous panels load.
                // Rebuild at its actual layout size instead of stretching the initial bitmap.
                if (firefox && headerCanvas?.parentElement && typeof ResizeObserver === 'function') {
                    const headerResizeObserver = new ResizeObserver(() => resize());
                    headerResizeObserver.observe(headerCanvas.parentElement);
                }

                let lastWorldFrame = null;
                document.addEventListener('visibilitychange', () => { lastWorldFrame = null; });
                function renderFrame(nowMs) {
                    const step = lastWorldFrame === null ? 1 : Math.min(6, Math.max(0, (nowMs - lastWorldFrame) * 0.06));
                    lastWorldFrame = nowMs;
                    const t = nowMs * 0.001;

                    // 1. Renderowanie 5 biomow i 5 bossow God Wars Dungeon w samym <header>
                    if (headerCtx && headerStaticLayer && ((headerVisible && headerW >= 1120) || !staticHeaderPainted)) {
                        const displayCtx = headerCtx;
                        if (headerFilterCtx) {
                            headerFilterCtx.setTransform(1, 0, 0, 1, 0, 0);
                            headerFilterCtx.clearRect(0, 0, headerFilterBuffer.width, headerFilterBuffer.height);
                            headerFilterCtx.drawImage(headerRawPatch || headerStaticLayer, 0, 0);
                            headerCtx = headerFilterCtx;
                        }
                        headerCtx.save();
                        headerCtx.scale(dpr, dpr);
                        // All five animated bosses fit above this conservative lower bound.
                        // Include maximum hover, glow radius and antialiasing margin.
                        const animatedBottom = Math.min(headerH, Math.ceil(Math.max(headerH * 0.22 + 40, 74 + 40) + 4));
                        if (!headerFilterCtx) headerCtx.clearRect(0, 0, headerW, animatedBottom);

                        if (headerW >= 1120) {
                            drawGeneralGraardor(headerCtx, headerW * 0.055, headerH * 0.19, 0.50, t);
                            drawKrilTsutsaroth(headerCtx, headerW * 0.25, headerH * 0.22, 0.50, t);
                            drawNex(headerCtx, headerW * 0.50, 74, 0.46, t);
                            drawKreeArra(headerCtx, headerW * 0.755, headerH * 0.22, 0.50, t);
                            drawCommanderZilyana(headerCtx, headerW * 0.945, headerH * 0.21, 0.50, t);
                        }
                        headerCtx.restore();
                        if (headerFilterCtx) {
                            headerCtx = displayCtx;
                            const paintHeight = Math.min(headerFilterBuffer.height, Math.ceil((animatedBottom + 6) * dpr));
                            headerCtx.clearRect(0, 0, headerCanvas.width, paintHeight);
                            if (headerW >= 1120) {
                            headerCtx.save();
                            headerCtx.beginPath();
                            headerCtx.rect(0, 0, headerCanvas.width, paintHeight);
                            headerCtx.clip();
                            headerCtx.filter = headerFilterValue;
                            headerCtx.drawImage(headerFilterBuffer, 0, 0);
                            headerCtx.restore();
                            }
                        }
                        staticHeaderPainted = true;
                    }

                    // 2. Renderowanie glownego tla strony (5 biomow + 5 bossow: Olm, Zulrah, Verzik, Vorkath, Wardens)
                    if (width >= 900 || !staticWorldPainted) {
                    ctx.save();
                    ctx.scale(dpr, dpr);
                    // The world layer starts with a fully opaque sky covering every pixel.
                    // Its full-size copy replaces the previous frame without a separate clear.
                    if (staticLayer) {
                        if (firefox && staticWorldPainted && width >= 900) {
                            // Only the lower region contains moving bosses and embers.
                            const top = Math.max(0, Math.floor(Math.min(height * .30, height * .91 - 420) * dpr));
                            const rows = staticLayer.height - top;
                            ctx.drawImage(staticLayer, 0, top, staticLayer.width, rows, 0, top / dpr, width, rows / dpr);
                        } else ctx.drawImage(staticLayer, 0, 0, width, height);
                    } else {
                        ctx.clearRect(0, 0, width, height);
                    }

                    if (width >= 900) {
                        const fit = Math.min(1, width / 1440, height / 820);
                        const scale = Math.max(0.56, 0.84 * fit);
                        const baseY = height * 0.91;
                        const x0 = width * 0.105, x1 = width * 0.30, x2 = width * 0.50, x3 = width * 0.70, x4 = width * 0.895;

                        drawGreatOlm(ctx, x0, baseY, scale, t);
                        drawZulrah(ctx, x1, baseY, scale * 1.04, t);
                        drawVerzik(ctx, x2, baseY, scale * 1.02, t);
                        drawVorkath(ctx, x3, baseY, scale * 1.03, t);
                        drawWardens(ctx, x4, baseY, scale, t);

                        for (let i = 0; i < embers.length; i++) {
                            const e = embers[i];
                            e.y -= e.vy * step;
                            if (e.y < 0.34) {
                                e.y = 0.95;
                                e.rx = Math.random();
                            }
                            const px = width * (0.04 + e.rx * 0.92) + Math.sin(t * 1.8 + e.phase) * 8;
                            ctx.fillStyle = i % 3 === 0 ? 'rgba(108,255,197,.40)' : (i % 3 === 1 ? 'rgba(255,91,129,.28)' : 'rgba(174,226,255,.36)');
                            ctx.fillRect(px, e.y * height, e.size, e.size);
                        }
                    }
                    ctx.restore();
                    staticWorldPainted = true;
                    }
                    requestAnimationFrame(renderFrame);
                }

                requestAnimationFrame(renderFrame);
            }

            return { init: initWorldBg };
        })());
