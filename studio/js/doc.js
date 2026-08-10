/* =============================================================
   doc.js — the thing a friend is, while you are making it
   -------------------------------------------------------------
   A companion in the game is a species *definition*: functions that
   draw a flat silhouette, plus the metrics the face and accessory
   systems hang off. The studio can't ask you to write functions, so
   a document holds the same information as editable layers.

   Layers store palette SLOTS, not colours — the same Int8Array the
   rest of the art pipeline uses. That is what lets a friend you drew
   inherit all thirty colourways, the automatic outline and shading,
   and the accessory fitting, without doing anything extra.

   Draw flat. `P.outline()` and `P.shade()` run afterwards and add
   the outline and the rim-light; art that is pre-shaded gets shaded
   twice and comes out muddy.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px, S = P.S, SP = TB.species;
  const PW = SP.PW, PH = SP.PH;

  /* Order matters: it is the order they are composited, and the order the
     editor tabs sit in. The two `*Detail` layers are applied AFTER the outline
     and shading passes — that is what they are for. Whiskers, nostrils and tear
     stripes are drawn on top of finished fur, not shaded along with it. */
  const LAYERS = ['back', 'body', 'bodyDetail', 'head', 'headDetail', 'front'];

  const LAYER_HELP = {
    back: 'Tail, wings — behind the body, swayed automatically.',
    body: 'The seated torso. Flat colour; shading is added.',
    bodyDetail: 'Marks drawn on top of the finished body, after shading.',
    head: 'The head. Sockets and accessory placement are measured off this.',
    headDetail: 'Whiskers, nostrils, stripes — on top of the finished head.',
    front: 'Ears, horns, tufts. Painted again over headwear so hats sit under them.',
  };

  /* Slots worth putting in front of a person drawing. The shading ramp
     (LIGHT/SHADE/DEEP) is deliberately absent — those are what the shade pass
     produces, and hand-placing them fights it. */
  const PAINTS = [
    { slot: S.EMPTY, key: '.', name: 'Erase' },
    { slot: S.BASE, key: '2', name: 'Fur / skin' },
    { slot: S.BELLY, key: 'b', name: 'Belly, muzzle' },
    { slot: S.INNER, key: 'i', name: 'Ear inside, pads' },
    { slot: S.ACCENT, key: 'a', name: 'Beak, horn, claw' },
    { slot: S.INK, key: 'e', name: 'Ink (nose, lines)' },
    { slot: S.WHITE, key: 'w', name: 'White' },
    { slot: S.BLUSH, key: 'c', name: 'Blush' },
    { slot: S.LIGHT, key: '1', name: 'Highlight (manual)' },
    { slot: S.SHADE, key: '3', name: 'Shadow (manual)' },
    { slot: S.OUTLINE, key: 'o', name: 'Outline (manual)' },
  ];

  function blank() {
    const layers = {};
    for (const k of LAYERS) layers[k] = P.Buf(PW, PH);
    return {
      v: 1,
      id: 'newfriend',
      name: 'New Friend',
      kind: 'Unknown',
      blurb: 'You made this one.',
      pal: 'ginger',
      arm: 'paw',
      eyes: 'round',
      mouth: 'w',
      earTop: 30,
      face: { eyeY: 45, eyeGap: 7, eyeScale: 1, mouthY: 52, browY: 38 },
      frontIsHeadTop: false,
      idle: ['blinkslow', 'lookaround'],
      lines: ['hi.', '...', 'oh!'],
      perkText: 'A friend of your own making.',
      layers: layers,
    };
  }

  // ---- layer helpers -------------------------------------------------
  function stamp(dst, src, dx) {
    dx = dx | 0;
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const v = src.d[y * src.w + x];
        if (v !== 0) P.set(dst, x + dx, y, v);
      }
    }
  }
  function isEmpty(buf) {
    for (let i = 0; i < buf.d.length; i++) if (buf.d[i] !== 0) return false;
    return true;
  }
  function clone(buf) {
    const b = P.Buf(buf.w, buf.h);
    b.d.set(buf.d);
    return b;
  }

  /**
   * Turn a document into something `TB.species.build()` accepts.
   *
   * The game's own species draw themselves with the shape DSL; these draw
   * themselves by stamping the layer you painted. Everything downstream —
   * outline, shading, palettes, sockets, hat fitting — is identical either way,
   * which is the whole reason the art pipeline works on slots.
   */
  function toSpecies(doc) {
    const L = doc.layers;
    const sp = {
      id: doc.id,
      name: doc.name,
      kind: doc.kind,
      blurb: doc.blurb,
      pal: doc.pal,
      rarity: 'custom',
      custom: true,
      perk: { id: 'homemade', name: 'Homemade', text: doc.perkText || 'A friend of your own making.' },
      face: Object.assign({}, doc.face),
      eyes: doc.eyes,
      mouth: doc.mouth,
      earTop: doc.earTop,
      idle: (doc.idle && doc.idle.length) ? doc.idle.slice() : ['blinkslow'],
      lines: (doc.lines && doc.lines.length) ? doc.lines.slice() : ['...'],
      arm: doc.arm,
      head(B) { stamp(B, L.head, 0); },
      body(B) { stamp(B, L.body, 0); },
      // one painted tail, swayed by the frame offset the rig already asks for
      back(B, sway) { if (!isEmpty(L.back)) stamp(B, L.back, sway); },
    };
    // these run after outline+shade, so they stay crisp on top of the fur
    if (!isEmpty(L.headDetail)) sp.headDetail = function (B) { stamp(B, L.headDetail, 0); };
    if (!isEmpty(L.bodyDetail)) sp.bodyDetail = function (B) { stamp(B, L.bodyDetail, 0); };
    if (!isEmpty(L.front)) {
      sp.front = function (B) { stamp(B, L.front, 0); };
      sp.frontIsHeadTop = !!doc.frontIsHeadTop;
    }
    return sp;
  }

  /**
   * Start from one of the ten instead of a blank grid.
   *
   * Deliberately runs the species' own draw functions into a bare buffer and
   * stops there — before outline and shade. Exporting the *finished* sprite
   * would hand back art with the rim-light already burned into it, and the
   * pipeline would shade it a second time.
   */
  function fromSpecies(id) {
    const src = SP.SPECIES[id];
    if (!src) return null;
    const doc = blank();
    doc.id = id + 'copy';
    doc.name = src.name + ' (copy)';
    doc.kind = src.kind;
    doc.blurb = src.blurb;
    doc.pal = src.pal;
    doc.arm = src.arm;
    doc.eyes = src.eyes;
    doc.mouth = src.mouth;
    doc.earTop = src.earTop;
    doc.face = Object.assign({}, src.face);
    doc.idle = src.idle.slice();
    doc.lines = src.lines.slice();
    doc.frontIsHeadTop = !!src.frontIsHeadTop;

    src.head(doc.layers.head);
    src.body(doc.layers.body);
    if (src.headDetail) src.headDetail(doc.layers.headDetail);
    if (src.bodyDetail) src.bodyDetail(doc.layers.bodyDetail);
    if (src.back) src.back(doc.layers.back, 0);
    if (src.front) src.front(doc.layers.front);
    return doc;
  }

  // ---- serialisation --------------------------------------------------
  /* Layers travel as charmaps — the same format `P.sprite()` already parses
     for the arms and every face. It is diffable, pasteable into source, and
     legible in a text editor, which a base64 blob is not. */
  function encode(doc) {
    const out = {};
    for (const k in doc) if (k !== 'layers') out[k] = doc[k];
    out.layers = {};
    for (const k of LAYERS) out.layers[k] = P.toAscii(doc.layers[k]);
    return out;
  }
  function decode(obj) {
    const doc = blank();
    for (const k in obj) if (k !== 'layers') doc[k] = obj[k];
    doc.layers = {};
    for (const k of LAYERS) {
      const buf = P.Buf(PW, PH);
      const txt = obj.layers && obj.layers[k];
      if (txt) {
        const sp = P.sprite(txt, k);
        for (let y = 0; y < Math.min(sp.h, PH); y++) {
          for (let x = 0; x < Math.min(sp.w, PW); x++) buf.d[y * PW + x] = sp.d[y * sp.w + x];
        }
      }
      doc.layers[k] = buf;
    }
    return doc;
  }

  /** Trim a charmap to its content, so pasted source is not 80 columns of dots. */
  function cropped(buf) {
    let x0 = buf.w, y0 = buf.h, x1 = -1, y1 = -1;
    for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
      if (buf.d[y * buf.w + x] === 0) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) return null;
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, text: P.toAscii(buf, x0, y0, x1 - x0 + 1, y1 - y0 + 1) };
  }

  /** A species entry you can paste straight into species.js. */
  function toSource(doc) {
    const lines = [];
    const q = s => "'" + String(s).replace(/'/g, "\\'") + "'";
    lines.push('    ' + doc.id + ': {');
    lines.push('      id: ' + q(doc.id) + ', name: ' + q(doc.name) + ', kind: ' + q(doc.kind) +
      ', pal: ' + q(doc.pal) + ", rarity: 'epic',");
    lines.push('      blurb: ' + q(doc.blurb) + ',');
    lines.push('      perk: { id: ' + q(doc.id + '_perk') + ', name: ' + q('Homemade') + ', text: ' + q(doc.perkText || '') + ' },');
    lines.push('      face: { eyeY: ' + doc.face.eyeY + ', eyeGap: ' + doc.face.eyeGap +
      ', eyeScale: ' + doc.face.eyeScale + ', mouthY: ' + doc.face.mouthY + ', browY: ' + doc.face.browY + ' },');
    lines.push('      eyes: ' + q(doc.eyes) + ', mouth: ' + q(doc.mouth) + ',');
    lines.push('      earTop: ' + doc.earTop + ',');
    lines.push('      idle: [' + doc.idle.map(q).join(', ') + '],');
    lines.push('      lines: [' + doc.lines.map(q).join(', ') + '],');
    for (const k of ['front', 'head', 'headDetail', 'body', 'bodyDetail', 'back']) {
      const c = cropped(doc.layers[k]);
      if (!c) continue;
      const arg = k === 'back' ? 'B, sway' : 'B';
      const dx = k === 'back' ? '(' + c.x + ') + sway' : '(' + c.x + ')';
      lines.push('      ' + k + '(' + arg + ') {');
      lines.push('        P.blit(B, P.sprite(`');
      lines.push(c.text);
      lines.push('`, ' + q(doc.id + ':' + k) + '), ' + dx + ', ' + c.y + ');');
      lines.push('      },');
    }
    if (doc.frontIsHeadTop) lines.push('      frontIsHeadTop: true,');
    lines.push('      arm: ' + q(doc.arm) + ',');
    lines.push('    },');
    return lines.join('\n');
  }

  TB.doc = {
    LAYERS: LAYERS, LAYER_HELP: LAYER_HELP, PAINTS: PAINTS,
    blank: blank, clone: clone, isEmpty: isEmpty, stamp: stamp,
    toSpecies: toSpecies, fromSpecies: fromSpecies,
    encode: encode, decode: decode, toSource: toSource, cropped: cropped,
  };
})(window.TB = window.TB || {});
