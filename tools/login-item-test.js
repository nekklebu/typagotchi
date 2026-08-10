/* =============================================================
   login-item-test.js — prove the start-up entry launches the app
   -------------------------------------------------------------
     node_modules/electron/dist/electron.exe tools/login-item-test.js

   Reads the real registry entry, applies the real loginItemOptions()
   from main.js, checks the command line now names the app, and puts
   the machine back exactly as it was.
   ============================================================= */
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

app.disableHardwareAcceleration();
setTimeout(() => { console.log('TIMEOUT'); app.exit(4); }, 60000).unref();

let fails = 0;
const check = (ok, what, extra) => {
  if (!ok) fails++;
  console.log((ok ? '  ok   ' : '  FAIL ') + what + (extra ? '   ' + extra : ''));
};

/** Whatever Windows actually has recorded, straight from the registry. */
function readRun() {
  try {
    const out = execFileSync('reg', ['query', RUN_KEY], { encoding: 'utf8' });
    const line = out.split(/\r?\n/).find(l => /electron/i.test(l));
    return line ? line.trim() : null;
  } catch (e) { return null; }
}

app.whenReady().then(() => {
  // the real implementation, not a copy of it
  const src = fs.readFileSync(path.join(ROOT, 'main', 'main.js'), 'utf8');
  const i = src.indexOf('function loginItemOptions(');
  eval(src.slice(i, src.indexOf('\n}', i) + 2));

  /* Ask about BOTH shapes. getLoginItemSettings() with no options compares
     against the default path and empty arguments, so a correctly-registered
     entry reads as absent — which is how an earlier run of this very test
     "restored" a live start-up entry by deleting it. */
  const wasEnabled = app.getLoginItemSettings().openAtLogin ||
    app.getLoginItemSettings(loginItemOptions(true)).openAtLogin ||
    readRun() !== null;
  const before = readRun();
  console.log('  before: ' + (before || '<no entry>') + '\n');

  try {
    app.setLoginItemSettings(loginItemOptions(true));
    const after = readRun();
    console.log('  after:  ' + (after || '<no entry>') + '\n');

    check(!!after, 'an entry is written');
    check(!!after && after.toLowerCase().includes('electron.exe'),
      'it points at the executable');
    /* The bug: electron.exe on its own has no app to run, so it opened
       Electron's welcome screen at every login. */
    const appDir = path.resolve(ROOT);
    check(!!after && after.includes(appDir),
      'and passes the app folder, so it launches the companion', appDir);
    check(!!after && !/\\tools\b/i.test(after.slice(after.indexOf('.exe'))),
      'not whatever folder the script was launched from');
    /* Queried WITH the options: on Windows getLoginItemSettings() compares
       against the default path and no arguments, so a correctly-registered
       entry reads as absent unless you ask about the one you wrote. */
    check(app.getLoginItemSettings(loginItemOptions(true)).openAtLogin === true,
      'Electron agrees the item is registered');

    app.setLoginItemSettings(loginItemOptions(false));
    check(readRun() === null, 'switching it off removes the entry again');
  } finally {
    // leave the machine exactly as it was found
    app.setLoginItemSettings(loginItemOptions(wasEnabled));
    const restored = readRun();
    const ok = wasEnabled ? !!restored : restored === null;
    console.log('\n  restored to ' + (wasEnabled ? 'enabled' : 'disabled') +
      ': ' + (ok ? 'yes' : 'NO — check your start-up apps'));
    if (!ok) fails++;
  }

  console.log(fails ? '\n  ' + fails + ' FAILED' : '\n  all start-up checks passed');
  app.exit(fails ? 1 : 0);
}).catch(e => { console.log('ERROR ' + e.message); app.exit(5); });
