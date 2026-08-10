/* =============================================================
   preload.js — the only bridge between main and the page.
   Deliberately tiny: a few one-way sends and some event streams.
   ============================================================= */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('buddy', {
  debug: process.argv.includes('--buddy-debug'),

  // event streams
  onGlobalKey(cb) { ipcRenderer.on('key', (_e, p) => cb(p)); },
  onWindowTitle(cb) { ipcRenderer.on('window-title', (_e, t) => cb(t)); },
  onHookError(cb) { ipcRenderer.on('hook-error', (_e, m) => cb(m)); },
  onPlatform(cb) { ipcRenderer.on('platform', (_e, p) => cb(p)); },
  onToggleMenu(cb) { ipcRenderer.on('toggle-menu', () => cb()); },
  onClickThrough(cb) { ipcRenderer.on('click-through', (_e, v, key) => cb(v, key)); },

  // window
  setAlwaysOnTop(v) { ipcRenderer.send('set-always-on-top', v); },
  pinToTop() { ipcRenderer.send('pin-to-top'); },
  setClickThrough(v) { ipcRenderer.send('set-click-through', v); },
  setLaunchOnLogin(v) { ipcRenderer.send('set-login-item', v); },
  resizeForScale(scale, w, h, chrome, forMenu) {
    ipcRenderer.send('resize-for-scale', scale, w, h, chrome, !!forMenu);
  },
  minimize() { ipcRenderer.send('win-minimize'); },
  close() { ipcRenderer.send('win-close'); },
  requestTitle() { ipcRenderer.send('request-title'); },

  // hopping between windows
  dockState() { return ipcRenderer.invoke('dock-state'); },
  dockSit() { return ipcRenderer.invoke('dock-sit'); },
  dockEnable(on) { ipcRenderer.send('dock-enable', on); },
  dockForget(key) { ipcRenderer.send('dock-forget', key); },
  onDockSat(cb) { ipcRenderer.on('dock-sat', (_e, r) => cb(r)); },
  onDockChanged(cb) { ipcRenderer.on('dock-changed', (_e, s) => cb(s)); },

  // the local writer (opt-in; see main/muse/)
  museStatus() { return ipcRenderer.invoke('muse-status'); },
  museEnable(on) { ipcRenderer.send('muse-enable', on); },
  museSetModel(id) { ipcRenderer.send('muse-set-model', id); },
  museForget() { ipcRenderer.send('muse-forget'); },
  museReloadPersonas() { ipcRenderer.send('muse-reload-personas'); },
  museDownload(id) { return ipcRenderer.invoke('muse-download', id); },
  musePickModel() { return ipcRenderer.invoke('muse-pick-model'); },
  museWrite(species, ctx) { return ipcRenderer.invoke('muse-write', species, ctx); },
  onMuseProgress(cb) { ipcRenderer.on('muse-progress', (_e, p) => cb(p)); },

  // data
  info() { return ipcRenderer.invoke('get-info'); },
  saveToFile(json) { return ipcRenderer.invoke('save-to-file', json); },
  loadFromFile() { return ipcRenderer.invoke('load-from-file'); },
});
