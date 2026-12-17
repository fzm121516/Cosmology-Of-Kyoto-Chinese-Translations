'use strict';
const CokQoL = (() => {
  const U = CokUI, H = CokUI.h, store = H.store, touchUI = H.touchUI;
  const $ = (id) => document.getElementById(id);
  const T = (...a) => UiText.t(...a);
  const opt = {
    arrows: () => store.get('cok:arrows', '1') === '1',
    arrowsMode: () => (touchUI ? 'always' : store.get('cok:arrowsmode', 'hover')),
    itemTips: () => store.get('cok:itemtips', '1') === '1',
    softScare: () => store.get('cok:softscare', '0') === '1',
    autosave: () => store.get('cok:autosave', '1') === '1',
    gold: () => store.get('cok:gold', '1') === '1',
    interact: () => store.get('cok:interact', '0') === '1',
    itemIcons: () => store.get('cok:itemicons', '1') === '1',
  };
  let P = null;
  const Q = { scenes: 0, lastMovie: null, autoMovie: null, hsUntil: 0, progress: [], longTip: false };
  const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; (parent || $('root')).appendChild(e); return e; };
  const ready = () => P && P.movie && P.state !== 'loading';
  const dialogsOpen = () => ['confirm', 'msg', 'filedlg', 'settings', 'savewin', 'tutwin'].some((id) => $(id) && $(id).style.display === 'flex');
  const isScene = () => ready() && H.inGame() && !/\/(FINDFLDR|OPENING)\//i.test(P.movie.name);
  function scr(l, t, w, h) { const a = H.toScreen(l, t), b = H.toScreen(l + w, t + h); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, k: a.k }; }
  function place(e, l, t, w, h) { const s = scr(l, t, w, h); Object.assign(e.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: s.h + 'px' }); return s; }
  const show = (e, on) => { if (e.hidden !== !on) e.hidden = !on; };
  const castName = (sp) => H.castName(sp);
  const DIRS = { 1007: 'l', 1009: 'r', 1011: 'f', 1013: 'b' };
  function navZones() {
    const out = [];
    for (const sp of P.sprites.values()) {
      const cur = P.chanCursor && P.chanCursor.has(sp.ch) ? P.chanCursor.get(sp.ch) : sp.cursor;
      if (!sp.visible || !sp.cast || !cur) continue;
      const c = Array.isArray(cur) ? toNum(cur[0]) : 0, d = DIRS[c];
      if (!d || !P.respondsToMouse(sp)) continue;
      out.push({ d, sp, r: P.spriteRect(sp), approach: d === 'f' && approaches(sp) });
    }
    const have = new Set(out.map((z) => z.sp.ch));
    for (const sp of P.sprites.values()) {
      if (have.has(sp.ch) || !sp.visible || !sp.cast || !P.respondsToMouse(sp)) continue;
      const dd = dest(sp);
      if (!dd || !dd.movie || dd.movie === shortName(P.movie.name)) continue;
      const r = P.spriteRect(sp);
      if (r.h < 170 || r.w > 600) continue;                       // a whole-picture click is no way on
      const d = r.l <= 6 && r.w >= 110 ? 'l' : r.l + r.w >= 634 && r.w >= 110 ? 'r' : r.w >= 200 ? 'f' : null;
      if (d) out.push({ d, sp, r, implicit: true });
    }
    return out;
  }
  const APPROACH = /^(MONBAN|UBA1|MODORI1)$/;
  const NOT_THING = /^(G\d*|GO|OPEN)$/i;
  function zoneIsThing(sp) { const d = dest(sp); return !(d && !d.movie && NOT_THING.test(d.label || '')); }
  function approaches(sp) { const d = dest(sp); return !!d && (/^UP/.test(d.label || '') || APPROACH.test(d.movie || '')); }
  function approachRect(z) {
    let best = null, ba = 0;
    for (const sp of P.sprites.values()) {
      if (sp.ch === z.sp.ch || !sp.visible || !sp.cast || sp.ch <= 1) continue;
      const r = P.spriteRect(sp), cx = r.l + r.w / 2, cy = r.t + r.h / 2, a = r.w * r.h;
      if (cx < z.r.l || cx > z.r.l + z.r.w || cy < z.r.t || cy > z.r.t + z.r.h || r.t >= 253 || a > z.r.w * z.r.h * 0.8 || a < 150) continue;
      if (a > ba) { ba = a; best = r; }
    }
    return best || z.r;
  }
  const ITEM_RE = /^(huda|kagami|kama|kane|katana|kome|kusuri|kyou|nuno|sio|yumi|koi)ok(-e)?$/i;
  function itemSprites() {
    const out = [];
    for (const sp of P.sprites.values()) {
      if (!sp.visible || !sp.cast) continue;
      const m = ITEM_RE.exec(castName(sp));
      if (m) out.push({ key: m[1].toLowerCase(), sp, r: P.spriteRect(sp) });
    }
    return out;
  }
  const mapScripts = new WeakMap();
  function opensMap(scr0) {
    if (!scr0) return false;
    if (mapScripts.has(scr0)) return mapScripts.get(scr0);
    const v = (scr0.handlers || []).some((h) => (h.ops || []).some((o) => (o.op || o[0]) === 'extcall' && /showmapwindow|showrokudomapwindow/i.test(String(o.ref || o[3] || ''))));
    mapScripts.set(scr0, v);
    return v;
  }
  function compassSprite() {
    for (const sp of P.sprites.values()) if (sp.visible && sp.cast && sp.spriteScript && opensMap(P.scriptForCast(sp.spriteScript))) return sp;
    return null;
  }
  function clickAt(x, y) {
    P.mouse.x = x; P.mouse.y = y; P.mouse.down = true;
    P.events.push({ type: 'mouseDown', x, y });
    setTimeout(() => { P.mouse.down = false; P.events.push({ type: 'mouseUp', x, y }); }, 90);
  }
  const center = (r) => ({ x: Math.round(r.l + r.w / 2), y: Math.round(r.t + r.h / 2) });
  let arrowsBox, hsBox, askBox, askHint, askQuote, skipBtn, gameSkipBtn, introHint, itemTip, savedMark, mapRing, lookBtn, mapBtn;
  function build() {
    arrowsBox = el('div', 'qol-arrows');
    for (const d of ['l', 'r', 'f', 'b']) { const a = el('div', 'qarr ' + d, arrowsBox); a.dataset.d = d; }
    hsBox = el('div', 'qol-hs'); hsBox.hidden = true;
    askBox = el('div', 'qol-ask'); askBox.hidden = true;
    askHint = el('div', 'qol-askhint'); askHint.hidden = true;
    askQuote = el('div', 'qol-askquote'); askQuote.hidden = true;
    skipBtn = el('button', 'qol-skip'); skipBtn.type = 'button'; skipBtn.hidden = true;
    skipBtn.addEventListener('click', (e) => { e.preventDefault(); skip(); skipBtn.blur(); });
    gameSkipBtn = el('button', 'qol-skip qol-gameskip'); gameSkipBtn.type = 'button'; gameSkipBtn.hidden = true;
    gameSkipBtn.addEventListener('click', (e) => { e.preventDefault(); skipGame(); gameSkipBtn.blur(); });
    introHint = el('div', 'qol-introhint'); introHint.hidden = true;
    itemTip = el('div', 'qol-itemtip'); itemTip.hidden = true;
    savedMark = el('div', 'qol-saved'); savedMark.hidden = true;
    mapRing = el('div', 'qol-mapring'); mapRing.hidden = true;
    const tiles = $('tiles'), quick = $('quick'), gear = $('setbtn'), anchor = tiles.contains(gear) ? gear : null;
    lookBtn = document.createElement('button'); lookBtn.id = 'lookbtn'; lookBtn.type = 'button'; lookBtn.disabled = true;   // until a game runs
    lookBtn.innerHTML = '<i class="ic">' + H.icon('eye') + '</i><span class="lbl"></span>';
    mapBtn = document.createElement('button'); mapBtn.id = 'mapbtn'; mapBtn.type = 'button'; mapBtn.disabled = true;
    mapBtn.innerHTML = '<i class="ic">' + H.icon('map') + '</i><span class="lbl"></span>';
    tiles.insertBefore(mapBtn, anchor);
    if (quick) quick.prepend(lookBtn); else tiles.insertBefore(lookBtn, mapBtn);
    lookBtn.addEventListener('click', (e) => { e.preventDefault(); toggleHotspots(); lookBtn.blur(); });
    mapBtn.addEventListener('click', (e) => { e.preventDefault(); openMap(); mapBtn.blur(); });
    const play = $('play'), cont = document.createElement('button');
    cont.id = 'continue'; cont.type = 'button'; cont.hidden = true;
    play.after(cont);
    cont.addEventListener('click', continueFromStart);
    settingsRows();
    texts();
    U.onLang(texts);
  }
  function texts() {
    lookBtn.lastChild.textContent = T('look'); lookBtn.title = T('look.tip');
    mapBtn.lastChild.textContent = T('map'); mapBtn.title = T('map.tip');
    skipBtn.textContent = '⏭ ' + T('skip.line'); skipBtn.title = T('skip.line.tip');
    gameSkipBtn.textContent = '⏭ ' + T('skip.game'); gameSkipBtn.title = T('skip.game.tip');
    introHint.textContent = T(touchUI ? 'intro.hint.touch' : 'intro.hint');
    const c = $('continue'); if (c) { c.textContent = T('continue'); c.title = T('continue.tip'); c.hidden = !hasSaves() || !!P; }
    savedMark.textContent = T('saved.mark');
    const ch = $('clickhint'); if (ch && touchUI) { ch.dataset.t = 'click.continue.touch'; ch.textContent = T('click.continue.touch'); }
    for (const n of document.querySelectorAll('[data-qt]')) n.textContent = T(n.dataset.qt);
  }
  function sw(key, def, label, help, onChange) {
    const row = document.createElement('div'); row.className = 'hintsrow';
    const lab = document.createElement('label'); lab.className = 'switch';
    const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = store.get(key, def) === '1';
    const sp = document.createElement('span'); sp.dataset.qt = label; sp.textContent = T(label);
    lab.append(inp, sp); row.appendChild(lab);
    inp.addEventListener('change', () => { store.set(key, inp.checked ? '1' : '0'); if (onChange) onChange(inp.checked); refresh(); });
    const frag = [row];
    if (help) { const p = document.createElement('p'); p.className = 'help'; p.dataset.qt = help; p.textContent = T(help); frag.push(p); }
    return frag;
  }
  function settingsRows() {
    const hints = document.querySelector('#settings .sec-hints .card');
    if (hints) {
      hints.append(...sw('cok:arrows', '1', 'set.arrows', 'set.arrows.help'));
      hints.append(...sw('cok:gold', '1', 'set.gold', 'set.gold.help'));
      hints.append(...sw('cok:interact', '0', 'set.interact', null, () => { if (P) P.needRender = true; }));
      if (!touchUI) {
        const row = document.createElement('div'); row.className = 'hintsrow qol-mode';
        const t = document.createElement('span'); t.dataset.qt = 'set.arrows.mode'; t.textContent = T('set.arrows.mode');
        const seg = document.createElement('span'); seg.className = 'seg3';
        for (const m of ['hover', 'always']) {
          const b = document.createElement('button'); b.type = 'button'; b.dataset.mode = m; b.dataset.qt = 'set.arrows.' + m; b.textContent = T('set.arrows.' + m);
          b.addEventListener('click', () => { store.set('cok:arrowsmode', m); refresh(); });
          seg.appendChild(b);
        }
        row.append(t, seg); hints.appendChild(row);
      }
      if (!touchUI) hints.append(...sw('cok:dircursor', '0', 'set.dircursor', 'set.dircursor.help', applyDirCursor));
      hints.append(...sw('cok:itemtips', '1', 'set.itemtips', 'set.itemtips.help'));
      hints.append(...sw('cok:itemicons', '1', 'set.itemicons', null, () => { if (P) P.needRender = true; }));
    }
    const game = document.querySelector('#settings .sec-game .card');
    if (game) {
      game.append(...sw('cok:autosave', '1', 'set.autosave', null));
      const p = document.createElement('p'); p.className = 'qnote'; p.dataset.qt = 'set.autosave.help'; p.textContent = T('set.autosave.help'); game.appendChild(p);
      const c = document.createElement('button'); c.type = 'button'; c.id = 'st-continue'; c.dataset.qt = 'continue'; c.textContent = T('continue');
      c.addEventListener('click', () => { H.closeSettings(); continueGame(); });
      game.querySelector('.btns').before(c);
    }
    const sound = document.querySelector('#settings .sec-sound .card');
    if (sound) {
      sound.append(...sw('cok:softscare', '0', 'set.softscare', null, applySoftScare));
      const p = document.createElement('p'); p.className = 'qnote'; p.dataset.qt = 'set.softscare.help'; p.textContent = T('set.softscare.help'); sound.appendChild(p);
    }
    refresh();
  }
  function refresh() {
    for (const b of document.querySelectorAll('.qol-mode [data-mode]')) b.classList.toggle('on', b.dataset.mode === opt.arrowsMode());
    for (const r of document.querySelectorAll('.qol-mode')) r.style.opacity = opt.arrows() ? '' : '.45';
    const c = $('st-continue'); if (c) c.disabled = !hasSaves();
  }
  let zonesKey = '', flashUntil = 0;
  const shortName = (m) => String(m || '').split(/[\/:]/).pop().replace(/\.DXR$/i, '').toUpperCase();
  let visited = null;
  function vload() {
    if (!visited) { try { visited = new Set(JSON.parse(store.get('cok:visited', '[]'))); } catch (_) { visited = new Set(); } }
    return visited;
  }
  function visitedList() { return [...vload()].slice(-4000); }
  function setVisited(list) { visited = new Set(list); vsave(); Q.lost = false; Q.oldSteps = 0; Q.lastPlaceT = performance.now(); }
  function vsave() { store.set('cok:visited', JSON.stringify([...visited].slice(-4000))); }
  function curLabel() {
    const lm = P.movie.labelMap || {}, f = P.frameIndex + 1;
    let best = '', bf = -1;
    for (const k in lm) { const v = lm[k]; if (v <= f && v > bf) { bf = v; best = k; } }
    return best.toUpperCase();
  }
  function markVisited(step) {
    const v = vload(), m = shortName(P.movie.name), k = m + ':' + curLabel();
    const newPlace = !v.has(m), newSpot = !v.has(k);
    if (newPlace) v.add(m);
    if (newSpot) v.add(k);
    if (newPlace || newSpot) { vsave(); Q.lastNew = performance.now(); }
    (Q.seenAt || (Q.seenAt = new Map())).set(m, performance.now());
    if (step) lostStep(newPlace, newSpot);
  }
  function lostStep(newPlace, newSpot) {
    const now = performance.now();
    if (newPlace) { Q.oldSteps = 0; Q.lastPlaceT = now; if (Q.lost) { Q.lost = false; zonesKey = ''; } return; }
    Q.oldSteps = newSpot ? 0 : (Q.oldSteps || 0) + 1;
    const long = now - (Q.lastPlaceT || now) > 60000;
    if (!Q.lost && opt.gold() && (Q.oldSteps >= 8 || (Q.oldSteps >= 4 && long))) {
      Q.lost = true; zonesKey = '';
      if (!Q.lostToastT || now - Q.lostToastT > 300000) { Q.lostToastT = now; H.toast(T('gold.lost')); }
    }
  }
  const destCache = new WeakMap();
  function dest(sp) {
    const sc = sp.spriteScript && P.scriptForCast(sp.spriteScript);
    if (!sc) return null;
    if (destCache.has(sc)) return destCache.get(sc);
    let d = null;
    for (const h of sc.handlers || []) {
      const ops = h.ops || [];
      for (let i = 0; i < ops.length && !d; i++) {
        const o = ops[i], op = o.op || o[0], ref = String(o.ref || o[3] || '');
        if (op !== 'extcall' || !/^(jumpmovie|go)$/i.test(ref)) continue;
        const args = [];
        for (let j = i - 1; j >= 0 && args.length < 3; j--) {
          const q = ops[j], qo = q.op || q[0];
          if (qo === 'pushcons') args.unshift(String(q.ref || q[3] || ''));
          else if (!/^pusharglist/.test(qo)) break;
        }
        if (/jumpmovie/i.test(ref) && args.length) d = { movie: shortName(args[0]), label: (args[1] || '').toUpperCase() };
        else if (/^go$/i.test(ref) && args.length === 1) d = { movie: null, label: args[0].toUpperCase() };
      }
      if (d) break;
    }
    destCache.set(sc, d);
    return d;
  }
  function seenSet(zones) {
    const out = new Set();
    if (!isScene()) return out;
    const v = vload(), cur = shortName(P.movie.name);
    for (const z of zones) {
      const d = dest(z.sp);
      if (!d) continue;
      if (d.movie && d.movie !== cur ? v.has(d.movie) : (d.label && v.has(cur + ':' + d.label))) out.add(z.sp.ch);
    }
    return out;
  }
  function goldSet(zones) {
    const g = new Set(), views = new Set();
    if (!opt.gold() || !isScene()) return g;
    const v = vload(), cur = shortName(P.movie.name);
    for (const z of zones) {
      const d = dest(z.sp);
      if (!d) continue;
      if (d.movie && d.movie !== cur) { if (!v.has(d.movie)) g.add(z.sp.ch); }
      else if (d.label && !v.has(cur + ':' + d.label)) views.add(z.sp.ch);
    }
    if (g.size) return g;
    if (views.size) return views;
    if (Q.lost) {
      let best = null, bt = Infinity;
      for (const z of zones) {
        const d = dest(z.sp);
        if (!d || !d.movie || d.movie === cur) continue;
        const t = (Q.seenAt && Q.seenAt.get(d.movie)) || 0;
        if (t < bt) { bt = t; best = z; }
      }
      if (best) g.add(best.sp.ch);
    }
    return g;
  }
  const ARROW_COL = { nav: ['#8c7cf0', '#c4baff', '#5a4cc0'], seen: ['#6c62b0', '#948ad0', '#463c90'], gold: ['#ffce40', '#fff0a0', '#c08a10'] };
  const arrowArt = new Map();
  const AW = 15, AH = 15;
  const arrowSize = (d) => (d === 'l' || d === 'r' ? [AH * 2, AW * 2] : [AW * 2, AH * 2]);
  function arrowURL(d, kind) {
    const key = d + kind;
    if (arrowArt.has(key)) return arrowArt.get(key);
    const vert = d === 'f' || d === 'b';
    const cv = document.createElement('canvas'); cv.width = vert ? AW : AH; cv.height = vert ? AH : AW;
    const g = cv.getContext('2d'), [base, light, dark] = ARROW_COL[kind] || ARROW_COL.nav;
    const cells = new Set(), add = (x, y) => cells.add(x + ',' + y);
    for (let y = 0; y < 7; y++) for (let x = 7 - y; x <= 7 + y; x++) add(x, y + 4);   // pointing up
    const rot = ([x, y]) => d === 'f' ? [x, y] : d === 'b' ? [x, AH - 1 - y] : d === 'l' ? [y, x] : [AH - 1 - y, x];
    const at = (x, y) => cells.has(x + ',' + y);
    const put = (x, y, c) => { const [rx, ry] = rot([x, y]); g.fillStyle = c; g.fillRect(rx, ry, 1, 1); };
    for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
      if (at(x, y)) continue;
      if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) put(x, y, '#000');
    }
    for (const c of cells) {
      const [x, y] = c.split(',').map(Number);
      put(x, y, !at(x, y - 1) || !at(x - 1, y) ? light : !at(x, y + 1) || !at(x + 1, y) ? dark : base);
    }
    const url = 'url(' + cv.toDataURL() + ')';
    arrowArt.set(key, url);
    return url;
  }
  function updateArrows() {
    const on = opt.arrows() && isScene() && !dialogsOpen() && !H.frameAsks(P) && !P.skip && $('keybtn').hidden && /checkquit/i.test(lstr(P.props.mouseUpScript));
    const zones = on ? navZones() : [];
    const mv = (P.movie && P.movie.name) || '', now = performance.now();
    if (zones.length && zonesKey !== mv) { zonesKey = mv; flashUntil = now + 1400; }
    const flash = performance.now() < flashUntil, always = opt.arrowsMode() === 'always';
    const under = !touchUI ? P.mouseSpriteAt(P.mouse.x, P.mouse.y) : 0;
    const gold = zones.length && (Q.lost || Q.hs) ? goldSet(zones) : new Set();
    const seen = zones.length ? seenSet(zones) : new Set();
    for (const a of arrowsBox.children) {
      const z = zones.find((q) => q.d === a.dataset.d && !q.approach);
      if (!z) { if (!(a.style.display === 'block' && a._mv === mv && now - (a._t || 0) < 600)) a.style.display = 'none'; continue; }
      a._mv = mv; a._t = now;
      const r = z.r, [sw, sh] = arrowSize(z.d);
      let x, y;
      if (z.d === 'l') { x = r.l + 8; y = Math.max(r.t + 10, Math.min(r.t + r.h - sh - 10, r.t + r.h / 2 - sh / 2)); }
      else if (z.d === 'r') { x = r.l + r.w - sw - 8; y = Math.max(r.t + 10, Math.min(r.t + r.h - sh - 10, r.t + r.h / 2 - sh / 2)); }
      else if (z.d === 'f') { x = r.l + r.w / 2 - sw / 2; y = Math.max(r.t + 8, Math.min(250 - sh, r.t + r.h * 0.5 - sh / 2)); }
      else { x = r.l + r.w / 2 - sw / 2; y = Math.min(250, r.t + r.h) - sh - 6; }
      a.style.display = 'block';
      place(a, x, y, sw, sh);
      const hot = under === z.sp.ch;
      a.classList.toggle('hot', hot);
      const g = gold.has(z.sp.ch);
      a.classList.toggle('gold', g);
      const dim = !g && seen.has(z.sp.ch);
      a.classList.toggle('seen', dim);
      const img = arrowURL(z.d, g ? 'gold' : dim ? 'seen' : 'nav');
      if (a.dataset.img !== img) { a.dataset.img = img; a.style.backgroundImage = img; }
      a.style.opacity = Q.hs ? '.95' : flash ? (dim ? '.6' : '.95') : (g || hot ? (dim && !g ? '.7' : '.95') : (always ? (dim ? '.35' : '.6') : '0'));
      a.classList.toggle('flash', flash);
    }
    return zones;
  }
  const HS_TIME = 2600;
  function toggleHotspots() {
    if (Q.hs) { Q.hs = null; lookBtn.classList.remove('on'); if (P) P.needRender = true; return; }
    showHotspots();
  }
  function showHotspots() {
    if (!ready()) return;
    const marks = [], done = new Set();
    const onMap = /\/FINDFLDR\/MAP\.DXR$/i.test(P.movie.name), onRef = /\/FINDFLDR\/FIND/i.test(P.movie.name);
    const zs = navZones(), gold = goldSet(zs);
    for (const z of zs) {
      if (z.approach) marks.push({ k: 'obj', r: approachRect(z) });
      done.add(z.sp.ch);
    }
    for (const it of itemSprites()) { marks.push({ k: 'item', ch: it.sp.ch, r: it.r, label: T('item.' + it.key) }); done.add(it.sp.ch); }
    const comp = compassSprite(); if (comp) done.add(comp.ch);
    for (const sp of P.sprites.values()) {
      if (done.has(sp.ch) || !sp.visible || !sp.cast || !P.respondsToMouse(sp)) continue;
      if (onMap && /-mark$/i.test(castName(sp))) continue;          // the "you are here" mark has its ring
      const r = P.spriteRect(sp);
      if (r.w * r.h > 640 * 480 * 0.6 || r.w < 3 || r.h < 3) continue;
      const mr = P.member(sp.cast);
      if (mr && mr.m.type === 'text' && P.isEditable(sp, mr.m)) continue;
      if (onRef) {
        if (!mr || mr.m.type === 'shape') continue;                                   // the selection bar
        if (mr.m.type === 'text' && !String(mr.m.liveText ?? mr.m.text ?? '').trim()) continue;   // an empty list line
        if (Math.abs(r.l - 24) < 4 && Math.abs(r.t - 268) < 4 && r.h > 150) {           // one picture holds all sections
          for (let i = 0; i < 7; i++) marks.push({ k: 'btn', r: { l: 24, t: 269 + i * 17.3, w: 124, h: 16 } });
          for (const [x, y] of [[24, 401], [86, 401], [24, 429]]) marks.push({ k: 'btn', r: { l: x, t: y, w: 18, h: 18 } });
          continue;
        }
        marks.push({ k: 'btn', r }); continue;
      }
      if (!onMap && isScene() && (!mr || mr.m.type === 'shape' || !castName(sp))) {
        if (!zoneIsThing(sp)) continue;
      }
      if (isScene() && r.w * r.h > 640 * 220 * 0.6) continue;
      if (!onMap && (r.t + r.h <= 34 || (r.t >= 455 && (r.l + r.w <= 24 || r.l >= 616)))) continue;
      if (onMap && r.w > 200 && r.h > 200) { marks.push({ k: 'back', r, label: T('hs.mapback') }); continue; }
      marks.push({ k: 'obj', r });
    }
    const objs = marks.filter((m) => m.k === 'obj').sort((a, b) => b.r.w * b.r.h - a.r.w * a.r.h), keep = [];
    const inside = (a, b) => {
      const w = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), h = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
      return w > 0 && h > 0 && w * h >= 0.6 * a.w * a.h;
    };
    for (const m of objs) if (m.r.w >= 12 && m.r.h >= 12 && !keep.some((k) => inside(m.r, k.r))) keep.push(m);
    for (let i = marks.length - 1; i >= 0; i--) if (marks[i].k === 'obj' && !keep.includes(marks[i])) marks.splice(i, 1);
    Q.hs = { t0: performance.now(), marks };
    if (!marks.length && !zs.length) H.toast(T('hs.none'));          // the button did work: there is just nothing here
    lookBtn.classList.add('on'); lookBtn.classList.remove('nudge'); Q.lastNew = performance.now();
    P.needRender = true;
  }
  function updateHotspots() {
    if (!Q.hs) return;
    if (performance.now() - Q.hs.t0 > HS_TIME) { Q.hs = null; lookBtn.classList.remove('on'); }
    if (P) P.needRender = true;
  }
  const HSCOL = { btn: '64,232,64', obj: '64,232,64', back: '64,232,64', item: '255,154,26', nav: '140,124,240', gold: '255,206,64' };
  const fill = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  function shape(ctx, rects, rgb) {
    for (const [x, y, w, h] of rects) fill(ctx, x - 1, y - 1, w + 2, h + 2, '#000');
    for (const [x, y, w, h] of rects) fill(ctx, x, y, w, h, 'rgb(' + rgb + ')');
  }
  function corners(ctx, l, t, r, b, rgb) {
    const L = Math.max(4, Math.min(12, Math.round(Math.min(r - l, b - t) / 4)));
    shape(ctx, [[l, t, L, 2], [l, t, 2, L], [r - L, t, L, 2], [r - 2, t, 2, L], [l, b - 2, L, 2], [l, b - L, 2, L], [r - L, b - 2, L, 2], [r - 2, b - L, 2, L]], rgb);
  }
  function pointer(ctx, cx, tip, rgb, n = 5) {        // a small pixel triangle pointing down, its tip at y = tip
    const rows = [];
    for (let i = 0; i < n; i++) rows.push([cx - i, tip - i, 1 + 2 * i, 1]);
    shape(ctx, rows, rgb);
  }
  function navArrow(ctx, d, l, t, r, b, rgb, big) {
    const rows = [], mx = Math.round((l + r) / 2), my = Math.round((t + b) / 2), n = big ? 12 : 8;
    for (let i = 0; i < n; i++) {
      if (d === 'l') rows.push([l + 5 + i, my - i, 1, 1 + 2 * i]);
      else if (d === 'r') rows.push([r - 6 - i, my - i, 1, 1 + 2 * i]);
      else if (d === 'f') rows.push([mx - i, Math.round(t + (b - t) * 0.45) + i, 1 + 2 * i, 1]);
      else rows.push([mx - i, b - 7 - i, 1 + 2 * i, 1]);
    }
    shape(ctx, rows, rgb);
  }
  function label(ctx, text, cx, y, rgb) {
    const ja = /[^\u0000-\u04ff]/.test(text);
    let w;
    if (ja || !P.font) { ctx.font = '12px "MS Gothic", "Osaka", monospace'; w = Math.ceil(ctx.measureText(text).width); }
    else w = P.font.width(text, 16);
    const h = ja || !P.font ? 13 : P.font.size(16).height;
    const x = Math.max(2, Math.min(638 - w, Math.round(cx - w / 2)));
    fill(ctx, x - 2, y - 1, w + 4, h + 2, '#000');
    if (ja || !P.font) { ctx.fillStyle = 'rgb(' + rgb + ')'; ctx.textBaseline = 'top'; ctx.fillText(text, x, y); }
    else P.font.draw(ctx, text, x, y, 16, rgb);
  }
  function sceneObjects() {
    const zs = navZones(), skip = new Set(zs.map((z) => z.sp.ch));
    for (const it of itemSprites()) skip.add(it.sp.ch);
    const comp = compassSprite(); if (comp) skip.add(comp.ch);
    const all = [];
    for (const sp of P.sprites.values()) {
      if (skip.has(sp.ch) || !sp.visible || !sp.cast || !P.respondsToMouse(sp)) continue;
      const r = P.spriteRect(sp);
      if (r.t + r.h <= 34 || r.t >= 253 || r.w < 12 || r.h < 12) continue;                  // only inside the picture
      if (r.w * r.h > 640 * 220 * 0.3) continue;
      const mr = P.member(sp.cast);
      if (mr && mr.m.type === 'text') continue;
      if (!mr || mr.m.type === 'shape' || !castName(sp)) {
        if (!zoneIsThing(sp)) continue;
      }
      all.push(r);
    }
    all.sort((a, b) => b.w * b.h - a.w * a.h);
    const inside = (a, b) => {
      const w = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), h = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
      return w > 0 && h > 0 && w * h >= 0.6 * a.w * a.h;
    };
    for (const z of zs) if (z.approach) all.unshift(approachRect(z));
    const keep = [];
    for (const r of all) if (!keep.some((k) => inside(r, k))) keep.push(r);
    return keep.slice(0, 4);
  }
  const pplOverlay = {
    need: () => !!(opt.interact() && !Q.hs && isScene() && !dialogsOpen() && !P.skip && !H.frameAsks(P) && $('keybtn').hidden &&
      /checkquit/i.test(lstr(P.props.mouseUpScript))),
    draw(ctx) {
      const bob = Math.floor(performance.now() / 420) % 2;
      for (const r of sceneObjects()) {
        const cx = Math.round(r.l + r.w / 2), top = Math.round(r.t);
        pointer(ctx, cx, (top - 5 >= 42 ? top - 5 : top + 11) - bob, '64,232,64', 7);
      }
    },
  };
  const onMapScreen = () => ready() && /\/FINDFLDR\/MAP[A-Z]*\.DXR$/i.test(P.movie.name);
  function mapSprite() {
    let best = null, ba = 0;
    for (const sp of P.sprites.values()) {
      if (!sp.visible || !sp.cast || !P.respondsToMouse(sp)) continue;
      const r = P.spriteRect(sp), a = r.w * r.h;
      if (a > ba && a < 640 * 480 * 0.9) { ba = a; best = r; }
    }
    return best;
  }
  function mapImageRect() {
    let best = null, ba = 0;
    for (const sp of P.sprites.values()) {
      if (!sp.visible || !sp.cast) continue;
      const r = P.spriteRect(sp), a = r.w * r.h;
      if (r.w < 600 && r.h > 150 && a > ba) { ba = a; best = r; }
    }
    return best;
  }
  function closeMap() {
    if (P.playBack && P.playStack && P.playStack.length) { P.playBack(); P.needRender = true; return true; }
    if (Q.lastScene) { P.goMovie('@:' + Q.lastScene.name.replace(/\.DXR$/i, '').replace(/\//g, ':'), Q.lastScene.frame); return true; }
    const r = mapSprite();
    if (!r) return false;
    const c = center(r); clickAt(c.x, c.y);
    return true;
  }
  function wispTarget() {
    const zs = navZones(), g = goldSet(zs), z = zs.find((q) => g.has(q.sp.ch));
    if (!z) return null;
    const r = z.r, mx = r.l + r.w / 2, my = Math.min(240, r.t + r.h / 2);
    if (z.d === 'l') return [r.l + 22, my];
    if (z.d === 'r') return [r.l + r.w - 22, my];
    if (z.d === 'f') return [mx, r.t + r.h * 0.42];
    return [mx, Math.min(240, r.t + r.h - 24)];
  }
  function wisp(ctx, x, y, now) {
    const f = Math.floor(now / 110) % 3, sway = [0, 1, -1][f];
    const glow = (rx, ry, w, h, a) => { ctx.fillStyle = 'rgba(140,200,255,' + a + ')'; ctx.fillRect(x + rx, y + ry, w, h); };
    glow(-7, -5, 15, 11, 0.10); glow(-6, -7, 13, 15, 0.10); glow(-5, -16, 11, 9, 0.08);
    const body = [[-2, -4, 5], [-3, -3, 7], [-4, -2, 9], [-4, -1, 9], [-4, 0, 9], [-4, 1, 9], [-3, 2, 7], [-2, 3, 5]];
    const tail = [[-2 + sway, -5, 4], [-1 + sway, -6, 3], [-1 + sway * 2, -7, 3], [0 + sway * 2, -8, 2], [0 + sway * 2, -9, 2], [1 + sway * 3, -10, 1], [1 + sway * 3, -11, 1]];
    ctx.fillStyle = 'rgb(120,190,255)';
    for (const [dx, dy, w] of body.concat(tail)) ctx.fillRect(x + dx, y + dy, w, 1);
    ctx.fillStyle = 'rgb(210,240,255)';
    for (const [dx, dy, w] of [[-2, -2, 5], [-3, -1, 7], [-3, 0, 7], [-2, 1, 5]]) ctx.fillRect(x + dx, y + dy, w, 1);
    ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - 1, 2, 2);
  }
  const WISP_ON = false;          // the owner: "without the light for now"
  const wispOverlay = {
    need: () => !!(WISP_ON && Q.lost && opt.gold() && !Q.hs && isScene() && !dialogsOpen() && !P.skip && !H.frameAsks(P) &&
      $('keybtn').hidden && /checkquit/i.test(lstr(P.props.mouseUpScript))),
    draw(ctx) {
      const tg = wispTarget();
      if (!tg) return;
      const now = performance.now(), t = (now % 3600) / 3600, k = Math.min(1, t / 0.5), e = 1 - Math.pow(1 - k, 3);
      const x = 320 + (tg[0] - 320) * e, y = 150 + (tg[1] - 150) * e + Math.sin(now / 200) * 3 - Math.sin(k * Math.PI) * 18;
      wisp(ctx, Math.round(x), Math.round(Math.max(44, Math.min(246, y))), now);
    },
  };
  const hsOverlay = {
    need: () => !!Q.hs,
    draw(ctx) {
      const t = performance.now() - Q.hs.t0;
      if (!(t < 300 || (t > 420 && t < 720) || (t > 840 && t < HS_TIME))) return;     // blink, blink, hold
      const bob = Math.floor(t / 260) % 2;
      for (const m of Q.hs.marks) {
        const rr = (m.ch && iconRects.get(m.ch)) || m.r, rgb = HSCOL[m.k];
        const l = Math.max(2, Math.round(rr.l)), tp = Math.max(2, Math.round(rr.t));
        const r = Math.min(638, Math.round(rr.l + rr.w));
        const b = Math.min(m.k !== 'item' && rr.t < 250 ? 255 : 478, Math.round(rr.t + rr.h));
        if (m.k === 'nav' || m.k === 'gold') { navArrow(ctx, m.d, l, tp, r, b, rgb, m.k === 'gold'); continue; }
        corners(ctx, l - 2, tp - 2, r + 2, b + 2, rgb);
        if (m.k === 'obj') pointer(ctx, Math.round((l + r) / 2), (tp - 6 >= 40 ? tp - 6 : tp + 10) - bob, rgb);
        if (m.k === 'item' && m.label) label(ctx, m.label, (l + r) / 2, Math.max(258, tp - 18), rgb);
        if (m.k === 'back' && m.label) label(ctx, m.label, (l + r) / 2, b - 20, rgb);
      }
    },
  };
  function kaiwaField() { return H.spriteNamed(/^KaiwaWindow$/i); }
  function updateAsk() {
    const S = U._state;
    const asking = ready() && H.frameAsks(P) && S.hints && performance.now() - (S.answeredAt || 0) > 1500 && !dialogsOpen();
    if (asking) Q.askSeen = performance.now();
    const hold = !asking && Q.askSeen && performance.now() - Q.askSeen < 600 && ready() && H.frameAsks && !dialogsOpen() && performance.now() - (S.answeredAt || 0) > 1500;
    const f = asking || hold ? kaiwaField() : null;
    if (!f) { show(askBox, false); show(askHint, false); show(askQuote, false); return null; }
    const r = P.spriteRect(f);
    place(askBox, r.l - 3, r.t - 3, r.w + 6, r.h + 6);
    const typing = $('edit').style.display === 'block' && document.activeElement === $('edit') && $('edit').value.trim();
    askHint.textContent = T(touchUI ? 'ask.hint.touch' : 'ask.hint');
    const s = scr(r.l, r.t + r.h + 6, r.w, 16);
    Object.assign(askHint.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', fontSize: Math.max(11, Math.min(15, Math.round(11 * s.k))) + 'px' });
    show(askBox, true); show(askHint, !typing);
    const quote = !lineVisible() && Q.lastLine && Q.lastLine.movie === P.movie.name ? Q.lastLine.text : '';
    if (quote) {
      askQuote.textContent = quote;
      const q = scr(170, 262, 300, Math.max(20, r.t - 268));
      Object.assign(askQuote.style, { left: q.x + 'px', top: q.y + 'px', width: q.w + 'px', maxHeight: q.h + 'px', fontSize: Math.max(11, Math.min(15, Math.round(11 * q.k))) + 'px' });
    }
    show(askQuote, !!quote);
    return r;
  }
  function lineVisible() {
    const s = P.subtitle;
    return !!(s && s.movie === P.movie.name && (lstr(s.j) + lstr(s.e)).replace(/[\s　]|Å@/g, ''));
  }
  function playing() {
    const now = performance.now();
    Q.progress.push([now, P.frameIndex, P.movie]);
    while (Q.progress.length && now - Q.progress[0][0] > 1200) Q.progress.shift();
    const first = Q.progress[0];
    const moved = first && first[2] === P.movie && P.frameIndex - first[1] >= 3;
    const voice = [...P.soundChannels.values()].some((e) => e.playing && !e.loop);
    return moved || voice;
  }
  function rememberLine() {
    if (!ready() || !lineVisible()) return;
    const s = P.subtitle, t = lstr(U.lang() === 'ja' ? s.j : s.e).replace(/Å@/g, '').trim();
    if (t) Q.lastLine = { movie: P.movie.name, text: t };
  }
  function updateSkip() {
    const can = isScene() && !dialogsOpen() && !P.skip && !P.waitClick && !H.frameAsks(P) && $('keybtn').hidden && lineVisible() && playing();
    if (can) Q.skipSeen = performance.now();
    const vis = can || (Q.skipSeen && performance.now() - Q.skipSeen < 700 && isScene() && !H.frameAsks(P));
    show(skipBtn, !!vis);
    if (vis) {
      const s = scr(330, 446, 145, 24);
      Object.assign(skipBtn.style, { left: (s.x + s.w) + 'px', top: s.y + 'px', fontSize: Math.max(12, Math.round(12.5 * s.k)) + 'px' });
      const sr = H.stageRect(), bw = skipBtn.offsetWidth, bh = skipBtn.offsetHeight;
      skipBtn.style.left = Math.max(sr.left + bw + 4, Math.min(sr.right - 4, s.x + s.w)) + 'px';
      skipBtn.style.top = Math.max(sr.top + 4, Math.min(sr.bottom - bh - 4, s.y)) + 'px';
    }
  }
  function skip() { if (P && P.skipLine()) { Q.skipSeen = 0; skipBtn.hidden = true; } }
  function updateIntroHint() {
    const on = !!(P && P.introActive && P.introActive()) && !dialogsOpen();
    if (on && store.get('cok:introhint', '0') !== '1') {
      Q.introHint = true;
      const turned = P.intro.pages > 0;
      show(introHint, !turned);
      if (turned) store.set('cok:introhint', '1');
      if (!turned) {
        const sr = H.stageRect(), k = sr.width / 640;
        introHint.style.fontSize = Math.max(12, Math.round(14 * k)) + 'px';
        const hh = introHint.offsetHeight || 20, vh = window.innerHeight;
        const y = sr.bottom + 8 + hh <= vh ? sr.bottom + 8 : sr.top - 8 - hh >= 0 ? sr.top - 8 - hh : sr.top + 6;
        Object.assign(introHint.style, { left: (sr.left + 4) + 'px', top: y + 'px' });
      }
      return;
    }
    if (!on && Q.introHint) { Q.introHint = false; store.set('cok:introhint', '1'); }
    show(introHint, false);
  }
  const SUGOROKU = /\/MAP03\/SUGOROKU\.DXR$/i;
  function updateGameSkip() {
    const f = ready() && SUGOROKU.test(P.movie.name) ? P.frameIndex + 1 : 0;
    const vis = f >= 5 && f < 86 && !Q.gameSkipped && !dialogsOpen();
    show(gameSkipBtn, vis);
    if (vis) {
      const s = scr(168, 446, 145, 24);
      gameSkipBtn.style.fontSize = Math.max(12, Math.round(12.5 * s.k)) + 'px';
      gameSkipBtn.style.left = (s.x + gameSkipBtn.offsetWidth) + 'px';
      gameSkipBtn.style.top = s.y + 'px';
    }
  }
  function skipGame() {
    if (!ready() || !SUGOROKU.test(P.movie.name) || Q.gameSkipped) return;
    Q.gameSkipped = P.movie; gameSkipBtn.hidden = true;
    const mv = P.movie, tx = (k, o) => (typeof mv.text === 'function' ? mv.text(k, o) : o);
    const q = (t) => '"' + lstr(t).replace(/"/g, "'") + '"';
    P.doString('set the romanLingo = 0\r' +
      'putjimaku ' + q(tx('MAP03/SUGOROKU:3#24', 'ええいっ。負けてしもうた。')) + ', ' + q(tx('MAP03/SUGOROKU:3#25', "What's this?  I've lost.")) + '\r' +
      'puppetSound "F-17-41"\r');
    P.paraSet(53, 1);     // myparadata(mput, 53, 1) of the real win (a do-string has no "global myparadata")
    P.needRender = true;
    setTimeout(() => { if (P && P.movie === mv) P.doString('jumpmovie "SUZAKMN1", "MON-CLOSE"'); }, 2600);
  }
  const icons = {};
  const iconRects = new Map();     // channel -> the drawn picture (game coordinates): it is the item's click area too
  for (const [k, src] of Object.entries(typeof COK_ITEM_ICONS !== 'undefined' ? COK_ITEM_ICONS : {})) { const im = new Image(); im.src = src; icons[k] = im; }
  const itemOverlay = {
    need: () => { if (!opt.itemIcons()) { iconRects.clear(); return false; } return !!(P && P.movie && itemSprites().length); },
    draw(ctx) {
      const all = itemSprites();
      iconRects.clear();
      for (const it of all) {
        const im = icons[it.key];
        if (!im || !im.complete || !im.naturalWidth) continue;
        const r = it.r, cx = r.l + r.w / 2, cy = r.t + r.h / 2;
        let room = 90;
        for (const o of all) if (o !== it) room = Math.min(room, Math.max(Math.abs(o.r.l + o.r.w / 2 - cx), Math.abs(o.r.t + o.r.h / 2 - cy)) - 3);
        let s = Math.max(24, Math.min(64, room));
        s = Math.min(s, Math.max(24, (480 - 6 - cy) * 2), Math.max(24, (cy - 262) * 2));
        ctx.fillStyle = '#000'; ctx.fillRect(Math.floor(r.l) - 1, Math.floor(r.t) - 1, Math.ceil(r.w) + 2, Math.ceil(r.h) + 2);
        const x0 = Math.round(cx - s / 2), y0 = Math.round(cy - s / 2);
        iconRects.set(it.sp.ch, { l: x0 - 2, t: y0 - 2, w: s + 4, h: s + 4 });
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.75);
        g.addColorStop(0, 'rgba(255,154,26,0.30)'); g.addColorStop(1, 'rgba(255,154,26,0)');
        ctx.fillStyle = g; ctx.fillRect(cx - s, cy - s, s * 2, s * 2);
        ctx.fillStyle = '#2a1e10'; ctx.fillRect(x0 - 2, y0 - 2, s + 4, s + 4);
        ctx.strokeStyle = '#c87a1e'; ctx.lineWidth = 1; ctx.strokeRect(x0 - 2.5, y0 - 2.5, s + 5, s + 5);
        const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true;
        ctx.drawImage(im, x0, y0, s, s);
        ctx.imageSmoothingEnabled = sm;
      }
    },
  };
  const inRect = (r, x, y) => r && x >= r.l && x <= r.l + r.w && y >= r.t && y <= r.t + r.h;
  function itemAt(x, y) { return itemSprites().find((it) => inRect(iconRects.get(it.sp.ch), x, y) || (x >= it.r.l - 6 && x <= it.r.l + it.r.w + 6 && y >= it.r.t - 6 && y <= it.r.t + it.r.h + 6)); }
  function showItemTip(it) {
    itemTip.innerHTML = '';
    const t = document.createElement('div'); t.className = 't'; t.textContent = T('item.' + it.key);
    const d = document.createElement('div'); d.className = 'd'; d.textContent = T('itemd.' + it.key);
    itemTip.append(t, d);
    itemTip.hidden = false;
    const s = scr(it.r.l, it.r.t, it.r.w, it.r.h), w = Math.min(260, Math.max(170, 200 * s.k));
    itemTip.style.width = w + 'px';
    const left = Math.max(6, Math.min(H.stageRect().right - w - 6, s.x + s.w / 2 - w / 2));
    itemTip.style.left = left + 'px';
    itemTip.style.top = Math.max(6, s.y - itemTip.offsetHeight - 10) + 'px';
  }
  function updateItemTip() {
    if (touchUI) { if (!Q.longTip) show(itemTip, false); return; }
    const it = opt.itemTips() && ready() && !dialogsOpen() ? itemAt(P.mouse.x, P.mouse.y) : null;
    if (!it || !Q.mouseIn) { show(itemTip, false); return; }
    showItemTip(it);
  }
  function bindItemTouch() {
    const c = P.canvas;
    let timer = 0;
    c.addEventListener('touchstart', () => {
      clearTimeout(timer); Q.longTip = false;
      if (!opt.itemTips()) return;
      timer = setTimeout(() => {
        if (!P.mouse.down) return;
        const it = itemAt(P.mouse.x, P.mouse.y);
        if (it) { Q.longTip = true; showItemTip(it); }
      }, 480);
    }, { capture: true, passive: true });
    const end = () => {
      clearTimeout(timer);
      if (Q.longTip) { P.cancelClick = true; setTimeout(() => { Q.longTip = false; itemTip.hidden = true; }, 2600); }
    };
    c.addEventListener('touchend', end, { capture: true, passive: true });
    c.addEventListener('touchcancel', end, { capture: true, passive: true });
  }
  function openMap() { if (onMapScreen()) { closeMap(); return; } const sp = compassSprite(); if (!sp) return; const c = center(P.spriteRect(sp)); clickAt(c.x, c.y); }
  function updateMap() {
    const comp = isScene() && !dialogsOpen() ? compassSprite() : null;
    const canMap = !!comp || onMapScreen();
    if (mapBtn.disabled !== !canMap) mapBtn.disabled = !canMap;
    mapBtn.classList.toggle('on', onMapScreen());
    let ring = null;
    if (ready() && /\/FINDFLDR\/MAP/i.test(P.movie.name)) {
      const sp = P.sprites.get(3);
      if (sp && sp.visible && sp.cast && /-mark$/i.test(castName(sp))) ring = P.spriteRect(sp);
    }
    show(mapRing, !!ring);
    if (ring) { const c = center(ring); place(mapRing, c.x - 14, c.y - 14, 28, 28); }
    return comp;
  }
  const hasSaves = () => typeof CokSaves !== 'undefined' && CokSaves.hasAny();
  function markSaved() {
    savedMark.hidden = false; savedMark.classList.remove('go'); void savedMark.offsetWidth; savedMark.classList.add('go');
    clearTimeout(Q.savedT); Q.savedT = setTimeout(() => { savedMark.hidden = true; }, 2200);
    refresh();
  }
  function updateAutosave() {
    const busy = P.vm.calls.some((f) => !(f.handler && /^idle$/i.test(f.handler.name || '')));
    if (!opt.autosave() || !isScene() || dialogsOpen() || busy || P.skip) return;
    if (!$('keybtn').hidden) return;
    if (Q.autoMovie === P.movie.name) return;
    if (!/checkquit/i.test(lstr(P.props.mouseUpScript)) || H.frameAsks(P)) return;
    if (!Q.settle || Q.settle.movie !== P.movie.name) { Q.settle = { movie: P.movie.name, t: performance.now() }; return; }
    if (performance.now() - Q.settle.t < 800) return;
    Q.autoMovie = P.movie.name;
    setTimeout(() => { if (typeof CokSaves !== 'undefined' && !CokSaves.autoPlace()) { Q.autoMovie = null; Q.settle = null; } }, 30);
  }
  let pendingRead = null;
  function takePendingRead() { const f = pendingRead; pendingRead = null; return f; }
  async function loadKey(file) {
    pendingRead = file; Q.autoSubmit = performance.now();
    await U.loadGame(true);
    if (!U._state.player) { pendingRead = null; Q.autoSubmit = 0; }
  }
  async function continueGame() {
    const nw = typeof CokSaves !== 'undefined' ? CokSaves.newest() : null;
    if (!nw) { H.toast(T('continue.none')); return; }
    if (CokSaves.loadName) await CokSaves.loadName(nw.name); else await loadKey(nw.name + '.KPR');
  }
  function continueFromStart() {
    const play = $('play');
    if (play.hidden) return;
    play.click();
    const t0 = performance.now();
    const wait = setInterval(() => {
      const p = window.player;
      if (performance.now() - t0 > 30000) { clearInterval(wait); return; }
      if (!p || !p.movie || p.state === 'loading' || !/ID_INPUT/i.test(p.movie.name)) return;
      const f = p.frameIndex + 1, oe = H.label('OpenE'), oj = H.label('OpenJ');
      if (!((f >= oe && f < oe + 5) || (f >= oj && f < oj + 6))) return;
      clearInterval(wait);
      continueGame();
    }, 200);
  }
  function updateAutoSubmit() {
    if (!Q.autoSubmit) return;
    if (performance.now() - Q.autoSubmit > 20000) { Q.autoSubmit = 0; return; }
    if (H.movieName() !== 'ID_INPUT' || P.vm.running) return;
    const S = U._state;
    if (!S.prefilled) return;
    const f = H.frameNo(), e = H.label('inPutE2'), j = H.label('InputJ2');
    const field = f > e + 1 && f < H.label('KaoJ') ? 'MyNameE' : f > j + 1 && f < H.label('nInputE') ? 'MyName' : null;
    if (!field) return;
    const m = P.fieldMember(field);
    if (!m) return;
    Q.autoSubmit = 0;
    m.liveText = S.prefilled;
    P.submitField(m);
  }
  let comp = null;
  function applySoftScare() {
    if (!P) return;
    if (opt.softScare()) {
      if (!comp) {
        comp = P.audio.createDynamicsCompressor();
        comp.threshold.value = -20; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = 0.002; comp.release.value = 0.3;
        comp.connect(P.master);
      }
      P.mixIn = comp;
    } else P.mixIn = null;
  }
  function dirCursors() {
    const make = (d) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 32;
      const g = cv.getContext('2d'); g.lineJoin = 'round';
      g.beginPath(); g.moveTo(1, 1); g.lineTo(1, 19); g.lineTo(5.5, 14.5); g.lineTo(9, 22); g.lineTo(12, 20.5); g.lineTo(8.5, 13.5); g.lineTo(14.5, 13.5); g.closePath();
      g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke();
      const cx = 23, cy = 23, s = 7, k = 0.75;
      const pts = { l: [[cx - s, cy], [cx + s * k, cy - s], [cx + s * k, cy + s]], r: [[cx + s, cy], [cx - s * k, cy - s], [cx - s * k, cy + s]],
        f: [[cx, cy - s], [cx + s, cy + s * k], [cx - s, cy + s * k]], b: [[cx, cy + s], [cx + s, cy - s * k], [cx - s, cy - s * k]] }[d];
      g.beginPath(); g.moveTo(...pts[0]); g.lineTo(...pts[1]); g.lineTo(...pts[2]); g.closePath();
      g.fillStyle = '#8c7cf0'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke();
      return 'url(' + cv.toDataURL() + ') 1 1, default';
    };
    return { 1007: make('l'), 1009: make('r'), 1011: make('f'), 1013: make('b') };
  }
  function applyDirCursor() {
    if (!P) return;
    P.dirCursorCss = !touchUI && store.get('cok:dircursor', '0') === '1' ? dirCursors() : null;
    if (P.updateCursor) P.updateCursor();
  }
  function bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (!P || dialogsOpen() || (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) return;
      if (e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); toggleHotspots(); return; }
      if (e.key === ' ' && !skipBtn.hidden) { e.preventDefault(); e.stopImmediatePropagation(); skip(); }
    }, true);
    const c = $('stage');
    const gameXY = (cx, cy) => { const r = H.vrect(c), q = H.vpoint(cx, cy); return { x: (q.x - r.left) * 640 / r.width, y: (q.y - r.top) * 480 / r.height }; };
    const inText = (pt) => pt.x >= 162 && pt.x <= 478 && pt.y >= 256 && pt.y <= 368;
    let eatMouse = false, eatTouch = false;
    c.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || skipBtn.hidden || !inText(gameXY(e.clientX, e.clientY))) return;
      e.preventDefault(); e.stopImmediatePropagation(); eatMouse = true; skip();
    }, true);
    window.addEventListener('mouseup', (e) => { if (eatMouse) { eatMouse = false; e.stopImmediatePropagation(); } }, true);
    c.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      if (skipBtn.hidden || !t || !inText(gameXY(t.clientX, t.clientY))) return;
      e.preventDefault(); e.stopImmediatePropagation(); eatTouch = true; skip();
    }, { capture: true, passive: false });
    c.addEventListener('touchend', (e) => { if (eatTouch) { eatTouch = false; e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
    c.addEventListener('mouseenter', () => { Q.mouseIn = true; });
    c.addEventListener('mouseleave', () => { Q.mouseIn = false; });
  }
  function tick(p) {
    if (!P) return;
    if (P.movie !== Q.lastMovie) { Q.lastMovie = P.movie; Q.gameSkipped = null; if (isScene()) Q.scenes++; Q.hs = null; if (lookBtn) lookBtn.classList.remove('on'); }
    rememberLine();
    const zones = updateArrows();
    updateHotspots();
    { const bp = Math.floor(performance.now() / 420) % 2; if (bp !== Q.pplBob) { Q.pplBob = bp; if (pplOverlay.need()) P.needRender = true; } }
    if (Q.lost && wispOverlay.need()) P.needRender = true;          // the light moves every frame
    if (P.movie && /\/OPENING\/OPENING1\.DXR$/i.test(P.movie.name) && vload().size) { visited = new Set(); vsave(); Q.lost = false; Q.oldSteps = 0; Q.lastPlaceT = 0; }
    if (isScene() && /checkquit/i.test(lstr(P.props.mouseUpScript))) {
      const k = P.movie.name + '#' + curLabel();          // a step = another place or view, not a looping frame
      Q.lastScene = { name: P.movie.name, frame: P.frameIndex + 1 };
      if (k !== Q.spotKey) {
        const moved = !Q.spotKey || Q.spotKey.split('#')[0] !== P.movie.name, clicked = performance.now() - (Q.clickAt || 0) < 3000;
        Q.spotKey = k; markVisited(moved || clicked);
      }
      const stuck = !Q.hs && Q.lastNew && performance.now() - Q.lastNew > 75000;
      if (lookBtn.classList.contains('nudge') !== stuck) lookBtn.classList.toggle('nudge', stuck);
    } else if (lookBtn.classList.contains('nudge')) lookBtn.classList.remove('nudge');
    const askR = updateAsk();
    updateSkip();
    updateGameSkip();
    updateIntroHint();
    updateItemTip();
    const comp = updateMap();
    updateAutosave();
    updateAutoSubmit();
  }
  function attach(p) {
    P = p;
    if (lookBtn) lookBtn.disabled = false;
    const c = $('continue'); if (c) c.hidden = true;
    applySoftScare();
    applyDirCursor();
    if (typeof CokSaves !== 'undefined') CokSaves.attach(p);
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) bindItemTouch();
    bindKeys();
    U.onTick(tick);
    document.addEventListener('pointerup', () => { Q.clickAt = performance.now(); }, true);
    document.addEventListener('pointerup', (e) => {
      if (!onMapScreen() || dialogsOpen() || e.button > 0) return;
      const t = e.target;
      if (t.closest && t.closest('#bar, #settings, #savewin, #tutwin, #chips, button, input, #edit')) return;
      setTimeout(() => {
        const r = mapImageRect() || mapSprite();
        if (!r || !onMapScreen()) return;
        if (t === P.canvas && inRect(r, P.mouse.x, P.mouse.y)) return;           // on the map: the game closes it
        closeMap();
      }, 30);
    }, true);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && onMapScreen() && !dialogsOpen()) { e.preventDefault(); e.stopImmediatePropagation(); closeMap(); }
      else if (e.key === 'Escape' && ready() && /\/FINDFLDR\/FIND/i.test(P.movie.name) && !dialogsOpen() && $('edit').style.display !== 'block') {
        e.preventDefault(); e.stopImmediatePropagation(); clickAt(80, 16);
      }
    }, true);
    U.onOverlay(itemOverlay);
    U.onOverlay(pplOverlay);
    U.onOverlay(wispOverlay);
    U.onOverlay(hsOverlay);
    const hit = P.hitSprite.bind(P);
    P.hitSprite = (sp, x, y) => hit(sp, x, y) || (!!sp && sp.visible && inRect(iconRects.get(sp.ch), x, y) && ITEM_RE.test(castName(sp)));
  }
  build();
  return { attach, takePendingRead, continueGame, loadKey, markSaved, hasSaves, skip, showHotspots, arrowURL, arrowSize, visitedList, setVisited,
    armSubmit: () => { Q.autoSubmit = performance.now(); },
    lastLineText: () => (P && Q.lastLine && P.movie && Q.lastLine.movie === P.movie.name ? Q.lastLine.text : '') };
})();
