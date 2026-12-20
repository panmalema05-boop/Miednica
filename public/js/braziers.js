/* ==========================================================================
 * BRAZIERS MODULE — Canvas brazier/fire animation for the login header.
 *
 * Dependency: OSRS_CORE from site.js (loaded before this file).
 * Public integration: OSRS_BRAZIERS exposes init() to initAllOsrsModules().
 * DOM and network activity are owned by this module; do not modify chat,
 * radio or tab state here.
 * ========================================================================== */
'use strict';

// MONUMENTALNE POCHODNIE / KOKSOWNIKI OSRS LOGIN SCREEN (CANVAS HD)
        // =========================================================================
        const OSRS_BRAZIERS = Object.freeze((() => {
            const THEMES = [
                {
                    name: 'Ogien Igrzysk (Klasyczny OSRS)',
                    auraInner: 'rgba(255, 200, 65, 0.65)',
                    auraMid: 'rgba(255, 95, 12, 0.28)',
                    coalGlow: '#ff6e00',
                    outer: [235, 58, 8],
                    mid: [255, 162, 24],
                    core: [255, 248, 175],
                    spark: '#ffd866'
                },
                {
                    name: 'Szmaragdowy Ogien (Jak na wzorze)',
                    auraInner: 'rgba(65, 255, 130, 0.62)',
                    auraMid: 'rgba(10, 195, 85, 0.26)',
                    coalGlow: '#18e068',
                    outer: [12, 165, 68],
                    mid: [65, 240, 118],
                    core: [215, 255, 225],
                    spark: '#7affaa'
                },
                {
                    name: 'Blekitny Ogien Saradomina',
                    auraInner: 'rgba(80, 210, 255, 0.62)',
                    auraMid: 'rgba(25, 125, 245, 0.26)',
                    coalGlow: '#29a3ff',
                    outer: [22, 110, 225],
                    mid: [75, 200, 255],
                    core: [225, 248, 255],
                    spark: '#99e6ff'
                }
            ];

            let themeIndex = 0;

            function cycleTheme() {
                themeIndex = (themeIndex + 1) % THEMES.length;
                OSRS_CORE.showToast(`Plomien klanu: ${THEMES[themeIndex].name}`);
            }

            function createBrazierInstance(canvas, seedOffset) {
                const ctx = canvas.getContext('2d');
                if (!ctx) return null;

                const W = canvas.width;
                const H = canvas.height;
                const cx = W * 0.5;
                const bowlTopY = H * 0.48;
                const bowlBottomY = H * 0.665;

                // Wolniejszy, dostojny ruch gestego ognia olimpijskiego / igrzysk
                const particles = Array.from({ length: 54 }, (_, i) => ({
                    x: cx + (Math.random() - 0.5) * 102,
                    y: bowlTopY - Math.random() * 165,
                    vx: (Math.random() - 0.5) * 0.42,
                    vy: -(0.85 + Math.random() * 1.15),
                    size: 14 + Math.random() * 24,
                    life: Math.random(),
                    decay: 0.0055 + Math.random() * 0.0055,
                    wobble: i * 0.7 + seedOffset
                }));

                const sparks = Array.from({ length: 22 }, (_, i) => ({
                    x: cx + (Math.random() - 0.5) * 90,
                    y: bowlTopY - Math.random() * 180,
                    vx: (Math.random() - 0.5) * 0.7,
                    vy: -(1.0 + Math.random() * 1.3),
                    r: 2.0 + Math.random() * 2.8,
                    life: Math.random(),
                    decay: 0.005 + Math.random() * 0.006,
                    phase: i * 1.1 + seedOffset
                }));

                // Cache only the motionless stand; invalidate on theme change.
                let standLayer = null;
                let standTheme = null;
                const firefox = /Firefox\//.test(navigator.userAgent);
                const flameCache = new Map();
                function flameSprite(theme, rgb) {
                    const key = THEMES.indexOf(theme) + ':' + rgb.join(',');
                    if (flameCache.has(key)) return flameCache.get(key);
                    const sprite = document.createElement('canvas');
                    sprite.width = sprite.height = 96;
                    const c = sprite.getContext('2d');
                    const g = c.createRadialGradient(48,48,0,48,48,48);
                    g.addColorStop(0, `rgba(${rgb.join(',')},1)`);
                    g.addColorStop(.55, `rgba(${theme.mid.join(',')},.55)`);
                    g.addColorStop(1, `rgba(${theme.outer.join(',')},0)`);
                    c.fillStyle = g; c.fillRect(0,0,96,96);
                    flameCache.set(key,sprite); return sprite;
                }
                function drawOrnateStand(ctx, theme) {
                    const shaftTop = bowlBottomY - 6;
                    const shaftBottom = H - 10;
                    const shaftW = 36;

                    // 1. Masywna, kuta kolumna / trzon ze stali i zloceniami
                    const shaftGrad = ctx.createLinearGradient(cx - shaftW * 0.5, 0, cx + shaftW * 0.5, 0);
                    shaftGrad.addColorStop(0, '#2c2e33');
                    shaftGrad.addColorStop(0.25, '#a8aeb5');
                    shaftGrad.addColorStop(0.5, '#e2e7ed');
                    shaftGrad.addColorStop(0.75, '#737880');
                    shaftGrad.addColorStop(1, '#1d1f22');

                    ctx.fillStyle = shaftGrad;
                    ctx.strokeStyle = '#0d0e10';
                    ctx.lineWidth = 2.6;
                    ctx.beginPath();
                    ctx.rect(cx - shaftW * 0.5, shaftTop, shaftW, shaftBottom - shaftTop);
                    ctx.fill();
                    ctx.stroke();

                    // Spiralny splot rycerski na kolumnie
                    for (let y = shaftTop + 18; y < shaftBottom - 8; y += 11) {
                        ctx.strokeStyle = 'rgba(20, 22, 25, 0.85)';
                        ctx.lineWidth = 2.8;
                        ctx.beginPath();
                        ctx.moveTo(cx - shaftW * 0.48, y);
                        ctx.bezierCurveTo(cx - 6, y + 6, cx + 6, y + 6, cx + shaftW * 0.48, y + 10);
                        ctx.stroke();

                        ctx.strokeStyle = 'rgba(245, 248, 252, 0.5)';
                        ctx.lineWidth = 1.6;
                        ctx.beginPath();
                        ctx.moveTo(cx - shaftW * 0.44, y + 3);
                        ctx.lineTo(cx + shaftW * 0.44, y + 11);
                        ctx.stroke();
                    }

                    // Zdobione zlote pierscienie wzmacniajace na trzonie
                    [shaftTop + 26, shaftBottom - 18].forEach(ry => {
                        const ringGrad = ctx.createLinearGradient(cx - 26, ry, cx + 26, ry);
                        ringGrad.addColorStop(0, '#593d08');
                        ringGrad.addColorStop(0.35, '#ffd966');
                        ringGrad.addColorStop(0.65, '#d49b1a');
                        ringGrad.addColorStop(1, '#422c04');
                        ctx.fillStyle = ringGrad;
                        ctx.strokeStyle = '#0d0e10';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.roundRect(cx - 24, ry - 5, 48, 10, 4);
                        ctx.fill();
                        ctx.stroke();
                    });

                    // Masywna glowica pod misa
                    const collarGrad = ctx.createLinearGradient(cx - 34, 0, cx + 34, 0);
                    collarGrad.addColorStop(0, '#2e3034');
                    collarGrad.addColorStop(0.35, '#d2d7de');
                    collarGrad.addColorStop(0.7, '#6c7178');
                    collarGrad.addColorStop(1, '#1c1e21');
                    ctx.fillStyle = collarGrad;
                    ctx.beginPath();
                    ctx.ellipse(cx, shaftTop + 5, 30, 16, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#0d0e10';
                    ctx.lineWidth = 2.4;
                    ctx.stroke();

                    // 2. Monumentalna, szeroka misa koksownika
                    const bowlGrad = ctx.createLinearGradient(cx - 82, bowlTopY, cx + 82, bowlBottomY);
                    bowlGrad.addColorStop(0, '#4f5257');
                    bowlGrad.addColorStop(0.24, '#c4cad2');
                    bowlGrad.addColorStop(0.5, '#686c73');
                    bowlGrad.addColorStop(0.78, '#9aa0a8');
                    bowlGrad.addColorStop(1, '#232528');

                    ctx.fillStyle = bowlGrad;
                    ctx.strokeStyle = '#0d0e10';
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.moveTo(cx - 80, bowlTopY);
                    ctx.bezierCurveTo(cx - 80, bowlBottomY - 6, cx - 34, bowlBottomY + 6, cx, bowlBottomY + 6);
                    ctx.bezierCurveTo(cx + 34, bowlBottomY + 6, cx + 80, bowlBottomY - 6, cx + 80, bowlTopY);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();

                    // Kute skrzydla / wsporniki po bokach
                    const drawWingBracket = (dir) => {
                        ctx.save();
                        ctx.beginPath();
                        ctx.moveTo(cx + dir * 20, shaftTop + 12);
                        ctx.bezierCurveTo(cx + dir * 36, shaftTop - 12, cx + dir * 70, bowlTopY + 34, cx + dir * 88, bowlTopY + 10);
                        ctx.lineTo(cx + dir * 80, bowlTopY + 2);
                        ctx.bezierCurveTo(cx + dir * 62, bowlTopY + 22, cx + dir * 34, shaftTop - 22, cx + dir * 16, shaftTop + 2);
                        ctx.closePath();
                        ctx.fillStyle = '#b9c0c8';
                        ctx.fill();
                        ctx.strokeStyle = '#0d0e10';
                        ctx.lineWidth = 2.2;
                        ctx.stroke();

                        // Rzezbiony medalion na koncu wspornika
                        ctx.beginPath();
                        ctx.arc(cx + dir * 85, bowlTopY + 10, 9.5, 0, Math.PI * 2);
                        ctx.fillStyle = '#e5b822';
                        ctx.fill();
                        ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(cx + dir * 85, bowlTopY + 10, 4.5, 0, Math.PI * 2);
                        ctx.fillStyle = '#fff3b0';
                        ctx.fill();
                        ctx.restore();
                    };
                    drawWingBracket(-1);
                    drawWingBracket(1);

                    // Centralny klanowy herb / tarcza z diamentem na misie
                    ctx.fillStyle = '#d4dae2';
                    ctx.strokeStyle = '#0d0e10';
                    ctx.lineWidth = 2.2;
                    ctx.beginPath();
                    ctx.moveTo(cx - 16, bowlTopY + 14);
                    ctx.lineTo(cx + 16, bowlTopY + 14);
                    ctx.lineTo(cx + 14, bowlTopY + 36);
                    ctx.lineTo(cx, bowlTopY + 48);
                    ctx.lineTo(cx - 14, bowlTopY + 36);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();

                    // Zloty klejnot na tarczy
                    ctx.fillStyle = '#ffd700';
                    ctx.beginPath();
                    ctx.moveTo(cx, bowlTopY + 19);
                    ctx.lineTo(cx + 8, bowlTopY + 29);
                    ctx.lineTo(cx, bowlTopY + 40);
                    ctx.lineTo(cx - 8, bowlTopY + 29);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();

                    // Krawedz / korona misy z odbiciem plomieni
                    const rimGrad = ctx.createLinearGradient(cx - 84, bowlTopY - 6, cx + 84, bowlTopY + 6);
                    rimGrad.addColorStop(0, '#3d4045');
                    rimGrad.addColorStop(0.22, '#e6ebf0');
                    rimGrad.addColorStop(0.5, theme.coalGlow);
                    rimGrad.addColorStop(0.78, '#e6ebf0');
                    rimGrad.addColorStop(1, '#32353a');

                    ctx.fillStyle = rimGrad;
                    ctx.strokeStyle = '#0d0e10';
                    ctx.lineWidth = 2.4;
                    ctx.beginPath();
                    ctx.roundRect(cx - 84, bowlTopY - 7, 168, 13, 6);
                    ctx.fill();
                    ctx.stroke();

                    // Rozzarzone wegle nad krawedzia misy
                    ctx.fillStyle = theme.coalGlow;
                    ctx.beginPath();
                    ctx.ellipse(cx, bowlTopY - 6, 68, 10, 0, Math.PI, Math.PI * 2);
                    ctx.fill();
                }

                return function render(t, step = 1) {
                    const theme = THEMES[themeIndex];
                    ctx.clearRect(0, 0, W, H);

                    // 1. Potezna poswiata plomienia igrzysk
                    const pulse = 0.92 + Math.sin(t * 2.8 + seedOffset) * 0.08;
                    const aura = ctx.createRadialGradient(cx, bowlTopY - 72, 12, cx, bowlTopY - 72, 152 * pulse);
                    aura.addColorStop(0, theme.auraInner);
                    aura.addColorStop(0.45, theme.auraMid);
                    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
                    ctx.fillStyle = aura;
                    ctx.beginPath();
                    ctx.arc(cx, bowlTopY - 72, 152 * pulse, 0, Math.PI * 2);
                    ctx.fill();

                    // 2. Monumentalny kuty stojak i misa
                    if (!standLayer || standTheme !== theme) {
                        if (!standLayer) {
                            standLayer = document.createElement('canvas');
                            standLayer.width = W;
                            standLayer.height = H;
                        }
                        const standCtx = standLayer.getContext('2d');
                        if (standCtx) {
                            standCtx.clearRect(0, 0, W, H);
                            drawOrnateStand(standCtx, theme);
                            standTheme = theme;
                        }
                    }
                    if (standTheme === theme) ctx.drawImage(standLayer, 0, 0);
                    else drawOrnateStand(ctx, theme);

                    // 3. Dostojny, wysoki ogien igrzysk (powolny, gesty, epicki)
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';

                    for (let i = 0; i < particles.length; i++) {
                        const p = particles[i];
                        p.life += p.decay * step;
                        if (p.life >= 1) {
                            p.life = 0;
                            p.x = cx + (Math.random() - 0.5) * 106;
                            p.y = bowlTopY - 6;
                            p.vx = (Math.random() - 0.5) * 0.45;
                            p.vy = -(0.9 + Math.random() * 1.2);
                            p.size = 16 + Math.random() * 24;
                        }

                        const sway = Math.sin(t * 2.6 + p.wobble + p.life * 3.5) * 0.65;
                        const pullToCenter = (cx - p.x) * 0.015;
                        p.x += (p.vx + sway + pullToCenter) * step;
                        p.y += p.vy * step;

                        const radius = p.size * (1 - p.life * 0.64);
                        const alpha = Math.sin(p.life * Math.PI) * 0.74;
                        if (radius <= 0.5 || alpha <= 0.01) continue;

                        const rgb = p.life < 0.34 ? theme.core : (p.life < 0.7 ? theme.mid : theme.outer);
                        if (firefox) {
                            ctx.globalAlpha = alpha;
                            ctx.drawImage(flameSprite(theme, rgb), p.x-radius, p.y-radius, radius*2, radius*2);
                            ctx.globalAlpha = 1;
                            continue;
                        }
                        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
                        g.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`);
                        g.addColorStop(0.55, `rgba(${theme.mid[0]}, ${theme.mid[1]}, ${theme.mid[2]}, ${alpha * 0.55})`);
                        g.addColorStop(1, `rgba(${theme.outer[0]}, ${theme.outer[1]}, ${theme.outer[2]}, 0)`);

                        ctx.fillStyle = g;
                        ctx.beginPath();
                        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
                        ctx.fill();
                    }

                    // Wysokie, majestatyczne jezyki ognia w rdzeniu
                    for (let f = -2; f <= 2; f++) {
                        const fx = cx + f * 22;
                        const fh = (92 - Math.abs(f) * 13) + Math.sin(t * 4.2 + f * 1.7 + seedOffset) * 14;
                        const tipX = fx + Math.sin(t * 3.1 + f + seedOffset) * 11;
                        const tipY = bowlTopY - 8 - fh;

                        const tongueGrad = ctx.createLinearGradient(fx, bowlTopY - 6, tipX, tipY);
                        tongueGrad.addColorStop(0, `rgba(${theme.core[0]}, ${theme.core[1]}, ${theme.core[2]}, 0.88)`);
                        tongueGrad.addColorStop(0.6, `rgba(${theme.mid[0]}, ${theme.mid[1]}, ${theme.mid[2]}, 0.48)`);
                        tongueGrad.addColorStop(1, `rgba(${theme.outer[0]}, ${theme.outer[1]}, ${theme.outer[2]}, 0)`);

                        ctx.fillStyle = tongueGrad;
                        ctx.beginPath();
                        ctx.moveTo(fx - 15, bowlTopY - 6);
                        ctx.quadraticCurveTo(fx - 7, bowlTopY - fh * 0.55, tipX, tipY);
                        ctx.quadraticCurveTo(fx + 7, bowlTopY - fh * 0.55, fx + 15, bowlTopY - 6);
                        ctx.closePath();
                        ctx.fill();
                    }

                    // Iskry unoszace sie powoli nad pochodnia
                    for (let i = 0; i < sparks.length; i++) {
                        const s = sparks[i];
                        s.life += s.decay * step;
                        if (s.life >= 1) {
                            s.life = 0;
                            s.x = cx + (Math.random() - 0.5) * 96;
                            s.y = bowlTopY - 16;
                            s.vx = (Math.random() - 0.5) * 0.75;
                            s.vy = -(1.05 + Math.random() * 1.4);
                        }
                        s.x += (s.vx + Math.sin(t * 2.8 + s.phase) * 0.55) * step;
                        s.y += s.vy * step;

                        ctx.globalAlpha = (1 - s.life) * 0.95;
                        ctx.fillStyle = theme.spark;
                        ctx.beginPath();
                        ctx.arc(s.x, s.y, s.r * (1 - s.life * 0.35), 0, Math.PI * 2);
                        ctx.fill();
                    }

                    ctx.restore();
                };
            }

            function init() {
                const leftCanvas = document.getElementById('osrsBrazierLeft');
                const rightCanvas = document.getElementById('osrsBrazierRight');
                if (!leftCanvas || !rightCanvas || leftCanvas.dataset.brazierInit === '1') return;
                leftCanvas.dataset.brazierInit = '1';

                const renderLeft = createBrazierInstance(leftCanvas, 0.3);
                const renderRight = createBrazierInstance(rightCanvas, 2.7);
                if (!renderLeft || !renderRight) return;

                // Each brazier stops independently when outside the viewport.
                const states = [
                    { canvas:leftCanvas, render:renderLeft, visible:true, last:null },
                    { canvas:rightCanvas, render:renderRight, visible:true, last:null }
                ];
                let frame = null;
                function sync() {
                    if (document.hidden || !states.some(s => s.visible)) {
                        if (frame !== null) cancelAnimationFrame(frame);
                        frame = null;
                        states.forEach(s => { s.last = null; });
                    } else if (frame === null) frame = requestAnimationFrame(loop);
                }
                function loop(nowMs) {
                    frame = null;
                    const t = nowMs * 0.001;
                    for (const s of states) {
                        if (!s.visible || document.hidden) { s.last = null; continue; }
                        const step = s.last === null ? 1 : Math.min(6, Math.max(0, (nowMs - s.last) * 0.06));
                        s.last = nowMs;
                        s.render(t, step);
                    }
                    sync();
                }
                if (typeof IntersectionObserver === 'function') {
                    const observer = new IntersectionObserver(entries => {
                        for (const entry of entries) {
                            const state = states.find(s => s.canvas === entry.target);
                            if (state) { state.visible = entry.isIntersecting; if (!state.visible) state.last = null; }
                        }
                        sync();
                    });
                    states.forEach(s => observer.observe(s.canvas));
                }
                document.addEventListener('visibilitychange', sync);
                sync();
            }

            return { init, cycleTheme };
        })());

        // =========================================================================
        //
