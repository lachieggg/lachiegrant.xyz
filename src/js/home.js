const URL = 'images/',
    BLOG_ID = 'blog-img',
    BOOK_ID = 'book-img',
    IMAGES = process.env.PICTURES ? process.env.PICTURES.split(',') : [];

function getRandomImage() {
    if (!IMAGES.length) return '';
    return IMAGES[Math.floor(Math.random() * IMAGES.length)].trim();
}

function setPicture(id, name) {
    try {
        const image = document.getElementById(id);
        if (image) image.src = URL + name;
    } catch (err) {
        console.warn('Could not set image for id:', id);
    }
}

function setRandomImage(id) {
    setPicture(id, getRandomImage());
}

// The home page's hero image (#home-img) is now picked server-side (see
// homeImage() in src/handlers.go) and rendered directly into the initial
// HTML response, so it starts downloading immediately instead of behind a
// placeholder (images/sample.png) that got swapped out once this bundle
// loaded - that gap was visible as a blank placeholder flash on a cold
// cache/hard refresh. Re-randomizing it here would either bring that flash
// back or, on a warm cache, flicker to a different photo right after the
// page has already painted. blog-img/book-img (bookmarks.html) don't have
// that server-side treatment yet, so they're still picked client-side.
// PICTURES is optional (a fresh clone has none): with no images, leave
// those placeholders alone rather than logging an error on every page.
if (IMAGES.length > 0) {
    setRandomImage(BLOG_ID);
    setRandomImage(BOOK_ID);
}

const { applyScene } = require('./bgthemes');
const { initPill } = require('./pill');
const { initEggs } = require('./eggs');

const THEME_KEY = 'theme';

// Presets that sit on the dark page colours (light text); the rest use the
// light ones.
const DARK_CHROME = ['dark', 'matrix', 'retro90s', 'xp', 'ubuntu', 'donut', 'christmas'];

// Presets drawn by bgthemes.js (everything except the plain colour ones).
const SCENE_PRESETS = ['matrix', 'y2k', 'retro90s', 'xp', 'ubuntu', 'donut', 'christmas'];

const PRESET_NAMES = {
    light: 'Blue',
    dark: 'Black',
    matrix: 'Matrix',
    y2k: 'Y2K',
    retro90s: 'Retro 90s',
    xp: 'Windows XP',
    ubuntu: 'Hardy Heron',
    donut: 'Donut',
    christmas: 'Christmas',
};

// availablePresets is the picker's list, in order: the two plain ones (the
// day and night defaults) first, then the scenes. Add a preset here, to the
// lists above, to SWATCHES, to SCENES in bgthemes.js and to header.html's
// known list.
function availablePresets() {
    return ['light', 'dark', 'y2k', 'donut', 'matrix', 'retro90s', 'xp', 'ubuntu', 'christmas'];
}

// A colour swatch beside each theme in the picker.
const SWATCHES = {
    light: 'lightblue',
    dark: '#0a1210',
    y2k: 'radial-gradient(circle at 35% 35%, #fff, #64b9ee 60%)',
    donut: 'radial-gradient(circle, #07070a 28%, #b58cff 32%, #6b4bd6 60%, #07070a 64%)',
    matrix: 'linear-gradient(#030803, #1d7a2e)',
    retro90s: '#008080',
    xp: 'linear-gradient(#4c8eea 50%, #4ea43a 50%)',
    ubuntu: 'linear-gradient(135deg, #6c3315, #dfae4c)',
    christmas: 'linear-gradient(#0e2a4f 60%, #f4f8ff 60%)',
};

// currentPreset prefers the visitor's pick for this visit (sessionStorage,
// which header.html clears on a refresh). With nothing stored (or a value
// that is no longer a preset) it is the server's DEFAULT_THEME
// (window.__DEFAULT_THEME__, set by header.html), or the floating bubbles.
function currentPreset() {
    const presets = availablePresets();
    try {
        const stored = sessionStorage.getItem(THEME_KEY);
        if (stored && presets.includes(stored)) return stored;
    } catch (err) {}
    const fallback = typeof window !== 'undefined' ? window.__DEFAULT_THEME__ : null;
    return presets.includes(fallback) ? fallback : 'light';
}

// applyPreset sets the page colours and the preset attribute (which the CSS
// uses for wallpapers) and mounts the preset's scene, if it has one.
function applyPreset(preset) {
    if (DARK_CHROME.includes(preset)) {
        document.documentElement.setAttribute('data-theme', 'dark');
    } else {
        document.documentElement.removeAttribute('data-theme');
    }
    document.documentElement.setAttribute('data-theme-preset', preset);
    applyScene(preset);
    return preset;
}

function storePreset(preset) {
    try {
        sessionStorage.setItem(THEME_KEY, preset);
    } catch (err) {
        console.warn('Could not save theme preference:', err);
    }
}

// nextPreset steps to the theme after the current one, wrapping round: what
// the button does on a phone, where a pop-up list doesn't fit well.
function nextPreset() {
    const presets = availablePresets();
    return pickPreset(presets[(presets.indexOf(currentPreset()) + 1) % presets.length]);
}

// PHONE matches the same breakpoint the CSS uses to shrink the button.
const PHONE = '(max-width: 575.98px)';
function onPhone() {
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(PHONE).matches;
}

// pickPreset applies a preset and keeps it for this visit (until a refresh).
function pickPreset(preset) {
    if (!availablePresets().includes(preset)) return currentPreset();
    const applied = applyPreset(preset);
    storePreset(applied);
    return applied;
}

// initThemeToggle wires the "Theme" button (present on every page - see
// header.html) to a pop-up picker listing every theme; on a phone it steps
// to the next theme instead, like a playlist. The initial preset's
// page colours are already applied before this file runs by header.html's
// blocking inline script, so this mounts the preset's scene (matrix rain,
// retro desktops) and then handles picking.
function initThemeToggle() {
    const preset = currentPreset();
    if (SCENE_PRESETS.includes(preset)) applyScene(preset);

    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    // just the palette, in a small pill; the aria-label (see render) names it
    btn.innerHTML = '<span aria-hidden="true">🎨</span>';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'theme-menu');

    const menu = document.createElement('div');
    menu.id = 'theme-menu';
    menu.className = 'theme-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Themes');
    menu.hidden = true;
    availablePresets().forEach(function (p) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'theme-menu__item';
        item.setAttribute('role', 'menuitemradio');
        item.dataset.preset = p;
        item.innerHTML = '<span class="theme-menu__swatch" aria-hidden="true"></span><span class="theme-menu__name"></span>' +
            '<span class="theme-menu__tick" aria-hidden="true">✓</span>';
        item.querySelector('.theme-menu__swatch').style.background = SWATCHES[p];
        item.querySelector('.theme-menu__name').textContent = PRESET_NAMES[p];
        menu.appendChild(item);
    });
    document.body.appendChild(menu);
    const items = function () {
        return Array.prototype.slice.call(menu.querySelectorAll('.theme-menu__item'));
    };

    function render() {
        const current = currentPreset();
        document.documentElement.setAttribute('data-theme-preset', current);
        if (onPhone()) {
            const presets = availablePresets();
            const next = presets[(presets.indexOf(current) + 1) % presets.length];
            btn.removeAttribute('aria-haspopup');
            btn.setAttribute('title', 'Theme: ' + PRESET_NAMES[current] + ' (next: ' + PRESET_NAMES[next] + ')');
            btn.setAttribute('aria-label', 'Theme: ' + PRESET_NAMES[current] + '. Switch to ' + PRESET_NAMES[next]);
        } else {
            btn.setAttribute('aria-haspopup', 'menu');
            btn.setAttribute('title', 'Theme: ' + PRESET_NAMES[current]);
            btn.setAttribute('aria-label', 'Theme: ' + PRESET_NAMES[current] + '. Choose a theme');
        }
        items().forEach(function (item) {
            item.setAttribute('aria-checked', String(item.dataset.preset === current));
        });
    }

    function open() {
        render();
        menu.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        const checked = menu.querySelector('[aria-checked="true"]') || items()[0];
        checked.focus();
    }

    function close(refocus) {
        if (menu.hidden) return;
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        if (refocus) btn.focus();
    }

    btn.addEventListener('click', function () {
        if (onPhone()) {
            // a phone: no pop-up, just the next theme
            close(false);
            nextPreset();
            render();
            btn.blur();
        } else if (menu.hidden) {
            open();
        } else {
            close(false);
        }
    });
    // turning a phone or resizing a window can cross the breakpoint
    if (window.matchMedia) {
        const mq = window.matchMedia(PHONE);
        const onChange = function () {
            close(false);
            render();
        };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else if (mq.addListener) mq.addListener(onChange);
    }
    menu.addEventListener('click', function (e) {
        const item = e.target.closest && e.target.closest('.theme-menu__item');
        if (!item) return;
        pickPreset(item.dataset.preset);
        render();
        close(false);
        btn.blur();
    });
    menu.addEventListener('keydown', function (e) {
        const list = items();
        const at = list.indexOf(document.activeElement);
        if (e.key === 'Escape') {
            e.preventDefault();
            close(true);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            list[(at + step + list.length) % list.length].focus();
        } else if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault();
            list[e.key === 'Home' ? 0 : list.length - 1].focus();
        } else if (e.key === 'Tab') {
            close(false);
        }
    });
    // a tap or click anywhere else closes it
    document.addEventListener('pointerdown', function (e) {
        if (menu.hidden || menu.contains(e.target) || btn.contains(e.target)) return;
        close(false);
    });

    render();
}

if (typeof document !== 'undefined') {
    initThemeToggle();
    initEggs({ pill: initPill() });
}

module.exports = {
    getRandomImage,
    setPicture,
    setRandomImage,
    URL,
    IMAGES,
    THEME_KEY,
    PRESET_NAMES,
    availablePresets,
    currentPreset,
    applyPreset,
    storePreset,
    pickPreset,
    nextPreset,
    initThemeToggle,
    SWATCHES,
};
