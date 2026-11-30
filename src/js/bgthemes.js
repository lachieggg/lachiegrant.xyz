// Background themes that aren't Vanta/WebGL: a matrix glyph rain on a canvas,
// and three retro desktop scenes (y2k, retro90s, xp) made of plain DOM and
// CSS (see the .bg-* rules in public/css/app.css). Ported and simplified from
// the /hamster game's themes. Everything mounts into #bg-scene, a fixed
// full-viewport layer behind the page.

const MOUNT_ID = 'bg-scene';
const FRONT_ID = 'bg-front';
const CELL = 22;
const RAIN_BG = '#030803';
const RAIN_FPS = 30;

let animFrame = null;
let clockTimer = null;
// Undo functions for listeners and timers a scene set up; run by clearScene.
let cleanups = [];

function randomInt(lo, hi) {
    return lo + Math.floor(Math.random() * (hi - lo + 1));
}

// Hiragana, katakana, half-width katakana and digits: the glyph mix the game
// uses (it also draws kanji, which most fonts lack, so it is left out here).
function randomGlyph() {
    const r = Math.random();
    const code = r < 0.3 ? randomInt(0x3041, 0x3096)
        : r < 0.7 ? randomInt(0x30a1, 0x30fa)
        : r < 0.9 ? randomInt(0xff66, 0xff9d)
        : randomInt(0x30, 0x39);
    return String.fromCharCode(code);
}

// drawRain fades what is already lit, then flashes a scatter of cells, each
// with a fresh glyph. dt is seconds since the last frame.
function drawRain(ctx, w, h, dt) {
    ctx.fillStyle = 'rgba(3, 8, 3, ' + Math.min(1, dt * 2.2) + ')';
    ctx.fillRect(0, 0, w, h);
    ctx.font = '500 ' + (CELL - 4) + 'px "Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic", "Noto Sans JP", "MS Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cols = Math.ceil(w / CELL);
    const rows = Math.ceil(h / CELL);
    for (let k = Math.round(dt * 260); k > 0; k--) {
        const c = Math.floor(Math.random() * cols);
        const r = Math.floor(Math.random() * rows);
        const hot = Math.random() < 0.12;
        ctx.shadowBlur = 0; // clear the cell without a glow, or every cell gets a glowing box
        ctx.fillStyle = RAIN_BG;
        ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
        ctx.shadowColor = '#39ff6a';
        ctx.shadowBlur = hot ? 12 : 6;
        ctx.fillStyle = hot ? '#e6ffec' : Math.random() < 0.5 ? '#3df06f' : '#1fae47';
        ctx.fillText(randomGlyph(), c * CELL + CELL / 2, r * CELL + CELL / 2);
    }
    ctx.shadowBlur = 0;
}

function startRain(mount) {
    const canvas = document.createElement('canvas');
    mount.appendChild(canvas);
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;

    function size() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        ctx.fillStyle = RAIN_BG;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    size();
    window.addEventListener('resize', size);
    cleanups.push(() => window.removeEventListener('resize', size));

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
        // One settled frame instead of an animation.
        for (let i = 0; i < 40; i++) drawRain(ctx, canvas.width, canvas.height, 0.1);
        return;
    }

    let last = 0;
    function frame(now) {
        animFrame = window.requestAnimationFrame(frame);
        const dt = (now - last) / 1000;
        if (dt < 1 / RAIN_FPS) return;
        last = now;
        drawRain(ctx, canvas.width, canvas.height, Math.min(dt, 0.25));
    }
    animFrame = window.requestAnimationFrame(frame);
}

// The famous spinning ASCII donut (Andy Sloane's donut.c): a torus of radius
// 1 and tube 2 across, projected with a z-buffer and shaded by surface
// normal onto a character grid, drawn here in Gentoo purples.
const DONUT_COLS = 100;
const DONUT_ROWS = 46;
const DONUT_SHADES = '.,-~:;=!*#$@';
const DONUT_FPS = 24;
const DONUT_FIT = 0.9; // fraction of the free area the grid may fill
const DONUT_MIN_AREA = 0.35; // below this share of the viewport, use the whole screen
const CHAR_ASPECT = 0.6; // monospace character width / height

// One colour per shade character, darkest to brightest: deep purple through
// Gentoo's own #54487a to pale lavender.
const DONUT_COLORS = ['#1d1630', '#2e2546', '#3d3260', '#54487a', '#61538d', '#6e56af',
    '#8a73c9', '#a493dd', '#b9a9ea', '#cdbff3', '#ddd0ff', '#f0eaff'];

// donutGrid renders the donut at rotation angles a and b. It returns, per
// cell, the shade index 0..11, or -1 where the donut isn't.
function donutGrid(a, b, cols, rows) {
    const shades = new Int8Array(cols * rows).fill(-1);
    const depth = new Array(cols * rows).fill(0);
    const cosA = Math.cos(a), sinA = Math.sin(a);
    const cosB = Math.cos(b), sinB = Math.sin(b);
    const k1 = cols * 5 * 3 / (8 * 3); // screen distance 5, torus extent 1+2
    for (let theta = 0; theta < 6.283; theta += 0.07) {
        const cosT = Math.cos(theta), sinT = Math.sin(theta);
        for (let phi = 0; phi < 6.283; phi += 0.02) {
            const sinP = Math.sin(phi), cosP = Math.cos(phi);
            const circleX = cosT + 2;
            const d = 1 / (sinP * circleX * sinA + sinT * cosA + 5);
            const t = sinP * circleX * cosA - sinT * sinA;
            const x = Math.floor(cols / 2 + k1 * d * (cosP * circleX * cosB - t * sinB));
            const y = Math.floor(rows / 2 + (k1 / 2) * d * (cosP * circleX * sinB + t * cosB));
            const i = x + cols * y;
            const lum = Math.floor(8 * ((sinT * sinA - sinP * cosT * cosA) * cosB - sinP * cosT * sinA - sinT * cosA - cosP * cosT * sinB));
            if (y >= 0 && y < rows && x >= 0 && x < cols && d > depth[i]) {
                depth[i] = d;
                shades[i] = lum > 0 ? lum : 0;
            }
        }
    }
    return shades;
}

// donutFrame is the same frame as plain text, one shade character per cell.
function donutFrame(a, b, cols, rows) {
    const shades = donutGrid(a, b, cols, rows);
    let text = '';
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const s = shades[r * cols + c];
            text += s < 0 ? ' ' : DONUT_SHADES[s];
        }
        text += '\n';
    }
    return text;
}

function startDonut(mount) {
    const canvas = document.createElement('canvas');
    canvas.className = 'bg-donut';
    mount.appendChild(canvas);
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;

    let a = 1;
    let b = 1;
    let fontPx = 10;
    let width = 0;
    let height = 0;
    let areaTop = 0;

    // The donut sits below the "Hosted from" pill, in the space that is left;
    // if there is hardly any (the pill is low on the page), it uses the whole
    // screen instead. The grid always fits, on any shape of screen.
    function freeTop() {
        // The wrapper, not the pill: the pill moves around (see pill.js).
        const pill = document.querySelector('.hosted') || document.querySelector('.hosted-badge');
        if (!pill) return 0;
        const bottom = pill.getBoundingClientRect().bottom + (window.scrollY || 0) + 12;
        return window.innerHeight - bottom >= window.innerHeight * DONUT_MIN_AREA ? bottom : 0;
    }

    function size() {
        const dpr = window.devicePixelRatio || 1;
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        areaTop = freeTop();
        const areaHeight = height - areaTop;
        fontPx = Math.min(areaHeight * DONUT_FIT / DONUT_ROWS, width * 0.55 / (DONUT_COLS * CHAR_ASPECT));
        draw();
    }

    function draw() {
        const shades = donutGrid(a, b, DONUT_COLS, DONUT_ROWS);
        const cell = fontPx * CHAR_ASPECT;
        const left = (width - DONUT_COLS * cell) / 2;
        const top = areaTop + (height - areaTop - DONUT_ROWS * fontPx) / 2;
        ctx.clearRect(0, 0, width, height);
        ctx.font = fontPx + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.textBaseline = 'top';
        for (let s = 0; s < DONUT_COLORS.length; s++) {
            ctx.fillStyle = DONUT_COLORS[s];
            for (let i = 0; i < shades.length; i++) {
                if (shades[i] !== s) continue;
                ctx.fillText(DONUT_SHADES[s], left + (i % DONUT_COLS) * cell, top + Math.floor(i / DONUT_COLS) * fontPx);
            }
        }
    }

    window.addEventListener('resize', size);
    cleanups.push(() => window.removeEventListener('resize', size));
    size();

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let last = 0;
    function frame(now) {
        animFrame = window.requestAnimationFrame(frame);
        if (now - last < 1000 / DONUT_FPS) return;
        last = now;
        a += 0.04;
        b += 0.02;
        draw();
    }
    animFrame = window.requestAnimationFrame(frame);
}

// startSnow draws a gentle snowfall on a canvas in the front layer: three
// depths of flakes drifting down.
function startSnow(front) {
    const canvas = document.createElement('canvas');
    canvas.className = 'season-snow';
    front.appendChild(canvas);
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let flakes = [];
    function size() {
        w = canvas.width = window.innerWidth;
        h = canvas.height = window.innerHeight;
        const count = Math.min(170, Math.round((w * h) / 9000));
        flakes = [];
        for (let i = 0; i < count; i++) {
            const depth = Math.random();
            flakes.push({
                x: Math.random() * w,
                y: Math.random() * h,
                r: 0.8 + depth * 3,
                vy: 22 + depth * 70,
                drift: 8 + depth * 22,
                phase: Math.random() * 6.28,
                a: 0.45 + depth * 0.5,
            });
        }
    }
    size();
    window.addEventListener('resize', size);
    cleanups.push(function () { window.removeEventListener('resize', size); });

    function draw(dt, t) {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#fff';
        for (let i = 0; i < flakes.length; i++) {
            const f = flakes[i];
            f.y += f.vy * dt;
            f.x += Math.sin(t * 0.9 + f.phase) * f.drift * dt;
            if (f.y > h + 5) {
                f.y = -5;
                f.x = Math.random() * w;
            }
            if (f.x > w + 5) f.x = -5;
            if (f.x < -5) f.x = w + 5;
            ctx.globalAlpha = f.a;
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, 6.283);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
        draw(0, 0); // one still frame
        return;
    }
    let last = 0;
    function loop(now) {
        animFrame = window.requestAnimationFrame(loop);
        const dt = Math.min((now - last) / 1000, 0.05);
        if (now - last < 33) return;
        last = now;
        draw(dt, now / 1000);
    }
    animFrame = window.requestAnimationFrame(loop);
}

// The links every desktop menu offers, plus a way to change theme.
const MENU_LINKS = '<a role="menuitem" href="/">🏠 Home</a>' +
    '<a role="menuitem" href="/code">💻 Code</a>' +
    '<a role="menuitem" href="/resume" target="_blank" rel="noopener noreferrer">📄 Résumé</a>' +
    '<hr>' +
    '<button type="button" role="menuitem" data-action="theme">🎨 Change theme</button>';

function menuHtml(modifier, head) {
    return '<div class="bg-menu bg-menu--' + modifier + '" data-menu role="menu" hidden>' + head +
        '<div class="bg-menu__items">' + MENU_LINKS + '</div></div>';
}

// menuButton is the button that opens a scene's menu (see wireMenu).
function menuButton(cls, label) {
    return '<button type="button" class="' + cls + '" data-menu-btn aria-haspopup="true" aria-expanded="false">' + label + '</button>';
}

// Each scene has a back layer (behind the page, never clickable) and an
// optional front layer (above the page content, where only the interactive
// bits take clicks: bubbles, desktop menus and docks). Wallpapers are plain
// CSS on the body (see app.css) so they show before this script runs.
const SCENES = {
    y2k: function () {
        const bubbles = [[8, 40, 13, 0], [24, 24, 9, -3], [42, 56, 16, -6], [61, 30, 11, -2], [78, 46, 14, -9], [90, 20, 8, -5]]
            .map(([x, size, d, delay]) =>
                '<i class="bg-bubble" style="left:' + x + '%;width:' + size + 'px;height:' + size +
                'px;animation-duration:' + d + 's;animation-delay:' + delay + 's"></i>')
            .join('');
        return { back: '<div class="bg-y2k-grid"></div><div class="bg-sparkles"></div>', front: bubbles };
    },
    retro90s: function () {
        return {
            back: '<div class="bg-icons">' +
                '<div><span>🖥️</span>Computer</div><div><span>📁</span>Projects</div>' +
                '<div><span>💾</span>Floppy</div><div><span>🗑️</span>Trash</div></div>' +
                '<div class="bg-crt"></div>',
            front: menuHtml('95', '<div class="bg-menu__strip"><span>Lachie<b>95</b></span></div>') +
                '<div class="bg-task95">' + menuButton('bg-start95', '<b>Start</b>') +
                '<span class="bg-clock"></span></div>',
        };
    },
    xp: function () {
        return {
            // The wallpaper is a CC0 photo set in CSS; nothing to draw behind.
            back: '',
            front: menuHtml('xp', '<div class="bg-menu__head"><span>👤</span>Lachie</div>') +
                '<div class="bg-xpbar">' + menuButton('bg-start', 'start') +
                '<span class="bg-tray">' +
                '<a class="bg-credit" href="https://www.goodfreephotos.com/public-domain-images/green-hill-landscape-under-sky-and-clouds.jpg.php" ' +
                'target="_blank" rel="noopener noreferrer">Photo: GoodFreePhotos (CC0)</a>' +
                '<span class="bg-clock"></span></span></div>',
        };
    },
    // A GNOME 2 desktop panel along the bottom: Applications / Places /
    // System on the left (the menu opens upward from it), a window list, and
    // the clock and trash on the right.
    // A winter night: moon, snowy hills with snow-covered pines behind the page,
    // snow falling over it.
    christmas: function () {
        return {
            back: '<div class="xmas-moon"></div><div class="xmas-hill xmas-hill--back"></div>' +
                pines(BACK_PINES, 'back') + '<div class="xmas-hill"></div>' + pines(FRONT_PINES, 'front'),
            front: '',
        };
    },
    ubuntu: function () {
        return {
            back: '',
            front: menuHtml('hardy', '') +
                '<div class="bg-ufoot">' + menuButton('bg-uhead__btn', 'Applications') +
                '<span class="bg-uhead__item">Places</span><span class="bg-uhead__item">System</span>' +
                '<span class="bg-ufoot__win">Lachie Grant</span><span class="bg-panel__space"></span>' +
                '<span class="bg-clock"></span><span class="bg-ufoot__item">🗑️</span></div>',
        };
    },
};

// ---- the Christmas scene's pine trees ----
// Each hill is a CSS box with rounded top corners (see .xmas-hill), so its top
// edge is known: hillTop gives how high it is, as a % of the screen from the
// bottom, at x (% from the left). The pines stand on it, sunk in a little.
const HILLS = {
    front: { left: -10, width: 120, bottom: -18, height: 38 },
    back: { left: -30, width: 105, bottom: -8, height: 32 },
};
function hillTop(x, hill) {
    const h = HILLS[hill];
    const u = (x - h.left) / h.width; // 0..1 across the hill
    const c = Math.max(0, 1 - Math.pow(2 * u - 1, 2));
    return h.bottom + h.height / 2 + (h.height / 2) * Math.sqrt(c);
}
// [x %, height in vh (capped by the screen's width, so a tall phone screen
// doesn't make them huge)]: a scatter along the back hill, and clumps on the front
// hill's shoulders, keeping the middle clear behind the page.
const BACK_PINES = [[4, 8], [9, 10], [14, 7], [19, 9], [26, 7.5], [33, 8.5], [40, 7], [47, 9.5], [55, 7]];
const FRONT_PINES = [[2, 15], [7, 19], [12, 14], [17, 17], [24, 12], [76, 13], [83, 18], [88, 14], [93, 20], [98, 15]];

// pineSvg draws one pine: three tiers of branches, each with snow lying on it,
// and a trunk. tone picks a darker green for the near ones.
function pineSvg(tone) {
    const green = tone === 'front' ? '#173f30' : '#2a5a4a';
    const shade = tone === 'front' ? '#10301f' : '#214a3c';
    let tiers = '';
    for (let i = 0; i < 3; i++) {
        const top = 4 + i * 22; // each tier starts lower, and is wider
        const bottom = top + 42;
        const half = 13 + i * 6;
        tiers +=
            `<path d="M30 ${top}L${30 - half} ${bottom}H${30 + half}Z" fill="${green}"/>` +
            `<path d="M30 ${top}L${30 + half} ${bottom}H30Z" fill="${shade}" opacity=".55"/>` +
            // snow on the tier: a cap at the top, and a drift along its lower edge
            `<path d="M30 ${top}L${30 - half * 0.42} ${top + 17}Q${30 - half * 0.2} ${top + 14} 30 ${top + 18}Q${30 + half * 0.2} ${top + 14} ${30 + half * 0.42} ${top + 17}Z" fill="#f4f8ff"/>` +
            `<path d="M${30 - half} ${bottom}Q${30 - half * 0.5} ${bottom - 7} 30 ${bottom - 3}Q${30 + half * 0.5} ${bottom - 7} ${30 + half} ${bottom}Q30 ${bottom - 1} ${30 - half} ${bottom}Z" fill="#e6eefa"/>`;
    }
    return '<svg class="xmas-pine__svg" viewBox="0 0 60 100" preserveAspectRatio="xMidYMax meet" aria-hidden="true">' +
        '<rect x="26" y="86" width="8" height="14" fill="#4a3426"/>' + tiers + '</svg>';
}

function pines(list, hill) {
    return list.map(function (p) {
        const bottom = hillTop(p[0], hill) - 1.2;
        return `<div class="xmas-pine xmas-pine--${hill}" style="left:${p[0]}%;bottom:${bottom.toFixed(2)}%;height:min(${p[1]}vh, ${(p[1] * 1.5).toFixed(1)}vw)">` +
            pineSvg(hill) + '</div>';
    }).join('');
}

let audioCtx = null;

// popSound is a short, quiet "bloop" made with WebAudio (no audio file).
// It only ever runs from a click, so browsers allow it.
function popSound() {
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = audioCtx || new AC();
        const t = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, t);
        osc.frequency.exponentialRampToValueAtTime(110, t + 0.09);
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.12);
    } catch (err) {}
}

// burst drops a ring and a spray of droplets where a bubble was.
function burst(front, bubble) {
    const rect = bubble.getBoundingClientRect();
    const size = rect.width;
    const el = document.createElement('div');
    el.className = 'bg-burst';
    el.style.left = (rect.left + size / 2) + 'px';
    el.style.top = (rect.top + rect.height / 2) + 'px';
    let html = '<i class="bg-burst__ring" style="width:' + size + 'px;height:' + size + 'px"></i>';
    for (let i = 0; i < 8; i++) {
        html += '<i class="bg-burst__drop" style="--a:' + (i * 45 + 20) + 'deg;--d:' + Math.round(size * 0.8 + 8) + 'px"></i>';
    }
    el.innerHTML = html;
    front.appendChild(el);
    const timer = setTimeout(function () { el.remove(); }, 700);
    cleanups.push(function () { clearTimeout(timer); el.remove(); });
}

// popBubbles makes the y2k bubbles poppable: a click bursts the bubble with
// a ring, droplets and a pop sound, and a moment later a new one drifts up
// from the bottom.
function popBubbles(front) {
    function onClick(e) {
        const bubble = e.target.closest && e.target.closest('.bg-bubble');
        if (!bubble || bubble.classList.contains('bg-pop')) return;
        burst(front, bubble);
        popSound();
        bubble.classList.add('bg-pop');
        const timer = setTimeout(function () {
            bubble.classList.remove('bg-pop');
            bubble.style.animation = 'none'; // restart the rise from the bottom
            void bubble.offsetWidth;
            bubble.style.animation = '';
        }, 1500 + Math.random() * 2500);
        cleanups.push(function () { clearTimeout(timer); });
    }
    front.addEventListener('click', onClick);
    cleanups.push(function () { front.removeEventListener('click', onClick); });
}

// wireMenu opens and closes a scene's menu from its [data-menu-btn] button,
// closes it on an outside click or Escape, and makes "Change theme" press the
// real Theme button.
function wireMenu(front) {
    const start = front.querySelector('[data-menu-btn]');
    const menu = front.querySelector('[data-menu]');
    if (!start || !menu) return;

    function setOpen(open) {
        menu.hidden = !open;
        start.setAttribute('aria-expanded', String(open));
        start.classList.toggle('bg-open', open);
    }
    function onStart(e) {
        e.stopPropagation();
        setOpen(menu.hidden);
    }
    function onMenu(e) {
        const btn = e.target.closest && e.target.closest('[data-action="theme"]');
        if (btn) {
            const toggle = document.getElementById('theme-toggle');
            if (toggle) toggle.click();
        }
        setOpen(false);
    }
    function onDocClick(e) {
        if (!menu.hidden && !menu.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
        if (e.key === 'Escape') setOpen(false);
    }
    start.addEventListener('click', onStart);
    menu.addEventListener('click', onMenu);
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    cleanups.push(function () {
        document.removeEventListener('click', onDocClick);
        document.removeEventListener('keydown', onKey);
    });
}

function updateClocks() {
    const t = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    document.querySelectorAll('#' + MOUNT_ID + ' .bg-clock, #' + FRONT_ID + ' .bg-clock').forEach(function (c) {
        c.textContent = t;
    });
}

function getMount() {
    let mount = document.getElementById(MOUNT_ID);
    if (!mount) {
        mount = document.createElement('div');
        mount.id = MOUNT_ID;
        mount.className = 'bg-scene';
        mount.setAttribute('aria-hidden', 'true');
        document.body.insertBefore(mount, document.body.firstChild);
    }
    return mount;
}

function getFront() {
    let front = document.getElementById(FRONT_ID);
    if (!front) {
        front = document.createElement('div');
        front.id = FRONT_ID;
        front.className = 'bg-front';
        document.body.appendChild(front);
    }
    return front;
}

// clearScene stops any animation and empties both layers.
function clearScene() {
    if (animFrame !== null) {
        window.cancelAnimationFrame(animFrame);
        animFrame = null;
    }
    if (clockTimer !== null) {
        clearInterval(clockTimer);
        clockTimer = null;
    }
    cleanups.forEach(function (undo) { undo(); });
    cleanups = [];
    const front = document.getElementById(FRONT_ID);
    if (front) front.textContent = '';
    const mount = document.getElementById(MOUNT_ID);
    if (!mount) return;
    mount.textContent = '';
}

// applyScene shows the named preset's scene, or nothing for presets that have
// none. Returns true if a scene was mounted.
function applyScene(preset) {
    clearScene();
    if (preset === 'matrix') {
        startRain(getMount());
        return true;
    }
    if (preset === 'donut') {
        startDonut(getMount());
        return true;
    }
    if (SCENES[preset]) {
        const scene = SCENES[preset]();
        getMount().innerHTML = scene.back;
        if (preset === 'christmas') startSnow(getFront());
        if (scene.front) {
            const front = getFront();
            front.innerHTML = scene.front;
            if (preset === 'y2k') popBubbles(front);
            wireMenu(front);
        }
        updateClocks();
        clockTimer = setInterval(updateClocks, 15000);
        return true;
    }
    return false;
}

module.exports = {
    hillTop, applyScene, clearScene, randomGlyph, drawRain, donutFrame, donutGrid, DONUT_COLORS, SCENES, MOUNT_ID, FRONT_ID };
