/* =============================================================
   editor.js — the pixel grid
   -------------------------------------------------------------
   Paints palette slots into one layer of a document. Knows nothing
   about what a friend is; that lives in doc.js.

   The canvas shows resolved colours so you can see what you are
   drawing, but nothing here ever stores a colour — every pixel is a
   slot index, and the palette is just how it is being displayed
   this second.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px, S = P.S, SP = TB.species;

  const TOOLS = ['pencil', 'eraser', 'fill', 'line', 'rect', 'ellipse', 'picker'];

  function Editor(canvas, opts) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.doc = null;
    this.layer = 'head';
    this.zoom = 7;
    this.tool = 'pencil';
    this.paint = S.BASE;
    this.size = 1;
    this.mirror = true;
    this.onion = true;
    this.guides = true;
    this.grid = true;
    this.lut = TB.palettes.resolve('ginger');
    this.undoStack = [];
    this.redoStack = [];
    this.drag = null;
    this.hover = null;
    this.onChange = (opts && opts.onChange) || function () { };
    this.bind();
  }

  Editor.prototype.setDoc = function (doc) {
    this.doc = doc;
    this.undoStack = [];
    this.redoStack = [];
    this.resize();
    this.render();
  };

  Editor.prototype.buf = function () { return this.doc.layers[this.layer]; };

  Editor.prototype.resize = function () {
    this.cv.width = SP.PW * this.zoom;
    this.cv.height = SP.PH * this.zoom;
    this.ctx.imageSmoothingEnabled = false;
  };

  // ---- history -------------------------------------------------------
  Editor.prototype.push = function () {
    if (!this.doc) return;
    this.undoStack.push({ layer: this.layer, data: Int8Array.from(this.buf().d) });
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack.length = 0;
  };
  Editor.prototype.undo = function () { this.step(this.undoStack, this.redoStack); };
  Editor.prototype.redo = function () { this.step(this.redoStack, this.undoStack); };
  Editor.prototype.step = function (from, to) {
    const s = from.pop();
    if (!s) return;
    const buf = this.doc.layers[s.layer];
    to.push({ layer: s.layer, data: Int8Array.from(buf.d) });
    buf.d.set(s.data);
    this.layer = s.layer;
    this.render();
    this.onChange();
  };

  // ---- painting -------------------------------------------------------
  Editor.prototype.plot = function (x, y, slot) {
    const b = this.buf(), r = this.size - 1;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      P.set(b, x + i, y + j, slot);
      // Most of these creatures are symmetric about the head centre. Mirroring
      // as you draw is the single biggest time saver in the tool.
      if (this.mirror) P.set(b, 2 * SP.HX - (x + i), y + j, slot);
    }
  };

  Editor.prototype.lineTo = function (x0, y0, x1, y1, slot) {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (;;) {
      this.plot(x0, y0, slot);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
  };

  Editor.prototype.flood = function (x, y, slot) {
    const b = this.buf();
    const target = P.get(b, x, y);
    if (target === slot || target < 0) return;
    const stack = [[x, y]];
    while (stack.length) {
      const [cx, cy] = stack.pop();
      if (cx < 0 || cy < 0 || cx >= b.w || cy >= b.h) continue;
      if (b.d[cy * b.w + cx] !== target) continue;
      b.d[cy * b.w + cx] = slot;
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
  };

  /** Preview shapes live here until the mouse comes up, so nothing is committed
      until you can see what it will be. */
  Editor.prototype.shapePixels = function (a, b) {
    const out = [];
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    if (this.tool === 'rect') {
      for (let x = x0; x <= x1; x++) { out.push([x, y0]); out.push([x, y1]); }
      for (let y = y0; y <= y1; y++) { out.push([x0, y]); out.push([x1, y]); }
    } else if (this.tool === 'ellipse') {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const rx = Math.max(0.5, (x1 - x0) / 2), ry = Math.max(0.5, (y1 - y0) / 2);
      for (let t = 0; t < 360; t++) {
        const r = t * Math.PI / 180;
        out.push([Math.round(cx + Math.cos(r) * rx), Math.round(cy + Math.sin(r) * ry)]);
      }
    } else if (this.tool === 'line') {
      let px = a.x, py = a.y;
      const dx = Math.abs(b.x - px), dy = Math.abs(b.y - py);
      const sx = px < b.x ? 1 : -1, sy = py < b.y ? 1 : -1;
      let err = dx - dy;
      for (;;) {
        out.push([px, py]);
        if (px === b.x && py === b.y) break;
        const e2 = 2 * err;
        if (e2 > -dy) { err -= dy; px += sx; }
        if (e2 < dx) { err += dx; py += sy; }
      }
    }
    return out;
  };

  // ---- input ----------------------------------------------------------
  Editor.prototype.at = function (ev) {
    const r = this.cv.getBoundingClientRect();
    return {
      x: Math.floor((ev.clientX - r.left) / (r.width / SP.PW)),
      y: Math.floor((ev.clientY - r.top) / (r.height / SP.PH)),
    };
  };

  Editor.prototype.bind = function () {
    const self = this;
    this.cv.addEventListener('pointerdown', ev => {
      if (!self.doc) return;
      self.cv.setPointerCapture(ev.pointerId);
      const p = self.at(ev);
      const slot = (ev.button === 2 || self.tool === 'eraser') ? S.EMPTY : self.paint;

      if (self.tool === 'picker') {
        const v = P.get(self.buf(), p.x, p.y);
        if (v >= 0) { self.paint = v; self.onChange('paint'); }
        return;
      }
      self.push();
      if (self.tool === 'fill') { self.flood(p.x, p.y, slot); self.commit(); return; }
      if (self.tool === 'pencil' || self.tool === 'eraser') {
        self.drag = { mode: 'free', last: p, slot: slot };
        self.plot(p.x, p.y, slot);
        self.render();
        return;
      }
      self.drag = { mode: 'shape', from: p, to: p, slot: slot };
      self.render();
    });

    this.cv.addEventListener('pointermove', ev => {
      if (!self.doc) return;
      const p = self.at(ev);
      self.hover = p;
      if (self.drag && self.drag.mode === 'free') {
        self.lineTo(self.drag.last.x, self.drag.last.y, p.x, p.y, self.drag.slot);
        self.drag.last = p;
      } else if (self.drag && self.drag.mode === 'shape') {
        self.drag.to = p;
      }
      self.render();
    });

    const up = () => {
      if (!self.drag) return;
      if (self.drag.mode === 'shape') {
        for (const [x, y] of self.shapePixels(self.drag.from, self.drag.to)) self.plot(x, y, self.drag.slot);
      }
      self.drag = null;
      self.commit();
    };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', up);
    this.cv.addEventListener('pointerleave', () => { self.hover = null; self.render(); });
    this.cv.addEventListener('contextmenu', ev => ev.preventDefault());
  };

  Editor.prototype.commit = function () { this.render(); this.onChange('art'); };

  // ---- drawing the grid ------------------------------------------------
  Editor.prototype.render = function () {
    if (!this.doc) return;
    const z = this.zoom, c = this.ctx, W = SP.PW, H = SP.PH;
    c.clearRect(0, 0, this.cv.width, this.cv.height);

    // checkerboard, so empty reads as empty rather than black
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      c.fillStyle = ((x >> 1) + (y >> 1)) % 2 ? '#1b1826' : '#221e30';
      c.fillRect(x * z, y * z, z, z);
    }

    // the other layers, dimmed, so a head is drawn in relation to its body
    if (this.onion) {
      c.globalAlpha = 0.22;
      for (const k of TB.doc.LAYERS) {
        if (k === this.layer) continue;
        this.blitLayer(this.doc.layers[k]);
      }
      c.globalAlpha = 1;
    }
    this.blitLayer(this.buf());

    // the shape being dragged, before it is committed
    if (this.drag && this.drag.mode === 'shape') {
      c.globalAlpha = 0.75;
      for (const [x, y] of this.shapePixels(this.drag.from, this.drag.to)) {
        c.fillStyle = this.colourOf(this.drag.slot) || '#ffffff';
        c.fillRect(x * z, y * z, z, z);
        if (this.mirror) c.fillRect((2 * SP.HX - x) * z, y * z, z, z);
      }
      c.globalAlpha = 1;
    }

    if (this.grid && z >= 5) {
      c.strokeStyle = 'rgba(255,255,255,0.05)';
      c.lineWidth = 1;
      c.beginPath();
      for (let x = 0; x <= W; x++) { c.moveTo(x * z + 0.5, 0); c.lineTo(x * z + 0.5, H * z); }
      for (let y = 0; y <= H; y++) { c.moveTo(0, y * z + 0.5); c.lineTo(W * z, y * z + 0.5); }
      c.stroke();
    }

    if (this.guides) this.drawGuides();

    if (this.hover) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.strokeRect(this.hover.x * z + 1, this.hover.y * z + 1, z - 2, z - 2);
      if (this.mirror) {
        c.strokeStyle = 'rgba(255,255,255,0.35)';
        c.strokeRect((2 * SP.HX - this.hover.x) * z + 1, this.hover.y * z + 1, z - 2, z - 2);
      }
    }
  };

  Editor.prototype.colourOf = function (slot) {
    if (slot === S.EMPTY) return null;
    return this.lut[slot] || '#ff00ff';
  };

  Editor.prototype.blitLayer = function (buf) {
    const z = this.zoom, c = this.ctx;
    for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
      const v = buf.d[y * buf.w + x];
      if (v === 0) continue;
      const col = this.colourOf(v);
      if (!col) continue;
      c.fillStyle = col;
      c.fillRect(x * z, y * z, z, z);
    }
  };

  /* Landmarks the rest of the pipeline actually uses. Drawing a head without
     knowing where the eyes will be printed is how you end up with a face on a
     chin. */
  Editor.prototype.drawGuides = function () {
    const z = this.zoom, c = this.ctx, f = this.doc.face;
    const line = (y, col, label) => {
      c.strokeStyle = col; c.lineWidth = 1;
      c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(0, y * z + 0.5); c.lineTo(SP.PW * z, y * z + 0.5); c.stroke();
      c.setLineDash([]);
      c.fillStyle = col; c.font = '9px ui-monospace,monospace';
      c.fillText(label, 2, y * z - 2);
    };
    c.globalAlpha = 0.75;
    line(SP.HY, '#7ee0c0', 'head centre');
    line(SP.BY, '#8fb8ff', 'body centre');
    line(SP.DESK, '#ffd970', 'desk');
    line(f.eyeY, '#ff9dc0', 'eyes');
    line(f.mouthY, '#ff9dc0', 'mouth');
    // vertical centre — the mirror axis
    c.strokeStyle = 'rgba(255,255,255,0.25)';
    c.setLineDash([2, 4]);
    c.beginPath(); c.moveTo(SP.HX * z + 0.5, 0); c.lineTo(SP.HX * z + 0.5, SP.PH * z); c.stroke();
    c.setLineDash([]);
    // where the eyes will actually print
    c.globalAlpha = 0.9;
    for (const d of [-1, 1]) {
      c.strokeStyle = '#ff9dc0';
      c.strokeRect((SP.HX + d * f.eyeGap - 2) * z, (f.eyeY - 2) * z, 4 * z, 4 * z);
    }
    c.globalAlpha = 1;
  };

  Editor.TOOLS = TOOLS;
  TB.Editor = Editor;
})(window.TB = window.TB || {});
