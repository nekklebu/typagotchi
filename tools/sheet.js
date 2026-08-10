/* =============================================================
   sheet.js — render a contact sheet of species x accessories to
   a real PNG, so the art can actually be looked at.

     node tools/sheet.js [outfile] [hat] [neck] [face]
   ============================================================= */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
global.window = global;

let IMG = null;
function fakeCtx() {
  return {
    imageSmoothingEnabled: false,
    createImageData: (w, h) => { IMG = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; return IMG; },
    putImageData() { }, drawImage() { }, clearRect() { }, fillRect() { }, fillText() { },
    createLinearGradient: () => ({ addColorStop() { } }),
    createRadialGradient: () => ({ addColorStop() { } }),
  };
}
global.document = { createElement: () => ({ getContext: fakeCtx, style: {}, width: 1, height: 1 }) };
for (const f of ['pixbuf', 'palettes', 'species', 'faces', 'accessories', 'anim', 'renderer'])
  eval(fs.readFileSync(path.join(ROOT, 'src/js/art', f + '.js'), 'utf8'));

const R = window.TB.render, SP = window.TB.species, ACC = window.TB.acc;
R.init(global.document.createElement('canvas'));

const out = process.argv[2] || path.join(ROOT, 'sheet.png');
const equip = {
  hat: process.argv[3] === 'none' ? null : (process.argv[3] || 'beanie'),
  neck: process.argv[4] === 'none' ? null : (process.argv[4] || null),
  face: process.argv[5] === 'none' ? null : (process.argv[5] || null),
  desk: null,
};

const SCALE = +(process.env.SHEET_SCALE || 3);
const ONLY = (process.env.SHEET_ONLY || '').split(',').filter(Boolean);
const LIST = ONLY.length ? ONLY : SP.ORDER;
const COLS = Math.min(+(process.env.SHEET_COLS || 5), LIST.length);
const rows = Math.ceil(LIST.length / COLS);
let CW = 0, CH = 0;
const frames = [];
for (const id of LIST) {
  const A = new window.TB.anim.Animator();
  const pose = A.update(1 / 60, SP.SPECIES[id], {});
  R.draw({ species: id, palette: null, backdrop: 'none', hour: 14, equip: equip,
           anim: pose, fx: [], floaters: [], keyGlow: null }, 1.0);
  CW = IMG.width; CH = IMG.height;
  frames.push(Uint8ClampedArray.from(IMG.data));
}

const W = CW * SCALE * COLS, H = CH * SCALE * rows;
const px = Buffer.alloc(W * H * 4);
// checkerboard so transparent areas are visible
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const v = ((x >> 3) + (y >> 3)) % 2 ? 40 : 30;
  const o = (y * W + x) * 4;
  px[o] = v; px[o + 1] = v; px[o + 2] = v + 4; px[o + 3] = 255;
}
frames.forEach((f, i) => {
  const ox = (i % COLS) * CW * SCALE, oy = Math.floor(i / COLS) * CH * SCALE;
  for (let y = 0; y < CH * SCALE; y++) for (let x = 0; x < CW * SCALE; x++) {
    const s = ((y / SCALE | 0) * CW + (x / SCALE | 0)) * 4;
    const a = f[s + 3] / 255;
    if (a <= 0.01) continue;
    const d = ((oy + y) * W + (ox + x)) * 4;
    for (let c = 0; c < 3; c++) px[d + c] = Math.round(f[s + c] * a + px[d + c] * (1 - a));
  }
});

// ---- minimal PNG writer ----
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}
let TBL = null;
function crc32(buf) {
  if (!TBL) { TBL = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TBL[n] = c >>> 0; } }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = TBL[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 4 + 1)] = 0;
  px.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
fs.writeFileSync(out, Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
]));
console.log('wrote ' + out + '  ' + W + 'x' + H);
console.log('order: ' + LIST.join(', '));
console.log('equip: ' + JSON.stringify(equip));
