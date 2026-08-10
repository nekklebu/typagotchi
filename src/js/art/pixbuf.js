/* =============================================================
   pixbuf.js — indexed pixel framebuffer, shape DSL, shading engine
   -------------------------------------------------------------
   Everything the companion is drawn from lives in an Int8Array of
   *palette slots*, not colours. Slots get resolved to hex at blit
   time, which is what makes palette swaps (and unlockable colour
   variants) free.
   ============================================================= */
(function (TB) {
  'use strict';

  // ---- slot table -------------------------------------------------
  const S = {
    EMPTY: 0,
    OUTLINE: 1,
    LIGHT: 2,   // fur / skin, lit
    BASE: 3,   // fur / skin, midtone
    SHADE: 4,   // fur / skin, shadowed
    DEEP: 5,   // fur / skin, occluded (under chin, between limbs)
    BELLY: 6,   // chest / muzzle patch
    BELLYS: 7,
    INNER: 8,   // ear interior, paw pads, tongue
    INNERD: 9,
    ACCENT: 10,  // beak, horn, claw, shell, scales
    ACCENTD: 11,
    INK: 12,  // eyes, mouth lines
    WHITE: 13,
    BLUSH: 14,
    CLOTH: 15,  // accessory primary
    CLOTHD: 16,
    CLOTH2: 17,  // accessory secondary
    CLOTH2D: 18,
    METAL: 19,
    METALD: 20,
    GLOW: 21,
    SHADOW: 22,  // translucent floor shadow
  };
  const NSLOT = 23;

  // authoring legend for hand-drawn charmaps
  const LEGEND = {
    '.': S.EMPTY, ' ': S.EMPTY,
    'o': S.OUTLINE,
    '1': S.LIGHT, '2': S.BASE, '3': S.SHADE, '4': S.DEEP,
    'b': S.BELLY, 'B': S.BELLYS,
    'i': S.INNER, 'I': S.INNERD,
    'a': S.ACCENT, 'A': S.ACCENTD,
    'e': S.INK, 'w': S.WHITE, 'c': S.BLUSH,
    'x': S.CLOTH, 'X': S.CLOTHD,
    'y': S.CLOTH2, 'Y': S.CLOTH2D,
    'm': S.METAL, 'M': S.METALD,
    'g': S.GLOW, 's': S.SHADOW,
  };
  const UNLEGEND = [];
  for (const k in LEGEND) if (UNLEGEND[LEGEND[k]] === undefined) UNLEGEND[LEGEND[k]] = k;
  UNLEGEND[S.EMPTY] = '.';

  // ---- buffer -----------------------------------------------------
  function Buf(w, h) {
    return { w: w, h: h, d: new Int8Array(w * h) };
  }
  function clear(B) { B.d.fill(0); }
  function get(B, x, y) {
    if (x < 0 || y < 0 || x >= B.w || y >= B.h) return -1;
    return B.d[y * B.w + x];
  }
  function set(B, x, y, s) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= B.w || y >= B.h) return;
    B.d[y * B.w + x] = s;
  }
  /** set only where currently empty (draw-behind) */
  function setBehind(B, x, y, s) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= B.w || y >= B.h) return;
    const i = y * B.w + x;
    if (B.d[i] === 0) B.d[i] = s;
  }

  // ---- primitives -------------------------------------------------
  function rect(B, x, y, w, h, s) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(B, x + i, y + j, s);
  }
  /** filled ellipse, integer-stable (no jitter between frames) */
  function ell(B, cx, cy, rx, ry, s) {
    cx = Math.round(cx); cy = Math.round(cy);
    if (rx < 0.5 || ry < 0.5) { set(B, cx, cy, s); return; }
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
      const t = 1 - (y * y) / (ry * ry);
      if (t < 0) continue;
      const w = Math.floor(rx * Math.sqrt(t) + 0.5);
      for (let x = -w; x <= w; x++) set(B, cx + x, cy + y, s);
    }
  }
  /** ellipse but clipped to a vertical span — for flat-bottomed heads etc. */
  function ellClip(B, cx, cy, rx, ry, s, y0, y1) {
    cx = Math.round(cx); cy = Math.round(cy);
    for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
      const yy = cy + y;
      if (yy < y0 || yy > y1) continue;
      const t = 1 - (y * y) / (ry * ry);
      if (t < 0) continue;
      const w = Math.floor(rx * Math.sqrt(t) + 0.5);
      for (let x = -w; x <= w; x++) set(B, cx + x, yy, s);
    }
  }
  /** rounded rect with pixel-art corner nibbles */
  function rrect(B, x, y, w, h, r, s) {
    for (let j = 0; j < h; j++) {
      let inset = 0;
      const fromTop = j, fromBot = h - 1 - j;
      const edge = Math.min(fromTop, fromBot);
      if (edge < r) inset = r - edge - (edge === r - 1 ? 0 : (r - 1 - edge) > 0 ? 0 : 0);
      if (edge < r) inset = Math.round(r - Math.sqrt(Math.max(0, r * r - (r - 1 - edge) * (r - 1 - edge))));
      for (let i = inset; i < w - inset; i++) set(B, x + i, y + j, s);
    }
  }
  function tri(B, x0, y0, x1, y1, x2, y2, s) {
    const minY = Math.floor(Math.min(y0, y1, y2)), maxY = Math.ceil(Math.max(y0, y1, y2));
    const E = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
    for (let y = minY; y <= maxY; y++) {
      const xs = [];
      for (const e of E) {
        const ax = e[0], ay = e[1], bx = e[2], by = e[3];
        if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + (y - ay) / (by - ay) * (bx - ax));
      }
      if (xs.length > 1) {
        xs.sort((a, b) => a - b);
        for (let x = Math.round(xs[0]); x <= Math.round(xs[xs.length - 1]); x++) set(B, x, y, s);
      }
    }
  }
  /** thick bresenham line */
  function line(B, x0, y0, x1, y1, s, th) {
    th = th || 1;
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (; ;) {
      if (th <= 1) set(B, x0, y0, s);
      else ell(B, x0, y0, (th - 1) / 2, (th - 1) / 2, s);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
  }
  /** quadratic bezier, used for tails / floppy ears / whiskers */
  function curve(B, x0, y0, cx, cy, x1, y1, s, th) {
    let px = x0, py = y0;
    const n = Math.max(6, Math.round((Math.abs(x1 - x0) + Math.abs(y1 - y0)) * 1.2));
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
      const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
      line(B, px, py, x, y, s, th || 1);
      px = x; py = y;
    }
  }
  /** tapering tail: thickness shrinks along a bezier */
  function taper(B, x0, y0, cx, cy, x1, y1, t0, t1, s) {
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
      const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
      const r = (t0 + (t1 - t0) * t) / 2;
      ell(B, x, y, r, r, s);
    }
  }

  // ---- shading engine ---------------------------------------------
  /* The species files draw a flat silhouette in BASE. These passes then
     turn it into shaded pixel art automatically, so every creature reads
     as part of the same set. Light comes from the upper-left. */

  /** trace a 1px outline around everything non-empty (8-way corners included) */
  function outline(B, slot) {
    slot = slot === undefined ? S.OUTLINE : slot;
    const snap = Int8Array.from(B.d), w = B.w, h = B.h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (snap[y * w + x] !== 0) continue;
      let hit = false;
      for (let k = 0; k < 4 && !hit; k++) {
        const nx = x + [1, -1, 0, 0][k], ny = y + [0, 0, 1, -1][k];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (snap[ny * w + nx] !== 0 && snap[ny * w + nx] !== slot) hit = true;
      }
      if (hit) B.d[y * w + x] = slot;
    }
  }

  /** Is this pixel part of the creature's body (not outline / not empty)? */
  function solid(snap, w, h, x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const v = snap[y * w + x];
    return v !== S.EMPTY && v !== S.OUTLINE;
  }

  /**
   * Apply rim-light + core-shadow to a set of "shadeable" slots.
   * map: {fromSlot: [litSlot, shadedSlot, deepSlot]}
   */
  function shade(B, map) {
    const snap = Int8Array.from(B.d), w = B.w, h = B.h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = snap[y * w + x];
      const m = map[v];
      if (!m) continue;
      // distance to the silhouette edge in the light direction (up-left)
      const upLeftOpen = !solid(snap, w, h, x - 1, y - 1);
      const upOpen = !solid(snap, w, h, x, y - 1);
      const leftOpen = !solid(snap, w, h, x - 1, y);
      const downOpen = !solid(snap, w, h, x, y + 1);
      const rightOpen = !solid(snap, w, h, x + 1, y);
      const dnRightOpen = !solid(snap, w, h, x + 1, y + 1);
      // second ring, so the light band is 2px on big curves
      const up2 = !solid(snap, w, h, x, y - 2);
      const left2 = !solid(snap, w, h, x - 2, y);
      const dn2 = !solid(snap, w, h, x, y + 2);
      const rt2 = !solid(snap, w, h, x + 2, y);

      if (upOpen || leftOpen || upLeftOpen) B.d[y * w + x] = m[0];
      else if (up2 || left2) B.d[y * w + x] = m[0];
      else if (downOpen || rightOpen || dnRightOpen) B.d[y * w + x] = m[2] !== undefined ? m[2] : m[1];
      else if (dn2 || rt2) B.d[y * w + x] = m[1];
    }
  }

  const FUR_SHADE = {};
  FUR_SHADE[S.BASE] = [S.LIGHT, S.SHADE, S.DEEP];
  FUR_SHADE[S.BELLY] = [S.BELLY, S.BELLYS, S.BELLYS];
  FUR_SHADE[S.ACCENT] = [S.ACCENT, S.ACCENTD, S.ACCENTD];
  FUR_SHADE[S.INNER] = [S.INNER, S.INNERD, S.INNERD];
  FUR_SHADE[S.CLOTH] = [S.CLOTH, S.CLOTHD, S.CLOTHD];
  FUR_SHADE[S.CLOTH2] = [S.CLOTH2, S.CLOTH2D, S.CLOTH2D];
  FUR_SHADE[S.METAL] = [S.WHITE, S.METAL, S.METALD];

  /** contact shadow where a foreground part sits on the body */
  function occlude(B, x, y, w, h) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const v = get(B, x + i, y + j);
      if (v === S.BASE || v === S.LIGHT) set(B, x + i, y + j, S.SHADE);
      else if (v === S.SHADE) set(B, x + i, y + j, S.DEEP);
      else if (v === S.BELLY) set(B, x + i, y + j, S.BELLYS);
    }
  }

  /** ordered dithering between two slots inside a region — used for gradients */
  function dither(B, x, y, w, h, from, to, amount) {
    const M = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (get(B, x + i, y + j) !== from) continue;
      if (M[(y + j) & 3][(x + i) & 3] < amount * 16) set(B, x + i, y + j, to);
    }
  }

  // ---- charmap sprites --------------------------------------------
  /** Parse a hand-authored charmap into {w,h,d}. Throws on ragged rows. */
  function sprite(str, name) {
    const rows = str.replace(/^\n/, '').replace(/\n\s*$/, '').split('\n');
    const w = Math.max.apply(null, rows.map(r => r.length));
    const h = rows.length;
    const d = new Int8Array(w * h);
    for (let y = 0; y < h; y++) {
      const r = rows[y];
      for (let x = 0; x < w; x++) {
        const c = x < r.length ? r[x] : '.';
        const s = LEGEND[c];
        if (s === undefined) throw new Error('sprite "' + (name || '?') + '" row ' + y + ': unknown char "' + c + '"');
        d[y * w + x] = s;
      }
    }
    return { w: w, h: h, d: d, name: name || '' };
  }

  /** blit a sprite at (x,y). opts: {flip, behind, skip:[slots], only:[slots], remap:{}} */
  function blit(B, sp, x, y, opts) {
    opts = opts || {};
    const flip = !!opts.flip, behind = !!opts.behind;
    const remap = opts.remap;
    for (let j = 0; j < sp.h; j++) for (let i = 0; i < sp.w; i++) {
      let v = sp.d[j * sp.w + (flip ? sp.w - 1 - i : i)];
      if (v === S.EMPTY) continue;
      if (remap && remap[v] !== undefined) v = remap[v];
      if (v === S.EMPTY) continue;
      if (behind) setBehind(B, x + i, y + j, v);
      else set(B, x + i, y + j, v);
    }
  }

  /** copy a rectangular region out of a buffer */
  function cut(B, x, y, w, h) {
    const sp = { w: w, h: h, d: new Int8Array(w * h) };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) sp.d[j * w + i] = Math.max(0, get(B, x + i, y + j));
    return sp;
  }

  /** shear rows horizontally — cheap convincing head-tilt in pixel art */
  function shearRows(sp, fn) {
    const out = { w: sp.w, h: sp.h, d: new Int8Array(sp.w * sp.h) };
    for (let y = 0; y < sp.h; y++) {
      const dx = Math.round(fn(y, sp.h));
      for (let x = 0; x < sp.w; x++) {
        const sx = x - dx;
        if (sx < 0 || sx >= sp.w) continue;
        out.d[y * sp.w + x] = sp.d[y * sp.w + sx];
      }
    }
    return out;
  }

  /** remove `n` rows around `atY` — 1px squash that keeps the silhouette clean */
  function squashRows(sp, atY, n) {
    if (n <= 0) return sp;
    const h = sp.h - n;
    const out = { w: sp.w, h: h, d: new Int8Array(sp.w * h) };
    let src = 0;
    for (let y = 0; y < h; y++) {
      if (y === atY) src += n;
      for (let x = 0; x < sp.w; x++) out.d[y * sp.w + x] = sp.d[src * sp.w + x];
      src++;
    }
    return out;
  }

  // ---- debug ------------------------------------------------------
  function toAscii(B, x, y, w, h) {
    x = x || 0; y = y || 0; w = w || B.w; h = h || B.h;
    const lines = [];
    for (let j = 0; j < h; j++) {
      let s = '';
      for (let i = 0; i < w; i++) s += UNLEGEND[Math.max(0, get(B, x + i, y + j))] || '?';
      lines.push(s);
    }
    return lines.join('\n');
  }

  TB.px = {
    S: S, NSLOT: NSLOT, LEGEND: LEGEND, UNLEGEND: UNLEGEND, FUR_SHADE: FUR_SHADE,
    Buf: Buf, clear: clear, get: get, set: set, setBehind: setBehind,
    rect: rect, ell: ell, ellClip: ellClip, rrect: rrect, tri: tri,
    line: line, curve: curve, taper: taper,
    outline: outline, shade: shade, occlude: occlude, dither: dither,
    sprite: sprite, blit: blit, cut: cut, shearRows: shearRows, squashRows: squashRows,
    toAscii: toAscii,
  };
})(window.TB = window.TB || {});
