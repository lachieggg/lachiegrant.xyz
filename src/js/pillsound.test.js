/**
 * @jest-environment jsdom
 */

const {
    createSound, createSoundButton, notesAt, midiToFreq, thirdBelow, LEAD, SECTIONS, PHRASE, STEPS, BPM, MUTE_KEY, TRACKS,
} = require('./pillsound');
const { SONGS, compose, eventsAt } = require('./chariotsongs');

const parts = (step) => notesAt(step).map((n) => n.part);
const leadAt = (section) =>
    LEAD.map(([s]) => notesAt(section * PHRASE + s).find((n) => n.part === 'lead' || n.part === 'bell')).map((n) => n && n.note);

describe('the song', () => {
    test('A4 is 440Hz and an octave doubles it', () => {
        expect(midiToFreq(69)).toBeCloseTo(440);
        expect(midiToFreq(81)).toBeCloseTo(880);
    });

    test('the melody fits its four bars and stays in a sensible range', () => {
        LEAD.forEach(([step, note, len]) => {
            expect(step + len).toBeLessThanOrEqual(PHRASE);
            expect(note).toBeGreaterThanOrEqual(60);
            expect(note).toBeLessThanOrEqual(96);
        });
    });

    test('it runs 28 bars, close to a minute, before looping', () => {
        expect(STEPS).toBe(28 * 16);
        const seconds = (STEPS / 4) * (60 / BPM);
        expect(seconds).toBeGreaterThan(45);
        expect(parts(STEPS)).toEqual(parts(0)); // then it starts again
    });

    test('every section plays the same tune: none in the intro, the original in the themes', () => {
        expect(leadAt(0).every((n) => n === undefined)).toBe(true); // intro: drums and bass only
        expect(leadAt(1)).toEqual(LEAD.map((n) => n[1])); // the theme, as written
        expect(leadAt(3)).toEqual(LEAD.map((n) => n[1] + 12)); // breakdown: on bells, an octave up
        expect(leadAt(5)).toEqual(LEAD.map((n) => n[1] + 2)); // key change: up a whole step
    });

    test('after the key change it stays up, then a turnaround bar leads home', () => {
        // the last section is still up a whole step, apart from its final bar...
        const lastSection = leadAt(6);
        LEAD.forEach(([start, note], i) => {
            if (start < 48) expect(lastSection[i]).toBe(note + 2);
            else expect(lastSection[i]).toBeUndefined(); // ...where the melody rests
        });
        // ...and the bass plays G, the home key's V chord, which lands back on the intro's C
        const bass = notesAt(6 * PHRASE + 48).find((n) => n.part === 'bass');
        expect(bass.note % 12).toBe(7); // G
        expect(notesAt(0).find((n) => n.part === 'bass').note % 12).toBe(0); // C
    });

    test('the harmony stays in key, a third under the melody', () => {
        expect(thirdBelow(76)).toBe(72); // E -> C
        expect(thirdBelow(72)).toBe(69); // C -> A
        expect(thirdBelow(65)).toBe(62); // F -> D
        const harm = notesAt(2 * PHRASE).find((n) => n.part === 'harm');
        expect(harm.note).toBe(thirdBelow(LEAD[0][1]));
    });

    test('the breakdown drops the drums; the busy sections have 16th-note hats', () => {
        for (let s = 0; s < PHRASE; s++) {
            expect(parts(3 * PHRASE + s)).not.toContain('kick');
            expect(parts(3 * PHRASE + s)).not.toContain('snare');
        }
        expect(parts(2 * PHRASE + 1)).toContain('hat');
        expect(parts(1 * PHRASE + 1)).not.toContain('hat');
    });

    test('drummed bars keep a kick on the one and snares on two and four, apart from fills', () => {
        SECTIONS.forEach((sec, i) => {
            if (sec.drums === 'none') return;
            for (let bar = 0; bar < 3; bar++) {
                const at = (s) => parts(i * PHRASE + bar * 16 + s);
                expect(at(0)).toContain('kick');
                expect(at(4)).toContain('snare');
                expect(at(12)).toContain('snare');
            }
        });
        // a fill rolls the snare through the end of the intro's last bar
        [12, 13, 14, 15].forEach((s) => expect(parts(3 * 16 + s)).toContain('snare'));
    });
});

describe('the other songs', () => {
    test('there are 12, each composing the same 8-bar tune every time', () => {
        expect(SONGS).toHaveLength(12);
        SONGS.forEach((spec) => {
            const a = compose(spec);
            const b = compose(spec);
            expect(a.melody).toEqual(b.melody);
            expect(a.bars).toHaveLength(8);
            let notes = 0;
            for (let i = 0; i < a.length; i++) notes += eventsAt(spec, a, i).filter((e) => e.midi).length;
            expect(notes).toBeGreaterThan(20);
        });
    });

    test('the next-song button steps through them all and back to the start', () => {
        expect(TRACKS[0].name).toBe('Bright'); // it starts on the first of the other songs...
        expect(TRACKS[TRACKS.length - 1].name).toBe('Pill chase'); // ...and the game's own song is last
        expect(TRACKS).toHaveLength(13);
    });
});

// A stand-in for Web Audio that counts the notes and noise bursts started.
function fakeAudio() {
    const log = { notes: 0, noise: 0 };
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
    const node = () => ({ connect() {}, gain: param(), frequency: param(), delayTime: param(), type: '' });
    class Ctx {
        constructor() { this.currentTime = 0; this.sampleRate = 100; this.destination = {}; }
        createGain() { return node(); }
        createDelay() { return node(); }
        createBiquadFilter() { return node(); }
        createOscillator() { return Object.assign(node(), { start() { log.notes++; }, stop() {} }); }
        createBufferSource() { return Object.assign(node(), { start() { log.noise++; }, stop() {} }); }
        createBuffer() { return { getChannelData: () => new Float32Array(100) }; }
        resume() {}
        suspend() {}
    }
    return { Ctx, log };
}

describe('music and sound effects', () => {
    let audio;
    beforeEach(() => {
        jest.useFakeTimers();
        window.localStorage.clear();
        audio = fakeAudio();
        window.AudioContext = audio.Ctx;
    });
    afterEach(() => {
        delete window.AudioContext;
        jest.useRealTimers();
    });

    test('muting stops the music but the sound effects keep playing', () => {
        const sound = createSound();
        sound.start();
        jest.advanceTimersByTime(100);
        expect(audio.log.notes + audio.log.noise).toBeGreaterThan(0); // the song is playing
        sound.setMuted(true);
        const before = audio.log.notes + audio.log.noise;
        jest.advanceTimersByTime(2000);
        expect(audio.log.notes + audio.log.noise).toBe(before); // no more music...
        sound.sfx.crumble();
        sound.sfx.zoom();
        expect(audio.log.notes).toBeGreaterThan(before); // ...but the effects still sound
    });

    test('next song moves on, and turns the music back on if it was off', () => {
        const sound = createSound();
        sound.start();
        sound.setMuted(true);
        expect(sound.song()).toBe('Bright');
        expect(sound.nextSong()).toBe(SONGS[1].name);
        expect(sound.muted()).toBe(false);
        for (let i = 1; i < TRACKS.length - 1; i++) sound.nextSong();
        expect(sound.song()).toBe('Pill chase'); // the last one
        expect(sound.nextSong()).toBe('Bright'); // and round again
    });
});

describe('sound without Web Audio', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        window.localStorage.clear();
    });

    test('everything is a quiet no-op', () => {
        const sound = createSound();
        expect(() => {
            sound.start();
            sound.sfx.crumble();
            sound.sfx.zoom();
            sound.sfx.bump(900);
            sound.setMuted(true);
            sound.stop();
        }).not.toThrow();
    });

    test('the speaker button mutes and unmutes, and remembers it', () => {
        const sound = createSound();
        const { el } = createSoundButton(sound);
        expect(el.getAttribute('aria-pressed')).toBe('false');
        el.click();
        expect(sound.muted()).toBe(true);
        expect(el.getAttribute('aria-pressed')).toBe('true');
        expect(el.getAttribute('aria-label')).toBe('Turn the music on');
        expect(window.localStorage.getItem(MUTE_KEY)).toBe('1');
        expect(createSound().muted()).toBe(true); // a new page load stays muted
        el.click();
        expect(sound.muted()).toBe(false);
    });
});
