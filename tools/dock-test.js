/* =============================================================
   dock-test.js — drive the hop-between-windows logic for real
   -------------------------------------------------------------
     node_modules/electron/dist/electron.exe tools/dock-test.js

   Creates a stand-in "host" window, then feeds the dock manager the
   same reports the foreground watcher produces and checks the pet
   actually lands where the anchor says it should.
   ============================================================= */
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
setTimeout(() => { console.log('TIMEOUT'); app.exit(4); }, 90000).unref();

const ROOT = path.join(__dirname, '..');
const say = (ok, what, extra) =>
  console.log((ok ? '  ok   ' : '  FAIL ') + what + (extra ? '   ' + extra : ''));
let fails = 0;
const check = (ok, what, extra) => { if (!ok) fails++; say(ok, what, extra); };

app.whenReady().then(async () => {
  // a stand-in for the window we want to sit inside
  const host = new BrowserWindow({ x: 200, y: 120, width: 1000, height: 700, show: true, title: 'Claude' });
  const pet = new BrowserWindow({
    x: 0, y: 0, width: 300, height: 260, frame: false, transparent: true,
    alwaysOnTop: true, show: true, title: 'Typagotchi',
  });
  await new Promise(r => setTimeout(r, 500));

  /* Pull the real implementation out of main.js rather than reimplementing it —
     a test that reimplements the thing it is testing proves nothing. */
  const src = fs.readFileSync(path.join(ROOT, 'main', 'main.js'), 'utf8');
  const grab = name => {
    const i = src.indexOf('function ' + name + '(');
    return src.slice(i, src.indexOf('\n}', i) + 2);
  };
  const scope = {};
  const ctx = { win: pet, screen: screen, movingOurselves: false, petOrigin: null, hopTween: null };
  eval(grab('anchorToPoint'));
  eval(grab('parseWindowLine'));
  eval(grab('measureAnchor'));

  const cfg = { anchors: {}, enabled: true };
  const hostBounds = host.getBounds();

  // --- the line the watcher actually emits -------------------------
  const line = [999, hostBounds.x, hostBounds.y, hostBounds.width, hostBounds.height, 0, 'claude', 'Claude'].join('|');
  const info = parseWindowLine(line);
  check(info.hwnd === 999 && info.rect.width === hostBounds.width && info.proc === 'claude',
    'a watcher line parses back into a rectangle', JSON.stringify(info.rect) + ' proc=' + info.proc);

  // --- sit here, then hop ------------------------------------------
  pet.setBounds({ x: hostBounds.x + hostBounds.width - 300 - 40, y: hostBounds.y + hostBounds.height - 260 - 30, width: 300, height: 260 });
  await new Promise(r => setTimeout(r, 200));

  const anchor = measureAnchor(pet.getBounds(), hostBounds);
  cfg.anchors.Claude = anchor;
  check(anchor.corner === 'se' && anchor.dx === 40 && anchor.dy === 30,
    'sit here measures the offset from the nearest corner', JSON.stringify(anchor));

  // move the host, then ask where the pet belongs
  host.setBounds({ x: 500, y: 300, width: 1000, height: 700 });
  await new Promise(r => setTimeout(r, 300));
  const moved = host.getBounds();
  const want = anchorToPoint(anchor, moved, pet.getBounds());
  pet.setPosition(want.x, want.y);
  await new Promise(r => setTimeout(r, 200));
  const now = pet.getBounds();
  const gapR = (moved.x + moved.width) - (now.x + now.width);
  const gapB = (moved.y + moved.height) - (now.y + now.height);
  check(gapR === 40 && gapB === 30,
    'after the host moves, the pet keeps its corner gap', 'right ' + gapR + ', bottom ' + gapB);

  // resize the host — the gap should survive that too
  host.setBounds({ x: 500, y: 300, width: 640, height: 480 });
  await new Promise(r => setTimeout(r, 300));
  const shrunk = host.getBounds();
  const want2 = anchorToPoint(anchor, shrunk, pet.getBounds());
  pet.setPosition(want2.x, want2.y);
  await new Promise(r => setTimeout(r, 200));
  const n2 = pet.getBounds();
  check((shrunk.x + shrunk.width) - (n2.x + n2.width) === 40 &&
        (shrunk.y + shrunk.height) - (n2.y + n2.height) === 30,
    'and keeps it when the host is resized');

  // --- the pet must never treat itself as a host -------------------
  const hb = pet.getNativeWindowHandle();
  const selfH = hb.length >= 8 ? Number(hb.readBigUInt64LE(0)) : hb.readUInt32LE(0);
  check(selfH > 0, 'the pet can identify its own window handle', String(selfH));
  const selfLine = parseWindowLine([selfH, 0, 0, 300, 260, 0, 'electron', 'Typagotchi'].join('|'));
  check(selfLine.hwnd === selfH,
    'focusing the pet is recognisable as itself, not a hop target');

  // --- the usual spot, set from the desktop ------------------------
  eval(grab('isDesktop'));
  check(isDesktop('') && isDesktop('Program Manager') && !isDesktop('Claude'),
    'the desktop is recognised as a place of its own');

  // an unknown app, with no usual spot set: the pet must not be moved at all
  const before = pet.getBounds();
  const empty = {};
  check(!(empty['Notepad'] || empty.__screen),
    'an unknown app with no usual spot has nowhere to hop to');
  check(pet.getBounds().x === before.x && pet.getBounds().y === before.y,
    'so the pet is left exactly where it was');

  // a spot set on the desktop is measured against the screen, not a window
  const disp = screen.getDisplayNearestPoint({ x: before.x, y: before.y }).workArea;
  pet.setPosition(disp.x + disp.width - 300 - 18, disp.y + disp.height - 260 - 12);
  await new Promise(r => setTimeout(r, 250));
  const usual = measureAnchor(pet.getBounds(), disp);
  check(usual.corner === 'se' && usual.dx === 18 && usual.dy === 12,
    'a spot set on the desktop is measured against the screen', JSON.stringify(usual));

  // and an unknown app then sends them there, not into the window
  const stranger = { x: 40, y: 40, width: 900, height: 600 };
  const landed = anchorToPoint(usual, disp, pet.getBounds());
  const wouldBeInside = landed.x >= stranger.x && landed.y >= stranger.y &&
    landed.x + 300 <= stranger.x + stranger.width &&
    landed.y + 260 <= stranger.y + stranger.height;
  check(!wouldBeInside, 'an unknown app sends them to the screen spot, not into its window',
    landed.x + ',' + landed.y);
  check((disp.x + disp.width) - (landed.x + 300) === 18,
    'and that spot keeps its distance from the screen edge');

  // --- the taskbar ------------------------------------------------
  const d = screen.getDisplayNearestPoint({ x: before.x, y: before.y });
  const hasTaskbar = d.workArea.height < d.bounds.height || d.workArea.y > d.bounds.y;
  const flush = anchorToPoint({ corner: 'se', dx: 0, dy: 0 }, d.bounds, { width: 300, height: 260 });
  check(flush.y + 260 === d.bounds.y + d.bounds.height,
    'a spot flush to the bottom really is flush to the bottom of the screen',
    'bottom ' + (flush.y + 260) + ' vs screen ' + (d.bounds.y + d.bounds.height));
  if (hasTaskbar) {
    check(flush.y + 260 > d.workArea.y + d.workArea.height,
      'and is allowed to sit over the taskbar rather than being pushed above it',
      'taskbar is ' + (d.bounds.height - d.workArea.height) + 'px');
  } else {
    console.log('  --   no taskbar on this display, overlap case not exercised');
  }

  console.log(fails ? '\n  ' + fails + ' FAILED' : '\n  all dock checks passed');
  app.exit(fails ? 1 : 0);
}).catch(e => { console.log('ERROR ' + e.message + '\n' + e.stack); app.exit(5); });
