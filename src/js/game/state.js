/* =============================================================
   state.js — persistent save data
   -------------------------------------------------------------
   One JSON blob in localStorage (Electron persists this under the
   app's userData dir, so it survives updates). Versioned with a
   migration hook so future changes don't wipe anyone's collection.
   ============================================================= */
(function (TB) {
  'use strict';

  const KEY = 'typingbuddy.save.v1';
  const VERSION = 2;

  const STARTERS = {
    species: ['cat', 'frog'],
    palette: ['ginger', 'moss'],
    backdrop: ['none', 'void'],
    sound: ['soft'],
    board: ['stock'],
    hat: [], neck: [], face: [], desk: [],
  };

  function newCompanion(id) {
    const sp = TB.species.SPECIES[id];
    return {
      name: sp.name, palette: sp.pal,
      equip: { hat: null, neck: null, face: null, desk: null, board: 'stock' },
      level: 1, xp: 0,
      keys: 0, chars: 0, words: 0, errors: 0, timeMs: 0,
      points: 0, bestWpm: 0, bestCombo: 0, bestFlow: 0,
      born: Date.now(), lastUsed: Date.now(),
      triggersSeen: {}, sequencesFound: {},
    };
  }

  function fresh() {
    const s = {
      v: VERSION,
      points: 0, shinies: 0, lifetimePoints: 0,
      active: 'cat',
      companions: {},
      owned: {},
      seen: {},
      crates: { scrap: 1, cozy: 0, star: 0, egg: 0 },
      pity: { rare: 0, epic: 0 },
      backdrop: 'none',
      sound: {
        pack: 'soft', volume: 0.45, enabled: true,
        voiceVolume: 0.7, voiceEnabled: true, voiceChatter: true,
      },
      settings: {
        scale: 4, alwaysOnTop: true, clickThrough: false, compact: false,
        ghostChrome: true, showHud: true, showFloaters: true, reduceMotion: false,
        contextEnabled: true, contextRules: null,   // null = use defaults
        launchOnLogin: false, idleTrickle: true,
        // the embedded local writer — off until explicitly turned on
        museEnabled: false, museModel: 'large',
      },
      stats: {
        sessions: 0, totalKeys: 0, totalTimeMs: 0, totalWords: 0, totalErrors: 0,
        bestWpm: 0, bestCombo: 0, bestSessionPoints: 0,
        dayStreak: 0, lastDay: null, byHour: new Array(24).fill(0), byDay: {},
        cratesOpened: 0, dupes: 0,
      },
      achievements: {},
      journal: [], journalUnread: 0,
      lastSeen: Date.now(),
      createdAt: Date.now(),
    };
    for (const k in STARTERS) {
      s.owned[k] = {};
      for (const id of STARTERS[k]) { s.owned[k][id] = 1; s.seen[k + ':' + id] = 1; }
    }
    for (const id of STARTERS.species) s.companions[id] = newCompanion(id);
    return s;
  }

  let data = null;
  let loadIssue = null;     // surfaced by the app so a bad save isn't silent

  function load() {
    loadIssue = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) { data = fresh(); return data; }
      let json;
      if (TB.crypt && TB.crypt.isSealed(raw)) {
        json = TB.crypt.unseal(raw);              // throws on tampering
      } else {
        json = raw;                               // pre-encryption save; re-sealed on next write
        loadIssue = { code: 'legacy' };
      }
      data = migrate(JSON.parse(json));
    } catch (e) {
      loadIssue = { code: e.code === 'tampered' ? 'tampered' : 'unreadable', message: String(e.message || e) };
      console.warn('save unreadable, starting fresh:', e);
      data = fresh();
    }
    // defensive: fill in anything a partial save is missing
    const base = fresh();
    for (const k in base) if (data[k] === undefined) data[k] = base[k];
    for (const k in base.settings) if (data.settings[k] === undefined) data.settings[k] = base.settings[k];
    for (const k in base.stats) if (data.stats[k] === undefined) data.stats[k] = base.stats[k];
    for (const k in base.owned) if (!data.owned[k]) data.owned[k] = {};
    if (!data.companions[data.active]) data.active = Object.keys(data.companions)[0] || 'cat';
    if (!data.companions[data.active]) { data.companions.cat = newCompanion('cat'); data.active = 'cat'; }
    return data;
  }

  function migrate(d) {
    if (!d.v) d.v = 1;
    // v2: keyboards became collectable. Everybody already had one, so the
    // stock board is granted outright rather than left to drop.
    if (d.v < 2) {
      if (!d.owned) d.owned = {};
      if (!d.seen) d.seen = {};
      d.owned.board = d.owned.board || {};
      d.owned.board.stock = 1;
      d.seen['board:stock'] = 1;
      for (const id in d.companions) d.companions[id].equip.board = 'stock';
      d.v = 2;
    }
    return d;
  }

  let saveTimer = null;
  /** Sealed on the way out — see crypto.js for what that does and doesn't buy. */
  function serialise() {
    const json = JSON.stringify(data);
    return TB.crypt ? TB.crypt.seal(json) : json;
  }
  function save(immediate) {
    if (!data) return;
    data.lastSeen = Date.now();
    if (immediate) {
      try { localStorage.setItem(KEY, serialise()); } catch (e) { console.warn('save failed', e); }
      return;
    }
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; save(true); }, 2500);
  }

  function get() { return data || load(); }

  // ---- ownership helpers -------------------------------------------
  function owns(kind, id) { const o = get().owned[kind]; return !!(o && o[id]); }
  function ownedList(kind) { return Object.keys(get().owned[kind] || {}); }
  function grant(kind, id) {
    const s = get();
    if (!s.owned[kind]) s.owned[kind] = {};
    const isNew = !s.owned[kind][id];
    s.owned[kind][id] = (s.owned[kind][id] || 0) + 1;
    s.seen[kind + ':' + id] = 1;
    if (kind === 'species' && isNew && !s.companions[id]) s.companions[id] = newCompanion(id);
    save();
    return isNew;
  }
  function companion(id) {
    const s = get();
    return s.companions[id || s.active];
  }
  function active() { return companion(get().active); }

  function setActive(id) {
    const s = get();
    if (!s.companions[id]) return false;
    s.active = id;
    s.companions[id].lastUsed = Date.now();
    save();
    return true;
  }

  function reset() {
    data = fresh();
    save(true);
    return data;
  }

  /** Export is sealed too, so a .buddysave file is as un-editable as the live save. */
  function exportSave() {
    get();
    return serialise();
  }
  function importSave(blob) {
    let json = String(blob || '').trim();
    if (TB.crypt && TB.crypt.isSealed(json)) json = TB.crypt.unseal(json);   // throws {code:'tampered'}
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || !parsed.companions) throw new Error('Not a Typing Buddy save file.');
    data = migrate(parsed);
    save(true);
    return data;
  }
  function issue() { return loadIssue; }

  TB.state = {
    KEY: KEY, VERSION: VERSION, STARTERS: STARTERS,
    load: load, save: save, get: get, fresh: fresh, reset: reset,
    owns: owns, ownedList: ownedList, grant: grant,
    companion: companion, active: active, setActive: setActive,
    newCompanion: newCompanion, exportSave: exportSave, importSave: importSave,
    issue: issue,
  };
})(window.TB = window.TB || {});
