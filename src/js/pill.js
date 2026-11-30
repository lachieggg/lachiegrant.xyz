// The "Hosted from my VPS" pill is a little physics toy: the mouse pushes it
// away, it bounces off the edges of the screen (squashing and stretching like
// a bubble), and it slowly drifts back home on its own. The easter egg at the
// top of the page (eggs.js) switches the physics on and off again (off, the
// pill returns home and freezes). It starts off. Positions are offsets in px from where the page
// lays the pill out.
//
// GAME_MODE=elusive (set in .env, read by the Go side into the footer's
// data-pill-mode) swaps the toy for a much harder game: the pill flees the
// cursor far more strongly and never drifts home, and if you do manage to get
// the cursor onto it, it crumbles into hundreds of fragments and zooms back in
// somewhere else on the screen.

const REACH = 210; // how close the cursor must be to push it
const PUSH = 12000; // peak push acceleration, px/s^2
const FLING = 5.5; // how much of the cursor's own speed rubs off on it
const MAX_SPEED = 3800; // px/s
const HOME_K = 3; // spring back to its home position
const HOME_DELAY = 0.8; // seconds the cursor must stay away before it drifts home
const HOME_RAMP = 1.2; // ...and the seconds over which the homing then fades in
const NEAR = REACH * 2.4; // the cursor counts as "around" within this distance
const DAMP = 1.05; // velocity damping, per second
const SNAP_K = 14; // the brisk return home when the easter egg switches it off
const SNAP_DAMP = 7;
const BOUNCE = 0.78; // share of speed kept after hitting an edge
const MARGIN = 8; // keep this far from the screen edge
const MAX_DT = 1 / 30;
const STRETCH_SPEED = 2600; // speed at which stretching saturates
const SETTLE_POS = 0.4;
const SETTLE_VEL = 4;

// How each mode behaves: how far the cursor reaches, how hard it pushes, how
// much of a fast cursor's speed rubs off, and whether the pill drifts home.
const { createSound, createSoundButton } = require('./pillsound');
const { logoFor } = require('./distros');

const TUNES = {
    bouncy: { reach: REACH, push: PUSH, fling: FLING, home: true },
    // panic: it dashes whenever the cursor gets this close to its edge
    elusive: { reach: 330, push: 52000, fling: 9, home: false, dodge: true, panic: 60 },
};

// Elusive mode: cornered against a wall, the pill dashes out sideways.
const WALL_NEAR = 36; // px from a wall that counts as up against it
const DODGE_RANGE = 0.6; // ...and the cursor this close (share of reach)
const DODGE_SPEED = 3200; // px/s
const DODGE_COOLDOWN = 0.28; // s between dashes
const DODGE_DIRS = 16; // directions it considers
const DODGE_LOOKAHEAD = 0.25; // s of each dash it plays forward to check it
// Elusive mode on a touch screen: with no cursor to flee, it wanders the screen
// by itself and you have to tap it.
const WANDER_SPEED = 650; // px/s
const WANDER_DRIFT = 2.5; // how fast its heading drifts
const JINK = 2.1; // the biggest sudden turn, in radians...
const JINK_EVERY = [0.5, 1.3]; // ...every this many seconds
const PILL_HALF_W = 130; // its half-size, when the page hasn't said
const PILL_HALF_H = 18;

// Elusive mode: the crumble and the comeback.
const FRAGMENTS = 700; // pieces the pill crumbles into
const FRAG_GRAVITY = 1400; // px/s^2
const FRAG_DRAG = 1.6; // per second
const REAPPEAR_AFTER = 650; // ms between crumbling and zooming back in
const ZOOM_MS = 600; // the zoom-in; it can't be caught again until it is done
const SPOT_TRIES = 30;

// repel returns the acceleration pushing a body at (px, py) away from a
// cursor at (mx, my): zero beyond the tune's reach, strongest right on top of it.
function repel(px, py, mx, my, tune) {
    const reach = (tune || TUNES.bouncy).reach;
    const push = (tune || TUNES.bouncy).push;
    let dx = px - mx;
    let dy = py - my;
    let dist = Math.hypot(dx, dy);
    if (dist >= reach) return [0, 0];
    if (dist < 1) {
        dx = 1;
        dy = 0;
        dist = 1;
    }
    const f = push * Math.pow(1 - dist / reach, 2);
    return [(dx / dist) * f, (dy / dist) * f];
}

// bounceAxis keeps pos inside [min, max]; hitting a wall flips and damps the
// velocity. It returns the new pos and vel plus the speed of any impact.
function bounceAxis(pos, vel, min, max) {
    if (pos < min) {
        return { pos: min, vel: vel < 0 ? -vel * BOUNCE : vel, hit: vel < 0 ? -vel : 0 };
    }
    if (pos > max) {
        return { pos: max, vel: vel > 0 ? -vel * BOUNCE : vel, hit: vel > 0 ? vel : 0 };
    }
    return { pos, vel, hit: 0 };
}

function newState() {
    return {
        x: 0, y: 0, vx: 0, vy: 0, squash: 0, squashVel: 0, squashAxis: 'x', idle: 99,
        moveSpeed: 0, moveAngle: 0, dodgeCool: 0, hit: 0,
    };
}

// againstWall reports whether offset (x, y) is within WALL_NEAR of any edge.
function againstWall(x, y, b) {
    return x - b.minX < WALL_NEAR || b.maxX - x < WALL_NEAR || y - b.minY < WALL_NEAR || b.maxY - y < WALL_NEAR;
}

// gap is how far the cursor (mx, my) is from the edge of a pill centred on
// (x, y) with half-size (hw, hh): 0 means the cursor is on it.
function gap(x, y, mx, my, hw, hh) {
    return Math.hypot(Math.max(0, Math.abs(mx - x) - hw), Math.max(0, Math.abs(my - y) - hh));
}

// dodgeDir picks which way the pill dashes. It tries DODGE_DIRS directions,
// plays each dash forward (bouncing off the walls), throws out any that would
// carry the pill under the cursor on the way - it is wide and flat, so
// sideways to the cursor is not always safe - and takes the one that ends up
// furthest from it. Returns a unit vector.
function dodgeDir(s, mouse, b) {
    const hw = b.halfW || PILL_HALF_W;
    const hh = b.halfH || PILL_HALF_H;
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < DODGE_DIRS; i++) {
        const a = (i / DODGE_DIRS) * Math.PI * 2;
        let dx = Math.cos(a);
        let dy = Math.sin(a);
        let x = s.x;
        let y = s.y;
        let closest = Infinity;
        for (let t = 0; t < DODGE_LOOKAHEAD; t += 1 / 60) {
            x += (dx * DODGE_SPEED) / 60;
            y += (dy * DODGE_SPEED) / 60;
            if (x < b.minX || x > b.maxX) {
                x = Math.max(b.minX, Math.min(b.maxX, x));
                dx = -dx;
            }
            if (y < b.minY || y > b.maxY) {
                y = Math.max(b.minY, Math.min(b.maxY, y));
                dy = -dy;
            }
            closest = Math.min(closest, gap(x, y, mouse.x, mouse.y, hw, hh));
        }
        // a path that touches the cursor is out; otherwise end up far away
        const score = (closest < 8 ? -1e6 : 0) + Math.min(closest, 120) * 2 + gap(x, y, mouse.x, mouse.y, hw, hh);
        if (score > bestScore) {
            bestScore = score;
            best = { x: Math.cos(a), y: Math.sin(a) };
        }
    }
    return best;
}

// step advances the pill by dt seconds. mouse is {x, y} relative to the
// pill's home centre (or null); bounds is {minX, maxX, minY, maxY} for the
// offset. tune is one of TUNES (bouncy when left out).
function step(s, dt, mouse, bounds, snap, tune) {
    tune = tune || TUNES.bouncy;
    dt = Math.min(dt, MAX_DT);

    // The home spring only wakes up once the cursor has been away for a
    // moment. Otherwise it would drag the pill straight back to where the
    // cursor is (home is right under it), which feels like it is chasing you.
    const around = mouse && Math.hypot(s.x - mouse.x, s.y - mouse.y) < tune.reach * 2.4;
    s.idle = around ? 0 : s.idle + dt;
    let homing = tune.home ? Math.max(0, Math.min(1, (s.idle - HOME_DELAY) / HOME_RAMP)) : 0;
    let k = HOME_K;
    let damp = DAMP;
    if (snap) {
        // switched off by the easter egg: head home briskly, with a little overshoot
        homing = 1;
        k = SNAP_K;
        damp = SNAP_DAMP;
        mouse = null;
    }

    let ax = -k * homing * s.x - damp * s.vx;
    let ay = -k * homing * s.y - damp * s.vy;
    if (mouse) {
        const [rx, ry] = repel(s.x, s.y, mouse.x, mouse.y, tune);
        ax += rx;
        ay += ry;
        // A fast cursor throws the pill with it, so it can be sent into the walls.
        const dist = Math.hypot(s.x - mouse.x, s.y - mouse.y);
        if (dist < tune.reach) {
            const f = Math.pow(1 - dist / tune.reach, 2) * tune.fling;
            ax += f * (mouse.vx || 0);
            ay += f * (mouse.vy || 0);
        }
    }
    s.vx += ax * dt;
    s.vy += ay * dt;
    // Pinned against a wall with the cursor closing in: dash out sideways,
    // instead of being held there by the push.
    s.dodgeCool = Math.max(0, s.dodgeCool - dt);
    if (tune.dodge && mouse && !snap && s.dodgeCool === 0 &&
        ((againstWall(s.x, s.y, bounds) && Math.hypot(s.x - mouse.x, s.y - mouse.y) < tune.reach * DODGE_RANGE) ||
            gap(s.x, s.y, mouse.x, mouse.y, bounds.halfW || PILL_HALF_W, bounds.halfH || PILL_HALF_H) < tune.panic)) {
        const dir = dodgeDir(s, mouse, bounds);
        s.vx = dir.x * DODGE_SPEED;
        s.vy = dir.y * DODGE_SPEED;
        s.dodgeCool = DODGE_COOLDOWN;
    }
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > MAX_SPEED) {
        s.vx *= MAX_SPEED / speed;
        s.vy *= MAX_SPEED / speed;
    }
    const px = s.x;
    const py = s.y;
    s.x += s.vx * dt;
    s.y += s.vy * dt;

    const bx = bounceAxis(s.x, s.vx, bounds.minX, bounds.maxX);
    const by = bounceAxis(s.y, s.vy, bounds.minY, bounds.maxY);
    s.x = bx.pos;
    s.vx = bx.vel;
    s.y = by.pos;
    s.vy = by.vel;

    // How fast it really moved this frame (smoothed). The stretch uses this, not
    // the velocity: held against a wall the velocity flips back and forth every
    // frame while the pill hardly moves, which used to stretch it out of shape.
    if (dt > 0) {
        const mx = (s.x - px) / dt;
        const my = (s.y - py) / dt;
        s.moveSpeed = 0.7 * s.moveSpeed + 0.3 * Math.hypot(mx, my);
        if (Math.hypot(mx, my) > 1) s.moveAngle = Math.atan2(my, mx);
    }

    // An impact squashes the pill against the wall; a spring puts it back.
    const impact = Math.max(bx.hit, by.hit);
    s.hit = impact; // for the wall-hit sound
    s.hitX = bx.hit > 0;
    s.hitY = by.hit > 0;
    if (impact > 60) {
        s.squashAxis = bx.hit >= by.hit ? 'x' : 'y';
        s.squashVel += Math.min(impact / 90, 14);
    }
    s.squashVel += (-220 * s.squash - 16 * s.squashVel) * dt;
    s.squash += s.squashVel * dt;
    s.squash = Math.max(-0.4, Math.min(0.45, s.squash));
    return s;
}

// settled reports whether the pill is at rest at home (or, with anywhere set,
// at rest wherever it is - elusive mode doesn't go home).
function settled(s, anywhere) {
    return (anywhere || Math.hypot(s.x, s.y) < SETTLE_POS) && Math.hypot(s.vx, s.vy) < SETTLE_VEL &&
        Math.abs(s.squash) < 0.01 && Math.abs(s.squashVel) < 0.05;
}

// Elusive mode on a phone that reports its tilt: tipping the phone rolls the
// pill like a marble, instead of it wandering by itself.
const TILT_G = 2600; // px/s^2 at a 90 degree tilt
const TILT_DEAD = 2; // degrees of tilt that do nothing, so a steady hand holds it still

// tiltAccel turns the phone's tilt into the pill's acceleration. beta is the
// front-to-back tilt and gamma the side-to-side tilt, in degrees (the
// deviceorientation event's); rest is the beta the phone was held at when the
// game started, so tilting is measured from however you hold it; angle is the
// screen's rotation (0 upright, 90 or -90/270 on its side). Returns [ax, ay].
function tiltAccel(beta, gamma, rest, angle) {
    const deg = Math.PI / 180;
    const soft = (d) => (Math.abs(d) <= TILT_DEAD ? 0 : (d - Math.sign(d) * TILT_DEAD));
    // in the phone's own upright frame: right is +x, towards the bottom of the screen is +y
    const x = Math.sin(Math.max(-90, Math.min(90, soft(gamma))) * deg) * TILT_G;
    const y = Math.sin(Math.max(-90, Math.min(90, soft(beta - rest))) * deg) * TILT_G;
    // a sideways screen turns those axes with it
    const a = ((((angle || 0) % 360) + 360) % 360) * deg;
    return [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)];
}

// wander steers the pill around the screen on its own (elusive mode on a touch
// screen): a heading that drifts, turns sharply now and then, and bounces off
// the walls. Call it before step. rand is Math.random (or a stand-in).
function wander(s, dt, rand) {
    if (s.wanderAngle === undefined) {
        s.wanderAngle = rand() * Math.PI * 2;
        s.jinkIn = JINK_EVERY[0];
    }
    if (s.hitX) s.wanderAngle = Math.PI - s.wanderAngle;
    if (s.hitY) s.wanderAngle = -s.wanderAngle;
    s.hitX = s.hitY = false;
    s.wanderAngle += (rand() - 0.5) * 2 * WANDER_DRIFT * dt;
    s.jinkIn -= dt;
    if (s.jinkIn <= 0) {
        s.wanderAngle += (rand() - 0.5) * 2 * JINK;
        s.jinkIn = JINK_EVERY[0] + rand() * (JINK_EVERY[1] - JINK_EVERY[0]);
    }
    // steer towards the heading; aim a little high, since step's damping
    // (DAMP) holds it back, so it settles at about WANDER_SPEED
    const steer = 3;
    const k = Math.min(1, steer * dt);
    const target = WANDER_SPEED * (1 + DAMP / steer);
    s.vx += (Math.cos(s.wanderAngle) * target - s.vx) * k;
    s.vy += (Math.sin(s.wanderAngle) * target - s.vy) * k;
}

// makeFragments breaks a rect ({left, top, width, height}) into count pieces
// that burst outwards from its centre, mostly upwards. rand is Math.random
// (or a stand-in for tests).
function makeFragments(rect, count, rand) {
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const parts = [];
    for (let i = 0; i < count; i++) {
        const x = rect.left + rand() * rect.width;
        const y = rect.top + rand() * rect.height;
        const angle = Math.atan2(y - cy, x - cx) + (rand() - 0.5) * 1.2;
        const speed = 150 + rand() * 750;
        const life = 0.7 + rand() * 0.8;
        parts.push({
            x: x,
            y: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 250,
            size: 1.5 + rand() * 3,
            spin: (rand() - 0.5) * 20,
            rot: rand() * 6.28,
            life: life,
            maxLife: life,
            tone: Math.floor(rand() * 4),
        });
    }
    return parts;
}

// stepFragments moves the pieces on by dt seconds and returns the ones still alive.
function stepFragments(parts, dt) {
    const keep = Math.exp(-FRAG_DRAG * dt);
    return parts.filter(function (p) {
        p.vx *= keep;
        p.vy = p.vy * keep + FRAG_GRAVITY * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        p.life -= dt;
        return p.life > 0;
    });
}

// pickSpot chooses where the pill comes back: a random offset inside bounds,
// as far from the cursor (mouse, in the same offset coords, or null) as a few
// tries can find, so it never lands right under it.
function pickSpot(bounds, mouse, rand) {
    let best = { x: 0, y: 0 };
    let bestDist = -1;
    for (let i = 0; i < SPOT_TRIES; i++) {
        const x = bounds.minX + rand() * (bounds.maxX - bounds.minX);
        const y = bounds.minY + rand() * (bounds.maxY - bounds.minY);
        const d = mouse ? Math.hypot(x - mouse.x, y - mouse.y) : 1e9;
        if (d > bestDist) {
            best = { x: x, y: y };
            bestDist = d;
        }
        if (d > TUNES.elusive.reach * 1.5) break;
    }
    return best;
}

// pointInRect reports whether viewport point (x, y) is on the rect.
function pointInRect(x, y, r) {
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

// crumble draws the fragments on a throwaway full-screen canvas and removes it
// once the last one has gone. colours are four CSS colours, one per tone.
function crumble(parts, colours) {
    const canvas = document.createElement('canvas');
    canvas.className = 'pill-crumbs';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) {
        canvas.remove();
        return;
    }
    const dpr = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.scale(dpr, dpr);
    let last = performance.now();
    function draw(now) {
        const dt = Math.min((now - last) / 1000, MAX_DT);
        last = now;
        parts = stepFragments(parts, dt);
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        parts.forEach(function (p) {
            ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
            ctx.fillStyle = colours[p.tone];
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
            ctx.restore();
        });
        if (parts.length) window.requestAnimationFrame(draw);
        else canvas.remove();
    }
    window.requestAnimationFrame(draw);
}

// transformFor builds the CSS transform: move, then stretch along the
// direction of travel and squash across the wall it just hit.
function transformFor(s) {
    const speed = s.moveSpeed === undefined ? Math.hypot(s.vx, s.vy) : s.moveSpeed;
    const stretch = Math.min(speed / STRETCH_SPEED, 0.3);
    const angle = s.moveAngle === undefined ? Math.atan2(s.vy, s.vx) : s.moveAngle;
    let sx = 1 + stretch;
    let sy = 1 - stretch * 0.6;
    // squash > 0 flattens against the wall (and bulges sideways)
    if (s.squashAxis === 'x') {
        sx *= 1 - s.squash;
        sy *= 1 + s.squash * 0.7;
    } else {
        sy *= 1 - s.squash;
        sx *= 1 + s.squash * 0.7;
    }
    return 'translate(' + s.x.toFixed(2) + 'px,' + s.y.toFixed(2) + 'px) rotate(' + angle.toFixed(3) +
        'rad) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ') rotate(' + (-angle).toFixed(3) + 'rad)';
}

function initPill() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const el = document.querySelector('.hosted-badge');
    if (!el || !window.matchMedia) return;
    // GAME_MODE=off: no pill game and so no egg (initEggs needs a pill).
    if (el.dataset && el.dataset.pillMode === 'off') return;
    // Some people have asked for less motion.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // On a touch screen a finger stands in for the cursor while it is down, and
    // the elusive pill wanders about by itself to be tapped.
    const touch = !window.matchMedia('(pointer: fine)').matches;
    const tiltOn = !!(el.dataset && el.dataset.pillTilt === 'on'); // PILL_TILT
    let fingerDown = false;
    // the phone's tilt, once it reports one (elusive mode on a touch screen)
    let tilt = null; // {beta, gamma}
    let tiltRest = null; // the beta it was held at when the game started
    let tiltAsked = false;
    function onTilt(e) {
        if (e.beta === null || e.gamma === null || e.beta === undefined) return;
        tilt = { beta: e.beta, gamma: e.gamma };
        if (tiltRest === null) tiltRest = e.beta;
        if (enabled) wake();
    }
    // askForTilt starts listening to the phone's tilt. iOS asks the visitor
    // first, and only lets a page ask from a tap - the egg's, here. Declined
    // or not available, the pill just wanders as before.
    function askForTilt() {
        if (!tiltOn || tiltAsked || typeof window.DeviceOrientationEvent === 'undefined') return;
        tiltAsked = true;
        const listen = () => window.addEventListener('deviceorientation', onTilt);
        const ask = window.DeviceOrientationEvent.requestPermission;
        if (typeof ask === 'function') {
            ask.call(window.DeviceOrientationEvent).then(function (answer) {
                if (answer === 'granted') listen();
            }, function () {});
        } else {
            listen();
        }
    }

    const mode = el.dataset && el.dataset.pillMode === 'elusive' ? 'elusive' : 'bouncy';
    const tune = TUNES[mode];
    const near = tune.reach * 2.4;
    const s = newState();
    let shattered = false; // elusive: in pieces, waiting to come back
    let catchableAt = 0; // elusive: no catching it again before this time
    // elusive mode has music, sound effects and a speaker button to mute them
    const sound = mode === 'elusive' ? createSound() : null;
    const soundButton = sound ? createSoundButton(sound) : null;
    // elusive mode: every catch swaps the logo for the next distro's (distros.js)
    const logo = el.querySelector('img');
    const firstLogo = logo ? { src: logo.getAttribute('src'), alt: logo.getAttribute('alt') } : null;
    let wins = 0;
    function showLogo() {
        if (!logo) return;
        const next = logoFor(wins) || firstLogo;
        logo.setAttribute('src', next.src);
        logo.setAttribute('alt', next.alt);
        const after = logoFor(wins + 1);
        if (after) new Image().src = after.src; // fetch the next one ahead of time
    }
    let enabled = false; // the physics is off until the easter egg switches it on
    el.classList.add('is-still');
    let mouse = null; // viewport coords, plus its own velocity in px/s
    let mouseVel = { x: 0, y: 0 };
    let lastMove = 0;
    let frame = null;
    let last = 0;

    // Where the page lays the pill out, in viewport coords (its rect minus
    // the offset we have applied).
    function home() {
        const r = el.getBoundingClientRect();
        return { cx: r.left + r.width / 2 - s.x, cy: r.top + r.height / 2 - s.y, w: r.width, h: r.height };
    }

    // The real walls: the top is the bottom of the site's nav bar and the
    // bottom is the top of any desktop panel or taskbar, not the screen edge.
    function walls() {
        const nav = document.querySelector('.navigation-bar');
        let top = nav ? nav.getBoundingClientRect().bottom : 0;
        let bottom = window.innerHeight;
        document.querySelectorAll('#bg-front .bg-xpbar, #bg-front .bg-task95, #bg-front .bg-ufoot').forEach(function (panel) {
            bottom = Math.min(bottom, panel.getBoundingClientRect().top);
        });
        return { top: Math.max(0, top), bottom: bottom };
    }

    // The offsets the pill may take without leaving the screen.
    function boundsFor(h) {
        const w = walls();
        return {
            minX: MARGIN - (h.cx - h.w / 2),
            maxX: window.innerWidth - MARGIN - (h.cx + h.w / 2),
            minY: w.top + MARGIN - (h.cy - h.h / 2),
            maxY: w.bottom - MARGIN - (h.cy + h.h / 2),
            halfW: h.w / 2,
            halfH: h.h / 2,
        };
    }

    // Elusive mode: the cursor got onto it. It crumbles, then zooms back in
    // somewhere well away from the cursor.
    function shatter() {
        shattered = true;
        const r = el.getBoundingClientRect();
        const cs = window.getComputedStyle(el);
        crumble(makeFragments(r, FRAGMENTS, Math.random), [
            cs.backgroundColor || 'rgba(255,255,255,0.8)',
            cs.color || '#222',
            'rgba(255,255,255,0.95)',
            'rgba(150,190,230,0.9)',
        ]);
        el.style.visibility = 'hidden';
        sound.sfx.crumble();
        window.setTimeout(function () {
            const h = home();
            const spot = pickSpot(boundsFor(h), mouse ? { x: mouse.x - h.cx, y: mouse.y - h.cy } : null, Math.random);
            s.x = spot.x;
            s.y = spot.y;
            s.vx = s.vy = s.squash = s.squashVel = s.moveSpeed = 0;
            wins += 1;
            showLogo();
            el.style.transform = transformFor(s);
            el.style.visibility = '';
            el.classList.remove('is-zooming');
            void el.offsetWidth; // restart the animation
            el.classList.add('is-zooming');
            sound.sfx.zoom();
            catchableAt = performance.now() + ZOOM_MS;
            shattered = false;
            wake();
        }, REAPPEAR_AFTER);
    }

    // caught reports whether, in elusive mode, the cursor is on the pill now.
    function caught(now) {
        return mode === 'elusive' && enabled && mouse && !shattered && now >= catchableAt &&
            pointInRect(mouse.x, mouse.y, el.getBoundingClientRect());
    }

    function tick(now) {
        const dt = (now - last) / 1000;
        last = now;
        if (shattered) {
            frame = null; // shatter() wakes it again once the pill is back
            return;
        }
        if (caught(now)) {
            frame = null;
            shatter();
            return;
        }
        // the cursor's speed fades when it stops moving
        mouseVel.x *= Math.exp(-9 * dt);
        mouseVel.y *= Math.exp(-9 * dt);
        const h = home();
        const bounds = boundsFor(h);
        const m = enabled && mouse ? { x: mouse.x - h.cx, y: mouse.y - h.cy, vx: mouseVel.x, vy: mouseVel.y } : null;
        const roaming = touch && mode === 'elusive' && enabled;
        if (roaming && tilt) {
            // tipping the phone rolls it
            const angle = (window.screen && window.screen.orientation && window.screen.orientation.angle) || window.orientation || 0;
            const [ax, ay] = tiltAccel(tilt.beta, tilt.gamma, tiltRest, angle);
            s.vx += ax * Math.min(dt, MAX_DT);
            s.vy += ay * Math.min(dt, MAX_DT);
        } else if (roaming) {
            wander(s, Math.min(dt, MAX_DT), Math.random);
        }
        step(s, dt, m, bounds, !enabled, tune);
        if (sound && enabled && s.hit > 300) sound.sfx.bump(s.hit);
        if ((!enabled || !mouse) && settled(s)) {
            s.x = s.y = s.vx = s.vy = s.squash = s.squashVel = s.moveSpeed = 0;
            el.style.transform = '';
            frame = null;
            return;
        }
        // elusive mode rests wherever it ends up, until the cursor comes near
        const far = !m || Math.hypot(s.x - m.x, s.y - m.y) >= near;
        if (enabled && !roaming && !tune.home && far && settled(s, true)) {
            el.style.transform = transformFor(s);
            frame = null;
            return;
        }
        el.style.transform = transformFor(s);
        frame = window.requestAnimationFrame(tick);
    }

    function wake() {
        if (frame === null) {
            last = performance.now();
            frame = window.requestAnimationFrame(tick);
        }
    }

    // track follows the cursor (or a finger that is down), with its speed.
    function track(e) {
        const t = e.timeStamp || performance.now();
        if (mouse && t > lastMove) {
            const secs = Math.max((t - lastMove) / 1000, 0.004);
            mouseVel = {
                x: 0.5 * mouseVel.x + 0.5 * ((e.clientX - mouse.x) / secs),
                y: 0.5 * mouseVel.y + 0.5 * ((e.clientY - mouse.y) / secs),
            };
        }
        lastMove = t;
        mouse = { x: e.clientX, y: e.clientY };
        const h = home();
        if (enabled && Math.hypot(mouse.x - h.cx - s.x, mouse.y - h.cy - s.y) < near) wake();
        if (caught(performance.now())) shatter();
    }
    window.addEventListener('pointermove', function (e) {
        if (!e.pointerType || e.pointerType === 'mouse' || fingerDown) track(e);
    });
    window.addEventListener('pointerdown', function (e) {
        if (!e.pointerType || e.pointerType === 'mouse') return;
        fingerDown = true;
        mouse = null; // a finger lands; it doesn't slide in like a cursor
        mouseVel = { x: 0, y: 0 };
        track(e);
        if (enabled) wake();
    });
    function lift(e) {
        if (!e.pointerType || e.pointerType === 'mouse') return;
        fingerDown = false;
        mouse = null;
    }
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift); // the page started scrolling
    el.addEventListener('animationend', function (e) {
        if (e.animationName === 'pill-zoom-in') el.classList.remove('is-zooming');
    });
    // toggle switches the physics off (the pill glides home and freezes) or back
    // on, and returns whether it is now live. The easter egg (see eggs.js) calls it.
    function toggle() {
        enabled = !enabled;
        if (enabled && touch && mode === 'elusive') {
            tiltRest = null; // measure tilt from however the phone is held now
            askForTilt(); // still inside the egg's tap, which iOS needs
        }
        el.classList.toggle('is-still', !enabled);
        if (mode === 'elusive') {
            // a new game starts as Debian, and so does the pill once it's over
            wins = 0;
            showLogo();
        }
        if (sound) {
            // called from the egg's click, which is what lets the page play sound
            if (enabled) sound.start();
            else sound.stop();
            soundButton.show(enabled);
        }
        if (!enabled) s.idle = 99;
        wake(); // off: run the glide home; on: be ready for the mouse
        return enabled;
    }

    document.addEventListener('pointerleave', function () {
        mouse = null;
    });
    document.documentElement.addEventListener('mouseleave', function () {
        mouse = null;
    });
    return { toggle: toggle, live: function () { return enabled; }, mode: mode, touch: touch };
}

module.exports = {
    initPill, step, repel, bounceAxis, newState, settled, transformFor, makeFragments, stepFragments, pickSpot,
    pointInRect, againstWall, dodgeDir, gap, wander, WANDER_SPEED, tiltAccel, TILT_G, TUNES, FRAGMENTS, REACH, NEAR, BOUNCE, MARGIN,
};
