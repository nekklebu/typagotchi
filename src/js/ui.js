/* =============================================================
   ui.js — menus, wardrobe, crate ceremony, toasts
   ============================================================= */
(function (TB) {
  'use strict';
  const el = id => document.getElementById(id);
  const h = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html !== undefined) n.innerHTML = html;
    return n;
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = n => {
    n = Math.round(n);
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(1) + 'k';
    return n.toLocaleString();
  };
  const dur = ms => {
    const s = Math.floor(ms / 1000);
    if (s < 60) return s + 's';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    const hh = Math.floor(s / 3600);
    return hh >= 24 ? Math.floor(hh / 24) + 'd ' + (hh % 24) + 'h' : hh + 'h ' + Math.floor((s % 3600) / 60) + 'm';
  };

  let App = null, currentTab = 'friends';
  const thumbCache = {};

  function thumb(speciesId, paletteId, equip) {
    const key = speciesId + '|' + paletteId + '|' + JSON.stringify(equip || {});
    if (!thumbCache[key]) thumbCache[key] = TB.render.thumbnail(speciesId, paletteId, equip, 1);
    return thumbCache[key];
  }
  function clearThumbs() { for (const k in thumbCache) delete thumbCache[k]; }

  // ================================================================
  //  TOASTS
  // ================================================================
  function toast(msg, kind, ms) {
    const t = h('div', 'toast ' + (kind || ''), esc(msg));
    el('toasts').appendChild(t);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 320);
    }, ms || 2600);
  }

  // ================================================================
  //  MENU SHELL
  // ================================================================
  function open(tab) {
    const wasClosed = !isOpen();
    const prevTab = currentTab;
    currentTab = tab || currentTab;
    el('overlay').classList.remove('hidden');
    document.querySelectorAll('#tabs button[data-tab]').forEach(b =>
      b.classList.toggle('on', b.dataset.tab === currentTab));
    render();
    if (TB.DEBUG && (wasClosed || prevTab !== currentTab)) console.log('[buddy] menu tab: ' + currentTab);
    // the pet window is sized to the pet; the menu needs more room than that
    if (wasClosed && App.onMenuToggle) App.onMenuToggle(true);
    if (TB.DEBUG && wasClosed) setTimeout(() => {
      const r = [];
      document.querySelectorAll('#tabs button').forEach(b => {
        const q = b.getBoundingClientRect();
        r.push((b.dataset.tab || 'close') + '@' + Math.round(q.left + q.width / 2) + ',' + Math.round(q.top + q.height / 2));
      });
      console.log('[buddy] tabs ' + r.join(' '));
    }, 800);
  }
  function close() {
    el('overlay').classList.add('hidden');
    if (App.onMenuToggle) App.onMenuToggle(false);
  }
  function isOpen() { return !el('overlay').classList.contains('hidden'); }
  function render() { (TABS[currentTab] || TABS.friends)(el('panel')); }
  function refresh() { if (isOpen()) render(); }

  // ================================================================
  //  FRIENDS
  // ================================================================
  const TABS = {};

  TABS.friends = function (p) {
    p.innerHTML = '';
    const s = TB.state.get();
    p.appendChild(h('h2', 'sec', 'Your companions'));
    p.appendChild(h('p', 'hint', 'Whoever is out front types along with you and earns their own XP. Every one of them has a different perk.'));

    const owned = TB.species.ORDER.filter(id => s.companions[id]);
    for (const id of owned) {
      const sp = TB.species.SPECIES[id], c = s.companions[id];
      const prog = TB.scoring.levelProgress(c.xp);
      const card = h('div', 'card click friend' + (id === s.active ? ' on' : ''));
      card.innerHTML = `
        <img src="${thumb(id, c.palette, c.equip)}" alt="">
        <div class="meta">
          <div class="t">${esc(c.name)} <span style="color:var(--dimmer);font-weight:400">· ${esc(sp.kind)}</span></div>
          <div class="s">Lv ${prog.level} · ${fmt(c.keys)} keys · ${c.bestWpm} best wpm · ${c.bestCombo} combo</div>
          <div class="mini-xp"><i style="width:${(prog.pct * 100).toFixed(1)}%"></i></div>
          <div class="perk">✦ ${esc(sp.perk.name)} — ${esc(sp.perk.text)}</div>
        </div>`;
      card.onclick = () => {
        if (id !== s.active) {
          TB.state.setActive(id);
          App.onCompanionChanged();
          toast(c.name + ' hops onto the desk.', 'mint');
        }
        render();
      };
      p.appendChild(card);
    }

    // rename active
    const c = TB.state.active();
    const ren = h('div', 'row');
    ren.innerHTML = `<div class="lab"><b>Rename ${esc(c.name)}</b><s>They will absolutely respond to it.</s></div>`;
    const inp = h('input');
    inp.type = 'text'; inp.value = c.name; inp.maxLength = 18;
    inp.style.width = '130px';
    inp.onchange = () => {
      const v = inp.value.trim().slice(0, 18);
      if (v) { c.name = v; TB.state.save(); App.onCompanionChanged(); render(); }
    };
    ren.appendChild(inp);
    p.appendChild(h('h2', 'sec', 'Nickname'));
    p.appendChild(ren);

    const locked = TB.species.ORDER.filter(id => !s.companions[id]);
    if (locked.length) {
      p.appendChild(h('h2', 'sec', 'Not yet met (' + locked.length + ')'));
      p.appendChild(h('p', 'hint', 'New friends only come out of Mystery Eggs.'));
      const g = h('div', 'grid g2');
      for (const id of locked) {
        const sp = TB.species.SPECIES[id];
        const seen = s.seen['species:' + id];
        const card = h('div', 'card locked');
        card.innerHTML = `<div class="t">${seen ? esc(sp.name) : '???'}</div>
          <div class="s">${seen ? esc(sp.kind) : 'Undiscovered'}</div>
          <span class="tag r-${sp.rarity === 'starter' ? 'common' : sp.rarity}">${sp.rarity === 'starter' ? 'common' : sp.rarity}</span>`;
        g.appendChild(card);
      }
      p.appendChild(g);
    }
  };

  // ================================================================
  //  WARDROBE
  // ================================================================
  TABS.wardrobe = function (p) {
    p.innerHTML = '';
    const s = TB.state.get();
    const c = TB.state.active();
    const spId = s.active;

    p.appendChild(h('h2', 'sec', 'Dressing ' + esc(c.name)));
    p.appendChild(h('p', 'hint', 'Every companion keeps their own outfit. Backdrop and soundpack are shared.'));

    function section(title, kind, items, currentGetter, setter, allowNone) {
      p.appendChild(h('h2', 'sec', title));
      const g = h('div', 'grid g3');
      const cur = currentGetter();
      if (allowNone) {
        const none = h('div', 'card click' + (cur ? '' : ' on'));
        none.innerHTML = `<div class="t" style="text-align:center;padding:14px 0;color:var(--dimmer)">none</div>`;
        none.onclick = () => { setter(null); after(); };
        g.appendChild(none);
      }
      for (const it of items) {
        const card = h('div', 'card click' + (cur === it.id ? ' on' : '') + ' br-' + it.rarity);
        const eq = Object.assign({}, c.equip);
        if (kind !== 'palette' && kind !== 'backdrop') eq[kind] = it.id;
        const img = (kind === 'palette')
          ? thumb(spId, it.id, c.equip)
          : (kind === 'backdrop') ? null : thumb(spId, c.palette, eq);
        card.innerHTML = (img ? `<img class="port" src="${img}" alt="">` : '')
          + `<div class="swatch-name">${esc(it.name)}</div>`;
        card.onclick = () => { setter(it.id); after(); };
        g.appendChild(card);
      }
      p.appendChild(g);
    }
    function after() { TB.state.save(); App.onCompanionChanged(); render(); }

    // colourway — species-locked ubers only show on the friend they belong to
    const legal = TB.palettes.forSpecies(spId);
    const pals = legal.filter(x => TB.state.owns('palette', x.id));
    p.appendChild(h('h2', 'sec', 'Colourway (' + pals.length + '/' + legal.length + ')'));
    const pg = h('div', 'grid g4');
    for (const pal of pals) {
      const card = h('div', 'card click' + (c.palette === pal.id ? ' on' : '') + ' br-' + pal.rarity);
      card.style.padding = '7px';
      card.innerHTML = `<div class="sw">
          <span style="background:${pal.fur[0]}"></span><span style="background:${pal.fur[1]}"></span>
          <span style="background:${pal.fur[2]}"></span><span style="background:${pal.accent[0]}"></span>
        </div><div class="swatch-name">${esc(pal.name)}</div>`;
      card.onclick = () => { c.palette = pal.id; after(); };
      pg.appendChild(card);
    }
    p.appendChild(pg);

    for (const [title, kind] of [['Headwear', 'hat'], ['Neckwear', 'neck'], ['Eyewear', 'face'], ['On the desk', 'desk']]) {
      const items = Object.keys(TB.acc.SLOTS[kind])
        .filter(id => TB.state.owns(kind, id))
        .map(id => ({ id: id, name: TB.acc.SLOTS[kind][id].name, rarity: TB.acc.SLOTS[kind][id].rarity || 'common' }));
      const total = Object.keys(TB.acc.SLOTS[kind]).length;
      if (!items.length) {
        p.appendChild(h('h2', 'sec', title + ' (0/' + total + ')'));
        p.appendChild(h('div', 'empty', 'Nothing yet — open some crates.'));
        continue;
      }
      section(title + ' (' + items.length + '/' + total + ')', kind, items,
        () => c.equip[kind], v => { c.equip[kind] = v; }, true);
    }

    // the board itself — no 'none' here, they have to be typing on something
    const boardIds = Object.keys(TB.render.BOARDS);
    const boards = boardIds.filter(id => TB.state.owns('board', id))
      .map(id => ({ id: id, name: TB.render.BOARDS[id].name, rarity: TB.render.BOARDS[id].rarity || 'common' }));
    section('Keyboard (' + boards.length + '/' + boardIds.length + ')', 'board', boards,
      () => c.equip.board || 'stock', v => { c.equip.board = v; }, false);

    // backdrop
    const bds = Object.keys(TB.render.BACKDROPS).filter(id => TB.state.owns('backdrop', id));
    p.appendChild(h('h2', 'sec', 'Backdrop (' + bds.length + '/' + Object.keys(TB.render.BACKDROPS).length + ')'));
    const bg = h('div', 'grid g3');
    for (const id of bds) {
      const b = TB.render.BACKDROPS[id];
      const card = h('div', 'card click' + (s.backdrop === id ? ' on' : '') + ' br-' + (b.rarity || 'common'));
      card.innerHTML = `<div class="t" style="font-size:11.5px">${esc(b.name)}</div>`;
      card.onclick = () => { s.backdrop = id; after(); };
      bg.appendChild(card);
    }
    p.appendChild(bg);
  };

  // ================================================================
  //  CRATES
  // ================================================================
  TABS.crates = function (p) {
    p.innerHTML = '';
    const s = TB.state.get();
    const sum = TB.loot.collectionSummary();

    p.appendChild(h('h2', 'sec', 'Collection — ' + sum.owned + '/' + sum.total + ' (' + Math.round(sum.pct * 100) + '%)'));
    const pity = h('p', 'hint', `Pity counters: <b style="color:var(--r-rare)">rare in ${Math.max(0, 10 - s.pity.rare)}</b> · <b style="color:var(--r-epic)">epic in ${Math.max(0, 40 - s.pity.epic)}</b> — guaranteed, no matter what you roll.`);
    p.appendChild(pity);

    // -- unopened --
    const have = Object.keys(TB.loot.CRATES).filter(id => s.crates[id] > 0);
    p.appendChild(h('h2', 'sec', 'Ready to open'));
    if (!have.length) {
      p.appendChild(h('div', 'empty', 'No crates right now.<br>Level up, hit an achievement, or buy one below.'));
    } else {
      const g = h('div', 'grid g2');
      for (const id of have) {
        const cr = TB.loot.CRATES[id];
        const card = h('div', 'card crate-card');
        card.style.position = 'relative';
        card.innerHTML = `<span class="owned-pill">×${s.crates[id]}</span>
          <span class="glyph" style="color:${cr.color}">▣</span>
          <div class="t">${esc(cr.name)}</div>
          <div class="s">${esc(cr.blurb)}</div>`;
        const b = h('button', 'primary', 'Open');
        b.style.width = '100%';
        b.onclick = () => ceremony(id);
        card.appendChild(b);
        g.appendChild(card);
      }
      p.appendChild(g);
    }

    // -- shop --
    p.appendChild(h('h2', 'sec', 'Buy with points'));
    const g2 = h('div', 'grid g2');
    for (const id in TB.loot.CRATES) {
      const cr = TB.loot.CRATES[id];
      const price = TB.loot.priceOf(id);
      const card = h('div', 'card crate-card');
      const odds = h('div', 'odds');
      let tot = 0; for (const r in cr.weights) tot += cr.weights[r];
      for (const r of TB.loot.ORDER) {
        if (!cr.weights[r]) continue;
        const bar = h('span');
        bar.style.cssText = `flex:${cr.weights[r] / tot};background:var(--r-${r})`;
        odds.appendChild(bar);
      }
      card.innerHTML = `<span class="glyph" style="color:${cr.color}">▣</span>
        <div class="t">${esc(cr.name)}</div>
        <div class="s">${esc(cr.blurb)}</div>`;
      card.appendChild(odds);
      const btns = h('div', 'btns');
      const b1 = h('button', 'primary', fmt(price) + ' pts');
      b1.disabled = s.points < price;
      b1.onclick = () => {
        const r = TB.loot.buy(id);
        if (r.error) return toast(r.error);
        TB.audio.UI.click();
        App.onWalletChanged();
        ceremony(id);
      };
      btns.appendChild(b1);
      card.appendChild(btns);
      g2.appendChild(card);
    }
    p.appendChild(g2);

    // -- exchange --
    const ex = TB.loot.exchangeable();
    p.appendChild(h('h2', 'sec', 'Exchange · ' + fmt(s.shinies) + ' ✦'));
    p.appendChild(h('p', 'hint', 'Duplicates become Shinies. Spend them on anything you have already seen drop — no luck required.'));
    if (!ex.length) {
      p.appendChild(h('div', 'empty', 'Nothing available yet.<br>Items appear here once you have seen them at least once.'));
    } else {
      for (const it of ex.slice(0, 40)) {
        const price = TB.loot.exchangePrice(it);
        const row = h('div', 'row');
        row.innerHTML = `<div class="lab"><b>${esc(it.name)}</b><s>${it.kind} · <span style="color:var(--r-${it.rarity})">${it.rarity}</span></s></div>`;
        const b = h('button', 'ghost', price + ' ✦');
        b.disabled = s.shinies < price;
        b.onclick = () => {
          const r = TB.loot.redeem(it.kind, it.id);
          if (r.error) return toast(r.error);
          TB.audio.UI.reveal(it.rarity);
          toast('Redeemed ' + it.name + '!', 'mint');
          clearThumbs(); App.onWalletChanged(); render();
        };
        row.appendChild(b);
        p.appendChild(row);
      }
    }
  };

  // ---- crate opening ceremony --------------------------------------
  function ceremony(crateId) {
    const modal = el('crateModal'), box = el('crateBox'), row = el('revealRow');
    const done = el('crateDone');
    const cr = TB.loot.CRATES[crateId];
    row.innerHTML = '';
    done.classList.add('hidden');
    el('crateName').textContent = cr.name;
    el('crateGlyph').style.color = cr.color;
    box.className = 'crate-box';
    box.style.display = '';
    modal.classList.remove('hidden');

    let shakes = 0;
    const shake = () => {
      if (shakes >= 3) return burst();
      shakes++;
      box.classList.remove('shake');
      void box.offsetWidth;
      box.classList.add('shake');
      TB.audio.UI.crateShake();
      setTimeout(shake, 460);
    };
    const burst = () => {
      box.classList.remove('shake');
      box.classList.add('pop');
      TB.audio.UI.crateOpen();
      setTimeout(() => {
        box.style.display = 'none';
        const res = TB.loot.open(crateId);
        if (res.error) { toast(res.error); closeCeremony(); return; }
        reveal(res.results, 0);
      }, 380);
    };
    const reveal = (results, i) => {
      if (i >= results.length) {
        done.classList.remove('hidden');
        clearThumbs();
        App.onWalletChanged();
        TB.achievements.check({ scorer: App.scorer }).forEach(a =>
          toast('Achievement: ' + a.name, 'gold', 3600));
        return;
      }
      const r = results[i];
      const card = h('div', 'reveal br-' + r.rarity);
      let img = '';
      if (r.kind === 'species') img = `<img src="${TB.render.thumbnail(r.id, TB.species.SPECIES[r.id].pal, {}, 1)}" alt="">`;
      else if (r.kind === 'palette') img = `<img src="${TB.render.thumbnail(TB.state.get().active, r.id, TB.state.active().equip, 1)}" alt="">`;
      else if (TB.acc.SLOTS[r.kind] || r.kind === 'board') {
        const eq = Object.assign({}, TB.state.active().equip); eq[r.kind] = r.id;
        img = `<img src="${TB.render.thumbnail(TB.state.get().active, TB.state.active().palette, eq, 1)}" alt="">`;
      }
      card.innerHTML = img + `<div>
          <div class="rt">${esc(r.name)}</div>
          <div class="rs">${r.kind} · <span style="color:var(--r-${r.rarity})">${r.rarity}</span></div>
        </div>
        <span class="rn ${r.isNew ? '' : 'dupe'}">${r.isNew ? 'NEW' : '+' + r.shinies + ' ✦'}</span>`;
      row.appendChild(card);
      if (r.isNew) TB.audio.UI.reveal(r.rarity); else TB.audio.UI.dupe();
      if (r.isNew && TB.journal) {
        // the companion has opinions about what came out of the crate
        if (r.rarity === 'uber') App.journalist.onUber(TB.state.get().active, r.name);
        else if (r.kind === 'species') App.journalist.onNewFriend(TB.state.get().active, r.id);
        if (App.syncJournalDot) App.syncJournalDot();
      }
      if (r.rarity === 'uber') {
        toast((r.isNew ? 'UBER: ' : 'UBER duplicate: ') + r.name + '!', 'gold', 7000);
      }
      setTimeout(() => reveal(results, i + 1), r.rarity === 'uber' ? 1500 : 620);
    };
    setTimeout(shake, 220);
  }
  function closeCeremony() {
    el('crateModal').classList.add('hidden');
    refresh();
  }

  // ================================================================
  //  JOURNAL
  // ================================================================
  TABS.journal = function (p) {
    p.innerHTML = '';
    const entries = TB.journal.all();
    TB.journal.markRead();
    if (App.syncJournalDot) App.syncJournalDot();

    p.appendChild(h('h2', 'sec', 'The journal'));
    const museOn = !!(window.buddy && TB.state.get().settings.museEnabled);
    p.appendChild(h('p', 'hint',
      'Your companion writes things down. Each of them writes differently, and only ever about ' +
      'things that actually happened — a personal best, a late night, a week away.<br>' +
      (museOn
        ? '<span style="color:var(--dimmer)">Entries marked <b style="color:var(--mint)">✒</b> were written by the ' +
          'model living inside this app, from what you typed in the last twenty minutes. That text stays in memory ' +
          'and never leaves this machine — see <b>Settings → Who writes the journal</b>.</span>'
        : '<span style="color:var(--dimmer)">It never records what you type. Entries are built from counters ' +
          'the game already keeps, and from named trigger words like "coffee" that it already watches for.</span>')));

    if (!entries.length) {
      p.appendChild(h('div', 'empty',
        'Nothing written yet.<br>Keep typing — they’ll get to it.'));
      return;
    }

    const now = new Date();
    let lastDay = null;
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      const d = new Date(e.t);
      const dayKey = d.toDateString();
      if (dayKey !== lastDay) {
        lastDay = dayKey;
        const isToday = dayKey === now.toDateString();
        const yest = new Date(now.getTime() - 86400000).toDateString();
        const label = isToday ? 'today' : dayKey === yest ? 'yesterday'
          : d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
        p.appendChild(h('div', 'jday', esc(label)));
      }
      const sp = TB.species.SPECIES[e.sp];
      const pal = TB.palettes.BY_ID[(TB.state.get().companions[e.sp] || {}).palette] ||
        TB.palettes.BY_ID[sp ? sp.pal : 'ginger'];
      const note = h('div', 'jnote');
      note.style.borderLeftColor = pal ? pal.fur[1] : '#ffcf6b';
      note.innerHTML =
        `<div class="jtext">${esc(e.text)}</div>` +
        `<div class="jmeta"><span style="color:${pal ? pal.fur[0] : '#ffcf6b'}">` +
        `${esc(TB.journal.sign(e.sp) || (sp ? sp.name : ''))}</span>` +
        (e.ai ? `<span title="written by the model inside this app" style="color:var(--mint);margin-left:5px">✒</span>` : '') +
        `<span class="jtime">${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span></div>`;
      p.appendChild(note);
    }
  };

  // ================================================================
  //  STATS
  // ================================================================
  TABS.stats = function (p) {
    p.innerHTML = '';
    const s = TB.state.get();
    const sc = App.scorer, ses = sc.session;

    p.appendChild(h('h2', 'sec', 'This session'));
    const g1 = h('div', 'statgrid');
    [['points', fmt(ses.points)], ['keys', fmt(ses.keys)], ['words', fmt(ses.words)],
    ['best wpm', ses.bestWpm], ['best combo', ses.bestCombo], ['accuracy', Math.round(sc.accuracy() * 100) + '%']]
      .forEach(([k, v]) => g1.appendChild(h('div', 'tile', `<div class="n">${v}</div><div class="k">${k}</div>`)));
    p.appendChild(g1);

    p.appendChild(h('h2', 'sec', 'All time'));
    const g2 = h('div', 'statgrid');
    [['lifetime pts', fmt(s.lifetimePoints)], ['keystrokes', fmt(s.stats.totalKeys)], ['words', fmt(s.stats.totalWords)],
    ['best wpm', s.stats.bestWpm], ['best combo', s.stats.bestCombo], ['time typing', dur(s.stats.totalTimeMs)],
    ['day streak', s.stats.dayStreak], ['crates opened', s.stats.cratesOpened], ['duplicates', s.stats.dupes]]
      .forEach(([k, v]) => g2.appendChild(h('div', 'tile', `<div class="n">${v}</div><div class="k">${k}</div>`)));
    p.appendChild(g2);

    // hours-of-day histogram
    p.appendChild(h('h2', 'sec', 'When you type'));
    const max = Math.max(1, ...s.stats.byHour);
    const spark = h('div', 'spark');
    const nowH = new Date().getHours();
    s.stats.byHour.forEach((v, i) => {
      const bar = h('i', i === nowH ? 'hot' : '');
      bar.style.height = Math.max(2, (v / max) * 44) + 'px';
      bar.title = i + ':00 — ' + fmt(v) + ' keys';
      spark.appendChild(bar);
    });
    p.appendChild(spark);
    p.appendChild(h('div', 'axis', '<span>12a</span><span>6a</span><span>noon</span><span>6p</span><span>11p</span>'));

    // per companion
    p.appendChild(h('h2', 'sec', 'Per companion'));
    for (const id of TB.species.ORDER) {
      const c = s.companions[id];
      if (!c) continue;
      const sp = TB.species.SPECIES[id];
      const prog = TB.scoring.levelProgress(c.xp);
      const acc = c.chars ? Math.max(0, 1 - c.errors / Math.max(1, c.chars + c.errors)) : 1;
      const row = h('div', 'row');
      row.innerHTML = `<div class="lab"><b>${esc(c.name)} <span style="color:var(--dimmer);font-weight:400">Lv ${prog.level}</span></b>
        <s>${fmt(c.keys)} keys · ${fmt(c.points)} pts · ${c.bestWpm} wpm · ${c.bestCombo}x · ${Math.round(acc * 100)}% acc · ${dur(c.timeMs)}</s></div>`;
      p.appendChild(row);
    }

    // achievements
    const ap = TB.achievements.progress();
    p.appendChild(h('h2', 'sec', 'Achievements ' + ap.done + '/' + ap.total));
    for (const a of TB.achievements.LIST) {
      const done = !!s.achievements[a.id];
      const rw = a.reward.crate ? TB.loot.CRATES[a.reward.crate].name : (a.reward.shinies + ' ✦');
      const n = h('div', 'ach' + (done ? ' done' : ''));
      n.innerHTML = `<div class="mark">${done ? '✓' : '○'}</div>
        <div class="m"><b>${esc(a.name)}</b><s>${esc(a.desc)}</s></div>
        <div class="rw">${esc(rw)}</div>`;
      p.appendChild(n);
    }

    // secrets
    const found = new Set();
    for (const id in s.companions) Object.keys(s.companions[id].sequencesFound || {}).forEach(k => found.add(k));
    p.appendChild(h('h2', 'sec', 'Secrets ' + found.size + '/' + TB.anim.SEQUENCES.length));
    p.appendChild(h('p', 'hint', 'Certain things you type get a reaction. Some of them pay out.'));
    for (const sq of TB.anim.SEQUENCES) {
      const got = found.has(sq.id);
      const n = h('div', 'ach' + (got ? ' done' : ''));
      n.innerHTML = `<div class="mark">${got ? '✓' : '?'}</div>
        <div class="m"><b>${got ? esc(sq.name) : '???'}</b><s>${got ? 'Found it.' : 'Not discovered yet.'}</s></div>`;
      p.appendChild(n);
    }
  };

  // ================================================================
  //  SOUND
  // ================================================================
  TABS.sound = function (p) {
    p.innerHTML = '';
    const s = TB.state.get();

    p.appendChild(h('h2', 'sec', 'Output'));
    const onRow = h('div', 'row');
    onRow.innerHTML = `<div class="lab"><b>Keystroke sounds</b><s>Synthesised live — every key is generated, not sampled.</s></div>`;
    const tg = h('div', 'toggle' + (s.sound.enabled ? ' on' : ''));
    tg.onclick = () => {
      s.sound.enabled = !s.sound.enabled;
      TB.audio.setEnabled(s.sound.enabled);
      tg.classList.toggle('on', s.sound.enabled);
      TB.state.save();
    };
    onRow.appendChild(tg);
    p.appendChild(onRow);

    const volRow = h('div', 'row');
    volRow.innerHTML = `<div class="lab"><b>Volume</b><s><span id="volLbl">${Math.round(s.sound.volume * 100)}%</span></s></div>`;
    const sl = h('input'); sl.type = 'range'; sl.min = 0; sl.max = 100; sl.value = s.sound.volume * 100;
    sl.oninput = () => {
      s.sound.volume = sl.value / 100;
      TB.audio.setVolume(s.sound.volume);
      const l = el('volLbl'); if (l) l.textContent = sl.value + '%';
    };
    sl.onchange = () => { TB.state.save(); TB.audio.key('a', true); };
    volRow.appendChild(sl);
    p.appendChild(volRow);

    // ---- voices ----
    p.appendChild(h('h2', 'sec', 'Voices'));
    p.appendChild(h('p', 'hint', 'Each animal has its own synthesised cry. They speak up when something happens — a level-up, a big combo, a strong reaction — and chirp to themselves now and then. Never more than once every few seconds.'));

    const vRow = h('div', 'row');
    vRow.innerHTML = `<div class="lab"><b>Voice</b><s>Meows, borks, ribbits, hoots.</s></div>`;
    const vtg = h('div', 'toggle' + (s.sound.voiceEnabled ? ' on' : ''));
    vtg.onclick = () => {
      s.sound.voiceEnabled = !s.sound.voiceEnabled;
      TB.audio.setVoiceEnabled(s.sound.voiceEnabled);
      vtg.classList.toggle('on', s.sound.voiceEnabled);
      TB.state.save();
      if (s.sound.voiceEnabled) TB.audio.voice(TB.state.get().active, 'happy', true);
    };
    vRow.appendChild(vtg);
    p.appendChild(vRow);

    const vvRow = h('div', 'row');
    vvRow.innerHTML = `<div class="lab"><b>Voice volume</b><s><span id="vvLbl">${Math.round(s.sound.voiceVolume * 100)}%</span></s></div>`;
    const vsl = h('input'); vsl.type = 'range'; vsl.min = 0; vsl.max = 100; vsl.value = s.sound.voiceVolume * 100;
    vsl.oninput = () => {
      s.sound.voiceVolume = vsl.value / 100;
      TB.audio.setVoiceVolume(s.sound.voiceVolume);
      const l = el('vvLbl'); if (l) l.textContent = vsl.value + '%';
    };
    vsl.onchange = () => { TB.state.save(); TB.audio.voice(TB.state.get().active, 'neutral', true); };
    vvRow.appendChild(vsl);
    p.appendChild(vvRow);

    toggleRow(p, 'Idle chatter', 'Occasional unprompted noises while you work. Turn off if you only want them to react to things.',
      () => s.sound.voiceChatter, v => s.sound.voiceChatter = v);

    const hear = h('div');
    hear.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;margin-top:8px';
    for (const id of TB.species.ORDER) {
      if (!TB.state.get().companions[id]) continue;
      const b = h('button', 'ghost', TB.species.SPECIES[id].name);
      b.onclick = () => TB.audio.voice(id, 'happy', true);
      hear.appendChild(b);
    }
    p.appendChild(h('p', 'hint', 'Hear them:'));
    p.appendChild(hear);

    const owned = Object.keys(TB.audio.PACKS).filter(id => TB.state.owns('sound', id));
    p.appendChild(h('h2', 'sec', 'Soundpacks (' + owned.length + '/' + Object.keys(TB.audio.PACKS).length + ')'));
    p.appendChild(h('p', 'hint', 'Click one to equip it — you will hear a preview.'));
    for (const id of owned) {
      const pk = TB.audio.PACKS[id];
      const card = h('div', 'card click' + (s.sound.pack === id ? ' on' : '') + ' br-' + (pk.rarity || 'common'));
      card.style.marginBottom = '6px';
      card.innerHTML = `<div class="t">${esc(pk.name)}</div><div class="s">${esc(pk.blurb || '')}</div>`;
      card.onclick = () => {
        s.sound.pack = id;
        TB.audio.setPack(id);
        TB.state.save();
        TB.audio.preview(id);
        render();
      };
      p.appendChild(card);
    }
    const missing = Object.keys(TB.audio.PACKS).length - owned.length;
    if (missing > 0) p.appendChild(h('div', 'empty', missing + ' more soundpack' + (missing > 1 ? 's' : '') + ' still out there in crates.'));
  };

  // ================================================================
  //  SETTINGS
  // ================================================================
  /* The accelerator main actually managed to bind, which is not always the
     first choice — another app may already own it. Naming the wrong key is
     worse than naming none, especially for click-through, where the key is
     the way out. */
  function hotkeyName(kind) {
    const hk = App.platform && App.platform.hotkeys;
    return (hk && hk[kind]) || 'no key free';
  }

  function toggleRow(p, label, desc, get, set) {
    const row = h('div', 'row');
    row.innerHTML = `<div class="lab"><b>${esc(label)}</b><s>${desc}</s></div>`;
    const tg = h('div', 'toggle' + (get() ? ' on' : ''));
    tg.onclick = () => { set(!get()); tg.classList.toggle('on', get()); TB.state.save(); };
    row.appendChild(tg);
    p.appendChild(row);
    return tg;
  }

  /**
   * Hopping between windows: your friend moves to whatever you just focused,
   * and remembers where you like them to sit in each app.
   */
  function dockSection(p) {
    p.appendChild(h('h2', 'sec', 'Following you around'));
    const body = h('div');
    p.appendChild(body);

    function draw(s) {
      body.innerHTML = '';
      if (!s || !s.supported) {
        body.appendChild(h('p', 'hint',
          'Only on Windows so far. It needs the size and position of the window you are ' +
          'using, and that is the one thing each platform reports differently.'));
        return;
      }

      body.appendChild(h('p', 'hint',
        'Your friend hops to whichever window you just clicked into, and sits where you ' +
        'last told them to for that app. They are never actually inside it — the window ' +
        'is transparent and always on top, so they just land in the right place.'));

      toggleRow(body, 'Hop between windows',
        'Off by default. Turn it on and they will follow you from app to app.',
        () => !!s.enabled,
        v => { s.enabled = v; window.buddy.dockEnable(v); setTimeout(refresh, 60); });

      if (!s.enabled) return;

      const onDesktop = s.current && s.current.desktop;
      const where = s.current ? s.current.key : null;
      const bar = h('div');
      bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px';
      const sit = h('button', 'primary',
        onDesktop ? '✦ Make this their usual spot' : (where ? '✦ Sit here in ' + esc(where) : '✦ Sit here'));
      sit.onclick = async () => {
        const r = await window.buddy.dockSit();
        if (r && r.error) return toast(r.error);
        toast(r.desktop
          ? 'Noted — this is where I go when I do not know an app.'
          : 'Noted — this is where I sit in ' + r.key + ' now.', 'mint', 3400);
        refresh();
      };
      bar.appendChild(sit);
      body.appendChild(bar);

      body.appendChild(h('p', 'hint',
        'Drag them anywhere you like — that is temporary, and they will hop back next time ' +
        'you switch to this app. Press <b>' + esc(s.hotkey || 'the tray item') + '</b> or the ' +
        'button above to make it permanent.'));

      const CORNERS = { nw: 'top left', ne: 'top right', sw: 'bottom left', se: 'bottom right' };
      const usual = s.anchors && s.anchors.__screen;
      body.appendChild(h('h2', 'sec', 'Their usual spot'));
      if (usual) {
        body.appendChild(h('p', 'hint',
          'Any app with no place of its own sends them to the <b>' +
          esc(CORNERS[usual.corner] || usual.corner) + '</b> of the screen, ' +
          usual.dx + '×' + usual.dy + 'px in.'));
      } else {
        body.appendChild(h('p', 'hint',
          'Not set. Until it is, they stay put when they meet an app they do not know — ' +
          'rather than being dropped in some corner of it. To set one: click your desktop ' +
          'so no window has focus, put them where you want them, and press Sit here.'));
      }

      const keys = Object.keys(s.anchors || {}).filter(k => k !== '__screen');
      body.appendChild(h('h2', 'sec', 'Apps with a place of their own (' + keys.length + ')'));
      if (!keys.length) {
        body.appendChild(h('div', 'empty',
          'None yet.<br>Focus an app, put them where you want them, press Sit here.'));
      }
      for (const k of keys) {
        const a = s.anchors[k];
        const row = h('div', 'row');
        row.innerHTML = '<div class="lab"><b>' + esc(k) + '</b><s>' +
          esc(CORNERS[a.corner] || a.corner) + ' of the window, ' + a.dx + '×' + a.dy + 'px in</s></div>';
        const del = h('button', 'ghost', 'Forget');
        del.onclick = () => { window.buddy.dockForget(k); refresh(); };
        row.appendChild(del);
        body.appendChild(row);
      }
    }

    function refresh() { window.buddy.dockState().then(draw).catch(() => draw(null)); }
    refresh();
  }

  /**
   * The embedded journal writer.
   *
   * This is the one feature that reads what the user types outside the app, so
   * the panel is written to make the boundary legible rather than to sell it:
   * off by default, the rules spelled out, and a button that empties the buffer
   * on the spot.
   */
  function museSection(p, st) {
    p.appendChild(h('h2', 'sec', 'Who writes the journal'));
    p.appendChild(h('p', 'hint',
      'Out of the box your friend writes from lines I wrote by hand. Turn this on and a small ' +
      'language model — running <b>inside this app</b>, not in the cloud — writes each entry itself, ' +
      'in that animal\'s own voice, about the stretch of work you just did.'));

    toggleRow(p, 'Let them write for themselves',
      'Off by default. Nothing is recorded until you turn this on.',
      () => st.museEnabled,
      v => { st.museEnabled = v; window.buddy.museEnable(v); setTimeout(refreshMuse, 30); });

    const rules = h('div', 'card');
    rules.style.cssText = 'margin-top:8px;line-height:1.55';
    rules.innerHTML =
      '<div class="t">What that actually means</div>' +
      '<div class="s" style="margin-top:4px">' +
      '· Your keystrokes sit in <b>memory only</b>, for 20 minutes, then fall out. Never written to disk.<br>' +
      '· They never leave this machine. No server, no socket, no account, no telemetry.<br>' +
      '· Password managers, sign-in pages, 2FA prompts and banking windows are <b>never recorded at all</b> — ' +
      'the buffer switches off while they are in front.<br>' +
      '· API keys, tokens, card numbers and long random strings are stripped before the model sees them.<br>' +
      '· Only the finished entry is saved — your friend\'s prose about the session, not the session.' +
      '</div>';
    p.appendChild(rules);

    const forget = h('button', 'ghost', 'Forget everything right now');
    forget.style.marginTop = '8px';
    forget.onclick = () => {
      window.buddy.museForget();
      toast('Buffer emptied.', 'mint', 1600);
      setTimeout(refreshMuse, 30);
    };
    p.appendChild(forget);

    // ---- model ----
    p.appendChild(h('h2', 'sec', 'The model'));
    const status = h('p', 'hint', 'Checking…');
    p.appendChild(status);

    const cards = h('div');
    p.appendChild(cards);

    const bar = h('div');
    bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px';
    const dl = h('button', 'primary', '⬇ Download');
    const pick = h('button', 'ghost', 'Use a .gguf I already have');
    pick.onclick = async () => {
      const r = await window.buddy.musePickModel();
      if (r.error) return toast('Could not open that: ' + r.error);
      if (!r.canceled) { toast('Using ' + r.path.split(/[\\/]/).pop(), 'mint', 3200); refreshMuse(); }
    };
    bar.appendChild(dl); bar.appendChild(pick);
    p.appendChild(bar);

    const prog = h('p', 'hint', '');
    prog.style.display = 'none';
    p.appendChild(prog);

    p.appendChild(h('p', 'hint',
      'The weights are a one-time download from Hugging Face — it sends nothing but the request for the file. ' +
      'Point it at a .gguf you already have and the app never opens a socket at all.'));
    p.appendChild(h('p', 'hint',
      '<b>It is not sitting in memory while you work.</b> Your friend idles at about 60 MB. ' +
      'The model is loaded only when an entry is due — roughly once every twenty-five minutes, for a ' +
      'second or two — and dropped again ninety seconds later. Measured on the 3B: 60 MB idle, ' +
      '2.2 GB while writing, back down to ~340 MB afterwards. ' +
      '<span style="color:var(--dimmer)">(That last 280 MB is memory the GPU backend never hands ' +
      'back to the system once it has run. Quitting the app returns it.)</span>'));

    if (window.buddy.onMuseProgress && !museSection.wired) {
      museSection.wired = true;
      window.buddy.onMuseProgress(pr => {
        const el2 = museSection.prog;
        if (!el2) return;
        el2.style.display = '';
        el2.innerHTML = 'Downloading… <b>' + pr.pct + '%</b> (' +
          (pr.downloaded / 1048576).toFixed(0) + ' / ' + (pr.total / 1048576).toFixed(0) + ' MB)';
      });
    }
    museSection.prog = prog;

    let chosen = st.museModel || 'small';

    function refreshMuse() {
      window.buddy.museStatus().then(s => {
        if (!s || !s.models) { status.textContent = 'Not available in this build.'; return; }
        // status line
        const held = s.capture || {};
        const bits = [];
        bits.push(s.hasModel
          ? (s.loaded ? '<b style="color:var(--mint)">Loaded</b>' + (s.gpu && s.gpu !== 'cpu' ? ' on ' + esc(s.gpu) : ' on CPU')
            : '<b style="color:var(--mint)">Ready</b> — ' + esc((s.modelPath || '').split(/[\\/]/).pop()))
          : '<b style="color:var(--dimmer)">No model yet</b> — pick one below.');
        if (s.mismatched) bits.push('<b style="color:var(--gold)">Running a different model than the one selected</b> — ' +
          'download the one you picked, or the file above keeps being used.');
        if (st.museEnabled) bits.push('Holding ' + (held.chars || 0) + ' characters from ' + (held.segments || 0) + ' window' + (held.segments === 1 ? '' : 's') + (held.blocked ? ' <b>· paused, sensitive window in front</b>' : ''));
        else bits.push('Recording is off.');
        if (s.error) bits.push('<span style="color:var(--rose)">' + esc(s.error) + '</span>');
        status.innerHTML = bits.join('<br>');

        // model cards
        cards.innerHTML = '';
        for (const id of ['tiny', 'small', 'large']) {
          const m = s.models[id];
          if (!m) continue;
          const c = h('div', 'card click' + (chosen === id ? ' on' : ''));
          c.style.marginBottom = '6px';
          c.innerHTML = `<div class="t">${esc(m.label)}` +
            (id === 'large' ? ' <span style="color:var(--mint);font-size:9px">RECOMMENDED</span>' : '') +
            `</div><div class="s">${esc(m.blurb)}<br>${(m.approxMB / 1000).toFixed(1)} GB download · ` +
            `<b>${esc(m.ram)} only while it writes</b>, then given back</div>`;
          c.onclick = () => {
            chosen = id; st.museModel = id;
            window.buddy.museSetModel(id);
            TB.state.save(); refreshMuse();
          };
          cards.appendChild(c);
        }

        dl.textContent = s.hasModel ? '⬇ Download ' + s.models[chosen].label + ' anyway' : '⬇ Download ' + s.models[chosen].label;
        dl.onclick = async () => {
          dl.disabled = true; dl.textContent = 'Downloading…';
          prog.style.display = '';
          prog.textContent = 'Starting…';
          const r = await window.buddy.museDownload(chosen);
          dl.disabled = false;
          prog.style.display = 'none';
          if (r.error) return toast('Download failed: ' + r.error, 'rose', 5000);
          toast('Model ready. Your friend will write the next one themselves.', 'mint', 4200);
          refreshMuse();
        };
      }).catch(() => { status.textContent = 'Not available in this build.'; });
    }
    refreshMuse();
  }

  TABS.settings = function (p) {
    p.innerHTML = '';
    const s = TB.state.get(), st = s.settings;
    const desktop = !!window.buddy;

    p.appendChild(h('h2', 'sec', 'Window'));
    const scaleRow = h('div', 'row');
    scaleRow.innerHTML = `<div class="lab"><b>Pixel scale</b><s>How big your friend is drawn. <span id="scLbl">${st.scale}×</span></s></div>`;
    const sc = h('input'); sc.type = 'range'; sc.min = 2; sc.max = 8; sc.value = st.scale;
    sc.oninput = () => {
      st.scale = +sc.value;
      TB.render.setScale(st.scale);
      const l = el('scLbl'); if (l) l.textContent = st.scale + '×';
      App.resizeWindow();
    };
    sc.onchange = () => TB.state.save();
    scaleRow.appendChild(sc);
    p.appendChild(scaleRow);

    if (desktop) {
      toggleRow(p, 'Always on top', 'Pin above every other window, on every desktop, including over fullscreen apps. Re-asserted every few seconds so nothing can bury your friend.',
        () => st.alwaysOnTop, v => { st.alwaysOnTop = v; window.buddy.setAlwaysOnTop(v); });
      toggleRow(p, 'Transparent overlay chrome', 'Float the bars over the pet and fade them out when the mouse is still, so only your friend shows.',
        () => st.ghostChrome, v => { st.ghostChrome = v; App.applyChromeMode(); });
      toggleRow(p, 'Click-through', 'Let clicks pass straight through to whatever is behind. ' +
        'Once it is on you cannot click your friend either, so it is worth knowing the way back: <b>' +
        hotkeyName('through') + '</b>, or the tray icon.',
        () => st.clickThrough, v => { st.clickThrough = v; window.buddy.setClickThrough(v); });
      toggleRow(p, 'Launch at login', 'Start Typing Buddy when you log in.',
        () => st.launchOnLogin, v => { st.launchOnLogin = v; window.buddy.setLaunchOnLogin(v); });
      const front = h('button', 'ghost', 'Bring to front now');
      front.style.marginTop = '8px';
      front.onclick = () => { window.buddy.pinToTop(); toast('Pinned.', 'mint', 1400); };
      p.appendChild(front);
    }
    toggleRow(p, 'Floating numbers', 'Show +points popping off your friend as you type.',
      () => st.showFloaters, v => st.showFloaters = v);
    toggleRow(p, 'Reduce motion', 'Calmer idles, fewer particles.',
      () => st.reduceMotion, v => st.reduceMotion = v);
    toggleRow(p, 'Idle earnings', 'Your friend keeps practising while you are away (capped at 8 hours).',
      () => st.idleTrickle, v => st.idleTrickle = v);

    // ---- context multipliers ----
    p.appendChild(h('h2', 'sec', 'Context multipliers'));
    p.appendChild(h('p', 'hint', desktop
      ? 'Typing Buddy checks the <b>title of your foreground window</b> every two seconds to work out what you are doing. It is read in memory only — never stored, never sent anywhere. First matching rule wins.'
      : 'Only available in the desktop app — the browser build cannot see other windows.'));

    toggleRow(p, 'Use context multipliers', 'Turn this off and everything scores ×1.',
      () => st.contextEnabled, v => { st.contextEnabled = v; App.pollContext(); });

    const rules = TB.scoring.rules();
    for (const r of rules) {
      const row = h('div', 'row');
      row.innerHTML = `<div class="lab"><b style="color:${r.color}">${esc(r.label)}</b>
        <s>matches: ${esc(r.match.join(', '))}</s></div>`;
      const num = h('input');
      num.type = 'number'; num.step = '0.1'; num.min = '0'; num.max = '10';
      num.value = r.mult; num.style.width = '64px';
      num.onchange = () => {
        const custom = JSON.parse(JSON.stringify(TB.scoring.rules()));
        const t = custom.find(x => x.id === r.id);
        if (t) t.mult = Math.max(0, Math.min(10, +num.value || 1));
        st.contextRules = custom;
        TB.state.save(); App.pollContext(); render();
      };
      row.appendChild(num);
      p.appendChild(row);
    }
    const addRow = h('div', 'row');
    addRow.innerHTML = `<div class="lab"><b>Add your own rule</b><s>Window title contains… → multiplier</s></div>`;
    p.appendChild(addRow);
    const custom = h('div');
    custom.style.cssText = 'display:flex;gap:6px;margin-top:6px';
    const kIn = h('input'); kIn.type = 'text'; kIn.placeholder = 'e.g. obsidian';
    const vIn = h('input'); vIn.type = 'number'; vIn.value = '1.5'; vIn.step = '0.1'; vIn.style.width = '70px';
    const add = h('button', 'ghost', 'Add');
    add.onclick = () => {
      const k = kIn.value.trim().toLowerCase();
      if (!k) return;
      const list = JSON.parse(JSON.stringify(TB.scoring.rules()));
      list.unshift({ id: 'custom_' + Date.now(), label: k, mult: +vIn.value || 1, color: '#7ee0c0', match: [k] });
      st.contextRules = list;
      TB.state.save(); App.pollContext(); render();
    };
    custom.appendChild(kIn); custom.appendChild(vIn); custom.appendChild(add);
    p.appendChild(custom);

    if (st.contextRules) {
      const reset = h('button', 'ghost', 'Reset rules to defaults');
      reset.style.marginTop = '8px';
      reset.onclick = () => { st.contextRules = null; TB.state.save(); App.pollContext(); render(); };
      p.appendChild(reset);
    }

    // ---- hopping between windows ----
    if (desktop) dockSection(p);

    // ---- the local writer ----
    if (desktop) museSection(p, st);

    // ---- save files ----
    p.appendChild(h('h2', 'sec', 'Save file'));
    p.appendChild(h('p', 'hint',
      'Export a <b>.buddysave</b> file to carry your collection between sessions or machines. ' +
      'Saves are encrypted at rest, so you cannot open one up and edit a number — ' +
      'a modified file is detected and refused. ' +
      '<span style="color:var(--dimmer)">(The key ships inside the app, so this is tamper-proofing, not real security.)</span>'));

    const bar = h('div');
    bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';

    const exp = h('button', 'primary', '⬇ Export save file');
    exp.onclick = async () => {
      const blob = TB.state.exportSave();
      if (window.buddy) {
        const r = await window.buddy.saveToFile(blob);
        if (r.error) return toast('Could not write the file: ' + r.error);
        if (!r.canceled) toast('Saved to ' + r.path.split(/[\\/]/).pop(), 'mint', 3600);
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }));
        a.download = 'typing-buddy-' + new Date().toISOString().slice(0, 10) + '.buddysave';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast('Save file downloaded.', 'mint');
      }
    };

    const applyImport = (blob) => {
      try {
        TB.state.importSave(blob);
        clearThumbs(); App.onCompanionChanged(); App.onWalletChanged();
        toast('Save loaded — welcome back.', 'mint', 3600);
        render();
      } catch (e) {
        toast(e.code === 'tampered'
          ? 'That save has been modified — refusing to load it.'
          : 'That is not a Typing Buddy save file.', '', 4200);
        TB.audio.UI.error();
      }
    };

    const imp = h('button', 'ghost', '⬆ Load save file');
    imp.onclick = async () => {
      if (window.buddy) {
        const r = await window.buddy.loadFromFile();
        if (r.error) return toast('Could not read the file: ' + r.error);
        if (!r.canceled) applyImport(r.json);
      } else {
        const f = document.createElement('input');
        f.type = 'file'; f.accept = '.buddysave,.json,application/json';
        f.onchange = () => {
          const file = f.files && f.files[0];
          if (!file) return;
          const rd = new FileReader();
          rd.onload = () => applyImport(String(rd.result));
          rd.readAsText(file);
        };
        f.click();
      }
    };

    const copy = h('button', 'ghost', 'Copy to clipboard');
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(TB.state.exportSave()); toast('Save copied.', 'mint'); }
      catch (e) { toast('Clipboard blocked — use the export button instead.'); }
    };

    const del = h('button', 'ghost danger', 'Erase everything');
    let armed = false;
    del.onclick = () => {
      if (!armed) { armed = true; del.textContent = 'Really erase? Click again'; setTimeout(() => { armed = false; del.textContent = 'Erase everything'; }, 4000); return; }
      TB.state.reset(); clearThumbs(); App.onCompanionChanged(); App.onWalletChanged();
      toast('Starting over.'); render();
    };
    bar.appendChild(exp); bar.appendChild(imp); bar.appendChild(copy); bar.appendChild(del);
    p.appendChild(bar);

    p.appendChild(h('h2', 'sec', 'About'));
    const os = App.platform ? App.platform.os : 'browser';
    p.appendChild(h('p', 'hint',
      `Platform: <b>${os === 'win32' ? 'Windows' : os === 'darwin' ? 'macOS' : os === 'linux' ? 'Linux' : 'browser'}</b> ·
       Input: <b>${TB.input.mode === 'global' ? 'global (every app)' : 'local (this window only)'}</b><br>
       Nothing you type is stored or transmitted. Keystrokes are counted and matched against
       trigger words in memory, then discarded.<br><br>
       <b>${esc(hotkeyName('menu'))}</b> toggles this menu from anywhere ·
       <b>${esc(hotkeyName('through'))}</b> toggles click-through.`));
  };

  // ================================================================
  TB.ui = {
    init(app) {
      App = app;
      el('menuBtn').onclick = () => { TB.audio.UI.click(); isOpen() ? close() : open(); };
      el('closeMenu').onclick = close;
      el('cratesChip').onclick = () => open('crates');
      el('pointsChip').onclick = () => open('crates');
      el('shiniesChip').onclick = () => open('crates');
      el('crateDone').onclick = closeCeremony;
      document.querySelectorAll('#tabs button[data-tab]').forEach(b =>
        b.onclick = () => { TB.audio.UI.click(); open(b.dataset.tab); });
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          if (!el('crateModal').classList.contains('hidden')) closeCeremony();
          else if (isOpen()) close();
        }
      });
    },
    open: open, close: close, isOpen: isOpen, refresh: refresh,
    toast: toast, ceremony: ceremony, clearThumbs: clearThumbs, fmt: fmt,
  };
})(window.TB = window.TB || {});
