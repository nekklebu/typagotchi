/* =============================================================
   main.js — Electron main process  (Windows / macOS / Linux)
   -------------------------------------------------------------
   Three privileged jobs the renderer can't do itself:
     1. a system-wide keyboard hook, so the companion types along
        no matter which app has focus
     2. reading the foreground window's *title* (nothing else) so
        context multipliers work
     3. keeping a transparent, frameless window pinned above
        everything, on every desktop

   Nothing is stored or transmitted. Key events are forwarded to
   the renderer as key identities and dropped; the window title
   lives in one variable that's overwritten each poll.
   ============================================================= */
const {
  app, BrowserWindow, ipcMain, Menu, Tray, nativeImage,
  dialog, globalShortcut, screen,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const { Capture } = require('./muse/capture');
const { Muse } = require('./muse/llm');

/* The transcript lives here and nowhere else — in memory, in this process,
   evicted by age. See muse/capture.js for the rule this enforces. */
const capture = new Capture();
let muse = null;   // built once app paths are available

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const IS_LINUX = process.platform === 'linux';

/* Transparent + frameless windows crash the GPU process on a fair number of
   Windows driver combinations (`GPU process exited unexpectedly` followed by
   ContextResult::kTransientFailure, which takes WebAudio down with it).
   All we ever draw is a 100x92 ImageData scaled up with nearest-neighbour —
   there is nothing here that needs a GPU, so we opt out and get a stable
   window instead. Must be called before app is ready. */
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu-compositing');
if (IS_WIN) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

let win = null, tray = null;
let keyHook = null, titleStop = null, stickyTimer = null;
let hookError = null, lastTitle = '';
let clickThrough = false;

/* `electron . --buddy-debug` turns on geometry/interaction logging. It's what
   the click-through-the-UI harness in tools/ hooks onto; off, the app only
   logs a couple of lines at startup. */
const DEBUG = process.argv.includes('--buddy-debug');

// ---------------------------------------------------------------
//  Window
// ---------------------------------------------------------------
function createWindow() {
  win = new BrowserWindow({
    width: 420, height: 500,
    minWidth: 240, minHeight: 260,
    frame: false,
    transparent: true,          // desktop-pet mode: composite onto the desktop
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: true,
    alwaysOnTop: true,
    fullscreenable: false,
    skipTaskbar: false,
    title: 'Typagotchi',
    icon: path.join(__dirname, "../assets/icon.ico"),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,   // keep animating when unfocused
      additionalArguments: DEBUG ? ['--buddy-debug'] : ['--buddy-debug'],
    },
  });

  win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  pinToTop();

  // lock the app down: it never navigates and never opens windows
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());

  // surface renderer errors in the terminal — otherwise a boot failure is
  // invisible in a frameless, transparent window
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) console.log('[renderer] ' + message + '  (' + String(sourceId).split(/[\\/]/).pop() + ':' + line + ')');
    else if (/^\[buddy\]/.test(message)) console.log(message);
  });
  win.webContents.on('render-process-gone', (_e, d) => console.error('[buddy] renderer gone:', d.reason));

  win.webContents.on('did-finish-load', () => {
    if (DEBUG) {
      const b = win.getBounds();
      const sf = screen.getPrimaryDisplay().scaleFactor;
      console.log('[buddy] window ' + b.x + ',' + b.y + ' ' + b.width + 'x' + b.height + ' scale=' + sf);
    }
    win.webContents.send('platform', {
      os: process.platform, hookActive: !!keyHook, hookError: hookError,
      hotkeys: { menu: hotkey.menu, through: hotkey.through, sit: hotkey.sit },
    });
    if (hookError) win.webContents.send('hook-error', hookError);
  });

  win.on('closed', () => { win = null; });
  // If you drag the window while the menu is open, that is now where you want
  // it — don't teleport the pet back to where it was when the menu closes.
  win.on('move', () => { if (!movingOurselves) petOrigin = null; });
}

/**
 * "Sticky": above everything, on every workspace, and above fullscreen
 * apps. Some apps (installers, other always-on-top tools) will grab the
 * top slot back, so we re-assert on a slow timer.
 */
function pinToTop() {
  if (!win || win.isDestroyed()) return;
  // 'screen-saver' is the highest level Electron exposes on both platforms
  win.setAlwaysOnTop(true, 'screen-saver');
  try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (e) { }
  if (IS_MAC) { try { app.dock && app.dock.hide(); } catch (e) { } }
}
function startSticky() {
  stopSticky();
  stickyTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'screen-saver');
    else win.moveTop();
  }, 3000);
}
function stopSticky() { if (stickyTimer) { clearInterval(stickyTimer); stickyTimer = null; } }

// ---------------------------------------------------------------
//  Global keyboard hook
// ---------------------------------------------------------------
/* uiohook-napi ships prebuilt N-API addons for win/mac/linux. It is
   deliberately NOT a standalone key-server executable: those get
   quarantined by Windows Defender on sight (which is a reasonable
   thing for antivirus to do to a free-floating keylogger binary).
   A .node addon can only run inside this app, and stays put. */

/* uiohook keycode names -> the names input.js already understands */
const KEYNAME = {
  Space: 'SPACE', Enter: 'RETURN', Backspace: 'BACKSPACE', Delete: 'DELETE',
  Tab: 'TAB', Escape: 'ESCAPE',
  ArrowUp: 'UP ARROW', ArrowDown: 'DOWN ARROW', ArrowLeft: 'LEFT ARROW', ArrowRight: 'RIGHT ARROW',
  Period: 'DOT', Comma: 'COMMA', Semicolon: 'SEMICOLON', Quote: 'QUOTE',
  Slash: 'SLASH', Backslash: 'BACKSLASH', Minus: 'MINUS', Equal: 'EQUALS',
  BracketLeft: 'SQUARE BRACKET OPEN', BracketRight: 'SQUARE BRACKET CLOSE',
  Backquote: 'BACKTICK',
  NumpadEnter: 'RETURN', NumpadDecimal: 'NUMPAD DOT', NumpadDivide: 'NUMPAD DIVIDE',
  NumpadMultiply: 'NUMPAD MULTIPLY', NumpadSubtract: 'NUMPAD MINUS', NumpadAdd: 'NUMPAD PLUS',
};
let CODE_TO_NAME = null;

/*
   Leaning on a key makes the OS fire keydown over and over — roughly thirty
   times a second — and every one of those was counted as a keystroke. Holding
   a key is one press, so only the first is forwarded.

   The anti-mash rule in scoring.js is a different defence and stays: that one
   devalues the same key *tapped* repeatedly, which this cannot see.

   heldKeys maps keycode -> when we last heard from it. If a keyup goes astray
   (focus changes and window-manager quirks can eat one) a key would otherwise
   stick down and stop registering forever, so a gap longer than the OS could
   possibly leave between repeats counts as a fresh press.
*/
const heldKeys = new Map();
const REPEAT_GAP_MS = 250;      // OS auto-repeat runs at ~30ms; nothing near this

function isAutoRepeat(keycode) {
  const now = Date.now();
  const last = heldKeys.get(keycode);
  heldKeys.set(keycode, now);
  return last !== undefined && (now - last) < REPEAT_GAP_MS;
}

function buildKeyMap(UiohookKey) {
  const m = {};
  for (const name in UiohookKey) {
    const code = UiohookKey[name];
    if (typeof code !== 'number' || m[code] !== undefined) continue;
    if (/^[A-Z]$/.test(name) || /^[0-9]$/.test(name)) m[code] = name;
    else if (/^Numpad[0-9]$/.test(name)) m[code] = 'NUMPAD ' + name.slice(6);
    else if (KEYNAME[name]) m[code] = KEYNAME[name];
    else m[code] = name.toUpperCase();      // Shift/Ctrl/F1/... — filtered downstream
  }
  return m;
}

function startKeyHook() {
  try {
    const { uIOhook, UiohookKey } = require('uiohook-napi');
    CODE_TO_NAME = buildKeyMap(UiohookKey);

    let seen = 0;
    uIOhook.on('keydown', e => {
      if (!win || win.isDestroyed()) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;      // shortcuts, not typing
      const name = CODE_TO_NAME[e.keycode];
      if (!name) return;
      if (isAutoRepeat(e.keycode)) return;                 // one press, one keystroke
      if (++seen === 1) console.log('[buddy] first keystroke captured: ' + name);
      win.webContents.send('key', { name: name, shift: !!e.shiftKey, caps: false });
      // no-op unless the user has opted into the local writer
      capture.pushKey(name, !!e.shiftKey);
    });
    uIOhook.on('keyup', e => { heldKeys.delete(e.keycode); });
    uIOhook.start();
    keyHook = uIOhook;
    console.log('[buddy] global keyboard hook active (uiohook)');
  } catch (err) {
    hookError = String((err && err.message) || err);
    keyHook = null;
    console.warn('[buddy] global hook unavailable — in-window typing only.');
    if (IS_MAC) console.warn('        macOS needs Accessibility permission: System Settings > Privacy & Security > Accessibility.');
    console.warn('        ', hookError);
  }
}
function stopKeyHook() {
  try { if (keyHook && keyHook.stop) keyHook.stop(); } catch (e) { }
  heldKeys.clear();      // no keyups will arrive once the hook is down
}

// ---------------------------------------------------------------
//  Hopping between windows
// ---------------------------------------------------------------
/*
   The companion moves to whichever window you just focused, and remembers
   where you like it to sit in each app.

   It is never actually *inside* anything. The window is transparent and pinned
   above everything, so sitting at the right screen coordinates is the entire
   trick — no reparenting, which on Windows would attach our input queue to the
   host app's and make their responsiveness our problem.

   Anchors live here rather than in the save file for the same reason the model
   path does: a screen coordinate is a fact about this machine and this monitor
   layout, and has no business travelling inside a .buddysave.
*/
const { appLabel } = require('./muse/capture');

let dockCfg = null;
let lastTarget = null;      // most recent foreground window that was not us
let geometrySeen = false;   // has any watcher ever reported a rectangle?
let hopTween = null;
let ourHwnd = null;

function dockPath() { return path.join(app.getPath('userData'), 'dock.json'); }
function readDock() {
  if (dockCfg) return dockCfg;
  try { dockCfg = JSON.parse(fs.readFileSync(dockPath(), 'utf8')); }
  catch (e) { dockCfg = {}; }
  if (!dockCfg.anchors) dockCfg.anchors = {};
  if (dockCfg.enabled === undefined) dockCfg.enabled = false;

  /* Anchors used to be keyed by appLabel(), which lumps every unrecognised app
     into "somewhere". Left in place that one entry answers for all of them and
     the screen fallback never gets a look in, so it is dropped on sight. Homes
     are keyed by process name now; the recognisable old keys that happen to
     match a process name still work, the rest are simply set again. */
  if (dockCfg.anchors.somewhere) {
    delete dockCfg.anchors.somewhere;
    writeDock();
    console.log('[buddy] dock: dropped the old catch-all "somewhere" spot');
  }
  return dockCfg;
}
function writeDock() {
  try { fs.writeFileSync(dockPath(), JSON.stringify(readDock(), null, 2), 'utf8'); }
  catch (e) { console.warn('[buddy] could not save dock config —', e.message); }
}

/** Our own window handle, so focusing the pet never counts as a hop target. */
function selfHwnd() {
  if (ourHwnd !== null) return ourHwnd;
  try {
    const b = win.getNativeWindowHandle();
    ourHwnd = b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
  } catch (e) { ourHwnd = 0; }
  return ourHwnd;
}

/**
 * Is this foreground report the pet itself?
 *
 * Windows has a handle to compare against. macOS does not — getNativeWindowHandle
 * returns an NSView pointer there, which is not the window number System Events
 * reports, so comparing them would never match and the pet would chase itself.
 * It is recognised by process name instead: the bundle name once packaged, and
 * `Electron` under `npm start`.
 */
function isSelfReport(info) {
  if (info.hwnd && info.hwnd === selfHwnd()) return true;
  if (IS_MAC && info.proc) return info.proc === (app.isPackaged ? app.getName() : 'Electron');
  return false;
}

/* Physical pixels from GetWindowRect; Electron positions in DIPs. On a mixed-DPI
   desktop these are not the same number and the pet lands on the wrong monitor. */
function toDip(rect) {
  try { return screen.screenToDipRect(win, rect); } catch (e) { return rect; }
}

/**
 * The inverse of anchorToPoint: given where the pet is and what it is sitting
 * in, work out the anchor to remember.
 *
 * The nearest corner of the host decides how the offset is measured, so the pet
 * stays in *its* corner when the host is resized. Offsets are signed — clamping
 * them at zero snapped the pet flush into the corner the moment you placed it
 * even slightly over an edge, which is most of the point of a pet that perches.
 */
function measureAnchor(pet, host) {
  const right = (pet.x + pet.width / 2) > (host.x + host.width / 2);
  const bottom = (pet.y + pet.height / 2) > (host.y + host.height / 2);
  return {
    corner: (bottom ? 's' : 'n') + (right ? 'e' : 'w'),
    dx: Math.round(right ? (host.x + host.width) - (pet.x + pet.width) : pet.x - host.x),
    dy: Math.round(bottom ? (host.y + host.height) - (pet.y + pet.height) : pet.y - host.y),
  };
}

/** Where the pet should sit inside `rect`, given a remembered corner + offset. */
function anchorToPoint(anchor, rect, size) {
  const right = anchor.corner === 'ne' || anchor.corner === 'se';
  const bottom = anchor.corner === 'sw' || anchor.corner === 'se';
  const x = right ? rect.x + rect.width - size.width - anchor.dx : rect.x + anchor.dx;
  const y = bottom ? rect.y + rect.height - size.height - anchor.dy : rect.y + anchor.dy;
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * Clicking the desktop counts as a place too — it is where the pet's usual spot
 * gets set. On Windows the shell reports itself as Program Manager, or as a
 * nameless WorkerW when the wallpaper has focus.
 *
 * On macOS the desktop is Finder with no window of its own. The process name
 * alone will not do: Finder *with* a window is an ordinary file browser and
 * should get its own spot like anything else.
 */
function isDesktop(info) {
  const t = String(info.title || '').trim();
  if (IS_MAC) return info.proc === 'Finder' && t === '';
  return t === '' || t === 'Program Manager';
}

/**
 * Whichever display a rectangle is mostly on — its FULL bounds, not its work
 * area.
 *
 * The work area stops above the taskbar. Using it meant the final clamp shoved
 * the pet up by the taskbar's height on every single hop, so a spot set down
 * near the clock came back forty pixels higher and no amount of re-setting it
 * would stick. The window is always-on-top; sitting over the taskbar is a
 * perfectly good place for it to be, and it is where you put it.
 */
function displayFor(rect) {
  return screen.getDisplayNearestPoint({
    x: rect.x + (rect.width >> 1), y: rect.y + (rect.height >> 1),
  }).bounds;
}

function hopTo(target) {
  if (DEBUG) console.log('[dock] hopTo ' + target.key + ' enabled=' + readDock().enabled + ' petOrigin=' + !!petOrigin);
  if (!win || win.isDestroyed() || !readDock().enabled) return;
  if (petOrigin) return;                       // the menu is open and oversized
  const r = target.rect;
  if (!r || !r.width) return;

  const b = win.getBounds();
  const anchors = readDock().anchors;
  const own = target.desktop ? null : anchors[target.key];
  let to;

  if (own && r.width >= 120 && r.height >= 120) {
    to = anchorToPoint(own, r, b);
  } else {
    /* No home of its own. The pet goes to its usual spot on the screen rather
       than being dropped into an arbitrary corner of a window it has never met.
       Measured against the work area of whichever display the window is on, so
       "bottom right" follows you between monitors instead of stranding the pet
       on the one where you happened to set it. */
    const usual = anchors.__screen;
    if (DEBUG) console.log('[dock] no home for ' + target.key + '; usual spot = ' + JSON.stringify(usual));
    if (!usual) return;                        // nothing set yet — stay put
    to = anchorToPoint(usual, displayFor(r), b);
  }

  // keep it on an actual display even if the target straddles an edge
  const wa = displayFor(r);
  to.x = Math.max(wa.x, Math.min(to.x, wa.x + wa.width - b.width));
  to.y = Math.max(wa.y, Math.min(to.y, wa.y + wa.height - b.height));
  if (to.x === b.x && to.y === b.y) return;

  glideTo(to.x, to.y);
}

/* Teleporting reads as a glitch; a short hop reads as your friend moving. */
function glideTo(x, y) {
  if (hopTween) { clearInterval(hopTween); hopTween = null; }
  const from = win.getBounds();
  const dur = 200, t0 = Date.now();
  hopTween = setInterval(() => {
    if (!win || win.isDestroyed()) { clearInterval(hopTween); hopTween = null; return; }
    const k = Math.min(1, (Date.now() - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);          // ease out
    movingOurselves = true;
    win.setPosition(Math.round(from.x + (x - from.x) * e), Math.round(from.y + (y - from.y) * e));
    movingOurselves = false;
    if (k >= 1) { clearInterval(hopTween); hopTween = null; }
  }, 16);
}

/**
 * "Sit here" — learn the pet's current spot as home for the app you were last
 * in. Deliberately a separate action from dragging: nudging the pet aside to
 * see a button underneath should not redecorate, and because it re-hops on the
 * next focus change, an accidental drag undoes itself.
 */
function sitHere() {
  const t = lastTarget;
  if (!readDock().enabled) return { error: 'Hopping is switched off.' };
  if (!t || !t.rect || !t.rect.width) return { error: 'No window to sit in yet.' };

  /* The PET's bounds, which are not this window's bounds whenever the menu is
     up: opening it inflates the window to reading size, and the button that
     calls this lives inside that menu. Measuring the inflated box put the pet
     out by the difference between the two — up to a couple of hundred pixels,
     and never in the corner you picked.
     petOrigin is exactly the pet's geometry from the moment before the menu
     grew it, which is also the position the user dragged it to. */
  const b = (petOrigin && petOrigin.width) ? petOrigin : win.getBounds();

  /* On the desktop there is no window to sit inside, so the spot is measured
     against the screen instead and becomes the pet's usual place — where it
     goes for any app it has no home for. */
  const r = t.desktop ? displayFor(b) : t.rect;

  const anchor = measureAnchor(b, r);
  readDock().anchors[t.key] = anchor;
  writeDock();
  return { ok: true, key: t.key, anchor: anchor, desktop: !!t.desktop };
}

function forgetSpot(key) {
  delete readDock().anchors[key];
  writeDock();
}

// ---------------------------------------------------------------
//  Foreground window title — one implementation per platform
// ---------------------------------------------------------------
function pushTitle(t) {
  t = (t || '').trim();
  if (t === lastTitle) return;
  lastTitle = t;
  // gates capture: password managers and banking windows are never recorded
  capture.setWindow(t);
  if (win && !win.isDestroyed()) win.webContents.send('window-title', t);
}

/**
 * A foreground-window report from the platform watcher.
 * `hwnd` and `rect` are Windows-only for now; elsewhere only the title arrives
 * and the pet simply stays where it is.
 */
function pushWindow(info) {
  if (!info) return;
  pushTitle(info.title);
  if (!info.rect || info.minimized) return;

  /* Clicking or dragging the pet makes *it* the foreground window. Without this
     it would try to hop into itself, and "sit here" would measure the pet
     against its own frame. */
  if (isSelfReport(info)) return;

  const desktop = isDesktop(info);
  let rect = toDip(info.rect);

  /* The Windows shell hands over its own rect for the desktop, which is the
     screen. macOS reports none, because Finder genuinely has no window there —
     so fill it in here instead, where Electron's display list knows the real
     layout in DIPs and about second monitors. Without a rect the screen
     fallback anchor could never be set. */
  if (desktop && !rect.width && win && !win.isDestroyed()) rect = displayFor(win.getBounds());

  /* Whether hopping can work at all is a runtime fact, not a platform one —
     see dockState. A usable rectangle is the proof. */
  if (rect.width) geometrySeen = true;
  /* Keyed on the process, not on appLabel(). appLabel deliberately collapses
     anything it does not recognise into the single bucket "somewhere", so the
     first time you placed the pet in an unfamiliar app, *every* unfamiliar app
     inherited that spot — and the screen fallback could never fire. */
  const key = desktop ? '__screen' : (info.proc || appLabel(info.title));
  const moved = !lastTarget || lastTarget.key !== key ||
    lastTarget.rect.x !== rect.x || lastTarget.rect.y !== rect.y ||
    lastTarget.rect.width !== rect.width || lastTarget.rect.height !== rect.height;
  lastTarget = { key: key, rect: rect, title: info.title, desktop: desktop };
  if (moved) hopTo(lastTarget);
}

function startTitleWatcher() {
  if (IS_WIN) return watchWindows();
  if (IS_MAC) return watchMac();
  if (IS_LINUX) return watchLinux();
}

/**
 * `hwnd|x|y|w|h|minimised|title` from foreground.ps1.
 * The title comes last because it is the only field that can contain a pipe.
 * Anything unparseable is treated as a title-only report, which is what the
 * other platforms send anyway.
 */
function parseWindowLine(line) {
  const m = /^(-?\d+)\|(-?\d+)\|(-?\d+)\|(\d+)\|(\d+)\|([01])\|([^|]*)\|([\s\S]*)$/.exec(line || '');
  if (!m) return { title: line || '', rect: null, minimized: false, hwnd: 0, proc: '' };
  return {
    hwnd: Number(m[1]),
    rect: { x: +m[2], y: +m[3], width: +m[4], height: +m[5] },
    minimized: m[6] === '1',
    proc: m[7],
    title: m[8],
  };
}

/* Windows: one long-lived PowerShell that prints the title on change.
 *
 * TWO WAYS THIS USED TO FAIL SILENTLY, both of which look identical from the
 * outside — the pet simply stops following windows and nothing is logged:
 *
 *   1. stderr was piped and never read. An unread pipe fills at about 64KB and
 *      then the writer BLOCKS on its next write, so one chatty warning could
 *      wedge the watcher forever with no output and no error.
 *   2. there was no exit handler. If PowerShell died — policy, a bad Add-Type,
 *      anything — the feature was off until the app was restarted, and nothing
 *      said so.
 *
 * Now stderr is drained and surfaced, exit is reported, and a death is retried
 * with a backoff rather than being permanent. A feature that can turn itself
 * off should at least say that it has.
 */
let titleRetry = 0, titleRetryTimer = null;
function watchWindows() {
  /* PACKAGED PATHS. `__dirname` inside an installed build points INTO
     app.asar, which is a virtual filesystem only Node understands.
     powershell.exe is an external process and cannot read it — it exits at
     once with "the argument ... does not exist", which went to the stderr
     nobody was reading, so the feature was just quietly off.

     `npm start` never showed it: there __dirname is an ordinary directory.
     That is the whole shape of the bug — it can only appear in the build you
     ship. The script is listed in build.asarUnpack so it is written out
     alongside the archive; this rewrite is what points at the copy.

     BOTH HALVES ARE REQUIRED. Unpacking alone does not change what __dirname
     returns, and rewriting alone points at a file that was never written out.
     (And do not try to explain this in package.json — electron-builder
     validates its config against a schema and rejects unknown keys, so a
     `_comment` sibling fails the build outright.) */
  const script = path.join(__dirname, 'foreground.ps1')
    .replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  if (!fs.existsSync(script)) {
    console.warn('[buddy] foreground.ps1 missing at ' + script
      + ' — window hopping is off. Is it in build.asarUnpack?');
    return null;
  }
  let proc;
  try {
    proc = spawn('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    console.warn('[buddy] title watcher unavailable:', e.message);
    return null;
  }
  let buf = '';
  proc.stdout.on('data', chunk => {
    titleRetry = 0;                            // it spoke, so it is healthy
    buf += chunk.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) !== -1) {
      pushWindow(parseWindowLine(buf.slice(0, i).replace(/\r$/, '')));
      buf = buf.slice(i + 1);
    }
  });

  /* Drained, and reported once — the point is that it can never wedge the
     pipe, and that a failure says something. */
  let warned = false;
  proc.stderr.on('data', chunk => {
    const msg = chunk.toString('utf8').trim();
    if (msg && !warned) {
      warned = true;
      console.warn('[buddy] title watcher said:', msg.split('\n')[0]);
    }
  });

  proc.on('error', e => console.warn('[buddy] title watcher error:', e.message));
  proc.on('exit', (code, sig) => {
    if (titleStop === null) return;            // we killed it on purpose
    console.warn('[buddy] title watcher exited (code=' + code + ' sig=' + sig
      + ') — window hopping is off until it comes back');
    const wait = Math.min(30000, 1000 * Math.pow(2, titleRetry++));
    titleRetryTimer = setTimeout(() => { if (titleStop) watchWindows(); }, wait);
  });

  titleStop = () => {
    if (titleRetryTimer) { clearTimeout(titleRetryTimer); titleRetryTimer = null; }
    titleStop = null;                          // marks the exit as deliberate
    try { proc.kill(); } catch (e) { }
  };
  return titleStop;
}

/* macOS: one long-lived JXA process printing exactly the line foreground.ps1
 * prints, so parseWindowLine and everything downstream of it are shared.
 *
 * INLINED RATHER THAN SHIPPED AS A .scpt, on purpose. A script file would have
 * to be located relative to __dirname, which points INSIDE app.asar in a
 * packaged build — precisely the bug documented at length in watchWindows, and
 * one that can only appear in the build you ship. osascript takes the source on
 * argv, so there is no file to find and no asarUnpack entry to forget.
 *
 * It replaced a per-tick `execFile` that returned the title and nothing else.
 * Spawning a process six times a second to get a rectangle was never going to
 * work, and without a rectangle the pet cannot hop.
 *
 * PERMISSIONS. Needs the same Accessibility grant the key hook does. A packaged
 * build ALSO needs NSAppleEventsUsageDescription in its Info.plist or the Apple
 * events are refused outright, whatever the user has ticked — and because the
 * grant is keyed to the code signature, an unsigned build loses it on every
 * rebuild.
 *
 * 250ms against Windows' 150ms: a tick here is three Apple Event round-trips
 * into System Events rather than two syscalls in an already-running process.
 * Still comfortably inside "reaction" rather than "delay".
 */
const MAC_SCRIPT = `
ObjC.import('Foundation');
var SE = Application('System Events');
var out = $.NSFileHandle.fileHandleWithStandardOutput;
var err = $.NSFileHandle.fileHandleWithStandardError;
function write(fh, s) {
  fh.writeData($.NSString.alloc.initWithUTF8String(s + '\\n')
    .dataUsingEncoding($.NSUTF8StringEncoding));
}
var last = '', warned = false;
while (true) {
  var proc = '', title = '', x = 0, y = 0, w = 0, h = 0, min = 1;
  try {
    var p = SE.applicationProcesses.whose({ frontmost: true })[0];
    proc = p.name();
    try {
      var fw = p.windows[0];
      title = fw.name() || '';
      var pos = fw.position(), size = fw.size();
      x = Math.round(Number(pos[0])); y = Math.round(Number(pos[1]));
      w = Math.round(Number(size[0])); h = Math.round(Number(size[1]));
      min = 0;
      /* An app that answers the AX query with something non-numeric would put
         NaN on the wire, the line would miss parseWindowLine's regex, and the
         whole raw line would be taken for a window TITLE — which is the one
         string that reaches the transcript gate. Report no window instead. */
      if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) {
        x = 0; y = 0; w = 0; h = 0; min = 1;
      }
      /* Clicking the desktop makes Finder frontmost, but Finder normally has
         windows open and windows[0] returns one of them regardless — so the
         desktop read as an ordinary file browser and the usual-spot anchor
         could never be set. The desktop is Finder with nothing FOCUSED.
         A failed attribute read leaves the report untouched, so the worst case
         is the behaviour we already had rather than a window that vanishes. */
      if (proc === 'Finder') {
        var focused = true;
        try { focused = !!p.attributes.byName('AXFocusedWindow').value(); } catch (e2) { }
        if (!focused) { title = ''; x = 0; y = 0; w = 0; h = 0; }
      }
    } catch (e) {
      /* No front window. For Finder that is the desktop, which is a place the
         pet can be sent to and so must be reported rather than dropped — but
         with no rectangle, because this script is the wrong thing to ask. The
         screen bounds are filled in by pushWindow from Electron's display list,
         which knows the layout in DIPs and about more than one monitor. Any
         other app with no window stays minimised and the pet stays put. */
      if (proc === 'Finder') min = 0;
    }
  } catch (e) {
    /* Accessibility being denied does not make System Events return nothing —
       it makes every UI query THROW. Swallowed, that leaves this loop spinning
       in silence and the only symptom is a pet that never follows a window,
       which looks identical to a bug. Said once, on stderr, where watchMac
       already turns anything it hears into the permission hint. */
    if (!warned) { warned = true; write(err, 'System Events refused: ' + e.message); }
  }
  var line = [0, x, y, w, h, min, proc, title].join('|');
  if (line !== last) { last = line; write(out, line); }
  $.NSThread.sleepForTimeInterval(0.25);
}
`;

let macRetry = 0, macRetryTimer = null;
function watchMac() {
  let proc;
  try {
    proc = spawn('osascript', ['-l', 'JavaScript', '-e', MAC_SCRIPT],
      { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    console.warn('[buddy] title watcher unavailable:', e.message);
    return null;
  }

  let buf = '';
  proc.stdout.on('data', chunk => {
    macRetry = 0;                              // it spoke, so it is healthy
    buf += chunk.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) !== -1) {
      pushWindow(parseWindowLine(buf.slice(0, i).replace(/\r$/, '')));
      buf = buf.slice(i + 1);
    }
  });

  /* Drained for the same reason the Windows one is: an unread pipe fills at
     about 64KB and then wedges the writer with no output and no error. */
  let warned = false;
  proc.stderr.on('data', chunk => {
    const msg = chunk.toString('utf8').trim();
    if (msg && !warned) {
      warned = true;
      console.warn('[buddy] title watcher said:', msg.split('\n')[0]);
      console.warn('        macOS needs Accessibility permission: System Settings > Privacy & Security > Accessibility.');
      console.warn('        Without it the pet still types along, but cannot follow windows and everything scores x1.');
    }
  });

  proc.on('error', e => console.warn('[buddy] title watcher error:', e.message));
  proc.on('exit', (code, sig) => {
    if (titleStop === null) return;            // we killed it on purpose
    console.warn('[buddy] title watcher exited (code=' + code + ' sig=' + sig
      + ') — window hopping is off until it comes back');
    const wait = Math.min(30000, 1000 * Math.pow(2, macRetry++));
    macRetryTimer = setTimeout(() => { if (titleStop) watchMac(); }, wait);
  });

  titleStop = () => {
    if (macRetryTimer) { clearTimeout(macRetryTimer); macRetryTimer = null; }
    titleStop = null;                          // marks the exit as deliberate
    try { proc.kill(); } catch (e) { }
  };
  return titleStop;
}

/* Linux (X11 best-effort): xdotool if it happens to be installed. */
function watchLinux() {
  let dead = false;
  const tick = () => {
    if (dead) return;
    execFile('xdotool', ['getactivewindow', 'getwindowname'], { timeout: 2000 }, (err, stdout) => {
      if (!err && stdout) pushTitle(stdout.toString());
    });
  };
  tick();
  const id = setInterval(tick, 1500);
  titleStop = () => { dead = true; clearInterval(id); };
  return titleStop;
}

// ---------------------------------------------------------------
//  Tray
/* Global hotkeys, in order of preference.
   globalShortcut.register() returns false when another app already owns the
   combination — it does not throw — so the old try/catch around it could not
   have caught a conflict. A taken key silently did nothing, which is exactly
   what "the hotkey doesn't exist" looks like from the outside. */
const HOTKEY_CANDIDATES = {
  menu: ['Alt+Shift+B', 'Alt+Shift+F1', 'CommandOrControl+Alt+B'],
  through: ['Alt+Shift+C', 'Alt+Shift+F2', 'CommandOrControl+Alt+C'],
  sit: ['Alt+Shift+S', 'Alt+Shift+F3', 'CommandOrControl+Alt+S'],
};

/* Alt+Shift+<letter> is the combination least likely to be taken on Windows,
   and the wrong first guess on macOS — Option+Shift is a character modifier
   there, so those accelerators sit on top of Œ, Ç and Í. The Command form is
   already in every list as a fallback; on a Mac it simply goes first, so boot
   does not spend two failed registrations per hotkey getting to it. */
const HOTKEYS = {};
for (const kind in HOTKEY_CANDIDATES) {
  const list = HOTKEY_CANDIDATES[kind].slice();
  if (IS_MAC) list.unshift(list.pop());
  HOTKEYS[kind] = list;
}
const hotkey = { menu: null, through: null, sit: null };

function bindHotkey(kind, fn) {
  for (const accel of HOTKEYS[kind]) {
    let ok = false;
    try { ok = globalShortcut.register(accel, fn); } catch (e) { ok = false; }
    if (ok) {
      hotkey[kind] = accel;
      console.log('[buddy] hotkey ' + kind + ' = ' + accel);
      return accel;
    }
    console.warn('[buddy] hotkey ' + accel + ' is taken by something else, trying the next one');
  }
  console.warn('[buddy] no hotkey could be bound for ' + kind + ' — every candidate is in use');
  return null;
}
const keyHint = kind => (hotkey[kind] ? '   (' + hotkey[kind] + ')' : '   (no key free)');

// ---------------------------------------------------------------
function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Show buddy', click: () => { if (win) { win.show(); win.focus(); pinToTop(); } } },
    {
      label: 'Click-through (ignore mouse)' + keyHint('through'), type: 'checkbox', checked: clickThrough,
      click: m => setClickThrough(m.checked),
    },
    { label: 'Bring to front', click: pinToTop },
    { type: 'separator' },
    {
      label: 'Hop between windows', type: 'checkbox', checked: readDock().enabled,
      click: m => {
        readDock().enabled = m.checked;
        writeDock();
        if (win && !win.isDestroyed()) win.webContents.send('dock-changed', dockState());
        if (m.checked && lastTarget) hopTo(lastTarget);
      },
    },
    {
      label: 'Sit here' + keyHint('sit'), enabled: readDock().enabled,
      click: () => { const r = sitHere(); if (win) win.webContents.send('dock-sat', r); },
    },
    { type: 'separator' },
    { label: 'Toggle menu' + keyHint('menu'), click: () => win && win.webContents.send('toggle-menu') },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } },
  ]);
}
/**
 * The tray icon, per platform.
 *
 * macOS and Linux cannot use the .ico: Electron's nativeImage only decodes ICO
 * on Windows, so `new Tray` was handed an empty image and threw straight into
 * the catch below. The tray has therefore been silently absent on both — which
 * is precisely what "tray is a nicety, not a requirement" was hiding.
 *
 * The macOS menu bar wants a TEMPLATE image: black plus alpha, named
 * `…Template.png`, which is the cue for Electron to let the system recolour it
 * for light and dark menu bars. A colour icon is not a substitute — it will not
 * invert, and it will look wrong in half of all appearances.
 */
function trayImage() {
  const asset = f => path.join(__dirname, '..', 'assets', f);
  if (IS_WIN) return asset('icon.ico');

  /* nativeImage finds the @2x sibling by itself as long as it sits next to the
     file it was handed, so only the 1x path is named here. */
  const template = asset('trayTemplate.png');
  if (!fs.existsSync(template)) return null;
  const img = nativeImage.createFromPath(template);
  if (img.isEmpty()) return null;
  img.setTemplateImage(true);          // no-op off macOS
  return img;
}

function createTray() {
  const image = trayImage();
  if (!image) {
    console.warn('[buddy] no tray icon for this platform — assets/trayTemplate.png is missing or unreadable.');
    console.warn('        Wanted: 16x16, plus a 32x32 trayTemplate@2x.png beside it. Black + alpha only.');
    console.warn('        assets/icon.ico cannot stand in — it is a filled tile, so its silhouette is a solid square.');
    return;
  }
  try {
    tray = new Tray(image);
    tray.setToolTip('Typagotchi');
    tray.setContextMenu(buildTrayMenu());
    tray.on('double-click', () => { if (win) { win.show(); win.focus(); pinToTop(); } });
  } catch (e) {
    console.warn('[buddy] tray unavailable —', e.message);    // a nicety, but say so
  }
}

function setClickThrough(v) {
  clickThrough = !!v;
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(clickThrough, { forward: true });
    // The renderer needs the key to name it in the reminder toast: once clicks
    // pass through, this hotkey and the tray are the only ways back.
    win.webContents.send('click-through', clickThrough, hotkey.through);
  }
  if (tray) tray.setContextMenu(buildTrayMenu());
}

// ---------------------------------------------------------------
//  IPC
// ---------------------------------------------------------------
ipcMain.on('set-always-on-top', (_e, v) => {
  if (!win) return;
  if (v) { pinToTop(); startSticky(); }
  else { win.setAlwaysOnTop(false); stopSticky(); }
});
ipcMain.on('pin-to-top', pinToTop);
ipcMain.on('set-click-through', (_e, v) => setClickThrough(v));
ipcMain.on('request-title', () => {
  if (win && !win.isDestroyed()) win.webContents.send('window-title', lastTitle);
});
/* Where the pet was sitting before the menu grew the window over it. */
let petOrigin = null;
let movingOurselves = false;

/**
 * Keep the whole window inside the display it is on.
 *
 * setSize() grows from the existing top-left corner, so opening the menu while
 * the pet sat near the bottom of the screen pushed the tabs and the close
 * button off the edge, where they cannot be clicked at all. If the window is
 * larger than the work area we pin the top-left and let it overflow down —
 * the tabs matter more than the footer.
 */
function clampOnScreen() {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  const wa = screen.getDisplayNearestPoint({
    x: b.x + Math.round(b.width / 2), y: b.y + Math.round(b.height / 2),
  }).workArea;
  const x = Math.max(wa.x, Math.min(b.x, wa.x + wa.width - b.width));
  const y = Math.max(wa.y, Math.min(b.y, wa.y + wa.height - b.height));
  if (x === b.x && y === b.y) return;
  movingOurselves = true;
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: b.width, height: b.height });
  movingOurselves = false;
}

ipcMain.on('resize-for-scale', (_e, scale, w, h, chrome, forMenu) => {
  if (!win) return;
  const width = Math.max(240, Math.round(w * scale));
  const height = Math.max(260, Math.round(h * scale) + (chrome || 0));

  if (forMenu) {
    /* Remember where the pet was so closing the menu puts it back — and how big
       it was, because "sit here" has to measure the PET against the window it
       is sitting in, and by the time anyone can press that button this window
       has been inflated to menu size. Captured here because this is the last
       moment the bounds still describe the pet. */
    if (!petOrigin) petOrigin = win.getBounds();
    win.setSize(width, height);
  } else {
    win.setSize(width, height);
    if (petOrigin) {
      movingOurselves = true;
      win.setPosition(petOrigin.x, petOrigin.y);
      movingOurselves = false;
      petOrigin = null;
    }
  }
  clampOnScreen();
});
ipcMain.on('win-minimize', () => win && win.minimize());
ipcMain.on('win-close', () => { app.isQuitting = true; app.quit(); });
/**
 * What to register in the start-up list.
 *
 * `args: []` used to be passed here, which is why enabling it launched
 * Electron's welcome screen at every login instead of the companion: when the
 * app is not packaged, process.execPath *is* electron.exe, and electron.exe
 * with no path argument has nothing to run but its own demo page.
 *
 * The registry value name is left at Electron's default deliberately. Giving it
 * a prettier one would mean switching the toggle off removed the new entry and
 * left any older, broken one behind — booting the welcome screen forever, with
 * nothing in the app to turn it off.
 */
function loginItemOptions(open) {
  return {
    openAtLogin: !!open,
    path: process.execPath,
    /* The folder holding package.json, worked out from this file rather than
       from app.getAppPath(). getAppPath() reports whatever directory Electron
       was pointed at, so running a script out of tools/ registers tools/ as the
       app — which would start something that is not the companion. */
    args: app.isPackaged ? [] : [path.resolve(__dirname, '..')],
  };
}

ipcMain.on('set-login-item', (_e, v) => syncLoginItem(!!v));

/**
 * Make the machine agree with the setting.
 *
 * Two reasons this is asserted on every launch rather than only when the toggle
 * is touched. Anyone who switched it on before the fix has an entry that opens
 * Electron's welcome screen, and would have no way to tell — the app looks fine,
 * the wrong thing starts at login. And the entry can go missing behind the app's
 * back, at which point the setting says one thing and Windows does another.
 */
function syncLoginItem(want) {
  try {
    const on = app.getLoginItemSettings().openAtLogin ||
      app.getLoginItemSettings(loginItemOptions(true)).openAtLogin;
    if (want === undefined) want = on;
    if (on === want && !app.getLoginItemSettings().openAtLogin) return;   // already correct
    app.setLoginItemSettings(loginItemOptions(want));
    console.log('[buddy] start-up entry ' + (want ? 'set to launch the app' : 'removed'));
  } catch (e) {
    console.warn('[buddy] could not reconcile the start-up entry —', e.message);
  }
}
function dockState() {
  const c = readDock();
  return {
    enabled: c.enabled,
    anchors: c.anchors,
    /* Windows always has geometry, so it says so before the first window is
       ever focused and the toggle never flickers. Everywhere else this is
       earned: a Mac with Accessibility denied reports nothing at all, and
       offering a feature there that cannot work is worse than not offering it.
       Linux gets it for free if watchLinux ever learns getwindowgeometry. */
    supported: IS_WIN || geometrySeen,
    current: lastTarget ? { key: lastTarget.key, title: lastTarget.title, desktop: !!lastTarget.desktop } : null,
    hotkey: hotkey.sit,
  };
}
ipcMain.handle('dock-state', () => dockState());
ipcMain.handle('dock-sit', () => {
  const r = sitHere();
  if (tray) tray.setContextMenu(buildTrayMenu());
  return r;
});
ipcMain.on('dock-enable', (_e, on) => {
  readDock().enabled = !!on;
  writeDock();
  if (tray) tray.setContextMenu(buildTrayMenu());
  if (on && lastTarget) hopTo(lastTarget);
});
ipcMain.on('dock-forget', (_e, key) => { forgetSpot(key); });

ipcMain.handle('get-info', () => ({
  os: process.platform, hookActive: !!keyHook, hookError: hookError, version: app.getVersion(),
  hotkeys: { menu: hotkey.menu, through: hotkey.through, sit: hotkey.sit },
}));

/* ---- the local writer ---- */
/*
   Which model to use is remembered here rather than in the save file, because
   it is a fact about this machine, not about your collection: a path like
   D:\models\qwen.gguf means nothing on someone else's computer, and carrying it
   through a .buddysave export would be wrong. Previously it was held only in
   memory, so picking your own .gguf lasted until you quit.
*/
function museConfigPath() { return path.join(app.getPath('userData'), 'muse.json'); }

function readMuseConfig() {
  try { return JSON.parse(fs.readFileSync(museConfigPath(), 'utf8')) || {}; }
  catch (e) { return {}; }
}
function writeMuseConfig(patch) {
  const cfg = Object.assign(readMuseConfig(), patch);
  try { fs.writeFileSync(museConfigPath(), JSON.stringify(cfg, null, 2), 'utf8'); }
  catch (e) { console.warn('[buddy] could not save muse config —', e.message); }
  return cfg;
}

function ensureMuse() {
  if (!muse) {
    muse = new Muse({
      modelDir: path.join(app.getPath('userData'), 'models'),
      personaDir: path.join(__dirname, 'muse', 'personas'),
    });
    const cfg = readMuseConfig();
    if (cfg.modelId) muse.modelId = cfg.modelId;
    // only if it is still there — an external drive may not be plugged in
    if (cfg.modelPath && fs.existsSync(cfg.modelPath)) muse.modelPath = cfg.modelPath;
    else if (cfg.modelPath) console.warn('[buddy] saved model is missing: ' + cfg.modelPath);
    if (muse.hasModel()) console.log('[buddy] muse: using ' + muse.resolvedPath());
  }
  return muse;
}

ipcMain.handle('muse-status', () => {
  const s = ensureMuse().status();
  s.capture = capture.stats();
  s.captureEnabled = capture.enabled;
  return s;
});
ipcMain.on('muse-enable', (_e, on) => {
  capture.setEnabled(on);
  console.log('[buddy] muse: capture ' + (on ? 'enabled' : 'disabled and cleared'));
});
ipcMain.on('muse-set-model', (_e, id) => {
  ensureMuse().modelId = id;
  writeMuseConfig({ modelId: id });
});
ipcMain.on('muse-forget', () => { capture.clear(); });
ipcMain.on('muse-reload-personas', () => { ensureMuse().reloadPersonas(); });

ipcMain.handle('muse-download', async (_e, modelId) => {
  try {
    const m = ensureMuse();
    const file = await m.download(modelId, p => {
      if (win && !win.isDestroyed()) win.webContents.send('muse-progress', p);
    });
    return { ok: true, path: file };
  } catch (e) { return { error: String(e && e.message || e) }; }
});

ipcMain.handle('muse-pick-model', async () => {
  try {
    const r = await dialog.showOpenDialog(win, {
      title: 'Choose a GGUF model file',
      properties: ['openFile'],
      filters: [{ name: 'GGUF model', extensions: ['gguf'] }],
    });
    if (r.canceled || !r.filePaths.length) return { canceled: true };
    ensureMuse().modelPath = r.filePaths[0];
    writeMuseConfig({ modelPath: r.filePaths[0] });     // survives a restart now
    return { ok: true, path: r.filePaths[0] };
  } catch (e) { return { error: String(e && e.message || e) }; }
});

/* The only thing that leaves this handler is the finished entry — prose the
   model wrote about the session, never the transcript it was shown. */
ipcMain.handle('muse-write', async (_e, speciesId, ctx) => {
  if (!capture.enabled) return { skipped: 'disabled' };
  if (!capture.hasMaterial()) return { skipped: 'not enough typing' };
  const m = ensureMuse();
  if (!m.hasModel()) return { skipped: 'no model' };
  const segments = capture.transcript();
  const text = await m.write(speciesId, Object.assign({}, ctx, {
    segments: segments,
    apps: Array.from(new Set(segments.map(s => s.app))),
    noise: capture.noise(),          // stretches that were not language
  }));
  return text ? { ok: true, text: text } : { skipped: m.lastError || 'nothing written' };
});

/* ---- save files ---- */
ipcMain.handle('save-to-file', async (_e, json) => {
  try {
    const stamp = new Date().toISOString().slice(0, 10);
    const r = await dialog.showSaveDialog(win, {
      title: 'Export Typing Buddy save',
      defaultPath: `typing-buddy-${stamp}.buddysave`,
      filters: [{ name: 'Typing Buddy save', extensions: ['buddysave', 'json'] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, json, 'utf8');
    return { ok: true, path: r.filePath };
  } catch (e) { return { error: String(e.message || e) }; }
});
ipcMain.handle('load-from-file', async () => {
  try {
    const r = await dialog.showOpenDialog(win, {
      title: 'Import Typing Buddy save',
      properties: ['openFile'],
      filters: [{ name: 'Typing Buddy save', extensions: ['buddysave', 'json'] }],
    });
    if (r.canceled || !r.filePaths.length) return { canceled: true };
    return { ok: true, json: fs.readFileSync(r.filePaths[0], 'utf8'), path: r.filePaths[0] };
  } catch (e) { return { error: String(e.message || e) }; }
});

// ---------------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); pinToTop(); } });

  app.whenReady().then(() => {
    createWindow();
    startKeyHook();
    startTitleWatcher();
    createTray();
    syncLoginItem();
    startSticky();
    bindHotkey('menu', () => {
      if (!win) return;
      win.show(); win.focus(); pinToTop();
      win.webContents.send('toggle-menu');
    });
    bindHotkey('through', () => setClickThrough(!clickThrough));
    bindHotkey('sit', () => {
      const r = sitHere();
      if (win && !win.isDestroyed()) win.webContents.send('dock-sat', r);
    });
    if (tray) tray.setContextMenu(buildTrayMenu());   // labels now know their keys
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });

  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    stopSticky();
    try { globalShortcut.unregisterAll(); } catch (e) { }
    stopKeyHook();
    capture.clear();
    try { if (muse) muse.dispose(); } catch (e) { }
    try { if (titleStop) titleStop(); } catch (e) { }
  });
}
