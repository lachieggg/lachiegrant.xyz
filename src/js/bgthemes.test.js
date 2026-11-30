/**
 * @jest-environment jsdom
 */

const { hillTop, applyScene, clearScene, randomGlyph, donutFrame, donutGrid, DONUT_COLORS, SCENES, MOUNT_ID, FRONT_ID } = require('./bgthemes');

describe('bgthemes', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        window.requestAnimationFrame = jest.fn(() => 1);
        window.cancelAnimationFrame = jest.fn();
    });

    afterEach(() => clearScene());

    test('presets without a scene mount nothing', () => {
        expect(applyScene('white')).toBe(false);
        expect(applyScene('dark')).toBe(false);
    });

    test('each retro scene mounts its decorations', () => {
        for (const name of Object.keys(SCENES)) {
            expect(applyScene(name)).toBe(true);
            const drawn = document.getElementById(MOUNT_ID).innerHTML + document.getElementById(FRONT_ID).innerHTML;
            expect(drawn.length).toBeGreaterThan(0);
            clearScene();
        }
    });

    test('taskbar clocks are filled in', () => {
        applyScene('xp');
        expect(document.querySelector('.bg-clock').textContent).not.toBe('');
    });

    test('matrix mounts a canvas, and clearScene removes it', () => {
        applyScene('matrix');
        expect(document.getElementById(MOUNT_ID).querySelector('canvas')).not.toBeNull();
        clearScene();
        expect(document.getElementById(MOUNT_ID).children.length).toBe(0);
    });

    test('randomGlyph returns one printable character', () => {
        for (let i = 0; i < 200; i++) expect(randomGlyph()).toHaveLength(1);
    });

    test('donut mounts a canvas, and clearScene removes it', () => {
        expect(applyScene('donut')).toBe(true);
        expect(document.getElementById(MOUNT_ID).querySelector('canvas.bg-donut')).not.toBeNull();
        clearScene();
        expect(document.getElementById(MOUNT_ID).children.length).toBe(0);
    });

    test('donut shades run from dark to light purple, one colour per shade', () => {
        expect(DONUT_COLORS).toHaveLength(12);
        expect(DONUT_COLORS).toContain('#54487a'); // Gentoo purple
        const grid = donutGrid(1, 1, 40, 20);
        const used = new Set(Array.from(grid).filter((s) => s >= 0));
        expect(used.size).toBeGreaterThan(5);
    });

    test('donutFrame is cols x rows and uses the shading characters', () => {
        const rows = donutFrame(1, 1, 40, 20).split('\n');
        expect(rows).toHaveLength(21); // trailing newline
        expect(rows[0]).toHaveLength(40);
        expect(rows.join('')).toMatch(/[.,\-~:;=!*#$@]/);
    });

    test('clicking a y2k bubble pops it, and it comes back later', () => {
        jest.useFakeTimers();
        applyScene('y2k');
        const bubble = document.querySelector('#' + FRONT_ID + ' .bg-bubble');
        bubble.click();
        expect(bubble.classList.contains('bg-pop')).toBe(true);
        jest.advanceTimersByTime(5000);
        expect(bubble.classList.contains('bg-pop')).toBe(false);
        jest.useRealTimers();
    });

    test('the xp start button opens and closes the menu', () => {
        applyScene('xp');
        const start = document.querySelector('.bg-start');
        const menu = document.querySelector('[data-menu]');
        expect(menu.hidden).toBe(true);

        start.click();
        expect(menu.hidden).toBe(false);
        expect(start.getAttribute('aria-expanded')).toBe('true');
        expect(menu.querySelectorAll('a').length).toBeGreaterThanOrEqual(3);

        document.body.click(); // outside click closes it
        expect(menu.hidden).toBe(true);

        start.click();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(menu.hidden).toBe(true);
    });

    test('"Change theme" in the start menu presses the theme button', () => {
        document.body.innerHTML = '<button id="theme-toggle"></button>';
        const clicked = jest.fn();
        document.getElementById('theme-toggle').addEventListener('click', clicked);
        applyScene('xp');
        document.querySelector('.bg-start').click();
        document.querySelector('[data-action="theme"]').click();
        expect(clicked).toHaveBeenCalledTimes(1);
        expect(document.querySelector('[data-menu]').hidden).toBe(true);
    });

    test('clicking a bubble bursts it and a pop leaves a burst element briefly', () => {
        jest.useFakeTimers();
        applyScene('y2k');
        document.querySelector('.bg-bubble').click();
        expect(document.querySelector('.bg-burst')).not.toBeNull();
        jest.advanceTimersByTime(800);
        expect(document.querySelector('.bg-burst')).toBeNull();
        jest.useRealTimers();
    });

    test('every Résumé link in a menu or dock opens in a new tab', () => {
        for (const name of ['retro90s', 'xp', 'ubuntu']) {
            applyScene(name);
            const links = document.querySelectorAll('#' + FRONT_ID + ' a[href="/resume"]');
            expect(links.length).toBeGreaterThan(0);
            links.forEach((a) => {
                expect(a.getAttribute('target')).toBe('_blank');
                expect(a.getAttribute('rel')).toContain('noopener');
            });
        }
    });

    test('the desktops with menus (95, xp, hardy) each have a working menu', () => {
        for (const name of ['retro90s', 'xp', 'ubuntu']) {
            applyScene(name);
            const btn = document.querySelector('[data-menu-btn]');
            const menu = document.querySelector('[data-menu]');
            expect(menu.hidden).toBe(true);
            btn.click();
            expect(menu.hidden).toBe(false);
            expect(menu.querySelector('a[href="/resume"]')).not.toBeNull();
            btn.click();
            expect(menu.hidden).toBe(true);
        }
    });

    test('the linux desktop is Hardy Heron only: a GNOME 2 panel, no release picker', () => {
        applyScene('ubuntu');
        expect(document.querySelector('.bg-ufoot')).not.toBeNull();
        expect(document.querySelector('[data-release]')).toBeNull();
    });

    test('the hardy panel is at the bottom, with the menu opening from it', () => {
        applyScene('ubuntu');
        const panel = document.querySelector('.bg-ufoot');
        expect(panel).not.toBeNull();
        expect(panel.querySelector('[data-menu-btn]')).not.toBeNull();
        expect(document.querySelector('.bg-uhead')).toBeNull(); // no top panel any more
        const menu = document.querySelector('[data-menu]');
        expect(menu.hidden).toBe(true);
        panel.querySelector('[data-menu-btn]').click();
        expect(menu.hidden).toBe(false);
    });

    test('the Christmas theme has a winter-night scene and snow, and clearScene stops it', () => {
        expect(applyScene('christmas')).toBe(true);
        expect(document.querySelector('.xmas-moon')).not.toBeNull();
        expect(document.querySelectorAll('.xmas-hill').length).toBe(2);
        // snow-covered pines on both hills, standing on the hill tops
        const pines = document.querySelectorAll('.xmas-pine');
        expect(pines.length).toBeGreaterThan(10);
        expect(document.querySelectorAll('.xmas-pine--back').length).toBeGreaterThan(0);
        expect(pines[0].innerHTML).toContain('#f4f8ff'); // snow on the branches
        expect(document.querySelector('#' + FRONT_ID + ' canvas.season-snow')).not.toBeNull();
        clearScene();
        expect(document.querySelector('.season-snow')).toBeNull();
        expect(document.querySelector('.xmas-moon')).toBeNull();
    });
});

describe('the Christmas hills', () => {
    test('a hill is highest in its middle and drops towards its ends', () => {
        const mid = hillTop(50, 'front');
        expect(mid).toBeCloseTo(-18 + 38, 0); // the top of the front hill's box
        expect(hillTop(5, 'front')).toBeLessThan(mid);
        expect(hillTop(95, 'front')).toBeLessThan(mid);
        expect(hillTop(22.5, 'back')).toBeGreaterThan(hillTop(0, 'back'));
    });
});
