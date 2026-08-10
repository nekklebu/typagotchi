/* =============================================================
   app.js — Typagotchi Friend Studio
   -------------------------------------------------------------
   A standalone tool. It is not part of the game and the game does
   not know it exists; it borrows the game's art modules so that a
   friend drawn here goes through exactly the pipeline a built-in
   one does — same outline pass, same shading, same palettes, same
   accessory fitting. Preview is the real renderer, not an
   approximation of it.
   ============================================================= */
(function (TB) {
  'use strict';
  const P = TB.px, S = P.S, SP = TB.species, D = TB.doc;
  const el = id => document.getElementById(id);

  const App = {
    doc: null,
    editor: null,
    previewId: 'studio0',
    previewN: 0,
    anim: null,
    pose: null,
    equip: { hat: null, neck: null, face: null, desk: null },
    palette: 'ginger',
    playing: true,
    dirty: true,
  };

  // ---------------------------------------------------------------
  function boot() {
    App.editor = new TB.Editor(el('grid'), { onChange: onEdit });
    App.anim = new TB.anim.Animator();
    TB.render.init(el('preview'));
    TB.render.setScale(4);

    buildPaints();
    buildTools();
    buildPanels();
    buildLibrary();

    load(D.blank());
    requestAnimationFrame(tick);
    window.addEventListener('keydown', onKey);
    status('Ready. Draw flat — outline and shading are added for you.');
  }

  function load(doc) {
    App.doc = doc;
    App.palette = doc.pal || 'ginger';
    App.editor.lut = TB.palettes.resolve(App.palette);
    App.editor.setDoc(doc);
    syncFields();
    onEdit('art');
  }

  /* Every art change mints a fresh species id. The renderer caches a built rig
     per species, and a friend under construction changes on every stroke. */
  function onEdit(what) {
    if (what === 'paint') { syncPaint(); return; }
    App.dirty = true;
    syncMeta();
  }

  function rebuild() {
    if (!App.dirty) return;
    App.dirty = false;
    const prev = App.previewId;
    App.previewId = 'studio' + (++App.previewN);
    delete SP.SPECIES[prev];
    TB.render.invalidate(prev);
    const sp = D.toSpecies(App.doc);
    sp.id = App.previewId;
    SP.SPECIES[App.previewId] = sp;
    TB.render.invalidate(App.previewId);
    try {
      const rig = SP.build(sp);
      showSockets(rig.sk);
    } catch (e) { status('Build failed: ' + e.message, true); }
  }

  // ---- the live friend --------------------------------------------
  let last = 0;
  function tick(t) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (t - last) / 1000 || 0);
    last = t;
    rebuild();
    const sp = SP.SPECIES[App.previewId];
    if (!sp) return;
    App.pose = App.playing ? App.anim.update(dt, sp, {}) : (App.pose || TB.anim.rest());
    try {
      TB.render.draw({
        species: App.previewId,
        palette: App.palette,
        backdrop: el('bgSel') ? el('bgSel').value : 'none',
        equip: App.equip,
        anim: App.pose,
        fx: App.playing ? App.anim.fx : [],
        floaters: [],
        keyGlow: App.anim.keyGlow,
        hour: +el('hourSel').value,
      }, App.anim.t);
    } catch (e) {
      status('Render failed: ' + e.message, true);
    }
  }

  // ---- left rail: paints + tools -----------------------------------
  function buildPaints() {
    const wrap = el('paints');
    wrap.innerHTML = '';
    for (const p of D.PAINTS) {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.slot = p.slot;
      b.title = p.name + '   [' + p.key + ']';
      const chip = document.createElement('i');
      chip.style.background = p.slot === S.EMPTY ? 'transparent' : TB.palettes.resolve(App.palette)[p.slot];
      if (p.slot === S.EMPTY) chip.className = 'empty';
      b.appendChild(chip);
      b.appendChild(Object.assign(document.createElement('span'), { textContent: p.name }));
      b.onclick = () => { App.editor.paint = p.slot; syncPaint(); };
      wrap.appendChild(b);
    }
    syncPaint();
  }
  function syncPaint() {
    const lut = TB.palettes.resolve(App.palette);
    document.querySelectorAll('#paints .swatch').forEach(b => {
      const slot = +b.dataset.slot;
      b.classList.toggle('on', slot === App.editor.paint);
      const chip = b.querySelector('i');
      if (slot !== S.EMPTY) chip.style.background = lut[slot];
    });
  }

  function buildTools() {
    const wrap = el('tools');
    wrap.innerHTML = '';
    const ICON = { pencil: '✎', eraser: '⌫', fill: '🪣', line: '╱', rect: '▭', ellipse: '◯', picker: '💉' };
    for (const t of TB.Editor.TOOLS) {
      const b = document.createElement('button');
      b.className = 'tool';
      b.textContent = ICON[t] || t[0];
      b.title = t;
      b.dataset.tool = t;
      b.onclick = () => { App.editor.tool = t; syncTools(); };
      wrap.appendChild(b);
    }
    syncTools();

    el('mirror').onchange = e => { App.editor.mirror = e.target.checked; App.editor.render(); };
    el('onion').onchange = e => { App.editor.onion = e.target.checked; App.editor.render(); };
    el('guides').onchange = e => { App.editor.guides = e.target.checked; App.editor.render(); };
    el('gridChk').onchange = e => { App.editor.grid = e.target.checked; App.editor.render(); };
    el('brush').oninput = e => { App.editor.size = +e.target.value; el('brushVal').textContent = e.target.value; };
    el('zoom').oninput = e => {
      App.editor.zoom = +e.target.value;
      el('zoomVal').textContent = e.target.value + '×';
      App.editor.resize(); App.editor.render();
    };
    el('undo').onclick = () => App.editor.undo();
    el('redo').onclick = () => App.editor.redo();
    el('clearLayer').onclick = () => {
      App.editor.push();
      App.editor.buf().d.fill(0);
      App.editor.commit();
    };
  }
  function syncTools() {
    document.querySelectorAll('#tools .tool').forEach(b =>
      b.classList.toggle('on', b.dataset.tool === App.editor.tool));
  }

  // ---- layer tabs ---------------------------------------------------
  function buildLayers() {
    const wrap = el('layers');
    wrap.innerHTML = '';
    const HELP = D.LAYER_HELP;
    for (const k of D.LAYERS) {
      const b = document.createElement('button');
      b.className = 'layer' + (k === App.editor.layer ? ' on' : '');
      b.textContent = k.replace('Detail', ' ink');
      b.title = HELP[k];
      if (D.isEmpty(App.doc.layers[k])) b.classList.add('blank');
      b.onclick = () => { App.editor.layer = k; buildLayers(); App.editor.render(); el('layerHelp').textContent = HELP[k]; };
      wrap.appendChild(b);
    }
    el('layerHelp').textContent = HELP[App.editor.layer];
  }

  // ---- right rail ---------------------------------------------------
  function buildPanels() {
    // palettes
    const pal = el('palSel');
    for (const p of TB.palettes.LIST) pal.appendChild(new Option(p.name, p.id));
    pal.value = App.palette;
    pal.onchange = () => {
      App.palette = pal.value;
      App.editor.lut = TB.palettes.resolve(App.palette);
      App.editor.render(); syncPaint();
    };

    // accessory try-on, so you can check a hat fits before you ship the friend
    for (const [slot, id] of [['hat', 'hatSel'], ['neck', 'neckSel'], ['face', 'faceSel']]) {
      const sel = el(id);
      sel.appendChild(new Option('— none —', ''));
      for (const key in TB.acc.SLOTS[slot]) sel.appendChild(new Option(TB.acc.SLOTS[slot][key].name, key));
      sel.onchange = () => { App.equip[slot] = sel.value || null; };
    }
    const bg = el('bgSel');
    for (const k in TB.render.BACKDROPS) bg.appendChild(new Option(k, k));
    bg.value = 'none';

    el('playChk').onchange = e => { App.playing = e.target.checked; };
    el('hourSel').oninput = e => { el('hourVal').textContent = e.target.value + ':00'; };

    // identity + metrics
    const bindText = (id, key) => {
      el(id).oninput = e => {
        if (key === 'id') e.target.value = e.target.value.replace(/[^a-z0-9_]/gi, '').toLowerCase();
        App.doc[key] = e.target.value;
        syncMeta();
      };
    };
    bindText('fName', 'name'); bindText('fKind', 'kind');
    bindText('fBlurb', 'blurb'); bindText('fId', 'id');

    const bindNum = (id, key) => {
      el(id).oninput = e => {
        App.doc.face[key] = +e.target.value;
        el(id + 'Val').textContent = e.target.value;
        App.editor.render(); App.dirty = true;
      };
    };
    bindNum('mEyeY', 'eyeY'); bindNum('mEyeGap', 'eyeGap');
    bindNum('mMouthY', 'mouthY'); bindNum('mBrowY', 'browY');
    el('mEyeScale').oninput = e => {
      App.doc.face.eyeScale = +e.target.value;
      el('mEyeScaleVal').textContent = e.target.value;
      App.dirty = true;
    };
    el('mEarTop').oninput = e => {
      App.doc.earTop = +e.target.value;
      el('mEarTopVal').textContent = e.target.value;
      App.dirty = true;
    };

    for (const [id, key, list] of [
      ['sEyes', 'eyes', Object.keys(TB.faces.EYES)],
      ['sMouth', 'mouth', Object.keys(TB.faces.MOUTHS)],
      ['sArm', 'arm', Object.keys(SP.ARMS)],
    ]) {
      const sel = el(id);
      for (const k of list) sel.appendChild(new Option(k, k));
      sel.onchange = () => { App.doc[key] = sel.value; App.dirty = true; };
    }
    el('sHeadTop').onchange = e => { App.doc.frontIsHeadTop = e.target.checked; App.dirty = true; };

    // files
    el('btnNew').onclick = () => { if (confirm('Start a new friend? Unsaved work is lost.')) load(D.blank()); };
    el('btnSave').onclick = save;
    el('btnOpen').onclick = () => el('fileIn').click();
    el('fileIn').onchange = openFile;
    el('btnSource').onclick = copySource;
    el('btnPng').onclick = exportPng;
  }

  function buildLibrary() {
    const sel = el('libSel');
    sel.appendChild(new Option('— start from a friend —', ''));
    // the exported library if it is present, otherwise whatever the game defines
    const lib = TB.LIBRARY || null;
    if (lib) {
      for (const k in lib) sel.appendChild(new Option(lib[k].name + '  (' + lib[k].kind + ')', k));
    } else {
      for (const k of SP.ORDER) sel.appendChild(new Option(SP.SPECIES[k].name + '  (' + SP.SPECIES[k].kind + ')', k));
    }
    sel.onchange = () => {
      if (!sel.value) return;
      const doc = lib ? D.decode(JSON.parse(JSON.stringify(lib[sel.value]))) : D.fromSpecies(sel.value);
      if (!doc) return;
      load(doc);
      status('Loaded ' + doc.name + '. Saving will not touch the game — this is a copy.');
      sel.value = '';
    };
  }

  // ---- readouts -----------------------------------------------------
  function showSockets(sk) {
    if (!sk) return;
    el('sock').innerHTML =
      '<b>crown</b> ' + sk.crownY + '  <b>eye</b> ' + sk.eyeY + '  <b>neck</b> ' + sk.neckY +
      '  <b>width</b> ±' + sk.rx + (sk.eyesOccluded ? '  <b>eyes covered by front layer</b>' : '');
  }

  function syncMeta() {
    if (!App.doc) return;
    el('title').textContent = App.doc.name || 'Untitled';
    buildLayers();
  }

  function syncFields() {
    const d = App.doc;
    el('fName').value = d.name; el('fKind').value = d.kind;
    el('fBlurb').value = d.blurb; el('fId').value = d.id;
    const num = (id, v) => { el(id).value = v; el(id + 'Val').textContent = v; };
    num('mEyeY', d.face.eyeY); num('mEyeGap', d.face.eyeGap);
    num('mMouthY', d.face.mouthY); num('mBrowY', d.face.browY);
    num('mEyeScale', d.face.eyeScale); num('mEarTop', d.earTop);
    el('sEyes').value = d.eyes; el('sMouth').value = d.mouth; el('sArm').value = d.arm;
    el('sHeadTop').checked = !!d.frontIsHeadTop;
    el('palSel').value = d.pal || 'ginger';
  }

  function status(msg, bad) {
    const s = el('status');
    s.textContent = msg;
    s.className = bad ? 'bad' : '';
  }

  // ---- files --------------------------------------------------------
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function save() {
    const json = JSON.stringify(D.encode(App.doc), null, 2);
    download((App.doc.id || 'friend') + '.friend.json', json);
    status('Saved ' + App.doc.id + '.friend.json');
  }

  function openFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        load(D.decode(JSON.parse(r.result)));
        status('Opened ' + f.name);
      } catch (err) { status('Could not read that file: ' + err.message, true); }
    };
    r.readAsText(f);
    e.target.value = '';
  }

  function copySource() {
    const src = D.toSource(App.doc);
    el('srcBox').value = src;
    el('srcWrap').classList.remove('hidden');
    el('srcBox').select();
    try {
      document.execCommand('copy');
      status('Species source copied — paste it into src/js/art/species.js');
    } catch (e) { status('Select the text below and copy it.'); }
  }

  function exportPng() {
    const url = TB.render.thumbnail(App.previewId, App.palette, App.equip, 6);
    const a = document.createElement('a');
    a.href = url; a.download = (App.doc.id || 'friend') + '.png';
    a.click();
  }

  // ---- keyboard -----------------------------------------------------
  function onKey(e) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.shiftKey ? App.editor.redo() : App.editor.undo(); e.preventDefault(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { App.editor.redo(); e.preventDefault(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 's') { save(); e.preventDefault(); return; }
    const TOOLKEY = { b: 'pencil', e: 'eraser', g: 'fill', l: 'line', r: 'rect', o: 'ellipse', i: 'picker' };
    if (TOOLKEY[k]) { App.editor.tool = TOOLKEY[k]; syncTools(); return; }
    if (k === 'm') { el('mirror').checked = !el('mirror').checked; el('mirror').onchange({ target: el('mirror') }); return; }
    for (const p of D.PAINTS) if (p.key === e.key) { App.editor.paint = p.slot; syncPaint(); return; }
    const li = D.LAYERS.indexOf(App.editor.layer);
    if (k === '[' && li > 0) { App.editor.layer = D.LAYERS[li - 1]; buildLayers(); App.editor.render(); }
    if (k === ']' && li < D.LAYERS.length - 1) { App.editor.layer = D.LAYERS[li + 1]; buildLayers(); App.editor.render(); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  TB.studio = App;
})(window.TB = window.TB || {});
