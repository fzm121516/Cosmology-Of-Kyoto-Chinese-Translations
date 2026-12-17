'use strict';
const CokSaves = (() => {
  const U = CokUI, H = CokUI.h, store = H.store, touchUI = H.touchUI;
  const $ = (id) => document.getElementById(id);
  const T = (...a) => UiText.t(...a);
  const N = 20;
  const AUTOS = [['AUTOPLACE', 'saves.autoplace'], ['AUTOTIME', 'saves.autotime'], ['QUICK', 'saves.quick']];
  const keyOf = (name) => 'cok:file:' + name + '.KPR';
  const slotName = (i) => 'SLOT' + String(i).padStart(2, '0');
  let P = null;
  const Q = { play: parseFloat(store.get('cok:playtime', '0')) || 0, lastTimeSave: 0, lastTick: 0, sel: null, armed: false, pick: null, pendingPlay: null };
  function read(name) { try { return localStorage.getItem(keyOf(name)); } catch (_) { return null; } }
  function info(name) {
    const data = read(name);
    if (data === null) return null;
    let meta = null;
    const mm = /(?:^|\n)#COKMETA (\{[^\n]*\})/.exec(data);
    if (mm) try { meta = JSON.parse(mm[1]); } catch (_) { meta = null; }
    const lines = data.split(/\r\n|\n|\r/);
    return { name, data, meta, movie: (meta && meta.movie) || (lines[72] || '').trim(), time: (meta && meta.time) || 0 };
  }
  function allNames() { return AUTOS.map((a) => a[0]).concat(Array.from({ length: N }, (_, i) => slotName(i + 1))); }
  function hasAny() { return allNames().some((n) => read(n) !== null); }
  function newest() {
    let best = null;
    for (const n of allNames()) { const i = info(n); if (i && (!best || i.time > best.time)) best = i; }
    return best;
  }
  function firstFree() { for (let i = 1; i <= N; i++) if (read(slotName(i)) === null) return slotName(i); return null; }
  function place(movie) {
    const lang = U.lang();
    let k = String(movie || '').toUpperCase();
    if (typeof COK_PLACES === 'undefined') return k;
    if (k && !k.includes('/')) k = Object.keys(COK_PLACES).find((x) => x.endsWith('/' + k)) || k;
    const folder = k.split('/')[0], f = COK_PLACE_FOLDERS[folder], topic = COK_PLACES[k];
    const area = f ? f[lang === 'ru' ? 0 : lang === 'ja' ? 2 : 1] : '';
    if (lang === 'ja') return area || (topic && topic[1]) || k;
    const t = topic ? topic[lang === 'ru' ? 0 : 1] : '';
    return area || t || k || '?';                    // the picture shows the spot; the article name misled (Окагами)
  }
  function when(ms) {
    if (!ms) return T('saves.old');
    const d = new Date(ms), now = new Date(), hm = d.toTimeString().slice(0, 5);
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 864e5);
    if (diff === 0) return T('saves.today') + ' ' + hm;
    if (diff === 1) return T('saves.yesterday') + ' ' + hm;
    return d.toLocaleDateString(U.lang() === 'ja' ? 'ja-JP' : U.lang() === 'en' ? 'en-GB' : 'zh-CN', { day: 'numeric', month: 'short' }) + ' ' + hm;
  }
  const playStr = (s) => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0'); };
  function validFile(text) {
    const L = String(text || '').replace(/\r\n|\r/g, '\n').split('\n');
    if (!L[0] || !L[0].startsWith('KYOTO-Prefs') || L.length < 103 || !(L[72] || '').trim() || !/^\s*\d+\s*$/.test(L[73] || '')) return false;
    return !P || !P.resolvePath || !!P.resolvePath(L[72].trim());
  }
  function canSave() {
    if (!P || !P.movie || P.state === 'loading' || P.skip) return false;
    if (!H.inGame() || /\/(FINDFLDR|OPENING)\//i.test(P.movie.name)) return false;
    if (!/checkquit/i.test(lstr(P.props.mouseUpScript)) || H.frameAsks(P)) return false;
    if (!$('keybtn').hidden) return false;
    return !!lstr(P.paraGet(17) ?? '').trim();
  }
  function thumb() {
    try {
      const src = P.buf || P.canvas, c = document.createElement('canvas');
      c.width = 224; c.height = 77;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = true;
      g.drawImage(src, 0, 33, 640, 220, 0, 0, 224, 77);      // the scene picture only, no panels
      return c.toDataURL('image/jpeg', 0.72);
    } catch (_) { return ''; }
  }
  function build() {
    const lines = ['KYOTO-Prefs', lstr(P.paraGet(17) ?? '')];
    const movie = P.movie.name.split('/').pop().replace(/\.DXR$/i, '');
    for (let i = 1; i <= 101; i++) {
      let v = P.paraGet(i);
      if (i === 71) v = '@:' + P.movie.name.replace(/\.DXR$/i, '').replace(/\//g, ':');
      if (i === 72) v = P.currentFrameNumber();
      lines.push(v === undefined || v === null ? '' : lstr(v));
    }
    let data = lines.join('\n') + '\n';
    const fm = P.movie.name.replace(/^CK_DATA\//i, '').replace(/\.DXR$/i, '');
    data += '#COKMETA ' + JSON.stringify({ v: 2, movie: fm, time: Date.now(), play: Math.round(Q.play), thumb: thumb(), visited: typeof CokQoL !== 'undefined' && CokQoL.visitedList ? CokQoL.visitedList() : undefined }) + '\n';
    const s = (P.subtitleForSave && P.subtitleForSave()) || P.lastSceneState;
    if (s && s.movie) data += '#COKSUB ' + JSON.stringify({ movie: s.movie, j: s.j, e: s.e, icons: s.icons || [] }) + '\n';
    return data;
  }
  function write(name) {
    if (!canSave()) return false;
    try { localStorage.setItem(keyOf(name), build()); }
    catch (e) { H.toast(T('saves.full')); return false; }
    if (typeof CokQoL !== 'undefined' && CokQoL.markSaved) CokQoL.markSaved();
    return true;
  }
  function autoPlace() { return store.get('cok:autosave', '1') === '1' && write('AUTOPLACE'); }
  async function loadName(name) {
    const i = info(name);
    if (!i) return;
    if (!validFile(i.data)) { H.toast(T('saves.broken')); return; }
    close();
    Q.pendingPlay = i.meta && typeof i.meta.play === 'number' ? i.meta.play : null;
    Q.pendingVisited = i.meta && Array.isArray(i.meta.visited) ? i.meta.visited : null;
    if (i.meta && i.meta.movie) P.pathHint = i.meta.movie;           // older saves keep only the name in slot 71
    if (typeof CokQoL !== 'undefined') await CokQoL.loadKey(name + '.KPR');
  }
  function migrate() {
    if (store.get('cok:saves:v', '') === '2') return;
    try {
      let auto = [];
      try { auto = JSON.parse(store.get('cok:autosaves', '[]')) || []; } catch (_) { auto = []; }
      if (auto.length && read('AUTOPLACE') === null) { const d = localStorage.getItem('cok:file:' + auto[0].f); if (d) localStorage.setItem(keyOf('AUTOPLACE'), d); }
      for (let i = 1; i <= 5; i++) localStorage.removeItem('cok:file:AUTO' + i + '.KPR');
      localStorage.removeItem('cok:autosaves');
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith('cok:file:')) continue;
        const n = k.slice(9).replace(/\.KPR$/i, '');
        if (/^(SLOT\d\d|AUTOPLACE|AUTOTIME|QUICK)$/.test(n)) continue;
        const d = localStorage.getItem(k);
        if (!d || !d.startsWith('KYOTO-Prefs')) continue;
        const free = firstFree();
        if (!free) break;
        localStorage.setItem(keyOf(free), d);
        localStorage.removeItem(k);
      }
      store.set('cok:saves:v', '2');
    } catch (e) { console.warn('saves migrate', e); }
  }
  let win = null;
  const isOpen = () => !!win && win.style.display === 'flex';
  function open(pick) {
    if (!win) { win = document.createElement('div'); win.id = 'savewin'; $('root').appendChild(win); win.addEventListener('click', (e) => { if (e.target === win) close(); }); }
    U.closeSettings && U.closeSettings();
    Q.pick = pick || null; Q.armed = false;
    if (!Q.sel || (Q.pick && read(Q.sel) === null)) {
      const nw = newest();
      Q.sel = Q.pick && nw ? nw.name : canSave() ? (firstFree() || slotName(1)) : (nw ? nw.name : slotName(1));
    }
    win.style.display = 'flex';
    draw();
  }
  function close() {
    if (!win) return;
    win.style.display = 'none';
    if (Q.pick) { const f = Q.pick; Q.pick = null; f(null); }
  }
  function pick() { return new Promise((resolve) => open(resolve)); }
  function draw() {
    if (!isOpen()) return;
    const sv = canSave();
    win.innerHTML = '';
    const panel = document.createElement('div'); panel.className = 'panel savepanel';
    const head = document.createElement('div'); head.className = 'panel-head';
    const h = document.createElement('h2'); h.textContent = T(Q.pick ? 'saves.pick' : 'saves.title');
    const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.title = T('saves.close'); x.onclick = close;
    head.append(h, x); panel.appendChild(head);
    const cell = (name, label, num) => {
      const i = info(name), on = Q.sel === name;
      const c = document.createElement('button'); c.type = 'button';
      c.className = 'sslot' + (i ? '' : ' empty') + (on ? ' sel' : '') + (num ? '' : ' auto');
      if (i) {
        const img = document.createElement('img'); img.alt = '';
        if (i.meta && i.meta.thumb) img.src = i.meta.thumb; else img.className = 'noimg';
        const txt = document.createElement('span'); txt.className = 'txt';
        const k = document.createElement('span'); k.className = 'k'; k.textContent = label;
        const t = document.createElement('span'); t.className = 't'; t.textContent = place(i.movie);
        const m = document.createElement('span'); m.className = 'm'; m.textContent = when(i.time) + (i.meta ? ' · ' + playStr(i.meta.play) : '');
        txt.append(k, t, m); c.append(img, txt);
      } else {
        const k = document.createElement('span'); k.className = 'k'; k.textContent = label;
        const t = document.createElement('span'); t.className = 'e'; t.textContent = T('saves.empty');
        c.append(k, t);
      }
      c.onclick = () => { if (Q.sel === name && i) { act('load'); return; } Q.sel = name; Q.armed = false; draw(); };
      return c;
    };
    const sec = (title, right, cls, cells) => {
      const s = document.createElement('section');
      const b = document.createElement('b'); b.textContent = title;
      if (right) { const r = document.createElement('span'); r.textContent = right; b.appendChild(r); }
      const g = document.createElement('div'); g.className = 'sgrid ' + cls;
      cells.forEach((c) => g.appendChild(c));
      s.append(b, g); panel.appendChild(s);
    };
    sec(T('saves.auto'), '', 'autos', AUTOS.map(([n, lab]) => cell(n, T(lab), 0)));
    const used = Array.from({ length: N }, (_, i) => read(slotName(i + 1)) !== null).filter(Boolean).length;
    sec(T('saves.mine'), T('saves.count', used, N), 'slots', Array.from({ length: N }, (_, i) => cell(slotName(i + 1), String(i + 1), i + 1)));
    const cur = info(Q.sel), isSlot = /^SLOT/.test(Q.sel || '');
    const bar = document.createElement('div'); bar.className = 'sbar';
    const name = document.createElement('span'); name.className = 'sname';
    const label = isSlot ? T('saves.slot', parseInt(Q.sel.slice(4), 10)) : T((AUTOS.find((a) => a[0] === Q.sel) || [0, 'saves.title'])[1]);
    name.textContent = label + (cur ? ': ' + place(cur.movie) : ': ' + T('saves.empty').toLowerCase());
    bar.appendChild(name);
    const btn = (text, cls, dis, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (cls) b.className = cls; b.disabled = !!dis; b.onclick = fn; bar.appendChild(b); return b; };
    if (cur) btn(T('saves.load'), 'primary', false, () => act('load'));
    if (isSlot && !Q.pick) btn(T('saves.here'), cur ? '' : 'primary', !sv, () => act('save'));
    if (cur && !Q.pick) btn(Q.armed ? T('saves.del.sure') : T('saves.del'), 'warn' + (Q.armed ? ' armed' : ''), false, () => act('del'));
    panel.appendChild(bar);
    const why = document.createElement('p'); why.className = 'snote';
    why.textContent = !Q.pick && isSlot && !sv ? T(H.inGame() ? 'saves.cant' : 'saves.menu') : '';
    if (why.textContent) panel.appendChild(why);
    const foot = document.createElement('div'); foot.className = 'sfoot';
    const imp = document.createElement('button'); imp.type = 'button'; imp.className = 'minor'; imp.textContent = T('saves.import'); imp.onclick = importFile;
    foot.appendChild(imp);
    if (cur) { const dl = document.createElement('button'); dl.type = 'button'; dl.className = 'minor'; dl.textContent = T('saves.download'); dl.onclick = () => act('download'); foot.appendChild(dl); }
    if (!touchUI) { const k = document.createElement('span'); k.className = 'skeys'; k.textContent = T('saves.keys'); foot.appendChild(k); }
    panel.appendChild(foot);
    win.appendChild(panel);
    const selEl = panel.querySelector('.sslot.sel');
    if (selEl && selEl.scrollIntoView) selEl.scrollIntoView({ block: 'nearest' });
  }
  async function act(what) {
    const name = Q.sel, cur = info(name);
    if (what === 'load' && cur) {
      if (!validFile(cur.data)) { H.toast(T('saves.broken')); return; }
      if (Q.pick) { if (typeof CokQoL !== 'undefined' && CokQoL.armSubmit) CokQoL.armSubmit(); const f = Q.pick; Q.pick = null; win.style.display = 'none'; Q.pendingPlay = cur.meta && typeof cur.meta.play === 'number' ? cur.meta.play : null; Q.pendingVisited = cur.meta && Array.isArray(cur.meta.visited) ? cur.meta.visited : null; if (cur.meta && cur.meta.movie) P.pathHint = cur.meta.movie; f(name + '.KPR'); return; }
      if (H.inGame() && !await U.confirmBox(T('cf.load'), T('cf.load.ok'))) return;
      await loadName(name);
    } else if (what === 'save' && /^SLOT/.test(name)) {
      if (!canSave()) return;
      if (cur && !await U.confirmBox(T('saves.overwrite', parseInt(name.slice(4), 10)), T('saves.overwrite.ok'))) return;
      if (write(name)) { H.toast(T('saves.saved', parseInt(name.slice(4), 10))); Q.armed = false; draw(); }
    } else if (what === 'del' && cur) {
      if (!Q.armed) { Q.armed = true; draw(); clearTimeout(Q.armT); Q.armT = setTimeout(() => { Q.armed = false; draw(); }, 4000); return; }
      try { localStorage.removeItem(keyOf(name)); } catch (_) {}
      Q.armed = false; draw(); H.toast(T('saves.deleted'));
    } else if (what === 'download' && cur && typeof downloadSave === 'function') {
      const base = place(cur.movie).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim().slice(0, 40) || name;
      downloadSave(base + ' ' + new Date(cur.time || Date.now()).toISOString().slice(0, 10) + '.kpr', cur.data);
    }
  }
  function importText(text) {
    text = String(text || '').replace(/\r\n|\r/g, '\n');
    if (!validFile(text)) { H.toast(T(text.startsWith('KYOTO-Prefs') ? 'saves.broken' : 'saves.badfile')); return false; }
    const target = /^SLOT/.test(Q.sel || '') && read(Q.sel) === null ? Q.sel : firstFree();
    if (!target) { H.toast(T('saves.nofree')); return false; }
    try { localStorage.setItem(keyOf(target), text); } catch (_) { H.toast(T('saves.full')); return false; }
    Q.sel = target; H.toast(T('saves.imported', parseInt(target.slice(4), 10))); if (isOpen()) draw();
    return true;
  }
  function importFile() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.kpr,.txt';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const text = (await f.text()).replace(/\r\n|\r/g, '\n');
      importText(text);
    };
    inp.click();
  }
  function bindKeys() {
    window.addEventListener('keydown', (e) => {
      const other = ['confirm', 'msg', 'filedlg', 'settings', 'tutwin'].some((id) => $(id) && $(id).style.display === 'flex');
      if (isOpen()) {
        if (other) return;
        e.stopImmediatePropagation();
        const names = allNames(), i = names.indexOf(Q.sel), cols = touchUI ? 2 : 4;
        const go = (j) => { if (j >= 0 && j < names.length) { Q.sel = names[j]; Q.armed = false; draw(); } e.preventDefault(); };
        if (e.key === 'Escape') { e.preventDefault(); close(); }
        else if (e.key === 'ArrowRight') go(i + 1);
        else if (e.key === 'ArrowLeft') go(i - 1);
        else if (e.key === 'ArrowDown') go(i < 3 ? 3 + Math.min(i, cols - 1) : i + cols);
        else if (e.key === 'ArrowUp') go(i < 3 ? i : i - cols < 3 ? Math.min(2, i - 3) : i - cols);
        else if (e.key === 'Enter') { e.preventDefault(); act('load'); }
        else if (e.key === 's' || e.key === 'S' || e.key === 'ы' || e.key === 'Ы') { e.preventDefault(); act('save'); }
        else if (e.key === 'Delete') { e.preventDefault(); act('del'); }
        return;
      }
      if (other || !P || (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.key !== 'F5' && e.key !== 'F9')) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); e.stopImmediatePropagation(); open(); return; }
      if (e.key === 'F5') {           // never reload the page in the middle of a game
        e.preventDefault(); e.stopImmediatePropagation();
        if (write('QUICK')) H.toast(T('saves.quick.done'));
        else H.toast(T(!H.inGame() ? 'saves.menu' : /\/FINDFLDR\//i.test(P.movie.name) ? 'saves.closefirst' : 'saves.cant'));
      } else if (e.key === 'F9') {
        e.preventDefault(); e.stopImmediatePropagation();
        if (read('QUICK') === null) H.toast(T('saves.quick.none')); else loadName('QUICK');
      }
    }, true);
  }
  function tick() {
    if (!P) return;
    const now = performance.now(), dt = Q.lastTick ? Math.min(1, (now - Q.lastTick) / 1000) : 0;
    Q.lastTick = now;
    const name = P.movie ? P.movie.name : '';
    if (/\/OPENING\/OPENING1\.DXR$/i.test(name)) { Q.play = 0; Q.lastTimeSave = 0; }                 // a new game
    const scene = P.movie && P.state !== 'loading' && H.inGame() && !/\/(FINDFLDR|OPENING)\//i.test(name);
    if (scene && Q.pendingPlay !== null) { Q.play = Q.pendingPlay; Q.lastTimeSave = Q.play; Q.pendingPlay = null; }
    if (scene && Q.pendingVisited) { if (typeof CokQoL !== 'undefined' && CokQoL.setVisited) CokQoL.setVisited(Q.pendingVisited); Q.pendingVisited = null; }
    if (scene && !document.hidden) Q.play += dt;
    if (now - (Q.storedAt || 0) > 10000) { Q.storedAt = now; store.set('cok:playtime', String(Math.round(Q.play))); }
    if (scene && store.get('cok:autosave', '1') === '1' && Q.play - Q.lastTimeSave >= 600 && canSave()) {
      Q.lastTimeSave = Q.play;
      write('AUTOTIME');
    }
    if (isOpen() && (Q.drawnSave !== canSave())) { Q.drawnSave = canSave(); draw(); }
  }
  function attach(p) {
    P = p;
    U.onTick(tick);
    U.onLang(() => { if (isOpen()) draw(); });
  }
  migrate();
  bindKeys();
  return { attach, open, close, pick, isOpen, hasAny, newest, autoPlace, write, canSave, place , importText, validFile, loadName };
})();
