/* =============================================================
   renderer.js — scene compositor
   -------------------------------------------------------------
   Everything lands in one small RGBA buffer (100x92) which is then
   nearest-neighbour upscaled. Sprites are painted through per-layer
   colour LUTs so a red scarf and a gold crown can share a frame
   without fighting over palette slots.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px, S = P.S, SP = TB.species;

  const W = 100, H = 92;
  // LX centres the 80x88 part layer: SP.HX (34) + 16 == 50 == scene centre,
  // which is also the centre of the little keyboard below.
  const LX = 16, LY = 0;
  const HX = SP.HX + LX, HY = SP.HY + LY;
  const BX = SP.BX + LX, BY = SP.BY + LY;
  const DESK_Y = 78;                  // top of the desk surface
  const KEY_Y = 73;                   // top of the keyboard
  const ARM_Y = 63;

  let cv = null, ctx = null, off = null, offc = null, img = null, data = null;
  let scale = 4;

  // ---- pixel plotting into RGBA -----------------------------------
  let r_ = 0, g_ = 0, b_ = 0, a_ = 255;
  /* A missing colour used to die here on `undefined.slice(...)`, three layers
     below whatever actually forgot to pass one, so the stack named the victim
     and never the culprit.

     Now: paint it magenta and name the caller ONCE. Magenta because it is
     visible and obviously wrong — a silent fallback to black hides the bug on
     a dark backdrop. Once because this runs per colour-set, and a `trace` in
     here emits millions of stacks and makes the test suite look hung rather
     than slow. */
  const _noColour = {};
  function rgb(hex) {
    if (typeof hex !== 'string' || hex.charCodeAt(0) !== 35) {
      const at = ((new Error().stack || '').split('\n')[2] || '?').trim();
      if (!_noColour[at]) {
        _noColour[at] = 1;
        console.warn('[renderer] no colour (' + hex + ') from ' + at);
      }
      hex = '#ff00ff';
    }
    r_ = parseInt(hex.slice(1, 3), 16); g_ = parseInt(hex.slice(3, 5), 16); b_ = parseInt(hex.slice(5, 7), 16);
  }

  function plot(x, y, alpha) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    if (alpha === undefined || alpha >= 1) { data[i] = r_; data[i + 1] = g_; data[i + 2] = b_; data[i + 3] = 255; return; }
    if (alpha <= 0) return;
    data[i] = data[i] + (r_ - data[i]) * alpha;
    data[i + 1] = data[i + 1] + (g_ - data[i + 1]) * alpha;
    data[i + 2] = data[i + 2] + (b_ - data[i + 2]) * alpha;
    data[i + 3] = Math.max(data[i + 3], 255 * alpha);
  }
  function plotHex(x, y, hex, alpha) { rgb(hex); plot(x, y, alpha); }
  function fillRect(x, y, w, h, hex, alpha) {
    rgb(hex);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) plot(x + i, y + j, alpha);
  }

  /**
   * Paint a slot-buffer / sprite through a LUT.
   * opts: {flip, alpha, shear(row)->dx, only, skip, tint}
   */
  function paint(sp, x, y, lut, opts) {
    opts = opts || {};
    const flip = !!opts.flip, alpha = opts.alpha === undefined ? 1 : opts.alpha;
    const shear = opts.shear;
    for (let j = 0; j < sp.h; j++) {
      const dx = shear ? Math.round(shear(j)) : 0;
      for (let i = 0; i < sp.w; i++) {
        const v = sp.d[j * sp.w + (flip ? sp.w - 1 - i : i)];
        if (v === S.EMPTY) continue;
        /* A slot the LUT does not define is skipped rather than painted.
           Silent on purpose: sprites legitimately carry slots a given LUT has
           no opinion about, so warning here would cry wolf on every frame.
           The loud one is `rgb()`, for colours that were meant to exist. */
        const hex = opts.tint || lut[v];
        if (!hex) continue;
        plotHex(x + i + dx, y + j, hex, alpha);
      }
    }
  }

  // ---- 3x5 pixel font ---------------------------------------------
  const GLYPH = {
    '0': '###|#.#|#.#|#.#|###', '1': '.#.|##.|.#.|.#.|###', '2': '###|..#|###|#..|###',
    '3': '###|..#|###|..#|###', '4': '#.#|#.#|###|..#|..#', '5': '###|#..|###|..#|###',
    '6': '###|#..|###|#.#|###', '7': '###|..#|..#|..#|..#', '8': '###|#.#|###|#.#|###',
    '9': '###|#.#|###|..#|###',
    '+': '...|.#.|###|.#.|...', '-': '...|...|###|...|...', 'x': '...|#.#|.#.|#.#|...',
    '%': '#.#|..#|.#.|#..|#.#', '.': '...|...|...|...|.#.', ',': '...|...|...|.#.|#..',
    '!': '.#.|.#.|.#.|...|.#.', '?': '##.|..#|.#.|...|.#.', ':': '...|.#.|...|.#.|...',
    "'": '.#.|.#.|...|...|...', '/': '..#|..#|.#.|#..|#..', '*': '#.#|.#.|#.#|...|...',
    ' ': '...|...|...|...|...',
    'A': '.#.|#.#|###|#.#|#.#', 'B': '##.|#.#|##.|#.#|##.', 'C': '.##|#..|#..|#..|.##',
    'D': '##.|#.#|#.#|#.#|##.', 'E': '###|#..|##.|#..|###', 'F': '###|#..|##.|#..|#..',
    'G': '.##|#..|#.#|#.#|.##', 'H': '#.#|#.#|###|#.#|#.#', 'I': '###|.#.|.#.|.#.|###',
    'J': '..#|..#|..#|#.#|.#.', 'K': '#.#|#.#|##.|#.#|#.#', 'L': '#..|#..|#..|#..|###',
    'M': '#.#|###|###|#.#|#.#', 'N': '#.#|###|###|###|#.#', 'O': '.#.|#.#|#.#|#.#|.#.',
    'P': '##.|#.#|##.|#..|#..', 'Q': '.#.|#.#|#.#|##.|.##', 'R': '##.|#.#|##.|#.#|#.#',
    'S': '.##|#..|.#.|..#|##.', 'T': '###|.#.|.#.|.#.|.#.', 'U': '#.#|#.#|#.#|#.#|.##',
    'V': '#.#|#.#|#.#|#.#|.#.', 'W': '#.#|#.#|###|###|#.#', 'X': '#.#|#.#|.#.|#.#|#.#',
    'Y': '#.#|#.#|.#.|.#.|.#.', 'Z': '###|..#|.#.|#..|###',
  };
  function textW(s) { return s.length * 4 - 1; }
  function text(s, x, y, hex, alpha, shadow) {
    s = String(s).toUpperCase();
    for (let n = 0; n < s.length; n++) {
      const g = GLYPH[s[n]] || GLYPH['?'];
      const rows = g.split('|');
      for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) {
        if (rows[j][i] !== '#') continue;
        if (shadow) plotHex(x + n * 4 + i, y + j + 1, shadow, alpha);
        plotHex(x + n * 4 + i, y + j, hex, alpha);
      }
    }
  }
  function textC(s, cx, y, hex, alpha, shadow) { text(s, Math.round(cx - textW(s) / 2), y, hex, alpha, shadow); }

  // ---- tiny FX sprites --------------------------------------------
  const FXS = {
    heart: P.sprite('.i.i.\niiiii\niiiii\n.iii.\n..i..', 'fx:heart'),
    star: P.sprite('..a..\n.aaa.\naaaaa\n.aaa.\n..a..', 'fx:star'),
    spark: P.sprite('..a..\n.aaa.\n..a..', 'fx:spark'),
    note: P.sprite('..ee\n..ee\n..e.\nee.e\neee.', 'fx:note'),
    zzz: P.sprite('eee\n..e\n.e.\ne..\neee', 'fx:zzz'),
    sweat: P.sprite('.w.\nwww\nwww\n.w.', 'fx:sweat'),
    coin: P.sprite('.aa.\naAAa\naAAa\n.aa.', 'fx:coin'),
    smoke: P.sprite('.ww.\nwwww\nwwww\n.ww.', 'fx:smoke'),
    bang: P.sprite('.e.\n.e.\n.e.\n...\n.e.', 'fx:bang'),
    quest: P.sprite('ee.\n..e\n.e.\n...\n.e.', 'fx:quest'),
    bubble: P.sprite('.ww.\nw..w\nw..w\n.ww.', 'fx:bubble'),
    crumb: P.sprite('e', 'fx:crumb'),
    confetti: P.sprite('xx\nxx', 'fx:confetti'),
  };
  const FX_LUT = (() => {
    const l = new Array(P.NSLOT).fill('#ffffff');
    l[S.INNER] = '#ff6f91'; l[S.INNERD] = '#c94a6b';
    l[S.ACCENT] = '#ffd970'; l[S.ACCENTD] = '#c99a2f';
    l[S.INK] = '#efe9ff'; l[S.WHITE] = '#dff2ff';
    l[S.CLOTH] = '#7ee0c0'; l[S.EMPTY] = null;
    return l;
  })();

  // ---- backdrops ---------------------------------------------------
  const BACKDROPS = {
    /* The desktop-pet default: nothing is painted at all, so the window
       composites straight onto whatever is behind it. The desk slab is
       skipped too — only the creature and its keyboard remain. */
    none: {
      name: 'Transparent', rarity: 'starter', transparent: true,
      draw() { },
    },
    /* ================================================================
       UBER. Not a picture behind your friend — a shell around them.
       `draw` lays down the LCD panel, `drawFront` paints the plastic
       body over everything else, so the companion is genuinely inside
       the screen rather than pasted on top of a photo of one.
       ================================================================ */
    tamagoshell: {
      name: 'Tamago Shell', rarity: 'uber',
      // screen window, in scene pixels
      sx: 15, sy: 9, sw: 70, sh: 63,
      draw(t) {
        const B = BACKDROPS.tamagoshell;
        // the LCD itself: flat, slightly warm grey-green, faint pixel grid
        fillRect(B.sx, B.sy, B.sw, B.sh, '#a7ad91');
        for (let y = B.sy; y < B.sy + B.sh; y += 2) fillRect(B.sx, y, B.sw, 1, '#a2a88c');
        for (let x = B.sx; x < B.sx + B.sw; x += 2) fillRect(x, B.sy, 1, B.sh, '#a2a88c');
        // the glassy sheen every one of these had across the top-left
        for (let i = 0; i < 14; i++) {
          fillRect(B.sx + 2 + i, B.sy + 2, 8 - Math.floor(i / 3), 1, '#b6bb9f', 0.5);
        }
      },
      drawFront(t) {
        const B = BACKDROPS.tamagoshell;
        const x0 = B.sx, y0 = B.sy, x1 = B.sx + B.sw, y1 = B.sy + B.sh;
        // Everything outside the screen is shell. Drawn as an egg: for each
        // row, work out the half-width of the body and fill from its edge in.
        for (let y = 0; y < H; y++) {
          const k = (y - H / 2) / (H / 2);                 // -1 .. 1
          const eggW = Math.round((W / 2 - 1) * Math.sqrt(Math.max(0, 1 - k * k * 0.86)) * (k < 0 ? 0.93 : 1));
          const cx = W / 2;
          const inScreen = y >= y0 && y < y1;
          const lo = inScreen ? x0 : Math.round(cx - eggW);
          const hi = inScreen ? x1 : Math.round(cx + eggW);
          // shell body from the egg edge inward to the screen (or across)
          for (let x = 0; x < W; x++) {
            const outsideEgg = x < cx - eggW || x > cx + eggW;
            if (outsideEgg) { fillRect(x, y, 1, 1, '#00000000', 0); continue; }
            if (inScreen && x >= lo && x < hi) continue;    // leave the LCD alone
            // shell shading: lighter up-left, darker down-right
            const shade = (x - cx) / Math.max(1, eggW) + k;
            const col = shade < -0.75 ? '#f2eee4' : shade < 0.15 ? '#ddd7c8' : shade < 0.9 ? '#c4bda9' : '#a89f88';
            fillRect(x, y, 1, 1, col);
          }
          // rim highlight down the left edge of the egg
          if (eggW > 2) fillRect(Math.round(cx - eggW), y, 1, 1, '#fffdf6');
        }
        // bezel around the screen
        rectOutline(x0 - 2, y0 - 2, B.sw + 4, B.sh + 4, '#8f8874');
        rectOutline(x0 - 1, y0 - 1, B.sw + 2, B.sh + 2, '#6e6857');
        // three buttons along the bottom, the middle one sunk slightly
        for (let i = -1; i <= 1; i++) {
          const bx = W / 2 + i * 15, by = H - 12 + (i === 0 ? 1 : 0);
          circle(bx, by, 5, '#8f8874');
          circle(bx, by, 4, i === 0 ? '#b0a894' : '#c8c0ac');
          circle(bx - 1, by - 1, 1, '#e8e2d2');
        }
        // brand text, because of course
        textC('TAMAGO', W / 2, y1 + 4, '#8f8874', 0.9);
      },
    },
    void: {
      name: 'Void', rarity: 'starter',
      draw(t) {
        for (let y = 0; y < H; y++) {
          const k = y / H;
          const c = mix('#241f38', '#12101d', k);
          fillRect(0, y, W, 1, c);
        }
      },
    },
    cozy: {
      name: 'Cozy Room', rarity: 'common',
      draw(t) {
        fillRect(0, 0, W, DESK_Y, '#5b4a63');
        for (let x = 0; x < W; x += 6) fillRect(x, 0, 1, DESK_Y, '#66546f');
        fillRect(0, 52, W, 3, '#40354c');                    // dado rail
        fillRect(0, 55, W, DESK_Y - 55, '#4a3d56');
        fillRect(18, 12, 26, 20, '#3a2f45');                  // framed picture
        fillRect(20, 14, 22, 16, '#8f6f9c');
        fillRect(24, 22, 6, 8, '#c9a0d6'); fillRect(32, 18, 7, 12, '#a884b8');
        fillRect(66, 8, 20, 28, '#3a2f45');                   // shelf
        fillRect(68, 10, 3, 12, '#e0576b'); fillRect(72, 12, 3, 10, '#5b8fd6');
        fillRect(76, 9, 3, 13, '#6fc470'); fillRect(80, 13, 4, 9, '#ffd970');
        fillRect(66, 36, 20, 2, '#2e2438');
      },
    },
    night: {
      name: 'Night Sky', rarity: 'common',
      draw(t) {
        for (let y = 0; y < DESK_Y; y++) fillRect(0, y, W, 1, mix('#161d3d', '#3a2f56', y / DESK_Y));
        const N = 34;
        for (let i = 0; i < N; i++) {
          const x = (i * 37) % W, y = (i * 53) % (DESK_Y - 10);
          const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.4 + i));
          plotHex(x, y, '#ffffff', tw);
        }
        circle(76, 16, 8, '#f5eec4');
        circle(72, 13, 7, '#161d3d');
      },
    },
    forest: {
      name: 'Deep Forest', rarity: 'rare',
      draw(t) {
        for (let y = 0; y < DESK_Y; y++) fillRect(0, y, W, 1, mix('#1d3326', '#2f5238', y / DESK_Y));
        for (let layer = 0; layer < 3; layer++) {
          const col = ['#16261c', '#1d3325', '#26422e'][layer];
          const base = 42 + layer * 12, wid = 12 - layer * 2;
          for (let x = -6 + layer * 5; x < W + 10; x += wid + 4) {
            for (let k = 0; k < 5; k++) {
              const hw = Math.round((5 - k) * wid / 5) + 2;
              fillRect(x - hw, base - k * 6 - 12, hw * 2, 7, col);
            }
            fillRect(x - 1, base - 12, 3, 16, col);
          }
        }
        for (let i = 0; i < 8; i++) {                          // fireflies
          const a = t * 0.6 + i * 1.1;
          plotHex(20 + ((i * 13) % 60) + Math.sin(a) * 4, 30 + ((i * 21) % 30) + Math.cos(a * 1.3) * 3,
            '#ffe9a8', 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i)));
        }
      },
    },
    cafe: {
      name: 'Rainy Cafe', rarity: 'rare',
      draw(t) {
        fillRect(0, 0, W, DESK_Y, '#4a3b3a');
        fillRect(10, 6, 80, 54, '#2b3a4a');                    // window
        for (let y = 8; y < 58; y++) fillRect(12, y, 76, 1, mix('#3f5a70', '#27364a', y / 58));
        for (let i = 0; i < 26; i++) {                          // rain streaks
          const x = 12 + ((i * 29) % 76);
          const y = (((i * 17) + t * 46) % 50) + 8;
          plotHex(x, y, '#7fa8c4', 0.5); plotHex(x, y + 1, '#9cc0d8', 0.35);
        }
        fillRect(10, 6, 80, 2, '#33282a'); fillRect(10, 58, 80, 3, '#33282a');
        fillRect(48, 6, 3, 54, '#33282a'); fillRect(10, 30, 80, 2, '#33282a');
        fillRect(0, 60, W, DESK_Y - 60, '#3d3130');
      },
    },
    arcade: {
      name: 'Neon Arcade', rarity: 'epic',
      draw(t) {
        for (let y = 0; y < DESK_Y; y++) fillRect(0, y, W, 1, mix('#1a0f2e', '#2d1247', y / DESK_Y));
        const hz = 46;
        for (let i = -10; i <= 10; i++) {                      // perspective grid
          const x0 = W / 2 + i * 3, x1 = W / 2 + i * 22;
          lineTo(x0, hz, x1, DESK_Y, '#ff2fa0', 0.5);
        }
        for (let k = 0; k < 8; k++) {
          const y = hz + Math.pow(k / 8, 2.1) * (DESK_Y - hz);
          fillRect(0, Math.round(y), W, 1, '#3fe0ff');
        }
        circle(W / 2, hz - 2, 16, '#ff5fa0');
        for (let k = 0; k < 5; k++) fillRect(W / 2 - 16, hz - 12 + k * 4, 32, 2, '#2d1247');
      },
    },
    space: {
      name: 'Low Orbit', rarity: 'epic',
      draw(t) {
        fillRect(0, 0, W, DESK_Y, '#0b0a1a');
        for (let i = 0; i < 50; i++) {
          const x = (i * 41) % W, y = (i * 67) % DESK_Y;
          plotHex(x, y, i % 7 === 0 ? '#9fd8ff' : '#ffffff', 0.3 + 0.7 * Math.abs(Math.sin(t * 1.1 + i)));
        }
        circle(22, 58, 26, '#2f4f8f'); circle(22, 58, 24, '#3f6fb0');
        for (let i = 0; i < 5; i++) fillRect(4 + i * 8, 40 + (i % 3) * 4, 10, 3, '#4f8f6f');
        circle(78, 14, 7, '#e0c9a0'); circle(76, 12, 2, '#c0a880'); circle(80, 17, 1, '#c0a880');
      },
    },
  };
  /** Time-of-day wash: [hex, alpha], or null in flat daylight. */
  function daylight(h) {
    if (h < 5) return ['#1b2a5e', 0.30];      // small hours, deep blue
    if (h < 7) return ['#5e3a6e', 0.20];      // first light, violet
    if (h < 9) return ['#ffb36b', 0.13];      // morning, warm
    if (h < 17) return null;                  // daylight, untinted
    if (h < 19) return ['#ff9a4a', 0.15];     // golden hour
    if (h < 21) return ['#7a4a7e', 0.20];     // dusk
    return ['#22306b', 0.26];                 // night
  }

  function rectOutline(x, y, w, h, hex, alpha) {
    fillRect(x, y, w, 1, hex, alpha); fillRect(x, y + h - 1, w, 1, hex, alpha);
    fillRect(x, y, 1, h, hex, alpha); fillRect(x + w - 1, y, 1, h, hex, alpha);
  }
  function circle(cx, cy, r, hex) {
    rgb(hex);
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
      for (let x = -w; x <= w; x++) plot(cx + x, cy + y);
    }
  }
  /** A cog: rim, hub, and six teeth at whatever angle it has turned to. */
  function gear(cx, cy, r, ang, hex) {
    for (let a = 0; a < 26; a++) {
      const th = a / 26 * Math.PI * 2;
      plotHex(cx + Math.cos(th) * r, cy + Math.sin(th) * r, hex, .5);
    }
    for (let i = 0; i < 6; i++) {
      const th = ang + i / 6 * Math.PI * 2;
      plotHex(cx + Math.cos(th) * (r + 1), cy + Math.sin(th) * (r + 1), hex, .95);
    }
    plotHex(cx, cy, hex, .75);
  }
  function lineTo(x0, y0, x1, y1, hex, alpha) {
    rgb(hex);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) plot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, alpha);
  }
  function mix(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
    const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
    const h = n => Math.round(n).toString(16).padStart(2, '0');
    return '#' + h(pa[0] + (pb[0] - pa[0]) * t) + h(pa[1] + (pb[1] - pa[1]) * t) + h(pa[2] + (pb[2] - pa[2]) * t);
  }

  // ---- desk + keyboard ---------------------------------------------
  const KEYS_X = 24, KEY_COLS = 13, KEY_W = 4;
  function drawDesk(view, t) {
    const theme = view.deskTheme || { top: '#6b5340', edge: '#8a6c52', front: '#4b3a2c' };
    fillRect(0, DESK_Y, W, 2, theme.edge);
    fillRect(0, DESK_Y + 2, W, H - DESK_Y - 2, theme.front);
    fillRect(0, DESK_Y - 1, W, 1, theme.top);
    for (let x = 3; x < W; x += 17) fillRect(x, DESK_Y + 4, 9, 1, '#00000022');
  }

  /* ================================================================
     BOARDS — the thing they are actually typing on.
     ----------------------------------------------------------------
     Scene furniture rather than something worn, so these draw live
     each frame from a spec instead of being baked into a sprite. A
     board supplies its colours and, if it wants to be more than a
     repaint, overrides one of the painters below.

     The long key sits at the BACK of the deck, directly under the
     paws. It used to be a two-pixel lip along the front, where a
     press was hidden behind the desk edge — the one key you hit
     hundreds of times an hour was the only one you couldn't see
     light up.
     ================================================================ */
  const G = {
    deckX: KEYS_X - 2, deckY: KEY_Y - 2, deckW: KEY_COLS * KEY_W + 4, deckH: 14,
    longX: KEYS_X + 3, longY: KEY_Y - 1, longW: KEY_COLS * KEY_W - 8, longH: 3,
    rowY: [KEY_Y + 4, KEY_Y + 8], capW: 3, capH: 3,
  };

  function deckPlate(B, view, t) {
    fillRect(G.deckX - 1, G.deckY - 1, G.deckW + 2, G.deckH + 2, B.edge);
    fillRect(G.deckX, G.deckY, G.deckW, G.deckH, B.deck);
    fillRect(G.deckX, G.deckY, G.deckW, 1, B.deckTop);
  }

  /* The long key. Its whole length lights at once, in a colour of its own,
     with a halo the letter keys never get — a space has to be unmistakable
     at a glance, not a slightly brighter three-pixel square. */
  function longPlate(B, view, k) {
    const lit = B.longLit || '#ffd970';
    fillRect(G.longX, G.longY, G.longW, G.longH, k > .04 ? mix(B.long, lit, k) : B.long);
    fillRect(G.longX, G.longY, G.longW, 1, k > .04 ? mix(B.longTop, '#ffffff', k * .75) : B.longTop);
    if (k > .04) longHalo(lit, k);
  }
  function longHalo(lit, k) {
    for (let i = 1; i <= 3; i++) {
      fillRect(G.longX - i * 2, G.longY - i, G.longW + i * 4, G.longH + i * 2, lit, .13 * k / i);
    }
    fillRect(G.longX, G.longY - 1, G.longW, 1, lit, .5 * k);
  }

  function capPlate(B, kx, ky, k, view) {
    const dy = (B.sink && k > .45) ? 1 : 0;
    const lit = B.lit || view.glowColor || '#ffd970';
    fillRect(kx, ky + dy, G.capW, G.capH, k > .05 ? mix(B.cap, lit, Math.min(1, k)) : B.cap);
    fillRect(kx, ky + dy, G.capW, 1, k > .05 ? mix(B.capTop, '#ffffff', Math.min(1, k * .6)) : B.capTop);
    if (B.round) {                                   // knock the corners off
      plotHex(kx, ky + dy, B.deck, .6); plotHex(kx + G.capW - 1, ky + dy, B.deck, .6);
      plotHex(kx, ky + dy + G.capH - 1, B.deck, .6); plotHex(kx + G.capW - 1, ky + dy + G.capH - 1, B.deck, .6);
    }
    if (B.stem) fillRect(kx + 1, ky + G.capH + dy, 1, 1, B.stem);
  }

  /* ----------------------------------------------------------------
     STROKE EFFECTS — what a board throws off when a key goes down.

     Fed by anim's stroke log rather than the glow ring: a glow tells
     you a cap is *lit*, which is still true four frames later, and
     re-firing a burst every frame is how you get a bonfire. Each of
     these gets one stroke, the cap it landed on, and p walking 0->1
     across its life. Drawn after the paws, so nothing is hidden
     behind a wrist at the moment it happens.
     ---------------------------------------------------------------- */
  function strokeAt(st) {
    if (st.space) return [G.longX + 3 + st.seed * (G.longW - 6), G.longY];
    const r = st.i >= KEY_COLS ? 1 : 0, c = st.i - r * KEY_COLS;
    return [KEYS_X + c * KEY_W + r + 1, G.rowY[r]];
  }
  const HITFX = {
    /** motes flung up off the cap, falling back under gravity */
    sparks(st, x, y, p, B) {
      const col = st.space ? (B.longLit || '#ffd970') : (B.lit || '#ffd970');
      const n = st.space ? 7 : 3;
      for (let k = 0; k < n; k++) {
        const a = st.seed * 6.28 + k * (6.28 / n) + p * .4;
        plotHex(x + Math.cos(a) * p * (st.space ? 11 : 7),
          y - 1 - Math.sin(Math.abs(Math.sin(a))) * p * 9 + p * p * 6, col, (1 - p) * .95);
      }
    },
    /** hot flecks that cool from white through amber to nothing */
    embers(st, x, y, p, B) {
      const n = st.space ? 8 : 4;
      for (let k = 0; k < n; k++) {
        const a = st.seed * 6.28 + k * 1.7;
        const c = p < .3 ? '#fff0c4' : p < .6 ? '#ff9a2f' : '#c93a1a';
        plotHex(x + Math.cos(a) * p * 5 + Math.sin(p * 9 + k) * 1.5, y - 2 - p * 12, c, (1 - p) * .9);
      }
      if (p < .35) circleGlow(x, y, 5, '#ff7a2f', (.35 - p) * .7);
    },
    /** a ring spreading across the deck, flattened into perspective */
    ripple(st, x, y, p, B) {
      const r = 1 + p * (st.space ? 15 : 9);
      const col = st.space ? (B.longLit || '#7effea') : (B.lit || '#dffff8');
      for (let a = 0; a < 22; a++) {
        const th = a / 22 * 6.283;
        plotHex(x + Math.cos(th) * r, y + 1 + Math.sin(th) * r * .38, col, (1 - p) * .5);
      }
    },
    /** bubbles wobbling up, popping at the top */
    bubbles(st, x, y, p, B) {
      const n = st.space ? 5 : 2;
      for (let k = 0; k < n; k++) {
        const q = Math.min(1, p * (1 + k * .18));
        const bx = x + Math.sin(q * 5 + k + st.seed * 6) * 2.5, by = y - 1 - q * 13;
        if (q > .88) { plotHex(bx - 1, by, '#dffff8', .5); plotHex(bx + 1, by, '#dffff8', .5); continue; }
        plotHex(bx, by, '#dffff8', (1 - q) * .9);
        plotHex(bx, by - 1, '#7fd8d0', (1 - q) * .5);
      }
    },
    /** petals, which do not rise — they get knocked loose and drift down */
    petals(st, x, y, p, B) {
      const n = st.space ? 5 : 2;
      for (let k = 0; k < n; k++) {
        const a = st.seed * 6.28 + k * 2.4;
        const px = x + Math.cos(a) * 3 + Math.sin(p * 4 + k) * 3;
        const py = y - 5 + p * 11;
        const c = k % 2 ? '#ffd6e4' : '#ff9dc0';
        plotHex(px, py, c, (1 - p) * .95); plotHex(px + 1, py, c, (1 - p) * .5);
      }
    },
    /** flakes settling, and a bloom of frost left on the cap */
    snow(st, x, y, p, B) {
      if (p < .4) fillRect(x - 1, y, 3, 3, '#ffffff', (.4 - p) * 1.6);
      const n = st.space ? 7 : 3;
      for (let k = 0; k < n; k++) {
        const a = st.seed * 6.28 + k * 1.9;
        plotHex(x + Math.cos(a) * 4 + Math.sin(p * 3 + k) * 2, y - 6 + p * 12, '#ffffff', (1 - p) * .8);
      }
    },
    /** a small puff of air out of the switch housing */
    puff(st, x, y, p, B) {
      const r = p * (st.space ? 7 : 4);
      for (let a = 0; a < 12; a++) {
        const th = a / 12 * 6.283;
        plotHex(x + Math.cos(th) * r, y - 1 + Math.sin(th) * r * .6, '#d8d2ee', (1 - p) * .35);
      }
    },
    /** chunky 2x2 pixels popping out, arcade-cabinet style */
    pixels(st, x, y, p, B) {
      const COL = ['#3fe0ff', '#ff2fa0', '#ffd970', '#7ee08f'];
      const n = st.space ? 6 : 3;
      for (let k = 0; k < n; k++) {
        const a = st.seed * 6.28 + k * (6.28 / n);
        const px = Math.round(x + Math.cos(a) * p * 9), py = Math.round(y - 1 + Math.sin(a) * p * 6 - p * 4);
        fillRect(px, py, 2, 2, COL[(k + Math.floor(st.seed * 4)) % 4], (1 - p) * .95);
      }
    },
    /** phosphor: a bar of light that tears sideways as it climbs */
    glitch(st, x, y, p, B) {
      const w = st.space ? 9 : 5;
      const jit = Math.round(Math.sin(p * 40 + st.seed * 9) * 2 * (1 - p));
      fillRect(x - (w >> 1) + jit, y - 1 - p * 10, w, 1, '#7effa8', (1 - p) * .8);
      fillRect(x - (w >> 1) - jit, y - p * 6, w, 1, '#c4ffb0', (1 - p) * .35);
    },
    /** a four-point flash, then a couple of stars drifting off it */
    stars(st, x, y, p, B) {
      if (p < .28) {
        const r = 1 + p * 12;
        fillRect(x - r, y, r * 2, 1, '#ffffff', (.28 - p) * 3);
        fillRect(x, y - r * .6, 1, r * 1.2, '#ffffff', (.28 - p) * 3);
      }
      const n = st.space ? 5 : 2;
      for (let k = 0; k < n; k++) {
        const a = st.seed * 6.28 + k * 2.2;
        plotHex(x + Math.cos(a) * p * 12, y - 2 + Math.sin(a) * p * 7 - p * 3,
          k % 2 ? '#ff9dd8' : '#7effea', (1 - p) * .9);
      }
    },
    /** brass: a tick of light and a tiny escapement flick */
    ticks(st, x, y, p, B) {
      if (p > .6) return;
      const k = 1 - p / .6;
      fillRect(x - 1, y - 2 - p * 4, 3, 1, '#ffe9a8', k * .8);
      plotHex(x - 2 - p * 3, y - 3, '#ffd970', k * .6);
      plotHex(x + 2 + p * 3, y - 3, '#ffd970', k * .6);
    },
    /** crumbs of cardboard, because it is held together with tape */
    crumbs(st, x, y, p, B) {
      for (let k = 0; k < 2; k++) {
        const a = st.seed * 6.28 + k * 3.1;
        plotHex(x + Math.cos(a) * 3, y - 2 - p * 5 + p * p * 7, k ? '#8a6a3f' : '#c99a63', (1 - p) * .8);
      }
    },
    /** notes, drifting up off the ivories */
    notes(st, x, y, p, B) {
      paint(FXS.note, Math.round(x - 2), Math.round(y - 4 - p * 14), FX_LUT,
        { alpha: (1 - p) * (st.space ? 1 : .8) });
    },
    /** the outline of a key that was never there, floating off the deck */
    ghost(st, x, y, p, B) {
      const a = (1 - p) * .85, w = 3 + p * (st.space ? 9 : 4), yy = y - p * 9;
      fillRect(x - w / 2, yy, w, 1, '#c9b8ff', a);
      fillRect(x - w / 2, yy + 2, w, 1, '#c9b8ff', a * .55);
      plotHex(x - w / 2, yy + 1, '#c9b8ff', a * .55);
      plotHex(x + w / 2, yy + 1, '#c9b8ff', a * .55);
      plotHex(x, yy + 1, '#ffffff', a);
    },
  };

  /** Status lights, tucked in the deck to the right of the long key. */
  function drawLeds(B, view, sg) {
    const leds = B.leds || ['#7ee08f', B.longLit || '#ffd970'];
    const e = view.anim.energy;
    for (let i = 0; i < leds.length && i < 3; i++) {
      const on = i === 0 ? .35 + e * .65 : .18 + Math.max(e, sg) * .82;
      plotHex(G.deckX + G.deckW - 2 - i * 2, G.longY + 1, leds[i], on);
    }
  }

  const BOARDS = {
    stock: {
      name: 'Stock Board', rarity: 'starter',
      edge: '#241f33', deck: '#2f2b40', deckTop: '#453f5c',
      cap: '#5a5378', capTop: '#6f6890',
      long: '#5a5378', longTop: '#6f6890', longLit: '#ffd970',
      // `lit` deliberately unset: the letter keys keep taking their colour from
      // whichever window you're typing in, which is where that signal lives.
      leds: ['#7ee08f', '#ffd970'],
    },
    cream: {
      name: 'Cream Dome', rarity: 'common',
      edge: '#4a4034', deck: '#c2b294', deckTop: '#ded0b4',
      cap: '#efe4cc', capTop: '#fffaef', lit: '#ffb347',
      long: '#e6d9bd', longTop: '#fffaef', longLit: '#ff8f3f',
      leds: ['#8fd08f', '#ffb347'], hit: HITFX.puff,
    },
    slate: {
      name: 'Slate Compact', rarity: 'common',
      edge: '#141a20', deck: '#3a4149', deckTop: '#4e5761',
      cap: '#6b7480', capTop: '#89939f', lit: '#e8f2ff',
      long: '#6b7480', longTop: '#89939f', longLit: '#ff7a3f',
      leds: ['#7fb0f0', '#ff7a3f'], hit: HITFX.sparks,
    },
    cardboard: {
      name: 'Cardboard Prototype', rarity: 'common', noLeds: true, hit: HITFX.crumbs,
      edge: '#5a4326', deck: '#b98d55', deckTop: '#d4a86c',
      cap: '#e0b87e', capTop: '#f2d3a0', lit: '#fff0c4',
      long: '#c99a63', longTop: '#e8c48e', longLit: '#ff9a52',
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        // corrugation, and the tape holding the whole idea together
        for (let x = G.deckX + 1; x < G.deckX + G.deckW - 1; x += 3) {
          fillRect(x, G.deckY + 1, 1, G.deckH - 2, '#a87c48', .5);
        }
        fillRect(G.deckX + 4, G.deckY + G.deckH - 2, 9, 2, '#e8e0c8', .55);
      },
    },
    mint: {
      name: 'Mint Chip', rarity: 'common', hit: HITFX.sparks,
      edge: '#2f5a4a', deck: '#9fe0c4', deckTop: '#c4f2dd',
      cap: '#e8fff4', capTop: '#ffffff', lit: '#ffe9a8',
      long: '#5a3f2e', longTop: '#7a5a44', longLit: '#ffd970',   // the chip
      leds: ['#ff9dc0', '#7ee0c0'],
      drawCap(B, kx, ky, k, view) {
        capPlate(B, kx, ky, k, view);
        if ((kx + ky) % 3 === 0) plotHex(kx + 1, ky + 1, '#5a3f2e', .55);   // flecks
      },
    },
    bubblegum: {
      name: 'Bubblegum', rarity: 'uncommon', hit: HITFX.bubbles,
      edge: '#7a3a5e', deck: '#ffb3d1', deckTop: '#ffd0e4',
      cap: '#fff0f6', capTop: '#ffffff', lit: '#7ee0c0',
      long: '#a8e6d0', longTop: '#d8fff2', longLit: '#ff4f9a',
      leds: ['#ff4f9a', '#7ee0c0'],
    },
    clacker: {
      name: 'Blue Clacker', rarity: 'uncommon', sink: true, hit: HITFX.puff,
      edge: '#101628', deck: '#22305c', deckTop: '#33447a',
      cap: '#e8ecf7', capTop: '#ffffff', lit: '#5fb0ff',
      long: '#3d5aa8', longTop: '#5f7fd0', longLit: '#ffd970',
      leds: ['#5fb0ff', '#ffd970'],
    },
    tidepool: {
      name: 'Tidepool', rarity: 'uncommon', hit: HITFX.ripple,
      edge: '#0e2f3d', deck: '#1f6b7a', deckTop: '#2f8fa0',
      cap: '#7fd8d0', capTop: '#bff2ea', lit: '#dffff8',
      long: '#2f8fa0', longTop: '#5fc4d0', longLit: '#7effea',
      leds: ['#7effea', '#bff2ea'],
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        // the water never quite settles, even between words
        for (let i = 0; i < 5; i++) {
          const p = ((t * .16 + i * .2) % 1);
          fillRect(G.deckX + 2 + p * (G.deckW - 8), G.deckY + 2 + (i * 3) % (G.deckH - 4), 4, 1, '#bff2ea', .18);
        }
      },
    },
    hanami: {
      name: 'Hanami', rarity: 'uncommon', hit: HITFX.petals,
      edge: '#3a2029', deck: '#6b4a52', deckTop: '#8f6470',
      cap: '#ffd6e4', capTop: '#fff0f6', lit: '#ff9dc0',
      long: '#f2b8cc', longTop: '#ffe0ec', longLit: '#ff5f9a',
      leds: ['#ff9dc0', '#ffe0ec'],
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        for (let x = G.deckX; x < G.deckX + G.deckW; x += 7) {      // wood grain
          fillRect(x + 1, G.deckY + 2, 4, 1, '#5a3a42', .5);
          fillRect(x + 3, G.deckY + G.deckH - 3, 3, 1, '#5a3a42', .4);
        }
      },
    },
    arcade: {
      name: 'Arcade Cab', rarity: 'uncommon', round: true, hit: HITFX.pixels,
      edge: '#2a0f1f', deck: '#c92f4a', deckTop: '#e84f6a',
      cap: '#ffd970', capTop: '#fff3c4', lit: '#3fe0ff',
      long: '#2f2b40', longTop: '#453f5c', longLit: '#ff2fa0',
      leds: ['#3fe0ff', '#ffd970'],
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        // marquee lights chasing along the front, faster while you play
        const C = ['#ffd970', '#3fe0ff', '#ff2fa0', '#7ee08f'];
        const step = Math.floor(t * (3 + view.anim.energy * 8));
        for (let i = 0; i < 7; i++) {
          fillRect(G.deckX + 2 + i * 8, G.deckY + G.deckH - 2, 4, 1, C[(i + step) % 4], .85);
        }
      },
    },
    underwood: {
      name: 'Underwood', rarity: 'rare', round: true, stem: '#6e5f47', noLeds: true,
      edge: '#141110', deck: '#241d18', deckTop: '#3a2f26',
      cap: '#f2e6cf', capTop: '#fffaee', lit: '#ffe9a8',
      long: '#8f7a4a', longTop: '#c9ab6b', longLit: '#ffd970',
      hit: HITFX.ticks,
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        // the inked ribbon, stretched across the back of the frame
        fillRect(G.deckX + 2, G.deckY + 1, G.deckW - 4, 1, '#8c3346', .8);
      },
    },
    forge: {
      name: 'Forge', rarity: 'rare', hit: HITFX.embers,
      edge: '#100a08', deck: '#241814', deckTop: '#3a221a',
      cap: '#4a3028', capTop: '#6b4438', lit: '#ff7a2f',
      long: '#3a221a', longTop: '#5a3428', longLit: '#ffd970',
      leds: ['#ff7a2f', '#c93a1a'],
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        /* Cracks in the slag, breathing with how hard you're working. This is
           the tell for the whole board: idle it's a black brick, at speed it's
           lit from underneath. */
        const heat = .25 + view.anim.energy * .75;
        for (let i = 0; i < 6; i++) {
          const x = G.deckX + 3 + i * 9, wob = Math.sin(t * 2 + i) * .5 + .5;
          fillRect(x, G.deckY + 2, 1, G.deckH - 4, '#ff5a1a', .12 + heat * .3 * wob);
          fillRect(x + 1, G.deckY + 4 + (i % 3), 5, 1, '#ff9a2f', .1 + heat * .35 * wob);
        }
      },
    },
    frost: {
      name: 'Frostbite', rarity: 'rare', hit: HITFX.snow,
      edge: '#2a4a6b', deck: '#bfe4f2', deckTop: '#e4f6ff',
      cap: '#dff2ff', capTop: '#ffffff', lit: '#7fd8ff',
      long: '#a8d8ec', longTop: '#dff2ff', longLit: '#ffffff',
      leds: ['#7fd8ff', '#ffffff'],
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        // rime creeping in from the corners while you're idle, melted back by typing
        const rime = 1 - Math.min(1, view.anim.energy * 1.6);
        for (let i = 0; i < 9; i++) {
          const x = G.deckX + (i % 2 ? i * 6 : G.deckW - i * 6);
          fillRect(x, G.deckY + 1, 2, 1 + (i % 3), '#ffffff', .5 * rime);
          fillRect(x - 1, G.deckY + G.deckH - 2 - (i % 2), 3, 1, '#ffffff', .4 * rime);
        }
      },
    },
    crt: {
      name: 'Green Screen', rarity: 'rare', hit: HITFX.glitch,
      edge: '#08120a', deck: '#12240f', deckTop: '#1f3a18',
      cap: '#1f3a18', capTop: '#2f5a24', lit: '#7effa8',
      long: '#1f3a18', longTop: '#2f5a24', longLit: '#c4ffb0',
      leds: ['#7effa8', '#2f5a24'],
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        for (let y = G.deckY + 1; y < G.deckY + G.deckH; y += 2) {   // scanlines
          fillRect(G.deckX, y, G.deckW, 1, '#000000', .28);
        }
        // the beam, sweeping down the deck the way the tube it came from did
        const sy = G.deckY + ((t * 22) % G.deckH);
        fillRect(G.deckX, sy, G.deckW, 1, '#7effa8', .18);
      },
    },
    neon: {
      name: 'Neon Runner', rarity: 'rare',
      edge: '#08080f', deck: '#15121f', deckTop: '#241f38',
      cap: '#2f2b40', capTop: '#453f5c', lit: '#3fe0ff',
      long: '#241f38', longTop: '#3a3550', longLit: '#ff2fa0',
      leds: ['#3fe0ff', '#ff2fa0'], hit: HITFX.sparks,
      // the strip along the front lip, which is the whole reason to own one
      under(B, view, t) {
        const HUES = ['#ff2fa0', '#ff7a3f', '#ffd970', '#7ee08f', '#3fe0ff', '#a88fff'];
        const e = Math.max(view.anim.energy, (view.spaceGlow || 0) * .9);
        const y = G.deckY + G.deckH + 1;
        for (let i = 0; i < G.deckW + 6; i++) {
          const c = HUES[Math.floor((((i / 26) - t * .3) % 1 + 1) % 1 * HUES.length) % HUES.length];
          fillRect(G.deckX - 3 + i, y, 1, 2, c, .22 + e * .5);
          fillRect(G.deckX - 3 + i, y + 2, 1, 1, c, (.10 + e * .25));
        }
      },
    },
    glass: {
      name: 'Glass Deck', rarity: 'epic',
      edge: '#dff2ff', deck: '#9fd8ff', deckTop: '#dff2ff',
      cap: '#8fb8cf', capTop: '#dff2ff', lit: '#ffffff',
      long: '#a8cfe4', longTop: '#eafaff', longLit: '#7effea',
      leds: ['#7effea', '#ffffff'],
      /* Frosted, not clear. Plain alpha put the companion's own belly behind
         the keys and it read as a smear rather than as glass, so the plate
         diffuses what's behind it to a pale ghost first, then tints. */
      drawDeck(B, view, t) {
        fillRect(G.deckX, G.deckY, G.deckW, G.deckH, '#eaf6ff', .55);
        fillRect(G.deckX, G.deckY, G.deckW, G.deckH, '#7fc0e0', .30);
        fillRect(G.deckX, G.deckY, G.deckW, 1, '#ffffff', .55);
        rectOutline(G.deckX - 1, G.deckY - 1, G.deckW + 2, G.deckH + 2, '#cfeaff');
        const sweep = (t * (.14 + view.anim.energy * .7)) % 1;
        fillRect(G.deckX + sweep * G.deckW, G.deckY, 2, G.deckH, '#ffffff', .12 + view.anim.energy * .24);
      },
      drawCap(B, kx, ky, k, view) {
        fillRect(kx, ky, G.capW, G.capH, '#dff2ff', .20 + k * .75);
        fillRect(kx, ky, G.capW, 1, '#ffffff', .32 + k * .68);
        if (k > .05) circleGlow(kx + 1, ky + 1, 4, '#ffffff', .22 * k);
      },
      hit: HITFX.ripple,
    },
    nebula: {
      name: 'Nebula', rarity: 'epic', hit: HITFX.stars,
      edge: '#07061a', deck: '#1a1436', deckTop: '#2f2456',
      cap: '#3a2f6b', capTop: '#5a4a9c', lit: '#ff9dd8',
      long: '#2f2456', longTop: '#4a3a8f', longLit: '#7effea',
      leds: ['#ff9dd8', '#7effea'],
      drawDeck(B, view, t) {
        deckPlate(B, view, t);
        // a piece of sky under glass: dust clouds, and stars that drift through
        for (let i = 0; i < 22; i++) {
          const x = G.deckX + ((i * 17 + t * 2) % G.deckW);
          const y = G.deckY + 1 + ((i * 7) % (G.deckH - 2));
          plotHex(x, y, i % 6 === 0 ? '#ff9dd8' : '#e8e4ff',
            .2 + .6 * Math.abs(Math.sin(t * 1.4 + i)));
        }
        for (let i = 0; i < 3; i++) {
          circleGlow(G.deckX + 10 + i * 18, G.deckY + 5 + (i % 2) * 4, 7,
            ['#7effea', '#ff9dd8', '#a88fff'][i], .10);
        }
      },
    },
    clockwork: {
      name: 'Clockwork', rarity: 'epic', hit: HITFX.ticks,
      edge: '#2a1a0e', deck: '#6b4a2a', deckTop: '#8f6a3a',
      cap: '#d8b06b', capTop: '#f2d9a0', lit: '#fff0c4',
      long: '#8f6a3a', longTop: '#c9a15f', longLit: '#ffd970',
      leds: ['#ffd970', '#c9a15f'],
      /* The movement is the point, so it goes over the caps rather than under
         them, seen through the smoked pane that covers the whole deck. Drawn
         at the key layer and not with the stroke effects, because a wrist
         passing over the glass should hide what's underneath it. */
      overKeys(B, view, t) {
        const spin = t * (.6 + view.anim.energy * 5);
        gear(G.deckX + 10, G.deckY + 8, 5, spin, '#3a2410');
        gear(G.deckX + 21, G.deckY + 6, 3, -spin * 1.6, '#3a2410');
        gear(G.deckX + G.deckW - 13, G.deckY + 8, 4, -spin * 1.2, '#3a2410');
        gear(G.deckX + G.deckW - 22, G.deckY + 5, 2, spin * 2.4, '#3a2410');
        fillRect(G.deckX, G.rowY[0], G.deckW, G.deckH - 5, '#f2d9a0', .13);   // pane
        fillRect(G.deckX + 1, G.rowY[0], 6, 1, '#fff6dd', .35);               // its sheen
      },
    },
    grand: {
      name: 'Grand', rarity: 'uber',
      edge: '#1a120e', deck: '#2e1f18', deckTop: '#4a3226',
      cap: '#f5efe0', capTop: '#fffaee', lit: '#ffd970',
      long: '#8f7a4a', longTop: '#d8bd7e', longLit: '#ffe9a8',
      leds: ['#ffe9a8', '#d8bd7e'],
      /* Ivory over ebony: full-length white keys with the sharps between them,
         and the long key becomes the sustain rail across the back. */
      drawKeys(B, view, t) {
        const glow = view.keyGlow;
        const y0 = G.rowY[0], h = G.rowY[1] + G.capH - G.rowY[0];
        for (let c = 0; c < KEY_COLS; c++) {
          const kx = KEYS_X + c * KEY_W;
          const k = glow ? Math.min(1, Math.max(glow[c % glow.length], glow[(c + 13) % glow.length])) : 0;
          const dy = k > .4 ? 1 : 0;
          fillRect(kx, y0 + dy, 3, h - dy, k > .05 ? mix('#f5efe0', '#ffd970', k) : '#f5efe0');
          fillRect(kx, y0 + dy, 3, 1, k > .05 ? '#fffdf4' : '#fffaee');
          fillRect(kx + 2, y0 + dy, 1, h - dy, k > .05 ? mix('#d8cfae', '#ffc84a', k) : '#d8cfae');
        }
        for (let c = 0; c < KEY_COLS - 1; c++) {
          const step = c % 7;
          if (step === 2 || step === 6) continue;      // no sharp between E–F or B–C
          const kx = KEYS_X + c * KEY_W + 2;
          const k = glow ? Math.min(1, glow[(c + 6) % glow.length]) : 0;
          const dy = k > .4 ? 1 : 0;
          fillRect(kx, y0 + dy, 3, 4 - dy, k > .05 ? mix('#241d18', '#ffd970', k * .8) : '#241d18');
        }
      },
      hit: HITFX.notes, hitLife: 1,
      over(B, view, t) {
        const e = view.anim.energy;
        if (e < .06) return;
        for (let i = 0; i < 3; i++) {
          const p = ((t * .5 + i * .37) % 1);
          const x = KEYS_X + 4 + ((i * 37) % 44) + Math.sin(p * 5 + i) * 2;
          paint(FXS.note, Math.round(x), Math.round(G.deckY - 3 - p * 13), FX_LUT, { alpha: (1 - p) * e });
        }
      },
    },
    nil: {
      /* Nothing is on the desk. The board is *projected* onto it — every key an
         empty outline until you put a finger through it, and the whole thing
         brighter the faster you go. The only board with no physical object in
         the scene at all, and the only one the desk shows through completely. */
      name: 'Null', rarity: 'uber', noLeds: true, hit: HITFX.ghost, hitLife: .85,
      edge: '#a89fe0', deck: '#8f83b8', deckTop: '#c9b8ff',
      cap: '#a89fe0', capTop: '#c9b8ff', lit: '#ffffff',
      long: '#a89fe0', longTop: '#c9b8ff', longLit: '#ffffff',
      drawDeck(B, view, t) {
        const e = view.anim.energy;
        // the light it is being thrown from, pooled on the desk
        circleGlow(G.deckX + G.deckW / 2, G.deckY + G.deckH - 1, 26, '#8f7fe0', .05 + e * .10);
        rectOutline(G.deckX - 1, G.deckY - 1, G.deckW + 2, G.deckH + 2, '#5f57a0');
        fillRect(G.deckX, G.deckY, G.deckW, G.deckH, '#3a3566', .18 + e * .12);
        rectOutline(G.deckX, G.deckY, G.deckW, G.deckH, '#c9b8ff');
        // the raster it is drawn with, sweeping down the plate
        const sy = G.deckY + 1 + ((t * 9) % (G.deckH - 2));
        fillRect(G.deckX, sy, G.deckW, 1, '#e8e0ff', .22 + e * .3);
      },
      drawCap(B, kx, ky, k, view) {
        if (k > .04) {
          fillRect(kx, ky, G.capW, G.capH, '#ffffff', Math.min(1, .35 + k));
          circleGlow(kx + 1, ky + 1, 5, '#c9b8ff', .3 * k);
          return;
        }
        rectOutline(kx, ky, G.capW, G.capH, '#a89fe0', .55);   // an empty cell
        plotHex(kx + 1, ky + 1, '#c9b8ff', .22);
      },
      drawLong(B, view, k) {
        rectOutline(G.longX, G.longY, G.longW, G.longH, '#a89fe0');
        if (k > .04) {
          fillRect(G.longX, G.longY, G.longW, G.longH, '#ffffff', Math.min(1, .4 + k));
          longHalo('#c9b8ff', k);
        }
      },
    },
  };

  function drawKeyboard(view, t) {
    const B = BOARDS[view.equip && view.equip.board] || BOARDS.stock;
    const sg = Math.min(1, view.spaceGlow || 0);
    if (B.under) B.under(B, view, t);
    (B.drawDeck || deckPlate)(B, view, t);
    (B.drawLong || longPlate)(B, view, sg);
    if (B.drawKeys) B.drawKeys(B, view, t);
    else {
      const cap = B.drawCap || capPlate;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < KEY_COLS - r; c++) {
          const idx = r * KEY_COLS + c;
          const k = view.keyGlow ? view.keyGlow[idx % view.keyGlow.length] : 0;
          cap(B, KEYS_X + c * KEY_W + r, G.rowY[r], k, view);
        }
      }
    }
    if (B.overKeys) B.overKeys(B, view, t);        // anything laid over the caps
    if (!B.noLeds) drawLeds(B, view, sg);
  }

  /* Everything a board throws off, painted after the paws — a spark that
     appears from behind a wrist is a spark you didn't see. */
  function drawBoardFx(view, t) {
    const B = BOARDS[view.equip && view.equip.board] || BOARDS.stock;
    if (B.hit && view.strokes) {
      const life = B.hitLife || .7;
      for (const st of view.strokes) {
        const p = st.age / life;
        if (p >= 1) continue;
        const at = strokeAt(st);
        B.hit(st, at[0], at[1], p, B, view);
      }
    }
    if (B.over) B.over(B, view, t);
  }

  // ---- rig / accessory caches --------------------------------------
  const rigCache = {}, accCache = {};
  /* Drop a species' cached rig and baked accessories. The game never needs this
     — its ten never change at runtime — but the creator tool redraws a species
     on every brush stroke, and without it you would be looking at the sprite as
     it was when you opened the file. */
  function invalidate(id) {
    delete rigCache[id];
    for (const k in accCache) if (k.endsWith(':' + id)) delete accCache[k];
  }
  function rigFor(id) {
    if (!rigCache[id]) rigCache[id] = SP.build(SP.SPECIES[id]);
    return rigCache[id];
  }
  function accFor(slot, id, speciesId) {
    const key = slot + ':' + id + ':' + speciesId;
    if (!accCache[key]) {
      const def = TB.acc.SLOTS[slot] && TB.acc.SLOTS[slot][id];
      if (!def) return null;
      accCache[key] = TB.acc.bake(def, SP.SPECIES[speciesId], slot === 'desk', rigFor(speciesId).sk, slot);
      accCache[key].def = def;
    }
    return accCache[key];
  }

  // ---- main compose --------------------------------------------------
  function draw(view, t) {
    data.fill(0);
    const sp = SP.SPECIES[view.species] || SP.SPECIES.cat;
    const lut = TB.palettes.resolve(view.palette || sp.pal);
    const rig = rigFor(sp.id);
    ACC_API.sk = rig.sk;
    const a = view.anim;

    // backdrop
    const bd = BACKDROPS[view.backdrop] || BACKDROPS.none;
    bd.draw(t);
    // The room knows what time it is. Tinted before the creature is drawn, so
    // your friend stays readable while the light around them changes.
    if (!bd.transparent && !view.noDaylight) {
      const dl = daylight(view.hour === undefined ? new Date().getHours() : view.hour);
      if (dl) fillRect(0, 0, W, DESK_Y, dl[0], dl[1]);
    }
    if (!bd.transparent) drawDesk(view, t);
    else if (a.energy > 0.02) {                      // faint glow so it reads on any wallpaper
      circleGlow(BX, DESK_Y - 6, 26, view.glowColor || '#ffd970', 0.05 * a.energy);
    }

    // ---- transforms -------------------------------------------------
    const bodyDY = a.squash;                       // 0 or 1
    const headDY = a.bob + a.squash;
    const tilt = a.tilt;                           // -2..2
    const earSh = a.earWob;
    const headShear = (row) => {
      let dx = tilt * (1 - row / 88) * 1.4;
      if (row < sp.earTop) dx += earSh * (1 - row / Math.max(1, sp.earTop)) * 2.2;
      return dx;
    };
    const anchorShear = (row) => headShear(row);

    // ---- back layer (tail / wings) ----------------------------------
    const tf = Math.max(0, Math.min(4, Math.round(a.tailFrame)));
    paint(rig.backs[tf], LX, LY + bodyDY, lut);

    // cape sits behind the body
    if (view.equip.neck) {
      const nk = accFor('neck', view.equip.neck, sp.id);
      if (nk && nk.def.behind) paint(nk.buf, LX, LY + bodyDY, nk.lut);
    }

    // ---- body -------------------------------------------------------
    paint(rig.body, LX, LY + bodyDY, lut);

    // ---- neckwear ---------------------------------------------------
    if (view.equip.neck) {
      const nk = accFor('neck', view.equip.neck, sp.id);
      if (nk && !nk.def.behind) paint(nk.buf, LX, LY + Math.round((bodyDY + headDY) / 2), nk.lut);
      if (nk && nk.def.fx) nk.def.fx(ACC_API, t, a, Math.round((bodyDY + headDY) / 2));
    }

    // ---- head -------------------------------------------------------
    paint(rig.head, LX, LY + headDY, lut, { shear: headShear });

    // ---- face -------------------------------------------------------
    drawFace(sp, lut, headDY, anchorShear, a, view);

    // ---- eyewear ----------------------------------------------------
    if (view.equip.face) {
      const fw = accFor('face', view.equip.face, sp.id);
      if (fw) paint(fw.buf, LX, LY + headDY, fw.lut, { shear: anchorShear });
      if (fw && fw.def.fx) fw.def.fx(ACC_API, t, a, headDY, sp);
    }

    // ---- headwear ---------------------------------------------------
    if (view.equip.hat) {
      const ht = accFor('hat', view.equip.hat, sp.id);
      if (ht) {
        const spin = ht.def.spins ? Math.sin(t * 14 + a.energy * 20) : 0;
        // `aboveFront` items are laid down after the ear layer instead — see below
        if (!ht.def.aboveFront) paint(ht.buf, LX, LY + headDY, ht.lut, { shear: anchorShear });
        if (ht.def.spins) {                              // propeller blades
          const bw = Math.round(Math.abs(Math.cos(t * 16)) * 9) + 2;
          // above the hat, which is now anchored to this species' crown
          fillRect(HX - bw, rig.sk.crownY - 10 + headDY, bw * 2, 1, '#d8d2ee');
        }
        if (ht.def.glowsWhenTyping && a.energy > 0.15) {
          plotHex(HX - rig.sk.rx - 1, rig.sk.crownY + 9 + headDY, '#7ee0c0', a.energy);
          plotHex(HX + rig.sk.rx + 1, rig.sk.crownY + 9 + headDY, '#7ee0c0', a.energy);
        }
        if (ht.def.fx) ht.def.fx(ACC_API, t, a, headDY, sp);
      }
    }

    /* Ears, horns, tufts and the frog's eye bulges, repainted over the hat so
       headwear reads as sitting on the head rather than on top of everything.
       With nothing equipped this repaints pixels identical to what is already
       there, so the bare creature is untouched. */
    if (rig.front) {
      paint(rig.front, LX, LY + headDY, lut, { shear: headShear });
      // The overlay just painted over whatever was on those pixels — which
      // includes the eyes it was drawn from, and anything worn on them. Put
      // both back, in the order they belong.
      drawEyes(sp, lut, headDY, anchorShear, a);
      if (view.equip.face) {
        const fw2 = accFor('face', view.equip.face, sp.id);
        if (fw2) paint(fw2.buf, LX, LY + headDY, fw2.lut, { shear: anchorShear });
      }
    }

    /* Headwear too thin to survive being layered under a pair of ears. Antennae
       rise through exactly the space Tofu's ears occupy, and a halo is not on
       the head at all. Both go on last. */
    if (view.equip.hat) {
      const ha = accFor('hat', view.equip.hat, sp.id);
      if (ha && ha.def.aboveFront) paint(ha.buf, LX, LY + headDY, ha.lut, { shear: anchorShear });
    }

    // ---- keyboard, then paws on top ---------------------------------
    drawKeyboard(view, t);
    // while writing, a little notebook sits over the keys under the paws
    if (a.writing) {
      fillRect(BX - 10, KEY_Y - 2, 20, 10, '#c9bd9a');
      fillRect(BX - 9, KEY_Y - 1, 18, 8, '#fdf8e8');
      fillRect(BX - 1, KEY_Y - 1, 2, 8, '#d8cfae');            // spine
      for (let i = 0; i < 3; i++) {
        fillRect(BX - 7, KEY_Y + 1 + i * 2, 5, 1, '#b9ae90');
        fillRect(BX + 2, KEY_Y + 1 + i * 2, 5, 1, '#b9ae90');
      }
    }
    const armLift = a.armLift;
    paint(rig.arm, BX - 17, ARM_Y + armLift[0] + bodyDY, lut);
    paint(rig.arm, BX + 12, ARM_Y + armLift[1] + bodyDY, lut, { flip: true });
    drawBoardFx(view, t);

    // ---- desk clutter ------------------------------------------------
    if (view.equip.desk) {
      const dk = accFor('desk', view.equip.desk, sp.id);
      if (dk) {
        const right = dk.def.side === 'right';
        const dx = right ? W - 24 : 2, dy = DESK_Y - 20;
        paint(dk.buf, dx, dy, dk.lut);
        if (dk.def.steams) for (let i = 0; i < 3; i++) {
          const p = (t * 0.5 + i * 0.33) % 1;
          plotHex(dx + 6 + Math.sin(p * 7 + i) * 2, dy - 1 - p * 8, '#d8d2ee', (1 - p) * 0.5);
        }
        if (dk.def.glows) circleGlow(dx + 8, dy + 8, 6, '#5fd6c2', 0.18 + 0.12 * Math.sin(t * 2));
        if (dk.def.bubbles) for (let i = 0; i < 3; i++) {
          const p = ((t * 0.35 + i * 0.37) % 1);
          plotHex(dx + 6 + Math.sin(p * 5 + i) * 1.5, dy + 14 - p * 12, '#ffb0e0', 0.8);
        }
        if (dk.def.fx) dk.def.fx(ACC_API, t, a, dx, dy);
      }
    }

    // ---- particles + floaters ----------------------------------------
    for (const pt of view.fx) {
      const s = FXS[pt.kind] || FXS.spark;
      const al = pt.life < 0.3 ? pt.life / 0.3 : 1;
      const lu = pt.lut || FX_LUT;
      paint(s, Math.round(pt.x), Math.round(pt.y), lu, { alpha: al, tint: pt.tint });
    }
    for (const fl of view.floaters) {
      const al = Math.min(1, fl.life * 2.2);
      textC(fl.text, fl.x, fl.y, fl.color, al, '#00000088');
    }

    // ---- speech bubble -------------------------------------------------
    // The journal page supersedes a one-liner; they must never overlap.
    if (view.journal) drawJournalBubble(view.journal, t);
    else if (view.bubble && view.bubble.life > 0) drawBubble(view.bubble, headDY);

    // ---- backdrop foreground -------------------------------------------
    // Backdrops may paint *over* the scene too, which is what lets the
    // Tamago shell wrap the companion inside an LCD instead of behind one.
    if (bd.drawFront) bd.drawFront(t, a);

    // ---- combo banner --------------------------------------------------
    if (view.comboText) {
      const pulse = 1 - Math.min(1, view.comboPulse);
      textC(view.comboText, W / 2, 4, view.comboColor || '#ffd970', 0.65 + pulse * 0.35, '#00000099');
    }

    // A GPU hiccup can invalidate the backing canvas; rebuild once rather
    // than letting the pet freeze for the rest of the session.
    try {
      offc.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(off, 0, 0, W, H, 0, 0, cv.width, cv.height);
    } catch (e) {
      console.warn('[buddy] canvas blit failed, rebuilding:', e && e.message);
      try { init(cv); } catch (e2) { /* next frame will try again */ }
    }
  }

  /* Handed to accessories that draw live rather than from a baked sprite —
     orbiting bodies, drifting stars, anything that has to move. Baked
     sprites stay the norm; this is only for the uber tier. */
  const ACC_API = {
    plot: plotHex, fillRect: fillRect, glow: circleGlow, mix: mix, circle: circle,
    text: text, textC: textC, paint: paint,
    W: W, H: H, HX: HX, HY: HY, BX: BX, BY: BY, DESK_Y: DESK_Y, KEY_Y: KEY_Y,
    // this species' attachment sockets, refreshed each frame in draw(). Items
    // that render live rather than from a baked sprite need these for the same
    // reason baked ones do — HY is Momo's head, not everybody's.
    sk: null,
  };

  function circleGlow(cx, cy, r, hex, strength) {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d > r) continue;
      plotHex(cx + x, cy + y, hex, strength * (1 - d / r));
    }
  }

  /** Greedy word wrap for the 3x5 font, hard-splitting anything oversized. */
  function wrapText(s, maxChars) {
    const words = String(s).toUpperCase().split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (let w of words) {
      while (w.length > maxChars) {                 // a word too long to fit
        if (cur) { lines.push(cur); cur = ''; }
        lines.push(w.slice(0, maxChars));
        w = w.slice(maxChars);
      }
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  /**
   * The journal page. Sits across the top of the scene rather than beside the
   * head, because entries run to a couple of sentences and a speech balloon
   * that size would bury the companion.
   */
  function drawJournalBubble(j, t) {
    const MAXC = 22;
    const lines = wrapText(j.text, MAXC);
    let wide = 0;
    for (const l of lines) wide = Math.max(wide, textW(l));
    const bw = Math.min(W - 6, wide + 9);
    const bh = lines.length * 7 + 8;
    const bx = Math.round((W - bw) / 2), by = 2;

    // paper, with a soft edge and a ruled margin
    fillRect(bx, by, bw, bh, '#fdf8e8');
    fillRect(bx + 1, by - 1, bw - 2, 1, '#fdf8e8');
    fillRect(bx + 1, by + bh, bw - 2, 1, '#fdf8e8');
    fillRect(bx - 1, by + 1, 1, bh - 2, '#fdf8e8');
    fillRect(bx + bw, by + 1, 1, bh - 2, '#fdf8e8');
    rectOutline(bx, by, bw, bh, '#d8cfae');
    fillRect(bx + 3, by + 2, 1, bh - 4, '#e8b6a8');          // margin rule

    // a tail of shrinking blobs, thought-bubble style, down toward the head
    for (let i = 0; i < 3; i++) {
      const r = 3 - i;
      circle(HX + 10 + i * 4, by + bh + 3 + i * 4, r, '#fdf8e8');
    }

    // typewriter reveal, budget spent across the wrapped lines
    let budget = Math.floor(j.shown);
    let cx = -1, cy = -1;
    for (let i = 0; i < lines.length && budget > 0; i++) {
      const take = Math.min(lines[i].length, budget);
      text(lines[i].slice(0, take), bx + 6, by + 4 + i * 7, '#4a4066');
      cx = bx + 6 + take * 4; cy = by + 4 + i * 7;
      budget -= lines[i].length + 1;                          // +1 for the space
    }
    // a cursor while there's still more to come
    if (j.shown < j.total && cx > 0 && Math.floor(t * 6) % 2 === 0) {
      fillRect(cx, cy, 2, 5, '#8f83b8');
    }
  }

  function drawBubble(b, headDY) {
    const s = String(b.text).toUpperCase();
    const tw = textW(s), bw = tw + 6, bh = 11;
    const bx = Math.min(W - bw - 2, Math.max(2, Math.round(HX + 14)));
    const by = Math.max(1, HY - 26 + headDY);
    const al = Math.min(1, b.life * 3);
    fillRect(bx, by, bw, bh, '#faf6ff', al);
    fillRect(bx + 1, by - 1, bw - 2, 1, '#faf6ff', al);
    fillRect(bx + 1, by + bh, bw - 2, 1, '#faf6ff', al);
    fillRect(bx - 1, by + 1, 1, bh - 2, '#faf6ff', al);
    fillRect(bx + bw, by + 1, 1, bh - 2, '#faf6ff', al);
    fillRect(bx + 1, by + bh + 1, 3, 1, '#faf6ff', al);
    fillRect(bx + 1, by + bh + 2, 2, 1, '#faf6ff', al);
    text(s, bx + 3, by + 3, '#3a3550', al);
  }

  // ---- face assembly --------------------------------------------------
  /**
   * Eyes only, split out of drawFace so they can be laid down a second time.
   *
   * A species whose eyes sit on a part that occludes headwear — Pip's bulges —
   * needs them painted *after* that overlay, or the hat ends up sitting inside
   * the eye sockets. Everything else in the face keeps its original order.
   */
  function drawEyes(sp, lut, headDY, shear, a) {
    const F = TB.faces, fc = sp.face;
    const eyeExpr = a.eyes;
    const eyeSprite = eyeExpr && F.EYE_EXPR[eyeExpr] ? F.EYE_EXPR[eyeExpr] : F.eyeFor(sp);
    const isBase = !(eyeExpr && F.EYE_EXPR[eyeExpr]);

    for (const d of [-1, 1]) {
      // a wink uses the happy eye on one side only
      let es = eyeSprite;
      if (a.wink && d === 1) es = F.EYE_EXPR.happy;
      const ex = HX + d * fc.eyeGap - es.ax + (isBase ? Math.round(a.look * 1) : 0);
      const ey = HY - (SP.HY - fc.eyeY) + headDY - es.ay;
      paint(es, ex + Math.round(shear(fc.eyeY)), ey, lut, { flip: d > 0 });
      // pupil / glint drift for look direction on the sclera styles
      if (isBase && (sp.eyes === 'bulge' || sp.eyes === 'owl')) {
        const px = HX + d * fc.eyeGap + Math.round(a.look * 2) + Math.round(shear(fc.eyeY));
        const py = HY - (SP.HY - fc.eyeY) + headDY;
        fillRect(px - 1, py - 1, 2, 3, lut[S.INK]);
        plotHex(px - 1, py - 1, '#ffffff', 0.9);
      }
    }
  }

  function drawFace(sp, lut, headDY, shear, a, view) {
    const F = TB.faces;
    const fc = sp.face;
    const inkLut = lut;
    const eyeExpr = a.eyes, mouthExpr = a.mouth, browExpr = a.brow;

    drawEyes(sp, lut, headDY, shear, a);

    if (browExpr && F.BROWS[browExpr]) {
      const bs = F.BROWS[browExpr];
      for (const d of [-1, 1]) {
        const bx = HX + d * fc.eyeGap - bs.ax + Math.round(shear(fc.browY));
        const by = HY - (SP.HY - fc.browY) + headDY - bs.ay;
        paint(bs, bx, by, inkLut, { flip: d > 0 });
      }
    }

    const ms = F.mouthFor(sp, mouthExpr);
    if (ms) {
      const mx = HX - ms.ax + Math.round(shear(fc.mouthY));
      const my = HY - (SP.HY - fc.mouthY) + headDY;
      paint(ms, mx, my, inkLut);
    }

    if (a.blush > 0.02) {
      const bl = F.DECOR.blush;
      for (const d of [-1, 1]) {
        paint(bl, HX + d * (fc.eyeGap + 9) - bl.ax + Math.round(shear(fc.eyeY + 4)),
          HY - (SP.HY - fc.eyeY) + 4 + headDY - bl.ay, lut, { alpha: a.blush });
      }
    }
  }

  // ---- lifecycle ------------------------------------------------------
  function init(canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    off = document.createElement('canvas'); off.width = W; off.height = H;
    offc = off.getContext('2d');
    img = offc.createImageData(W, H);
    data = img.data;
    setScale(scale);
  }
  function setScale(n) {
    scale = n;
    if (!cv) return;
    cv.width = W * n; cv.height = H * n;
    cv.style.width = (W * n) + 'px'; cv.style.height = (H * n) + 'px';
    ctx.imageSmoothingEnabled = false;
  }
  function fitTo(px) { setScale(Math.max(2, Math.floor(px / W))); }

  /** Render one species to a standalone data URL — used by menus/collection. */
  function thumbnail(speciesId, paletteId, equip, size) {
    const c = document.createElement('canvas');
    const prevCv = cv, prevCtx = ctx, prevScale = scale;
    c.width = W * (size || 2); c.height = H * (size || 2);
    cv = c; ctx = c.getContext('2d'); scale = size || 2;
    ctx.imageSmoothingEnabled = false;
    draw({
      species: speciesId, palette: paletteId, equip: equip || {}, backdrop: 'void',
      anim: TB.anim.rest(), fx: [], floaters: [], keyGlow: null, noDaylight: true,
      // a portrait is of somebody mid-sentence, and it's the only way a board's
      // signature colour shows up in the wardrobe at all
      spaceGlow: 0.6,
    }, 0);
    const url = c.toDataURL();
    cv = prevCv; ctx = prevCtx; scale = prevScale;
    return url;
  }

  TB.render = {
    W: W, H: H, DESK_Y: DESK_Y, KEY_Y: KEY_Y,
    BACKDROPS: BACKDROPS, BOARDS: BOARDS, FXS: FXS, FX_LUT: FX_LUT, GLYPH: GLYPH, daylight: daylight,
    init: init, draw: draw, setScale: setScale, fitTo: fitTo, thumbnail: thumbnail,
    invalidate: invalidate,
    text: text, textC: textC, textW: textW, paint: paint, mix: mix, wrapText: wrapText,
  };
})(window.TB = window.TB || {});
