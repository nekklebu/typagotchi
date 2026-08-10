/* =============================================================
   economy.js — how long does it actually take to collect everything?
   -------------------------------------------------------------
   Simulates a player typing every day: earns points through the
   real Scorer, levels up on the real curve, buys and opens real
   crates. Reports the days-to-milestone curve so progression can
   be tuned against numbers instead of vibes.

     node tools/economy.js [keysPerDay] [days]
   ============================================================= */
const fs = require('fs'), path = require('path');
global.window = global;
global.localStorage = (() => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
})();
global.btoa = s => Buffer.from(s, 'binary').toString('base64');
global.atob = s => Buffer.from(s, 'base64').toString('binary');
global.TextEncoder = require('util').TextEncoder;
global.TextDecoder = require('util').TextDecoder;
global.crypto = require('crypto').webcrypto;
function fakeCtx() {
  return {
    imageSmoothingEnabled: false,
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() { }, drawImage() { }, clearRect() { }, fillRect() { }, fillText() { },
    createLinearGradient: () => ({ addColorStop() { } }), createRadialGradient: () => ({ addColorStop() { } }),
  };
}
global.document = {
  createElement: () => ({ width: 1, height: 1, style: {}, getContext: fakeCtx, toDataURL: () => '' }),
  addEventListener() { },
};

const SRC = path.join(__dirname, '..', 'src', 'js');
for (const f of ['art/pixbuf.js', 'art/palettes.js', 'art/species.js', 'art/faces.js', 'art/accessories.js',
  'art/renderer.js', 'art/anim.js', 'game/crypto.js', 'game/state.js', 'game/scoring.js',
  'game/audio.js', 'game/lootbox.js', 'game/achievements.js']) {
  eval(fs.readFileSync(path.join(SRC, f), 'utf8'));
}
const TB = global.TB;

const KEYS_PER_DAY = +(process.argv[2] || 10000);
const DAYS = +(process.argv[3] || 400);
/* Optional 4th arg scales every uber weight, so the chase can be tuned by
   measurement rather than by argument. 1 = shipped odds. */
const UBER_X = +(process.argv[4] || 1);
if (UBER_X !== 1) {
  for (const id in TB.loot.CRATES) {
    const w = TB.loot.CRATES[id].weights;
    if (w.uber) w.uber = +(w.uber * UBER_X).toFixed(4);
  }
}

// ---- measure a realistic points-per-key -----------------------------
/* Not the optimum: real typing has uneven rhythm, pauses that drop the
   combo, the odd backspace, and a mixture of apps. */
function measureRate(level) {
  TB.state.reset();
  const s = TB.state.get();
  const sp = TB.species.SPECIES.cat, comp = TB.state.active();
  comp.level = level;
  const sc = new TB.scoring.Scorer();
  let clock = Date.now();
  sc.now = () => clock;
  const CONTEXTS = [
    ['Claude Code — buddy', 0.25], ['app.js - Visual Studio Code', 0.3],
    ['Windows Terminal', 0.15], ['Obsidian', 0.1], ['Discord', 0.1], ['Chrome', 0.1],
  ];
  const text = 'the quick brown fox jumps over the lazy dog while i think about what to write next ';
  let pts = 0, keys = 0;
  for (let burst = 0; burst < 120; burst++) {
    // pick an app for this burst
    let r = Math.random(), pick = CONTEXTS[0];
    for (const c of CONTEXTS) { r -= c[1]; if (r <= 0) { pick = c; break; } }
    sc.setContext(pick[0]);
    // a burst of typing, then a pause long enough to bleed some combo
    const n = 40 + Math.floor(Math.random() * 160);
    for (let i = 0; i < n; i++) {
      clock += 95 + Math.random() * 90;                 // uneven human rhythm
      let ch = text[(keys + i) % text.length];
      if (Math.random() < 0.035) ch = 'Backspace';       // ~3.5% correction rate
      pts += sc.key(ch, ch !== 'Backspace', sp, comp).points;
      keys++;
    }
    const pause = 2 + Math.random() * 25;
    clock += pause * 1000;
    sc.tick(pause, sp, comp);
  }
  return pts / keys;
}

const rateLo = measureRate(1), rateMid = measureRate(25), rateHi = measureRate(60);
console.log('measured points per keystroke (realistic typing, mixed apps, 3.5% typos):');
console.log('   at level 1: ' + rateLo.toFixed(1) + '   level 25: ' + rateMid.toFixed(1) + '   level 60: ' + rateHi.toFixed(1));
console.log('   a ' + KEYS_PER_DAY.toLocaleString() + '-keystroke day is worth ~' +
  Math.round(rateMid * KEYS_PER_DAY).toLocaleString() + ' points\n');

// ---- simulate ------------------------------------------------------
const CAT = () => TB.loot.catalogue();
const nonUber = CAT().filter(i => i.rarity !== 'uber').length;
const uberTotal = CAT().filter(i => i.rarity === 'uber').length;
const KEYS = ['25%', '50%', '75%', '95%', 'complete', 'all 10 friends',
  'level 25', 'level 50', 'first UBER', '3 ubers', 'all ' + uberTotal + ' ubers'];

function runTrial() {
  TB.state.reset();
  const s = TB.state.get();
  const ms = {};
  const note = (k, d) => { if (ms[k] === undefined) ms[k] = d; };
  let crates = 0, earned = 0, uberExpect = 0, halfDay = 0;
  const byCrate = {};

  for (let day = 1; day <= DAYS; day++) {
    const comp = TB.state.active();
    const rate = 6 + Math.min(26, comp.level * 0.45);       // income grows with level
    const income = Math.round(rate * KEYS_PER_DAY);
    s.points += income; s.lifetimePoints += income; comp.xp += income; comp.points += income;
    earned += income;

    // level ups -> free crates (the main faucet)
    const lv = TB.scoring.levelFromXp(comp.xp);
    while (comp.level < lv) {
      comp.level++;
      const L = comp.level;
      TB.loot.award(L % 10 === 0 ? 'egg' : L % 5 === 0 ? 'star' : L % 2 === 0 ? 'cozy' : 'scrap', 1);
    }
    TB.loot.award('scrap', 1);                              // daily streak crate

    /* A player saves for the crate that actually advances them rather than
       impulse-buying the cheapest thing in reach: eggs until every friend is
       collected, Starlight after that. Anything still spare goes on Cozy. */
    /* Nothing in the game forces any purchase — this is only a model of how
       someone might choose to spend, and the choice matters enormously for
       when ubers start appearing. Hence three policies to compare. */
    const collecting = Object.keys(s.companions).length < 10;
    let guard = 0;
    if (POLICY === 'star') {
      // never buys eggs; hunts ubers from day one
      while (s.points >= TB.loot.priceOf('star') && guard++ < 100) TB.loot.buy('star');
    } else if (POLICY === 'eggs') {
      // strict: every point goes to eggs until all ten friends are collected
      const target = collecting ? 'egg' : 'star';
      while (s.points >= TB.loot.priceOf(target) && guard++ < 100) TB.loot.buy(target);
    } else {
      // mixed: prioritises eggs but still treats itself to Starlight
      const target = collecting ? 'egg' : 'star';
      while (s.points >= TB.loot.priceOf(target) && guard++ < 100) TB.loot.buy(target);
      if (collecting) while (s.points >= TB.loot.priceOf('star') * 2 && guard++ < 150) TB.loot.buy('star');
    }
    while (s.points >= TB.loot.priceOf('cozy') * 4 && guard++ < 200) TB.loot.buy('cozy');

    for (const id in s.crates) while (s.crates[id] > 0) {
      byCrate[id] = (byCrate[id] || 0) + 1;
      // running expectation of "have I seen an uber yet", for an analytic read
      const w = TB.loot.CRATES[id].weights;
      let tot = 0; for (const r in w) tot += w[r];
      uberExpect += TB.loot.CRATES[id].pulls * ((w.uber || 0) / tot);
      if (uberExpect >= 0.693 && !halfDay) halfDay = day;   // 50% chance point
      TB.loot.open(id); crates++;
    }

    const owned = CAT().filter(i => i.rarity !== 'uber' && TB.state.owns(i.kind, i.id)).length;
    const ubers = CAT().filter(i => i.rarity === 'uber' && TB.state.owns(i.kind, i.id)).length;
    const pct = owned / nonUber;
    if (pct >= 0.25) note('25%', day);
    if (pct >= 0.5) note('50%', day);
    if (pct >= 0.75) note('75%', day);
    if (pct >= 0.95) note('95%', day);
    if (pct >= 1) note('complete', day);
    if (Object.keys(s.companions).length >= 10) note('all 10 friends', day);
    if (comp.level >= 25) note('level 25', day);
    if (comp.level >= 50) note('level 50', day);
    if (ubers >= 1) note('first UBER', day);
    if (ubers >= 3) note('3 ubers', day);
    if (ubers >= uberTotal) note('all ' + uberTotal + ' ubers', day);
  }
  return {
    ms: ms, crates: crates, earned: earned, level: TB.state.active().level,
    byCrate: byCrate, uberExpect: uberExpect, halfDay: halfDay,
  };
}

const POLICY = process.argv[6] || 'mixed';      // mixed | eggs | star
const TRIALS = +(process.argv[5] || 25);
const runs = [];
for (let i = 0; i < TRIALS; i++) runs.push(runTrial());

const fmtDay = d => d === undefined ? '> ' + DAYS + ' days'
  : d < 14 ? d + ' days' : d < 70 ? (d / 7).toFixed(1) + ' weeks' : (d / 30.4).toFixed(1) + ' months';
function median(key) {
  const v = runs.map(r => r.ms[key]).filter(x => x !== undefined).sort((a, b) => a - b);
  if (v.length <= TRIALS / 2) return undefined;            // most runs never got there
  return v[Math.floor(v.length / 2)];
}

console.log('median of ' + TRIALS + ' simulated players at ' + KEYS_PER_DAY.toLocaleString() + ' keystrokes/day:');
for (const k of KEYS) {
  const hit = runs.filter(r => r.ms[k] !== undefined).length;
  console.log('   ' + k.padEnd(16) + fmtDay(median(k)).padEnd(14) +
    (hit < TRIALS ? '(' + hit + '/' + TRIALS + ' players reached it)' : ''));
}
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log('\nafter ' + DAYS + ' days (average): level ' + Math.round(avg(runs.map(r => r.level))) +
  ' · ' + Math.round(avg(runs.map(r => r.crates))).toLocaleString() + ' crates · ' +
  (avg(runs.map(r => r.earned)) / 1e6).toFixed(0) + 'M points earned');

// where uber exposure actually comes from — the thing that sets the chase
const kinds = ['scrap', 'cozy', 'star', 'egg'];
console.log('crates opened (avg):  ' + kinds.map(k =>
  k + ' ' + Math.round(avg(runs.map(r => r.byCrate[k] || 0)))).join(' · '));
console.log('uber exposure:        ' + avg(runs.map(r => r.uberExpect)).toFixed(2) +
  ' expected ubers over ' + DAYS + ' days');
const hd = runs.map(r => r.halfDay).filter(Boolean).sort((a, b) => a - b);
console.log('coin-flip on 1st uber: day ' + (hd.length > TRIALS / 2 ? hd[Math.floor(hd.length / 2)] : '>' + DAYS) +
  '  (analytic, ignores luck)');
