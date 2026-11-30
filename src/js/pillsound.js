// Sound for the elusive pill game (GAME_MODE=elusive, see pill.js): a bouncy,
// original 64-bit-console-style tune synthesised live with Web Audio (no audio
// files), more songs to skip through (chariotsongs.js), sound effects for the
// pill crumbling, zooming back and hitting the walls, a speaker button that
// mutes the music (the effects keep playing) and a next-song button.
//
// Browsers only let a page make sound after the visitor does something, so
// start() is called from the easter egg's click. Without Web Audio (old
// browsers, tests) every call quietly does nothing.

const BPM = 132;
const PHRASE = 64; // one pass of the tune: four bars of 16th notes
const LOOKAHEAD = 0.12; // seconds of music scheduled ahead of time
const TICK_MS = 25;
const MUTE_KEY = 'pill-sound-muted';
const { SONGS: MORE_SONGS, compose, eventsAt } = require('./chariotsongs');
// what the ⏭ button steps through, starting at the top: the other songs, then this game's own
const TRACKS = MORE_SONGS.map((spec) => ({ name: spec.name, spec: spec })).concat([{ name: 'Pill chase' }]);

// The song: [step, midi note, length in steps]. C - Am - F - G, one bar each.
const LEAD = [
    [0, 76, 2], [2, 79, 2], [4, 84, 3], [7, 83, 1], [8, 81, 2], [10, 79, 2], [12, 76, 4],
    [16, 72, 2], [18, 76, 2], [20, 81, 3], [23, 79, 1], [24, 76, 2], [26, 74, 2], [28, 72, 4],
    [32, 69, 2], [34, 72, 2], [36, 77, 2], [38, 76, 2], [40, 77, 2], [42, 81, 2], [44, 79, 4],
    [48, 79, 1], [49, 81, 1], [50, 83, 2], [52, 86, 3], [55, 84, 1], [56, 83, 2], [58, 79, 2], [60, 74, 2], [62, 71, 2],
];
// Each bar's chord (for the arpeggio) and its bass root.
const CHORDS = [
    { notes: [60, 64, 67, 72], root: 36 },
    { notes: [57, 60, 64, 69], root: 33 },
    { notes: [53, 57, 60, 65], root: 41 },
    { notes: [55, 59, 62, 67], root: 43 },
];
// Bass: root, octave and fifth on the 8th notes.
const BASS_PATTERN = [0, 12, 7, 12, 0, 12, 7, 12];
// Drums per 16th step within a bar.
const KICKS = [0, 6, 8];
const SNARES = [4, 12];

// The song: the same four-bar tune and chords every time, arranged seven ways,
// 28 bars (about 51 seconds) before it loops back to the intro.
//   lead     the melody: 'saw' (the main lead), 'bell' (soft, an octave up) or none
//   harmony  a second voice a third below the melody
//   counter  a bell line answering the melody between its notes
//   drums    'none', 'basic' or 'busy' (16th-note hats, an extra kick)
//   bass     'eighths' (bouncing) or 'held' (one long note a bar)
//   pad      held chords under everything
//   up       semitones to transpose the section (the key change)
//   fill     a snare roll at the end of the last bar
//   crash    a cymbal on the first beat
//   turnaround  the last bar drops the melody and plays G, the home key's V
//               chord, so the loop back to the intro (in C) lands home
const SECTIONS = [
    { name: 'intro', lead: null, drums: 'basic', bass: 'eighths', arp: false, fill: true },
    { name: 'theme', lead: 'saw', drums: 'basic', bass: 'eighths', arp: true, crash: true },
    { name: 'theme + harmony', lead: 'saw', harmony: true, counter: true, drums: 'busy', bass: 'eighths', arp: true },
    { name: 'breakdown', lead: 'bell', drums: 'none', bass: 'held', pad: true, arp: false },
    { name: 'theme', lead: 'saw', drums: 'basic', bass: 'eighths', arp: true, crash: true, fill: true },
    { name: 'key change', lead: 'saw', harmony: true, counter: true, drums: 'busy', bass: 'eighths', arp: true, up: 2, crash: true },
    // it stays up a whole step to the end, rather than dropping back mid-song
    { name: 'theme + harmony', lead: 'saw', harmony: true, drums: 'busy', bass: 'eighths', arp: true, up: 2, fill: true, turnaround: true },
];
const STEPS = PHRASE * SECTIONS.length; // the whole song, then it loops

function midiToFreq(n) {
    return 440 * Math.pow(2, (n - 69) / 12);
}

// thirdBelow finds the note two steps down the C major scale (a third below,
// so the harmony stays in key).
const SCALE = [0, 2, 4, 5, 7, 9, 11];
function thirdBelow(n) {
    const oct = Math.floor(n / 12);
    let i = SCALE.indexOf(n % 12);
    if (i < 0) return n - 3;
    i -= 2;
    return (i < 0 ? oct - 1 : oct) * 12 + SCALE[(i + 7) % 7];
}

// notesAt lists what plays on one step of the song: [{part, note, steps}].
function notesAt(step) {
    step = ((step % STEPS) + STEPS) % STEPS;
    const sec = SECTIONS[Math.floor(step / PHRASE)];
    const at = step % PHRASE;
    const turn = sec.turnaround && at >= 48; // the last bar
    const up = turn ? 0 : sec.up || 0; // the turnaround is back in the home key
    const out = [];
    function add(part, note, steps) {
        out.push(note === undefined ? { part: part, steps: steps } : { part: part, note: note + up, steps: steps });
    }
    const bar = Math.floor(at / 16);
    const inBar = at % 16;
    const chord = CHORDS[bar];
    const lastBar = bar === 3;

    let playing = null; // the melody note sounding on this step, if any
    LEAD.forEach(function (n) {
        if (n[0] <= at && at < n[0] + n[2]) playing = n;
        if (n[0] !== at || !sec.lead || turn) return;
        add(sec.lead === 'bell' ? 'bell' : 'lead', n[1] + (sec.lead === 'bell' ? 12 : 0), n[2]);
        if (sec.harmony) add('harm', thirdBelow(n[1]), n[2]);
    });
    // the counter-line answers on the off-beats where the melody is holding a note
    if (sec.counter && !turn && inBar % 4 === 2 && playing && playing[0] !== at) {
        add('bell', chord.notes[(inBar / 2 + bar) % chord.notes.length] + 24, 2);
    }
    if (inBar % 2 === 0 && sec.arp) add('arp', chord.notes[(inBar / 2) % chord.notes.length] + 12, 1);
    if (sec.bass === 'eighths' && inBar % 2 === 0) add('bass', chord.root + BASS_PATTERN[inBar / 2], 2);
    if (sec.bass === 'held' && inBar === 0) add('bass', chord.root, 16);
    if (sec.pad && inBar === 0) chord.notes.slice(0, 3).forEach(function (n) {
        add('pad', n, 16);
    });

    const filling = sec.fill && lastBar && inBar >= 12;
    if (sec.drums !== 'none') {
        if (KICKS.indexOf(inBar) >= 0 || (sec.drums === 'busy' && inBar === 14)) add('kick', undefined, 1);
        if (filling) add('snare', undefined, 1);
        else if (SNARES.indexOf(inBar) >= 0) add('snare', undefined, 1);
        if (sec.drums === 'busy' || inBar % 2 === 0) add('hat', undefined, 1);
    }
    if (sec.crash && at === 0) add('crash', undefined, 8);
    return out;
}

function storedMuted() {
    try {
        return window.localStorage.getItem(MUTE_KEY) === '1';
    } catch (e) {
        return false;
    }
}

function storeMuted(m) {
    try {
        window.localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch (e) {
        /* private mode etc.: it just won't be remembered */
    }
}

// createSound returns the game's sound: start/stop the music, mute, and the
// effects. Everything is a no-op where Web Audio is missing.
function createSound() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    let ctx = null;
    let master = null;
    let music = null;
    let echo = null;
    let noise = null;
    let timer = null;
    let nextTime = 0;
    let step = 0;
    let playing = false;
    let muted = storedMuted(); // the music only; the effects always play
    let track = 0;
    const composed = {}; // the other songs, composed the first time they play

    // setup builds the mixer the first time it's needed: music and effects go
    // through a master volume, the music through its own volume too (which
    // muting turns down), and the music also feeds a short echo.
    function setup() {
        if (ctx || !AC) return !!ctx;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
        music = ctx.createGain();
        music.gain.value = 0.55;
        music.connect(master);
        const delay = ctx.createDelay();
        delay.delayTime.value = (60 / BPM) * 0.75;
        echo = ctx.createGain();
        echo.gain.value = 0.22;
        music.connect(delay);
        delay.connect(echo);
        echo.connect(delay);
        echo.connect(master);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return true;
    }

    // tone plays one note: an oscillator through a volume envelope.
    function tone(dest, type, freq, at, len, vol, opts) {
        opts = opts || {};
        const attack = Math.min(opts.attack || 0.01, len * 0.5);
        opts = opts || {};
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, at);
        if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, at + len);
        if (opts.vibrato) {
            const lfo = ctx.createOscillator();
            const depth = ctx.createGain();
            lfo.frequency.value = 5.5;
            depth.gain.value = freq * 0.012;
            lfo.connect(depth);
            depth.connect(osc.frequency);
            lfo.start(at);
            lfo.stop(at + len + 0.05);
        }
        let out = osc;
        if (opts.lowpass) {
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = opts.lowpass;
            osc.connect(f);
            out = f;
        }
        out.connect(g);
        g.connect(dest);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(vol, at + attack);
        g.gain.setValueAtTime(vol, at + Math.max(attack, len * 0.6));
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        osc.start(at);
        osc.stop(at + len + 0.02);
    }

    // hiss plays a burst of filtered noise (drums and the crumble).
    function hiss(dest, at, len, vol, type, freq, toFreq) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.setValueAtTime(freq, at);
        if (toFreq) f.frequency.exponentialRampToValueAtTime(toFreq, at + len);
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        src.connect(f);
        f.connect(g);
        g.connect(dest);
        src.start(at, Math.random() * 0.5);
        src.stop(at + len);
    }

    function playStep(s, at) {
        const sixteenth = 60 / BPM / 4;
        notesAt(s).forEach(function (n) {
            const len = n.steps * sixteenth;
            switch (n.part) {
                case 'lead':
                    // a bright, slightly brassy lead: two detuned saws, softened
                    tone(music, 'sawtooth', midiToFreq(n.note), at, len * 0.95, 0.09, { vibrato: true, lowpass: 2600 });
                    tone(music, 'square', midiToFreq(n.note) * 1.004, at, len * 0.95, 0.04, { lowpass: 1800 });
                    break;
                case 'harm':
                    // the harmony voice: the lead's tone, quieter
                    tone(music, 'sawtooth', midiToFreq(n.note), at, len * 0.95, 0.05, { vibrato: true, lowpass: 2000 });
                    break;
                case 'bell':
                    // a soft bell: a triangle with a sine an octave up, quick to fade
                    tone(music, 'triangle', midiToFreq(n.note), at, Math.max(len, 0.25), 0.07);
                    tone(music, 'sine', midiToFreq(n.note) * 2, at, Math.max(len, 0.25) * 0.6, 0.025);
                    break;
                case 'pad':
                    tone(music, 'square', midiToFreq(n.note), at, len, 0.025, { lowpass: 900 });
                    break;
                case 'crash':
                    hiss(music, at, 1.1, 0.13, 'highpass', 5000);
                    break;
                case 'arp':
                    tone(music, 'triangle', midiToFreq(n.note), at, len * 0.9, 0.07);
                    break;
                case 'bass':
                    tone(music, 'square', midiToFreq(n.note), at, len * 0.85, 0.09, { lowpass: 700 });
                    break;
                case 'kick':
                    tone(music, 'sine', 150, at, 0.16, 0.5, { to: 45 });
                    break;
                case 'snare':
                    hiss(music, at, 0.14, 0.22, 'bandpass', 1800);
                    break;
                case 'hat':
                    hiss(music, at, 0.04, 0.07, 'highpass', 7000);
                    break;
            }
        });
    }

    // playOther plays one step of one of the other songs (chariotsongs.js).
    function playOther(spec, s, at) {
        const c = composed[spec.name] || (composed[spec.name] = compose(spec));
        const sixteenth = 60 / spec.bpm / 4;
        eventsAt(spec, c, s).forEach(function (e) {
            if (e.hit === 'k') tone(music, 'sine', 150, at, 0.18, e.vol * 2.6, { to: 45 });
            else if (e.hit === 's') hiss(music, at, 0.12, e.vol * 1.6, 'bandpass', 1800);
            else if (e.hit === 'h') hiss(music, at, 0.04, e.vol * 0.8, 'highpass', 7000);
            else tone(music, e.wave, midiToFreq(e.midi), at, e.len * sixteenth, e.vol * 1.6, { attack: e.attack, lowpass: e.cutoff });
        });
    }

    // The scheduler: every TICK_MS, queue every step due in the next LOOKAHEAD
    // seconds, so timing stays tight however busy the page is.
    function schedule() {
        const t = TRACKS[track];
        const bpm = t.spec ? t.spec.bpm : BPM;
        const length = t.spec ? (composed[t.spec.name] || (composed[t.spec.name] = compose(t.spec))).length : STEPS;
        const sixteenth = 60 / bpm / 4;
        while (nextTime < ctx.currentTime + LOOKAHEAD) {
            const swing = t.spec && t.spec.swing && step % 2 ? sixteenth * t.spec.swing * 0.5 : 0;
            if (t.spec) playOther(t.spec, step, nextTime + swing);
            else playStep(step, nextTime);
            nextTime += sixteenth;
            step = (step + 1) % length;
        }
    }

    // startMusic and stopMusic run the song; the effects don't need them.
    function startMusic() {
        music.gain.cancelScheduledValues(ctx.currentTime);
        music.gain.setValueAtTime(0.55, ctx.currentTime);
        nextTime = ctx.currentTime + 0.08;
        if (timer === null) timer = window.setInterval(schedule, TICK_MS);
    }

    function stopMusic() {
        if (timer !== null) window.clearInterval(timer);
        timer = null;
        if (music) music.gain.setTargetAtTime(0, ctx.currentTime, 0.05); // let notes already queued fade out
    }

    function start() {
        if (playing || !setup()) return;
        playing = true;
        ctx.resume();
        step = 0;
        if (!muted) startMusic(); // muted: the effects still play
    }

    function stop() {
        playing = false;
        stopMusic();
        if (ctx) ctx.suspend();
    }

    // setMuted switches the music off or on; the sound effects carry on either way.
    function setMuted(m) {
        muted = !!m;
        storeMuted(muted);
        if (!playing || !ctx) return;
        if (muted) stopMusic();
        else startMusic();
    }

    // nextSong moves on to the next song, from its start, and makes sure the
    // music is on. It returns the song's name.
    function nextSong() {
        track = (track + 1) % TRACKS.length;
        step = 0;
        if (playing && ctx) {
            if (muted) setMuted(false);
            else nextTime = ctx.currentTime + 0.08;
        }
        return TRACKS[track].name;
    }

    // Effects sound whenever the game is on, music muted or not.
    function live() {
        return playing && ctx;
    }

    const sfx = {
        // the pill crumbling: a crunchy noise burst and a tumbling arpeggio
        crumble: function () {
            if (!live()) return;
            const t = ctx.currentTime;
            hiss(master, t, 0.5, 0.35, 'bandpass', 3000, 200);
            [84, 79, 76, 72, 67, 64].forEach(function (n, i) {
                tone(master, 'square', midiToFreq(n), t + i * 0.045, 0.08, 0.06, { lowpass: 3000 });
            });
        },
        // zooming back in: a rising whoosh and a sparkle on top
        zoom: function () {
            if (!live()) return;
            const t = ctx.currentTime;
            tone(master, 'sine', 220, t, 0.35, 0.18, { to: 1400 });
            [88, 91, 96].forEach(function (n, i) {
                tone(master, 'triangle', midiToFreq(n), t + 0.28 + i * 0.05, 0.12, 0.08);
            });
        },
        // a wall hit: a short boing, louder for a harder hit
        bump: function (speed) {
            if (!live()) return;
            const vol = Math.min(0.2, 0.04 + speed / 12000);
            tone(master, 'square', 260, ctx.currentTime, 0.09, vol, { to: 130, lowpass: 1500 });
        },
    };

    return {
        start: start,
        stop: stop,
        setMuted: setMuted,
        nextSong: nextSong,
        song: function () {
            return TRACKS[track].name;
        },
        muted: function () {
            return muted;
        },
        playing: function () {
            return playing;
        },
        sfx: sfx,
    };
}

const SPEAKER_ON =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4z"/>' +
    '<path d="M16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const SPEAKER_OFF =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4z"/>' +
    '<path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

const NEXT_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M5 6l8 6-8 6zM13 6l8 6-8 6z"/>' +
    '<rect x="20" y="6" width="2" height="12" rx="1" fill="currentColor"/></svg>';

// createSoundButton adds the speaker button, which mutes and unmutes the music
// (not the effects), and the next-song button; both hidden until show(true).
function createSoundButton(sound) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-sound';
    btn.hidden = true;
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'pill-sound pill-next';
    next.hidden = true;
    next.innerHTML = NEXT_ICON;
    next.setAttribute('aria-label', 'Next song');
    function render() {
        const m = sound.muted();
        btn.innerHTML = m ? SPEAKER_OFF : SPEAKER_ON;
        btn.setAttribute('aria-label', m ? 'Turn the music on' : 'Turn the music off');
        btn.setAttribute('aria-pressed', String(m));
        btn.title = m ? 'Music off' : 'Music on';
        next.title = 'Next song (now: ' + sound.song() + ')';
    }
    btn.addEventListener('click', function () {
        sound.setMuted(!sound.muted());
        btn.blur();
        render();
    });
    next.addEventListener('click', function () {
        sound.nextSong();
        next.blur();
        render();
    });
    render();
    document.body.appendChild(btn);
    document.body.appendChild(next);
    return {
        el: btn,
        next: next,
        show: function (on) {
            btn.hidden = !on;
            next.hidden = !on;
        },
    };
}

module.exports = {
    createSound, createSoundButton, notesAt, midiToFreq, thirdBelow, LEAD, CHORDS, SECTIONS, PHRASE, STEPS, BPM, MUTE_KEY, TRACKS,
};
