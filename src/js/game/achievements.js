/* =============================================================
   achievements.js — long-horizon goals that pay out crates
   ============================================================= */
(function (TB) {
  'use strict';

  /* check(s, ctx) -> bool.  ctx = {scorer, comp, sp, session} */
  const LIST = [
    { id: 'first_keys', name: 'Hello There', desc: 'Type your first 100 keystrokes.', reward: { crate: 'scrap' }, check: s => s.stats.totalKeys >= 100 },
    { id: 'keys_1k', name: 'Warmed Up', desc: 'Type 1,000 keystrokes.', reward: { crate: 'scrap' }, check: s => s.stats.totalKeys >= 1000 },
    { id: 'keys_10k', name: 'Getting Serious', desc: 'Type 10,000 keystrokes.', reward: { crate: 'cozy' }, check: s => s.stats.totalKeys >= 10000 },
    { id: 'keys_100k', name: 'Six Figures (of keys)', desc: 'Type 100,000 keystrokes.', reward: { crate: 'star' }, check: s => s.stats.totalKeys >= 100000 },
    { id: 'keys_1m', name: 'A Million Little Taps', desc: 'Type 1,000,000 keystrokes.', reward: { crate: 'egg' }, check: s => s.stats.totalKeys >= 1000000 },

    { id: 'combo_50', name: 'On A Roll', desc: 'Reach a 50 combo.', reward: { crate: 'scrap' }, check: s => s.stats.bestCombo >= 50 },
    { id: 'combo_150', name: 'Unbroken', desc: 'Reach a 150 combo.', reward: { crate: 'cozy' }, check: s => s.stats.bestCombo >= 150 },
    { id: 'combo_300', name: 'Maximum Combo', desc: 'Cap the combo meter at 300.', reward: { crate: 'star' }, check: s => s.stats.bestCombo >= 300 },

    { id: 'wpm_60', name: 'Touch Typist', desc: 'Hit 60 WPM.', reward: { crate: 'scrap' }, check: s => s.stats.bestWpm >= 60 },
    { id: 'wpm_90', name: 'Quick Fingers', desc: 'Hit 90 WPM.', reward: { crate: 'cozy' }, check: s => s.stats.bestWpm >= 90 },
    { id: 'wpm_120', name: 'Absurd', desc: 'Hit 120 WPM.', reward: { crate: 'star' }, check: s => s.stats.bestWpm >= 120 },

    { id: 'flow_full', name: 'In The Zone', desc: 'Reach 100% flow.', reward: { crate: 'cozy' }, check: (s, c) => c.scorer && c.scorer.flow() >= 0.995 },
    { id: 'acc_99', name: 'Barely A Backspace', desc: 'Hold 99% accuracy over 200 keys.', reward: { crate: 'cozy' }, check: (s, c) => c.scorer && c.scorer.accBuf.length >= 200 && c.scorer.accuracy() >= 0.99 },

    { id: 'lvl_5', name: 'Growing Up', desc: 'Get a companion to level 5.', reward: { crate: 'scrap' }, check: s => Object.values(s.companions).some(c => c.level >= 5) },
    { id: 'lvl_15', name: 'Seasoned', desc: 'Get a companion to level 15.', reward: { crate: 'cozy' }, check: s => Object.values(s.companions).some(c => c.level >= 15) },
    { id: 'lvl_30', name: 'Inseparable', desc: 'Get a companion to level 30.', reward: { crate: 'star' }, check: s => Object.values(s.companions).some(c => c.level >= 30) },
    { id: 'lvl_50', name: 'Lifelong Friend', desc: 'Get a companion to level 50.', reward: { crate: 'egg' }, check: s => Object.values(s.companions).some(c => c.level >= 50) },

    { id: 'all_five', name: 'Full House', desc: 'Have five companions at once.', reward: { crate: 'cozy' }, check: s => Object.keys(s.companions).length >= 5 },
    { id: 'all_ten', name: 'Everybody', desc: 'Collect all ten companions.', reward: { crate: 'star', shinies: 500 }, check: s => Object.keys(s.companions).length >= 10 },

    { id: 'crates_10', name: 'Crate Enthusiast', desc: 'Open 10 crates.', reward: { shinies: 100 }, check: s => s.stats.cratesOpened >= 10 },
    { id: 'crates_50', name: 'Crate Problem', desc: 'Open 50 crates.', reward: { crate: 'star' }, check: s => s.stats.cratesOpened >= 50 },
    { id: 'collector_25', name: 'Curator', desc: 'Own 25% of everything.', reward: { crate: 'cozy' }, check: () => TB.loot.collectionSummary().pct >= 0.25 },
    { id: 'collector_50', name: 'Hoarder', desc: 'Own half of everything.', reward: { crate: 'star' }, check: () => TB.loot.collectionSummary().pct >= 0.5 },
    { id: 'collector_100', name: 'Completionist', desc: 'Own literally everything.', reward: { shinies: 2000 }, check: () => TB.loot.collectionSummary().pct >= 1 },

    { id: 'streak_3', name: 'Habit Forming', desc: 'Type on 3 days in a row.', reward: { crate: 'scrap' }, check: s => s.stats.dayStreak >= 3 },
    { id: 'streak_7', name: 'One Week', desc: 'Type on 7 days in a row.', reward: { crate: 'cozy' }, check: s => s.stats.dayStreak >= 7 },
    { id: 'streak_30', name: 'One Month', desc: 'Type on 30 days in a row.', reward: { crate: 'egg' }, check: s => s.stats.dayStreak >= 30 },

    { id: 'night_shift', name: 'Night Shift', desc: 'Type 2,000 keys between midnight and 5am.', reward: { crate: 'cozy' }, check: s => (s.stats.byHour[0] + s.stats.byHour[1] + s.stats.byHour[2] + s.stats.byHour[3] + s.stats.byHour[4]) >= 2000 },
    { id: 'early_bird', name: 'Early Bird', desc: 'Type 2,000 keys between 5am and 8am.', reward: { crate: 'cozy' }, check: s => (s.stats.byHour[5] + s.stats.byHour[6] + s.stats.byHour[7]) >= 2000 },

    { id: 'secrets_3', name: 'Curious', desc: 'Discover 3 secret sequences.', reward: { crate: 'cozy' }, check: s => Object.values(s.companions).reduce((n, c) => n + Object.keys(c.sequencesFound || {}).length, 0) >= 3 },
    { id: 'secrets_all', name: 'Nothing Left Hidden', desc: 'Discover every secret sequence.', reward: { crate: 'star', shinies: 400 }, check: s => Object.values(s.companions).reduce((set, c) => { Object.keys(c.sequencesFound || {}).forEach(k => set.add(k)); return set; }, new Set()).size >= TB.anim.SEQUENCES.length },

    { id: 'claude_pilled', name: 'Triple Time', desc: 'Earn 100,000 points while the Claude bonus is active.', reward: { crate: 'star' }, check: s => (s.stats.claudePoints || 0) >= 100000 },
    { id: 'session_50k', name: 'Big Session', desc: 'Earn 50,000 points in a single session.', reward: { crate: 'cozy' }, check: s => s.stats.bestSessionPoints >= 50000 },
    { id: 'millionaire', name: 'Point Millionaire', desc: 'Earn 1,000,000 points lifetime.', reward: { crate: 'egg' }, check: s => s.lifetimePoints >= 1000000 },
  ];

  const BY_ID = {};
  LIST.forEach(a => BY_ID[a.id] = a);

  /** Returns an array of newly-unlocked achievements (already granted). */
  function check(ctx) {
    const s = TB.state.get();
    const won = [];
    for (const a of LIST) {
      if (s.achievements[a.id]) continue;
      let ok = false;
      try { ok = !!a.check(s, ctx || {}); } catch (e) { ok = false; }
      if (!ok) continue;
      s.achievements[a.id] = Date.now();
      if (a.reward.crate) TB.loot.award(a.reward.crate, 1);
      if (a.reward.shinies) s.shinies += a.reward.shinies;
      won.push(a);
    }
    if (won.length) TB.state.save();
    return won;
  }

  function progress() {
    const s = TB.state.get();
    return { done: Object.keys(s.achievements).length, total: LIST.length };
  }

  TB.achievements = { LIST: LIST, BY_ID: BY_ID, check: check, progress: progress };
})(window.TB = window.TB || {});
