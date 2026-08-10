/* =============================================================
   muse-smoke.js — end-to-end check of the embedded writer.
   Downloads the model if it isn't there, then makes several
   species write about the same fake session so you can read
   whether the personas actually come through.

     node tools/muse-smoke.js [tiny|small|large]
   ============================================================= */
const path = require('path');
const { Muse } = require('../main/muse/llm');
const { Capture } = require('../main/muse/capture');

const which = process.argv[2] || 'small';

const muse = new Muse({
  modelDir: path.join(__dirname, '..', '.models'),
  personaDir: path.join(__dirname, '..', 'main', 'muse', 'personas'),
});
muse.modelId = which;

/* A plausible late-evening session, pushed through the real capture path so
   the prompt sees exactly what it would see in the app. */
const cap = new Capture();
cap.setEnabled(true);
function typeIn(title, text) {
  cap.setWindow(title);
  // go through pushKey the way the global hook does, so newlines become
  // Enter rather than silently vanishing and fusing the words either side
  for (const ch of text) {
    if (ch === '\n') cap.pushKey('RETURN');
    else if (ch === ' ') cap.pushKey('SPACE');
    else cap.push(ch, true);
  }
}
typeIn('main.js - Visual Studio Code',
  'ok so the evict function is dropping the whole segment instead of trimming it\n' +
  'that is why the buffer keeps emptying at four thousand\n' +
  'keep the tail, splice everything older, done\n');
typeIn('Claude',
  'can you look at this again, i think the boundary condition is off by one when keep is zero\n');
typeIn('1Password', 'hunter2 sk-abcdefghijklmnopqrstuvwxyz123456');   // must not appear
typeIn('main.js - Visual Studio Code',
  'right that fixed it. 171 green. going to bed\n');

(async () => {
  if (!muse.hasModel()) {
    console.log('downloading ' + which + '…');
    let last = -1;
    await muse.download(which, p => {
      if (p.pct !== last && p.pct % 10 === 0) { last = p.pct; process.stdout.write(p.pct + '% '); }
    });
    console.log('\ndone.');
  }

  const segments = cap.transcript();
  console.log('\n--- what the model is shown ---');
  for (const s of segments) console.log('[' + s.app + '] ' + s.text.replace(/\n/g, ' ⏎ '));

  const leak = JSON.stringify(segments);
  console.log('\nsecrets present in prompt: ' +
    (/hunter2|sk-abcdefghij/.test(leak) ? '*** LEAKED ***' : 'none'));
  console.log('1Password segment present: ' +
    (/1password|hunter2/i.test(leak) ? '*** LEAKED ***' : 'no'));

  const ctx = {
    minutes: 78, wpm: 64, corrections: 31, hour: 23,
    segments: segments,
    apps: Array.from(new Set(segments.map(s => s.app))),
  };

  console.log('\n--- entries ---');
  for (const sp of ['cat', 'frog', 'owl', 'capybara', 'dragon', 'shiba']) {
    const t0 = Date.now();
    const text = await muse.write(sp, ctx);
    console.log('\n' + sp.padEnd(9) + '(' + ((Date.now() - t0) / 1000).toFixed(1) + 's) ' +
      (text || '<<nothing — ' + muse.lastError + '>>'));
  }
  console.log('\ngpu: ' + muse.status().gpu);
  await muse.dispose();
})().catch(e => { console.error(e); process.exit(1); });
