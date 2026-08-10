/* =============================================================
   audio.js — synthesised keystroke soundpacks
   -------------------------------------------------------------
   Everything is generated with WebAudio at runtime: no sample
   files to ship, every pack is a few lines, and pitch/timbre can
   vary per keystroke so long sessions never sound like a loop.
   ============================================================= */
(function (TB) {
  'use strict';

  let ctx = null, master = null, voiceBus = null, noiseBuf = null, ready = false;
  let volume = 0.45, enabled = true, packId = 'soft';
  let voiceVolume = 0.7, voiceEnabled = true, lastVoiceAt = 0;
  let lastAt = 0;

  /**
   * Lazily (re)build the audio graph. Called before every sound rather than
   * once at boot: creating a context before any user gesture leaves it
   * suspended, and a GPU/renderer hiccup can kill the device out from under
   * us — in which case we throw the dead context away and build a new one
   * instead of going permanently silent.
   */
  function ensure() {
    if (ready && ctx && ctx.state !== 'closed') return true;
    if (ctx) { try { ctx.close(); } catch (e) { } ctx = null; ready = false; }
    return init();
  }

  function init() {
    if (ctx) return true;
    try {
      return build();
    } catch (e) {
      console.warn('[buddy] audio unavailable:', e && e.message);
      ctx = null; ready = false;
      return false;
    }
  }

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    ctx.onstatechange = () => { if (ctx && ctx.state === 'closed') ready = false; };
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
    // voices ride their own bus so they can be balanced against the keys
    voiceBus = ctx.createGain();
    voiceBus.gain.value = voiceVolume;
    voiceBus.connect(ctx.destination);
    // one second of white noise, reused by every percussive pack
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    ready = true;
    return true;
  }
  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  // ---- tiny synth toolkit -------------------------------------------
  function env(node, t0, a, d, peak) {
    const g = node.gain;
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(0.0001, peak), t0 + a);
    g.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }
  function noise(t0, dur, filterType, freq, q, peak) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq; f.Q.value = q || 1;
    const g = ctx.createGain();
    src.connect(f); f.connect(g); g.connect(master);
    env(g, t0, 0.001, dur, peak);
    src.start(t0); src.stop(t0 + dur + 0.05);
    return { src: src, filter: f, gain: g };
  }
  function tone(t0, dur, type, freq, peak, glideTo) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    const g = ctx.createGain();
    o.connect(g); g.connect(master);
    env(g, t0, 0.002, dur, peak);
    o.start(t0); o.stop(t0 + dur + 0.05);
    return o;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  // pentatonic scale used by the musical packs
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  function noteFor(ch, root) {
    const n = ch && ch.length === 1 ? ch.toLowerCase().charCodeAt(0) : 105;
    return (root || 220) * Math.pow(2, PENTA[n % PENTA.length] / 12);
  }

  // ---- the packs ------------------------------------------------------
  const PACKS = {
    soft: {
      name: 'Soft Membrane', rarity: 'starter',
      blurb: 'The quiet rubber-dome thud of an office keyboard.',
      play(ch, printable) {
        const t = ctx.currentTime;
        noise(t, 0.035, 'lowpass', rnd(900, 1300), 1, 0.28);
        tone(t, 0.05, 'sine', rnd(110, 150), 0.16, 70);
      },
    },
    clack: {
      name: 'Blue Switches', rarity: 'common',
      blurb: 'Loud. Clicky. Your housemates will know.',
      play(ch, printable) {
        const t = ctx.currentTime;
        noise(t, 0.018, 'highpass', rnd(2600, 3600), 1.4, 0.34);
        noise(t + 0.012, 0.03, 'bandpass', rnd(1500, 2100), 3, 0.2);
        tone(t, 0.03, 'square', rnd(320, 420), 0.05, 200);
      },
    },
    thock: {
      name: 'Deep Thock', rarity: 'uncommon',
      blurb: 'Lubed linears in a foam-filled case. Expensive-sounding.',
      play(ch, printable) {
        const t = ctx.currentTime;
        noise(t, 0.05, 'lowpass', rnd(520, 700), 2.2, 0.34);
        tone(t, 0.075, 'sine', rnd(80, 105), 0.26, 50);
      },
    },
    typewriter: {
      name: 'Typewriter', rarity: 'uncommon',
      blurb: 'Mechanical strike, carriage bell on Enter.',
      play(ch, printable) {
        const t = ctx.currentTime;
        noise(t, 0.012, 'highpass', 4200, 1, 0.4);
        noise(t + 0.006, 0.045, 'bandpass', rnd(800, 1100), 5, 0.26);
        tone(t, 0.04, 'triangle', rnd(180, 240), 0.1, 120);
        if (ch === 'Enter') {
          tone(t + 0.02, 0.7, 'sine', 2100, 0.16);
          tone(t + 0.02, 0.7, 'sine', 3150, 0.08);
        }
      },
    },
    bubble: {
      name: 'Bubbles', rarity: 'common',
      blurb: 'Little underwater blips. Nori approves.',
      play(ch, printable) {
        const t = ctx.currentTime;
        const f = rnd(400, 900);
        tone(t, 0.09, 'sine', f, 0.22, f * 2.6);
        noise(t, 0.02, 'bandpass', f * 2, 6, 0.08);
      },
    },
    chime: {
      name: 'Music Box', rarity: 'rare',
      blurb: 'Every key is a note in a pentatonic scale. You cannot play a wrong one.',
      play(ch, printable) {
        const t = ctx.currentTime;
        const f = noteFor(ch, 523.25);
        tone(t, 0.5, 'sine', f, 0.2);
        tone(t, 0.35, 'sine', f * 2, 0.07);
        tone(t, 0.22, 'triangle', f * 3.01, 0.03);
      },
    },
    retro: {
      name: '8-Bit', rarity: 'common',
      blurb: 'Square waves and no regrets.',
      play(ch, printable) {
        const t = ctx.currentTime;
        const f = noteFor(ch, 330);
        tone(t, 0.055, 'square', f, 0.11, f * 1.5);
      },
    },
    paws: {
      name: 'Tiny Paws', rarity: 'rare',
      blurb: 'Soft padded taps. Occasionally, a small squeak.',
      play(ch, printable) {
        const t = ctx.currentTime;
        noise(t, 0.03, 'lowpass', rnd(600, 900), 1.6, 0.22);
        tone(t, 0.04, 'sine', rnd(95, 125), 0.12, 60);
        if (Math.random() < 0.02) tone(t + 0.03, 0.12, 'sine', rnd(900, 1400), 0.1, rnd(1500, 2200));
      },
    },
    crystal: {
      name: 'Crystal', rarity: 'rare',
      blurb: 'Glassy, bright, faintly unreal.',
      play(ch, printable) {
        const t = ctx.currentTime;
        const f = noteFor(ch, 880);
        tone(t, 0.3, 'sine', f, 0.13);
        tone(t, 0.18, 'sine', f * 2.76, 0.05);
        noise(t, 0.015, 'highpass', 6000, 1, 0.06);
      },
    },
    voidpack: {
      name: 'Deep Space', rarity: 'epic',
      blurb: 'Low resonant pulses. Feels like typing into something vast.',
      play(ch, printable) {
        const t = ctx.currentTime;
        const f = noteFor(ch, 55);
        tone(t, 0.55, 'sine', f, 0.3, f * 0.98);
        tone(t, 0.28, 'triangle', f * 4, 0.05);
        noise(t, 0.14, 'lowpass', 300, 3, 0.06);
      },
    },
    rain: {
      name: 'Rainfall', rarity: 'uncommon',
      blurb: 'Each keystroke is a drop landing on a window.',
      play(ch, printable) {
        const t = ctx.currentTime;
        noise(t, 0.05, 'bandpass', rnd(1800, 5200), 8, 0.3);
        tone(t, 0.03, 'sine', rnd(250, 500), 0.04, 150);
      },
    },
    silence: {
      name: 'Silence', rarity: 'common',
      blurb: 'For when you want the company but not the noise.',
      play() { },
    },
  };

  /* =================================================================
     VOICES — one synthesised cry per species
     -----------------------------------------------------------------
     Each is built from a pitch contour through a bandpass "formant",
     which is enough to make a meow read as a meow and a bork read as
     a bork. `mood` shifts pitch and length so the same voice can sound
     pleased, startled or grumpy.
     ================================================================= */

  /** Oscillator through a formant filter, following a pitch contour. */
  function cry(t0, dur, type, contour, peak, formant, q, vibrato) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, contour[0]), t0);
    for (let i = 1; i < contour.length; i++) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, contour[i]), t0 + dur * (i / (contour.length - 1)));
    }
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = formant || 900; f.Q.value = q === undefined ? 1.1 : q;
    const g = ctx.createGain();
    o.connect(f); f.connect(g); g.connect(voiceBus);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + dur * 0.14);
    g.gain.setValueAtTime(peak, t0 + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    if (vibrato) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = vibrato[0]; lg.gain.value = vibrato[1];
      lfo.connect(lg); lg.connect(o.frequency);
      lfo.start(t0); lfo.stop(t0 + dur + 0.05);
    }
    o.start(t0); o.stop(t0 + dur + 0.06);
    return g;
  }
  /** Breathy / percussive component, routed to the voice bus. */
  function breath(t0, dur, freq, q, peak, type) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 2;
    const g = ctx.createGain();
    src.connect(f); f.connect(g); g.connect(voiceBus);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + dur * 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  /* mood -> [pitch multiplier, length multiplier, gain multiplier] */
  const MOOD_SHIFT = {
    neutral: [1, 1, 1], happy: [1.12, 1, 1.05], excited: [1.26, 0.88, 1.15],
    laugh: [1.2, 0.8, 1.1], love: [1.16, 1.25, 1], proud: [1.1, 1.15, 1.1],
    starstruck: [1.3, 1.1, 1.15], smug: [0.96, 1.1, 0.95], surprised: [1.4, 0.6, 1.15],
    confused: [1.05, 1.2, 0.85], sad: [0.82, 1.35, 0.8], upset: [0.86, 0.9, 1.05],
    angry: [0.8, 0.85, 1.15], panic: [1.45, 0.55, 1.1], sleepy: [0.78, 1.5, 0.7],
    rich: [1.15, 1.1, 1.05], dizzy: [0.9, 1.3, 0.85],
  };

  const VOICES = {
    /* rising-then-falling meow with a wobble in the middle */
    cat(t, p, l, v) {
      cry(t, 0.42 * l, 'sawtooth', [520 * p, 780 * p, 700 * p, 430 * p], 0.30 * v, 1150, 2.2, [17, 26]);
      cry(t + 0.01, 0.40 * l, 'triangle', [260 * p, 390 * p, 350 * p, 215 * p], 0.16 * v, 700, 1.4);
      breath(t, 0.06 * l, 2600, 1.2, 0.05 * v);
    },
    /* two short buzzy croaks */
    frog(t, p, l, v) {
      for (let i = 0; i < 2; i++) {
        const s = t + i * 0.17 * l;
        cry(s, 0.12 * l, 'square', [150 * p, 205 * p, 130 * p], 0.26 * v, 620, 3.2, [42, 34]);
        breath(s, 0.1 * l, 900, 3, 0.09 * v);
      }
    },
    /* soft two-note hoot with a lot of air in it */
    owl(t, p, l, v) {
      cry(t, 0.26 * l, 'sine', [430 * p, 400 * p], 0.28 * v, 520, 0.8, [6, 8]);
      cry(t + 0.30 * l, 0.36 * l, 'sine', [370 * p, 330 * p], 0.26 * v, 470, 0.8, [5, 7]);
      breath(t, 0.24 * l, 700, 1.6, 0.07 * v);
      breath(t + 0.30 * l, 0.3 * l, 640, 1.6, 0.06 * v);
    },
    /* three rising bubbles */
    axolotl(t, p, l, v) {
      for (let i = 0; i < 3; i++) {
        const s = t + i * 0.09 * l;
        cry(s, 0.1 * l, 'sine', [260 * p + i * 60, 620 * p + i * 90], 0.22 * v, 900, 4);
      }
      breath(t + 0.05, 0.2 * l, 1800, 6, 0.05 * v);
    },
    /* short bright bark, sometimes doubled */
    shiba(t, p, l, v) {
      const bark = (s) => {
        cry(s, 0.13 * l, 'sawtooth', [420 * p, 620 * p, 300 * p], 0.30 * v, 1300, 1.6);
        breath(s, 0.07 * l, 1900, 1.1, 0.16 * v);
      };
      bark(t);
      if (Math.random() < 0.55) bark(t + 0.2 * l);
    },
    /* tiny high squeak */
    bunny(t, p, l, v) {
      cry(t, 0.1 * l, 'sine', [900 * p, 1750 * p, 1300 * p], 0.2 * v, 2200, 3);
      breath(t, 0.05 * l, 3600, 2, 0.05 * v);
    },
    /* growly roar with a pitch drop */
    dragon(t, p, l, v) {
      cry(t, 0.5 * l, 'sawtooth', [230 * p, 300 * p, 190 * p, 120 * p], 0.28 * v, 850, 1.5, [31, 22]);
      cry(t, 0.48 * l, 'square', [115 * p, 150 * p, 95 * p, 62 * p], 0.14 * v, 420, 1.2, [29, 12]);
      breath(t, 0.42 * l, 1500, 0.9, 0.13 * v);
    },
    /* low content grunt */
    capybara(t, p, l, v) {
      cry(t, 0.42 * l, 'triangle', [148 * p, 165 * p, 132 * p], 0.3 * v, 400, 1.8, [11, 9]);
      breath(t, 0.3 * l, 500, 2.4, 0.07 * v);
    },
    /* nasal two-note honk */
    penguin(t, p, l, v) {
      cry(t, 0.16 * l, 'square', [560 * p, 640 * p], 0.2 * v, 1500, 4.5);
      cry(t + 0.19 * l, 0.2 * l, 'square', [470 * p, 400 * p], 0.19 * v, 1350, 4.5);
      breath(t, 0.1 * l, 2400, 3, 0.05 * v);
    },
    /* rapid excited chittering */
    redpanda(t, p, l, v) {
      const n = 4 + ((Math.random() * 3) | 0);
      for (let i = 0; i < n; i++) {
        const s = t + i * 0.065 * l;
        cry(s, 0.055 * l, 'triangle', [1150 * p + i * 55, 1550 * p + i * 70], 0.15 * v, 2400, 3.5);
      }
      breath(t, 0.1 * l, 3000, 4, 0.04 * v);
    },
  };

  /**
   * Speak. Rate-limited to one cry every 3.5s unless `force` is set, so
   * a chatty companion never turns into a nuisance.
   */
  function voice(speciesId, mood, force) {
    if (!voiceEnabled || !ensure()) return false;
    const fn = VOICES[speciesId];
    if (!fn) return false;
    const now = performance.now();
    if (!force && now - lastVoiceAt < 3500) return false;
    lastVoiceAt = now;
    const m = MOOD_SHIFT[mood] || MOOD_SHIFT.neutral;
    try { fn(ctx.currentTime + 0.01, m[0] * (0.97 + Math.random() * 0.06), m[1], m[2]); }
    catch (e) { return false; }
    return true;
  }

  // ---- UI stings --------------------------------------------------
  const UI = {
    milestone(n) {
      if (!enabled || !ensure()) return;
      const t = ctx.currentTime, root = 440;
      [0, 4, 7, 12].forEach((s, i) => tone(t + i * 0.05, 0.3, 'triangle', root * Math.pow(2, s / 12), 0.13));
    },
    levelup() {
      if (!enabled || !ensure()) return;
      const t = ctx.currentTime;
      [0, 5, 9, 12, 16].forEach((s, i) => tone(t + i * 0.07, 0.4, 'sine', 392 * Math.pow(2, s / 12), 0.16));
    },
    crateShake() {
      if (!enabled || !ensure()) return;
      const t = ctx.currentTime;
      noise(t, 0.07, 'bandpass', 900, 2, 0.2);
      noise(t + 0.09, 0.06, 'bandpass', 1300, 2, 0.15);
    },
    crateOpen() {
      if (!enabled || !ensure()) return;
      const t = ctx.currentTime;
      noise(t, 0.25, 'highpass', 2200, 0.7, 0.34);
      tone(t, 0.5, 'sawtooth', 160, 0.1, 620);
    },
    reveal(rarity) {
      if (!enabled || !ensure()) return;
      const t = ctx.currentTime;
      const chords = {
        common: [0, 4, 7], uncommon: [0, 4, 7, 11], starter: [0, 7],
        rare: [0, 4, 7, 11, 14], epic: [0, 5, 7, 12, 16, 19],
        uber: [0, 7, 12, 16, 19, 24, 28, 31],
      };
      const c = chords[rarity] || chords.common;
      const long = rarity === 'uber';
      c.forEach((s, i) => tone(t + i * (long ? 0.075 : 0.045), long ? 2.4 : 0.9, 'triangle',
        261.6 * Math.pow(2, s / 12), long ? 0.16 : 0.13));
      if (rarity === 'epic' || rarity === 'rare') {
        for (let i = 0; i < 8; i++) tone(t + 0.3 + i * 0.04, 0.3, 'sine', rnd(1600, 3600), 0.05);
      }
      if (long) {
        // a long shimmering tail, so an uber is audibly unmistakable
        tone(t, 3.0, 'sine', 65.4, 0.2);
        for (let i = 0; i < 26; i++) tone(t + 0.35 + i * 0.055, 0.7, 'sine', rnd(2000, 5200), 0.045);
      }
    },
    dupe() {
      if (!enabled || !ensure()) return;
      const t = ctx.currentTime;
      tone(t, 0.16, 'sine', 660, 0.1); tone(t + 0.08, 0.2, 'sine', 880, 0.1);
    },
    click() {
      if (!enabled || !ensure()) return;
      noise(ctx.currentTime, 0.02, 'highpass', 3000, 1, 0.12);
    },
    error() {
      if (!enabled || !ensure()) return;
      const t = ctx.currentTime;
      tone(t, 0.18, 'square', 180, 0.09, 120);
    },
  };

  // ---- public -------------------------------------------------------
  function key(ch, printable) {
    if (!enabled || !ensure()) return;
    const now = performance.now();
    if (now - lastAt < 14) return;         // hard cap ~70 sounds/sec
    lastAt = now;
    const p = PACKS[packId] || PACKS.soft;
    try { p.play(ch, printable); } catch (e) { /* audio glitches must never break typing */ }
  }
  function setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = volume; }
  function setEnabled(b) { enabled = !!b; }
  function setVoiceVolume(v) { voiceVolume = Math.max(0, Math.min(1, v)); if (voiceBus) voiceBus.gain.value = voiceVolume; }
  function setVoiceEnabled(b) { voiceEnabled = !!b; }
  function setPack(id) { if (PACKS[id]) packId = id; }
  function getPack() { return packId; }
  function preview(id) {
    const prev = packId;
    setPack(id);
    ['a', 's', 'd', 'f'].forEach((c, i) => setTimeout(() => key(c, true), i * 95));
    setTimeout(() => setPack(prev), 500);
  }

  TB.audio = {
    PACKS: PACKS, UI: UI, VOICES: VOICES, MOOD_SHIFT: MOOD_SHIFT,
    init: init, ensure: ensure, resume: resume, key: key, preview: preview, voice: voice,
    setVolume: setVolume, setEnabled: setEnabled, setPack: setPack, getPack: getPack,
    setVoiceVolume: setVoiceVolume, setVoiceEnabled: setVoiceEnabled,
    get ready() { return ready; },
  };
})(window.TB = window.TB || {});
