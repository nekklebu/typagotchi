/* =============================================================
   studio-shot.js — load the studio in a real window and photograph it
   -------------------------------------------------------------
     node_modules/electron/dist/electron.exe tools/studio-shot.js

   The in-app preview pane serves a stale snapshot of the project, so
   this loads studio/index.html in an actual Chromium window, drives
   it, and writes a PNG. Also dumps whatever the page reports about
   itself, which is the part that catches wiring mistakes.
   ============================================================= */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const OUT = process.env.SHOT_OUT || path.join(ROOT, 'studio-shot.png');
const LOAD = process.env.SHOT_LOAD || '';        // friend id to open first

app.disableHardwareAcceleration();
setTimeout(() => { console.log('TIMEOUT'); app.exit(4); }, 120000).unref();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1500, height: 980, show: false,
    backgroundColor: '#15121e',
    webPreferences: { contextIsolation: true, nodeIntegration: false, offscreen: false },
  });

  win.webContents.on('console-message', (_e, level, msg, line, src) => {
    if (level >= 2) console.log('[page] ' + msg + '  (' + String(src).split(/[\\/]/).pop() + ':' + line + ')');
  });

  await win.loadFile(path.join(ROOT, 'studio', 'index.html'));
  /* An unshown window does not composite, and capturePage then hands back a
     stale frame — the first run photographed the blank document while the page
     had already loaded Momo. showInactive() gets it compositing without
     stealing focus. */
  win.showInactive();
  await new Promise(r => setTimeout(r, 900));

  if (LOAD) {
    await win.webContents.executeJavaScript(
      'document.getElementById("libSel").value=' + JSON.stringify(LOAD) +
      ';document.getElementById("libSel").onchange();true');
    await new Promise(r => setTimeout(r, 700));
  }

  const report = await win.webContents.executeJavaScript(`(() => {
    const q = s => document.querySelectorAll(s).length;
    return {
      booted: !!(window.TB && TB.studio),
      library: window.TB && TB.LIBRARY ? Object.keys(TB.LIBRARY).length : 0,
      docLayers: TB.doc ? TB.doc.LAYERS : null,
      layerTabs: [...document.querySelectorAll('#layers .layer')].map(b => b.textContent),
      counts: { tools: q('#tools .tool'), paints: q('#paints .swatch'),
                palettes: q('#palSel option'), hats: q('#hatSel option'),
                library: q('#libSel option') },
      title: document.getElementById('title').textContent,
      sockets: document.getElementById('sock').textContent,
      status: document.getElementById('status').textContent,
      previewInk: (() => {
        const c = document.getElementById('preview');
        const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++;
        return n;                                  // non-transparent pixels drawn
      })(),
    };
  })()`);
  console.log(JSON.stringify(report, null, 2));

  await new Promise(r => setTimeout(r, 600));      // a few more composited frames
  const img = await win.webContents.capturePage();
  fs.writeFileSync(OUT, img.toPNG());
  console.log('wrote ' + OUT);
  app.exit(report.booted && report.previewInk > 500 ? 0 : 3);
}).catch(e => { console.log('ERROR: ' + e.message + '\n' + e.stack); app.exit(5); });
