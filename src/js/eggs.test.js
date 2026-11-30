/**
 * @jest-environment jsdom
 */

const { initEggs, seasonFor, EGG_VARIANTS, EGG_COLOURWAYS, eggSvg } = require('./eggs');

const day = (y, m, d) => new Date(y, m - 1, d);

describe('which egg, and when', () => {
    test('a plain egg most of the year', () => {
        expect(seasonFor(day(2026, 3, 20), '')).toBeNull();
        expect(seasonFor(day(2026, 11, 9), '')).toBeNull();
        expect(seasonFor(day(2026, 10, 14), '')).toBeNull();
    });

    test('the pumpkin runs 15 Oct to 1 Nov', () => {
        expect(seasonFor(day(2026, 10, 15), '')).toBe('halloween');
        expect(seasonFor(day(2026, 10, 31), '')).toBe('halloween');
        expect(seasonFor(day(2026, 11, 1), '')).toBe('halloween');
        expect(seasonFor(day(2026, 11, 2), '')).toBeNull();
    });

    test('the tree runs 1 December to 31 December, every year', () => {
        expect(seasonFor(day(2026, 11, 30), '')).toBeNull();
        expect(seasonFor(day(2026, 12, 1), '')).toBe('christmas');
        expect(seasonFor(day(2026, 12, 31), '')).toBe('christmas');
        expect(seasonFor(day(2027, 1, 1), '')).toBeNull();
        expect(seasonFor(day(2031, 12, 12), '')).toBe('christmas');
    });

    test('?season= overrides the date', () => {
        expect(seasonFor(day(2026, 6, 1), '?season=christmas')).toBe('christmas');
        expect(seasonFor(day(2026, 6, 1), '?season=halloween')).toBe('halloween');
        expect(seasonFor(day(2026, 12, 25), '?season=egg')).toBeNull();
        expect(seasonFor(day(2026, 6, 1), '?season=bogus')).toBeNull();
    });
});

describe('the egg', () => {
    function load(search) {
        window.history.pushState({}, '', '/' + search);
    }
    let pill;

    beforeEach(() => {
        document.body.innerHTML = '';
        load('?season=egg');
        let live = false;
        pill = { toggle: jest.fn(() => (live = !live)), live: () => live };
    });

    test('a plain egg is a foil-wrapped SVG egg in one of several colourways', () => {
        const egg = initEggs({ pill });
        expect(egg.querySelector('svg')).not.toBeNull();
        expect(egg.querySelector('feTurbulence')).not.toBeNull(); // the crinkled-foil texture
        expect(EGG_VARIANTS.length).toBeGreaterThanOrEqual(6);
        expect(EGG_VARIANTS.some((v) => egg.classList.contains('egg--' + v))).toBe(true);
        expect(egg.getAttribute('aria-pressed')).toBe('false'); // the pill starts frozen
        expect(egg.classList.contains('is-off')).toBe(true);
    });

    test('the egg frees and freezes the pill', () => {
        const egg = initEggs({ pill });
        egg.click();
        expect(pill.toggle).toHaveBeenCalledTimes(1);
        expect(egg.getAttribute('aria-pressed')).toBe('true');
        expect(egg.classList.contains('is-off')).toBe(false);
        egg.click();
        expect(egg.getAttribute('aria-pressed')).toBe('false');
        expect(egg.classList.contains('is-off')).toBe(true);
    });

    test('no egg where the pill has no physics (touch screens)', () => {
        expect(initEggs({ pill: undefined })).toBeNull();
        expect(document.querySelector('.egg')).toBeNull();
    });

    test('at Halloween it is a pumpkin and does the same job, with no themed mode', () => {
        load('?season=halloween');
        const egg = initEggs({ pill });
        expect(egg.classList.contains('egg--halloween')).toBe(true);
        egg.click();
        expect(pill.toggle).toHaveBeenCalledTimes(1);
        expect(document.documentElement.hasAttribute('data-egg')).toBe(false);
        expect(document.querySelector('.hw-bat')).toBeNull();
        expect(document.querySelector('.season-snow')).toBeNull();
    });

    test('in December it is a snowing tree, and clicking it does not start any snow', () => {
        load('?season=christmas');
        const egg = initEggs({ pill });
        expect(egg.classList.contains('egg--christmas')).toBe(true);
        expect(egg.querySelector('.egg-flake')).not.toBeNull();
        egg.click();
        expect(pill.toggle).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.season-snow')).toBeNull(); // the theme does that, not the egg
    });

    test('every colourway renders, and each has three tones', () => {
        EGG_VARIANTS.forEach((v) => {
            expect(EGG_COLOURWAYS[v]).toHaveLength(3);
            expect(eggSvg(v, 5)).toContain('stop-color="' + EGG_COLOURWAYS[v][1] + '"');
        });
    });

    test('over many loads the colourway varies', () => {
        const seen = new Set();
        for (let i = 0; i < 80; i++) {
            document.body.innerHTML = '';
            const egg = initEggs({ pill });
            EGG_VARIANTS.forEach((v) => egg.classList.contains('egg--' + v) && seen.add(v));
        }
        expect(seen.size).toBeGreaterThan(3);
    });
});
