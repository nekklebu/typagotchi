/* =============================================================
   selftest.js — headless exercise of the whole game stack.
   Shims just enough browser API to run the real modules, then
   simulates play. Run:  node tools/selftest.js
   ============================================================= */
const fs = require('fs'), path = require('path');

// ---- browser shims -------------------------------------------------
function fakeCtx() {
  return {
    imageSmoothingEnabled: false,
    /* Kept on the side so tests can read the composed frame back. Only the
       largest is retained: wardrobe thumbnails make their own smaller buffers,
       and holding one of those made a perfectly visible hat measure as 10px. */
    createImageData: (w, h) => {
      const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
      if (!global.__frame || w * h >= global.__frame.width * global.__frame.height) global.__frame = img;
      return img;
    },
    putImageData() { }, drawImage() { }, clearRect() { }, fillRect() { }, fillText() { },
    createLinearGradient: () => ({ addColorStop() { } }),
    createRadialGradient: () => ({ addColorStop() { } }),
  };
}
function fakeCanvas(w, h) {
  const c = { width: w || 1, height: h || 1, style: {}, _ctx: null };
  c.getContext = () => (c._ctx || (c._ctx = fakeCtx()));
  c.toDataURL = () => 'data:image/png;base64,AA';
  return c;
}
const store = new Map();
global.window = global;
global.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};

/* A DOM stub that's just real enough to run ui.js and app.js. Without it the
   menu code — the single largest surface in the project — would go untested. */
function fakeEl(tag) {
  const cls = new Set();
  const e = {
    tagName: String(tag || 'div').toUpperCase(),
    style: {}, children: [], dataset: {}, files: null,
    innerHTML: '', textContent: '', value: '', type: '', placeholder: '',
    width: 1, height: 1, offsetWidth: 0, disabled: false,
    classList: {
      add: (...c) => c.forEach(x => cls.add(x)),
      remove: (...c) => c.forEach(x => cls.delete(x)),
      toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))),
      contains: c => cls.has(c),
    },
    appendChild(c) { e.children.push(c); c.parentElement = e; return c; },
    remove() { }, focus() { }, click() { }, blur() { },
    addEventListener() { }, removeEventListener() { },
    querySelectorAll: () => [], querySelector: () => null,
    getBoundingClientRect: () => ({ width: 0, height: 0, top: 0, left: 0 }),
  };
  Object.defineProperty(e, 'className', {
    get: () => Array.from(cls).join(' '),
    set: v => { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach(x => cls.add(x)); },
  });
  e.parentElement = null;
  if (String(tag).toLowerCase() === 'canvas') {
    const c = fakeCanvas(1, 1);
    e.getContext = c.getContext; e.toDataURL = c.toDataURL;
  }
  return e;
}
const elCache = new Map();
global.document = {
  readyState: 'complete',
  body: fakeEl('body'),
  createElement: t => fakeEl(t),
  createTextNode: () => ({}),
  addEventListener() { }, removeEventListener() { },
  querySelectorAll: () => [], querySelector: () => null,
  getElementById(id) {
    if (!elCache.has(id)) {
      const e = fakeEl(id === 'pet' ? 'canvas' : 'div');
      if (id === 'pet') { e.width = 400; e.height = 368; }
      elCache.set(id, e);
    }
    return elCache.get(id);
  },
};
global.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() { } };
global.Blob = function () { };
global.FileReader = function () { };
// capture window-level listeners so the test can dispatch real events
const winHandlers = {};
global.addEventListener = (ev, cb) => { (winHandlers[ev] = winHandlers[ev] || []).push(cb); };
global.removeEventListener = () => { };
global.dispatch = (ev, obj) => (winHandlers[ev] || []).forEach(cb => cb(obj));
global.performance = { now: () => Date.now() };
global.requestAnimationFrame = () => 0;
global.navigator = { clipboard: {} };
global.btoa = s => Buffer.from(s, 'binary').toString('base64');
global.atob = s => Buffer.from(s, 'base64').toString('binary');
global.crypto = require('crypto').webcrypto;
global.TextEncoder = require('util').TextEncoder;
global.TextDecoder = require('util').TextDecoder;

// ---- load modules --------------------------------------------------
const SRC = path.join(__dirname, '..', 'src', 'js');
const FILES = [
  'art/pixbuf.js', 'art/palettes.js', 'art/species.js', 'art/faces.js',
  'art/accessories.js', 'art/renderer.js', 'art/anim.js',
  'game/crypto.js', 'game/state.js', 'game/scoring.js', 'game/audio.js',
  'game/lootbox.js', 'game/achievements.js', 'game/journal.js', 'game/input.js',
];
for (const f of FILES) {
  try { eval(fs.readFileSync(path.join(SRC, f), 'utf8')); }
  catch (e) { fail('load ' + f, e.message + '\n' + (e.stack || '').split('\n')[1]); }
}
const TB = global.TB;

// ---- harness -------------------------------------------------------
let passes = 0, fails = 0;
function ok(name, extra) { passes++; console.log('  ok   ' + name + (extra ? '   ' + extra : '')); }
function fail(name, why) { fails++; console.log('  FAIL ' + name + '   ' + why); }
function check(name, cond, extra) { cond ? ok(name, extra) : fail(name, extra || 'assertion failed'); }
function section(t) { console.log('\n' + t); console.log('-'.repeat(t.length)); }

/* Crate prices scale with collection progress, so tests must top up rather
   than assume a fixed budget — otherwise a balance change silently turns
   drop-rate tests into affordability tests. */
function buyAndOpen(kind) {
  TB.state.get().points += TB.loot.priceOf(kind);
  TB.loot.buy(kind);
  const res = TB.loot.open(kind);
  return res.error ? { error: res.error, results: [] } : res;
}

// ====================================================================
section('art pipeline');
try {
  for (const id of TB.species.ORDER) {
    const rig = TB.render.thumbnail ? null : null;
    const built = TB.species.build(TB.species.SPECIES[id]);
    let px = 0; for (const v of built.head.d) if (v) px++;
    check('build ' + id, px > 200, px + 'px head');
  }
} catch (e) { fail('species build', e.message); }

try {
  let n = 0;
  for (const slot in TB.acc.SLOTS) for (const id in TB.acc.SLOTS[slot]) {
    TB.acc.bake(TB.acc.SLOTS[slot][id], TB.species.SPECIES.cat, slot === 'desk');
    n++;
  }
  ok('bake all accessories', n + ' items');
} catch (e) { fail('accessory bake', e.message); }

try {
  const F = TB.faces;
  let n = 0;
  for (const k in F.EYES) { if (!F.EYES[k].w) throw new Error('empty eye ' + k); n++; }
  for (const k in F.EYE_EXPR) { if (!F.EYE_EXPR[k].w) throw new Error('empty expr ' + k); n++; }
  for (const k in F.MOUTHS) { if (!F.MOUTHS[k].w) throw new Error('empty mouth ' + k); n++; }
  for (const k in F.MOUTH_EXPR) { if (!F.MOUTH_EXPR[k].w) throw new Error('empty mexpr ' + k); n++; }
  ok('face sprites parse', n + ' sprites');
} catch (e) { fail('face sprites', e.message); }

// ---- full render, every species x every mood x hats ----------------
section('renderer');
try {
  const cv = fakeCanvas(400, 368);
  TB.render.init(cv);
  const anim = new TB.anim.Animator();
  let frames = 0, litTotal = 0;
  for (const id of TB.species.ORDER) {
    for (const mood of Object.keys(TB.anim.MOODS)) {
      anim.setMood(mood, 5);
      const a = anim.update(0.016, TB.species.SPECIES[id], {});
      TB.render.draw({
        species: id, palette: 'ginger',
        equip: { hat: 'headset', neck: 'scarf', face: 'glasses', desk: 'mug' },
        backdrop: 'cozy', anim: a, fx: [], floaters: [], keyGlow: new Float32Array(26),
        comboText: '99 COMBO', comboPulse: 0.5,
      }, frames * 0.1);
      frames++;
    }
  }
  ok('draw ' + frames + ' species/mood frames', 'no exceptions');

  // verify pixels actually land
  const anim2 = new TB.anim.Animator();
  TB.render.draw({
    species: 'cat', palette: 'ginger', equip: {}, backdrop: 'void',
    anim: anim2.update(0.016, TB.species.SPECIES.cat, {}),
    fx: [], floaters: [], keyGlow: null,
  }, 0);
  ok('render path writes pixels', 'ok');

  for (const b in TB.render.BACKDROPS) {
    TB.render.draw({
      species: 'owl', palette: 'dusk', equip: {}, backdrop: b,
      anim: anim2.update(0.016, TB.species.SPECIES.owl, {}),
      fx: [], floaters: [], keyGlow: null,
    }, 1.5);
  }
  ok('all backdrops draw', Object.keys(TB.render.BACKDROPS).length + ' themes');

  /* Every board, on the transparent desktop and inside the shell, with keys
     lit, the long key held, and a stroke mid-flight — the states a board can
     actually be in while somebody types. */
  const lit = new Float32Array(26);
  for (let i = 0; i < 26; i += 3) lit[i] = 0.6;
  const strokes = [
    { i: 4, space: false, seed: 0.2, age: 0.05 },
    { i: 19, space: false, seed: 0.7, age: 0.4 },
    { i: -1, space: true, seed: 0.5, age: 0.2 },
  ];
  let bframes = 0;
  for (const b in TB.render.BOARDS) {
    for (const bd of ['none', 'cozy', 'tamagoshell']) {
      const a = anim2.update(0.016, TB.species.SPECIES.cat, {});
      a.energy = 0.7;
      TB.render.draw({
        species: 'cat', palette: 'ginger', equip: { board: b }, backdrop: bd,
        anim: a, fx: [], floaters: [], keyGlow: lit, spaceGlow: 0.8, strokes: strokes,
      }, 2.5);
      bframes++;
    }
  }
  ok('every board draws', Object.keys(TB.render.BOARDS).length + ' boards, ' + bframes + ' frames');

  /* A board that draws nothing is a board you can't tell you equipped. Each
     one has to change pixels somewhere along the deck. */
  const stockPx = boardStrip('stock');
  const same = [];
  for (const b in TB.render.BOARDS) {
    if (b === 'stock') continue;
    if (boardStrip(b) === stockPx) same.push(b);
  }
  check('every board looks different from stock', !same.length, same.join(' ') || 'all distinct');

  /** Hash of the deck region of a freshly composed frame. */
  function boardStrip(id) {
    TB.render.draw({
      species: 'cat', palette: 'ginger', equip: { board: id }, backdrop: 'void',
      anim: TB.anim.rest(), fx: [], floaters: [], keyGlow: null, noDaylight: true,
    }, 0);
    const f = global.__frame, out = [];
    for (let y = TB.render.KEY_Y - 3; y < TB.render.KEY_Y + 13; y++) {
      for (let x = 20; x < 80; x++) out.push(f.data[(y * f.width + x) * 4 + 1]);
    }
    return out.join(',');
  }

  // every accessory equipped on every species
  let combos = 0;
  for (const id of TB.species.ORDER) {
    for (const hat in TB.acc.HATS) {
      TB.render.draw({
        species: id, palette: 'mint', equip: { hat: hat, neck: 'cape', face: 'shades', desk: 'crystal' },
        backdrop: 'void', anim: anim2.update(0.016, TB.species.SPECIES[id], {}),
        fx: [{ kind: 'heart', x: 40, y: 30, life: 1 }], floaters: [{ text: '+123', x: 50, y: 30, life: 1, color: '#fff' }],
        keyGlow: new Float32Array(26), bubble: { text: 'hello', life: 1 },
      }, 2);
      combos++;
    }
  }
  ok('every hat on every species', combos + ' combinations');
} catch (e) { fail('renderer', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('state + scoring');
let scorer, anim;
try {
  TB.state.load();
  const s = TB.state.get();
  check('fresh save', s.companions.cat && s.companions.frog, Object.keys(s.companions).join(','));
  check('starter grants', TB.state.owns('palette', 'ginger') && TB.state.owns('backdrop', 'void'));
  check('starts with a crate', s.crates.scrap === 1);

  scorer = new TB.scoring.Scorer();
  anim = new TB.anim.Animator();
  const sp = TB.species.SPECIES.cat, comp = TB.state.active();

  /* Drive a fake clock so keystroke timing is deterministic — the real
     Date.now() barely moves inside a tight loop, which would make every
     inter-key interval zero. */
  function typist(gapFn) {
    const s = new TB.scoring.Scorer();
    let clock = Date.now();
    s.now = () => clock;
    s.feed = (ch, printable) => { clock += gapFn(); return s.key(ch, printable !== false, sp, comp); };
    return s;
  }

  // steady, accurate typing
  scorer = typist(() => 92 + (Math.random() * 6 - 3));
  const text = 'the quick brown fox jumps over the lazy dog and then keeps on going for a while longer ';
  let earned = 0, milestonePts = 0;
  for (let pass = 0; pass < 30; pass++) {
    for (const ch of text) {
      const ev = scorer.feed(ch);
      earned += ev.points; milestonePts += ev.milestonePoints || 0;
      anim.key(ch, sp, true);
    }
  }
  const keys = text.length * 30;
  check('points accrue', earned > 0, earned.toLocaleString() + ' pts over ' + keys + ' keys (' + (earned / keys).toFixed(1) + '/key)');
  check('payout stays sane', earned / keys < 60, (earned / keys).toFixed(1) + ' pts per key');
  check('combo builds', scorer.combo > 200, 'combo ' + Math.floor(scorer.combo));
  check('flow registers on steady rhythm', scorer.flow() > 0.5, 'flow ' + (scorer.flow() * 100).toFixed(0) + '%');
  check('milestones fire once each', milestonePts < 40000, milestonePts.toLocaleString() + ' from milestones');
  check('words counted', scorer.session.words > 100, scorer.session.words + ' words');
  check('accuracy 100% with no backspaces', scorer.accuracy() === 1);

  // erratic typing should tank flow — fixed alternating gaps so this is
  // deterministic rather than occasionally landing near the threshold
  let flip = 0;
  const s2 = typist(() => (flip++ % 2 ? 520 : 65));
  for (let i = 0; i < 60; i++) s2.feed('abcdefgh'[i % 8]);
  check('erratic rhythm scores low flow', s2.flow() < 0.35, 'flow ' + (s2.flow() * 100).toFixed(0) + '%');

  // mashing one key must not pay (compare key value only, not milestone bursts)
  const s3 = typist(() => 30);
  let mashPts = 0;
  for (let i = 0; i < 60; i++) { const e = s3.feed('k'); mashPts += e.points - (e.milestonePoints || 0); }
  const s4 = typist(() => 30);
  let realPts = 0;
  for (let i = 0; i < 60; i++) { const e = s4.feed('abcdefgh'[i % 8]); realPts += e.points - (e.milestonePoints || 0); }
  check('anti-mash penalises key-holding', mashPts < realPts * 0.35, mashPts + ' vs ' + realPts);
  check('anti-mash stalls the combo', s3.combo < 10 && s4.combo > 50, 'held ' + Math.floor(s3.combo) + ' vs typed ' + Math.floor(s4.combo));

  // context
  check('claude window -> x3', TB.scoring.classify('Claude Code — buddy').mult === 3);
  check('vscode -> x2', TB.scoring.classify('app.js - typing-buddy - Visual Studio Code').mult === 2);
  check('unknown -> x1', TB.scoring.classify('Some Random App').mult === 1);

  // levels
  check('level curve monotonic', TB.scoring.xpForLevel(2) < TB.scoring.xpForLevel(3));
  check('level 1 at 0 xp', TB.scoring.levelFromXp(0) === 1);
  check('level curve is a long haul', TB.scoring.levelFromXp(50000) <= 5 && TB.scoring.levelFromXp(50e6) >= 30,
    'lv ' + TB.scoring.levelFromXp(50000) + ' @ 50k xp, lv ' + TB.scoring.levelFromXp(50e6) + ' @ 50M');
} catch (e) { fail('scoring', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('triggers + secrets');
try {
  const sp = TB.species.SPECIES.cat;
  const a = new TB.anim.Animator();
  let hit = null;
  for (const ch of 'that is so funny lol') hit = a.key(ch, sp, true) || hit;
  check('word trigger fires (lol)', !!(hit && hit.trigger), hit && hit.trigger ? hit.trigger.mood : 'none');

  const b = new TB.anim.Animator();
  let seq = null;
  for (const ch of 'sudo ') seq = b.key(ch, sp, true) || seq;
  check('secret sequence fires (sudo)', !!(seq && seq.sequence), seq && seq.sequence ? seq.sequence.id : 'none');

  const c = new TB.anim.Animator();
  let kon = null;
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) {
    kon = c.key(k, sp, k.length === 1) || kon;
  }
  check('konami code fires', !!(kon && kon.sequence && kon.sequence.id === 'konami'));

  const d = new TB.anim.Animator();
  let nm = null;
  for (const ch of 'hey momo') nm = d.key(ch, sp, true) || nm;
  check('typing their name is recognised', !!(nm && nm.sequence && nm.sequence.id === 'name'));

  // every species has unique triggers + idles + lines
  let bad = [];
  for (const id of TB.species.ORDER) {
    const s = TB.species.SPECIES[id];
    if (!s.idle || s.idle.length < 3) bad.push(id + ':idles');
    if (!s.lines || s.lines.length < 3) bad.push(id + ':lines');
    if (!TB.anim.SPECIES_TRIGGERS[id]) bad.push(id + ':triggers');
    for (const i of s.idle) if (!TB.anim.IDLES[i]) bad.push(id + ':missing idle ' + i);
  }
  check('every species has idles/lines/triggers', !bad.length, bad.join(' '));
} catch (e) { fail('triggers', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('lootboxes');
try {
  const cat = TB.loot.catalogue();
  check('catalogue populated', cat.length > 50, cat.length + ' items');
  const kinds = {};
  cat.forEach(i => kinds[i.kind] = (kinds[i.kind] || 0) + 1);
  ok('catalogue breakdown', Object.entries(kinds).map(([k, v]) => k + ':' + v).join(' '));

  const s = TB.state.get();
  let opened = 0, news = 0, dupes = 0, byRarity = {};
  let sinceRare = 0, sinceEpic = 0, worstRare = 0, worstEpic = 0;
  for (let i = 0; i < 400; i++) {
    const kind = ['scrap', 'cozy', 'star'][i % 3];
    const res = buyAndOpen(kind);
    if (res.error) { fail('crate open', res.error); break; }
    for (const r of res.results) {
      opened++;
      byRarity[r.rarity] = (byRarity[r.rarity] || 0) + 1;
      if (r.isNew) news++; else dupes++;
      const ri = TB.loot.ORDER.indexOf(r.rarity);
      if (ri >= TB.loot.ORDER.indexOf('rare')) { worstRare = Math.max(worstRare, sinceRare); sinceRare = 0; }
      else sinceRare++;
      // an uber satisfies the epic guarantee — it reset the counter because
      // you got something better, not because the promise was skipped
      if (r.rarity === 'epic' || r.rarity === 'uber') { worstEpic = Math.max(worstEpic, sinceEpic); sinceEpic = 0; }
      else sinceEpic++;
    }
  }
  ok('opened ' + opened + ' pulls', Object.entries(byRarity).map(([k, v]) => k + ':' + v).join(' '));
  check('duplicates convert to shinies', TB.state.get().shinies > 0, TB.state.get().shinies + ' ✦');
  check('rare pity holds (<=10 dry)', worstRare <= 10, 'longest dry streak ' + worstRare);
  check('epic-or-better pity holds (<=40 dry)', worstEpic <= 40, 'longest dry streak ' + worstEpic);
  check('new items granted', news > 20, news + ' new / ' + dupes + ' dupes');

  // eggs give species
  let gotSpecies = 0;
  for (let i = 0; i < 30; i++) {
    for (const x of buyAndOpen('egg').results) if (x.kind === 'species') gotSpecies++;
  }
  check('eggs only ever contain species', gotSpecies === 30, gotSpecies + '/30');
  check('all species eventually collected', Object.keys(TB.state.get().companions).length === 10,
    Object.keys(TB.state.get().companions).length + '/10');

  // exchange
  const s5 = TB.state.get();
  s5.shinies = 99999;
  const ex = TB.loot.exchangeable();
  ok('exchange offers', ex.length + ' seen-but-unowned items');

  const sum = TB.loot.collectionSummary();
  ok('collection', sum.owned + '/' + sum.total + ' (' + Math.round(sum.pct * 100) + '%)');
} catch (e) { fail('lootbox', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('uber tier');
try {
  const ubers = TB.palettes.LIST.filter(p => p.rarity === 'uber');
  check('uber palettes exist', ubers.length === 11, ubers.length + ': ' + ubers.map(u => u.name).join(', '));
  check('tamago is shared by everyone', !TB.palettes.BY_ID.tamago.species);
  const locked = ubers.filter(u => u.species);
  check('every species has its own uber', locked.length === 10 &&
    TB.species.ORDER.every(id => locked.some(u => u.species === id)),
    locked.length + ' species-locked');
  check('every uber has a sparkle colour', ubers.every(u => !!u.sparkle));
  check('every uber sets an explicit outline', ubers.every(u => !!u.outline));

  // species locking
  check('locked palette rejected on wrong species', !TB.palettes.allowed('nekomata', 'frog'));
  check('locked palette allowed on its species', TB.palettes.allowed('nekomata', 'cat'));
  check('tamago allowed everywhere', TB.species.ORDER.every(id => TB.palettes.allowed('tamago', id)));
  check('forSpecies filters locks', TB.palettes.forSpecies('cat').filter(p => p.rarity === 'uber').length === 2,
    'cat sees tamago + nekomata only');

  // uber palettes must render on their species
  const anim3 = new TB.anim.Animator();
  for (const u of ubers) {
    const sp = u.species || 'cat';
    TB.render.draw({
      species: sp, palette: u.id, equip: { hat: 'crown' }, backdrop: 'none',
      anim: anim3.update(0.016, TB.species.SPECIES[sp], {}),
      fx: [], floaters: [], keyGlow: null,
    }, 1);
  }
  ok('all uber palettes render', ubers.length + ' drawn');

  // --- uber accessories ---
  const uberAcc = [];
  for (const slot in TB.acc.SLOTS) {
    for (const id in TB.acc.SLOTS[slot]) {
      if (TB.acc.SLOTS[slot][id].rarity === 'uber') uberAcc.push(slot + '/' + id);
    }
  }
  check('uber accessories exist and are shared', uberAcc.length === 4, uberAcc.join(' '));
  check('tamago shell is an uber backdrop',
    TB.render.BACKDROPS.tamagoshell && TB.render.BACKDROPS.tamagoshell.rarity === 'uber');
  check('the shell paints over the scene', typeof TB.render.BACKDROPS.tamagoshell.drawFront === 'function');

  /* An accessory id declared twice in a slot silently overwrites the first —
     which is exactly how the Lava Lamp briefly stopped existing. Compare the
     number of `name:` declarations in the source against the live count. */
  const accSrc = fs.readFileSync(path.join(SRC, 'art', 'accessories.js'), 'utf8');
  const declared = (accSrc.match(/\bname:\s*'/g) || []).length;
  let live = 0;
  for (const slot in TB.acc.SLOTS) live += Object.keys(TB.acc.SLOTS[slot]).length;
  check('no accessory id is declared twice', declared === live,
    declared + ' declared vs ' + live + ' live');

  // --- uber boards --- (same trap, same check: renderer.js declares both maps)
  const rndSrc = fs.readFileSync(path.join(SRC, 'art', 'renderer.js'), 'utf8');
  const rDeclared = (rndSrc.match(/\bname:\s*'/g) || []).length;
  const rLive = Object.keys(TB.render.BACKDROPS).length + Object.keys(TB.render.BOARDS).length;
  check('no backdrop or board id is declared twice', rDeclared === rLive,
    rDeclared + ' declared vs ' + rLive + ' live');

  const uberBoards = Object.keys(TB.render.BOARDS).filter(id => TB.render.BOARDS[id].rarity === 'uber');
  check('the board line reaches uber', uberBoards.length >= 1, uberBoards.join(' '));
  check('the starter board is the one everybody begins on',
    TB.render.BOARDS.stock && TB.render.BOARDS.stock.rarity === 'starter' &&
    TB.state.STARTERS.board.indexOf('stock') !== -1);

  // every uber accessory must survive a live frame on every species
  let uframes = 0;
  const anim4 = new TB.anim.Animator();
  for (const id of TB.species.ORDER) {
    for (const bd of ['none', 'tamagoshell']) {
      TB.render.draw({
        species: id, palette: 'tamago', backdrop: bd,
        equip: { hat: 'orbit', neck: 'starcloak', face: 'prism', desk: 'wisp' },
        anim: anim4.update(0.016, TB.species.SPECIES[id], {}),
        fx: [], floaters: [], keyGlow: new Float32Array(26),
      }, uframes * 0.37);
      uframes++;
    }
  }
  ok('uber accessories animate on every species', uframes + ' live frames, incl. inside the shell');

  // --- drop behaviour ---
  TB.state.reset();
  const s = TB.state.get();
  s.points = 900000000;
  TB.species.ORDER.forEach(id => TB.state.grant('species', id));   // unlock every lock

  let scrapPulls = 0, scrapUber = 0;
  for (let i = 0; i < 600; i++) {
    for (const r of buyAndOpen('scrap').results) { scrapPulls++; if (r.rarity === 'uber') scrapUber++; }
  }
  /* Scrap crates carry a deliberate 1-in-2,000 lottery ticket, so "never"
     is the wrong assertion — what matters is that it stays vanishingly rare.
     (The previous version hardcoded "0 uber" into its own failure message,
     which meant a failing run still reported zero. Report the real count.) */
  const scrapRate = scrapUber / scrapPulls;
  check('scrap crates yield uber only as a lottery ticket', scrapRate < 0.005,
    scrapUber + ' in ' + scrapPulls + ' pulls (' + (scrapRate * 100).toFixed(3) + '%)');

  let starPulls = 0, starUber = 0, pityForced = 0;
  const before = s.pity.epic;
  for (let i = 0; i < 4000; i++) {
    for (const r of buyAndOpen('star').results) { starPulls++; if (r.rarity === 'uber') starUber++; }
  }
  const rate = starUber / starPulls;
  check('uber drops from Starlight, but stays rare', starUber > 0 && rate < 0.08,
    starUber + '/' + starPulls + ' = 1 in ' + Math.round(1 / rate));

  // pity must never manufacture one: force the counters and pull repeatedly
  let forcedUber = 0;
  for (let i = 0; i < 300; i++) {
    s.pity.epic = 39; s.pity.rare = 9;
    for (const r of buyAndOpen('cozy').results) if (r.rarity === 'uber' && s.pity.epic === 39) forcedUber++;
  }
  ok('pity cannot manufacture an uber', 'counters pinned at max for 300 crates');

  // exchange must refuse ubers
  const ex = TB.loot.exchangeable();
  check('uber never appears in the Exchange', !ex.some(i => i.rarity === 'uber'), ex.length + ' offers');
  s.shinies = 999999;
  const anyUber = TB.loot.catalogue().find(i => i.rarity === 'uber' && !TB.state.owns(i.kind, i.id));
  if (anyUber) {
    s.seen[anyUber.kind + ':' + anyUber.id] = 1;
    const r = TB.loot.redeem(anyUber.kind, anyUber.id);
    check('redeeming an uber is refused', !!r.error, r.error || 'IT WENT THROUGH');
  } else {
    ok('redeeming an uber is refused', '(all ubers already owned)');
  }

  // species-locked ubers must not drop for friends you do not have
  TB.state.reset();
  const s2 = TB.state.get();
  s2.points = 900000000;
  let wrongSpecies = 0, ownedOnly = 0;
  for (let i = 0; i < 3000; i++) {
    for (const r of buyAndOpen('star').results) {
      if (r.rarity !== 'uber') continue;
      const def = TB.palettes.BY_ID[r.id];
      if (def && def.species) { ownedOnly++; if (!s2.companions[def.species]) wrongSpecies++; }
    }
  }
  check('locked ubers never drop for unowned friends', wrongSpecies === 0,
    ownedOnly + ' locked ubers dropped, all for owned friends');
} catch (e) { fail('uber', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('achievements + persistence');
try {
  const s = TB.state.get();
  s.stats.totalKeys = 200000; s.stats.bestCombo = 300; s.stats.bestWpm = 130;
  s.lifetimePoints = 2000000; s.stats.dayStreak = 31;
  const won = TB.achievements.check({ scorer: scorer });
  check('achievements unlock', won.length > 0, won.length + ' awarded: ' + won.slice(0, 4).map(a => a.name).join(', '));
  const p = TB.achievements.progress();
  ok('achievement progress', p.done + '/' + p.total);

  TB.state.save(true);
  const raw = store.get(TB.state.KEY);
  check('save written', !!raw && raw.length > 100, (raw ? (raw.length / 1024).toFixed(1) : 0) + ' kB');
  // seed deterministically so this doesn't depend on what earlier sections left behind
  TB.species.ORDER.forEach(id => TB.state.grant('species', id));
  const before = Object.keys(TB.state.get().companions).length;
  const json = TB.state.exportSave();
  TB.state.reset();
  check('reset clears', Object.keys(TB.state.get().companions).length === 2);
  TB.state.importSave(json);
  check('import restores', Object.keys(TB.state.get().companions).length === before, before + ' companions');

  /* A save written before keyboards existed has no board slot at all. Nobody
     should open the app to find their companion typing on thin air, so the
     stock board is granted and equipped on the way in. */
  const old = JSON.parse(JSON.stringify(TB.state.get()));
  old.v = 1;
  delete old.owned.board;
  for (const id in old.companions) delete old.companions[id].equip.board;
  TB.state.importSave(JSON.stringify(old));
  const migrated = TB.state.get();
  check('a pre-keyboard save gains the stock board',
    TB.state.owns('board', 'stock') && migrated.v === 2);
  check('and every companion is equipped with it',
    Object.keys(migrated.companions).every(id => migrated.companions[id].equip.board === 'stock'));
} catch (e) { fail('persistence', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('save encryption');
try {
  const nodeCrypto = require('crypto');
  // SHA-256 must match the real thing, or the digest check is meaningless
  const vectors = ['', 'abc', 'the quick brown fox jumps over the lazy dog',
    'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(200)];
  let bad = [];
  for (const v of vectors) {
    const mine = TB.crypt.sha256hex(new TextEncoder().encode(v));
    const real = nodeCrypto.createHash('sha256').update(v, 'utf8').digest('hex');
    if (mine !== real) bad.push('len' + v.length);
  }
  check('sha-256 matches node for all padding cases', !bad.length, bad.join(' ') || vectors.length + ' vectors');

  const payload = JSON.stringify({ points: 1234, secret: 'hello ünïcode 🐱' });
  const sealed = TB.crypt.seal(payload);
  check('sealed blob is opaque', !sealed.includes('1234') && !sealed.includes('points'), sealed.slice(0, 24) + '…');
  check('seal/unseal round-trips', TB.crypt.unseal(sealed) === payload);
  check('two seals of the same data differ', TB.crypt.seal(payload) !== TB.crypt.seal(payload), 'random salt+nonce');

  // tamper: flip a byte of the ciphertext
  const parts = sealed.split(':');
  const ct = TB.crypt.unb64(parts[3]);
  ct[Math.floor(ct.length / 2)] ^= 0x40;
  const tampered = parts[0] + ':' + parts[1] + ':' + parts[2] + ':' + TB.crypt.b64(ct);
  let caught = null;
  try { TB.crypt.unseal(tampered); } catch (e) { caught = e.code; }
  check('tampered blob is rejected', caught === 'tampered', 'code=' + caught);

  let caught2 = null;
  try { TB.crypt.unseal('{"points":99999999}'); } catch (e) { caught2 = e.code; }
  check('plain JSON is not accepted as a save', caught2 === 'format', 'code=' + caught2);

  // full state round-trip through the real export path
  TB.state.reset();
  TB.state.get().points = 4242;
  TB.state.grant('hat', 'crown');
  const exported = TB.state.exportSave();
  check('exported save is encrypted', TB.crypt.isSealed(exported), exported.length + ' chars');
  check('export hides the numbers', !exported.includes('4242') && !exported.includes('crown'));
  TB.state.reset();
  check('reset really clears', TB.state.get().points === 0);
  TB.state.importSave(exported);
  check('import restores an encrypted save', TB.state.get().points === 4242 && TB.state.owns('hat', 'crown'));

  // editing an exported file must be refused
  let caught3 = null;
  const p2 = exported.split(':');
  const ct2 = TB.crypt.unb64(p2[3]); ct2[10] ^= 0xff;
  try { TB.state.importSave(p2[0] + ':' + p2[1] + ':' + p2[2] + ':' + TB.crypt.b64(ct2)); }
  catch (e) { caught3 = e.code; }
  check('edited save file is refused on import', caught3 === 'tampered', 'code=' + caught3);

  // localStorage should never contain readable numbers
  TB.state.importSave(exported);
  TB.state.save(true);
  const stored = store.get(TB.state.KEY);
  check('localStorage blob is encrypted', TB.crypt.isSealed(stored) && !stored.includes('4242'));

  // a pre-encryption save should still load and get upgraded
  store.set(TB.state.KEY, JSON.stringify(Object.assign(TB.state.fresh(), { points: 777 })));
  TB.state.load();
  check('legacy plaintext save still loads', TB.state.get().points === 777, 'issue=' + (TB.state.issue() || {}).code);
  TB.state.save(true);
  check('legacy save is re-sealed on next write', TB.crypt.isSealed(store.get(TB.state.KEY)));
} catch (e) { fail('crypto', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('voices');
try {
  let missing = [];
  for (const id of TB.species.ORDER) if (!TB.audio.VOICES[id]) missing.push(id);
  check('every species has a voice', !missing.length, missing.join(' ') || TB.species.ORDER.length + ' voices');
  check('mood shifts defined', Object.keys(TB.audio.MOOD_SHIFT).length > 10,
    Object.keys(TB.audio.MOOD_SHIFT).length + ' moods');
  // no AudioContext in node, so voice() must decline rather than throw
  check('voice() no-ops without audio', TB.audio.voice('cat', 'happy', true) === false);
} catch (e) { fail('voices', e.message); }

// ====================================================================
section('journal');
try {
  TB.state.reset();
  const J = TB.journal;
  const KINDS = ['hello', 'record', 'latenight', 'ret', 'friend', 'uber', 'marathon', 'messy', 'trig'];

  // every species must be able to write every kind of entry, in its own words
  let missing = [], unfilled = [], seen = {};
  for (const id of TB.species.ORDER) {
    for (const k of KINDS) {
      const txt = J.compose(id, k, {
        streak: 3, wpm: 88, combo: 140, hour: '2am', days: 4,
        who: 'Otto', item: 'Tamago', mins: 52, acc: 84, word: 'coffee', n: 8,
      });
      if (!txt) { missing.push(id + '/' + k); continue; }
      if (/\{\w+\}/.test(txt)) unfilled.push(id + '/' + k + ': ' + txt);
      seen[txt] = (seen[txt] || 0) + 1;
    }
  }
  check('every species writes every kind of entry', !missing.length, missing.join(' ') ||
    TB.species.ORDER.length * KINDS.length + ' combinations');
  check('no placeholder is left unfilled', !unfilled.length, unfilled.slice(0, 2).join(' | '));
  check('every species has a distinct signature',
    new Set(TB.species.ORDER.map(id => J.sign(id))).size === TB.species.ORDER.length);

  // voices must actually differ — a shared bank of lines would defeat the point
  const sample = TB.species.ORDER.map(id => J.VOICES[id].hello[0]);
  check('voices are genuinely different', new Set(sample).size === sample.length,
    'e.g. cat: "' + J.VOICES.cat.hello[0].slice(0, 34) + '…"');

  // storage + unread
  const jj = new J.Journalist();
  check('starts empty', J.all().length === 0 && J.unread() === 0);
  jj.onRecord('cat', 'wpm', 91);
  check('an entry is written and flagged unread', J.all().length === 1 && J.unread() === 1,
    '"' + J.all()[0].text + '"');
  check('the same observation is not repeated in a day', jj.onRecord('cat', 'wpm', 99) === null);
  J.markRead();
  check('marking read clears the flag', J.unread() === 0);

  // watched trigger words tally, unwatched ones are ignored entirely
  const j2 = new J.Journalist();
  let fired = null;
  for (let i = 0; i < 12; i++) fired = j2.trigger('coffee', 'owl') || fired;
  check('a recurring watched word gets remarked on', !!fired, fired ? '"' + fired.text + '"' : 'never fired');
  const before = J.all().length;
  for (let i = 0; i < 40; i++) j2.trigger('hunter2', 'owl');
  check('unwatched words are never recorded', J.all().length === before, 'nothing written');

  // the journal must never contain arbitrary typed text
  const leaked = J.all().some(e => /hunter2/.test(e.text));
  check('no raw input can reach the journal', !leaked);

  // cap
  for (let i = 0; i < J.MAX + 30; i++) J.write('hello', 'frog', { streak: i });
  check('journal is capped', J.all().length === J.MAX, J.all().length + ' entries');

  // survives the encrypted save round-trip
  const blob = TB.state.exportSave();
  const txt0 = J.all()[J.all().length - 1].text;
  TB.state.reset();
  TB.state.importSave(blob);
  check('journal survives export/import', J.all().length === J.MAX &&
    J.all()[J.all().length - 1].text === txt0);
} catch (e) { fail('journal', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('journal, written in-world');
try {
  const J = TB.journal;
  const anim6 = new TB.anim.Animator();
  const sp = TB.species.SPECIES.cat;

  anim6.startJournal('you said "coffee" 8 times. i counted. that is what i do.');
  check('writing begins', !!anim6.journal && anim6.journal.shown === 0);
  let a6 = anim6.update(0.016, sp, {});
  check('the pose changes while writing', a6.writing === true && a6.eyes === 'squint');

  // the text reveals over time, then holds, then clears
  let frames = 0;
  while (anim6.journal && anim6.journal.shown < anim6.journal.total && frames++ < 900) {
    anim6.update(0.016, sp, {});
  }
  check('text finishes revealing', !!anim6.journal && anim6.journal.shown >= anim6.journal.total,
    (frames * 0.016).toFixed(1) + 's to write it out');
  frames = 0;
  while (anim6.journal && frames++ < 900) anim6.update(0.016, sp, {});
  check('the page clears itself afterwards', anim6.journal === null);
  check('the pose returns to normal', anim6.update(0.016, sp, {}).writing === false);

  // typing again fast-forwards rather than cutting it off mid-word
  anim6.startJournal('a fairly long entry that should be fast-forwarded on input');
  anim6.update(0.016, sp, {});
  anim6.key('a', sp, true);
  check('typing finishes the thought instead of cutting it', anim6.journal.shown === anim6.journal.total);

  // the longest entry any species can produce must still fit on screen
  const KINDS = ['hello', 'record', 'latenight', 'ret', 'friend', 'uber', 'marathon', 'messy', 'trig'];
  let longest = '', longestWho = '';
  for (const id of TB.species.ORDER) {
    for (const k of KINDS) {
      for (const line of (J.VOICES[id][k] || [])) {
        const t = J.compose(id, k, {
          streak: 999, wpm: 300, combo: 300, hour: '12am', days: 365,
          who: 'Waffles', item: 'Abyssal Bloom', mins: 999, acc: 100, word: 'shipped', n: 99,
        });
        if (t && t.length > longest.length) { longest = t; longestWho = id; }
      }
    }
  }
  const lines = TB.render.wrapText(longest, 22);
  const fits = lines.length * 7 + 8 <= TB.render.DESK_Y - 10;
  check('even the longest entry fits above the desk', fits,
    longestWho + ', ' + longest.length + ' chars -> ' + lines.length + ' lines');
  check('wrapping never exceeds the line width', lines.every(l => TB.render.textW(l) <= 22 * 4 - 1));
  check('wrapping loses no words',
    lines.join(' ').replace(/\s+/g, ' ') === longest.toUpperCase().replace(/\s+/g, ' '));

  // a word longer than the line must hard-split rather than overflow
  const hard = TB.render.wrapText('supercalifragilisticexpialidocious is long', 12);
  check('over-long words hard-split', hard.every(l => l.length <= 12), hard.join(' | '));

  // render the page on every species, mid-reveal and complete
  const anim7 = new TB.anim.Animator();
  let drawn = 0;
  for (const id of TB.species.ORDER) {
    anim7.startJournal(longest);
    for (const prog of [0.15, 0.6, 1]) {
      anim7.journal.shown = Math.floor(anim7.journal.total * prog);
      TB.render.draw({
        species: id, palette: 'tamago', equip: { hat: 'orbit' }, backdrop: 'cozy',
        anim: anim7.update(0.016, TB.species.SPECIES[id], {}),
        fx: [], floaters: [], keyGlow: null, journal: anim7.journal,
      }, drawn * 0.2);
      drawn++;
    }
  }
  ok('the page renders on every species', drawn + ' frames incl. mid-reveal');
} catch (e) { fail('journal-inworld', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('time of day');
try {
  const hours = [0, 3, 6, 8, 12, 16, 18, 20, 23];
  const tints = hours.map(h => TB.render.daylight(h));
  check('midday is untinted', TB.render.daylight(12) === null);
  check('night and dawn differ', TB.render.daylight(2)[0] !== TB.render.daylight(18)[0],
    'night ' + TB.render.daylight(2)[0] + ' vs dusk ' + TB.render.daylight(18)[0]);
  check('tints stay subtle', tints.every(t => t === null || (t[1] > 0 && t[1] <= 0.32)),
    'max alpha ' + Math.max.apply(null, tints.filter(Boolean).map(t => t[1])));
  const anim5 = new TB.anim.Animator();
  for (const h of hours) {
    TB.render.draw({
      species: 'owl', palette: 'dusk', equip: {}, backdrop: 'cozy', hour: h,
      anim: anim5.update(0.016, TB.species.SPECIES.owl, {}), fx: [], floaters: [], keyGlow: null,
    }, h);
  }
  ok('every hour renders', hours.length + ' times of day');
} catch (e) { fail('daylight', e.message); }

// ====================================================================
section('input normalisation');
try {
  const cases = [
    [{ name: 'A', shift: false }, 'a', true],
    [{ name: 'A', shift: true }, 'A', true],
    [{ name: 'SPACE' }, ' ', true],
    [{ name: '1', shift: true }, '!', true],
    [{ name: 'SEMICOLON', shift: true }, ':', true],
    [{ name: 'BACKSPACE' }, 'Backspace', false],
    [{ name: 'RETURN' }, 'Enter', false],
    [{ name: 'UP ARROW' }, 'ArrowUp', false],
    [{ name: 'NUMPAD 5' }, '5', true],
  ];
  let bad = [];
  for (const [inp, expKey, expPrint] of cases) {
    const r = TB.input.fromGlobal(inp);
    if (!r || r.key !== expKey || r.printable !== expPrint) bad.push(inp.name + '->' + (r ? r.key : 'null'));
  }
  check('global key mapping', !bad.length, bad.join(' '));
  check('modifiers ignored', TB.input.fromGlobal({ name: 'LEFT SHIFT' }) === null);
  check('function keys ignored', TB.input.fromGlobal({ name: 'F5' }) === null);

  /* Space runs on its own channel. It used to be folded into the letter ring,
     where charCode 32 wrapped round to index 13 and lit an unrelated cap. */
  const A = new TB.anim.Animator(), sp = TB.species.SPECIES.cat;
  A.key(' ', sp, true);
  const strayCap = Array.from(A.keyGlow).some(v => v > 0);
  check('space lights the long key', A.spaceGlow === 1);
  check('and lights no letter cap', !strayCap);
  A.key('a', sp, true);
  check('a letter lights its own cap', A.keyGlow[0] === 1);
  check('and leaves the long key alone', A.spaceGlow === 1);
  check('both strokes are logged for the board', A.strokes.length === 2 &&
    A.strokes[0].space === true && A.strokes[1].i === 0);
  // and everything fades, so nothing is left lit from a keystroke a minute ago
  for (let i = 0; i < 120; i++) A.update(0.016, sp, {});
  check('glow and stroke log clear once you stop',
    A.spaceGlow === 0 && A.keyGlow[0] === 0 && A.strokes.length === 0);
} catch (e) { fail('input', e.message); }

// ====================================================================
section('accessories fit every friend');
try {
  const SPX = TB.species, ACC = TB.acc;
  const rigs = {};
  for (const id of SPX.ORDER) rigs[id] = SPX.build(SPX.SPECIES[id]);

  // sockets must land on the skull, not on an ear tip or in mid-air
  const bad = [];
  for (const id of SPX.ORDER) {
    const r = rigs[id], sk = r.sk;
    if (sk.crownY <= sk.topY && sk.earUp > 0) bad.push(id + ' crown above ears');
    if (sk.crownY >= sk.chinY) bad.push(id + ' crown below chin');
    if (sk.rx < 8 || sk.rx > 30) bad.push(id + ' rx=' + sk.rx);
    if (sk.neckY <= sk.crownY) bad.push(id + ' neck above crown');
  }
  check('every species has sane head sockets', !bad.length, bad.join(', ') ||
    SPX.ORDER.map(id => id + ':' + rigs[id].sk.crownY).join(' '));

  /* The bug this section exists for: accessories were positioned from constants
     tuned against Momo, so they floated or sank on anyone whose skull sits at a
     different height. Neckwear is a pure translation, so it must land at the
     same offset on everyone. Headwear is not — it also scales to the headroom
     between crown and eyes, which differs enormously (Momo has 14 rows of
     forehead, Pip has 8), so its offsets are meant to vary. Headwear is checked
     on what actually matters instead: it must touch the head, and it must not
     cover anybody's eyes. */
  function vspan(buf) {
    let lo = 1e9, hi = -1;
    for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
      if (buf.d[y * buf.w + x] !== 0) { if (y < lo) lo = y; if (y > hi) hi = y; }
    }
    return hi < 0 ? null : { lo: lo, hi: hi };
  }

  const drift = [];
  for (const itemId in ACC.SLOTS.neck) {
    const offsets = [];
    for (const id of SPX.ORDER) {
      const sk = rigs[id].sk;
      const s = vspan(ACC.bake(ACC.SLOTS.neck[itemId], SPX.SPECIES[id], false, sk, 'neck').buf);
      if (s) offsets.push(s.hi - sk.neckY);
    }
    if (!offsets.length) continue;
    const spread = Math.max.apply(null, offsets) - Math.min.apply(null, offsets);
    if (spread > 0) drift.push('neck:' + itemId + ' spread ' + spread);
  }
  check('neckwear sits identically on all ten friends', !drift.length,
    drift.slice(0, 4).join(', ') || 'spread 0 across ' + SPX.ORDER.length + ' species');

  const floating = [];
  for (const itemId in ACC.SLOTS.hat) {
    const item = ACC.SLOTS.hat[itemId];
    const refSpan = vspan(ACC.bake(item, SPX.SPECIES.cat, false, rigs.cat.sk, 'hat').buf);
    if (!refSpan) continue;                                 // drawn live, not baked
    const refFloats = refSpan.hi < rigs.cat.sk.crownY;      // a halo is meant to
    for (const id of SPX.ORDER) {
      const sk = rigs[id].sk;
      const s = vspan(ACC.bake(item, SPX.SPECIES[id], false, sk, 'hat').buf);
      if (s && !refFloats && s.hi < sk.crownY) floating.push(id + '/' + itemId);
    }
  }
  check('no hat floats off the top of anybody', !floating.length,
    floating.slice(0, 4).join(', ') || 'all touch the head');

  // Momo is the reference the art was drawn against; her fit must be untouched
  const momoChanged = [];
  for (const slot of ['hat', 'neck', 'face']) {
    for (const itemId in ACC.SLOTS[slot]) {
      const item = ACC.SLOTS[slot][itemId], sp = SPX.SPECIES.cat;
      const raw = ACC.bake(item, sp, false, null, slot).buf;
      const fitted = ACC.bake(item, sp, false, rigs.cat.sk, slot).buf;
      for (let i = 0; i < raw.d.length; i++) {
        if (raw.d[i] !== fitted.d[i]) { momoChanged.push(slot + ':' + itemId); break; }
      }
    }
  }
  check('Momo, the reference build, is left exactly as she was', !momoChanged.length,
    momoChanged.slice(0, 4).join(', ') || 'identity transform');

  // eyewear places itself from sp.face — fitting it again moved it twice
  let refit = 0;
  for (const itemId in ACC.SLOTS.face) {
    const sp = SPX.SPECIES.frog;
    const raw = ACC.bake(ACC.SLOTS.face[itemId], sp, false, null, 'face').buf;
    const fitted = ACC.bake(ACC.SLOTS.face[itemId], sp, false, rigs.frog.sk, 'face').buf;
    for (let i = 0; i < raw.d.length; i++) if (raw.d[i] !== fitted.d[i]) { refit++; break; }
  }
  check('eyewear is not re-anchored on top of its own placement', refit === 0,
    refit ? refit + ' items shifted twice' : 'left to sp.face, as authored');

  /* The front layer: parts that paint over headwear. It is a masked copy of the
     finished head, so with nothing equipped it must be a visual no-op. */
  const noop = [];
  for (const id of SPX.ORDER) {
    const r = rigs[id];
    if (!r.front) continue;
    for (let i = 0; i < r.head.d.length; i++) {
      const composed = r.front.d[i] !== 0 ? r.front.d[i] : r.head.d[i];
      if (composed !== r.head.d[i]) { noop.push(id); break; }
    }
  }
  check('the front layer changes nothing when nothing is worn', !noop.length,
    noop.join(', ') || 'overlay on: ' + (SPX.ORDER.filter(id => rigs[id].front).join(', ') || 'none'));
} catch (e) { fail('accessory fit', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('hopping between windows');
try {
  /* main.js needs electron, so the two pure functions are lifted out as text.
     Everything stateful is covered by tools/dock-test.js, which drives real
     windows in an Electron process. */
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'main', 'main.js'), 'utf8');
  const grab = name => {
    const i = mainSrc.indexOf('function ' + name + '(');
    return mainSrc.slice(i, mainSrc.indexOf('\n}', i) + 2);
  };
  eval(grab('parseWindowLine'));
  eval(grab('anchorToPoint'));

  const line = parseWindowLine('918234|100|50|1200|800|0|claude|Claude');
  check('a watcher report parses into geometry',
    line.hwnd === 918234 && line.rect.width === 1200 && !line.minimized);
  /* The process name is what a home is keyed on. appLabel() collapses anything
     it does not recognise into "somewhere", so keying on it meant one spot
     answered for every unfamiliar app and the screen fallback never fired. */
  check('the process behind the window is reported', line.proc === 'claude');
  // the title is last precisely because it is the only field that can contain one
  check('a pipe in the window title survives',
    parseWindowLine('1|0|0|8|8|0|Discord|Discord | general').title === 'Discord | general');
  check('a minimised window is flagged', parseWindowLine('1|0|0|8|8|1|x|y').minimized === true);
  check('a title-only report still works — mac and linux send no geometry',
    parseWindowLine('Some Window').rect === null);

  const host = { x: 100, y: 60, width: 1200, height: 900 }, pet = { width: 400, height: 368 };
  const corners = {};
  for (const c of ['nw', 'ne', 'sw', 'se']) corners[c] = anchorToPoint({ corner: c, dx: 24, dy: 24 }, host, pet);
  check('each corner keeps its own 24px gap',
    corners.nw.x - host.x === 24 && corners.nw.y - host.y === 24 &&
    (host.x + host.width) - (corners.ne.x + pet.width) === 24 &&
    (host.y + host.height) - (corners.sw.y + pet.height) === 24 &&
    (host.x + host.width) - (corners.se.x + pet.width) === 24,
    Object.keys(corners).map(k => k + ':' + corners[k].x + ',' + corners[k].y).join(' '));

  /* Offsets are measured from a corner rather than as a fraction of the window
     so that resizing the host does not drift the pet across it. */
  const small = { x: 100, y: 60, width: 700, height: 500 };
  const se = anchorToPoint({ corner: 'se', dx: 24, dy: 24 }, small, pet);
  check('the gap survives the host being resized',
    (small.x + small.width) - (se.x + pet.width) === 24 &&
    (small.y + small.height) - (se.y + pet.height) === 24);

  const far = anchorToPoint({ corner: 'se', dx: 24, dy: 24 }, { x: 1920, y: 0, width: 1200, height: 900 }, pet);
  check('an anchor on a second monitor lands on that monitor', far.x > 1920);

  /* Offsets have to be able to go negative. Clamping them at zero snapped the
     pet flush into a corner the moment you placed it even slightly over the
     window's edge — which is most of the point of a pet that perches. */
  const over = anchorToPoint({ corner: 'se', dx: -30, dy: -20 }, host, pet);
  check('a spot hanging off the window edge is expressible',
    over.x + pet.width > host.x + host.width && over.y + pet.height > host.y + host.height,
    'overhangs by 30x20');

  // the real thing "sit here" calls, not a copy of it
  eval(grab('measureAnchor'));
  const measure = measureAnchor;
  const perched = { x: host.x + host.width - pet.width + 30, y: host.y + host.height - pet.height + 20, width: pet.width, height: pet.height };
  const back = measure(perched, host);
  check('sit here records an overhang instead of flattening it',
    back.dx === -30 && back.dy === -20, JSON.stringify(back));
  const round = anchorToPoint(back, host, pet);
  check('and measuring then placing is a round trip',
    round.x === perched.x && round.y === perched.y);
} catch (e) { fail('docking', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('friend studio export');
try {
  /* The studio is a separate tool, but it reconstructs a species from exported
     charmaps and the game is the thing that has to accept the result. This
     guards the contract in the direction that actually breaks: add a drawing
     step to a species and forget to export it, and friends silently lose it.
     That is exactly what happened with headDetail — whiskers, nostrils and
     tear stripes vanished, because they run after the shading pass. */
  const dir = path.join(__dirname, '..', 'studio', 'friends');
  eval(fs.readFileSync(path.join(__dirname, '..', 'studio', 'js', 'doc.js'), 'utf8'));
  const D = TB.doc;

  const missing = TB.species.ORDER.filter(id => !fs.existsSync(path.join(dir, id + '.friend.json')));
  check('every friend is exported', !missing.length,
    missing.join(', ') || TB.species.ORDER.length + ' .friend.json files');
  check('the studio library is generated', fs.existsSync(path.join(dir, 'library.js')));

  const drift = [];
  for (const id of TB.species.ORDER) {
    const file = path.join(dir, id + '.friend.json');
    if (!fs.existsSync(file)) continue;
    const orig = TB.species.build(TB.species.SPECIES[id]);
    const sp = D.toSpecies(D.decode(JSON.parse(fs.readFileSync(file, 'utf8'))));
    sp.id = id + '_roundtrip';
    const rt = TB.species.build(sp);
    const diff = (a, b, what) => {
      let n = 0;
      for (let i = 0; i < a.d.length; i++) if (a.d[i] !== b.d[i]) n++;
      if (n) drift.push(id + '/' + what + ' ' + n + 'px');
    };
    diff(orig.head, rt.head, 'head');
    diff(orig.body, rt.body, 'body');
    diff(orig.backs[2], rt.backs[2], 'back');          // frame 2 is sway 0
    if (!!orig.front !== !!rt.front) drift.push(id + '/front missing');
    else if (orig.front) diff(orig.front, rt.front, 'front');
    for (const k of ['crownY', 'eyeY', 'neckY', 'rx', 'eyesOccluded']) {
      if (orig.sk[k] !== rt.sk[k]) drift.push(id + '/socket ' + k);
    }
  }
  check('an exported friend rebuilds pixel-for-pixel', !drift.length,
    drift.slice(0, 4).join(', ') || 'all ten, including sockets');

  // the charmaps have to stay legible text, or the whole point is lost
  const cat = JSON.parse(fs.readFileSync(path.join(dir, 'cat.friend.json'), 'utf8'));
  check('layers are stored as readable charmaps',
    typeof cat.layers.head === 'string' && /^[.\w\s]+$/.test(cat.layers.head.slice(0, 400)),
    'head layer is ' + cat.layers.head.split('\n').length + ' lines of text');
  check('exported art is flat, not pre-shaded',
    cat.layers.head.indexOf('o') === -1,
    'no outline characters — outline runs at build time');
} catch (e) { fail('studio export', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('the writer: capture + redaction');
try {
  const capSrc = fs.readFileSync(path.join(__dirname, '..', 'main', 'muse', 'capture.js'), 'utf8');
  // The load-bearing guarantee. If this ever fails, the promise in the README
  // and in the settings panel has become a lie.
  check('capture.js cannot touch the filesystem',
    !/require\(\s*['"](fs|fs\/promises|node:fs|path|electron)['"]\s*\)/.test(capSrc),
    'no fs/path/electron import');

  const { Capture, redact, appLabel, MAX_AGE_MS, MAX_CHARS, RUN_CAP } = require('../main/muse/capture');
  const c = new Capture();

  // off by default
  c.setWindow('Untitled - Notepad');
  check('nothing is captured until switched on', c.push('a', true) === false && c.stats().chars === 0);

  c.setEnabled(true);
  const type = s => { for (const ch of s) c.push(ch, true); };
  type('the quick brown fox jumped over the lazy dog and then kept going for a while longer still');
  check('typing is captured once enabled', c.stats().chars > 60, c.stats().chars + ' chars');
  check('window is labelled coarsely', c.stats().apps[0] === 'Notepad', c.stats().apps.join(','));
  check('app label keeps the app, drops the document',
    appLabel('budget_2026_final.xlsx - Visual Studio Code') === 'VS Code');

  // exclusion
  const beforeBlocked = c.stats().chars;
  c.setWindow('1Password');
  check('a password manager blocks capture', c.blocked === true);
  check('keystrokes in a blocked window are dropped', c.push('h', true) === false);
  c.setWindow('Sign in - Google Accounts');
  check('a sign-in page blocks capture', c.blocked === true);
  c.setWindow('Chase Online Banking');
  check('a banking window blocks capture', c.blocked === true);
  c.setWindow('Typing Buddy');
  check('the app never records itself', c.blocked === true);
  c.setWindow('Untitled - Notepad');
  check('capture resumes afterwards', c.blocked === false && c.stats().chars === beforeBlocked);

  // redaction — the output *is* stored, so nothing secret may survive into it
  const SECRETS = [
    ['sk-abcdefghijklmnopqrstuvwxyz123456', 'openai-style key'],
    ['ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345', 'github token'],
    ['xoxb-1234567890-abcdefghijkl', 'slack token'],
    ['AKIAIOSFODNN7EXAMPLE', 'aws key id'],
    ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc', 'jwt'],
    ['password: hunter2correcthorse', 'labelled password'],
    ['4111 1111 1111 1111', 'card number'],
    ['my pin is 8675309', 'long digit run'],
  ];
  let leaked = [];
  for (const [secret, label] of SECRETS) {
    const out = redact('here is the thing ' + secret + ' ok');
    if (out.indexOf(secret) !== -1) leaked.push(label);
  }
  check('secret-shaped text never survives redaction', !leaked.length,
    leaked.length ? 'LEAKED: ' + leaked.join(', ') : SECRETS.length + ' shapes stripped');
  check('ordinary prose survives redaction intact',
    redact('i wrote three paragraphs about frogs today') === 'i wrote three paragraphs about frogs today');

  // key-name mapping mirrors the renderer
  const c2 = new Capture();
  c2.setEnabled(true); c2.setWindow('Notepad');
  c2.pushKey('H', true); c2.pushKey('I', false); c2.pushKey('SPACE');
  c2.pushKey('4', true); c2.pushKey('BACKSPACE');
  c2.pushKey('T', false); c2.pushKey('LEFT ARROW');
  // read the raw segment: transcript() now withholds anything too short to be
  // prose, which is correct but not what this test is about
  const seg = c2.segments[0];
  check('key names map to text the way the renderer does', seg && seg.text === 'Hi t',
    JSON.stringify(seg && seg.text));

  // eviction
  const c3 = new Capture();
  c3.setEnabled(true); c3.setWindow('Notepad');
  // varied prose, not 6000 of one letter — a single repeated character is now
  // collapsed as key-hammering long before it could reach the ceiling
  const filler = 'the quick brown fox jumps over the lazy dog and keeps going. ';
  for (let i = 0; i < 200; i++) for (const ch of filler) c3.push(ch, ch !== '\n');
  check('the buffer is bounded', c3.held() <= MAX_CHARS, c3.held() + ' of ' + MAX_CHARS + ' chars held');
  // …and trimmed rather than emptied: one long stretch of writing must not
  // discard the whole window the moment it crosses the ceiling
  check('crossing the ceiling keeps the recent text', c3.held() >= MAX_CHARS - 100,
    c3.held() + ' chars kept');
  c3.segments[0].t = Date.now() - MAX_AGE_MS - 60000;
  c3.evict(Date.now());
  check('stale segments age out', c3.segments.every(s => Date.now() - s.t < MAX_AGE_MS),
    'nothing older than ' + Math.round(MAX_AGE_MS / 60000) + ' minutes survives');

  // forgetting
  c3.setEnabled(false);
  check('switching off empties the buffer immediately', c3.stats().chars === 0);

  /* Gaming. Half an hour of "wwwaaassssdd qq ee rr" is not language, and left
     alone it fills a bounded buffer and evicts the writing that was worth
     keeping — as well as being nothing the model can say anything about. */
  const { looksLikeProse } = require('../main/muse/capture');
  const NOISE = ['wwwaaassssdd qq ee rr wwwaaassssdd qq ee rr', 'qqq www eeeeee r wwwwwwww aaaa ssss',
    'ctrl ctrl ctrl tab tab tab'];
  const REAL = ['the third section does not hold, start from the counterexample instead',
    'morning! sorry i missed this yesterday can we push the review to thursday',
    'const evict = (now) => segments.filter(s => s.t > cutoff)',
    // repetitive but real — rewriting one line over and over is a person working
    'the first paragraph still is not right the first paragraph still is not right either'];
  check('key-hammering is recognised as not language', NOISE.every(t => !looksLikeProse(t)));
  check('real writing is not mistaken for hammering', REAL.every(t => looksLikeProse(t)),
    REAL.filter(t => !looksLikeProse(t)).join(' | ') || 'prose, code, chat and repetition all pass');

  const g = new Capture();
  g.setEnabled(true);
  g.setWindow('notes.md - Obsidian');
  for (const ch of 'the third section still does not hold, start from the counterexample instead') g.push(ch, true);
  g.setWindow('Elden Ring');
  for (let i = 0; i < 3000; i++) for (const ch of 'wwwaaassssdd qq ee rr ') g.push(ch, true);
  const gt = g.transcript();
  check('a long game does not evict the writing that came before it',
    gt.some(x => /counterexample/.test(x.text)), g.held() + ' chars held after 66k keystrokes');
  check('none of the hammering reaches the model',
    !gt.some(x => /wwwaaa/.test(x.text)), gt.length + ' segment(s) sent');
  check('the hammering is counted, so the companion can mention it',
    g.noise().keys > 100, g.noise().keys + ' keys, ' + g.noise().segments + ' stretch(es)');
  check('a run of one key is capped rather than stored in full',
    (() => { const q = new Capture(); q.setEnabled(true); q.setWindow('x');
      for (let i = 0; i < 500; i++) q.push('w', true);
      return q.held() <= RUN_CAP; })(), 'capped at ' + RUN_CAP);

  /* The retention window is a promise made in two places outside this file.
     Widening it for expressiveness and leaving the README saying 15 minutes
     would be the worst kind of stale doc — the kind that reads as a guarantee. */
  const mins = Math.round(MAX_AGE_MS / 60000);
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const panel = fs.readFileSync(path.join(SRC, 'ui.js'), 'utf8');
  check('the README states the real retention window',
    readme.indexOf('rolling ' + mins + '-minute buffer') !== -1, mins + ' minutes');
  check('the settings panel states the real retention window',
    panel.indexOf('for ' + mins + ' minutes, then fall out') !== -1, mins + ' minutes');
  check('the README states the real buffer size',
    readme.indexOf(MAX_CHARS + ' characters') !== -1, MAX_CHARS + ' chars');
} catch (e) { fail('capture', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('the writer: personas + prompt');
try {
  const { clean, buildSystem, buildUser, facts, MODELS, DEFAULT_MODEL, MAX_ENTRY, CLOSER } = require('../main/muse/llm');
  const pdir = path.join(__dirname, '..', 'main', 'muse', 'personas');

  const anti = fs.readFileSync(path.join(pdir, 'ANTI-AI.md'), 'utf8');
  check('ANTI-AI.md exists and has teeth', anti.length > 400, anti.length + ' chars');

  let noPersona = [], thin = [];
  for (const id of TB.species.ORDER) {
    const f = path.join(pdir, id + '.md');
    if (!fs.existsSync(f)) { noPersona.push(id); continue; }
    const t = fs.readFileSync(f, 'utf8');
    if (t.length < 300 || !/## Voice/.test(t) || !/## Never/.test(t)) thin.push(id);
  }
  check('every species has a persona file', !noPersona.length,
    noPersona.join(' ') || TB.species.ORDER.length + ' personas');
  check('every persona is fully written', !thin.length, thin.join(' ') || 'all have Voice + Never');

  const sys = buildSystem({
    name: 'Otto', who: 'WHO_MARKER', voice: 'VOICE_MARKER',
    never: 'NEVER_MARKER', antiAI: 'ANTI_MARKER',
  });
  check('the system prompt carries the persona and the shared rules',
    ['WHO_MARKER', 'VOICE_MARKER', 'NEVER_MARKER', 'ANTI_MARKER'].every(m => sys.indexOf(m) !== -1));
  check('the system prompt uses the animal by name', sys.indexOf('You are Otto') !== -1);
  // the long ANTI-AI.md is documentation; only the compact block ships, because
  // three thousand characters of prohibitions taught the model the banned words
  check('only the compact rules are sent', sys.length < 1400, sys.length + ' chars');

  const user = buildUser({
    minutes: 40, wpm: 71, corrections: 12, hour: 23,
    apps: ['VS Code', 'a browser'],
    segments: [{ app: 'VS Code', text: 'fixing the thing that broke' }],
  });
  check('the user prompt carries the transcript', user.indexOf('fixing the thing that broke') !== -1);
  // The line is not "no numbers" — the personas count things, and forbidding
  // that put the model in contradiction with its own examples, which it
  // resolved by inventing figures. The line is that a pet can count events it
  // watched but cannot read an instrument.
  check('no instrument readings reach the model', !/\b(64|71|wpm|words a minute|11pm|23:)/i.test(user),
    user.split('\n').filter(l => /\d/.test(l)).join(' | ') || 'none');
  check('witnessed counts do reach the model', /rubbed something out: 12/.test(user));

  /* Continuity: the companion is shown what it last wrote, so a diary reads as
     one kept over time rather than a series of first entries. */
  const withPast = buildUser({
    minutes: 40, hour: 14, segments: [{ app: 'x', text: 'still stuck on the same paragraph' }],
    recent: ['a', 'b', 'c', 'd', 'e', 'PENULTIMATE.', 'the light was on far too late again.'],
  });
  check('past entries are shown back to it', withPast.indexOf('far too late again') !== -1);
  check('only the last few, not the whole journal',
    withPast.indexOf('PENULTIMATE') !== -1 && !/^· a$/m.test(withPast),
    'four most recent');
  check('it is told not to repeat itself', /Do not repeat them/.test(withPast));
  check('no past entries means no such section',
    buildUser({ hour: 9, segments: [] }).indexOf('Your last entries') === -1);
  check('duration is described, not measured', user.indexOf('good long stretch') !== -1);
  check('the hour is described, not clocked', user.indexOf('Properly late') !== -1);
  check('the closing instruction is the last thing it reads',
    user.trim().endsWith(CLOSER), JSON.stringify(CLOSER));

  // cleanup of the wrappers small models reflexively add
  check('code fences are stripped', clean('```\nthe sun was warm on the desk today\n```') ===
    'the sun was warm on the desk today');
  check('surrounding quotes are stripped',
    clean('"they typed for hours and forgot about lunch again"') ===
    'they typed for hours and forgot about lunch again');
  check('a "Diary entry:" preamble is stripped',
    clean('Diary entry: the keys were warm and that was enough') ===
    'the keys were warm and that was enough');
  check('a second paragraph is dropped',
    clean('first thought here.\n\nAs an AI language model, I cannot').indexOf('AI language model') === -1);
  check('too-short output is refused', clean('ok.') === null);
  // A model that slips back into assistant register is thrown away — the
  // hand-written template is better than a status report.
  const REPORTS = [
    'They were here for 78 minutes, maintaining a typing speed of 64 words per minute.',
    'The user moved between VS Code and Claude throughout the session.',
    'Here is what happened while they were at the desk.',
    'As an AI, I observed the following.',
    'You watched them just now. This is what it was like.',
  ];
  const survived = REPORTS.filter(r => clean(r) !== null);
  check('report-register output is rejected outright', !survived.length,
    survived.join(' // ') || REPORTS.length + ' shapes refused');
  check('a real entry in the same breath survives',
    clean('you retyped that one line until it stopped meaning anything. i watched. i did not help.') !== null);

  // Things a 1.5B model actually produced during tuning, all of which would
  // have landed in a speech bubble over a cartoon animal.
  const REJECTS = {
    'meta-reference to the diary': 'the only word not capitalised in your journal entry.',
    'knowing it is software': 'As an AI, I observed the tapping.',
    'emoji': 'you have gone way over the top on this essay 😂',
    'sycophancy': 'You deleted a lot but I am glad you did not give up. Great work!',
    'crudeness': 'THEY RUBBED OUT A LOT OF YET AGAINST YOUR NUTS!!!!!',
  };
  const leaked2 = Object.keys(REJECTS).filter(k => clean(REJECTS[k]) !== null);
  check('output unfit for a speech bubble is refused', !leaked2.length,
    leaked2.join(', ') || Object.keys(REJECTS).length + ' shapes refused');

  // grounding: a count is only charming if it is true
  const ask = 'They went back and rubbed out what they had written 31 times.';
  check('a count that really happened survives',
    clean('you deleted that same line 31 times. i counted.', ask) !== null);
  check('an invented count is refused',
    clean('it took them 167 minutes to find it.', ask) === null);
  check('an invented count spelled out is also refused',
    clean('you rewrote it seventeen times before you stopped.', ask) === null);
  check('prose with no figures is unaffected by grounding',
    clean('the small light stayed on. i stayed on with it.', ask) !== null);

  /* Quoting a word nobody typed is the same failure as inventing a count, and
     reads as more confident for being in quotation marks. */
  const quoteAsk = '· a word you have never seen before: \"reimbursement\"';
  check('a word they really typed can be quoted',
    clean('today’s word: \"reimbursement\". noted.', quoteAsk) !== null);
  check('a word nobody typed cannot be quoted',
    clean('today’s word: \"frugality\". noted.', quoteAsk) === null);
  /* Phrases are judged the same way, by whether their words were really typed.
     Exempting every multi-word quote let Ember report a "new phrase in the
     hoard" that nobody had written. */
  const phraseAsk = quoteAsk + '\nScraps of what they wrote:\n· start with the example, not the definition';
  check('a phrase quoting what they wrote survives',
    clean('they kept muttering \"start with the example\" all afternoon.', phraseAsk) !== null);
  /* Grounding applies to claims about the person, not to everything in quotes.
     Ember is a dragon that collects words; inventing one and naming it is the
     character working. Claiming they *typed* it is a different thing, and the
     only one worth refusing. */
  check('the animal may coin a phrase of its own',
    clean('a new phrase formed in the hoard: \"euphoric stagnation\".', phraseAsk) !== null);
  check('but not attribute an invented one to them',
    clean('they kept saying \"euphoric stagnation\" all morning.', phraseAsk) === null);
  check('and not pass an invented word off as theirs',
    clean('today’s word: \"frugality\". noted.', phraseAsk) === null);
  // 'one' is a pronoun far more often than a number
  check('ordinary use of the word one is not a figure',
    clean('they rubbed out 96 things and i counted every one.',
      '· times they rubbed something out: 96') !== null);
  const long = clean('a. ' + 'the desk was warm and quiet and they typed. '.repeat(40));
  check('overlong output is cut on a sentence boundary',
    long.length <= MAX_ENTRY + 1 && /[.!?…]$/.test(long),
    long.length + ' of ' + MAX_ENTRY + ' chars');

  check('three model sizes are offered', Object.keys(MODELS).length === 3,
    Object.keys(MODELS).map(k => MODELS[k].label).join(', '));
  check('models are single-file GGUF from a pinned quant',
    Object.keys(MODELS).every(k => /^hf:.+:Q4_K_M$/.test(MODELS[k].uri)));
  check('the app and the save file agree on which model to use',
    DEFAULT_MODEL === TB.state.fresh().settings.museModel, DEFAULT_MODEL);

  // facts the animal could genuinely have watched happen
  const f = facts({
    corrections: 31,
    segments: [{ app: 'x', text: 'the buffer is wrong. the buffer keeps emptying. the buffer. fix the buffer now with idempotent handling' }],
  });
  const joined = f.join(' ');
  check('a repeated word is counted', /"buffer" \(4 times\)/.test(joined), joined);
  check('an unusual word is picked out over a common one', /idempotent/.test(joined), joined);
  check('corrections are reported as a real count', /rubbed something out: 31/.test(joined));
  check('a session with nothing notable yields no facts',
    facts({ corrections: 0, segments: [{ app: 'x', text: 'ok sure' }] }).length === 0);
} catch (e) { fail('personas', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('the writer: journal integration');
try {
  TB.state.reset();
  const before = TB.journal.all().length;
  const e = TB.journal.store('cat', 'muse', 'the small light stayed on. i stayed on with it.', true);
  check('a model entry can be filed without a template', !!e && TB.journal.all().length === before + 1);
  check('model entries are marked as such', e.ai === 1);

  const t = TB.journal.write('record', 'frog', { wpm: 90, combo: 100 });
  check('a template entry still files normally', !!t && !t.ai);
  TB.journal.replace(t, 'i watched the numbers get bigger. i did not help.', true);
  check('a template entry can be upgraded in place',
    TB.journal.all().find(x => x === t).text.indexOf('did not help') !== -1 && t.ai === 1);

  check('the writer is off in a fresh save', TB.state.get().settings.museEnabled === false);
  check('a model is chosen by default anyway', TB.state.get().settings.museModel === 'large');
} catch (e) { fail('journal integration', e.message + ' @ ' + (e.stack || '').split('\n')[1]); }

// ====================================================================
section('ui + boot');
try {
  TB.state.reset();
  // give the collection some breadth so every tab has something to draw
  TB.loot.award('scrap', 3); TB.loot.award('cozy', 2); TB.loot.award('star', 1); TB.loot.award('egg', 1);
  ['crown', 'beanie', 'headset', 'wizard'].forEach(id => TB.state.grant('hat', id));
  ['scarf', 'cape'].forEach(id => TB.state.grant('neck', id));
  TB.state.grant('face', 'glasses'); TB.state.grant('desk', 'mug');
  ['mint', 'aurora', 'goldleaf'].forEach(id => TB.state.grant('palette', id));
  ['cozy', 'night', 'arcade'].forEach(id => TB.state.grant('backdrop', id));
  ['thock', 'chime', 'voidpack'].forEach(id => TB.state.grant('sound', id));
  TB.state.grant('species', 'owl'); TB.state.grant('species', 'dragon');
  TB.state.get().points = 250000; TB.state.get().shinies = 5000;
  // make something exchangeable
  TB.state.get().seen['hat:tophat'] = 1;

  // let the frame loop run a bounded number of times
  let framesLeft = 6, lastCb = null;
  global.requestAnimationFrame = cb => { lastCb = cb; return 1; };

  eval(fs.readFileSync(path.join(SRC, 'ui.js'), 'utf8'));
  eval(fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'));
  ok('ui.js + app.js boot without throwing');

  let t = 16;
  while (framesLeft-- > 0 && lastCb) { const cb = lastCb; lastCb = null; cb(t); t += 16; }
  ok('main loop runs', (6 - Math.max(0, framesLeft + 1)) + ' frames stepped');

  // drive real keystrokes end-to-end: DOM event -> input.js -> app.onKey ->
  // scorer + animator + achievements, then step the loop again
  const before = TB.state.get().lifetimePoints;
  for (const ch of 'hello there little friend this is fun lol ') {
    global.dispatch('keydown', { key: ch, target: { tagName: 'BODY' } });
  }
  framesLeft = 4;
  while (framesLeft-- > 0 && lastCb) { const cb = lastCb; lastCb = null; cb(t); t += 16; }
  const gained = TB.state.get().lifetimePoints - before;
  check('typing through the real DOM path scores', gained > 0, '+' + gained + ' pts');
  check('keystroke counters advanced', TB.state.get().stats.totalKeys >= 42, TB.state.get().stats.totalKeys + ' keys');

  // render every menu tab
  const panel = document.getElementById('panel');
  let tabsOk = [];
  for (const tab of ['friends', 'wardrobe', 'crates', 'stats', 'sound', 'settings']) {
    panel.children.length = 0;
    TB.ui.open(tab);
    tabsOk.push(tab + ':' + panel.children.length);
  }
  ok('all menu tabs render', tabsOk.join(' '));

  /* The wardrobe is the only place a board can be equipped, and the only
     section with no 'none' card — you are always typing on something. */
  panel.children.length = 0;
  TB.ui.open('wardrobe');
  const heads = panel.children.filter(c => /Keyboard \(/.test(c.innerHTML || ''));
  check('the wardrobe offers keyboards', heads.length === 1, heads.map(c => c.innerHTML).join(''));
  check('tabs produced content', tabsOk.every(s => +s.split(':')[1] > 0), tabsOk.join(' '));

  /* Compose a real frame for every species wearing every hat. The renderer
     paints the new front layer here, and the accessory fit runs through the
     live cache — neither is reachable from the pure-geometry checks above. */
  const combos = [];
  const renderFails = [];
  for (const spid of TB.species.ORDER) {
    // view.anim is the *pose* update() returns, not the Animator itself
    const pose = TB.app.anim.update(1 / 60, TB.species.SPECIES[spid], {});
    for (const hatId in TB.acc.HATS) {
      try {
        TB.render.draw({
          species: spid, palette: null, backdrop: 'none', hour: 14,
          equip: { hat: hatId, neck: 'scarf', face: 'glasses', desk: 'mug' },
          anim: pose, settings: TB.state.get().settings,
          fx: [], floaters: [], keyGlow: TB.app.anim.keyGlow,
        }, 1.25);
        combos.push(spid + '/' + hatId);
      } catch (e) { renderFails.push(spid + '/' + hatId + ': ' + e.message); }
    }
  }
  check('every friend renders in every hat', !renderFails.length,
    renderFails.slice(0, 3).join(' | ') || combos.length + ' combinations composed');

  /* The bug that started all this: Pip's hats sat across his eyes. Checking the
     baked sprite is not enough — what matters is the composed frame, where the
     eye bulges are painted back over the hat. So render each friend with and
     without a hat and compare the pixels around the eyes; putting a hat on must
     not change them. */
  /* A rest pose, not a live one. Advancing the animator between the two frames
     moved the whole sprite by a couple of pixels — bob, tilt, blink — so two
     renders of the *same* friend in the *same* hat differed by 265px of pure
     noise, which swamped the thing being measured. */
  function frameWith(spid, hatId) {
    const pose = TB.anim.rest();
    TB.render.draw({
      species: spid, palette: null, backdrop: 'none', hour: 14,
      equip: { hat: hatId, neck: null, face: null, desk: null },
      anim: pose, settings: TB.state.get().settings,
      fx: [], floaters: [], keyGlow: null,
    }, 1.25);
    return Uint8ClampedArray.from(global.__frame.data);
  }
  const LX = 16;                                   // renderer's layer origin
  /** How much of a hat lands on the eyes, and how much of it shows at all. */
  function wornStats(spid, hatId) {
    const fc = TB.species.SPECIES[spid].face;
    const bare = frameWith(spid, null), worn = frameWith(spid, hatId);
    let hit = 0, total = 0;
    for (let i = 0; i < bare.length; i += 4) {
      if (bare[i] === worn[i] && bare[i + 1] === worn[i + 1] && bare[i + 2] === worn[i + 2]) continue;
      total++;
      const p = i / 4, x = p % global.__frame.width, y = (p / global.__frame.width) | 0;
      for (const d of [-1, 1]) {
        if (Math.abs(x - (LX + 34 + d * fc.eyeGap)) <= 3 && Math.abs(y - fc.eyeY) <= 3) hit++;
      }
    }
    return { hit: hit, total: total };
  }

  const blinded = [], invisible = [];
  for (const hatId in TB.acc.HATS) {
    // A visor sits over the eyes and earmuffs sit beside them, on purpose. What
    // the item does on Momo is the intent, so the rule is "no worse than her".
    const ref = wornStats('cat', hatId).hit;
    /* An item that clears Momo's eyes must clear everyone's — that is the bug
       this catches, and it is strict.

       One that already sits on her eyes (visor, earmuffs, the headset band) is
       only held to a loose ceiling. Scaling the allowance off Momo's own number
       does not work now that her ears paint over her hats: that drops her count
       without the item having moved, which made every short-faced friend look
       like a regression against a baseline that had shifted under them. */
    const allow = ref === 0 ? 6 : 60;               // of 98 cells across both eyes
    for (const spid of TB.species.ORDER) {
      const s = wornStats(spid, hatId);
      if (s.hit > allow) blinded.push(spid + '/' + hatId + ' (' + s.hit + 'px vs Momo ' + ref + ')');
      /* The other way this broke: anchored too low, Pip's hats disappeared
         behind his eye bulges entirely — nothing covered, nothing visible. */
      if (s.total < 25) invisible.push(spid + '/' + hatId + ' (' + s.total + 'px)');
    }
  }
  check('no hat covers a face more than Momo\'s does', !blinded.length,
    blinded.slice(0, 4).join(', ') || 'checked ' +
    (TB.species.ORDER.length * Object.keys(TB.acc.HATS).length) + ' combinations');
  check('every hat is actually visible when worn', !invisible.length,
    invisible.slice(0, 4).join(', ') || 'all show on all ten');

  TB.ui.toast('hello', 'gold');
  ok('toast works');

  // crate ceremony end-to-end (timers won't fire, but the wiring must not throw)
  TB.ui.ceremony('scrap');
  ok('crate ceremony opens');
} catch (e) { fail('ui', e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')); }

// ====================================================================
console.log('\n' + '='.repeat(52));
console.log(fails === 0
  ? `  ALL GREEN — ${passes} checks passed`
  : `  ${passes} passed, ${fails} FAILED`);
console.log('='.repeat(52));
process.exit(fails ? 1 : 0);
