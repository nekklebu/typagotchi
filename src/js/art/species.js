/* =============================================================
   species.js — the little friends
   -------------------------------------------------------------
   Every companion is drawn into three 64x72 layers that share one
   coordinate space, so composing them is a straight blit:

       HEAD_C = (32,30)   head centre
       BODY_C = (32,54)   body centre
       desk line at y=62

   Each species draws a flat silhouette; pixbuf's outline+shade
   passes turn it into finished pixel art, which is what keeps ten
   very different animals looking like one set.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px, S = P.S;

  const PW = 80, PH = 88;
  const HAT_HALF = 15;      // how wide a hat reaches, for socket measurement
  const HX = 34, HY = 44;   // head centre
  const BX = 34, BY = 68;   // body centre
  const DESK = 76;

  // ---- shared building blocks -------------------------------------

  /** generic seated torso; `w`/`h` tune the build (chonky vs slim) */
  function torso(B, w, h, bellyW, bellyH) {
    P.ell(B, BX, BY, w, h, S.BASE);
    P.ell(B, BX, BY - 1, w - 2, h - 1, S.BASE);
    if (bellyW) P.ell(B, BX, BY + 2, bellyW - 2, bellyH - 3, S.BELLY);
  }
  /** two feet peeking out at the bottom of the torso */
  function feet(B, spread, w, slot) {
    for (const d of [-1, 1]) P.ell(B, BX + d * spread, BY + 9, w, 3, slot === undefined ? S.BASE : slot);
  }
  /**
   * Pointed ear. Vertices are (inner base, outer base, tip) — the tip is the
   * one that sticks up and out. The inner cup is the same triangle pulled
   * 38% toward its centroid, which keeps a consistent rim on every species.
   */
  function earPoint(B, xi, yi, xo, yo, xt, yt, inner) {
    P.tri(B, xi, yi, xo, yo, xt, yt, S.BASE);
    if (inner) {
      const cx = (xi + xo + xt) / 3, cy = (yi + yo + yt) / 3, k = 0.48;
      P.tri(B,
        xi + (cx - xi) * k, yi + (cy - yi) * k,
        xo + (cx - xo) * k, yo + (cy - yo) * k,
        xt + (cx - xt) * k, yt + (cy - yt) * k, S.INNER);
    }
  }
  /** the classic mouse-ear */
  function earCircle(B, cx, cy, r, inner) {
    P.ell(B, cx, cy, r, r, S.BASE);
    if (inner) P.ell(B, cx, cy + 1, r - 2, r - 2, S.INNER);
  }

  // ---- arms --------------------------------------------------------
  const ARMS = {
    paw: `
.ooo.
o222o
o122o
o122o
o1223
o2233
oiiio
oiiio
.ooo.`,
    wing: `
.oo..
o22o.
o122o
o122o
o1223
o1223
o2333
.o33o
..ooo`,
    flipper: `
.oo..
o22o.
o122o
o1223
o1223
o2233
.o233
.o33o
..oo.`,
    claw: `
.ooo.
o222o
o122o
o1223
o2233
oaaao
oaAao
.aaa.
.ooo.`,
    nub: `
..oo.
.o22o
.o122
.o122
.o223
.o233
.oiio
..oo.`,
  };

  // ---- species table ------------------------------------------------
  const SPECIES = {

    /* ------------------------------------------------ CAT --------- */
    cat: {
      id: 'cat', name: 'Momo', kind: 'Cat', pal: 'ginger', rarity: 'starter',
      blurb: 'Types beautifully for ninety seconds, then remembers a bird.',
      perk: { id: 'nine_lives', name: 'Nine Lives', text: 'Your first typo each minute doesn’t break the combo.' },
      face: { eyeY: 45, eyeGap: 7, eyeScale: 1, mouthY: 52, browY: 38 },
      eyes: 'round', mouth: 'w',
      earTop: 36,
      idle: ['groom', 'earflick', 'lookaround', 'loaf'],
      lines: ['mrrp.', 'i was helping.', '*knocks pen off desk*', 'the keyboard is warm. i live here now.'],
      /* Ears. Painted over headwear so they come through a hat, and subtracted
         from the head when measuring where that hat goes, so it lands on the
         skull rather than balancing on an ear tip. */
      front(B) {
        for (const d of [-1, 1]) {
          earPoint(B, HX + d * 5, HY - 10, HX + d * 13, HY - 6, HX + d * 14, HY - 19, true);
        }
      },
      head(B) {
        for (const d of [-1, 1]) {
          earPoint(B, HX + d * 5, HY - 10, HX + d * 13, HY - 6, HX + d * 14, HY - 19, true);
        }
        P.ell(B, HX, HY, 14, 12, S.BASE);
        for (const d of [-1, 1]) P.ell(B, HX + d * 12, HY + 5, 5, 4, S.BASE);   // cheek tufts
        P.ell(B, HX, HY + 7, 8, 4, S.BELLY);                                    // muzzle
        P.ell(B, HX, HY - 6, 8, 4, S.LIGHT);                                    // forehead highlight
      },
      headDetail(B) {
        for (let i = -1; i <= 1; i++) P.line(B, HX + i * 4, HY - 12, HX + i * 4 + i, HY - 8, S.SHADE, 1);
        for (const d of [-1, 1]) {                                              // whiskers
          P.line(B, HX + d * 8, HY + 6, HX + d * 18, HY + 4, S.SHADE, 1);
          P.line(B, HX + d * 8, HY + 8, HX + d * 19, HY + 9, S.SHADE, 1);
        }
      },
      body(B) { torso(B, 17, 14, 10, 9); feet(B, 8, 5); },
      back(B, sway) {
        P.taper(B, BX + 15, BY + 4, BX + 26 + sway, BY - 2, BX + 22 + sway * 2, BY - 16, 7, 4, S.BASE);
        P.ell(B, BX + 22 + sway * 2, BY - 17, 3, 3, S.BELLY);
      },
      arm: 'paw',
    },

    /* ------------------------------------------------ FROG -------- */
    frog: {
      id: 'frog', name: 'Pip', kind: 'Tree Frog', pal: 'moss', rarity: 'starter',
      blurb: 'Has never once been unenthusiastic about anything you have typed.',
      perk: { id: 'leapfrog', name: 'Leapfrog', text: 'Combo milestones pay a 2× burst instead of 1.5×.' },
      face: { eyeY: 34, eyeGap: 10, eyeScale: 1.35, mouthY: 50, browY: 26 },
      eyes: 'bulge', mouth: 'wide',
      earTop: 24,
      idle: ['blinkslow', 'puff', 'hop', 'tonguesnap'],
      lines: ['!!!', 'yes. YES.', 'that was a really good word', 'ribbit (affirmative)'],
      /* Both eye bulges sit in front of headwear, so a hat band passes behind
         them and reads as resting on the head rather than clamped over the eyes.
         The whole bulge goes in the overlay — an earlier version punched the
         eyes back out of it, which just gave the hat a hole to show through, so
         the hat rendered inside Pip's eye sockets. The eyes are relaid over the
         overlay instead; see drawEyes in renderer.js. */
      frontIsHeadTop: true,
      front(B) {
        for (const d of [-1, 1]) P.ell(B, HX + d * 10, HY - 10, 8, 7, S.BASE);
      },
      head(B) {
        P.ell(B, HX, HY + 2, 16, 11, S.BASE);
        for (const d of [-1, 1]) P.ell(B, HX + d * 10, HY - 10, 8, 7, S.BASE);  // eye domes
        P.ell(B, HX, HY + 8, 11, 4, S.BELLY);                                    // throat
        P.ell(B, HX, HY - 2, 10, 4, S.LIGHT);
      },
      headDetail(B) {
        for (const d of [-1, 1]) P.ell(B, HX + d * 10, HY - 14, 5, 2, S.LIGHT);
        P.set(B, HX - 3, HY + 4, S.SHADE); P.set(B, HX + 3, HY + 4, S.SHADE);    // nostrils
      },
      body(B) { torso(B, 16, 13, 11, 9); feet(B, 10, 6); },
      back() { },
      arm: 'nub',
    },

    /* ------------------------------------------------ OWL --------- */
    owl: {
      id: 'owl', name: 'Otto', kind: 'Scops Owl', pal: 'dusk', rarity: 'common',
      blurb: 'Awake at 3am on purpose. Judges your semicolons.',
      perk: { id: 'night_owl', name: 'Night Owl', text: '+25% points between 10pm and 4am.' },
      face: { eyeY: 45, eyeGap: 6, eyeScale: 1.3, mouthY: 48, browY: 36 },
      eyes: 'owl', mouth: 'beak',
      earTop: 28,
      idle: ['headspin', 'blinkslow', 'fluff', 'stare'],
      lines: ['hoo.', 'you missed a bracket.', '*silently judges*', 'it is late. i am thriving.'],
      front(B) {
        for (const d of [-1, 1]) P.tri(B, HX + d * 6, HY - 12, HX + d * 12, HY - 21, HX + d * 15, HY - 8, S.BASE);
      },
      head(B) {
        for (const d of [-1, 1]) P.tri(B, HX + d * 6, HY - 12, HX + d * 12, HY - 21, HX + d * 15, HY - 8, S.BASE);
        P.ell(B, HX, HY, 16, 14, S.BASE);
        for (const d of [-1, 1]) P.ell(B, HX + d * 6, HY + 1, 8, 9, S.BELLY);    // facial discs
        P.ell(B, HX, HY - 8, 10, 4, S.LIGHT);
      },
      headDetail(B) {
        for (const d of [-1, 1]) {                                               // brow feathers
          P.curve(B, HX + d * 14, HY - 3, HX + d * 8, HY - 10, HX + d * 1, HY - 5, S.SHADE, 1);
        }
      },
      body(B) {
        torso(B, 16, 14, 10, 10);
        for (let r = 0; r < 3; r++) for (let i = -2; i <= 2; i++)
          P.ell(B, BX + i * 4 + (r % 2 ? 2 : 0), BY + r * 4 - 2, 2, 1, S.BELLYS); // chest feathers
        feet(B, 7, 4, S.ACCENT);
      },
      back() { },
      arm: 'wing',
    },

    /* ------------------------------------------------ AXOLOTL ----- */
    axolotl: {
      id: 'axolotl', name: 'Nori', kind: 'Axolotl', pal: 'blossom', rarity: 'common',
      blurb: 'Perpetually two seconds behind the conversation, and at peace with it.',
      perk: { id: 'regen', name: 'Regeneration', text: 'Idle trickle earns at double rate.' },
      face: { eyeY: 44, eyeGap: 7, eyeScale: 0.72, mouthY: 51, browY: 38 },
      eyes: 'bead', mouth: 'smile',
      earTop: 30,
      idle: ['driftoff', 'bubble', 'blinkslow', 'sway'],
      lines: ['...oh! hi.', 'i was thinking about soup.', 'mmm', 'wait, what were we doing'],
      front(B) {
        for (const d of [-1, 1]) for (let i = 0; i < 3; i++) {
          const gy = HY - 7 + i * 7, tipY = gy + (i - 1) * 4;
          P.taper(B, HX + d * 11, gy, HX + d * 15, (gy + tipY) / 2, HX + d * 19, tipY, 4, 2, S.INNER);
          P.ell(B, HX + d * 19, tipY, 2, 2, S.INNER);
        }
      },
      head(B) {
        P.ell(B, HX, HY + 1, 16, 11, S.BASE);
        P.ell(B, HX, HY - 3, 13, 7, S.LIGHT);
        P.ell(B, HX, HY + 7, 10, 4, S.BELLY);
        // three distinct frills per side — splayed up/level/down so the tips
        // stay separated instead of blurring into one lobe
        for (const d of [-1, 1]) for (let i = 0; i < 3; i++) {
          const gy = HY - 7 + i * 7, tipY = gy + (i - 1) * 4;
          P.taper(B, HX + d * 11, gy, HX + d * 15, (gy + tipY) / 2, HX + d * 19, tipY, 4, 2, S.INNER);
          P.ell(B, HX + d * 19, tipY, 2, 2, S.INNER);
        }
      },
      headDetail(B) {
        P.set(B, HX - 4, HY + 3, S.SHADE); P.set(B, HX + 4, HY + 3, S.SHADE);
      },
      body(B) { torso(B, 15, 13, 10, 9); feet(B, 9, 5); },
      back(B, sway) {
        P.taper(B, BX + 13, BY + 2, BX + 22 + sway, BY + 2, BX + 26 + sway * 2, BY - 6, 8, 3, S.BASE);
      },
      arm: 'nub',
    },

    /* ------------------------------------------------ SHIBA ------- */
    shiba: {
      id: 'shiba', name: 'Biscuit', kind: 'Shiba Inu', pal: 'honey', rarity: 'common',
      blurb: 'Thinks every single thing you type is the best thing anyone has typed.',
      perk: { id: 'such_speed', name: 'Such Speed', text: '+1% points for every WPM above 60.' },
      face: { eyeY: 45, eyeGap: 7, eyeScale: 0.9, mouthY: 51, browY: 38 },
      eyes: 'round', mouth: 'tongue',
      earTop: 30,
      idle: ['wag', 'tilt', 'pant', 'earflick'],
      lines: ['wow', 'such words', 'GOOD job. GOOD job.', 'am i helping? i am helping.'],
      front(B) {
        for (const d of [-1, 1]) earPoint(B, HX + d * 5, HY - 10, HX + d * 14, HY - 5, HX + d * 15, HY - 17, true);
      },
      head(B) {
        for (const d of [-1, 1]) earPoint(B, HX + d * 5, HY - 10, HX + d * 14, HY - 5, HX + d * 15, HY - 17, true);
        P.ell(B, HX, HY, 14, 12, S.BASE);
        for (const d of [-1, 1]) P.ell(B, HX + d * 11, HY + 4, 5, 4, S.BELLY);   // cheek floof
        P.ell(B, HX, HY + 7, 9, 5, S.BELLY);
        P.ell(B, HX, HY - 7, 8, 3, S.LIGHT);
        for (const d of [-1, 1]) P.ell(B, HX + d * 6, HY - 3, 4, 3, S.BELLY);    // brow spots
      },
      headDetail(B) {
        P.ell(B, HX, HY + 5, 2, 2, S.INK);                                       // nose
      },
      body(B) { torso(B, 17, 14, 11, 10); feet(B, 9, 5, S.BELLY); },
      back(B, sway) {
        P.taper(B, BX + 14, BY + 3, BX + 25 + sway * 2, BY - 4, BX + 14 + sway, BY - 13, 8, 6, S.BELLY);
      },
      arm: 'paw',
    },

    /* ------------------------------------------------ BUNNY ------- */
    bunny: {
      id: 'bunny', name: 'Tofu', kind: 'Lop Bunny', pal: 'cloud', rarity: 'common',
      blurb: 'Types faster than you. Is very sorry about it.',
      perk: { id: 'skitter', name: 'Skitter', text: 'Combo builds 50% faster, but decays 50% faster too.' },
      face: { eyeY: 45, eyeGap: 7, eyeScale: 1.05, mouthY: 52, browY: 38 },
      eyes: 'round', mouth: 'bunny',
      earTop: 18,
      idle: ['nosetwitch', 'earflick', 'thump', 'freeze'],
      lines: ['sorry sorry sorry', 'is this ok?', '*nose wiggle*', 'i finished early. i can wait.'],
      /* Lop ears, region only. Tried painting these over headwear too and they
         are so broad they swallowed the entire hat — same failure as Momo's. */
      front(B) {
        for (const d of [-1, 1]) {
          P.taper(B, HX + d * 6, HY - 8, HX + d * 12, HY - 19, HX + d * 11, HY - 28, 9, 6, S.BASE);
          P.taper(B, HX + d * 6, HY - 7, HX + d * 11, HY - 18, HX + d * 10, HY - 26, 4, 2, S.INNER);
        }
      },
      head(B) {
        for (const d of [-1, 1]) {
          P.taper(B, HX + d * 6, HY - 8, HX + d * 12, HY - 19, HX + d * 11, HY - 28, 9, 6, S.BASE);
          P.taper(B, HX + d * 6, HY - 7, HX + d * 11, HY - 18, HX + d * 10, HY - 26, 4, 2, S.INNER);
        }
        P.ell(B, HX, HY, 14, 13, S.BASE);
        for (const d of [-1, 1]) P.ell(B, HX + d * 11, HY + 6, 5, 4, S.BASE);
        P.ell(B, HX, HY + 8, 8, 4, S.BELLY);
        P.ell(B, HX, HY - 6, 8, 4, S.LIGHT);
      },
      headDetail(B) {
        for (const d of [-1, 1]) {
          P.line(B, HX + d * 7, HY + 8, HX + d * 17, HY + 7, S.SHADE, 1);
        }
      },
      body(B) { torso(B, 16, 14, 10, 10); feet(B, 9, 6, S.BELLY); },
      back(B, sway) { P.ell(B, BX + 15, BY + 2 + sway, 6, 6, S.BELLY); },
      arm: 'paw',
    },

    /* ------------------------------------------------ DRAGON ------ */
    dragon: {
      id: 'dragon', name: 'Ember', kind: 'Desk Dragon', pal: 'ember', rarity: 'rare',
      blurb: 'Small. Extremely aware of how cool it is. Hoards your keystrokes.',
      perk: { id: 'hoard', name: 'Hoard', text: '+10% points earned, but shop prices are 10% higher.' },
      face: { eyeY: 42, eyeGap: 7, eyeScale: 0.95, mouthY: 50, browY: 35 },
      eyes: 'sharp', mouth: 'fang',
      earTop: 26,
      idle: ['smoke', 'preen', 'flap', 'glint'],
      lines: ['behold.', 'i could burn this desk. i choose not to.', '*smug*', 'mine.'],
      front(B) {
        for (const d of [-1, 1]) P.tri(B, HX + d * 6, HY - 11, HX + d * 12, HY - 6, HX + d * 17, HY - 18, S.ACCENT);
        // the little brow crest comes through a hat too, same as the horns
        for (let i = -1; i <= 1; i++) P.tri(B, HX + i * 5 - 2, HY - 11, HX + i * 5 + 2, HY - 11, HX + i * 5, HY - 15, S.ACCENT);
      },
      head(B) {
        // swept-back horns: straight cones, not curves — a curved taper flattens
        // out near the tip and reads as a slab instead of a horn
        for (const d of [-1, 1]) P.tri(B, HX + d * 6, HY - 11, HX + d * 12, HY - 6, HX + d * 17, HY - 18, S.ACCENT);
        P.ell(B, HX, HY, 14, 12, S.BASE);
        P.ell(B, HX, HY + 7, 9, 5, S.BASE);                                      // snout
        P.ell(B, HX, HY + 8, 6, 3, S.ACCENT);
        for (let i = -1; i <= 1; i++) P.tri(B, HX + i * 5 - 2, HY - 11, HX + i * 5 + 2, HY - 11, HX + i * 5, HY - 15, S.ACCENT);
        P.ell(B, HX, HY - 5, 8, 4, S.LIGHT);
      },
      headDetail(B) {
        P.set(B, HX - 3, HY + 6, S.INK); P.set(B, HX + 3, HY + 6, S.INK);
        for (const d of [-1, 1]) P.line(B, HX + d * 6, HY - 4, HX + d * 11, HY - 6, S.SHADE, 1);
      },
      body(B) {
        torso(B, 16, 14, 10, 10);
        for (let r = 0; r < 4; r++) P.ell(B, BX, BY - 4 + r * 4, 8 - r, 1, S.ACCENT); // belly scales
        feet(B, 9, 5, S.ACCENT);
      },
      back(B, sway) {
        for (const d of [-1, 1]) {                                               // wings
          P.tri(B, BX + d * 11, BY - 4, BX + d * (19 + sway), BY - 15 - sway, BX + d * 16, BY + 3, S.INNER);
          P.line(B, BX + d * 11, BY - 4, BX + d * (19 + sway), BY - 15 - sway, S.INNERD, 1);
        }
        P.taper(B, BX + 13, BY + 5, BX + 22 + sway, BY + 2, BX + 25 + sway, BY - 8, 7, 3, S.BASE);
      },
      arm: 'claw',
    },

    /* ------------------------------------------------ CAPYBARA ---- */
    capybara: {
      id: 'capybara', name: 'Waffles', kind: 'Capybara', pal: 'cocoa', rarity: 'rare',
      blurb: 'Nothing has ever gone wrong. Nothing ever will. Look at this guy.',
      perk: { id: 'unbothered', name: 'Unbothered', text: 'Combo never fully resets — it floors at 25%.' },
      face: { eyeY: 43, eyeGap: 8, eyeScale: 0.7, mouthY: 52, browY: 37 },
      eyes: 'lidded', mouth: 'flat',
      earTop: 30,
      idle: ['doze', 'chew', 'blinkslow', 'sigh'],
      lines: ['it is fine.', 'mm.', 'no notes.', 'the orange is not required but it is nice.'],
      front(B) {
        for (const d of [-1, 1]) earCircle(B, HX + d * 13, HY - 11, 4, true);
      },
      head(B) {
        for (const d of [-1, 1]) earCircle(B, HX + d * 13, HY - 11, 4, true);
        P.rrect(B, HX - 15, HY - 10, 30, 21, 6, S.BASE);
        P.ell(B, HX, HY + 8, 11, 4, S.BASE);                                     // blunt muzzle
        P.ell(B, HX, HY + 9, 8, 3, S.BELLY);
        P.ell(B, HX, HY - 5, 10, 3, S.LIGHT);
        for (const d of [-1, 1]) P.ell(B, HX + d * 10, HY + 4, 4, 3, S.SHADE);   // cheek hollows
      },
      headDetail(B) {
        P.rect(B, HX - 3, HY + 7, 6, 2, S.INK);                                  // big flat nose
        P.set(B, HX - 4, HY + 8, S.INK); P.set(B, HX + 4, HY + 8, S.INK);
      },
      body(B) { torso(B, 18, 14, 11, 9); feet(B, 10, 6); },
      back() { },
      arm: 'nub',
    },

    /* ------------------------------------------------ PENGUIN ----- */
    penguin: {
      id: 'penguin', name: 'Pengu', kind: 'Rockhopper', pal: 'inkwell', rarity: 'rare',
      blurb: 'Files your keystrokes in alphabetical order. Disapproves of the letter Q.',
      perk: { id: 'precision', name: 'Precision', text: 'Sustained accuracy above 97% grants a flat ×1.5.' },
      face: { eyeY: 43, eyeGap: 5, eyeScale: 0.85, mouthY: 48, browY: 36 },
      eyes: 'dot', mouth: 'beak',
      earTop: 28,
      idle: ['bow', 'shuffle', 'blinkslow', 'flapflap'],
      lines: ['noted.', 'acceptable.', '*adjusts nonexistent tie*', 'that comma was load-bearing.'],
      front(B) {
        for (const d of [-1, 1]) {
          P.tri(B, HX + d * 7, HY - 10, HX + d * 11, HY - 4, HX + d * 19, HY - 13, S.ACCENT);
          P.tri(B, HX + d * 8, HY - 12, HX + d * 12, HY - 7, HX + d * 16, HY - 19, S.ACCENT);
        }
      },
      head(B) {
        P.ell(B, HX, HY, 14, 13, S.BASE);
        P.ell(B, HX, HY + 3, 10, 9, S.BELLY);                                     // face patch
        for (const d of [-1, 1]) {                                                // rockhopper crest
          P.tri(B, HX + d * 7, HY - 10, HX + d * 11, HY - 4, HX + d * 19, HY - 13, S.ACCENT);
          P.tri(B, HX + d * 8, HY - 12, HX + d * 12, HY - 7, HX + d * 16, HY - 19, S.ACCENT);
        }
        P.ell(B, HX, HY - 7, 8, 4, S.LIGHT);
      },
      headDetail(B) {
        for (const d of [-1, 1]) P.line(B, HX + d * 3, HY - 6, HX + d * 8, HY - 7, S.BELLY, 1);
      },
      body(B) { torso(B, 15, 14, 11, 11); feet(B, 8, 6, S.ACCENT); },
      back() { },
      arm: 'flipper',
    },

    /* ------------------------------------------------ RED PANDA --- */
    redpanda: {
      id: 'redpanda', name: 'Kiko', kind: 'Red Panda', pal: 'ginger', rarity: 'epic',
      blurb: 'Definitely stole something. You will not find out what until later.',
      perk: { id: 'sticky_paws', name: 'Sticky Paws', text: '3% chance for any keystroke to pay double.' },
      face: { eyeY: 45, eyeGap: 7, eyeScale: 1.1, mouthY: 52, browY: 38 },
      eyes: 'round', mouth: 'w',
      earTop: 28,
      idle: ['peek', 'earflick', 'stashsomething', 'stretchbig'],
      lines: ['i didn’t take it.', '*innocent*', 'you can have it back later', 'heehee'],
      front(B) {
        for (const d of [-1, 1]) {
          P.ell(B, HX + d * 12, HY - 11, 7, 6, S.BASE);
          P.ell(B, HX + d * 12, HY - 10, 4, 4, S.BELLY);
        }
      },
      head(B) {
        for (const d of [-1, 1]) {
          P.ell(B, HX + d * 12, HY - 11, 7, 6, S.BASE);
          P.ell(B, HX + d * 12, HY - 10, 4, 4, S.BELLY);
        }
        P.ell(B, HX, HY, 15, 12, S.BASE);
        for (const d of [-1, 1]) P.ell(B, HX + d * 7, HY + 1, 7, 6, S.BELLY);    // eye patches
        P.ell(B, HX, HY + 8, 8, 4, S.BELLY);
        P.ell(B, HX, HY - 6, 9, 4, S.LIGHT);
      },
      headDetail(B) {
        for (const d of [-1, 1]) {                                               // tear stripes
          P.line(B, HX + d * 7, HY + 4, HX + d * 8, HY + 10, S.SHADE, 1);
        }
        P.ell(B, HX, HY + 5, 2, 1, S.INK);
      },
      body(B) { torso(B, 16, 14, 10, 9); feet(B, 9, 5, S.DEEP); },
      back(B, sway) {
        const pts = [];
        for (let i = 0; i <= 5; i++) {
          const t = i / 5;
          const x = BX + 14 + t * 14 + sway * t * 2;
          const y = BY + 4 - t * 20 + Math.round(Math.sin(t * 3) * 2);
          pts.push([x, y]);
        }
        for (let i = 0; i < pts.length; i++) {
          P.ell(B, pts[i][0], pts[i][1], 6 - i * 0.4, 6 - i * 0.4, i % 2 ? S.DEEP : S.BASE);
        }
      },
      arm: 'paw',
    },
  };

  // ---- rig assembly -------------------------------------------------

  /** Build the three finished layers for a species. Cached by the renderer. */
  /**
   * Attachment sockets, measured from the sprite that was actually drawn.
   *
   * Accessories used to be positioned from module constants tuned against
   * Momo's head, so anything with a different skull wore them badly — Pip's
   * head sits lower and wider, so hats floated. Ten hand-tuned rigs would go
   * stale the moment a head changed, so we read the geometry back out of the
   * finished buffer instead.
   *
   * Two buffers go in, because the two questions want different silhouettes.
   * `skull` is the head with the front-layer parts removed, and answers "how
   * high does a hat sit" — otherwise a hat balances on an ear tip. `full` is
   * everything, and answers "how wide is the head here" — subtracting the ears
   * also punches holes in the skull where the two overlap, which read as a head
   * a third of its real width.
   */
  function sockets(skull, full, sp, eyesOccluded) {
    const rowsOf = buf => {
      const rows = [];
      for (let y = 0; y < buf.h; y++) {
        let min = -1, max = -1;
        for (let x = 0; x < buf.w; x++) {
          if (buf.d[y * buf.w + x] !== 0) { if (min < 0) min = x; max = x; }
        }
        rows[y] = min < 0 ? null : { min: min, max: max, w: max - min + 1, cx: (min + max) / 2 };
      }
      return rows;
    };
    const head = skull;
    const rows = rowsOf(skull);
    const fullRows = rowsOf(full);
    let widest = 0, widestY = 0, firstY = -1, lastY = 0;
    for (let y = 0; y < rows.length; y++) {
      if (!rows[y]) continue;
      if (firstY < 0) firstY = y;
      lastY = y;
      if (rows[y].w > widest) { widest = rows[y].w; widestY = y; }
    }
    if (firstY < 0) return fallbackSockets(sp);

    /* Finding the crown by watching the silhouette narrow does not work here:
       cat and shiba ears sit at the *outer edge* of the skull, so the outline
       never narrows and the walk-up runs all the way to the ear tips.

       Every one of the ten does leave the dead-centre columns clear above the
       skull though — ears, horns, tufts and crests are all mounted off-centre,
       and even the frog's eye domes leave a gap between them. So the topmost
       pixel in a narrow central band is the crown, reliably. */
    const cx = HX;
    /* Test real pixels, not the row's bounding span: a row containing two ears
       reports min..max stretching right across the empty gap between them, so
       span arithmetic says "the centre is covered" when it plainly is not. */
    const solidIn = (y, x0, x1) => {
      if (y < 0 || y >= head.h) return false;
      const lo = Math.max(0, x0 | 0), hi = Math.min(head.w - 1, x1 | 0);
      for (let x = lo; x <= hi; x++) if (head.d[y * head.w + x] !== 0) return true;
      return false;
    };

    /* Crown = the highest point of the head across the width a hat covers, not
       the highest point at dead centre. Pip's eye bulges are the top of his
       head but they straddle the centre line rather than crossing it, so a
       centre-column reading came back level with his eyes and put every hat
       across his face. Ears are already out of this buffer, so they cannot
       lift the reading the way they would on the full silhouette. */
    let crownY = firstY;
    for (let y = firstY; y <= lastY; y++) {
      if (solidIn(y, cx - HAT_HALF, cx + HAT_HALF)) { crownY = y; break; }
    }

    /* Half-width of the whole head at a given row. A hat band needs the width
       where the band actually sits, which is not the widest row — the frog's
       skull keeps widening well below its crown. Measured on the full
       silhouette: a band should clear the ears, not thread between them. */
    const rxAt = y => {
      const r = fullRows[Math.round(y)];
      return r ? Math.round(Math.max(r.cx - r.min, r.max - r.cx)) : 0;
    };
    /** Topmost solid row within a column range, so a brim can follow the head. */
    const topAt = (x0, x1) => {
      for (let y = firstY; y <= lastY; y++) if (solidIn(y, x0, x1)) return y;
      return crownY;
    };

    return {
      cx: cx,
      crownY: crownY,                       // top of the skull, ignoring ears
      topY: firstY,                         // topmost pixel, ears included
      chinY: lastY,
      rx: rxAt(crownY + 6),                 // width where a hat band sits
      maxRx: Math.round(widest / 2),
      earUp: Math.max(0, crownY - firstY),  // how far ears rise above the crown
      rxAt: rxAt, topAt: topAt,
      browY: (sp.face && sp.face.browY) !== undefined ? sp.face.browY : crownY + 8,
      eyeY: (sp.face && sp.face.eyeY) !== undefined ? sp.face.eyeY : crownY + 12,
      eyeGap: (sp.face && sp.face.eyeGap) !== undefined ? sp.face.eyeGap : 7,
      // Measured, not assumed: true only when the front layer actually covers
      // this species' eyes, which is Pip's bulges and nobody else's ears.
      eyesOccluded: !!eyesOccluded,
      neckY: lastY - 2,
    };
  }

  function fallbackSockets(sp) {
    return {
      cx: HX, crownY: HY - 12, topY: HY - 18, chinY: HY + 12,
      rx: 14, maxRx: 15, earUp: 6,
      rxAt: () => 14, topAt: () => HY - 12,
      browY: (sp.face && sp.face.browY) || HY - 6,
      eyeY: (sp.face && sp.face.eyeY) || HY + 1,
      neckY: HY + 10,
    };
  }

  function build(sp) {
    const head = P.Buf(PW, PH), body = P.Buf(PW, PH);
    const backs = [];

    sp.head(head);
    P.outline(head);
    P.shade(head, P.FUR_SHADE);
    if (sp.headDetail) sp.headDetail(head);

    sp.body(body);
    P.outline(body);
    P.shade(body, P.FUR_SHADE);
    if (sp.bodyDetail) sp.bodyDetail(body);

    for (let f = 0; f < 5; f++) {
      const b = P.Buf(PW, PH);
      const sway = [-2, -1, 0, 1, 2][f];
      if (sp.back) sp.back(b, sway);
      P.outline(b);
      P.shade(b, P.FUR_SHADE);
      backs.push(b);
    }

    const arm = P.sprite(ARMS[sp.arm] || ARMS.paw, sp.id + ':arm');

    /* The bits that sit in front of headwear — ears, horns, tufts, the frog's
       eye bulges. `front()` only describes a *region*; the pixels are copied
       out of the finished head, so with nothing equipped this repaints exactly
       what is already there and the creature is unchanged. With a hat on, it
       gets painted after the hat, so the hat rests on the skull and the ears
       come through it. */
    let frontBuf = null, skull = head, eyesOccluded = false, frontMask = null;
    if (sp.front) {
      const stencil = P.Buf(PW, PH);
      sp.front(stencil);
      let mask = dilate(stencil);
      // a species can cut regions back out — see the frog's eyes
      if (sp.frontHole) {
        const hole = P.Buf(PW, PH);
        sp.frontHole(hole);
        mask = subtract(mask, hole);
      }
      /* Whether it counts as the *top* of the head is a separate question from
         whether it paints in front, and the two answers differ. Ears and horns
         are things a hat goes over, so they come out of the silhouette when
         deciding where the hat sits — otherwise it balances on an ear tip. Pip's
         eye bulges are the opposite: they are the top of his head and a hat
         rests on them. Subtracting them put his hats down at skull level, which
         on a frog is eye level. */
      if (!sp.frontIsHeadTop) skull = subtract(head, mask);

      /* And whether the overlay covers the eyes is a third question, answered by
         looking rather than assuming: Pip's bulges carry his eyes, Momo's ears
         are nowhere near hers. It decides whether a hat needs holding off the
         eye line, since one painted over cannot cover them anyway. */
      eyesOccluded = maskOverEyes(mask, sp);
      frontMask = mask;
    }

    // sockets are measured on the skull alone, so a hat lands on the head
    // itself rather than balancing on an ear tip
    const sk = sockets(skull, head, sp, eyesOccluded);

    if (frontMask) {
      /* Only the part above the brim line gets painted over headwear.
         Putting the whole ear in front let Momo's, Tofu's and Kiko's ears eat
         most of the hat — Tofu's beanie came out a nub between two big ears.
         A real hat covers the base of an ear and lets the tip through, which is
         both what it should look like and what leaves the hat visible.
         Pip is exempt: his bulges are the head, and clipping them would put the
         hat back in his eyes. */
      const paintMask = sp.frontIsHeadTop ? frontMask : clipBelow(frontMask, sk.crownY + 4);
      frontBuf = maskCopy(head, paintMask);
    }

    return {
      head: head, body: body, backs: backs, arm: arm,
      front: frontBuf, sk: sk,
    };
  }

  /** Drop everything at or below `y` from a stencil. */
  function clipBelow(A, y) {
    const B = P.Buf(A.w, A.h);
    for (let row = 0; row < Math.min(y, A.h); row++) {
      B.d.set(A.d.subarray(row * A.w, (row + 1) * A.w), row * A.w);
    }
    return B;
  }

  /**
   * Does this front-layer region actually cover the eyes?
   *
   * Needs to be most of them, not a stray pixel: Nori's gills clip the outer
   * corner of her eye box without hiding anything, and treating that as
   * "covered" would have exempted her from the rule that keeps hats off eyes —
   * which is the exact species whose hat was covering them.
   */
  function maskOverEyes(mask, sp) {
    const gap = (sp.face && sp.face.eyeGap) || 7;
    const ey = (sp.face && sp.face.eyeY) || HY;
    let n = 0;
    for (const d of [-1, 1]) {
      const cx = HX + d * gap;
      for (let y = ey - 3; y <= ey + 3; y++) {
        for (let x = cx - 3; x <= cx + 3; x++) {
          if (x < 0 || y < 0 || x >= mask.w || y >= mask.h) continue;
          if (mask.d[y * mask.w + x] !== 0) n++;
        }
      }
    }
    return n >= 40;                       // of 98 cells across the two eyes
  }

  /** Grow a stencil by one pixel, to take in the outline the head grew around it. */
  function dilate(A) {
    const B = P.Buf(A.w, A.h);
    for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
      if (A.d[y * A.w + x] === 0) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < A.w && ny < A.h) B.d[ny * A.w + nx] = 1;
      }
    }
    return B;
  }
  /** The finished pixels of `src` that fall inside `mask`. */
  function maskCopy(src, mask) {
    const B = P.Buf(src.w, src.h);
    for (let i = 0; i < src.d.length; i++) if (mask.d[i] !== 0) B.d[i] = src.d[i];
    return B;
  }
  /** The finished pixels of `src` that fall outside `mask`. */
  function subtract(src, mask) {
    const B = P.Buf(src.w, src.h);
    for (let i = 0; i < src.d.length; i++) if (mask.d[i] === 0) B.d[i] = src.d[i];
    return B;
  }

  const ORDER = ['cat', 'frog', 'owl', 'axolotl', 'shiba', 'bunny', 'dragon', 'capybara', 'penguin', 'redpanda'];

  TB.species = {
    SPECIES: SPECIES, ORDER: ORDER, build: build, ARMS: ARMS,
    PW: PW, PH: PH, HX: HX, HY: HY, BX: BX, BY: BY, DESK: DESK,
  };
})(window.TB = window.TB || {});
