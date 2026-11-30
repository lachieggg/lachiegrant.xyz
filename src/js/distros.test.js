const fs = require('fs');
const path = require('path');
const { DISTROS, logoFor } = require('./distros');

describe('distro logos', () => {
    test('it starts on the page logo (Debian), then goes Gentoo, Arch, Ubuntu, Mint, Fedora...', () => {
        expect(logoFor(0)).toBeNull();
        expect([1, 2, 3, 4, 5].map((w) => logoFor(w).alt)).toEqual([
            'Gentoo logo', 'Arch Linux logo', 'Ubuntu logo', 'Linux Mint logo', 'Fedora logo',
        ]);
    });

    test('after the last one it loops back to Debian', () => {
        expect(DISTROS).toHaveLength(5); // Debian to Fedora, and that's all
        expect(logoFor(DISTROS.length).alt).toBe('Fedora logo');
        expect(logoFor(DISTROS.length + 1)).toBeNull();
        expect(logoFor(DISTROS.length + 2).alt).toBe('Gentoo logo');
    });

    test('every logo is a small SVG that exists, with its licence noted', () => {
        DISTROS.forEach(([slug]) => {
            const file = path.join(__dirname, '../../public/images/distros', slug + '.svg');
            const svg = fs.readFileSync(file, 'utf8');
            expect(svg.length).toBeLessThan(3000);
            expect(svg).toMatch(/fill="#[0-9A-F]{6}"/);
            expect(svg).toContain('License:');
        });
    });
});
