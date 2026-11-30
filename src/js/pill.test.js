/**
 * @jest-environment jsdom
 */

const {
    step, repel, bounceAxis, newState, settled, transformFor, makeFragments, stepFragments, pickSpot, pointInRect,
    TUNES, REACH, NEAR, BOUNCE, initPill, wander, WANDER_SPEED, tiltAccel, TILT_G,
} = require('./pill');

const BOUNDS = { minX: -300, maxX: 300, minY: -200, maxY: 200 };

describe('pill physics', () => {
    test('the cursor pushes the pill away, harder when closer, and not at all out of reach', () => {
        const [fx] = repel(10, 0, 0, 0); // cursor to its left
        expect(fx).toBeGreaterThan(0);
        const [near] = repel(10, 0, 0, 0);
        const [far] = repel(100, 0, 0, 0);
        expect(near).toBeGreaterThan(far);
        expect(repel(REACH + 1, 0, 0, 0)).toEqual([0, 0]);
    });

    test('a cursor right on top of the pill still pushes it somewhere', () => {
        const [fx, fy] = repel(0, 0, 0, 0);
        expect(Math.hypot(fx, fy)).toBeGreaterThan(0);
    });

    test('hitting an edge reverses the velocity and loses some speed', () => {
        const r = bounceAxis(305, 500, -300, 300);
        expect(r.pos).toBe(300);
        expect(r.vel).toBeCloseTo(-500 * BOUNCE);
        expect(r.hit).toBe(500);

        const l = bounceAxis(-305, -400, -300, 300);
        expect(l.pos).toBe(-300);
        expect(l.vel).toBeGreaterThan(0);
    });

    test('moving away from a wall it is already past is not a hit', () => {
        expect(bounceAxis(305, -50, -300, 300).hit).toBe(0);
    });

    test('a hard shove sends it into the wall, it bounces back and never leaves the screen', () => {
        const s = newState();
        // the cursor sits just left of the pill and pushes it right
        for (let i = 0; i < 240; i++) {
            step(s, 1 / 60, { x: s.x - 20, y: s.y }, BOUNDS);
            expect(s.x).toBeLessThanOrEqual(BOUNDS.maxX);
            expect(s.x).toBeGreaterThanOrEqual(BOUNDS.minX);
        }
        expect(s.x).toBeGreaterThan(200); // pinned against the right edge
        // with the cursor gone it springs home
        for (let i = 0; i < 1200; i++) step(s, 1 / 60, null, BOUNDS);
        expect(settled(s)).toBe(true);
    });

    test('hitting a wall squashes it, and the squash recovers', () => {
        const s = newState();
        s.x = 299;
        s.vx = 1500;
        step(s, 1 / 60, null, BOUNDS);
        expect(s.vx).toBeLessThan(0);
        let peak = 0;
        for (let i = 0; i < 20; i++) {
            step(s, 1 / 60, null, BOUNDS);
            peak = Math.max(peak, Math.abs(s.squash));
        }
        expect(peak).toBeGreaterThan(0.05);
        for (let i = 0; i < 1500; i++) step(s, 1 / 60, null, BOUNDS);
        expect(Math.abs(s.squash)).toBeLessThan(0.01);
    });

    test('it stretches along its direction of travel', () => {
        const s = newState();
        s.moveSpeed = 2000; // how fast it really moved (see step)
        s.moveAngle = 0;
        const t = transformFor(s);
        expect(t).toContain('scale(');
        const sx = parseFloat(t.match(/scale\(([\d.]+),/)[1]);
        expect(sx).toBeGreaterThan(1);
    });

    test('a resting pill is settled and has no transform offset', () => {
        expect(settled(newState())).toBe(true);
    });

    test('initPill does nothing when there is no pill or no fine pointer', () => {
        document.body.innerHTML = '';
        expect(() => initPill()).not.toThrow();
        document.body.innerHTML = '<span class="hosted-badge"></span>';
        window.matchMedia = () => ({ matches: false });
        expect(() => initPill()).not.toThrow();
        expect(document.querySelector('.hosted-badge').style.transform).toBe('');
    });

    test('a fast cursor flings the pill hard enough to reach a wall it could not otherwise', () => {
        const slow = newState();
        const fast = newState();
        // the same cursor position just left of the pill; one is stationary, one is moving right fast
        const wide = { minX: -5000, maxX: 5000, minY: -5000, maxY: 5000 };
        for (let i = 0; i < 6; i++) {
            step(slow, 1 / 60, { x: slow.x - 60, y: slow.y, vx: 0, vy: 0 }, wide);
            step(fast, 1 / 60, { x: fast.x - 60, y: fast.y, vx: 1500, vy: 0 }, wide);
        }
        expect(fast.vx).toBeGreaterThan(slow.vx);
    });

    test('the pill never goes faster than the speed limit', () => {
        const s = newState();
        for (let i = 0; i < 60; i++) step(s, 1 / 60, { x: s.x - 5, y: s.y, vx: 9000, vy: 0 }, BOUNDS);
        expect(Math.hypot(s.vx, s.vy)).toBeLessThanOrEqual(3800 + 1e-6);
    });

    test('it does not come back toward the cursor while the cursor is still around', () => {
        const s = newState();
        s.x = 150;
        s.vx = 60;
        // the cursor sits back near home, outside reach but still "around"
        const mouse = { x: -100, y: 0, vx: 400, vy: 0 }; // a cursor still moving around nearby
        expect(Math.abs(s.x - mouse.x)).toBeGreaterThan(REACH);
        expect(Math.abs(s.x - mouse.x)).toBeLessThan(NEAR);
        const start = s.x;
        for (let i = 0; i < 40; i++) step(s, 1 / 60, mouse, BOUNDS); // ~0.67s, inside the homing delay
        expect(s.x).toBeGreaterThanOrEqual(start);
    });

    test('once the cursor has been away a while it drifts home', () => {
        const s = newState();
        s.x = 200;
        s.y = -100;
        for (let i = 0; i < 60 * 12; i++) step(s, 1 / 60, null, BOUNDS);
        expect(settled(s)).toBe(true);
    });

    test('a nav bar or panel makes a tighter wall than the screen edge', () => {
        const s = newState();
        s.vy = -2000;
        const bounds = { minX: -300, maxX: 300, minY: -60, maxY: 200 }; // top wall 60px up (the nav's bottom)
        for (let i = 0; i < 30; i++) {
            step(s, 1 / 60, null, bounds);
            expect(s.y).toBeGreaterThanOrEqual(-60);
        }
    });

    test('even a stationary cursor next to the pill pushes it', () => {
        const s = newState();
        for (let i = 0; i < 10; i++) step(s, 1 / 60, { x: -30, y: 0 }, BOUNDS);
        expect(s.x).toBeGreaterThan(5);
    });

    test('with snap on it goes straight home and ignores the cursor', () => {
        const s = newState();
        s.x = 250;
        s.y = -120;
        s.vx = 900;
        for (let i = 0; i < 180; i++) step(s, 1 / 60, { x: 0, y: 0, vx: 2000, vy: 0 }, BOUNDS, true);
        expect(settled(s)).toBe(true);
    });
});

describe('pill controller', () => {
    let added;
    const realAdd = window.addEventListener.bind(window);
    const realRemove = window.removeEventListener.bind(window);
    let rafs;

    beforeEach(() => {
        added = [];
        window.addEventListener = (type, fn, opts) => {
            added.push([type, fn]);
            realAdd(type, fn, opts);
        };
        document.body.innerHTML = '<div class="hosted"><span class="hosted-badge"></span></div>';
        window.matchMedia = (q) => ({ matches: q.includes('pointer: fine') });
        rafs = [];
        window.requestAnimationFrame = (fn) => rafs.push(fn);
        window.cancelAnimationFrame = () => {};
    });

    afterEach(() => {
        added.forEach(([type, fn]) => realRemove(type, fn));
        window.addEventListener = realAdd;
    });

    test('GAME_MODE=off leaves the badge alone: no pill, so no egg', () => {
        document.querySelector('.hosted-badge').dataset.pillMode = 'off';
        expect(initPill()).toBeUndefined();
        expect(document.querySelector('.hosted-badge').classList.contains('is-still')).toBe(false);
    });

    test('the pill is not a button, and is frozen by default', () => {
        const pill = initPill();
        const el = document.querySelector('.hosted-badge');
        expect(pill).not.toBeNull();
        expect(el.hasAttribute('role')).toBe(false);
        expect(el.classList.contains('is-still')).toBe(true);
        expect(pill.live()).toBe(false);
    });

    test('toggle frees then freezes it, and says whether it is live', () => {
        const pill = initPill();
        const el = document.querySelector('.hosted-badge');
        expect(pill.toggle()).toBe(true);
        expect(el.classList.contains('is-still')).toBe(false);
        expect(pill.live()).toBe(true);
        expect(pill.toggle()).toBe(false);
        expect(el.classList.contains('is-still')).toBe(true);
    });

    test('a frozen pill ignores the mouse', () => {
        initPill();
        rafs.length = 0;
        const move = new MouseEvent('pointermove', { clientX: 5, clientY: 5 });
        move.pointerType = 'mouse';
        window.dispatchEvent(move);
        expect(rafs.length).toBe(0);
    });

    test('touch screens get a controller too (a finger stands in for the cursor)', () => {
        window.matchMedia = () => ({ matches: false });
        const pill = initPill();
        expect(pill).toBeDefined();
        expect(pill.touch).toBe(true);
    });

    test('no controller for people who asked for less motion', () => {
        window.matchMedia = (q) => ({ matches: q.includes('reduce') });
        expect(initPill()).toBeUndefined();
    });
});

describe('elusive mode', () => {
    let seed;
    const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };
    beforeEach(() => {
        seed = 42;
    });

    test('it flees harder and from further away than the bouncy pill', () => {
        expect(TUNES.elusive.reach).toBeGreaterThan(TUNES.bouncy.reach);
        const [bouncy] = repel(100, 0, 0, 0, TUNES.bouncy);
        const [elusive] = repel(100, 0, 0, 0, TUNES.elusive);
        expect(elusive).toBeGreaterThan(bouncy * 3);
        expect(repel(TUNES.bouncy.reach + 10, 0, 0, 0, TUNES.elusive)[0]).toBeGreaterThan(0);
    });

    test('it never drifts home on its own', () => {
        const s = newState();
        s.x = 200;
        for (let i = 0; i < 600; i++) step(s, 1 / 60, null, BOUNDS, false, TUNES.elusive);
        expect(s.x).toBeCloseTo(200, 0);
        expect(settled(s)).toBe(false); // not home...
        expect(settled(s, true)).toBe(true); // ...but at rest
    });

    test('switched off, it still goes home', () => {
        const s = newState();
        s.x = 200;
        for (let i = 0; i < 300; i++) step(s, 1 / 60, null, BOUNDS, true, TUNES.elusive);
        expect(settled(s)).toBe(true);
    });

    test('a wall hit is reported for the sound', () => {
        const s = newState();
        s.x = 295;
        s.vx = 2000;
        step(s, 1 / 60, null, BOUNDS, false, TUNES.elusive);
        expect(s.hit).toBeGreaterThan(300);
    });

    test('it crumbles into lots of pieces that burst out, fall and fade away', () => {
        const rect = { left: 100, top: 100, width: 160, height: 30 };
        let parts = makeFragments(rect, 500, rand);
        expect(parts).toHaveLength(500);
        parts.forEach((p) => {
            expect(p.x).toBeGreaterThanOrEqual(100);
            expect(p.x).toBeLessThanOrEqual(260);
        });
        const left = parts.filter((p) => p.x < 150);
        expect(left.every((p) => p.vx < 400)).toBe(true); // the left side mostly flies left
        for (let i = 0; i < 20; i++) parts = stepFragments(parts, 1 / 60);
        expect(parts.length).toBe(500);
        for (let i = 0; i < 120; i++) parts = stepFragments(parts, 1 / 60);
        expect(parts).toHaveLength(0);
    });

    test('it comes back inside the screen and away from the cursor', () => {
        for (let i = 0; i < 50; i++) {
            const mouse = { x: rand() * 600 - 300, y: rand() * 400 - 200 };
            const spot = pickSpot(BOUNDS, mouse, rand);
            expect(spot.x).toBeGreaterThanOrEqual(BOUNDS.minX);
            expect(spot.x).toBeLessThanOrEqual(BOUNDS.maxX);
            expect(spot.y).toBeGreaterThanOrEqual(BOUNDS.minY);
            expect(spot.y).toBeLessThanOrEqual(BOUNDS.maxY);
            expect(Math.hypot(spot.x - mouse.x, spot.y - mouse.y)).toBeGreaterThan(200);
        }
    });

    test('cornered by the cursor, it dashes out along the wall instead of getting stuck', () => {
        const screen = { minX: -580, maxX: 580, minY: -620, maxY: 50 }; // a 1440x800 screen
        const s = newState();
        s.x = screen.minX + 5; // the top-left corner, as in the screenshot
        s.y = screen.minY + 5;
        const corner = { x: s.x, y: s.y };
        const mouse = { x: s.x + 90, y: s.y + 60, vx: -800, vy: -500 };
        for (let i = 0; i < 30; i++) {
            step(s, 1 / 60, mouse, screen, false, TUNES.elusive);
            expect(Math.abs(mouse.x - s.x) < 130 && Math.abs(mouse.y - s.y) < 18).toBe(false); // never caught
        }
        expect(Math.hypot(s.x - corner.x, s.y - corner.y)).toBeGreaterThan(300); // and out of the corner
    });

    test('held against a wall, it does not stretch out of shape', () => {
        const s = newState();
        s.x = BOUNDS.maxX;
        const pinned = Object.assign({}, TUNES.elusive, { dodge: false });
        for (let i = 0; i < 60; i++) step(s, 1 / 60, { x: s.x - 60, y: 0, vx: 0, vy: 0 }, BOUNDS, false, pinned);
        expect(s.moveSpeed).toBeLessThan(400); // the stretch comes from this, not the bouncing velocity
    });

    test('a person chasing it at a normal speed does not catch it for ages', () => {
        // a 1440x800 screen with the pill near the bottom; the cursor chases at
        // 1500px/s, aiming where the pill was 150ms ago (a person's reaction time)
        const screen = { minX: -580, maxX: 580, minY: -620, maxY: 50 };
        [{ x: -500, y: -500 }, { x: 500, y: -500 }, { x: 0, y: -600 }, { x: -560, y: 40 }, { x: 300, y: -100 }].forEach((start) => {
            const s = newState();
            let m = { x: start.x, y: start.y };
            const seen = [];
            for (let f = 0; f < 5 * 60; f++) {
                seen.push({ x: s.x, y: s.y });
                const t = seen[Math.max(0, seen.length - 10)];
                const d = Math.hypot(t.x - m.x, t.y - m.y) || 1;
                const v = Math.min(1500, d * 60);
                const vx = ((t.x - m.x) / d) * v;
                const vy = ((t.y - m.y) / d) * v;
                m = { x: m.x + vx / 60, y: m.y + vy / 60, vx, vy };
                step(s, 1 / 60, m, screen, false, TUNES.elusive);
                const caught = Math.abs(m.x - s.x) < 130 && Math.abs(m.y - s.y) < 18;
                expect(caught).toBe(false);
            }
        });
    });

    test('on a touch screen it wanders by itself, at speed, and stays on screen', () => {
        const s = newState();
        const screen = { minX: -170, maxX: 170, minY: -120, maxY: 560 }; // a phone
        const headings = new Set();
        const speeds = [];
        for (let i = 0; i < 60 * 20; i++) {
            wander(s, 1 / 60, rand);
            step(s, 1 / 60, null, screen, false, TUNES.elusive);
            expect(s.x).toBeGreaterThanOrEqual(screen.minX);
            expect(s.x).toBeLessThanOrEqual(screen.maxX);
            expect(s.y).toBeGreaterThanOrEqual(screen.minY);
            expect(s.y).toBeLessThanOrEqual(screen.maxY);
            if (i > 60) speeds.push(Math.hypot(s.vx, s.vy));
            headings.add(Math.round(Math.atan2(s.vy, s.vx)));
        }
        expect(headings.size).toBeGreaterThan(4); // it keeps changing direction
        const avg = speeds.reduce((a, v) => a + v, 0) / speeds.length;
        expect(avg).toBeGreaterThan(WANDER_SPEED * 0.7); // dipping only briefly, on sharp turns
    });

    test('tipping the phone pushes the pill the way it is tipped, measured from how it was held', () => {
        expect(tiltAccel(40, 0, 40, 0)).toEqual([0, 0]); // held as it started: still
        expect(tiltAccel(41, 1, 40, 0)).toEqual([0, 0]); // a shaky hand does nothing
        const [rx] = tiltAccel(40, 20, 40, 0); // tipped right
        expect(rx).toBeGreaterThan(0);
        const [, down] = tiltAccel(60, 0, 40, 0); // top tipped away: rolls down the screen
        expect(down).toBeGreaterThan(0);
        const [lx] = tiltAccel(40, -20, 40, 0);
        expect(lx).toBeCloseTo(-rx);
        expect(Math.hypot(...tiltAccel(40, 90, 40, 0))).toBeLessThanOrEqual(TILT_G + 1);
    });

    test('on a sideways phone the axes turn with the screen', () => {
        // landscape, rotated 90: tipping the phone's right edge down now points to the screen's top
        const [x, y] = tiltAccel(40, 20, 40, 90);
        expect(Math.abs(x)).toBeLessThan(1);
        expect(y).toBeLessThan(0);
    });

    test('pointInRect', () => {
        const r = { left: 0, top: 0, right: 10, bottom: 10 };
        expect(pointInRect(5, 5, r)).toBe(true);
        expect(pointInRect(11, 5, r)).toBe(false);
    });
});

describe('elusive controller', () => {
    beforeEach(() => {
        document.body.innerHTML = '<div class="hosted"><span class="hosted-badge" data-pill-mode="elusive"></span></div>';
        window.matchMedia = (q) => ({ matches: q.includes('pointer: fine') });
        window.requestAnimationFrame = () => 0;
    });

    test('the mode comes from the footer, and the speaker button shows only while the game is on', () => {
        const pill = initPill();
        expect(pill.mode).toBe('elusive');
        const btn = document.querySelector('.pill-sound');
        expect(btn).not.toBeNull();
        expect(btn.hidden).toBe(true);
        pill.toggle();
        expect(btn.hidden).toBe(false);
        pill.toggle();
        expect(btn.hidden).toBe(true);
    });

    test('each catch swaps in the next distro logo, and ending the game goes back to Debian', () => {
        jest.useFakeTimers();
        document.querySelector('.hosted-badge').innerHTML = '<b>Hosted from my VPS</b><img src="/images/debian.abc.png" alt="Debian logo">';
        const img = () => document.querySelector('.hosted-badge img');
        window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
        const pill = initPill();
        pill.toggle(); // the game starts as Debian
        expect(img().getAttribute('alt')).toBe('Debian logo');
        // catch it: the cursor lands on the pill (jsdom rects are all zero-sized at 0,0)
        const move = new MouseEvent('pointermove', { clientX: 0, clientY: 0 });
        move.pointerType = 'mouse';
        window.dispatchEvent(move);
        jest.advanceTimersByTime(1000); // crumbles, then zooms back in
        expect(img().getAttribute('alt')).toBe('Gentoo logo');
        expect(img().getAttribute('src')).toBe('/images/distros/gentoo.svg');
        pill.toggle(); // game over
        expect(img().getAttribute('alt')).toBe('Debian logo');
        expect(img().getAttribute('src')).toBe('/images/debian.abc.png');
        jest.useRealTimers();
    });

    test('on a phone, starting the game asks for the tilt, and tilting then rolls the pill', async () => {
        jest.useFakeTimers();
        window.matchMedia = () => ({ matches: false }); // a touch screen
        let asked = 0;
        window.DeviceOrientationEvent = { requestPermission: () => { asked++; return Promise.resolve('granted'); } };
        window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
        document.querySelector('.hosted-badge').dataset.pillTilt = 'on'; // PILL_TILT=on
        const pill = initPill();
        pill.toggle(); // the egg's tap
        expect(asked).toBe(1);
        await Promise.resolve(); // the permission comes back
        const tip = (beta, gamma) => {
            const e = new Event('deviceorientation');
            Object.assign(e, { beta, gamma });
            window.dispatchEvent(e);
        };
        tip(40, 0); // how it's held
        tip(40, 35); // then tipped right
        jest.advanceTimersByTime(500);
        const x = parseFloat(document.querySelector('.hosted-badge').style.transform.match(/translate\(([-\d.]+)px/)[1]);
        expect(x).toBeGreaterThan(20); // rolled right (jsdom's zero-size screen clamps it, so just: it moved right)
        delete window.DeviceOrientationEvent;
        jest.useRealTimers();
    });

    test('with PILL_TILT off (the default) it never asks for the tilt, and wanders instead', () => {
        window.matchMedia = () => ({ matches: false });
        let asked = 0;
        window.DeviceOrientationEvent = { requestPermission: () => { asked++; return Promise.resolve('granted'); } };
        const pill = initPill();
        pill.toggle();
        expect(asked).toBe(0);
        delete window.DeviceOrientationEvent;
    });

    test('the bouncy pill has no sound button', () => {
        document.querySelector('.hosted-badge').removeAttribute('data-pill-mode');
        expect(initPill().mode).toBe('bouncy');
        expect(document.querySelector('.pill-sound')).toBeNull();
    });
});
