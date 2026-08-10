/* =============================================================
   palettes.js — slot -> hex resolution
   Every colourway is an unlockable. Species declare a default;
   the player can re-skin any companion with any owned palette.
   ============================================================= */
(function (TB) {
  'use strict';
  const S = TB.px.S;

  /**
   * shorthand builder: fur ramp (4), belly (2), inner (2), accent (2)
   * `extra` carries the rare optional bits — an explicit `outline`, a
   * `species` lock, or a `sparkle` colour for the uber tier.
   */
  function P(id, name, rarity, fur, belly, inner, accent, ink, extra) {
    const p = {
      id: id, name: name, rarity: rarity,
      fur: fur, belly: belly, inner: inner, accent: accent, ink: ink || '#241b2e',
    };
    if (extra) for (const k in extra) p[k] = extra[k];
    return p;
  }

  const LIST = [
    // ---- starters ----
    P('ginger', 'Ginger', 'common', ['#ffc98a', '#f0a55c', '#c9743a', '#8f4a24'], ['#fff1dc', '#e8cfae'], ['#ffa8bd', '#d97490'], ['#ffd98a', '#c99a3f']),
    P('moss', 'Moss', 'common', ['#b6e884', '#8bce5c', '#5c9a36', '#3a6b20'], ['#f0fbd6', '#d2e8ac'], ['#ffb3c7', '#d4788f'], ['#ffe08a', '#c9a13f']),
    P('dusk', 'Dusk', 'common', ['#c2b4ee', '#9e8dd6', '#7160ac', '#4a3d78'], ['#f4efff', '#d8cfef'], ['#ffc48a', '#d1904f'], ['#ffd27a', '#c99a3f']),
    P('blossom', 'Blossom', 'common', ['#ffcde0', '#ffb0cd', '#e07aa5', '#a8517a'], ['#fff5fa', '#f0dae5'], ['#ff7fae', '#cc537f'], ['#ffd6ea', '#d495b4']),
    P('cocoa', 'Cocoa', 'common', ['#c99a6e', '#a9764f', '#7a5133', '#513320'], ['#f5e4cd', '#dcc3a3'], ['#e88ba0', '#b96578'], ['#ffdca8', '#c9a06a']),
    P('slate', 'Slate', 'common', ['#b9c2d6', '#8f9ab4', '#666f88', '#434a5e'], ['#f0f3fa', '#d3d9e8'], ['#ffb0bd', '#cf7f8e'], ['#ffd27a', '#c99a3f']),

    // ---- uncommon ----
    P('mint', 'Mint Cream', 'uncommon', ['#a8ecd8', '#7fd6c2', '#4aa593', '#2c7264'], ['#eafffa', '#c9eee3'], ['#ff9db0', '#cf7186'], ['#ffe08a', '#c9a13f']),
    P('ember', 'Ember', 'uncommon', ['#ffb094', '#ff8a6b', '#d1543c', '#94331f'], ['#ffe6d6', '#f0c4ae'], ['#ffd27a', '#cf9a45'], ['#ffcf6b', '#c9902f']),
    P('inkwell', 'Inkwell', 'uncommon', ['#5f5a7d', '#464260', '#302d45', '#1e1c2c'], ['#d8d2ee', '#aca4cc'], ['#8f7fd6', '#5f52a0'], ['#7ee0c0', '#3f9c85']),
    P('cloud', 'Cloud', 'uncommon', ['#ffffff', '#e6e9f5', '#bcc1d6', '#8f95ad'], ['#ffffff', '#dfe3f0'], ['#ffb6c8', '#d0879a'], ['#ffd27a', '#c99a3f']),
    P('honey', 'Honey', 'uncommon', ['#ffe6a3', '#ffcf6b', '#d19f38', '#94701f'], ['#fff8e0', '#eddcb4'], ['#ff9db0', '#cf7186'], ['#c99a6e', '#8f6942']),

    // ---- rare ----
    P('lagoon', 'Lagoon', 'rare', ['#8fd8ff', '#5cb8ee', '#2f82b8', '#1a5580'], ['#e8f8ff', '#c2e4f5'], ['#ffb3c7', '#d4788f'], ['#ffe08a', '#c9a13f']),
    P('grape', 'Grape Soda', 'rare', ['#d4a0ff', '#b071e8', '#7f43b0', '#54277a'], ['#f7ebff', '#dcc4f0'], ['#7ee0c0', '#3f9c85'], ['#ffe08a', '#c9a13f']),
    P('sakura', 'Sakura Night', 'rare', ['#f5c2e0', '#d68fc4', '#9c5b90', '#66355f'], ['#fff0fa', '#e8cfe0'], ['#ffe08a', '#cfae4f'], ['#fff0fa', '#c9a0bc']),
    P('matcha', 'Matcha Latte', 'rare', ['#dbe8b0', '#b8cf7f', '#849c4f', '#556b2c'], ['#fdf6e0', '#e8dbb4'], ['#f0a55c', '#c07535'], ['#c99a6e', '#8f6942']),

    // ---- epic (animated / special) ----
    P('aurora', 'Aurora', 'epic', ['#9fffe0', '#6fd8ff', '#7f8fee', '#5a4fa0'], ['#f0fbff', '#cfe8f5'], ['#ff9ddb', '#cf6fab'], ['#fff0a0', '#d1bc4f'], '#22203a'),
    P('vhs', 'VHS Ghost', 'epic', ['#ff8fd0', '#8f9dff', '#5f6fd6', '#3a3f8f'], ['#e0fffa', '#a8e8e0'], ['#ffe08a', '#cfae4f'], ['#7effea', '#2fb0a0'], '#1a1830'),
    P('goldleaf', 'Gold Leaf', 'epic', ['#fff3c4', '#ffd970', '#d19f38', '#8f6a1a'], ['#fffbe8', '#f0e0b0'], ['#ffffff', '#e0d6b0'], ['#ffffff', '#d6cba8'], '#3a2c10'),
    P('voidcat', 'Event Horizon', 'epic', ['#3f3a66', '#2a2547', '#191630', '#0d0b1c'], ['#8f7fd6', '#5f52a0'], ['#ff5fa0', '#b03f70'], ['#7ee0ff', '#2f8fb0'], '#e8e0ff'),

    /* ================================================================
       UBER — vanishingly rare, no pity, not buyable in the Exchange.
       `tamago` is shared by every animal; the rest are species-locked,
       so a given one can only ever appear on the friend it belongs to.
       ================================================================ */

    // The original. One ink at four densities, exactly like a segment LCD.
    P('tamago', 'Tamago', 'uber',
      ['#b9bfae', '#949b88', '#666e5c', '#3d4437'],
      ['#cfd4c4', '#a7ae9a'], ['#7d856f', '#525a48'], ['#6b7360', '#434a3a'],
      '#242a1e', { outline: '#242a1e', sparkle: '#cfd4c4' }),

    // Nekomata — the two-tailed yokai. Midnight fur, spirit-fire eyes.
    P('nekomata', 'Nekomata', 'uber',
      ['#4a4f78', '#32365a', '#1e2140', '#0f1128'],
      ['#9fd8ff', '#6f9ecc'], ['#7ee8ff', '#3fa8c9'], ['#cfe9ff', '#8fb4d6'],
      '#e8f4ff', { species: 'cat', outline: '#080a18', sparkle: '#7ee8ff' }),

    // Poison dart warning colours, turned all the way up.
    P('goldendart', 'Golden Dart', 'uber',
      ['#ffe14a', '#f0b800', '#b07f00', '#6b4c00'],
      ['#fff6c4', '#e0cf8a'], ['#1a1a1a', '#000000'], ['#3fffe0', '#1aa899'],
      '#141208', { species: 'frog', outline: '#151000', sparkle: '#3fffe0' }),

    // Night sky caught in feathers.
    P('constellation', 'Constellation', 'uber',
      ['#5c4f9c', '#3e3470', '#261f4a', '#14102b'],
      ['#e8e4ff', '#b5aed9'], ['#ffd970', '#c99a2f'], ['#ffe9a8', '#d6b45f'],
      '#fff6d6', { species: 'owl', outline: '#0a0818', sparkle: '#ffe9a8' }),

    // Deep-sea translucence with gills that glow.
    P('abyssal', 'Abyssal Bloom', 'uber',
      ['#dff4ff', '#a8d8ee', '#6f9fbf', '#42627d'],
      ['#f4fdff', '#cfe8f2'], ['#ff4fd8', '#b02f96'], ['#7effea', '#2fb0a0'],
      '#1b2a35', { species: 'axolotl', outline: '#16323f', sparkle: '#ff4fd8' }),

    // Shrine-fox white, vermilion and gold.
    P('inari', 'Inari', 'uber',
      ['#ffffff', '#eae3d9', '#bda898', '#8a7263'],
      ['#ffffff', '#e6dcd0'], ['#e8442f', '#a8281a'], ['#ffd970', '#c99a2f'],
      '#2b1f1a', { species: 'shiba', outline: '#4a3225', sparkle: '#e8442f' }),

    // Pearlescent, like the moon rabbit's rice cake.
    P('moonmochi', 'Moonmochi', 'uber',
      ['#fdfaff', '#e6dcf5', '#bfb2d9', '#8d82a8'],
      ['#ffffff', '#eee6fa'], ['#ffb8e0', '#d182b0'], ['#e0d6ff', '#a99cd1'],
      '#3a3352', { species: 'bunny', outline: '#5b5178', sparkle: '#ffb8e0' }),

    // Obsidian scales with the fire still showing through the cracks.
    P('moltencore', 'Molten Core', 'uber',
      ['#4a4147', '#2e282e', '#1a161b', '#0c0a0d'],
      ['#ffb84a', '#d1741a'], ['#ff5a1a', '#c02f00'], ['#ffd970', '#e08a1a'],
      '#ffca6b', { species: 'dragon', outline: '#070507', sparkle: '#ff5a1a' }),

    // Sunset over a hot spring, steam and all.
    P('yuzuonsen', 'Yuzu Onsen', 'uber',
      ['#f0b98a', '#d18f5c', '#9c6136', '#63391c'],
      ['#fff3e0', '#e8d2b4'], ['#ffd93f', '#d1a01a'], ['#8fe0d8', '#3f9c92'],
      '#2e1a0c', { species: 'capybara', outline: '#33190a', sparkle: '#8fe0d8' }),

    // Polar night with the lights out over the ice.
    P('borealis', 'Borealis', 'uber',
      ['#2f4a6b', '#1e3049', '#12203a', '#0a1224'],
      ['#e8fbff', '#bce0ea'], ['#5fffc4', '#1fb88a'], ['#a88fff', '#6f52d6'],
      '#dffcff', { species: 'penguin', outline: '#050a14', sparkle: '#5fffc4' }),

    // Foxfire — kitsunebi, the flame that follows the trickster.
    P('kitsunebi', 'Kitsunebi', 'uber',
      ['#ff9a3f', '#e0621a', '#a33308', '#5c1a03'],
      ['#fff0d6', '#e8c9a0'], ['#ffe066', '#d1a41a'], ['#7ee0ff', '#2f9cc9'],
      '#2b1206', { species: 'redpanda', outline: '#2e0f02', sparkle: '#7ee0ff' }),
  ];

  const BY_ID = {};
  LIST.forEach(p => BY_ID[p.id] = p);

  /** Build the slot -> hex lookup array used by the blitter. */
  function resolve(palId, opts) {
    const p = BY_ID[palId] || BY_ID.ginger;
    opts = opts || {};
    const c = new Array(TB.px.NSLOT).fill('#ff00ff');
    c[S.EMPTY] = null;
    c[S.OUTLINE] = opts.outline || p.outline || shift(p.fur[3], -0.42);
    c[S.LIGHT] = p.fur[0];
    c[S.BASE] = p.fur[1];
    c[S.SHADE] = p.fur[2];
    c[S.DEEP] = p.fur[3];
    c[S.BELLY] = p.belly[0];
    c[S.BELLYS] = p.belly[1];
    c[S.INNER] = p.inner[0];
    c[S.INNERD] = p.inner[1];
    c[S.ACCENT] = p.accent[0];
    c[S.ACCENTD] = p.accent[1];
    c[S.INK] = p.ink;
    c[S.WHITE] = '#ffffff';
    c[S.BLUSH] = p.inner[0];
    c[S.CLOTH] = opts.cloth || '#e0576b';
    c[S.CLOTHD] = opts.clothD || '#a8384c';
    c[S.CLOTH2] = opts.cloth2 || '#5b8fd6';
    c[S.CLOTH2D] = opts.cloth2D || '#3a5f9c';
    c[S.METAL] = '#b8bdd6';
    c[S.METALD] = '#6f7590';
    c[S.GLOW] = opts.glow || '#ffe9a8';
    c[S.SHADOW] = '#000000';
    return c;
  }

  /** lighten/darken a hex by t in [-1,1] */
  function shift(hex, t) {
    let r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    if (t < 0) { r *= (1 + t); g *= (1 + t); b *= (1 + t); }
    else { r += (255 - r) * t; g += (255 - g) * t; b += (255 - b) * t; }
    const h = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + h(r) + h(g) + h(b);
  }

  /** Palettes this species is allowed to wear (species-locked ubers aside). */
  function forSpecies(speciesId) {
    return LIST.filter(p => !p.species || p.species === speciesId);
  }
  /** Is this palette legal on this species? Guards stale/imported saves. */
  function allowed(palId, speciesId) {
    const p = BY_ID[palId];
    return !!p && (!p.species || p.species === speciesId);
  }

  TB.palettes = {
    LIST: LIST, BY_ID: BY_ID, resolve: resolve, shift: shift,
    forSpecies: forSpecies, allowed: allowed,
  };
})(window.TB = window.TB || {});
