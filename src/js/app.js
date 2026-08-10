/* =============================================================
   app.js — bootstrap + main loop
   ============================================================= */
(function (TB) {
  'use strict';
  const el = id => document.getElementById(id);

  const App = {
    scorer: null,
    anim: null,
    lastFrame: 0,
    typingMsAccum: 0,
    comboText: null,
    comboPulse: 1,
    contextTimer: 0,
    saveTimer: 0,
    sessionStart: Date.now(),
    voiceTimer: 40 + Math.random() * 60,
    lastMoodSeen: null,
    idleMouse: 0,
    sparkleTimer: 1,
    runMs: 0,
    journalQueue: [],
    journalCooldown: 8,
    museCooldown: 300,      // never in the first five minutes of a session
    musePending: false,
  };

  /* Moods worth vocalising. Everything else stays quiet so the voice
     lands as a moment rather than a constant. */
  const VOCAL = ['excited', 'laugh', 'love', 'starstruck', 'proud', 'upset', 'angry', 'panic', 'surprised', 'rich'];

  TB.DEBUG = !!(window.buddy && window.buddy.debug);

  // ---------------------------------------------------------------
  function boot() {
    TB.state.load();
    const s = TB.state.get();

    TB.render.init(el('pet'));
    TB.render.setScale(s.settings.scale);

    // Audio is built lazily on first sound, not here — an AudioContext created
    // before any user gesture starts suspended, and eager creation was showing
    // up as "AudioContext encountered an error from the audio device".
    TB.audio.setVolume(s.sound.volume);
    TB.audio.setEnabled(s.sound.enabled);
    TB.audio.setVoiceVolume(s.sound.voiceVolume);
    TB.audio.setVoiceEnabled(s.sound.voiceEnabled);
    if (TB.state.owns('sound', s.sound.pack)) TB.audio.setPack(s.sound.pack);

    applyChromeMode();

    App.scorer = new TB.scoring.Scorer();
    App.anim = new TB.anim.Animator();
    App.journalist = new TB.journal.Journalist();

    TB.ui.init(App);

    // a save that failed to load shouldn't vanish silently
    const issue = TB.state.issue();
    if (issue && issue.code === 'tampered') {
      setTimeout(() => TB.ui.toast('Your save had been modified — it was refused. Starting fresh.', '', 7000), 900);
    } else if (issue && issue.code === 'unreadable') {
      setTimeout(() => TB.ui.toast('Save file could not be read. Starting fresh.', '', 6000), 900);
    }

    validatePalette();
    dayStreak();
    awayReport();
    s.stats.sessions++;
    TB.state.save();

    const mode = TB.input.start(onKey);
    if (mode === 'local') {
      el('dragHint').textContent = 'browser mode — only counts keys typed here';
    }

    // window controls (the window is frameless so we provide our own)
    if (window.buddy) {
      el('minBtn').onclick = () => window.buddy.minimize();
      el('closeBtn').onclick = () => { flushSession(); TB.state.save(true); window.buddy.close(); };
      window.buddy.onHookError(msg => {
        TB.ui.toast('Global key hook unavailable — only this window counts.', '', 6000);
        console.warn('hook error:', msg);
      });
    } else {
      el('minBtn').classList.add('hidden');
      el('closeBtn').classList.add('hidden');
    }

    // desktop bridge
    if (window.buddy) {
      window.buddy.setAlwaysOnTop(s.settings.alwaysOnTop);
      window.buddy.setClickThrough(s.settings.clickThrough);
      // asserted at boot like the others, so the saved preference and what
      // Windows actually does cannot drift apart unnoticed
      window.buddy.setLaunchOnLogin(!!s.settings.launchOnLogin);
      // the capture buffer starts off in main; only the save file can turn it on
      if (window.buddy.museEnable) {
        window.buddy.museEnable(!!s.settings.museEnabled);
        if (s.settings.museModel) window.buddy.museSetModel(s.settings.museModel);
      }
      App.resizeWindow();
      window.buddy.onWindowTitle(title => {
        const prev = App.scorer.context.id;
        const c = App.scorer.setContext(title);
        if (c.id !== prev) onContextChanged(c);
      });
      window.buddy.onToggleMenu(() => TB.ui.isOpen() ? TB.ui.close() : TB.ui.open());
      window.buddy.onClickThrough((v, key) => {
        document.body.classList.toggle('through', !!v);
        TB.state.get().settings.clickThrough = !!v;   // the hotkey can change it too
        TB.state.save();
        TB.ui.refresh();
        // Say the way out while there still is one — with clicks passing
        // through, this key and the tray icon are the only ways back.
        if (v) TB.ui.toast(key ? 'Click-through on — ' + key + ' to turn it off' : 'Click-through on — use the tray icon to turn it off', 'gold', 5200);
      });
      window.buddy.onPlatform(p => { App.platform = p; });
    } else {
      el('ctxBadge').classList.add('hidden');
    }

    // chrome auto-fade: wake on any pointer activity, dim after a few still seconds
    const wake = () => { App.idleMouse = 0; document.body.classList.remove('idle'); };
    ['pointermove', 'pointerdown', 'wheel'].forEach(ev => window.addEventListener(ev, wake));

    // the companion notes that you're back before anything else happens
    setTimeout(() => noteIt('onSessionStart', [s.active, s]), 3200);

    // first-run greeting
    const sp = TB.species.SPECIES[s.active];
    setTimeout(() => {
      App.anim.setMood('happy', 2.4);
      App.anim.say(s.stats.sessions <= 1 ? 'hi!' : pick(sp.lines), 3);
    }, 700);

    syncCompanion();
    syncWallet();
    App.lastFrame = performance.now();
    requestAnimationFrame(frame);
    console.log('[buddy] ready — ' + sp.name + ' the ' + sp.kind + ', input=' + mode +
      ', species=' + TB.species.ORDER.length + ', catalogue=' + TB.loot.catalogue().length);
    if (TB.DEBUG) {
      // Measured late: resizeForScale round-trips through IPC, so anything
      // sampled immediately after boot reflects the pre-resize layout.
      setTimeout(() => {
        const r = el('menuBtn').getBoundingClientRect();
        console.log('[buddy] menuBtn ' + Math.round(r.left + r.width / 2) + ',' +
          Math.round(r.top + r.height / 2) + ' win=' + window.innerWidth + 'x' + window.innerHeight);
      }, 1400);
      document.addEventListener('mousedown', e => {
        const t = e.target;
        console.log('[buddy] mousedown ' + e.clientX + ',' + e.clientY +
          ' target=' + (t.id || t.tagName + '.' + t.className));
      }, true);
    }

    window.addEventListener('beforeunload', () => {
      flushSession();
      TB.state.save(true);
    });
    // resume audio on the first real interaction (browser autoplay policy)
    const kick = () => { TB.audio.resume(); window.removeEventListener('pointerdown', kick); };
    window.addEventListener('pointerdown', kick);
  }

  const pick = a => a[(Math.random() * a.length) | 0];

  /* Run a Journalist hook and, if it actually wrote something, let you know
     quietly. The companion looks pleased with itself, which it should. */
  function noteIt(hook, args) {
    if (!App.journalist || !App.journalist[hook]) return null;
    const e = App.journalist[hook].apply(App.journalist, args);
    if (e) {
      // Queued rather than shown now: they write it down during your next
      // break in typing, so it reads as a pause for thought instead of a
      // notification interrupting your work.
      App.journalQueue.push(e.text);
      while (App.journalQueue.length > 4) App.journalQueue.shift();
      syncJournalDot();
      museUpgrade(e);
    }
    return e;
  }

  /**
   * Ask the embedded model to write this entry in the companion's own words.
   * The templated entry is already queued, so if the model is off, missing, or
   * slow, nothing is lost — this just swaps in better prose when it arrives.
   */
  function museUpgrade(entry) {
    const s = TB.state.get();
    if (!window.buddy || !s.settings.museEnabled || !window.buddy.museWrite) return;
    if (App.musePending) return;
    const before = entry.text;
    App.musePending = true;
    window.buddy.museWrite(s.active, museContext()).then(r => {
      App.musePending = false;
      if (!r || !r.ok || !r.text) return;
      TB.journal.replace(entry, r.text, true);
      const i = App.journalQueue.indexOf(before);
      if (i !== -1) App.journalQueue[i] = r.text;
      else if (App.anim.journal && App.anim.journal.text === before &&
        App.anim.journal.shown < 8) {
        App.anim.startJournal(r.text);        // barely started; swap it cleanly
      }
      TB.ui.refresh();
    }).catch(() => { App.musePending = false; });
  }

  /** An unprompted entry: no event behind it, just the session itself. */
  function museCompose() {
    const s = TB.state.get();
    App.musePending = true;
    App.museCooldown = 1500;                  // at most one every twenty-five minutes
    window.buddy.museWrite(s.active, museContext()).then(r => {
      App.musePending = false;
      if (!r || !r.ok || !r.text) {
        App.museCooldown = 180;               // nothing to say yet; ask again sooner
        return;
      }
      const e = TB.journal.store(s.active, 'muse', r.text, true);
      if (!e) return;
      App.journalQueue.push(e.text);
      syncJournalDot();
      TB.ui.refresh();
    }).catch(() => { App.musePending = false; App.museCooldown = 180; });
  }

  function museContext() {
    const s = TB.state.get();
    return {
      minutes: Math.max(1, Math.round((Date.now() - App.sessionStart) / 60000)),
      wpm: Math.round(App.scorer.wpm()),
      corrections: App.scorer.session.errors,
      hour: new Date().getHours(),
      // what this companion wrote last, so the diary has some memory of itself
      recent: TB.journal.all()
        .filter(e => e.sp === s.active)
        .slice(-4)
        .map(e => e.text),
    };
  }
  function syncJournalDot() {
    const d = el('journalDot');
    if (d) d.classList.toggle('hidden', TB.journal.unread() === 0);
  }
  App.syncJournalDot = syncJournalDot;

  // ---------------------------------------------------------------
  //  KEYSTROKE
  // ---------------------------------------------------------------
  function onKey(key, printable) {
    const s = TB.state.get();
    const sp = TB.species.SPECIES[s.active];
    const comp = TB.state.active();
    if (!sp || !comp) return;

    TB.audio.resume();
    TB.audio.key(key, printable);

    const ev = App.scorer.key(key, printable, sp, comp);
    const trig = App.anim.key(key, sp, printable);

    // ---- award points ----
    if (ev.points > 0) {
      s.points += ev.points;
      s.lifetimePoints += ev.points;
      comp.points += ev.points;
      comp.xp += ev.points;
      if (App.scorer.context.id === 'claude') s.stats.claudePoints = (s.stats.claudePoints || 0) + ev.points;
    }

    // ---- counters ----
    comp.keys++; s.stats.totalKeys++;
    s.stats.byHour[new Date().getHours()]++;
    if (printable) comp.chars++;
    if (ev.correction) comp.errors++;
    if (ev.word) { comp.words++; s.stats.totalWords++; }

    // ---- floaters ----
    if (s.settings.showFloaters) {
      if (ev.wordBonus > 0) App.anim.floater('+' + TB.ui.fmt(ev.points), ev.lucky ? '#ff8fb0' : '#ffd970');
      else if (ev.lucky) App.anim.floater('x2!', '#ff8fb0');
      else if (ev.points >= 12 && Math.random() < 0.3) App.anim.floater('+' + Math.round(ev.points), '#9fd8b0');
    }

    // ---- combo milestone ----
    if (ev.milestone) {
      App.comboText = ev.milestone + ' COMBO';
      App.comboPulse = 0;
      App.anim.setMood(ev.milestone >= 200 ? 'starstruck' : 'excited', 1.8);
      App.anim.emit(ev.milestone >= 200 ? 'star' : 'spark', 10, { spread: 34, life: 1.3 });
      App.anim.floater('+' + TB.ui.fmt(ev.milestonePoints || 0), '#ffcf6b');
      TB.audio.UI.milestone(ev.milestone);
      if (ev.milestone >= 100) TB.audio.voice(s.active, 'excited', true);
    }

    // ---- secrets / triggers ----
    if (trig && trig.sequence) {
      const sq = trig.sequence;
      if (!comp.sequencesFound[sq.id]) {
        comp.sequencesFound[sq.id] = Date.now();
        TB.ui.toast('Secret found: ' + sq.name, 'gold', 3600);
        if (sq.reward) {
          if (sq.reward.points) { s.points += sq.reward.points; s.lifetimePoints += sq.reward.points; comp.xp += sq.reward.points; App.anim.floater('+' + TB.ui.fmt(sq.reward.points), '#ffcf6b'); }
          if (sq.reward.crates) { TB.loot.award('cozy', sq.reward.crates); TB.ui.toast('+1 Cozy Crate', 'gold'); }
        }
        TB.audio.UI.reveal('rare');
        TB.audio.voice(s.active, sq.mood, true);
      }
    } else if (trig && trig.trigger) {
      comp.triggersSeen[trig.trigger.re.source] = 1;
      if (trig.word) noteIt('trigger', [trig.word, s.active]);
    }

    // ---- level up ----
    const lv = TB.scoring.levelFromXp(comp.xp);
    if (lv > comp.level) {
      const gained = lv - comp.level;
      comp.level = lv;
      App.anim.setMood('proud', 3);
      App.anim.say('LV ' + lv + '!', 3);
      App.anim.emit('confetti', 18, { spread: 40, life: 1.8, vy: -22 });
      TB.audio.UI.levelup();
      for (let i = 0; i < gained; i++) {
        const crate = lv % 10 === 0 ? 'egg' : lv % 5 === 0 ? 'star' : lv % 2 === 0 ? 'cozy' : 'scrap';
        TB.loot.award(crate, 1);
      }
      TB.ui.toast(comp.name + ' reached level ' + lv + '!', 'gold', 3600);
      TB.audio.voice(s.active, 'proud', true);
      syncCompanion();
    }

    // ---- records ----
    const w = App.scorer.wpm();
    if (w > comp.bestWpm) {
      comp.bestWpm = w;
      if (w >= 45) noteIt('onRecord', [s.active, 'wpm', w]);
    }
    if (w > s.stats.bestWpm) s.stats.bestWpm = w;
    const bc = Math.floor(App.scorer.combo);
    if (bc > comp.bestCombo) {
      comp.bestCombo = bc;
      if (bc >= 60) noteIt('onRecord', [s.active, 'combo', bc]);
    }
    if (bc > s.stats.bestCombo) s.stats.bestCombo = bc;

    // late-night sessions are worth remarking on
    if (comp.keys % 40 === 0) noteIt('onLateNight', [s.active]);

    syncWallet();
    TB.state.save();
  }

  // ---------------------------------------------------------------
  //  LOOP
  // ---------------------------------------------------------------
  function frame(now) {
    const dt = Math.min(0.05, (now - App.lastFrame) / 1000);
    App.lastFrame = now;
    const s = TB.state.get();
    const sp = TB.species.SPECIES[s.active];
    const comp = TB.state.active();

    // idle trickle
    const idlePts = App.scorer.tick(dt, sp, comp);
    if (idlePts) {
      s.points += idlePts; s.lifetimePoints += idlePts;
      comp.points += idlePts; comp.xp += idlePts;
      syncWallet();
    }

    // an unbroken stretch of work, tracked so the companion can worry about it
    if (App.scorer.comboIdle < 45) App.runMs += dt * 1000;
    else App.runMs = 0;
    if (App.runMs > 45 * 60000) {
      if (noteIt('onMarathon', [s.active, App.runMs / 60000])) App.runMs = 0;
    }
    if (App.scorer.accBuf.length >= 180 && App.scorer.accuracy() < 0.88) {
      noteIt('onMessy', [s.active, App.scorer.accuracy()]);
    }

    // time-typing accounting
    if (App.scorer.comboIdle < 2) {
      App.typingMsAccum += dt * 1000;
      if (App.typingMsAccum > 1000) {
        const add = Math.floor(App.typingMsAccum);
        comp.timeMs += add; s.stats.totalTimeMs += add;
        App.typingMsAccum -= add;
      }
    }

    const anim = App.anim.update(dt, sp, { focus: App.scorer.context.mult >= 2 });

    // ---- voice ----
    // React when a strong mood *starts*, and chirp unprompted now and then.
    const mood = App.anim.mood;
    if (mood && mood !== App.lastMoodSeen && VOCAL.indexOf(mood) !== -1 && Math.random() < 0.55) {
      TB.audio.voice(s.active, mood);
    }
    App.lastMoodSeen = mood;

    App.voiceTimer -= dt;
    if (App.voiceTimer <= 0) {
      App.voiceTimer = 60 + Math.random() * 90;          // once every 1–2.5 minutes
      const recentlyActive = App.scorer.comboIdle < 180;
      if (s.sound.voiceChatter && recentlyActive && !TB.ui.isOpen()) {
        if (TB.audio.voice(s.active, mood || 'neutral')) {
          if (Math.random() < 0.45) App.anim.say(pick(sp.lines), 2.8);
        }
      }
    }

    // ---- journal: written during a lull, never mid-sentence ----
    App.journalCooldown = Math.max(0, App.journalCooldown - dt);
    if (!App.anim.journal && App.journalQueue.length && App.journalCooldown <= 0 &&
      App.scorer.comboIdle > 4 && !TB.ui.isOpen() && !s.settings.reduceMotion) {
      App.anim.startJournal(App.journalQueue.shift());
      App.journalCooldown = 50;                 // at most one reading a minute-ish
      TB.audio.voice(s.active, 'neutral');
    }

    // ---- the writer taking its own turn at the page ----
    // Template entries need something to have *happened*. This one doesn't:
    // once you have been quiet a while, your friend just writes about the
    // stretch of work it sat through. Only ever with the writer switched on.
    App.museCooldown = Math.max(0, App.museCooldown - dt);
    if (s.settings.museEnabled && window.buddy && window.buddy.museWrite &&
      !App.musePending && App.museCooldown <= 0 && !App.anim.journal &&
      App.journalQueue.length === 0 && App.scorer.comboIdle > 120 &&
      App.scorer.session.keys > 500) {
      museCompose();
    }

    // ---- uber shimmer ----
    // An uber palette should read as special on the desktop, not just in the
    // menu, so it trails the odd tinted mote.
    const pal = TB.palettes.BY_ID[comp.palette];
    if (pal && pal.sparkle && !s.settings.reduceMotion) {
      App.sparkleTimer -= dt;
      if (App.sparkleTimer <= 0) {
        App.sparkleTimer = 0.6 + Math.random() * 1.5;
        App.anim.emit('spark', 1, {
          spread: 40, vx: 6, vy: -7, g: -3, life: 1.5, tint: pal.sparkle,
        });
      }
    }

    // ---- chrome fade ----
    // Faded bars stay clickable and come back on hover (see app.css), so this
    // is purely cosmetic — it can never lock you out of the UI.
    App.idleMouse += dt;
    if (App.idleMouse > 6 && !TB.ui.isOpen() && !document.body.classList.contains('idle')) {
      document.body.classList.add('idle');
    }

    // combo banner fade
    App.comboPulse = Math.min(1, App.comboPulse + dt * 0.7);
    if (App.comboPulse >= 1 && App.scorer.combo < 5) App.comboText = null;

    // ---- draw ----
    TB.render.draw({
      species: s.active,
      palette: comp.palette,
      equip: comp.equip,
      backdrop: TB.state.owns('backdrop', s.backdrop) ? s.backdrop : 'void',
      anim: anim,
      fx: s.settings.reduceMotion ? [] : App.anim.fx,
      floaters: s.settings.showFloaters ? App.anim.floaters : [],
      bubble: App.anim.bubble,
      journal: App.anim.journal,
      keyGlow: App.anim.keyGlow,
      spaceGlow: App.anim.spaceGlow,
      strokes: s.settings.reduceMotion ? null : App.anim.strokes,
      glowColor: App.scorer.context.color,
      comboText: App.comboText,
      comboPulse: App.comboPulse,
    }, App.anim.t);

    updateHud();

    // periodic achievement sweep
    App.saveTimer += dt;
    if (App.saveTimer > 6) {
      App.saveTimer = 0;
      TB.achievements.check({ scorer: App.scorer }).forEach(a => {
        TB.ui.toast('Achievement: ' + a.name, 'gold', 3600);
        TB.audio.UI.reveal('rare');
      });
      flushSession();
      TB.state.save();
    }

    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------
  //  HUD
  // ---------------------------------------------------------------
  let hudTick = 0;
  function updateHud() {
    if (++hudTick % 3) return;                  // 20fps is plenty for text
    const sc = App.scorer;
    const s = TB.state.get();
    const sp = TB.species.SPECIES[s.active];
    const comp = TB.state.active();

    const cPct = Math.min(1, sc.combo / TB.scoring.K.comboCap);
    el('comboFill').style.width = (cPct * 100).toFixed(1) + '%';
    el('comboVal').textContent = Math.floor(sc.combo);

    const f = sc.flow();
    el('flowFill').style.width = (f * 100).toFixed(1) + '%';
    el('flowVal').textContent = Math.round(f * 100) + '%';

    el('wpmVal').textContent = sc.wpm();
    el('accVal').textContent = Math.round(sc.accuracy() * 100) + '%';

    const m = sc.totalMult(sp, comp);
    el('multVal').textContent = '×' + m.toFixed(1);
    el('multBox').classList.toggle('hot', m >= 5);

    // context badge
    const badge = el('ctxBadge');
    if (window.buddy && s.settings.contextEnabled) {
      badge.classList.remove('hidden');
      el('ctxLabel').textContent = sc.context.label;
      el('ctxMult').textContent = '×' + sc.context.mult;
      badge.style.borderColor = sc.context.color;
      badge.classList.toggle('hot', sc.context.mult >= 2.5);
    } else {
      badge.classList.add('hidden');
    }

    // xp bar
    const prog = TB.scoring.levelProgress(comp.xp);
    el('xpFill').style.width = (prog.pct * 100).toFixed(1) + '%';
  }

  function syncWallet() {
    const s = TB.state.get();
    el('points').textContent = TB.ui.fmt(s.points);
    el('shinies').textContent = TB.ui.fmt(s.shinies);
    let n = 0; for (const k in s.crates) n += s.crates[k];
    el('crateCount').textContent = n;
    el('cratesChip').classList.toggle('has', n > 0);
  }
  function syncCompanion() {
    const s = TB.state.get(), comp = TB.state.active();
    el('buddyName').textContent = comp.name;
    el('buddyLvl').textContent = 'Lv ' + comp.level;
    const prog = TB.scoring.levelProgress(comp.xp);
    el('xpFill').style.width = (prog.pct * 100).toFixed(1) + '%';
  }

  // ---------------------------------------------------------------
  //  SESSION / STREAK / AWAY
  // ---------------------------------------------------------------
  function flushSession() {
    const s = TB.state.get();
    if (App.scorer.session.points > s.stats.bestSessionPoints) {
      s.stats.bestSessionPoints = App.scorer.session.points;
    }
  }

  function dayStreak() {
    const s = TB.state.get();
    const today = new Date().toISOString().slice(0, 10);
    if (s.stats.lastDay === today) return;
    const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    s.stats.dayStreak = (s.stats.lastDay === y) ? s.stats.dayStreak + 1 : 1;
    s.stats.lastDay = today;
    s.stats.byDay[today] = 0;
    TB.loot.award('scrap', 1);
    setTimeout(() => TB.ui.toast('Daily crate! Day streak: ' + s.stats.dayStreak, 'gold', 4000), 1400);
  }

  function awayReport() {
    const s = TB.state.get();
    if (!s.settings.idleTrickle) return;
    const comp = TB.state.active();
    const sp = TB.species.SPECIES[s.active];
    const r = TB.scoring.awayEarnings(s.lastSeen, comp.level, sp);
    if (r.points <= 0) return;
    s.points += r.points; s.lifetimePoints += r.points; comp.points += r.points; comp.xp += r.points;
    const hrs = Math.floor(r.secs / 3600), mins = Math.round((r.secs % 3600) / 60);
    setTimeout(() => TB.ui.toast(
      comp.name + ' practised for ' + (hrs ? hrs + 'h ' : '') + mins + 'm — +' + TB.ui.fmt(r.points) + ' pts',
      'mint', 4200), 2200);
  }

  function onContextChanged(c) {
    if (c.mult >= 2.5) {
      App.anim.setMood('focused', 2);
      App.anim.say(c.id === 'claude' ? 'ooh, claude' : 'focus time', 2.2);
      App.anim.emit('spark', 5, { spread: 20 });
    }
  }

  // ---------------------------------------------------------------
  /** Species-locked ubers must never end up worn by the wrong animal —
   *  possible via an imported save or a species being re-rolled. */
  function validatePalette() {
    const s = TB.state.get(), comp = TB.state.active();
    if (TB.palettes.allowed(comp.palette, s.active)) return;
    comp.palette = TB.species.SPECIES[s.active].pal;
    TB.state.save();
  }

  App.onCompanionChanged = function () {
    validatePalette();
    syncCompanion();
    TB.ui.clearThumbs();
    App.anim = new TB.anim.Animator();
    App.anim.setMood('happy', 2);
    App.lastMoodSeen = null;
    TB.audio.voice(TB.state.get().active, 'happy', true);
  };
  App.onWalletChanged = function () { syncWallet(); };
  App.pollContext = function () {
    if (window.buddy) window.buddy.requestTitle();
    else App.scorer.setContext(null);
  };

  /* Ghost chrome = transparent window, bars floating over the canvas.
     Turning it off gives an ordinary opaque panel window. */
  function applyChromeMode() {
    const st = TB.state.get().settings;
    const ghost = !!window.buddy && st.ghostChrome;
    document.body.classList.toggle('ghost', ghost);
    if (!ghost) document.body.classList.remove('idle');
    App.resizeWindow();
  }
  App.applyChromeMode = applyChromeMode;

  App.resizeWindow = function () {
    if (!window.buddy || App.menuOpen) return;
    const st = TB.state.get().settings;
    // in ghost mode the bars overlay the canvas, so the window is exactly the pet
    const chrome = st.ghostChrome ? 0 : 104;
    window.buddy.resizeForScale(st.scale, TB.render.W, TB.render.H, chrome);
  };

  /* Grow to a comfortable reading size while the menu is up, then shrink
     straight back to pet-size. Also wake the chrome so it isn't faded out. */
  const MENU_W = 460, MENU_H = 660;
  App.onMenuToggle = function (open) {
    App.menuOpen = open;
    App.idleMouse = 0;
    document.body.classList.remove('idle');
    if (!window.buddy) return;
    if (open) window.buddy.resizeForScale(1, MENU_W, MENU_H, 0, true);
    else App.resizeWindow();
  };

  /**
   * Widen the menu until the whole tab strip fits.
   *
   * #tablist scrolls when the tabs overrun it and its scrollbar is hidden, so
   * an overflowing tab is not merely awkward — it is invisible, with nothing on
   * screen to suggest there is more. On macOS that swallowed Settings whole,
   * and Settings is where the pixel scale lives.
   *
   * 460 was only ever right for the font metrics of the machine it was picked
   * on. Measuring costs one layout read and is correct everywhere: where the
   * tabs already fit there is no overflow, so nothing resizes and nothing moves.
   */
  App.fitMenuWidth = function () {
    if (!window.buddy || !App.menuOpen) return;
    const list = document.getElementById('tablist');
    if (!list) return;
    const over = list.scrollWidth - list.clientWidth;
    if (over <= 0) return;
    list.scrollLeft = 0;                       // undo any scroll before growing
    window.buddy.resizeForScale(1, MENU_W + over + 2, MENU_H, 0, true);
  };

  /* Driven off resize rather than a timer after opening, because the window
     grows over IPC and the strip cannot be measured until that has landed.
     Deliberately re-entrant: the widened window fires resize again, by which
     point the tabs fit, over is 0 and it stops. Two steps, then quiet. */
  let fitTimer = null;
  window.addEventListener('resize', () => {
    if (!App.menuOpen) return;
    clearTimeout(fitTimer);
    fitTimer = setTimeout(() => App.fitMenuWidth && App.fitMenuWidth(), 60);
  });

  window.addEventListener('error', e => console.error('[buddy] uncaught: ' + e.message + ' @ ' + e.filename + ':' + e.lineno + '\n' + e.stack));
  window.addEventListener('unhandledrejection', e => console.error('[buddy] unhandled rejection: ' + (e.reason && e.reason.message || e.reason)));

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  TB.app = App;
})(window.TB = window.TB || {});
