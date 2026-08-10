/* =============================================================
   accessories.js — hats, neckwear, eyewear, desk clutter
   -------------------------------------------------------------
   Drawn with the same shape DSL + auto outline/shade as the
   creatures, so a crown reads as part of the same set on all ten
   animals. Each item carries its own colour LUT, which is what
   lets two differently-dyed items share a frame.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px, S = P.S;
  const HX = 34, HY = 44, BX = 34, BY = 68;
  const HEAD_TOP = HY - 12;
  const PW = 80, PH = 88;

  /* colour presets — items reference these by name */
  const DYE = {
    red: { cloth: '#e0576b', clothD: '#a8384c', cloth2: '#ffd27a', cloth2D: '#c99a3f' },
    blue: { cloth: '#5b8fd6', clothD: '#3a5f9c', cloth2: '#a8d4ff', cloth2D: '#6f9ccc' },
    green: { cloth: '#6fc470', clothD: '#42904a', cloth2: '#ffe08a', cloth2D: '#c9a13f' },
    purple: { cloth: '#9b7fd6', clothD: '#6a52a0', cloth2: '#ffd27a', cloth2D: '#c99a3f' },
    pink: { cloth: '#ff9dc0', clothD: '#cc6d92', cloth2: '#fff0f6', cloth2D: '#d9c2cc' },
    black: { cloth: '#3a3550', clothD: '#221f33', cloth2: '#6f6a8f', cloth2D: '#4a4666' },
    cream: { cloth: '#fff0d6', clothD: '#d6c3a5', cloth2: '#e0576b', cloth2D: '#a8384c' },
    gold: { cloth: '#ffd970', clothD: '#c99a2f', cloth2: '#fff3c4', cloth2D: '#e0c98f' },
    teal: { cloth: '#5fd6c2', clothD: '#33998a', cloth2: '#fff0d6', cloth2D: '#d6c3a5' },
    orange: { cloth: '#ff9a52', clothD: '#c96a25', cloth2: '#fff0d6', cloth2D: '#d6c3a5' },
  };

  function lutFor(dye, extra) {
    const d = DYE[dye] || DYE.red;
    const o = Object.assign({}, d, extra || {});
    const lut = TB.palettes.resolve('cloud', o);
    lut[S.OUTLINE] = (extra && extra.outline) || '#241b2e';
    return lut;
  }

  /* --------------------------------------------------------------
     HEADWEAR
     -------------------------------------------------------------- */
  const HATS = {
    beanie: {
      name: 'Knit Beanie', rarity: 'common', dye: 'blue',
      draw(B) {
        P.ellClip(B, HX, HEAD_TOP + 4, 16, 11, S.CLOTH, HEAD_TOP - 8, HEAD_TOP + 4);
        P.rect(B, HX - 16, HEAD_TOP + 3, 32, 5, S.CLOTH2);
        P.ell(B, HX, HEAD_TOP - 8, 3, 3, S.CLOTH2);
      },
    },
    cap: {
      name: 'Backwards Cap', rarity: 'common', dye: 'red',
      draw(B) {
        P.ellClip(B, HX, HEAD_TOP + 5, 15, 10, S.CLOTH, HEAD_TOP - 6, HEAD_TOP + 5);
        P.rect(B, HX - 15, HEAD_TOP + 3, 30, 4, S.CLOTHD);
        P.rect(B, HX - 22, HEAD_TOP + 3, 8, 3, S.CLOTH);       // brim out the back
        P.rect(B, HX - 4, HEAD_TOP - 3, 8, 3, S.CLOTH2);       // snap panel
      },
    },
    crown: {
      name: 'Little Crown', rarity: 'rare', dye: 'gold',
      draw(B) {
        P.rect(B, HX - 11, HEAD_TOP - 1, 22, 5, S.CLOTH);
        for (let i = -1; i <= 1; i++) P.tri(B, HX + i * 8 - 4, HEAD_TOP - 1, HX + i * 8 + 4, HEAD_TOP - 1, HX + i * 8, HEAD_TOP - 8 - (i === 0 ? 2 : 0), S.CLOTH);
        P.ell(B, HX, HEAD_TOP + 1, 2, 2, S.CLOTH2);
        P.set(B, HX - 8, HEAD_TOP + 1, S.CLOTH2); P.set(B, HX + 8, HEAD_TOP + 1, S.CLOTH2);
      },
    },
    headset: {
      name: 'Gaming Headset', rarity: 'common', dye: 'black',
      glowsWhenTyping: true,
      draw(B) {
        for (let x = -14; x <= 14; x++) {
          const y = HEAD_TOP + 2 - Math.round(Math.sqrt(Math.max(0, 196 - x * x)) * 0.55);
          P.rect(B, HX + x, y, 1, 3, S.CLOTH);
        }
        for (const d of [-1, 1]) {
          P.rrect(B, HX + d * 15 - 4, HY - 5, 8, 14, 3, S.CLOTH);
          P.rrect(B, HX + d * 15 - 2, HY - 2, 4, 8, 1, S.CLOTH2);
        }
        P.curve(B, HX - 15, HY + 7, HX - 13, HY + 15, HX - 5, HY + 14, S.CLOTH, 2);
        P.ell(B, HX - 5, HY + 14, 2, 2, S.GLOW);
      },
    },
    flower: {
      name: 'Daisy', rarity: 'common', dye: 'pink',
      draw(B) {
        const fx = HX - 11, fy = HEAD_TOP + 2;
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          P.ell(B, fx + Math.cos(a) * 5, fy + Math.sin(a) * 5, 3, 3, S.CLOTH);
        }
        P.ell(B, fx, fy, 3, 3, S.CLOTH2);
      },
    },
    tophat: {
      name: 'Top Hat', rarity: 'rare', dye: 'black',
      draw(B) {
        P.rect(B, HX - 16, HEAD_TOP + 1, 32, 3, S.CLOTH);
        P.rect(B, HX - 9, HEAD_TOP - 13, 18, 15, S.CLOTH);
        P.rect(B, HX - 9, HEAD_TOP - 4, 18, 4, S.CLOTH2);
      },
    },
    wizard: {
      name: 'Wizard Hat', rarity: 'rare', dye: 'purple',
      draw(B) {
        P.rect(B, HX - 17, HEAD_TOP + 1, 34, 3, S.CLOTH);
        P.tri(B, HX - 12, HEAD_TOP + 2, HX + 12, HEAD_TOP + 2, HX + 4, HEAD_TOP - 22, S.CLOTH);
        P.rect(B, HX - 12, HEAD_TOP - 3, 22, 4, S.CLOTH2);
        P.ell(B, HX + 4, HEAD_TOP - 22, 2, 2, S.GLOW);
        P.set(B, HX - 4, HEAD_TOP - 9, S.GLOW); P.set(B, HX + 3, HEAD_TOP - 14, S.GLOW);
      },
    },
    party: {
      name: 'Party Hat', rarity: 'common', dye: 'teal',
      draw(B) {
        P.tri(B, HX - 8, HEAD_TOP + 2, HX + 8, HEAD_TOP + 2, HX, HEAD_TOP - 16, S.CLOTH);
        for (let i = 0; i < 3; i++) P.rect(B, HX - 6 + i, HEAD_TOP - 3 - i * 5, 12 - i * 3, 2, S.CLOTH2);
        P.ell(B, HX, HEAD_TOP - 17, 3, 3, S.CLOTH2);
      },
    },
    bow: {
      name: 'Big Bow', rarity: 'common', dye: 'pink',
      draw(B) {
        const by = HEAD_TOP + 3;
        for (const d of [-1, 1]) {
          P.tri(B, HX + d * 2, by, HX + d * 13, by - 6, HX + d * 13, by + 6, S.CLOTH);
        }
        P.ell(B, HX, by, 3, 3, S.CLOTH2);
      },
    },
    halo: {
      name: 'Halo', rarity: 'epic', dye: 'gold',
      aboveFront: true,                    // floats clear of the head entirely
      draw(B) {
        for (let a = 0; a < 64; a++) {
          const t = a / 64 * Math.PI * 2;
          P.ell(B, HX + Math.cos(t) * 11, HEAD_TOP - 9 + Math.sin(t) * 3.5, 1.2, 1.2, S.GLOW);
        }
      },
      noOutline: true,
    },
    chef: {
      name: 'Chef Toque', rarity: 'rare', dye: 'cream',
      draw(B) {
        P.rect(B, HX - 10, HEAD_TOP - 3, 20, 6, S.CLOTH2);
        P.ell(B, HX - 7, HEAD_TOP - 8, 7, 6, S.CLOTH);
        P.ell(B, HX + 7, HEAD_TOP - 8, 7, 6, S.CLOTH);
        P.ell(B, HX, HEAD_TOP - 11, 8, 7, S.CLOTH);
      },
    },
    bandana: {
      name: 'Bandana', rarity: 'common', dye: 'orange',
      draw(B) {
        P.ellClip(B, HX, HY, 15, 13, S.CLOTH, HEAD_TOP, HEAD_TOP + 6);
        P.tri(B, HX + 13, HEAD_TOP + 3, HX + 22, HEAD_TOP + 1, HX + 20, HEAD_TOP + 10, S.CLOTH);
        for (let i = -2; i <= 2; i++) P.set(B, HX + i * 5, HEAD_TOP + 3, S.CLOTH2);
      },
    },
    laurel: {
      name: 'Laurel Wreath', rarity: 'epic', dye: 'green',
      draw(B) {
        for (const d of [-1, 1]) for (let i = 0; i < 6; i++) {
          const a = -0.5 + i * 0.32;
          const x = HX + d * Math.cos(a) * 15, y = HEAD_TOP + 4 - Math.sin(a) * 12;
          P.ell(B, x, y, 3, 2, S.CLOTH);
        }
      },
    },
    antennae: {
      name: 'Antennae', rarity: 'rare', dye: 'teal',
      // thin and tall, and they rise exactly where ears do — behind Tofu's they
      // vanished to a couple of teal pixels, so these go on top of everything
      aboveFront: true,
      draw(B) {
        for (const d of [-1, 1]) {
          P.curve(B, HX + d * 5, HEAD_TOP + 2, HX + d * 8, HEAD_TOP - 8, HX + d * 12, HEAD_TOP - 14, S.CLOTH, 2);
          P.ell(B, HX + d * 12, HEAD_TOP - 15, 3, 3, S.GLOW);
        }
      },
    },
    propeller: {
      name: 'Propeller Cap', rarity: 'rare', dye: 'green', spins: true,
      draw(B) {
        P.ellClip(B, HX, HEAD_TOP + 4, 14, 10, S.CLOTH, HEAD_TOP - 6, HEAD_TOP + 4);
        P.rect(B, HX - 14, HEAD_TOP + 2, 28, 3, S.CLOTH2);
        P.rect(B, HX - 1, HEAD_TOP - 10, 2, 5, S.METAL);
      },
    },
    horns: {
      name: 'Tiny Horns', rarity: 'rare', dye: 'cream',
      draw(B) {
        for (const d of [-1, 1]) P.taper(B, HX + d * 8, HEAD_TOP + 3, HX + d * 12, HEAD_TOP - 4, HX + d * 9, HEAD_TOP - 11, 6, 1, S.CLOTH);
      },
    },

    // ---- uncommon ----
    earmuffs: {
      name: 'Earmuffs', rarity: 'uncommon', dye: 'pink',
      draw(B) {
        for (let x = -13; x <= 13; x++) {
          const y = HEAD_TOP + 1 - Math.round(Math.sqrt(Math.max(0, 169 - x * x)) * 0.5);
          P.rect(B, HX + x, y, 1, 2, S.CLOTH2);
        }
        for (const d of [-1, 1]) {
          P.ell(B, HX + d * 14, HY - 2, 6, 7, S.CLOTH);
          P.ell(B, HX + d * 14, HY - 2, 3, 4, S.CLOTH2);
        }
      },
    },
    visor: {
      name: 'Sun Visor', rarity: 'uncommon', dye: 'teal',
      draw(B) {
        P.rect(B, HX - 15, HEAD_TOP + 2, 30, 4, S.CLOTH);
        P.ellClip(B, HX, HEAD_TOP + 5, 18, 9, S.CLOTH2, HEAD_TOP + 5, HEAD_TOP + 12);
        P.rect(B, HX - 15, HEAD_TOP + 2, 30, 1, S.CLOTHD);
      },
    },
    headband: {
      name: 'Sweatband', rarity: 'uncommon', dye: 'red',
      draw(B) {
        P.ellClip(B, HX, HY, 15, 13, S.CLOTH, HEAD_TOP + 1, HEAD_TOP + 6);
        for (let i = -2; i <= 2; i++) P.rect(B, HX + i * 6 - 1, HEAD_TOP + 2, 2, 4, S.CLOTH2);
      },
    },
  };

  /* --------------------------------------------------------------
     NECKWEAR  (drawn between head and body)
     -------------------------------------------------------------- */
  const NECKS = {
    scarf: {
      name: 'Stripey Scarf', rarity: 'common', dye: 'red',
      draw(B) {
        P.rrect(B, HX - 14, HY + 11, 28, 6, 2, S.CLOTH);
        for (let i = -2; i <= 2; i++) P.rect(B, HX + i * 6 - 1, HY + 11, 2, 6, S.CLOTH2);
        P.rrect(B, HX + 6, HY + 15, 6, 13, 2, S.CLOTH);
        P.rect(B, HX + 6, HY + 20, 6, 2, S.CLOTH2);
      },
    },
    bowtie: {
      name: 'Bow Tie', rarity: 'common', dye: 'purple',
      draw(B) {
        for (const d of [-1, 1]) P.tri(B, HX + d * 1, HY + 13, HX + d * 8, HY + 9, HX + d * 8, HY + 17, S.CLOTH);
        P.ell(B, HX, HY + 13, 2, 2, S.CLOTH2);
      },
    },
    collar: {
      name: 'Bell Collar', rarity: 'common', dye: 'red',
      draw(B) {
        P.rrect(B, HX - 12, HY + 12, 24, 4, 1, S.CLOTH);
        P.ell(B, HX, HY + 18, 4, 4, S.CLOTH2);
        P.rect(B, HX - 2, HY + 18, 4, 1, S.CLOTHD);
      },
    },
    pendant: {
      name: 'Star Pendant', rarity: 'rare', dye: 'gold',
      draw(B) {
        for (let a = 0; a < 40; a++) {
          const t = Math.PI * (0.15 + a / 40 * 0.7);
          P.set(B, Math.round(HX - Math.cos(t) * 13), Math.round(HY + 10 + Math.sin(t) * 9), S.METAL);
        }
        P.ell(B, HX, HY + 20, 3, 3, S.CLOTH);
        P.set(B, HX, HY + 19, S.CLOTH2);
      },
    },
    cape: {
      name: 'Little Cape', rarity: 'rare', dye: 'purple', behind: true,
      draw(B) {
        P.tri(B, BX - 18, BY - 8, BX + 18, BY - 8, BX + 22, BY + 12, S.CLOTH);
        P.tri(B, BX - 18, BY - 8, BX - 22, BY + 12, BX + 22, BY + 12, S.CLOTH);
        P.rect(B, BX - 13, BY - 10, 26, 3, S.CLOTH2);
      },
    },
    hoodie: {
      name: 'Hoodie', rarity: 'rare', dye: 'green',
      draw(B) {
        P.ellClip(B, BX, BY - 2, 18, 15, S.CLOTH, BY - 12, BY + 4);
        P.ell(B, BX, HY + 13, 15, 7, S.CLOTHD);
        P.rect(B, BX - 2, BY - 4, 1, 8, S.CLOTH2);
        P.rect(B, BX + 2, BY - 4, 1, 8, S.CLOTH2);
      },
    },

    // ---- uncommon ----
    locket: {
      name: 'Locket', rarity: 'uncommon', dye: 'gold',
      draw(B) {
        for (let a = 0; a < 44; a++) {
          const t = Math.PI * (0.12 + a / 44 * 0.76);
          P.set(B, Math.round(HX - Math.cos(t) * 12), Math.round(HY + 11 + Math.sin(t) * 8), S.METAL);
        }
        P.ell(B, HX, HY + 19, 4, 4, S.CLOTH);
        P.ell(B, HX, HY + 19, 2, 2, S.CLOTH2);
      },
    },
    ruff: {
      name: 'Neck Ruff', rarity: 'uncommon', dye: 'cream',
      draw(B) {
        for (let i = -4; i <= 4; i++) P.ell(B, HX + i * 4, HY + 13 + Math.abs(i), 4, 4, S.CLOTH);
        P.ell(B, HX, HY + 13, 13, 4, S.CLOTH2);
      },
    },

    // ---- epic ----
    aurorascarf: {
      name: 'Aurora Scarf', rarity: 'epic', dye: 'teal',
      draw(B) {
        P.rrect(B, HX - 15, HY + 11, 30, 7, 3, S.CLOTH);
        for (let i = -3; i <= 3; i++) P.rect(B, HX + i * 5 - 1, HY + 11, 2, 7, S.CLOTH2);
        P.rrect(B, HX + 7, HY + 16, 7, 16, 3, S.CLOTH);
      },
      fx(api, t, a, dy) {
        // the scarf drifts light along its length, like the sky it's named for
        for (let i = 0; i < 7; i++) {
          const p = ((t * 0.35 + i / 7) % 1);
          const x = api.HX - 15 + p * 30;
          api.plot(x, api.HY + 12 + dy + Math.sin(p * 6 + i) * 1.5, '#a8ffe8', 0.55);
        }
      },
    },
  };

  /* --------------------------------------------------------------
     EYEWEAR (drawn over the face)
     -------------------------------------------------------------- */
  const FACES = {
    glasses: {
      name: 'Round Glasses', rarity: 'common', dye: 'black',
      draw(B, sp) {
        const g = sp.face.eyeGap, y = sp.face.eyeY;
        for (const d of [-1, 1]) {
          P.ell(B, HX + d * g, y, 6, 5, S.CLOTH);
          P.ell(B, HX + d * g, y, 4, 3, S.EMPTY);
        }
        P.rect(B, HX - g + 6, y, (g - 6) * 2, 1, S.CLOTH);
      },
      noOutline: true,
    },
    shades: {
      name: 'Shades', rarity: 'rare', dye: 'black',
      draw(B, sp) {
        const g = sp.face.eyeGap, y = sp.face.eyeY;
        for (const d of [-1, 1]) P.rrect(B, HX + d * g - 7, y - 4, 13, 8, 2, S.CLOTH);
        P.rect(B, HX - 2, y - 2, 4, 2, S.CLOTH);
        for (const d of [-1, 1]) P.line(B, HX + d * g - 5, y + 1, HX + d * g - 1, y - 3, S.CLOTH2, 1);
      },
    },
    monocle: {
      name: 'Monocle', rarity: 'rare', dye: 'gold',
      draw(B, sp) {
        const g = sp.face.eyeGap, y = sp.face.eyeY;
        P.ell(B, HX + g, y, 7, 6, S.CLOTH);
        P.ell(B, HX + g, y, 5, 4, S.EMPTY);
        P.line(B, HX + g + 5, y + 5, HX + g + 8, y + 14, S.CLOTH, 1);
      },
      noOutline: true,
    },
    eyepatch: {
      name: 'Eyepatch', rarity: 'common', dye: 'black',
      draw(B, sp) {
        const g = sp.face.eyeGap, y = sp.face.eyeY;
        P.ell(B, HX - g, y, 6, 5, S.CLOTH);
        P.line(B, HX - g - 6, y - 3, HX + 15, y - 7, S.CLOTH, 1);
      },
    },
    stickers: {
      name: 'Star Stickers', rarity: 'common', dye: 'pink',
      draw(B, sp) {
        const y = sp.face.eyeY;
        P.ell(B, HX - 13, y + 5, 2, 2, S.CLOTH);
        P.ell(B, HX + 13, y + 6, 2, 2, S.CLOTH2);
        P.set(B, HX + 11, y + 2, S.CLOTH);
      },
      noOutline: true,
    },

    // ---- uncommon ----
    goggles: {
      name: 'Goggles', rarity: 'uncommon', dye: 'orange',
      draw(B, sp) {
        const g = sp.face.eyeGap, y = sp.face.eyeY;
        P.rect(B, HX - 15, y - 1, 30, 3, S.CLOTH2);
        for (const d of [-1, 1]) {
          P.ell(B, HX + d * g, y, 7, 6, S.CLOTH);
          P.ell(B, HX + d * g, y, 5, 4, S.CLOTH2);
        }
      },
    },
    sleepmask: {
      name: 'Sleep Mask', rarity: 'uncommon', dye: 'purple',
      draw(B, sp) {
        const y = sp.face.eyeY;
        P.rrect(B, HX - 14, y - 5, 28, 10, 4, S.CLOTH);
        P.rect(B, HX - 16, y - 2, 32, 2, S.CLOTHD);
        for (let i = -1; i <= 1; i++) P.ell(B, HX + i * 6, y, 2, 1, S.CLOTH2);
      },
    },

    // ---- epic ----
    hud: {
      name: 'Tactical HUD', rarity: 'epic', dye: 'teal',
      draw(B, sp) {
        const y = sp.face.eyeY;
        P.rrect(B, HX - 16, y - 5, 32, 10, 2, S.CLOTH);
        P.rect(B, HX - 14, y - 3, 28, 6, S.EMPTY);
        P.rect(B, HX + 13, y - 1, 5, 2, S.CLOTHD);
      },
      fx(api, t, a, dy, sp) {
        // a readout that sweeps, and ticks faster the harder you're typing
        const y = api.HY - (34 - sp.face.eyeY) + dy;
        const sweep = ((t * (0.5 + a.energy * 2.2)) % 1);
        api.fillRect(api.HX - 14 + sweep * 27, y - 3, 1, 6, '#7effea', 0.75);
        for (let i = 0; i < 4; i++) {
          const on = ((t * 6 + i) % 4) < 2 + a.energy * 2;
          api.plot(api.HX - 12 + i * 2, y + 2, on ? '#7effea' : '#2f6b62', 0.9);
        }
      },
    },
  };

  /* --------------------------------------------------------------
     DESK ITEMS (sit on the desk beside the keyboard)
     -------------------------------------------------------------- */
  const DESK = {
    mug: {
      name: 'Coffee Mug', rarity: 'common', dye: 'cream', side: 'right', steams: true,
      draw(B, sp, ox) {
        P.rrect(B, ox, 0, 10, 11, 2, S.CLOTH);
        P.rect(B, ox + 1, 1, 8, 2, S.CLOTHD);
        P.ell(B, ox + 12, 5, 3, 3, S.CLOTH);
        P.ell(B, ox + 12, 5, 1, 1, S.EMPTY);
      },
    },
    plant: {
      name: 'Desk Plant', rarity: 'common', dye: 'green', side: 'left',
      draw(B, sp, ox) {
        P.rrect(B, ox + 1, 6, 9, 6, 1, S.CLOTH2);
        for (let i = 0; i < 5; i++) {
          const a = -2.6 + i * 0.65;
          P.taper(B, ox + 5, 6, ox + 5 + Math.cos(a) * 5, 2 + Math.sin(a) * 3, ox + 5 + Math.cos(a) * 8, 1 + Math.sin(a) * 5, 4, 1, S.CLOTH);
        }
      },
    },
    duck: {
      name: 'Rubber Duck', rarity: 'common', dye: 'gold', side: 'right',
      draw(B, sp, ox) {
        P.ell(B, ox + 5, 8, 5, 4, S.CLOTH);
        P.ell(B, ox + 9, 3, 4, 3, S.CLOTH);
        P.tri(B, ox + 12, 2, ox + 16, 3, ox + 12, 5, S.CLOTH2);
        P.set(B, ox + 9, 2, S.INK);
      },
    },
    books: {
      name: 'Stack of Books', rarity: 'common', dye: 'blue', side: 'left',
      draw(B, sp, ox) {
        P.rect(B, ox, 8, 14, 4, S.CLOTH);
        P.rect(B, ox + 1, 4, 13, 4, S.CLOTH2);
        P.rect(B, ox + 2, 1, 11, 3, S.CLOTHD);
        P.rect(B, ox + 2, 9, 3, 1, S.CLOTH2);
      },
    },
    lamp: {
      name: 'Lava Lamp', rarity: 'rare', dye: 'purple', side: 'right', bubbles: true,
      draw(B, sp, ox) {
        P.rect(B, ox + 2, 14, 8, 3, S.METAL);
        P.tri(B, ox + 3, 14, ox + 9, 14, ox + 6, 1, S.CLOTH);
        P.rect(B, ox + 4, 0, 5, 2, S.METAL);
      },
    },
    notes: {
      name: 'Sticky Notes', rarity: 'common', dye: 'gold', side: 'left',
      draw(B, sp, ox) {
        P.rect(B, ox, 4, 11, 9, S.CLOTH);
        P.rect(B, ox + 2, 2, 11, 9, S.CLOTH2);
        for (let i = 0; i < 3; i++) P.rect(B, ox + 4, 4 + i * 2, 7 - i, 1, S.CLOTHD);
      },
    },
    cactus: {
      name: 'Tiny Cactus', rarity: 'common', dye: 'green', side: 'left',
      draw(B, sp, ox) {
        P.rrect(B, ox + 1, 9, 9, 5, 1, S.CLOTH2);
        P.rrect(B, ox + 3, 1, 5, 9, 2, S.CLOTH);
        P.rrect(B, ox, 4, 3, 4, 1, S.CLOTH);
        P.ell(B, ox + 5, 0, 1, 1, S.INNER);
      },
    },
    crystal: {
      name: 'Focus Crystal', rarity: 'epic', dye: 'teal', side: 'right', glows: true,
      draw(B, sp, ox) {
        P.tri(B, ox + 2, 14, ox + 10, 14, ox + 6, 0, S.GLOW);
        P.tri(B, ox + 6, 14, ox + 12, 12, ox + 9, 3, S.CLOTH);
      },
    },

    // ---- uncommon ----
    desklamp: {
      name: 'Desk Lamp', rarity: 'uncommon', dye: 'green', side: 'left',
      draw(B, sp, ox) {
        P.ell(B, ox + 5, 17, 5, 2, S.METAL);
        P.rect(B, ox + 4, 8, 2, 9, S.METAL);
        P.tri(B, ox + 1, 7, ox + 11, 7, ox + 6, 1, S.CLOTH);
        P.rect(B, ox + 2, 7, 8, 1, S.GLOW);
      },
    },
    snowglobe: {
      name: 'Snow Globe', rarity: 'uncommon', dye: 'blue', side: 'right',
      draw(B, sp, ox) {
        P.rect(B, ox + 1, 14, 10, 4, S.CLOTH2);
        P.ell(B, ox + 6, 8, 6, 6, S.CLOTH);
        P.ell(B, ox + 6, 9, 4, 4, S.EMPTY);
        P.tri(B, ox + 4, 12, ox + 8, 12, ox + 6, 6, S.CLOTH2);
      },
      fx(api, t, a, dx, dy) {
        for (let i = 0; i < 5; i++) {
          const p = ((t * 0.3 + i * 0.2) % 1);
          api.plot(dx + 3 + ((i * 3) % 7), dy + 4 + p * 8, '#ffffff', 0.8 * (1 - p));
        }
      },
    },
    pencup: {
      name: 'Cup of Pens', rarity: 'uncommon', dye: 'red', side: 'left',
      draw(B, sp, ox) {
        for (let i = 0; i < 4; i++) {
          P.line(B, ox + 3 + i * 2, 10, ox + 2 + i * 2 + (i % 2), 1 + i, i % 2 ? S.CLOTH2 : S.METAL, 1);
        }
        P.rrect(B, ox + 1, 8, 10, 10, 2, S.CLOTH);
        P.rect(B, ox + 2, 10, 8, 1, S.CLOTHD);
      },
    },
  };

  /* ==============================================================
     UBER accessories — shared across every animal, and the only
     ones that draw live each frame instead of from a baked sprite.
     A hat that doesn't move can't justify this tier.
     ============================================================== */
  HATS.orbit = {
    name: 'Orrery', rarity: 'uber', dye: 'gold', noOutline: true,
    draw() { },                                    // entirely live
    fx(api, t, a, dy) {
      // orbits the crown, wherever this species' crown happens to be
      const cx = api.HX, cy = (api.sk ? api.sk.crownY - 4 : api.HY - 17) + dy;
      // three bodies on tilted ellipses; the one behind the head is dimmed
      const BODIES = [
        { r: 15, ry: 5, spd: 0.9, off: 0, col: '#ffd970', sz: 2 },
        { r: 19, ry: 7, spd: -0.62, off: 2.1, col: '#7ee0ff', sz: 1 },
        { r: 11, ry: 4, spd: 1.35, off: 4.2, col: '#ff9dd8', sz: 1 },
      ];
      // faint ring paths
      for (const b of BODIES) {
        for (let i = 0; i < 30; i++) {
          const ang = i / 30 * Math.PI * 2;
          api.plot(cx + Math.cos(ang) * b.r, cy + Math.sin(ang) * b.ry, b.col, 0.09);
        }
      }
      for (const b of BODIES) {
        const ang = t * b.spd + b.off;
        const x = cx + Math.cos(ang) * b.r, y = cy + Math.sin(ang) * b.ry;
        const front = Math.sin(ang) > 0;             // near side of the orbit
        const al = front ? 1 : 0.35;
        if (b.sz > 1) api.circle(Math.round(x), Math.round(y), 2, b.col);
        else api.plot(x, y, b.col, al);
        if (front) api.glow(Math.round(x), Math.round(y), 3, b.col, 0.22);
      }
    },
  };

  NECKS.starcloak = {
    name: 'Starcloak', rarity: 'uber', dye: 'black', behind: true,
    draw(B) {
      P.tri(B, BX - 19, BY - 9, BX + 19, BY - 9, BX + 24, BY + 13, S.CLOTH);
      P.tri(B, BX - 19, BY - 9, BX - 24, BY + 13, BX + 24, BY + 13, S.CLOTH);
      P.rect(B, BX - 14, BY - 11, 28, 3, S.CLOTH2);
    },
    fx(api, t, a, dy) {
      // stars drift across the cloak; it is wearing a piece of the sky
      for (let i = 0; i < 16; i++) {
        const p = ((t * 0.06 + i * 0.0625) % 1);
        const spread = 20 + p * 22;
        const x = api.BX - spread + ((i * 37) % (spread * 2));
        const y = api.BY - 8 + dy + p * 20;
        const tw = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.6 + i * 1.7));
        api.plot(x, y, i % 5 === 0 ? '#ffe9a8' : '#e8e4ff', tw * (1 - p * 0.5));
      }
    },
  };

  FACES.prism = {
    name: 'Prism Visor', rarity: 'uber', dye: 'black', noOutline: true,
    draw(B, sp) {
      const y = sp.face.eyeY;
      P.rrect(B, HX - 17, y - 5, 34, 10, 3, S.CLOTH);
    },
    fx(api, t, a, dy, sp) {
      const y = api.HY - (44 - sp.face.eyeY) + dy;
      // a spectrum that shifts as you type, refracted through the visor
      const SPEC = ['#ff5f8f', '#ffb347', '#ffe066', '#7ee08f', '#5fd6ff', '#a88fff'];
      for (let x = 0; x < 30; x++) {
        const k = (x / 30 + t * (0.12 + a.energy * 0.5)) % 1;
        const c = SPEC[Math.floor(k * SPEC.length) % SPEC.length];
        api.fillRect(api.HX - 15 + x, y - 3, 1, 6, c, 0.55 + a.energy * 0.3);
      }
      api.fillRect(api.HX - 15, y - 3, 30, 1, '#ffffff', 0.35);
    },
  };

  DESK.wisp = {
    name: 'Wisp', rarity: 'uber', dye: 'teal', side: 'right',
    draw() { },                                    // entirely live
    fx(api, t, a, dx, dy) {
      // a small familiar that hovers near the desk and perks up when you type
      const bob = Math.sin(t * 1.7) * 3 - a.energy * 5;
      const sway = Math.sin(t * 0.9) * 4;
      const x = dx + 10 + sway, y = dy + 6 + bob;
      api.glow(Math.round(x), Math.round(y), 7, '#7effea', 0.16 + a.energy * 0.2);
      api.circle(Math.round(x), Math.round(y), 3, '#bffff4');
      api.circle(Math.round(x), Math.round(y), 2, '#ffffff');
      // two little eyes, which blink with the companion
      const open = a.eyes !== 'blink';
      api.plot(x - 1, y - 1, open ? '#2f6b62' : '#bffff4', 1);
      api.plot(x + 1, y - 1, open ? '#2f6b62' : '#bffff4', 1);
      // a trailing tail of motes
      for (let i = 1; i <= 4; i++) {
        const tt = t - i * 0.13;
        api.plot(dx + 10 + Math.sin(tt * 0.9) * 4,
          dy + 6 + Math.sin(tt * 1.7) * 3 - a.energy * 5 + i * 1.6,
          '#7effea', 0.5 - i * 0.1);
      }
    },
  };

  /* --------------------------------------------------------------
     Bake an item into a sprite + LUT (done once, at unlock time)
     -------------------------------------------------------------- */
  /* Every item is authored against Momo's head — the shared HX/HEAD_TOP
     constants above are her geometry. That is why her wardrobe fits and the
     others' does not: Pip's skull sits lower and wider, so the same hat floats
     above it, and Tofu's is narrower, so the same hat overhangs.

     Rather than re-author 29 items ten times over, the finished sprite is
     resampled onto the target head's sockets. Momo is the reference, so her
     transform is the identity and her look cannot regress. */
  /* Momo's measured sockets. Each slot hangs off a different one, because they
     do not move together: Pip's crown is 3px from Momo's but his brow line is
     12px from hers, so anchoring his glasses to the crown would still put them
     in the wrong place. */
  const REF = { crownY: 31, rx: 14, neckY: 55, eyeY: 45, eyeGap: 7 };
  const ANCHOR = { hat: 'crownY', neck: 'neckY' };

  /* Eyewear is left alone: every item in FACES already reads sp.face.eyeGap and
     sp.face.eyeY, so it has always placed itself per species. Re-anchoring it
     here moved it a second time — Pip's glasses ended up 11px above his eyes. */
  const SELF_PLACING = { face: true };


  /**
   * Move an item onto this head. Whole pixels, one axis, nothing else.
   *
   * An earlier version also scaled: horizontally by head width, vertically by
   * headroom. It fitted the bounding boxes and wrecked the art. Nearest-
   * neighbour resampling at 1.29x doubles some columns and drops others, so a
   * knitted brim came out with a two-pixel stripe in the middle of a one-pixel
   * rib, and squashing turned every beanie into a flat disc. Pixel art does not
   * survive non-integer scaling; Momo was the only one that looked right and
   * she was the only one not being resampled.
   *
   * So: translate only. An item that ends up a little narrow or a little wide
   * for a given head still reads as itself, which a distorted one does not.
   */
  function vspanOf(B) {
    let lo = 1e9, hi = -1;
    for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
      if (B.d[y * B.w + x] !== 0) { if (y < lo) lo = y; if (y > hi) hi = y; break; }
    }
    for (let y = B.h - 1; y >= 0; y--) { let f = false; for (let x = 0; x < B.w; x++) if (B.d[y * B.w + x] !== 0) { f = true; break; } if (f) { hi = y; break; } }
    return hi < 0 ? null : { lo: lo, hi: hi };
  }


  function fitToHead(B, sk, slot) {
    const key = ANCHOR[slot] || 'crownY';
    let dy = sk[key] - REF[key];

    /* Headwear hangs off the eye line, not the crown.

       Crown-anchoring looked obvious and was wrong. Ember, Waffles and Nori have
       8-11 rows between crown and eyes where Momo has 14, so a brim placed the
       same distance below the crown arrived several rows further down the face —
       across the eyes. Nori's hid her eyes completely. Measured from the eyes,
       every item keeps the spacing it was drawn with, and a daisy tucked beside
       Momo's eye stays beside everybody's.

       Pip is the exception: his eye bulges paint over headwear, so a hat cannot
       cover his eyes, and hanging his off the eye line would leave it floating
       well clear of the small head it belongs to. */
    if (slot === 'hat' && !sk.eyesOccluded) {
      dy = sk.eyeY - REF.eyeY;
      const s = vspanOf(B);
      // never lift a hat clean off the head — though a halo already floats on
      // Momo, and is left to carry on floating
      if (s && s.hi >= REF.crownY && s.hi + dy < sk.crownY + 1) dy = sk.crownY + 1 - s.hi;
    }
    if (dy === 0) return B;

    const out = P.Buf(B.w, B.h);
    for (let y = 0; y < B.h; y++) {
      const src = y - dy;
      if (src < 0 || src >= B.h) continue;
      out.d.set(B.d.subarray(src * B.w, (src + 1) * B.w), y * B.w);
    }
    return out;
  }

  function bake(item, sp, isDesk, sk, slot) {
    const B = isDesk ? P.Buf(24, 20) : P.Buf(PW, PH);
    item.draw(B, sp, 2);
    if (!item.noOutline) P.outline(B);
    P.shade(B, P.FUR_SHADE);
    // desk clutter sits on the table, not on anybody's head
    const fitted = (isDesk || !sk || item.noFit || SELF_PLACING[slot]) ? B : fitToHead(B, sk, slot);
    return { buf: fitted, lut: lutFor(item.dye) };
  }

  const SLOTS = { hat: HATS, neck: NECKS, face: FACES, desk: DESK };

  /** flat catalogue for the shop / collection screens */
  function catalogue() {
    const out = [];
    for (const slot in SLOTS) {
      for (const id in SLOTS[slot]) {
        const it = SLOTS[slot][id];
        out.push({ slot: slot, id: id, name: it.name, rarity: it.rarity || 'common', dye: it.dye, def: it });
      }
    }
    return out;
  }

  TB.acc = {
    HATS: HATS, NECKS: NECKS, FACES: FACES, DESK: DESK, SLOTS: SLOTS,
    DYE: DYE, lutFor: lutFor, bake: bake, catalogue: catalogue,
  };
})(window.TB = window.TB || {});
