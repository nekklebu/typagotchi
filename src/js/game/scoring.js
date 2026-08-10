/* =============================================================
   scoring.js — points, combo, flow, context, levels
   -------------------------------------------------------------
   The design goal: reward *sustained, rhythmic, accurate* typing
   rather than raw speed or key-mashing. Nothing is ever lost —
   the combo decays, it never punishes — but the multipliers only
   get big if you're genuinely in a groove.

       points = base x combo x flow x context x accuracy x perks
   ============================================================= */
(function (TB) {
  'use strict';

  // ---- tuning ------------------------------------------------------
  const K = {
    baseValue: 1,
    navValue: 0.25,          // arrows / modifiers still count a little
    mashFloor: 0.15,         // value of the 7th+ identical key in a row
    mashAfter: 6,
    comboCap: 300,
    comboPerPoint: 0.01,     // combo 300 -> x4.0
    comboGrace: 1.2,         // seconds before decay starts
    comboDecay: 25,          // combo points lost per second
    flowSamples: 24,
    flowMax: 0.8,            // flow tops out at x1.8
    accWindow: 200,
    wordMin: 3,
    milestones: [25, 50, 100, 150, 200, 250, 300],
    idleRate: 0.25,          // points/sec while open and idle
    awayRate: 0.15,          // points/sec while the app was closed
    awayCapHours: 8,
  };

  // ---- context (active window) multipliers -------------------------
  const DEFAULT_RULES = [
    { id: 'claude', label: 'Claude', mult: 3.0, color: '#d97757', match: ['claude'] },
    { id: 'editor', label: 'Code', mult: 2.0, color: '#7ee0c0', match: ['visual studio code', 'vscode', 'cursor', 'sublime text', 'neovim', 'jetbrains', 'intellij', 'pycharm', 'webstorm', 'goland', 'rider', 'zed', 'android studio'] },
    { id: 'terminal', label: 'Terminal', mult: 1.8, color: '#9fd8ff', match: ['powershell', 'command prompt', 'windows terminal', 'cmd.exe', 'git bash', 'wsl', 'ubuntu'] },
    { id: 'writing', label: 'Writing', mult: 1.5, color: '#ffd970', match: ['obsidian', 'notion', 'word', 'google docs', 'notepad', 'typora', 'logseq', 'scrivener', 'bear'] },
    { id: 'chat', label: 'Chat', mult: 1.2, color: '#c2b4ee', match: ['slack', 'discord', 'microsoft teams', 'telegram', 'whatsapp'] },
    { id: 'browser', label: 'Browsing', mult: 1.0, color: '#b9c2d6', match: ['chrome', 'firefox', 'edge', 'brave', 'arc', 'safari'] },
    { id: 'gaming', label: 'Gaming', mult: 0.4, color: '#8f95ad', match: ['steam', 'epic games', 'battle.net'] },
  ];

  function rules() {
    const s = TB.state.get();
    return (s.settings.contextRules && s.settings.contextRules.length) ? s.settings.contextRules : DEFAULT_RULES;
  }
  /** Resolve a window title to a context rule. Titles are matched lowercase, first hit wins. */
  function classify(title) {
    if (!title) return { id: 'none', label: 'Idle', mult: 1, color: '#8f95ad' };
    const t = String(title).toLowerCase();
    for (const r of rules()) {
      for (const m of r.match) if (t.indexOf(m) !== -1) return r;
    }
    return { id: 'other', label: 'Elsewhere', mult: 1, color: '#8f95ad' };
  }

  // ---- levels -------------------------------------------------------
  /*
   * Levels are the game's main crate faucet — one crate per level, better
   * ones every 2nd/5th/10th — so this curve, not the shop prices, sets the
   * pace of the whole collection.
   *
   * A heavy ~10k-keystroke day is worth roughly half a million points once
   * the multipliers are stacking, so the curve has to be steep to match:
   *   lv10 ≈ 1 day · lv20 ≈ 1 week · lv30 ≈ 2.5 weeks
   *   lv50 ≈ 3 months · lv100 ≈ well over a year
   * A companion you raise over months rather than an afternoon.
   */
  function xpForLevel(n) { return Math.round(1500 * Math.pow(n, 2.6)); }
  function levelFromXp(xp) {
    let n = 1;
    while (n < 200 && xp >= xpForLevel(n + 1)) n++;
    return n;
  }
  function levelProgress(xp) {
    const lv = levelFromXp(xp);
    const a = xpForLevel(lv), b = xpForLevel(lv + 1);
    return { level: lv, into: xp - a, need: b - a, pct: Math.max(0, Math.min(1, (xp - a) / (b - a))) };
  }

  // ---- the live scorer ----------------------------------------------
  function Scorer() {
    this.combo = 0;
    this.comboIdle = 0;
    this.bestCombo = 0;
    this.peakRun = 0;         // highest combo in the *current* run — gates milestones
    this.now = () => Date.now();   // overridable so tests can drive a fake clock
    this.intervals = [];
    this.lastKeyAt = 0;
    this.lastKey = null;
    this.repeat = 0;
    this.accBuf = [];         // 1 = good, 0 = correction
    this.word = '';
    this.recentChars = [];    // {t, n} for the rolling WPM window
    this.session = {
      points: 0, keys: 0, chars: 0, words: 0, errors: 0,
      startedAt: Date.now(), typingMs: 0, bestCombo: 0, bestWpm: 0,
    };
    this.context = { id: 'none', label: 'Idle', mult: 1, color: '#8f95ad' };
    this.idleAccum = 0;
    this.nineLivesAt = 0;     // cat perk cooldown
  }

  Scorer.prototype.setContext = function (title) {
    const s = TB.state.get();
    this.context = s.settings.contextEnabled ? classify(title) : { id: 'off', label: 'Manual', mult: 1, color: '#8f95ad' };
    return this.context;
  };
  Scorer.prototype.forceContext = function (rule) { this.context = rule; };

  // -- derived multipliers -------------------------------------------
  Scorer.prototype.comboMult = function () {
    return 1 + Math.min(this.combo, K.comboCap) * K.comboPerPoint;
  };
  /** Rhythm consistency: low variance between keystrokes == "in flow". */
  Scorer.prototype.flow = function () {
    const n = this.intervals.length;
    if (n < 12) return 0;
    let sum = 0;
    for (const v of this.intervals) sum += v;
    const mean = sum / n;
    if (mean < 55 || mean > 700) return 0;          // too fast to be real, or too slow to be rhythm
    let vsum = 0;
    for (const v of this.intervals) vsum += (v - mean) * (v - mean);
    const cv = Math.sqrt(vsum / n) / mean;          // coefficient of variation
    return Math.max(0, Math.min(1, 1 - cv / 0.62));
  };
  Scorer.prototype.flowMult = function () { return 1 + this.flow() * K.flowMax; };

  Scorer.prototype.accuracy = function () {
    if (this.accBuf.length < 20) return 1;
    let good = 0;
    for (const v of this.accBuf) good += v;
    return good / this.accBuf.length;
  };
  Scorer.prototype.accMult = function () {
    const a = this.accuracy();
    return a >= 0.98 ? 1.3 : a >= 0.95 ? 1.15 : a >= 0.90 ? 1.0 : a >= 0.80 ? 0.95 : 0.9;
  };

  /** Rolling 30-second words-per-minute. */
  Scorer.prototype.wpm = function () {
    const now = this.now(), cut = now - 30000;
    while (this.recentChars.length && this.recentChars[0].t < cut) this.recentChars.shift();
    if (this.recentChars.length < 4) return 0;
    const span = (now - this.recentChars[0].t) / 60000;
    if (span < 0.02) return 0;
    return Math.min(400, Math.round((this.recentChars.length / 5) / span));
  };

  Scorer.prototype.perkMult = function (sp, comp) {
    let m = 1;
    switch (sp.perk.id) {
      case 'night_owl': {
        const h = new Date().getHours();
        if (h >= 22 || h < 4) m *= 1.25;
        break;
      }
      case 'such_speed': {
        const w = this.wpm();
        if (w > 60) m *= 1 + Math.min(0.6, (w - 60) * 0.01);
        break;
      }
      case 'hoard': m *= 1.10; break;
      case 'precision': if (this.accuracy() >= 0.97) m *= 1.5; break;
      default: break;
    }
    return m;
  };

  Scorer.prototype.totalMult = function (sp, comp) {
    const lvl = 1 + (comp ? comp.level : 1) * 0.02;
    return this.comboMult() * this.flowMult() * this.context.mult * this.accMult() * this.perkMult(sp, comp) * lvl;
  };

  // -- the main hook --------------------------------------------------
  /**
   * Register a keystroke. Returns an event describing what happened so the
   * app can drive FX/audio without recomputing anything.
   */
  Scorer.prototype.key = function (ch, isPrintable, sp, comp) {
    const now = this.now();
    const ev = { points: 0, wordBonus: 0, milestone: 0, word: null, lucky: false, correction: false };

    // ---- inter-key interval (feeds flow) ----
    if (this.lastKeyAt) {
      const dt = now - this.lastKeyAt;
      if (dt < 2000) {
        this.intervals.push(dt);
        if (this.intervals.length > K.flowSamples) this.intervals.shift();
      } else {
        this.intervals.length = 0;
      }
    }
    this.lastKeyAt = now;

    // ---- anti-mash ----
    if (ch === this.lastKey) this.repeat++; else this.repeat = 0;
    this.lastKey = ch;
    const mash = this.repeat >= K.mashAfter ? K.mashFloor : 1;

    // ---- accuracy bookkeeping ----
    const isCorrection = (ch === 'Backspace' || ch === 'Delete');
    this.accBuf.push(isCorrection ? 0 : 1);
    if (this.accBuf.length > K.accWindow) this.accBuf.shift();
    if (isCorrection) {
      ev.correction = true;
      this.session.errors++;
      // Nine Lives: the cat forgives the first slip each minute
      const forgiven = sp.perk.id === 'nine_lives' && (now - this.nineLivesAt > 60000);
      if (forgiven) this.nineLivesAt = now;
      else this.combo = Math.max(this.comboFloor(sp), this.combo - 12);
    }

    // ---- combo ----
    // Holding a key down must not build combo, otherwise the cheapest
    // strategy in the game is to lean on a single key.
    if (!isCorrection && mash === 1) {
      const gain = sp.perk.id === 'skitter' ? 1.5 : 1;
      this.combo = Math.min(K.comboCap, this.combo + gain);
      // Milestones are gated on the peak of the *current* run, so a capped
      // combo pays its bonus once rather than on every subsequent keystroke.
      for (const m of K.milestones) {
        if (this.combo >= m && this.peakRun < m) { ev.milestone = m; break; }
      }
      this.peakRun = Math.max(this.peakRun, this.combo);
    }
    this.comboIdle = 0;
    this.bestCombo = Math.max(this.bestCombo, Math.floor(this.combo));
    this.session.bestCombo = Math.max(this.session.bestCombo, Math.floor(this.combo));

    // ---- value ----
    const base = (isPrintable ? K.baseValue : K.navValue) * mash;
    let pts = base * this.totalMult(sp, comp);

    // Sticky Paws: occasional double
    if (sp.perk.id === 'sticky_paws' && Math.random() < 0.03) { pts *= 2; ev.lucky = true; }

    // ---- word completion ----
    if (isPrintable) {
      this.session.chars++;
      this.recentChars.push({ t: now });
      if (/[a-z0-9'\-]/i.test(ch)) {
        this.word += ch;
      } else {
        if (this.word.length >= K.wordMin) {
          ev.word = this.word;
          const len = Math.min(20, this.word.length);
          ev.wordBonus = Math.round((len * len / 2) * this.totalMult(sp, comp));
          this.session.words++;
        }
        this.word = '';
      }
    } else if (ch === 'Backspace') {
      this.word = this.word.slice(0, -1);
    } else if (ch === 'Enter' || ch === 'Escape' || ch === 'Tab') {
      if (this.word.length >= K.wordMin) {
        ev.word = this.word;
        const len = Math.min(20, this.word.length);
        ev.wordBonus = Math.round((len * len / 2) * this.totalMult(sp, comp));
        this.session.words++;
      }
      this.word = '';
    }

    // ---- milestone burst ----
    if (ev.milestone) {
      const burst = sp.perk.id === 'leapfrog' ? 2 : 1.5;
      ev.milestonePoints = Math.round(ev.milestone * 8 * burst * this.context.mult);
    }

    ev.points = Math.round(pts) + ev.wordBonus + (ev.milestonePoints || 0);
    this.session.points += ev.points;
    this.session.keys++;
    this.session.bestWpm = Math.max(this.session.bestWpm, this.wpm());
    return ev;
  };

  /** Combo floor — the capybara never drops all the way to zero. */
  Scorer.prototype.comboFloor = function (sp) {
    return sp.perk.id === 'unbothered' ? Math.max(0, this.bestCombo * 0.25) : 0;
  };

  /** Per-frame decay + idle trickle. Returns idle points earned this tick. */
  Scorer.prototype.tick = function (dt, sp, comp) {
    this.comboIdle += dt;
    if (this.comboIdle > K.comboGrace && this.combo > 0) {
      const rate = K.comboDecay * (sp.perk.id === 'skitter' ? 1.5 : 1);
      this.combo = Math.max(this.comboFloor(sp), this.combo - rate * dt);
      this.peakRun = Math.min(this.peakRun, this.combo);   // milestones can be earned again next run
    }
    if (this.comboIdle > 2.5) this.intervals.length = 0;

    let idlePts = 0;
    if (TB.state.get().settings.idleTrickle && this.comboIdle > 4) {
      const mult = sp.perk.id === 'regen' ? 2 : 1;
      this.idleAccum += K.idleRate * Math.sqrt(comp ? comp.level : 1) * mult * dt;
      if (this.idleAccum >= 1) {
        idlePts = Math.floor(this.idleAccum);
        this.idleAccum -= idlePts;
      }
    }
    return idlePts;
  };

  /** Points the companion earned while the app was closed. */
  function awayEarnings(lastSeen, level, sp) {
    const secs = Math.max(0, Math.min(K.awayCapHours * 3600, (Date.now() - lastSeen) / 1000));
    if (secs < 120) return { points: 0, secs: 0 };
    const mult = sp && sp.perk.id === 'regen' ? 2 : 1;
    return { points: Math.round(K.awayRate * Math.sqrt(level) * mult * secs), secs: secs };
  }

  TB.scoring = {
    K: K, DEFAULT_RULES: DEFAULT_RULES, rules: rules, classify: classify,
    Scorer: Scorer, xpForLevel: xpForLevel, levelFromXp: levelFromXp,
    levelProgress: levelProgress, awayEarnings: awayEarnings,
  };
})(window.TB = window.TB || {});
