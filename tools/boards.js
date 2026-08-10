/* =============================================================
   boards.js — contact sheet of the keyboard line, as a real PNG.

   Boards only exist in motion: a stroke effect lasts two thirds of
   a second and the long key is dark except in the instant after a
   space. So each row is one board in the four states that matter —
   idle, letters lit, long key held, and mid-stroke.

     node tools/boards.js [outfile]
     SCALE=8 ONLY=forge,grand node tools/boards.js
     BD=none node tools/boards.js        # on the transparent desktop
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

const R = window.TB.render, SP = window.TB.species;
R.init(global.document.createElement('canvas'));

const out = process.argv[2] || path.join(ROOT, 'boards.png');
const SCALE = +(process.env.SCALE || 4);
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const IDS = ONLY.length ? ONLY : Object.keys(R.BOARDS);
const SPECIES = process.env.SHEET_SPECIES || 'cat';
const COLS = 4;

const litSome = new Float32Array(26);
[0, 3, 7, 14, 19].forEach(i => litSome[i] = 1);
const litNone = new Float32Array(26);
// one burst held at staggered ages, so a single frame shows the whole arc
const STROKES = [
  { i: 4, space: false, seed: .12, age: .05 },
  { i: 9, space: false, seed: .61, age: .18 },
  { i: 17, space: false, seed: .33, age: .34 },
  { i: 22, space: false, seed: .88, age: .50 },
  { i: 2, space: false, seed: .45, age: .62 },
  { i: -1, space: true, seed: .40, age: .12 },
  { i: -1, space: true, seed: .75, age: .40 },
];

let CW = 0, CH = 0;
const frames = [];
for (const id of IDS) {
  for (const mode of [0, 1, 2, 3]) {
    const A = new window.TB.anim.Animator();
    const pose = A.update(1 / 60, SP.SPECIES[SPECIES], {});
    pose.energy = mode ? .8 : 0;
    pose.armLift = mode ? [-5, -1] : [0, 0];
    R.draw({
      species: SPECIES, palette: null, backdrop: process.env.BD || 'cozy', hour: 14,
      equip: { board: id }, anim: pose, fx: [], floaters: [],
      keyGlow: mode === 1 || mode === 3 ? litSome : litNone,
      spaceGlow: mode === 2 ? 1 : mode === 3 ? .5 : 0,
      strokes: mode === 3 ? STROKES : null,
      glowColor: '#8f95ad',
    }, 1.0);
    CW = IMG.width; CH = IMG.height;
    frames.push(Uint8ClampedArray.from(IMG.data));
  }
}

const W = CW * SCALE * COLS, H = CH * SCALE * IDS.length;
const px = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {        // checkerboard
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

// ---- minimal PNG writer (same as sheet.js) ----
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
console.log('rows: ' + IDS.join(', '));
console.log('cols: idle | letters lit | long key held | mid-stroke');
