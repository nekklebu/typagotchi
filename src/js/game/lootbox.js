/* =============================================================
   lootbox.js — crates, rarity tables, pity, dupe protection
   -------------------------------------------------------------
   Crates are the only way new cosmetics enter the game, but the
   system is built to never feel bad:
     • duplicates convert to Shinies
     • Shinies buy any *already-seen* item outright in the Exchange
     • a pity counter guarantees a rare every 10 and an epic every 40
   ============================================================= */
(function (TB) {
  'use strict';

  const RARITY = {
    starter: { label: 'Starter', color: '#8f95ad', shinies: 3, price: 30 },
    common: { label: 'Common', color: '#9fd8b0', shinies: 6, price: 45 },
    uncommon: { label: 'Uncommon', color: '#7fb0f0', shinies: 16, price: 120 },
    rare: { label: 'Rare', color: '#c78ff0', shinies: 45, price: 320 },
    epic: { label: 'Epic', color: '#ffcf6b', shinies: 140, price: 900 },
    /* Uber sits outside the economy on purpose: no pity can conjure one and
       no amount of Shinies can buy one. Rolling it is the only way. */
    uber: { label: 'UBER', color: '#ff6fd8', shinies: 500, noExchange: true, noPity: true },
  };
  const ORDER = ['starter', 'common', 'uncommon', 'rare', 'epic', 'uber'];

  const CRATES = {
    scrap: {
      id: 'scrap', name: 'Scrap Crate', cost: 28000, pulls: 1, color: '#9fd8b0',
      blurb: 'Odds and ends your friend found under the desk.',
      /* A vanishingly small uber weight even here, on purpose. Ubers used to
         live only in the two dearest crates, which meant the whole early game
         had no uber exposure at all — raising the odds did nothing because you
         weren't rolling. A lottery ticket in the cheap crate fixes the shape
         of the chase without making it common. */
      weights: { common: 80, uncommon: 18, rare: 2, epic: 0, uber: 0.05 },
      pools: ['palette', 'hat', 'neck', 'face', 'desk', 'board', 'backdrop', 'sound'],
    },
    cozy: {
      id: 'cozy', name: 'Cozy Crate', cost: 140000, pulls: 2, color: '#7fb0f0',
      blurb: 'Two pulls. Noticeably nicer things.',
      weights: { common: 45, uncommon: 40, rare: 13, epic: 2, uber: 0.5 },
      pools: ['palette', 'hat', 'neck', 'face', 'desk', 'board', 'backdrop', 'sound'],
    },
    star: {
      id: 'star', name: 'Starlight Crate', cost: 450000, pulls: 3, color: '#c78ff0',
      blurb: 'Three pulls, nothing common. Guaranteed rare or better.',
      weights: { common: 0, uncommon: 30, rare: 52, epic: 18, uber: 4.0 },
      guarantee: 'rare',
      pools: ['palette', 'hat', 'neck', 'face', 'desk', 'board', 'backdrop', 'sound'],
    },
    egg: {
      id: 'egg', name: 'Mystery Egg', cost: 600000, pulls: 1, color: '#ffcf6b',
      blurb: 'Something in here is alive. A new friend, guaranteed.',
      weights: { common: 55, rare: 33, epic: 12 },
      pools: ['species'],
      speciesOnly: true,
    },
  };

  // ---- catalogue (built lazily so module load order doesn't matter) ----
  let CATALOGUE = null;
  function catalogue() {
    if (CATALOGUE) return CATALOGUE;
    const out = [];
    for (const p of TB.palettes.LIST) {
      out.push({ kind: 'palette', id: p.id, name: p.name, rarity: p.rarity, species: p.species });
    }
    for (const slot of ['hat', 'neck', 'face', 'desk']) {
      for (const id in TB.acc.SLOTS[slot]) {
        const it = TB.acc.SLOTS[slot][id];
        out.push({ kind: slot, id: id, name: it.name, rarity: it.rarity || 'common' });
      }
    }
    for (const id in TB.render.BOARDS) {
      const b = TB.render.BOARDS[id];
      out.push({ kind: 'board', id: id, name: b.name, rarity: b.rarity || 'common' });
    }
    for (const id in TB.render.BACKDROPS) {
      const b = TB.render.BACKDROPS[id];
      out.push({ kind: 'backdrop', id: id, name: b.name, rarity: b.rarity || 'common' });
    }
    if (TB.audio && TB.audio.PACKS) {
      for (const id in TB.audio.PACKS) {
        const s = TB.audio.PACKS[id];
        out.push({ kind: 'sound', id: id, name: s.name, rarity: s.rarity || 'common' });
      }
    }
    for (const id of TB.species.ORDER) {
      const s = TB.species.SPECIES[id];
      out.push({ kind: 'species', id: id, name: s.name + ' the ' + s.kind, rarity: s.rarity === 'starter' ? 'common' : s.rarity });
    }
    CATALOGUE = out;
    return out;
  }
  /**
   * Items of a given rarity that could legitimately drop right now.
   * Species-locked palettes are withheld until you actually own that
   * friend — an uber for an animal you've never met would be a dud pull.
   */
  function poolFor(kinds, rarity) {
    const s = TB.state.get();
    return catalogue().filter(i =>
      kinds.indexOf(i.kind) !== -1 && i.rarity === rarity &&
      (!i.species || !!s.companions[i.species]));
  }

  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  function rollRarity(weights) {
    let total = 0;
    for (const r in weights) total += weights[r];
    let n = Math.random() * total;
    for (const r of ORDER) {
      if (!weights[r]) continue;
      n -= weights[r];
      if (n <= 0) return r;
    }
    return 'common';
  }

  /** One pull. Handles pity escalation and duplicate conversion. */
  function pull(crate) {
    const s = TB.state.get();
    let rarity = rollRarity(crate.weights);

    /* Pity only ever pulls a roll *up*, and never touches an uber — a
       natural uber must not be demoted to epic by the epic guarantee,
       and no counter may ever manufacture one. */
    if (rarity !== 'uber') {
      if (s.pity.epic >= 39) rarity = 'epic';
      else if (s.pity.rare >= 9 && ORDER.indexOf(rarity) < ORDER.indexOf('rare')) rarity = 'rare';
      else if (crate.guarantee && ORDER.indexOf(rarity) < ORDER.indexOf(crate.guarantee)) rarity = crate.guarantee;
    }

    // find a pool with anything in it, stepping down if that rarity is exhausted
    let pool = poolFor(crate.pools, rarity);
    let tries = 0;
    while (!pool.length && tries < ORDER.length) {
      const i = Math.max(0, ORDER.indexOf(rarity) - 1);
      rarity = ORDER[i];
      pool = poolFor(crate.pools, rarity);
      tries++;
    }
    if (!pool.length) pool = catalogue().filter(i => crate.pools.indexOf(i.kind) !== -1);
    if (!pool.length) return null;

    // strongly prefer something the player doesn't own yet
    const fresh = pool.filter(i => !TB.state.owns(i.kind, i.id));
    const item = fresh.length ? pick(fresh) : pick(pool);

    // pity bookkeeping
    if (rarity === 'uber' || rarity === 'epic') { s.pity.epic = 0; s.pity.rare = 0; }
    else if (rarity === 'rare') { s.pity.rare = 0; s.pity.epic++; }
    else { s.pity.rare++; s.pity.epic++; }

    const isNew = !TB.state.owns(item.kind, item.id);
    TB.state.grant(item.kind, item.id);

    let shinies = 0;
    if (!isNew) {
      shinies = (RARITY[item.rarity] || RARITY.common).shinies;
      s.shinies += shinies;
      s.stats.dupes++;
    }
    return {
      kind: item.kind, id: item.id, name: item.name, rarity: item.rarity,
      isNew: isNew, shinies: shinies,
    };
  }

  /** Open one crate from inventory. Returns an array of pull results. */
  function open(crateId) {
    const s = TB.state.get();
    const crate = CRATES[crateId];
    if (!crate) return { error: 'Unknown crate.' };
    if (!s.crates[crateId]) return { error: 'You don\'t have one of those.' };
    s.crates[crateId]--;
    s.stats.cratesOpened++;
    const results = [];
    for (let i = 0; i < crate.pulls; i++) {
      const r = pull(crate);
      if (r) results.push(r);
    }
    TB.state.save();
    return { crate: crate, results: results };
  }

  /**
   * Buy a crate with points.
   *   • Dragons pay a 10% surcharge (Hoard perk).
   *   • Prices climb as your collection fills, so the last stretch is the
   *     expensive one. Uber is excluded from that reckoning — it's gated by
   *     luck, not money, and counting it would make prices feel stuck.
   */
  function priceOf(crateId) {
    const crate = CRATES[crateId];
    if (!crate) return Infinity;
    const sp = TB.species.SPECIES[TB.state.get().active];
    const surcharge = sp && sp.perk.id === 'hoard' ? 1.1 : 1;
    return Math.round(crate.cost * surcharge * scarcity());
  }

  /**
   * Crates get dearer as the collection fills, which stretches the last
   * stretch rather than the first. Once everything attainable is owned the
   * surcharge lifts completely: at that point you are only buying for uber
   * pulls, and taxing a pure luck chase just makes it feel stuck.
   */
  function scarcity() {
    const pct = attainablePct();
    if (pct >= 1) return 1;
    return 1 + 1.4 * Math.pow(pct, 1.8);
  }

  /** Fraction of the non-uber catalogue owned. */
  function attainablePct() {
    const cat = catalogue().filter(i => i.rarity !== 'uber');
    if (!cat.length) return 0;
    let n = 0;
    for (const i of cat) if (TB.state.owns(i.kind, i.id)) n++;
    return n / cat.length;
  }
  function buy(crateId) {
    const s = TB.state.get();
    const price = priceOf(crateId);
    if (s.points < price) return { error: 'Not enough points.' };
    s.points -= price;
    s.crates[crateId] = (s.crates[crateId] || 0) + 1;
    TB.state.save();
    return { ok: true, price: price };
  }

  /** Exchange: spend Shinies on a specific item you've already seen drop. */
  function exchangePrice(item) {
    const base = (RARITY[item.rarity] || RARITY.common).price;
    return item.kind === 'species' ? base * 3 : base;
  }
  function exchangeable() {
    const s = TB.state.get();
    return catalogue().filter(i =>
      !RARITY[i.rarity].noExchange &&
      !TB.state.owns(i.kind, i.id) && s.seen[i.kind + ':' + i.id]);
  }
  function redeem(kind, id) {
    const s = TB.state.get();
    const item = catalogue().find(i => i.kind === kind && i.id === id);
    if (!item) return { error: 'Unknown item.' };
    if (RARITY[item.rarity] && RARITY[item.rarity].noExchange) {
      return { error: 'Uber items can only be found in crates.' };
    }
    if (TB.state.owns(kind, id)) return { error: 'Already owned.' };
    if (!s.seen[kind + ':' + id]) return { error: 'You haven\'t seen this one drop yet.' };
    const price = exchangePrice(item);
    if (s.shinies < price) return { error: 'Not enough shinies.' };
    s.shinies -= price;
    TB.state.grant(kind, id);
    return { ok: true, item: item, price: price };
  }

  /** Award a crate for free (level-ups, achievements, secrets). */
  function award(crateId, n) {
    const s = TB.state.get();
    s.crates[crateId] = (s.crates[crateId] || 0) + (n || 1);
    TB.state.save();
  }

  function collectionSummary() {
    const cat = catalogue();
    const by = {};
    for (const i of cat) {
      by[i.kind] = by[i.kind] || { owned: 0, total: 0 };
      by[i.kind].total++;
      if (TB.state.owns(i.kind, i.id)) by[i.kind].owned++;
    }
    const owned = cat.filter(i => TB.state.owns(i.kind, i.id)).length;
    return { by: by, owned: owned, total: cat.length, pct: owned / cat.length };
  }

  TB.loot = {
    RARITY: RARITY, ORDER: ORDER, CRATES: CRATES,
    catalogue: catalogue, open: open, buy: buy, priceOf: priceOf, award: award,
    exchangeable: exchangeable, exchangePrice: exchangePrice, redeem: redeem,
    collectionSummary: collectionSummary, attainablePct: attainablePct, scarcity: scarcity,
    invalidate() { CATALOGUE = null; },
  };
})(window.TB = window.TB || {});

