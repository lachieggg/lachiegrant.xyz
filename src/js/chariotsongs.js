// More songs for the pill game's ⏭ button: the synthesised theme songs from the
// Hamster Chariot game at /hamster, ported as they are. Each is a small spec (a
// seed, a scale, a chord progression and rhythm patterns) that compose() turns
// into an 8-bar tune; the seed makes it the same tune every time.

const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    phrygianDom: [0, 1, 4, 5, 7, 8, 10],
    pentatonic: [0, 2, 4, 7, 9],
    insen: [0, 1, 5, 7, 10],
};

const SONGS = [
    { name: 'Bright', seed: 7, bpm: 120, root: 57, scale: SCALES.major, prog: [0, 4, 5, 3],
        lead: { wave: 'triangle', oct: 1, rhythm: 'x.x.x.xxx.x..x.x', density: 0.85, len: 2, vol: 0.075 },
        arp: { wave: 'square', oct: 0, every: 2, vol: 0.014, cutoff: 1500 },
        bass: { wave: 'sawtooth', pattern: 'x..xx..xx..xx..x', cutoff: 520, vol: 0.085 },
        pad: { wave: 'sine', oct: 0, vol: 0.014 },
        drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', vol: 0.08 } },
    { name: 'Matrix', seed: 11, bpm: 112, root: 45, scale: SCALES.minor, prog: [0, 5, 3, 4],
        lead: { wave: 'sawtooth', oct: 1, rhythm: 'x.x.x..xx.x.x...', density: 0.75, cutoff: 1600, vol: 0.05 },
        arp: { wave: 'square', oct: 1, every: 1, vol: 0.018, cutoff: 1200 },
        bass: { wave: 'sawtooth', pattern: 'x...x...x...x.x.', cutoff: 500 },
        drums: { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.', vol: 0.1 } },
    { name: 'Desert', seed: 21, bpm: 92, root: 50, scale: SCALES.phrygianDom, prog: [0, 1, 0, 6],
        lead: { wave: 'triangle', oct: 1, rhythm: 'x..x..x.x.x..x..', density: 0.85, len: 3, vol: 0.08 },
        bass: { wave: 'triangle', pattern: 'x.....x.x.......', vol: 0.11 }, pad: { wave: 'sine', oct: 0, vol: 0.015 },
        drums: { k: 'x.....x...x.....', s: '....x.......x.x.', vol: 0.09 } },
    { name: 'Medieval', seed: 31, bpm: 100, root: 50, scale: SCALES.dorian, prog: [0, 6, 3, 4], steps: 12,
        lead: { wave: 'sine', oct: 1, rhythm: 'x...x.x.x...', density: 0.9, len: 3, attack: 0.04, vol: 0.08 },
        arp: { wave: 'triangle', oct: 0, every: 2, vol: 0.03 },
        bass: { wave: 'triangle', pattern: 'x...........', len: 6, vol: 0.1 },
        drums: { k: 'x...........', s: '....x...x...', vol: 0.05 } },
    { name: 'Adventure', seed: 41, bpm: 116, root: 55, scale: SCALES.pentatonic, prog: [0, 2, 3, 0],
        lead: { wave: 'sine', oct: 1, rhythm: 'x.xx.x.xx.x.x...', density: 0.85, attack: 0.02, vol: 0.08 },
        arp: { wave: 'triangle', oct: 0, every: 2, vol: 0.025 },
        bass: { wave: 'triangle', pattern: 'x.......x.......', len: 4 },
        drums: { k: 'x.......x.......', h: '....x.......x...', vol: 0.07 } },
    { name: 'Empire', seed: 51, bpm: 104, root: 48, scale: SCALES.mixolydian, prog: [0, 6, 3, 0],
        lead: { wave: 'sawtooth', oct: 1, rhythm: 'x...x.x.x...x.x.', density: 0.9, len: 3, cutoff: 1300, attack: 0.03, vol: 0.06 },
        bass: { wave: 'sawtooth', pattern: 'x...x...x...x...', cutoff: 450 },
        pad: { wave: 'sawtooth', oct: 0, vol: 0.012, cutoff: 900 },
        drums: { k: 'x..x..x.x..x..x.', s: '....x.......x...', vol: 0.09 } },
    { name: 'Sci-fi city', seed: 61, bpm: 118, root: 40, scale: SCALES.minor, prog: [0, 5, 2, 6],
        lead: { wave: 'square', oct: 2, rhythm: 'x..x..x...x.x...', density: 0.85, len: 3, cutoff: 2200, vol: 0.045 },
        arp: { wave: 'sawtooth', oct: 1, every: 1, vol: 0.02, cutoff: 1800 },
        bass: { wave: 'sawtooth', pattern: 'x.x.x.x.x.x.x.x.', cutoff: 600, vol: 0.08 },
        drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', vol: 0.1 } },
    { name: 'Zen garden', seed: 71, bpm: 66, root: 57, scale: SCALES.insen, prog: [0, 3, 1, 0],
        lead: { wave: 'triangle', oct: 0, rhythm: 'x.....x...x.....', density: 0.7, len: 6, vol: 0.09 },
        pad: { wave: 'sine', oct: -1, vol: 0.02 } },
    { name: 'Lounge', seed: 81, bpm: 92, root: 53, scale: SCALES.major, prog: [1, 4, 0, 5], seventh: true, swing: 0.6,
        lead: { wave: 'sine', oct: 1, rhythm: 'x.x..x.xx..x.x..', density: 0.8, len: 3, vol: 0.07 },
        bass: { wave: 'triangle', pattern: 'x...x...x...x...', walk: true, len: 3, vol: 0.1 },
        pad: { wave: 'sine', oct: 0, vol: 0.012 },
        drums: { k: 'x.......x.......', h: 'x.xxx.xxx.xxx.xx', vol: 0.05 } },
    { name: 'Retro 90s', seed: 91, bpm: 140, root: 60, scale: SCALES.major, prog: [0, 5, 3, 4],
        lead: { wave: 'square', oct: 0, rhythm: 'x.x.xx.xx.x.x.x.', density: 0.9, vol: 0.05 },
        arp: { wave: 'square', oct: -1, every: 1, vol: 0.015 },
        bass: { wave: 'triangle', pattern: 'x.x.x.x.x.x.x.x.', vol: 0.1 },
        drums: { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.', vol: 0.08 } },
    { name: 'Y2K', seed: 101, bpm: 124, root: 62, scale: SCALES.major, prog: [0, 4, 5, 3],
        lead: { wave: 'triangle', oct: 0, rhythm: 'x.xx..x.x.xx..x.', density: 0.85, vol: 0.07 },
        bass: { wave: 'sine', pattern: 'x..x..x.x..x..x.', vol: 0.12 }, pad: { wave: 'sine', oct: 0, vol: 0.016 },
        drums: { k: 'x...x...x...x...', s: '....x.......x...', h: '.xx..xx..xx..xx.', vol: 0.08 } },
    { name: 'Green hills', seed: 111, bpm: 96, root: 55, scale: SCALES.major, prog: [0, 3, 5, 4],
        lead: { wave: 'sine', oct: 1, rhythm: 'x...x.x...x.x...', density: 0.8, len: 4, attack: 0.03, vol: 0.07 },
        pad: { wave: 'triangle', oct: 0, vol: 0.02 },
        bass: { wave: 'sine', pattern: 'x.......x.......', len: 6, vol: 0.12 },
        drums: { k: 'x.......x.......', h: '....x.......x...', vol: 0.05 } },
];

// seeded randomness, so each spec composes the same tune every time
function rng(seed) {
    return function () {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// compose turns a spec into an 8-bar song: a 4-bar phrase, then the phrase
// again with a new ending.
function compose(spec) {
    const r = rng(spec.seed);
    const sc = spec.scale;
    const n = sc.length;
    const steps = spec.steps || 16;
    const note = (deg, oct) => spec.root + 12 * ((oct || 0) + Math.floor(deg / n)) + sc[((deg % n) + n) % n];
    const chordDegs = (d) => (spec.seventh ? [d, d + 2, d + 4, d + 6] : n >= 7 ? [d, d + 2, d + 4] : [d, d + 1, d + 2]);
    const bars = spec.prog.concat(spec.prog);
    let deg = spec.prog[0] + n;
    const phrase = spec.prog.map((ch) =>
        Array.from({ length: steps }, (_, i) => {
            if (spec.lead.rhythm[i % spec.lead.rhythm.length] !== 'x' || r() > spec.lead.density) return null;
            if (i % 4 === 0) {
                const tones = chordDegs(ch).map((d) => d + n);
                deg = tones.reduce((a, c) => (Math.abs(c - deg) < Math.abs(a - deg) ? c : a));
            } else {
                deg += r() < 0.5 ? (r() < 0.5 ? -1 : 1) : r() < 0.5 ? -2 : 2;
            }
            deg = Math.max(n - 2, Math.min(3 * n, deg));
            return note(deg, spec.lead.oct);
        })
    );
    const ending = phrase[3].map((m) => m && (r() < 0.5 ? m + sc[1 % n] - sc[0] : m));
    const melody = phrase.concat([phrase[0], phrase[1], phrase[2], ending]);
    return { bars, melody, note, chordDegs, steps, length: bars.length * steps };
}

// eventsAt lists what plays on one step of a composed song: notes as
// {wave, midi, len (in steps), vol, attack, cutoff} and drum hits as {hit, vol}.
function eventsAt(spec, c, step) {
    step %= c.length;
    const bar = Math.floor(step / c.steps);
    const i = step % c.steps;
    const ch = c.bars[bar];
    const L = spec.lead;
    const B = spec.bass;
    const A = spec.arp;
    const P = spec.pad;
    const D = spec.drums || {};
    const out = [];
    const m = c.melody[bar][i];
    if (m) out.push({ wave: L.wave, midi: m, len: L.len || 2, vol: L.vol || 0.07, attack: L.attack || 0.01, cutoff: L.cutoff || 0 });
    if (B && B.pattern[i % B.pattern.length] === 'x') {
        const tones = c.chordDegs(ch);
        const bd = B.walk ? tones[Math.floor(i / 4) % tones.length] : ch;
        out.push({ wave: B.wave, midi: c.note(bd, -1), len: B.len || 2, vol: B.vol || 0.09, attack: 0.01, cutoff: B.cutoff || 0 });
    }
    if (A && i % (A.every || 1) === 0) {
        const tones = c.chordDegs(ch);
        out.push({ wave: A.wave, midi: c.note(tones[(i / (A.every || 1)) % tones.length], A.oct || 0), len: 1.5, vol: A.vol || 0.03, attack: 0.01, cutoff: A.cutoff || 0 });
    }
    if (P && i === 0) {
        c.chordDegs(ch).forEach((d) => {
            out.push({ wave: P.wave, midi: c.note(d, P.oct || 0), len: c.steps * 0.98, vol: P.vol || 0.02, attack: 0.3, cutoff: P.cutoff || 2000 });
        });
    }
    ['k', 's', 'h'].forEach((k) => {
        if (D[k] && D[k][i % D[k].length] === 'x') out.push({ hit: k, vol: D.vol || 0.12 });
    });
    return out;
}

module.exports = { SONGS, SCALES, compose, eventsAt };
