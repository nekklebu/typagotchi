/* =============================================================
   faces.js — hand-drawn eyes, brows and mouths
   -------------------------------------------------------------
   Faces are authored pixel-by-pixel rather than generated: this is
   where all the readability lives, and a procedural eye never looks
   as alive as one that was placed on purpose.

   Every sprite carries an anchor (ax, ay) — the pixel that lands on
   the species' eye/mouth anchor point — so any face part composes
   onto any species.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px;

  function F(str, ax, ay, name) {
    const sp = P.sprite(str, name);
    sp.ax = ax; sp.ay = ay;
    return sp;
  }

  /* ---------------------------------------------------------------
     EYES — species base styles (the "open, neutral" look)
     e = ink, w = white glint, a = accent (iris), i = inner/pink
     --------------------------------------------------------------- */
  const EYES = {
    // classic big shiny bean — cat, bunny, red panda
    round: F(`
.eee.
ewwee
ewwee
eeeee
eeeee
.eee.`, 2, 3, 'eye:round'),

    round_b: F(`
..eee..
.ewwee.
.ewwee.
eeeeeee
eeeeeee
.eeeee.
..eee..`, 3, 3, 'eye:round_b'),

    round_s: F(`
.ee.
ewwe
eeee
.ee.`, 1, 2, 'eye:round_s'),

    // frog — full white dome with a big pupil riding it
    bulge: F(`
..www..
.wwwww.
wweeeww
wweeeww
.weeew.
..www..`, 3, 3, 'eye:bulge'),

    // owl — amber ring, huge pupil, unblinking
    owl: F(`
..aaa..
.aaaaa.
aaeeeaa
aaeeeaa
.aeeea.
..aaa..`, 3, 3, 'eye:owl'),

    // axolotl — tiny content bead
    bead: F(`
ee
ee`, 0, 0, 'eye:bead'),

    // dragon — angular with a slit
    sharp: F(`
eeeee
aaeaa
aaeaa
.aea.`, 2, 1, 'eye:sharp'),

    // capybara — permanently half-lidded
    lidded: F(`
eeeee
ewwee
eeeee`, 2, 1, 'eye:lidded'),

    // penguin — small precise dot
    dot: F(`
.ee.
ewee
eeee
.ee.`, 1, 1, 'eye:dot'),
  };

  /* ---------------------------------------------------------------
     EYES — shared expression overrides (replace the base entirely)
     --------------------------------------------------------------- */
  const EYE_EXPR = {
    blink: F(`
.eee.
e...e`, 2, 0, 'eye:blink'),

    happy: F(`
..e..
.e.e.
e...e`, 2, 2, 'eye:happy'),

    squint: F(`
eeeee
.....`, 2, 0, 'eye:squint'),

    sleepy: F(`
eeeee
ewwee
.eee.`, 2, 1, 'eye:sleepy'),

    wide: F(`
..eee..
.ewwee.
eewweee
eeeeeee
eeeeeee
eeeeeee
.eeeee.
..eee..`, 3, 4, 'eye:wide'),

    heart: F(`
.ii.ii.
iiiiiii
iiiiiii
.iiiii.
..iii..
...i...`, 3, 3, 'eye:heart'),

    star: F(`
...a...
...a...
aaaaaaa
.aaaaa.
..aaa..
.aa.aa.
.a...a.`, 3, 3, 'eye:star'),

    dizzy: F(`
.eee.
e.e.e
e.eee
e....
.eee.`, 2, 2, 'eye:dizzy'),

    dead: F(`
e...e
.e.e.
..e..
.e.e.
e...e`, 2, 2, 'eye:dead'),

    money: F(`
.aaa.
aa.aa
.aaa.
aa.aa
.aaa.`, 2, 2, 'eye:money'),

    // fully round "surprised" — used on big multiplier pops
    shock: F(`
.eee.
ewwwe
eweee
eeeee
.eee.`, 2, 2, 'eye:shock'),
  };

  /* ---------------------------------------------------------------
     BROWS — overlays that sit above the eye anchor
     --------------------------------------------------------------- */
  const BROWS = {
    angry: F(`
ee...
.eee.`, 2, 1, 'brow:angry'),      // inner end low, outer high
    sad: F(`
.eee.
ee...`, 2, 1, 'brow:sad'),
    raised: F(`
.eee.
.....`, 2, 1, 'brow:raised'),
    focus: F(`
eeeee`, 2, 0, 'brow:focus'),
    worried: F(`
..ee.
.ee..`, 2, 1, 'brow:worried'),
  };

  /* ---------------------------------------------------------------
     MOUTHS — species base
     --------------------------------------------------------------- */
  const MOUTHS = {
    w: F(`
e...e
.e.e.
..e..`, 2, 0, 'mouth:w'),

    smile: F(`
e...e
.eee.`, 2, 0, 'mouth:smile'),

    flat: F(`
eeee`, 1, 0, 'mouth:flat'),

    bunny: F(`
..e..
e.e.e
.e.e.`, 2, 0, 'mouth:bunny'),

    wide: F(`
e.........e
.eeeeeeeee.`, 5, 0, 'mouth:wide'),

    tongue: F(`
ee...ee
.eeeee.
.iiiii.
.IiiiI.
..III..`, 3, 0, 'mouth:tongue'),

    fang: F(`
eeeeeee
w.....w
.......`, 3, 0, 'mouth:fang'),

    beak: F(`
.aaaaa.
aaaaaaa
.aAAAa.
..aaa..
...a...`, 3, 0, 'mouth:beak'),
  };

  /* ---------------------------------------------------------------
     MOUTHS — shared expressions
     --------------------------------------------------------------- */
  const MOUTH_EXPR = {
    // small "o" — the default typing mouth
    o: F(`
.ee.
eiie
eiie
.ee.`, 1, 0, 'mouth:o'),

    // big open — laughing / hyped
    open: F(`
eeeeeee
eiiiiie
eiiiiie
.eiIie.
..eee..`, 3, 0, 'mouth:open'),

    grin: F(`
eeeeeee
ewwwwwe
.eeeee.`, 3, 0, 'mouth:grin'),

    frown: F(`
.eee.
e...e`, 2, 0, 'mouth:frown'),

    wobble: F(`
.e.e.
e.e.e`, 2, 0, 'mouth:wobble'),

    cat: F(`
e...e
.e.e.
..e..`, 2, 0, 'mouth:cat'),

    // tiny tight line — focused
    tight: F(`
eee`, 1, 0, 'mouth:tight'),

    // chewing / munching
    chew: F(`
.eee.
eiiie
.eee.`, 2, 0, 'mouth:chew'),

    // beak open, for the bird species
    beakopen: F(`
.aaaaa.
aaaaaaa
.a...a.
.aAAAa.
..aaa..`, 3, 0, 'mouth:beakopen'),
  };

  /* ---------------------------------------------------------------
     Small face decorations
     --------------------------------------------------------------- */
  const DECOR = {
    blush: F(`
.ccc.
ccccc
.ccc.`, 2, 1, 'decor:blush'),

    sweat: F(`
.w.
www
.w.`, 1, 1, 'decor:sweat'),

    tear: F(`
.g.
ggg
ggg
.g.`, 1, 1, 'decor:tear'),
  };

  /** Which mouth set does this species use — beaked animals need beak forms. */
  function mouthFor(sp, expr) {
    const beaked = sp.mouth === 'beak';
    if (!expr) return MOUTHS[sp.mouth] || MOUTHS.smile;
    if (beaked) {
      if (expr === 'o' || expr === 'open' || expr === 'chew') return MOUTH_EXPR.beakopen;
      return MOUTHS.beak;
    }
    return MOUTH_EXPR[expr] || MOUTHS[sp.mouth] || MOUTHS.smile;
  }

  /** Base (unexpressive) eye for a species. */
  function eyeFor(sp) {
    if (EYES[sp.eyes]) return EYES[sp.eyes];
    const sc = sp.face.eyeScale;
    return sc >= 1.15 ? EYES.round_b : sc <= 0.8 ? EYES.round_s : EYES.round;
  }

  TB.faces = {
    EYES: EYES, EYE_EXPR: EYE_EXPR, BROWS: BROWS,
    MOUTHS: MOUTHS, MOUTH_EXPR: MOUTH_EXPR, DECOR: DECOR,
    mouthFor: mouthFor, eyeFor: eyeFor,
  };
})(window.TB = window.TB || {});
