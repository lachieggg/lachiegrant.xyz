// The easter egg in the top-left corner of the page. It freezes and frees the
// "Hosted from my VPS" pill (see pill.js). Most of the year it is a foil-wrapped
// egg in one of several colours; around Halloween it is a pumpkin and in
// December a snowing Christmas tree. The seasonal ones are only new artwork:
// they do the same job.
//
// Add ?season=halloween, ?season=christmas or ?season=egg to any URL to see one
// out of season.

const SEASON_PARAM = 'season';
// Colourways for the foil-wrapped egg: each shifts between two or three tones,
// the way chocolate egg foil does. One is picked at random on every page load.
const EGG_COLOURWAYS = {
    sky: ['#8be8ff', '#1fa9e8', '#0a68c0'],
    turquoise: ['#74f2e2', '#1fc7c9', '#1b86bd'],
    pink: ['#ffb8dc', '#ea72b8', '#7c8ee2'],
    rose: ['#ffd2b4', '#e88ba8', '#b46ac9'],
    gold: ['#fff1a6', '#eab920', '#3fb1b9'],
    amber: ['#ffe680', '#f2a424', '#c4691c'],
    green: ['#dff26e', '#5ecb6c', '#18a07c'],
    lilac: ['#e6c2ff', '#a86ee2', '#5c6ce2'],
};
const EGG_VARIANTS = Object.keys(EGG_COLOURWAYS);

// seasonFor picks which egg to show. Halloween runs 15 Oct to 1 Nov and
// Christmas runs from 1 December to 31 December. A valid ?season= in the URL
// wins.
function seasonFor(date, search) {
    const q = new URLSearchParams(search || '').get(SEASON_PARAM);
    if (q === 'halloween' || q === 'christmas') return q;
    if (q === 'egg') return null;
    const month = date.getMonth() + 1;
    const day = date.getDate();
    if ((month === 10 && day >= 15) || (month === 11 && day === 1)) return 'halloween';
    if (month === 12) return 'christmas';
    return null;
}

// ---- the artwork --------------------------------------------------------

const EGG_PATH = 'M16 2C8 2 3 16 3 25c0 8 6 13 13 13s13-5 13-13C29 16 24 2 16 2z';

// eggSvg draws a foil-wrapped egg. The crinkled-foil look is an SVG lighting
// filter over fractal noise (a bump map lit from the top left, plus glints),
// clipped to the egg; seed changes the crinkles.
function eggSvg(variant, seed) {
    const stops = EGG_COLOURWAYS[variant] || EGG_COLOURWAYS.gold;
    return '<svg viewBox="0 0 32 40" width="28" height="35" aria-hidden="true">' +
        '<defs><linearGradient id="egg-g" x1="0.15" y1="0" x2="0.85" y2="1">' +
        '<stop offset="0" stop-color="' + stops[0] + '"/><stop offset="0.5" stop-color="' + stops[1] + '"/>' +
        '<stop offset="1" stop-color="' + stops[2] + '"/></linearGradient>' +
        '<filter id="egg-foil" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
        '<feTurbulence type="fractalNoise" baseFrequency="0.11 0.09" numOctaves="3" seed="' + (seed || 7) + '" result="noise"/>' +
        '<feDiffuseLighting in="noise" lighting-color="#fff" surfaceScale="2.4" diffuseConstant="1.7" result="diff">' +
        '<feDistantLight azimuth="225" elevation="52"/></feDiffuseLighting>' +
        '<feSpecularLighting in="noise" lighting-color="#fff" surfaceScale="3" specularConstant="1.1" specularExponent="20" result="spec">' +
        '<feDistantLight azimuth="225" elevation="48"/></feSpecularLighting>' +
        '<feBlend in="SourceGraphic" in2="diff" mode="multiply" result="shaded"/>' +
        '<feComposite in="shaded" in2="spec" operator="arithmetic" k1="0" k2="1" k3="0.55" k4="0" result="lit"/>' +
        '<feComposite in="lit" in2="SourceGraphic" operator="in"/></filter></defs>' +
        '<path d="' + EGG_PATH + '" fill="url(#egg-g)" filter="url(#egg-foil)"/>' +
        '<path d="M9 15c1-4.5 3-7.5 5.5-9" stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".55"/>' +
        '<path d="' + EGG_PATH + '" fill="none" stroke="rgba(0,0,0,.28)" stroke-width=".7"/></svg>';
}

function pumpkinSvg() {
    return '<svg viewBox="0 0 40 36" width="30" height="27" aria-hidden="true">' +
        '<path d="M19 6c-1-3 0-5 3-6" stroke="#4d7c0f" stroke-width="3" stroke-linecap="round" fill="none"/>' +
        '<ellipse cx="12" cy="21" rx="10" ry="13" fill="#ea580c"/><ellipse cx="28" cy="21" rx="10" ry="13" fill="#ea580c"/>' +
        '<ellipse cx="20" cy="21" rx="11" ry="14" fill="#f97316"/>' +
        '<path d="M20 8v26M13 10c-3 6-3 16 0 22M27 10c3 6 3 16 0 22" stroke="#c2410c" stroke-width="1.2" fill="none" opacity=".7"/>' +
        '<path d="M12 17l4 6-7 0zM28 17l4 6-7 0z" fill="#2a0f00"/>' +
        '<path d="M11 28l3-3 3 3 3-3 3 3 3-3 3 3-2 3H13z" fill="#2a0f00"/>' +
        '<path d="M13 19l2 3h-4zM27 19l2 3h-4z" fill="#fde047" opacity=".9"/></svg>';
}

function treeSvg() {
    let snow = '';
    [[4, 0], [11, 1.3], [18, 0.6], [25, 1.9], [31, 0.9], [8, 2.4], [22, 2.9]].forEach(function (f) {
        snow += '<circle class="egg-flake" cx="' + f[0] + '" cy="0" r="1.1" fill="#fff" style="animation-delay:' + f[1] + 's"/>';
    });
    return '<svg viewBox="0 0 36 44" width="26" height="32" aria-hidden="true">' +
        '<rect x="15" y="36" width="6" height="7" rx="1" fill="#7c4a1e"/>' +
        '<path d="M18 9l9 11h-5l8 10h-6l7 8H5l7-8H6l8-10H9z" fill="#15803d"/>' +
        '<path d="M18 9l9 11h-5l8 10h-6l7 8H18z" fill="#166534" opacity=".55"/>' +
        '<path d="M18 1l1.8 3.7 4 .6-2.9 2.8.7 4L18 10.2 14.4 12l.7-4-2.9-2.8 4-.6z" fill="#facc15"/>' +
        '<circle cx="14" cy="22" r="1.7" fill="#ef4444"/><circle cx="22" cy="19" r="1.5" fill="#facc15"/>' +
        '<circle cx="18" cy="29" r="1.8" fill="#60a5fa"/><circle cx="10" cy="34" r="1.6" fill="#facc15"/>' +
        '<circle cx="26" cy="35" r="1.6" fill="#ef4444"/>' + snow + '</svg>';
}

// initEggs puts the egg on the page. pill is the controller from initPill (or
// null where the pill has no physics, e.g. touch screens), and restore redraws
// the chosen theme once a themed mode ends.
function initEggs(options) {
    if (typeof document === 'undefined') return null;
    const pill = options && options.pill;
    // Every egg only does something where the pill can move (not touch screens).
    if (!pill) return null;
    const season = seasonFor(new Date(), window.location.search);

    const variant = EGG_VARIANTS[Math.floor(Math.random() * EGG_VARIANTS.length)];
    const egg = document.createElement('button');
    egg.type = 'button';
    egg.className = 'egg egg--' + (season || variant);
    egg.setAttribute('aria-label', 'Toggle the bouncy pill');

    if (season === 'halloween') {
        egg.innerHTML = pumpkinSvg();
    } else if (season === 'christmas') {
        egg.innerHTML = treeSvg();
    } else {
        egg.innerHTML = eggSvg(variant, 1 + Math.floor(Math.random() * 60));
    }
    document.body.appendChild(egg);

    function show(live) {
        egg.setAttribute('aria-pressed', String(live));
        egg.classList.toggle('is-off', !live);
        egg.title = live ? 'psst... freeze the pill' : 'psst... set the pill loose';
    }
    // The pill starts frozen; the egg sets it loose.
    show(pill.live ? pill.live() : false);
    egg.addEventListener('click', function () {
        show(pill.toggle());
        egg.blur(); // a click shouldn't leave it focused: the next key press would draw a focus box round it
    });
    return egg;
}

module.exports = { initEggs, seasonFor, eggSvg, pumpkinSvg, treeSvg, EGG_VARIANTS, EGG_COLOURWAYS };
