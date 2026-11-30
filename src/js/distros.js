// The logos the "hosted from" pill wears in the elusive game (see pill.js): it
// starts as Debian, and every catch swaps in the next one (Gentoo, Arch,
// Ubuntu, Linux Mint, Fedora), then back to Debian. The SVGs in public/images/distros/ come from Simple Icons
// (simpleicons.org, CC0 as a collection); each logo stays its owner's
// trademark under its own licence or brand guidelines, noted in each file's
// <desc>. They are only fetched once someone is playing.
const DISTROS = [
    ['gentoo', 'Gentoo'],
    ['archlinux', 'Arch Linux'],
    ['ubuntu', 'Ubuntu'],
    ['linuxmint', 'Linux Mint'],
    ['fedora', 'Fedora'],
];

// logoFor returns the logo after this many catches: null for the page's own
// (Debian) logo, else {src, alt}.
function logoFor(wins) {
    const i = wins % (DISTROS.length + 1);
    if (i === 0) return null;
    const [slug, name] = DISTROS[i - 1];
    return { src: '/images/distros/' + slug + '.svg', alt: name + ' logo' };
}

module.exports = { DISTROS, logoFor };
