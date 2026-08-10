/* Render species/accessories to ASCII so the pixel work can be reviewed
   without a display. Usage:  node tools/dump.js [speciesId|all|acc] */
const fs = require('fs'), path = require('path');
global.window = global;
const SRC = path.join(__dirname, '..', 'src', 'js', 'art');
for (const f of ['pixbuf.js', 'palettes.js', 'species.js', 'faces.js', 'accessories.js']) {
  eval(fs.readFileSync(path.join(SRC, f), 'utf8'));
}
const TB = global.TB, P = TB.px, S = P.S, SP = TB.species;

// readable glyph ramp: darkest -> lightest so the shading is legible as text
const RAMP = {
  0: ' ', 1: '#', 2: '.', 3: '-', 4: '=', 5: '%',
  6: 'b', 7: 'B', 8: 'i', 9: 'I', 10: 'a', 11: 'A',
  12: '@', 13: 'w', 14: 'c', 15: 'x', 16: 'X', 17: 'y', 18: 'Y',
  19: 'm', 20: 'M', 21: '*', 22: 's',
};
function show(B, x0, y0, w, h) {
  const out = [];
  for (let y = y0; y < y0 + h; y++) {
    let s = '';
    for (let x = x0; x < x0 + w; x++) s += RAMP[Math.max(0, P.get(B, x, y))] ?? '?';
    out.push(s.replace(/\s+$/, ''));
  }
  while (out.length && !out[0].trim()) out.shift();
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.join('\n');
}

function compose(id) {
  const sp = SP.SPECIES[id];
  const rig = SP.build(sp);
  const scene = P.Buf(SP.PW, SP.PH);
  const put = (b) => { for (let i = 0; i < b.d.length; i++) if (b.d[i]) scene.d[i] = b.d[i]; };
  put(rig.backs[3]); put(rig.body); put(rig.head);
  // arms
  P.blit(scene, rig.arm, SP.BX - 17, 63);
  P.blit(scene, rig.arm, SP.BX + 12, 63, { flip: true });
  // face
  const F = TB.faces, fc = sp.face;
  const eye = F.eyeFor(sp), mouth = F.mouthFor(sp, null);
  for (const d of [-1, 1]) P.blit(scene, eye, SP.HX + d * fc.eyeGap - eye.ax, fc.eyeY - eye.ay, { flip: d > 0 });
  P.blit(scene, mouth, SP.HX - mouth.ax, fc.mouthY);
  return { scene, sp };
}

const arg = process.argv[2] || 'all';
const width = SP.PW;

function report(id) {
  const { scene, sp } = compose(id);
  console.log('\n' + '='.repeat(66));
  console.log(`  ${sp.name} — ${sp.kind}   [${id}]`);
  console.log('='.repeat(66));
  console.log(show(scene, 0, 0, width, SP.PH));
}

if (arg === 'acc') {
  const cat = SP.SPECIES.cat;
  for (const slot of ['hat', 'neck', 'face']) {
    for (const id in TB.acc.SLOTS[slot]) {
      const item = TB.acc.SLOTS[slot][id];
      const B = P.Buf(SP.PW, 88);
      item.draw(B, cat, 2);
      if (!item.noOutline) P.outline(B);
      P.shade(B, P.FUR_SHADE);
      console.log('\n--- ' + slot + '/' + id + '  "' + item.name + '" ---');
      console.log(show(B, 0, 0, SP.PW, 88));
    }
  }
  for (const id in TB.acc.DESK) {
    const item = TB.acc.DESK[id];
    const B = P.Buf(24, 20);
    item.draw(B, cat, 2);
    if (!item.noOutline) P.outline(B);
    P.shade(B, P.FUR_SHADE);
    console.log('\n--- desk/' + id + '  "' + item.name + '" ---');
    console.log(show(B, 0, 0, 24, 20));
  }
} else if (arg === 'all') {
  SP.ORDER.forEach(report);
} else if (SP.SPECIES[arg]) {
  report(arg);
}   // any other arg (e.g. "sum") falls through to just the bounds report below

// ---- sanity checks -------------------------------------------------
let problems = 0;
for (const id of SP.ORDER) {
  const sp = SP.SPECIES[id];
  const { scene } = compose(id);
  let filled = 0, top = 1e9, bot = -1, left = 1e9, right = -1;
  for (let y = 0; y < SP.PH; y++) for (let x = 0; x < SP.PW; x++) {
    if (P.get(scene, x, y)) {
      filled++; top = Math.min(top, y); bot = Math.max(bot, y);
      left = Math.min(left, x); right = Math.max(right, x);
    }
  }
  const warn = [];
  if (top < 1) warn.push('CLIPPED TOP');
  if (bot > SP.PH - 2) warn.push('CLIPPED BOTTOM');
  if (left < 1) warn.push('CLIPPED LEFT');
  if (right > SP.PW - 2) warn.push('CLIPPED RIGHT');
  if (filled < 700) warn.push('SUSPICIOUSLY EMPTY (' + filled + 'px)');
  if (warn.length) { problems++; console.log(`!! ${id}: ${warn.join(', ')}  bbox=[${left},${top} - ${right},${bot}] px=${filled}`); }
  else console.log(`ok ${id.padEnd(10)} bbox=[${left},${top} - ${right},${bot}] px=${filled}`);
}
console.log(problems ? `\n${problems} species need attention.` : '\nAll species within bounds.');
