#!/usr/bin/env node
'use strict';

/* =============================================================
   build-engine.js — consume friend-engine instead of our own copies.

   The art engine was originally extracted OUT of this project to give
   pixelfriend a renderer, and the two copies then drifted: typagotchi grew a
   missing-colour fix the package never got. This runs the relationship the
   other way round, so there is one source of truth instead of two originals.

   It writes two files, both generated, both committed:

     src/js/art/_engine.js    the MECHANISM, from friend-engine. Its CommonJS
                              modules are unwrapped back into IIFEs that attach
                              to window.TB, because index.html loads plain
                              <script> tags and the renderer process runs with
                              contextIsolation, so it cannot require().

     src/js/art/_content.js   OUR creatures, accessories and colourways. The
                              package ships mechanism with the content tables
                              cut out for a host to fill, so this lifts ours out
                              of the old art files and injects them.

   Committing the output is deliberate. DISTRIBUTING.md promises there is no
   build step — Kay unzips and runs run.bat — and that stays true because the
   build happens here, not on her machine.

   Every marker is asserted. If upstream moves a section this fails loudly
   rather than silently writing half a file.

     node tools/build-engine.js
     node tools/build-engine.js --engine ../somewhere/friend-engine
     node tools/build-engine.js --check     verify only, write nothing
   ============================================================= */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ART = path.join(ROOT, 'src', 'js', 'art');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const has = (n) => process.argv.indexOf('--' + n) !== -1;
const CHECK = has('check');

/* The packages live in their own repo, pinned here as a submodule. Before that
   this read `../pixelfriend/packages/friend-engine`, which only worked because
   both projects happened to sit side by side on one machine. */
const ENGINE = path.resolve(ROOT, arg('engine',
  path.join('vendor', 'pixel-packages', 'friend-engine')));

/* Stamp WHICH commit built the output. The whole reason this tool exists is
   that two copies of the renderer drifted and nothing said so; a generated file
   with no provenance would repeat that quietly. */
function engineSha() {
  try {
    return execFileSync('git', ['-C', ENGINE, 'rev-parse', 'HEAD'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) { return 'unknown'; }
}
const SHA = engineSha();
const STAMP = 'built from pixel-packages @ ' + SHA;

/** The SHA recorded in the committed output, or null if there is none. */
function stampedSha() {
  const f = path.join(ART, '_engine.js');
  if (!fs.existsSync(f)) return null;
  const m = fs.readFileSync(f, 'utf8').match(/built from pixel-packages @ ([0-9a-f]{7,40}|unknown)/);
  return m ? m[1] : null;
}

/* Install order matters: pixbuf must exist before the modules that grab TB.px
   at install time. Same order the package's own index.js uses. */
const MODULES = ['pixbuf', 'palettes', 'species', 'accessories', 'faces', 'anim', 'renderer'];

let failed = false;
function fail(msg) { console.error('  ' + msg); failed = true; }

/** Cut [from, to) out of a source file, asserting both markers exist. */
function slice(name, src, from, to) {
  const a = src.indexOf(from);
  if (a === -1) { fail(`${name}: start marker not found: ${JSON.stringify(from)}`); return null; }
  const b = src.indexOf(to, a + from.length);
  if (b === -1) { fail(`${name}: end marker not found: ${JSON.stringify(to)}`); return null; }
  return src.slice(a, b);
}

// ---- 1. the mechanism, unwrapped back to browser globals ------------------
const WRAP = 'module.exports = function install(TB) {';
const parts = [];

for (const m of MODULES) {
  const file = path.join(ENGINE, 'src', m + '.js');
  if (!fs.existsSync(file)) { fail(`MISSING  ${file}`); continue; }
  const text = fs.readFileSync(file, 'utf8');
  const i = text.indexOf(WRAP);
  if (i === -1) { fail(`${m}: no install wrapper — friend-engine's module shape changed`); continue; }
  let body = text.slice(i + WRAP.length);
  const j = body.lastIndexOf('};');
  if (j === -1) { fail(`${m}: no closing wrapper`); continue; }
  body = body.slice(0, j);
  parts.push('/* ---- ' + m + ' ---- */\n(function (TB) {' + body + '})(TB);\n');
}

// ---- 2. our content, lifted out of the old art files -----------------------
const speciesSrc = fs.readFileSync(path.join(ART, 'species.js'), 'utf8');
const accSrc = fs.readFileSync(path.join(ART, 'accessories.js'), 'utf8');
const palSrc = fs.readFileSync(path.join(ART, 'palettes.js'), 'utf8');

const speciesTable = slice('species', speciesSrc, '  // ---- species table', '  // ---- rig assembly');
const speciesOrder = slice('species', speciesSrc, '  const ORDER = [', '\n');
/* Starts at the geometry line, not at HATS: the tables lean on HEAD_TOP, the
   DYE presets and lutFor, all declared in the preamble above them. The package
   keeps its own copy of those as mechanism, but that lives in a different
   scope, so the content block needs its own. */
const accTables = slice('accessories', accSrc,
  '  const HX = 34, HY = 44, BX = 34, BY = 68;', '  const REF = { crownY:');
const palList = slice('palettes', palSrc, '  const LIST = [', '\n  ];');

if (failed) { console.error('\nbuild-engine: FAILED — nothing written'); process.exit(1); }

const content = `/* GENERATED by tools/build-engine.js — do not edit.
   ${STAMP}

   Typagotchi's own content: creatures, accessories and colourways. The engine
   in _engine.js ships mechanism with these tables emptied for a host to fill,
   so this fills them. Edit the sources in src/js/art/ and rebuild. */
(function (TB) {
  'use strict';

  /* The two blocks get their own scope on purpose. \`DESK\` is a geometry
     constant on TB.species AND the name of the desk-accessory table, so a
     single shared preamble collides on it. */

  const creatures = (function () {
    const P = TB.px, S = P.S;
    const { torso, feet, earPoint, earCircle, HX, HY, BX, BY, PW, PH, HAT_HALF } = TB.species;

${speciesTable}

${speciesOrder};

    return { SPECIES: SPECIES, ORDER: ORDER };
  })();

  const gear = (function () {
    const P = TB.px, S = P.S;

${accTables}

    return { HATS: HATS, NECKS: NECKS, FACES: FACES, DESK: DESK };
  })();

  // ---- inject ------------------------------------------------------------
  Object.assign(TB.species.SPECIES, creatures.SPECIES);
  TB.species.ORDER.length = 0;
  TB.species.ORDER.push(...creatures.ORDER);

  Object.assign(TB.acc.SLOTS.hat, gear.HATS);
  Object.assign(TB.acc.SLOTS.neck, gear.NECKS);
  Object.assign(TB.acc.SLOTS.face, gear.FACES);
  Object.assign(TB.acc.SLOTS.desk, gear.DESK);

  /* \`P\` here is the palette BUILDER off TB.palettes, not TB.px — upstream
     happens to use the same letter for both in different files. */
  (function () {
    const P = TB.palettes.P, S = TB.px.S;
    TB.palettes.load([
${palList.replace('  const LIST = [', '')}
    ]);
  })();
})(window.TB = window.TB || {});
`;

const engine = `/* GENERATED by tools/build-engine.js — do not edit.
   ${STAMP}

   The art engine, from friend-engine. Mechanism only: the creature and
   accessory tables are empty here and are filled by _content.js, which loads
   immediately after this file.

   Source of truth is the package, NOT this file. Change the art there (or in
   src/js/art/ for content) and re-run: node tools/build-engine.js */
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

${parts.join('\n')}
})();
`;

if (CHECK) {
  console.log('  ok  engine  ' + engine.split('\n').length + ' lines from ' + MODULES.length + ' modules');
  console.log('  ok  content ' + content.split('\n').length + ' lines');
  console.log('\n  submodule at ' + SHA.slice(0, 10));
  const was = stampedSha();
  if (was === null) console.log('  committed output carries no stamp — rebuild to add one');
  else if (was === SHA) console.log('  committed output is CURRENT');
  else {
    console.log('  committed output is STALE — built from ' + String(was).slice(0, 10));
    console.log('  run: npm run engine');
    process.exit(1);
  }
  console.log('\nbuild-engine: markers all resolved (--check, nothing written)');
  process.exit(0);
}

fs.writeFileSync(path.join(ART, '_engine.js'), engine);
fs.writeFileSync(path.join(ART, '_content.js'), content);

console.log('  wrote src/js/art/_engine.js   ' + engine.split('\n').length + ' lines  (' + MODULES.join(', ') + ')');
console.log('  wrote src/js/art/_content.js  ' + content.split('\n').length + ' lines  (species, accessories, palettes)');
console.log('\n  engine source: ' + ENGINE);
