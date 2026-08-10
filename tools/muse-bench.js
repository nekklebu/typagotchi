/* =============================================================
   muse-bench.js — read what every animal writes, and how often
   the filters have to throw a draft away.

     node tools/muse-bench.js small
     node tools/muse-bench.js large

   Three different sessions per species so you can see whether the
   voice holds or whether it is one lucky sample.
   ============================================================= */
const path = require('path');
const { Muse } = require('../main/muse/llm');

const which = process.argv[2] || 'small';
const muse = new Muse({
  modelDir: path.join(__dirname, '..', '.models'),
  personaDir: path.join(__dirname, '..', 'main', 'muse', 'personas'),
});
muse.modelId = which;

const SESSIONS = [
  {
    label: 'late debugging',
    minutes: 78, wpm: 64, corrections: 31, hour: 23,
    recent: [
      'the small light stayed on. i stayed on with it.',
      'they moved the same line four times and put it back where it started.',
    ],
    apps: ['VS Code', 'Claude'],
    segments: [
      { app: 'VS Code', text: 'the evict function drops the whole segment instead of trimming it\nthat is why the buffer keeps emptying\nkeep the tail, splice everything older' },
      { app: 'Claude', text: 'can you look at this again, i think the boundary condition is off by one when keep is zero' },
      { app: 'VS Code', text: 'right that fixed it. going to bed' },
    ],
  },
  {
    label: 'morning admin',
    minutes: 14, wpm: 38, corrections: 2, hour: 9,
    apps: ['a browser', 'Slack'],
    segments: [
      { app: 'Slack', text: 'morning! sorry i missed this yesterday\ncan we push the review to thursday' },
      { app: 'a browser', text: 'reimbursement policy contractor' },
    ],
  },
  {
    label: 'long writing day',
    minutes: 240, wpm: 71, corrections: 96, hour: 15,
    recent: ['the third section is still wrong and they know it.'],
    apps: ['Obsidian'],
    segments: [
      { app: 'Obsidian', text: 'the argument in the third section still does not hold\nthe argument in the third section is doing too much work\ncut it and start from the counterexample instead\nthe counterexample is the whole essay honestly' },
    ],
  },
];

const SPECIES = ['cat', 'frog', 'owl', 'axolotl', 'shiba', 'bunny', 'dragon', 'capybara', 'penguin', 'redpanda'];

(async () => {
  if (!muse.hasModel() || muse.mismatched()) {
    console.log('downloading ' + which + '…');
    let last = -1;
    await muse.download(which, p => {
      if (p.pct !== last && p.pct % 20 === 0) { last = p.pct; process.stdout.write(p.pct + '% '); }
    });
    console.log('');
  }

  let wrote = 0, gaveUp = 0;
  const t0 = Date.now();
  for (const sp of SPECIES) {
    console.log('\n\x1b[1m' + sp + '\x1b[0m');
    for (const s of SESSIONS) {
      const text = await muse.write(sp, s);
      if (text) wrote++; else gaveUp++;
      console.log('  ' + s.label.padEnd(18) + (text || '\x1b[2m— fell back to a template —\x1b[0m'));
    }
  }
  const n = wrote + gaveUp;
  console.log('\n' + '='.repeat(60));
  console.log('  model     ' + which + ' (' + muse.status().gpu + ')');
  console.log('  written   ' + wrote + '/' + n + '  (' + Math.round(wrote / n * 100) + '% — the rest fall back)');
  console.log('  time      ' + ((Date.now() - t0) / 1000 / n).toFixed(1) + 's per entry');
  console.log('='.repeat(60));
  await muse.dispose();
})().catch(e => { console.error(e); process.exit(1); });
