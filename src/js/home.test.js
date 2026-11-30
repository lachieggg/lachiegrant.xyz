/**
 * @jest-environment jsdom
 */

// Mock process.env
process.env.PICTURES = 'localhost-1.png,localhost-2.png';

const {
    getRandomImage,
    setPicture,
    URL,
    IMAGES,
    THEME_KEY,
    availablePresets,
    currentPreset,
    applyPreset,
    pickPreset,
    nextPreset,
    SWATCHES,
    initThemeToggle,
    PRESET_NAMES,
} = require('./home');

describe('home.js front-end generic testing logic', () => {
    beforeEach(() => {
        // Clear DOM and reset it to a generic testing state
        document.body.innerHTML = `
            <img id="test-img" src="" alt="test img">
        `;
    });

    test('getRandomImage securely retrieves a mapped image', () => {
        // If there are images provided logically, we expect it to return one matching a string.
        const returnedImg = getRandomImage();

        if (IMAGES.length > 0) {
            expect(typeof returnedImg).toBe('string');
            expect(IMAGES.map(i => i.trim())).toContain(returnedImg);
        } else {
            expect(returnedImg).toBe('');
        }
    });

    test('setPicture updates generic DOM identifier string cleanly', () => {
        const testId = "test-img";
        const dummyImageString = "localhost-mock.png";

        // Assert securely set
        setPicture(testId, dummyImageString);

        // Fetch element back from DOM logically
        const imgElement = document.getElementById(testId);

        // JSDOM will natively prepend localhost/ or URL matching. 
        // We ensure whatever the domain resolves to naturally, it natively appended the correct generic URL + mocked image naming convention securely
        expect(imgElement.src).toContain(`${URL}${dummyImageString}`);
    });

    test('setPicture gracefully skips if provided mismatched ID', () => {
        // Should not throw or crash on missing element
        expect(() => {
            setPicture("completely-missing-element", "mock.png");
        }).not.toThrow();
    });
});

const ORDER = ['light', 'dark', 'y2k', 'donut', 'matrix', 'retro90s', 'xp', 'ubuntu', 'christmas'];

function resetDom() {
    sessionStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-theme-preset');
    document.documentElement.removeAttribute('data-ubuntu');
    document.body.innerHTML = '<button id="theme-toggle"></button>';
    const old = document.getElementById('theme-menu');
    if (old) old.remove();
    delete window.__DEFAULT_THEME__;
}

describe('theme button', () => {
    beforeEach(resetDom);

    test('the picker lists blue and black first, then the scenes, and no organic (cells) theme', () => {
        expect(availablePresets()).toEqual(ORDER);
        expect(availablePresets()).not.toContain('cells');
        expect(PRESET_NAMES.light).toBe('Blue');
        expect(PRESET_NAMES.dark).toBe('Black');
    });

    test('currentPreset defaults to blue, and a stored removed theme is ignored', () => {
        expect(currentPreset()).toBe('light');
        for (const gone of ['white', 'cells']) {
            sessionStorage.setItem(THEME_KEY, gone);
            expect(currentPreset()).toBe('light');
        }
    });

    test('the page default (blue by day, black at night, or DEFAULT_THEME) decides, and bogus values fall back to blue', () => {
        window.__DEFAULT_THEME__ = 'dark';
        expect(currentPreset()).toBe('dark');
        window.__DEFAULT_THEME__ = 'matrix';
        expect(currentPreset()).toBe('matrix');
        window.__DEFAULT_THEME__ = 'cells';
        expect(currentPreset()).toBe('light');
    });

    test('every preset has a display name and a swatch', () => {
        for (const p of availablePresets()) {
            expect(PRESET_NAMES[p]).toBeTruthy();
            expect(SWATCHES[p]).toBeTruthy();
        }
    });

    test('applyPreset sets the page colours and the preset attribute', () => {
        applyPreset('dark');
        expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
        expect(document.documentElement.getAttribute('data-theme-preset')).toBe('dark');

        applyPreset('light');
        expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
        expect(document.documentElement.getAttribute('data-theme-preset')).toBe('light');
    });

    test('dark scenes use the dark page colours, light scenes the light ones', () => {
        for (const p of ['matrix', 'retro90s', 'xp', 'ubuntu', 'donut', 'christmas']) {
            applyPreset(p);
            expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
        }
        applyPreset('y2k');
        expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    });

    test('scenes mount into the layers and are cleared when leaving them', () => {
        applyPreset('xp');
        expect(document.getElementById('bg-front').querySelector('.bg-xpbar')).not.toBeNull();
        applyPreset('retro90s');
        expect(document.getElementById('bg-front').querySelector('.bg-xpbar')).toBeNull();
        expect(document.getElementById('bg-front').querySelector('.bg-task95')).not.toBeNull();
        applyPreset('light');
        expect(document.getElementById('bg-scene').children.length).toBe(0);
        expect(document.getElementById('bg-front').children.length).toBe(0);
    });

    test('pickPreset applies a theme and keeps it for the visit; unknown ones are ignored', () => {
        expect(pickPreset('matrix')).toBe('matrix');
        expect(sessionStorage.getItem(THEME_KEY)).toBe('matrix');
        expect(document.documentElement.getAttribute('data-theme-preset')).toBe('matrix');
        expect(pickPreset('neon')).toBe('matrix');
    });

    test('a stored scene preset is mounted on init, and the button is just the palette, named for screen readers', () => {
        sessionStorage.setItem(THEME_KEY, 'y2k');
        const btn = document.getElementById('theme-toggle');
        initThemeToggle();
        expect(btn.textContent).toBe('🎨');
        expect(document.getElementById('bg-front').querySelector('.bg-bubble')).not.toBeNull();
        expect(btn.getAttribute('aria-label')).toBe('Theme: Y2K. Choose a theme');
    });

    test('the button opens a picker with every theme, the current one ticked', () => {
        const btn = document.getElementById('theme-toggle');
        initThemeToggle();
        const menu = document.getElementById('theme-menu');
        expect(menu.hidden).toBe(true);
        btn.click();
        expect(menu.hidden).toBe(false);
        expect(btn.getAttribute('aria-expanded')).toBe('true');
        const items = [...menu.querySelectorAll('.theme-menu__item')];
        expect(items.map((i) => i.dataset.preset)).toEqual(ORDER);
        expect(menu.querySelector('[aria-checked="true"]').dataset.preset).toBe('light');
        expect(document.activeElement).toBe(menu.querySelector('[aria-checked="true"]'));
    });

    test('picking a theme applies it and closes the picker', () => {
        const btn = document.getElementById('theme-toggle');
        initThemeToggle();
        btn.click();
        document.querySelector('[data-preset="xp"]').click();
        expect(currentPreset()).toBe('xp');
        expect(document.getElementById('theme-menu').hidden).toBe(true);
        expect(btn.getAttribute('aria-label')).toBe('Theme: Windows XP. Choose a theme');
        btn.click();
        expect(document.querySelector('[aria-checked="true"]').dataset.preset).toBe('xp');
    });

    test('Escape, a click elsewhere, or the button again closes it without changing the theme', () => {
        const btn = document.getElementById('theme-toggle');
        initThemeToggle();
        const menu = document.getElementById('theme-menu');
        btn.click();
        menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(menu.hidden).toBe(true);
        expect(document.activeElement).toBe(btn);
        btn.click();
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        expect(menu.hidden).toBe(true);
        btn.click();
        btn.click();
        expect(menu.hidden).toBe(true);
        expect(currentPreset()).toBe('light');
    });

    test('on a phone the button just steps to the next theme, like a playlist', () => {
        const real = window.matchMedia;
        window.matchMedia = (q) => ({ matches: q.includes('max-width'), addEventListener() {} });
        const btn = document.getElementById('theme-toggle');
        initThemeToggle();
        const menu = document.getElementById('theme-menu');
        expect(btn.hasAttribute('aria-haspopup')).toBe(false);
        expect(btn.getAttribute('aria-label')).toBe('Theme: Blue. Switch to Black');
        btn.click();
        expect(menu.hidden).toBe(true); // no pop-up
        expect(currentPreset()).toBe('dark');
        btn.click();
        expect(currentPreset()).toBe('y2k');
        expect(btn.getAttribute('aria-label')).toBe('Theme: Y2K. Switch to Donut');
        window.matchMedia = real;
    });

    test('nextPreset walks the whole list and wraps round', () => {
        for (let i = 1; i <= ORDER.length; i++) expect(nextPreset()).toBe(ORDER[i % ORDER.length]);
    });

    test('the arrow keys move through the list, wrapping round', () => {
        const btn = document.getElementById('theme-toggle');
        initThemeToggle();
        const menu = document.getElementById('theme-menu');
        btn.click();
        const key = (k) => menu.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
        key('ArrowDown');
        expect(document.activeElement.dataset.preset).toBe('dark');
        key('ArrowUp');
        key('ArrowUp');
        expect(document.activeElement.dataset.preset).toBe('christmas');
    });
});
