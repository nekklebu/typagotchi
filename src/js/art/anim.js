/* =============================================================
   anim.js — the thing that makes them feel alive
   -------------------------------------------------------------
   Drives: typing pose, springy ears/tail, blinks, look-around,
   moods, per-species idle routines, word triggers and secret
   input sequences. Owns the particle + floater pools too, since
   most emissions are animation-driven.
   ============================================================= */
(function (TB) {
  'use strict';
  const SP = TB.species;

  /* -----------------------------------------------------------------
     MOODS — a mood is just a face preset plus some body flavour
     ----------------------------------------------------------------- */
  const MOODS = {
    neutral: { eyes: null, mouth: null, brow: null },
    typing: { eyes: null, mouth: 'o', brow: null },
    focused: { eyes: 'squint', mouth: 'tight', brow: 'focus' },
    happy: { eyes: 'happy', mouth: 'grin', brow: null, blush: .5 },
    excited: { eyes: 'wide', mouth: 'open', brow: 'raised', blush: .7 },
    laugh: { eyes: 'happy', mouth: 'open', brow: 'raised', blush: .6 },
    love: { eyes: 'heart', mouth: 'grin', brow: 'raised', blush: 1 },
    proud: { eyes: 'happy', mouth: 'grin', brow: 'raised' },
    smug: { eyes: 'squint', mouth: 'cat', brow: 'raised' },
    surprised: { eyes: 'shock', mouth: 'o', brow: 'raised' },
    confused: { eyes: null, mouth: 'wobble', brow: 'worried' },
    sad: { eyes: 'sleepy', mouth: 'frown', brow: 'sad' },
    upset: { eyes: 'squint', mouth: 'wobble', brow: 'angry' },
    angry: { eyes: 'squint', mouth: 'wobble', brow: 'angry', blush: .4 },
    sleepy: { eyes: 'sleepy', mouth: 'tight', brow: null },
    asleep: { eyes: 'blink', mouth: 'tight', brow: null },
    dizzy: { eyes: 'dizzy', mouth: 'wobble', brow: null },
    starstruck: { eyes: 'star', mouth: 'open', brow: 'raised', blush: .8 },
    rich: { eyes: 'money', mouth: 'grin', brow: 'raised' },
    panic: { eyes: 'wide', mouth: 'wobble', brow: 'worried' },
    dead: { eyes: 'dead', mouth: 'wobble', brow: null },
    chewing: { eyes: 'squint', mouth: 'chew', brow: null },
  };

  /* -----------------------------------------------------------------
     IDLE ROUTINES — short timelines applied on top of the base pose
     Each gets (a, p) where p walks 0 -> 1 across its duration.
     ----------------------------------------------------------------- */
  const IDLES = {
    blinkslow: { dur: 1.6, run(a, p) { if (p > .2 && p < .8) a.eyes = 'sleepy'; } },
    earflick: { dur: .7, run(a, p) { a.earWob += Math.sin(p * Math.PI * 5) * (1 - p) * 2.4; } },
    lookaround: {
      dur: 3.4, run(a, p) {
        a.lookTarget = p < .3 ? -1 : p < .55 ? 1 : p < .8 ? -0.4 : 0;
        if (p > .28 && p < .34) a.eyes = 'blink';
      },
    },
    loaf: { dur: 4.5, run(a, p) { a.bob += 1; a.eyes = 'squint'; a.mouth = 'tight'; a.tilt += Math.sin(p * 6) * .3; } },
    groom: {
      dur: 2.6, run(a, p) {
        a.tilt += Math.sin(p * Math.PI * 6) * 1.6;
        a.bob += 1; a.mouth = 'chew'; a.eyes = 'happy';
        a.armLift[0] = -4 + Math.round(Math.sin(p * 20) * 2);
      },
    },
    puff: { dur: 1.4, run(a, p) { const k = Math.sin(p * Math.PI); a.squash -= Math.round(k); a.blush = Math.max(a.blush, k * .8); a.mouth = 'tight'; } },
    hop: { dur: .9, run(a, p) { a.bob -= Math.round(Math.sin(p * Math.PI) * 4); a.eyes = 'happy'; a.mouth = 'open'; } },
    tonguesnap: { dur: .5, run(a, p) { a.mouth = p < .5 ? 'open' : null; a.eyes = p < .5 ? 'wide' : null; } },
    headspin: { dur: 2.2, run(a, p) { a.tilt += Math.sin(p * Math.PI * 2) * 2.6; a.lookTarget = Math.sin(p * Math.PI * 2); } },
    fluff: { dur: 1.2, run(a, p) { const k = Math.sin(p * Math.PI); a.earWob += k * 1.6; a.squash -= Math.round(k); } },
    stare: { dur: 4.0, run(a, p) { a.eyes = 'wide'; a.noBlink = true; a.mouth = 'tight'; } },
    driftoff: { dur: 4.0, run(a, p) { a.eyes = p > .5 ? 'blink' : 'sleepy'; a.bob += Math.round(p * 2); if (p > .5) a.emit = 'zzz'; } },
    bubble: { dur: 2.0, run(a, p) { a.mouth = 'o'; if (p < .1) a.emit = 'bubble'; } },
    sway: { dur: 3.6, run(a, p) { a.tilt += Math.sin(p * Math.PI * 4) * 1.8; a.eyes = 'squint'; } },
    wag: { dur: 2.2, run(a, p) { a.tailBoost = 3.5; a.eyes = 'happy'; a.mouth = 'open'; a.blush = Math.max(a.blush, .5); } },
    tilt: { dur: 1.8, run(a, p) { a.tilt += 2.2 * Math.min(1, p * 4) * Math.min(1, (1 - p) * 4); a.brow = 'raised'; } },
    pant: { dur: 2.0, run(a, p) { a.mouth = 'open'; a.eyes = 'happy'; a.bob += Math.sin(p * 26) > 0 ? 1 : 0; } },
    nosetwitch: { dur: 1.0, run(a, p) { a.bob += (Math.sin(p * 40) > .3 ? 1 : 0); a.mouth = 'tight'; } },
    thump: { dur: .6, run(a, p) { a.squash += p < .3 ? 1 : 0; a.eyes = 'squint'; if (p < .1) a.shake = 2; } },
    freeze: { dur: 2.4, run(a, p) { a.eyes = 'wide'; a.noBlink = true; a.mouth = 'tight'; a.lookTarget = 0; } },
    smoke: { dur: 1.6, run(a, p) { if (p < .08) a.emit = 'smoke'; a.mouth = 'o'; a.eyes = 'squint'; } },
    preen: { dur: 2.4, run(a, p) { a.tilt += Math.sin(p * Math.PI * 3) * 1.8; a.eyes = 'happy'; a.brow = 'raised'; } },
    flap: { dur: 1.2, run(a, p) { const k = Math.sin(p * 22); a.armLift[0] = Math.round(-4 - k * 3); a.armLift[1] = Math.round(-4 + k * 3); } },
    glint: { dur: 1.0, run(a, p) { if (p < .5) { a.eyes = 'star'; a.brow = 'raised'; if (p < .08) a.emit = 'star'; } } },
    doze: { dur: 5.0, run(a, p) { a.eyes = 'blink'; a.mouth = 'tight'; a.bob += 1 + Math.round(Math.sin(p * 4) * .5); if (p > .2) a.emit = 'zzz'; } },
    chew: { dur: 2.2, run(a, p) { a.mouth = 'chew'; a.eyes = 'squint'; a.bob += Math.sin(p * 26) > 0 ? 1 : 0; } },
    sigh: { dur: 2.0, run(a, p) { const k = Math.sin(p * Math.PI); a.squash += Math.round(k); a.eyes = 'sleepy'; a.brow = 'sad'; } },
    bow: { dur: 1.6, run(a, p) { const k = Math.sin(p * Math.PI); a.bob += Math.round(k * 3); a.eyes = 'blink'; } },
    shuffle: { dur: 1.6, run(a, p) { a.tilt += Math.sin(p * 18) * 1.2; a.mouth = 'tight'; } },
    flapflap: { dur: 1.4, run(a, p) { const k = Math.sin(p * 26); a.armLift[0] = Math.round(-3 - k * 3); a.armLift[1] = Math.round(-3 + k * 3); a.eyes = 'happy'; } },
    peek: { dur: 1.8, run(a, p) { a.lookTarget = p < .35 ? -1 : p < .7 ? 1 : 0; a.eyes = 'squint'; a.brow = 'raised'; } },
    stashsomething: { dur: 2.4, run(a, p) { a.armLift[0] = -6; a.lookTarget = p < .5 ? 1 : -1; a.eyes = 'squint'; a.mouth = 'cat'; } },
    stretchbig: { dur: 2.0, run(a, p) { const k = Math.sin(p * Math.PI); a.squash -= Math.round(k * 1.6); a.bob -= Math.round(k * 2); a.eyes = 'happy'; a.mouth = 'open'; } },
  };

  /* -----------------------------------------------------------------
     WORD TRIGGERS — matched against the last few characters typed
     ----------------------------------------------------------------- */
  const GLOBAL_TRIGGERS = [
    { re: /(lol|lmao|haha|hehe|:d)$/i, mood: 'laugh', dur: 1.8, emit: 'spark', say: null },
    { re: /(<3|love|cute|awww?)$/i, mood: 'love', dur: 2.2, emit: 'heart' },
    { re: /(wow|whoa|omg|damn)$/i, mood: 'starstruck', dur: 1.8, emit: 'star' },
    { re: /(\?)$/, mood: 'confused', dur: 1.4 },
    { re: /(!)$/, mood: 'excited', dur: 1.2 },
    { re: /(ugh|argh|wtf|fuck|shit|crap)$/i, mood: 'upset', dur: 1.8, emit: 'bang' },
    { re: /(help|halp|stuck)$/i, mood: 'panic', dur: 2.0, emit: 'sweat' },
    { re: /(brb|bye|gn|goodnight|afk)$/i, mood: 'sad', dur: 2.4 },
    { re: /(hi|hey|hello|yo)$/i, mood: 'happy', dur: 1.6 },
    { re: /(coffee|tea|snack|food|lunch)$/i, mood: 'chewing', dur: 2.0, emit: 'heart' },
    { re: /(bug|error|fail|broken|crash)$/i, mood: 'panic', dur: 2.0, emit: 'sweat' },
    { re: /(fixed|works|shipped|done|merged)$/i, mood: 'proud', dur: 2.4, emit: 'confetti' },
    { re: /(money|rich|paid|\$\$)$/i, mood: 'rich', dur: 2.0, emit: 'coin' },
    { re: /(sleep|tired|nap|exhausted)$/i, mood: 'sleepy', dur: 2.6, emit: 'zzz' },
    { re: /(music|song|vibe|bop)$/i, mood: 'happy', dur: 2.2, emit: 'note' },
    { re: /(claude|anthropic)$/i, mood: 'starstruck', dur: 2.0, emit: 'spark' },
  ];

  /** Per-species extras — same shape, but they only fire for that friend. */
  const SPECIES_TRIGGERS = {
    cat: [
      { re: /(mrrp|meow|nya|purr)$/i, mood: 'love', dur: 2.0, emit: 'heart', say: 'mrrp' },
      { re: /(bird|mouse|box)$/i, mood: 'starstruck', dur: 2.2, say: 'where' },
      { re: /(dog)$/i, mood: 'angry', dur: 1.8, say: 'no.' },
    ],
    frog: [
      { re: /(ribbit|hop|jump|pond|fly)$/i, mood: 'excited', dur: 2.0, idle: 'hop', say: 'RIBBIT' },
      { re: /(rain|wet|water)$/i, mood: 'happy', dur: 2.0, emit: 'bubble' },
    ],
    owl: [
      { re: /(hoo|owl|night|3am|book)$/i, mood: 'smug', dur: 2.0, say: 'hoo.' },
      { re: /(semicolon|;;|typo)$/i, mood: 'upset', dur: 2.0, say: 'i saw that' },
    ],
    axolotl: [
      { re: /(soup|bath|float|blub)$/i, mood: 'love', dur: 2.4, emit: 'bubble', say: 'blub' },
      { re: /(what|huh|wait)$/i, mood: 'confused', dur: 2.0, say: '...oh' },
    ],
    shiba: [
      { re: /(good|nice|yes|yay|woof|bork)$/i, mood: 'excited', dur: 2.2, idle: 'wag', say: 'WOW' },
      { re: /(walk|ball|treat|park)$/i, mood: 'starstruck', dur: 2.4, idle: 'wag', say: '!!!' },
    ],
    bunny: [
      { re: /(carrot|hop|sorry|oops)$/i, mood: 'happy', dur: 2.0, say: 'its ok' },
      { re: /(fast|speed|quick|rush)$/i, mood: 'panic', dur: 1.8, idle: 'nosetwitch' },
    ],
    dragon: [
      { re: /(fire|burn|hot|dragon|rawr)$/i, mood: 'smug', dur: 2.2, emit: 'smoke', say: 'RAWR' },
      { re: /(gold|treasure|hoard|mine)$/i, mood: 'rich', dur: 2.4, emit: 'coin', say: 'MINE' },
    ],
    capybara: [
      { re: /(chill|relax|calm|vibe|hot spring|orange)$/i, mood: 'happy', dur: 2.6, say: 'mm.' },
      { re: /(stress|deadline|urgent|asap)$/i, mood: 'neutral', dur: 2.4, say: 'it is fine.' },
    ],
    penguin: [
      { re: /(ice|cold|snow|fish|noot)$/i, mood: 'excited', dur: 2.0, say: 'NOOT' },
      { re: /(q|queue)$/i, mood: 'upset', dur: 1.6, say: 'must you' },
    ],
    redpanda: [
      { re: /(steal|sneak|hide|snack|bamboo)$/i, mood: 'smug', dur: 2.2, say: 'heehee' },
      { re: /(where|missing|lost|gone)$/i, mood: 'surprised', dur: 2.0, say: 'no idea' },
    ],
  };

  /* -----------------------------------------------------------------
     SECRET SEQUENCES — longer patterns with bigger payoffs
     ----------------------------------------------------------------- */
  const SEQUENCES = [
    {
      id: 'konami', name: 'The Old Code',
      keys: ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'],
      mood: 'starstruck', dur: 4, emit: 'confetti', say: 'WHOA', reward: { crates: 1, points: 5000 },
    },
    { id: 'name', name: 'On A First-Name Basis', text: true, mood: 'love', dur: 3, emit: 'heart', say: 'thats me!', reward: { points: 1500 } },
    { id: 'sudo', name: 'Elevated Privileges', re: /sudo $/i, mood: 'smug', dur: 2.5, say: 'no.', reward: { points: 400 } },
    { id: 'thanks', name: 'Manners', re: /(thanks|thank you|ty)$/i, mood: 'love', dur: 2.5, emit: 'heart', say: 'anytime', reward: { points: 600 } },
    { id: 'rm', name: 'Careful Now', re: /rm -rf$/i, mood: 'panic', dur: 3, emit: 'sweat', say: 'PLEASE DONT', reward: { points: 800 } },
    { id: 'hello_world', name: 'Hello, World', re: /hello,? world$/i, mood: 'proud', dur: 3, emit: 'confetti', say: 'HI WORLD', reward: { points: 1200 } },
    { id: 'lorem', name: 'Placeholder Enjoyer', re: /lorem ipsum$/i, mood: 'confused', dur: 2.5, say: 'is that latin', reward: { points: 500 } },
    { id: 'qwerty', name: 'Home Row Tourist', re: /qwertyuiop$/i, mood: 'dizzy', dur: 2.5, say: 'ok', reward: { points: 700 } },
    { id: 'asdf', name: 'Warming Up', re: /asdfasdf$/i, mood: 'confused', dur: 2, say: 'are you ok', reward: { points: 300 } },
    { id: 'nevergonna', name: 'Never Gonna', re: /never gonna give you up$/i, mood: 'laugh', dur: 4, emit: 'note', say: 'RUDE', reward: { crates: 1 } },
    { id: 'the_answer', name: 'The Answer', re: /(^|\D)42$/, mood: 'smug', dur: 2.5, say: 'obviously', reward: { points: 420 } },
    { id: 'poem', name: 'Poet', re: /roses are red$/i, mood: 'love', dur: 3, emit: 'heart', say: 'go on', reward: { points: 900 } },
  ];

  /* -----------------------------------------------------------------
     ANIMATOR
     ----------------------------------------------------------------- */
  function rest() {
    return {
      bob: 0, squash: 0, tilt: 0, earWob: 0, look: 0, blush: 0, energy: 0,
      armLift: [0, 0], tailFrame: 2, eyes: null, mouth: null, brow: null, wink: false,
    };
  }

  function Animator() {
    this.t = 0;
    this.energy = 0;          // 0..1 typing intensity
    this.squashT = 0;
    this.hand = 0;
    this.blinkT = 1.5;
    this.blinking = 0;
    this.look = 0; this.lookTarget = 0;
    this.earWob = 0; this.earVel = 0;
    this.tailPhase = 0; this.tailBoost = 0;
    this.idleTime = 0;
    this.mood = null; this.moodT = 0;
    this.idle = null; this.idleT = 0; this.nextIdle = 4 + Math.random() * 4;
    this.buf = '';
    this.keyLog = [];
    this.shake = 0;
    this.wink = 0;
    this.fx = [];
    this.floaters = [];
    this.bubble = null;
    this.keyGlow = new Float32Array(26);
    this.spaceGlow = 0;
    /* The last second of keystrokes, as {i, space, seed, age}. The glow ring
       says *how lit* a cap is; this says a key was struck just now, at that
       cap, which is what a board needs to fire something off. */
    this.strokes = [];
    this.out = rest();
    this.onSequence = null;   // set by the app
    this.onTrigger = null;
  }

  Animator.prototype.setMood = function (m, dur) {
    if (!MOODS[m]) return;
    this.mood = m; this.moodT = dur || 1.6;
  };
  Animator.prototype.say = function (text, dur) {
    this.bubble = { text: text, life: dur || 2.2, max: dur || 2.2 };
  };
  Animator.prototype.playIdle = function (name) {
    if (!IDLES[name]) return;
    this.idle = name; this.idleT = 0;
  };

  /**
   * Settle down and write a journal entry. Not an IDLES routine, because the
   * pose has to last exactly as long as the text takes to appear rather than
   * a fixed duration.
   */
  Animator.prototype.startJournal = function (text) {
    const s = String(text || '');
    if (!s) return;
    this.journal = { text: s, shown: 0, total: s.length, hold: 3.6 };
    this.idle = null;
    this.mood = null; this.moodT = 0;
  };

  Animator.prototype.emit = function (kind, n, opts) {
    opts = opts || {};
    const R = TB.render;
    const ox = opts.x === undefined ? SP.HX + 18 : opts.x;
    const oy = opts.y === undefined ? SP.HY - 12 : opts.y;
    for (let i = 0; i < (n || 1); i++) {
      this.fx.push({
        kind: kind,
        x: ox + (Math.random() - .5) * (opts.spread || 22),
        y: oy + (Math.random() - .5) * 8,
        vx: (Math.random() - .5) * (opts.vx || 14),
        vy: opts.vy === undefined ? -(8 + Math.random() * 14) : opts.vy,
        g: opts.g === undefined ? 6 : opts.g,
        life: opts.life || (.8 + Math.random() * .7),
        tint: opts.tint,
      });
    }
    if (this.fx.length > 90) this.fx.splice(0, this.fx.length - 90);
  };

  Animator.prototype.floater = function (text, color, x, y) {
    this.floaters.push({
      text: text, color: color || '#ffd970',
      x: x === undefined ? SP.HX + 18 + (Math.random() - .5) * 18 : x,
      y: y === undefined ? SP.HY - 4 : y,
      vy: -13 - Math.random() * 6, life: 1.1,
    });
    if (this.floaters.length > 26) this.floaters.shift();
  };

  /** Called for every keystroke. `ch` is a printable char, or a key name. */
  Animator.prototype.key = function (ch, sp, isPrintable) {
    // going back to work finishes the thought rather than cutting it off
    if (this.journal) {
      this.journal.shown = this.journal.total;
      this.journal.hold = Math.min(this.journal.hold, 1.1);
    }
    this.idleTime = 0; this.idle = null;
    this.energy = Math.min(1, this.energy + .38);
    this.squashT = .12;
    this.hand ^= 1;
    this.earVel += 1.8;
    this.tailBoost = Math.max(this.tailBoost, 1.6);

    // key glow ring on the little on-screen keyboard. Space gets its own
    // channel rather than being folded into the letter ring, where it landed
    // on a random cap and lit like any other key.
    let idx = -1;
    if (ch === ' ') {
      this.spaceGlow = 1;
    } else {
      const code = (isPrintable ? ch.toLowerCase().charCodeAt(0) - 97 : 12);
      idx = ((code % 26) + 26) % 26;
      this.keyGlow[idx] = 1;
    }
    this.strokes.push({ i: idx, space: idx < 0, seed: Math.random(), age: 0 });
    if (this.strokes.length > 16) this.strokes.shift();

    // rolling text buffer for word triggers
    if (isPrintable) this.buf = (this.buf + ch).slice(-40);
    else if (ch === 'Backspace') this.buf = this.buf.slice(0, -1);
    else if (ch === 'Enter' || ch === 'Escape') this.buf = '';

    this.keyLog.push(ch);
    if (this.keyLog.length > 20) this.keyLog.shift();

    return this.checkTriggers(sp);
  };

  Animator.prototype.checkTriggers = function (sp) {
    // ---- secret sequences first (they outrank word triggers) ----
    for (const s of SEQUENCES) {
      let hit = false;
      if (s.keys) {
        const n = s.keys.length;
        if (this.keyLog.length >= n) {
          hit = true;
          for (let i = 0; i < n; i++) {
            const k = this.keyLog[this.keyLog.length - n + i];
            if (String(k).toLowerCase() !== String(s.keys[i]).toLowerCase()) { hit = false; break; }
          }
        }
      } else if (s.text) {
        hit = new RegExp(sp.name + '$', 'i').test(this.buf);
      } else if (s.re) {
        hit = s.re.test(this.buf);
      }
      if (hit) {
        this.buf = ''; this.keyLog.length = 0;
        this.setMood(s.mood, s.dur);
        if (s.say) this.say(s.say, s.dur);
        if (s.emit) this.emit(s.emit, 12, { spread: 30, life: 1.4 });
        return { sequence: s };
      }
    }
    // ---- word triggers ----
    const list = (SPECIES_TRIGGERS[sp.id] || []).concat(GLOBAL_TRIGGERS);
    for (const tr of list) {
      const m = this.buf.match(tr.re);
      if (!m) continue;
      // hand back which word actually matched, so the journal can tally
      // known triggers without anything ever inspecting raw input
      const word = String(m[1] || m[0] || '').toLowerCase();
      this.buf = '';
      this.setMood(tr.mood, tr.dur);
      if (tr.say) this.say(tr.say, tr.dur);
      if (tr.idle) this.playIdle(tr.idle);
      if (tr.emit) this.emit(tr.emit, 6, { spread: 24 });
      return { trigger: tr, word: word };
    }
    return null;
  };

  Animator.prototype.update = function (dt, sp, ctx) {
    ctx = ctx || {};
    this.t += dt;
    this.energy = Math.max(0, this.energy - dt * 1.3);
    this.squashT = Math.max(0, this.squashT - dt);
    this.idleTime += dt;
    if (this.moodT > 0) { this.moodT -= dt; if (this.moodT <= 0) this.mood = null; }
    if (this.bubble) { this.bubble.life -= dt; if (this.bubble.life <= 0) this.bubble = null; }
    if (this.wink > 0) this.wink -= dt;
    this.shake = Math.max(0, this.shake - dt * 8);

    // ear spring
    this.earVel += (0 - this.earWob) * 40 * dt;
    this.earVel *= Math.pow(0.015, dt);
    this.earWob += this.earVel * dt;

    // tail
    this.tailBoost = Math.max(0, this.tailBoost - dt * 1.4);
    this.tailPhase += dt * (1.6 + this.energy * 5 + this.tailBoost * 3);

    // blinking
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinking = .13; this.blinkT = 1.8 + Math.random() * 4.2; }
    this.blinking = Math.max(0, this.blinking - dt);

    // look-around while idle
    if (this.idleTime > 2 && Math.random() < dt * .5) this.lookTarget = [-1, 0, 1, 0][(Math.random() * 4) | 0];
    if (this.idleTime < .8) this.lookTarget = 0;
    this.look += (this.lookTarget - this.look) * Math.min(1, dt * 6);

    // key glow decay — the long key holds a little longer than the letters,
    // so a space still reads as a beat between words at speed
    for (let i = 0; i < this.keyGlow.length; i++) this.keyGlow[i] = Math.max(0, this.keyGlow[i] - dt * 2.6);
    this.spaceGlow = Math.max(0, this.spaceGlow - dt * 1.9);
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      if ((this.strokes[i].age += dt) > 1) this.strokes.splice(i, 1);
    }

    // ---- idle routine scheduling ----
    if (this.idle) {
      this.idleT += dt;
      if (this.idleT >= IDLES[this.idle].dur) { this.idle = null; this.nextIdle = 3 + Math.random() * 5; }
    } else if (this.idleTime > 2.5 && !this.mood) {
      this.nextIdle -= dt;
      if (this.nextIdle <= 0) {
        const pool = sp.idle || ['blinkslow'];
        this.playIdle(pool[(Math.random() * pool.length) | 0]);
      }
    }

    // ---- particles ----
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const p = this.fx[i];
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
      if (p.life <= 0) this.fx.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt; f.y += f.vy * dt; f.vy *= Math.pow(.2, dt);
      if (f.life <= 0) this.floaters.splice(i, 1);
    }

    // ================= compose the output pose =================
    const a = this.out;
    a.bob = 0; a.squash = 0; a.tilt = 0; a.earWob = this.earWob;
    a.blush = 0; a.wink = this.wink > 0;
    a.eyes = null; a.mouth = null; a.brow = null;
    a.armLift = [0, 0];
    a.energy = this.energy;
    a.noBlink = false; a.emit = null; a.tailBoost = 0; a.shake = 0; a.writing = false;
    a.lookTarget = this.lookTarget;

    // base: typing
    if (this.energy > .05) {
      a.armLift[this.hand] = -4 - Math.round(this.energy * 2);
      a.armLift[1 - this.hand] = -1;
      a.bob = Math.sin(this.t * 22) > 0 ? -1 : 0;
      if (this.energy > .5) a.blush = Math.min(.6, (this.energy - .5) * 1.4);
    }
    if (this.squashT > 0) a.squash = 1;

    // mood face
    const moodName = this.mood || (this.energy > .35 ? 'typing' : this.idleTime > 26 ? 'asleep' : this.idleTime > 14 ? 'sleepy' : 'neutral');
    const M = MOODS[moodName] || MOODS.neutral;
    a.eyes = M.eyes; a.mouth = M.mouth; a.brow = M.brow;
    if (M.blush) a.blush = Math.max(a.blush, M.blush);

    // focus mode from a context multiplier (e.g. Claude window)
    if (ctx.focus && !this.mood && this.energy > .1) { a.brow = 'focus'; a.eyes = 'squint'; }

    // idle routine on top
    if (this.idle) {
      const I = IDLES[this.idle];
      I.run(a, Math.min(1, this.idleT / I.dur));
      if (a.emit) { this.emit(a.emit, 2, { spread: 12, vy: -10, g: 2, life: 1.4 }); a.emit = null; }
      if (a.tailBoost) this.tailBoost = Math.max(this.tailBoost, a.tailBoost);
      if (a.shake) this.shake = a.shake;
      if (a.lookTarget !== undefined) this.lookTarget = a.lookTarget;
    }

    // ---- writing in the journal, which overrides everything else ----
    if (this.journal) {
      const j = this.journal;
      if (j.shown < j.total) j.shown = Math.min(j.total, j.shown + dt * 32);
      else j.hold -= dt;
      if (j.hold <= 0) { this.journal = null; }
      else {
        a.writing = true;
        a.bob += 2; a.tilt += 0.9;
        a.eyes = 'squint'; a.mouth = 'tight'; a.brow = 'focus';
        a.armLift[0] = Math.round(-5 + Math.sin(this.t * 24) * 2);   // scribbling
        a.armLift[1] = -1;
        a.noBlink = false;
      }
    }

    // blink wins over most eye states
    if (this.blinking > 0 && !a.noBlink && !['heart', 'star', 'dead', 'dizzy', 'money'].includes(a.eyes)) a.eyes = 'blink';

    a.look = this.look;
    a.tailFrame = 2 + Math.sin(this.tailPhase) * 2;
    if (this.shake > 0) a.tilt += (Math.random() - .5) * this.shake;
    return a;
  };

  TB.anim = {
    MOODS: MOODS, IDLES: IDLES, SEQUENCES: SEQUENCES,
    GLOBAL_TRIGGERS: GLOBAL_TRIGGERS, SPECIES_TRIGGERS: SPECIES_TRIGGERS,
    Animator: Animator, rest: rest,
  };
})(window.TB = window.TB || {});
