'use strict';
const CokTutorial = (() => {
  const H = CokUI.h, store = H.store, touch = H.touchUI;
  const $ = (id) => document.getElementById(id);
  const T = (...a) => UiText.t(...a);
  const lang = () => (['ru', 'en', 'ja'].includes(CokUI.lang()) ? CokUI.lang() : 'en');
  const pic = (id) => lang()==='ru' ? 'tut/zh_'+id+'.svg' : 'tut/' + lang() + '_' + id + '.png';
  const txt = (id) => { const k = 'tut.' + id + (touch ? '.m' : ''); const v = T(k); return v === k ? T('tut.' + id) : v; };
  const CHIPS = {
    ru: [["yes","是",["是","愿意"]],["no","否",["不","不要"]],["other","其他",["沉默"]]],
    en: [['yes', 'Yes', ['yes', 'I need some']], ['no', 'No', ['no', 'not']], ['other', 'Other', ['Say nothing']]],
    ja: [['yes', 'はい', ['はい', 'いる']], ['no', 'いいえ', ['いいえ', 'いらない']], ['other', 'その他', ['黙る']]],
  };
  const CARDS = [
    { id: 'walk', shot: 'walk', marks: [['arr', 'l', 1, 33, 160, 220, 'tut.m.left'], ['arr', 'f', 184, 33, 278, 220, 'tut.m.fwd', 'gold'], ['arr', 'r', 556, 33, 84, 220, 'tut.m.right']] },
    { id: 'look', shot: 'look', marks: [['tag', 204, 262, 'tut.m.people']] },
    { id: 'talk', shot: 'talk', marks: [['box', 164, 258, 312, 106], ['tag', 320, 342, 'tut.m.text'], ['skip', 475, 446]] },
    { id: 'ask', shot: 'ask', marks: [['glow', 160, 364, 311, 31], ['hint', 165, 397, 300], ['chips', 6, 262, 148, 212]] },
    { id: 'items', shot: 'items', marks: [['tag', 287, 400, 'tut.m.items']] },
    { id: 'ref', shot: 'ref', marks: [['box', 1, 1, 158, 31], ['tag', 240, 8, 'tut.m.back'], ['box', 20, 44, 132, 196], ['tag', 86, 243, 'tut.m.articles'], ['box', 22, 268, 126, 122]] },
    { id: 'map', shot: 'map', marks: [['ring', 320, 304, 50], ['tag', 320, 334, 'tut.m.here']] },
    { id: 'karma', shot: 'karma', marks: [['hs', 0, 459, 19, 21], ['hs', 621, 459, 19, 21]] },
    { id: 'saves', fig: 'saves' },
    { id: touch ? 'touch' : 'keys', fig: 'keys' },
  ];
  let win = null, step = 0, mode = 'ask', fromNewGame = false, armT = 0, lastFocus = null;
  const seen = new Set();
  const isOpen = () => !!win && win.style.display === 'flex';
  const mk = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  function btn(parent, text, cls, fn) { const b = mk('button', cls, parent, text); b.type = 'button'; b.onclick = fn; return b; }
  const pct = (v, of) => (v / of * 100).toFixed(3) + '%';
  function at(e, l, t, w, h) { e.style.left = pct(l, 640); e.style.top = pct(t, 480); if (w != null) e.style.width = pct(w, 640); if (h != null) e.style.height = pct(h, 480); return e; }
  function figure(card) {
    const f = mk('div', 'tutfig');
    if (card.fig === 'saves') return savesFigure(f);
    if (card.fig === 'keys') return keysFigure(f);
    const img = mk('img', '', f); img.alt = ''; img.decoding = 'async'; img.src = pic(card.shot);
    const lay = mk('div', 'tutmarks', f);
    for (const m of card.marks) {
      const [type] = m;
      if (type === 'arr') {
        const [, d, l, t, w, h, key, gold] = m, s = 34;
        const cx = d === 'l' ? l + 26 : d === 'r' ? l + w - 26 : l + w / 2, cy = d === 'f' ? t + h * 0.36 : t + h / 2;
        const [aw, ah] = typeof CokQoL !== 'undefined' && CokQoL.arrowSize ? CokQoL.arrowSize(d) : [30, 30];
        const ar = at(mk('div', 'tm arr ' + d + (gold ? ' gold' : ''), lay), cx - aw / 2, cy - ah / 2, aw, ah);
        if (typeof CokQoL !== 'undefined' && CokQoL.arrowURL) { ar.classList.add('px'); ar.style.backgroundImage = CokQoL.arrowURL(d, gold ? 'gold' : 'nav'); }
        if (key) at(mk('div', 'tm tag', lay, T(key)), Math.max(48, Math.min(592, cx)), cy + 26);
      } else if (type === 'hs') { const [, l, t, w, h] = m; const b = at(mk('div', 'tm hs', lay), l, t, w, h); mk('i', '', b); }
      else if (type === 'box') { const [, l, t, w, h] = m; at(mk('div', 'tm box', lay), l, t, w, h); }
      else if (type === 'glow') { const [, l, t, w, h] = m; at(mk('div', 'tm glow', lay), l, t, w, h); }
      else if (type === 'tag') { const [, x, y, key] = m; at(mk('div', 'tm tag', lay, T(key)), x, y); }
      else if (type === 'ring') { const [, x, y, d] = m; at(mk('div', 'tm ring', lay), x - d / 2, y - d / 2, d, d); }
      else if (type === 'skip') { const [, x, y] = m; at(mk('div', 'tm skip', lay, '⏭ ' + T('skip.line')), x, y); }
      else if (type === 'hint') { const [, x, y, w] = m; at(mk('div', 'tm hint', lay, T(touch ? 'ask.hint.touch' : 'ask.hint')), x, y, w); }
      else if (type === 'chips') {
        const [, l, t, w, h] = m, box = at(mk('div', 'tm chips', lay), l, t, w, h);
        for (const [cls, title, list] of CHIPS[lang()]) {
          const g = mk('div', 'chipgroup ' + cls, box); mk('div', 'chiptitle', g, title);
          for (const c of list) mk('span', 'chip', g, c);
        }
      }
    }
    return f;
  }
  function savesFigure(f) {
    f.classList.add('tutsaves');
    const p = mk('div', 'savepanel', f);
    const slot = (grid, label, shot, place, when) => {
      const c = mk('div', 'sslot' + (shot ? '' : ' empty') + (grid.classList.contains('autos') ? ' auto' : ''), grid);
      if (shot) {
        const im = mk('img', '', c); im.alt = ''; im.src = pic(shot);
        const tx = mk('span', 'txt', c); mk('span', 'k', tx, label); mk('span', 't', tx, place); mk('span', 'm', tx, when);
      } else { mk('span', 'k', c, label); mk('span', 'e', c, T('saves.empty')); }
    };
    const pl = (m) => (typeof CokSaves !== 'undefined' ? CokSaves.place(m) : '');
    const s1 = mk('section', '', p), b1 = mk('b', '', s1, T('saves.auto'));
    const g1 = mk('div', 'sgrid autos', s1);
    slot(g1, T('saves.autoplace'), 'walk', pl('MAP01/KK08L'), T('saves.today') + ' 21:40');
    slot(g1, T('saves.autotime'), 'look', pl('MAP01/SOJI_JI'), T('saves.today') + ' 21:32');
    slot(g1, T('saves.quick'), null);
    const s2 = mk('section', '', p), b2 = mk('b', '', s2, T('saves.mine')); mk('span', '', b2, T('saves.count', 2, 20));
    const g2 = mk('div', 'sgrid', s2);
    slot(g2, T('saves.slot', 1), 'talk', pl('ICHI/ICHI09B'), T('saves.yesterday') + ' 23:05');
    slot(g2, T('saves.slot', 2), 'items', pl('ICHI/KOURI'), T('saves.today') + ' 21:10');
    slot(g2, T('saves.slot', 3), null); slot(g2, T('saves.slot', 4), null);
    void b1;
    return f;
  }
  function keysFigure(f) {
    f.classList.add('tutkeys');
    const rows = touch
      ? [[['tut.g.tap']], 'tut.g.tap.d', [['tut.g.text']], 'tut.g.text.d', [['tut.g.long']], 'tut.g.long.d', [['tut.g.hold']], 'tut.g.hold.d', [['tut.g.menu']], 'tut.g.menu.d']
      : [[['tut.k.spacekey']], 'tut.k.space', [['Tab']], 'tut.k.tab', [['Enter']], 'tut.k.enter', [['Ctrl', 'S']], 'tut.k.ctrls', [['F5'], ['F9']], 'tut.k.f5', [['Esc']], 'tut.k.esc'];
    const tb = mk('div', 'tutkeygrid', f);
    for (let i = 0; i < rows.length; i += 2) {
      const k = mk('div', 'kk', tb);
      rows[i].forEach((combo, j) => {
        if (j) mk('span', 'sep', k, '/');
        combo.forEach((key, n) => { if (n) mk('span', 'plus', k, '+'); mk(touch ? 'span' : 'kbd', touch ? 'gest' : '', k, /^tut\./.test(key) ? T(key) : key); });
      });
      mk('div', 'kd', tb, T(rows[i + 1]));
    }
    return f;
  }
  function ensure() {
    if (win) return;
    win = mk('div'); win.id = 'tutwin';
    $('root').appendChild(win);
    win.addEventListener('click', (e) => { if (e.target === win && mode === 'cards') finish(); });
  }
  function draw() {
    win.innerHTML = '';
    if (mode !== 'cards') return drawAsk();
    const p = mk('div', 'panel tutpanel', win);
    p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', T('tut.title'));
    const nav = mk('nav', 'tutnav', p);
    mk('div', 'tutnavh', nav, T('tut.title'));
    const ol = mk('ol', '', nav);
    CARDS.forEach((c, i) => {
      const li = mk('li', '', ol), b = btn(li, '', (i === step ? 'on' : '') + (seen.has(i) ? ' seen' : ''), () => { step = i; draw(); });
      mk('span', 'n', b, String(i + 1)); mk('span', '', b, T('tut.' + c.id + '.t'));
    });
    const main = mk('div', 'tutmain', p);
    const card = CARDS[step]; seen.add(step);
    main.appendChild(figure(card));
    const side = mk('div', 'tutside', main);
    const top = mk('div', 'tuttop', p);
    mk('span', 'tutn', top, T('tut.of', step + 1, CARDS.length));
    btn(top, '×', 'tutx', finish).title = T('tut.close');
    mk('h2', '', side, T('tut.' + card.id + '.t'));
    mk('p', '', side, txt(card.id));
    const dots = mk('div', 'tutdots', side);
    CARDS.forEach((_, i) => { const d = mk('i', i === step ? 'on' : '', dots); d.onclick = () => { step = i; draw(); }; });
    const row = mk('div', 'tutbtns', side);
    btn(row, T('tut.prev'), '', () => { if (step > 0) { step--; draw(); } }).disabled = step === 0;
    const last = step === CARDS.length - 1;
    btn(row, T(last ? (fromNewGame ? 'tut.done' : 'tut.done.ingame') : 'tut.next'), 'primary', () => { if (last) finish(); else { step++; draw(); } }).focus({ preventScroll: true });
    const nx = CARDS[step + 1]; if (nx && nx.shot) { const im = new Image(); im.src = pic(nx.shot); }
  }
  function drawAsk() {
    const p = mk('div', 'panel tutpanel tutask', win);
    p.setAttribute('role', 'dialog');
    btn(p, '×', 'xclose', close).title = T('tut.close');
    const strip = mk('div', 'tutstrip', p);
    for (const id of ['walk', 'talk', 'ref']) { const im = mk('img', '', strip); im.alt = ''; im.src = pic(id); }
    mk('h2', '', p, T('tut.ask.title'));
    mk('p', mode === 'sure' ? 'warnline' : '', p, T(mode === 'sure' ? 'tut.ask.sure' : 'tut.ask.text'));
    const row = mk('div', 'tutbtns', p);
    let first;
    if (mode === 'ask') {
      btn(row, T('tut.ask.no'), '', () => { mode = 'sure'; draw(); });
      first = btn(row, T('tut.ask.yes'), 'primary', () => { mode = 'cards'; step = 0; draw(); });
    } else {
      btn(row, T('tut.ask.sure.yes'), 'warn', () => { store.set('cok:tutorial', 'off'); syncSetting(); close(); });
      first = btn(row, T('tut.ask.back'), 'primary', () => { mode = 'ask'; draw(); });
    }
    const bs = [...row.querySelectorAll('button')];
    if (performance.now() < armT) {
      for (const b of bs) b.disabled = true;
      row.classList.add('arming');
      setTimeout(() => { for (const b of bs) b.disabled = false; row.classList.remove('arming'); first.focus({ preventScroll: true }); armT = 0; }, armT - performance.now());
    } else first.focus({ preventScroll: true });
  }
  function close() {
    if (!win) return;
    win.style.display = 'none';
    const f = lastFocus; lastFocus = null;
    setTimeout(() => { const e2 = document.getElementById('edit'); if (e2 && e2.style.display === 'block' && document.activeElement !== e2) try { e2.focus({ preventScroll: true }); } catch (_) {} }, 150);
    const ed = document.getElementById('edit');
    const tgt = ed && ed.style.display === 'block' ? ed : f;              // the name page: back into its field
    if (tgt && tgt.isConnected && tgt.offsetParent !== null) try { tgt.focus({ preventScroll: true }); } catch (_) {}
  }
  function finish() { if (fromNewGame) { store.set('cok:tutorial', 'off'); syncSetting(); } close(); }
  function open(askFirst, newGame) {
    ensure();
    fromNewGame = !!newGame;
    mode = askFirst ? 'ask' : 'cards'; step = 0; seen.clear();
    armT = askFirst ? performance.now() + 700 : 0;
    if (!isOpen()) { lastFocus = document.activeElement; if (lastFocus && lastFocus.blur) lastFocus.blur(); }
    if (typeof CokUI.closeSettings === 'function') CokUI.closeSettings();
    win.style.display = 'flex';
    draw();
  }
  let onNamePage = false;
  function watch(p) {
    const name = p && p.movie ? p.movie.name : '';
    let now = false;
    if (/\/OPENING\/ID_INPUT\.DXR$/i.test(name)) {
      const f = p.frameIndex + 1;
      const inR = (a, b) => { const x = H.label(a), y = H.label(b); return x > 0 && y > x && f >= x && f < y; };
      now = inR('nInputJ', 'InputJ2') || inR('nInputE', 'inPutE2');
    }
    if (now && !onNamePage && store.get('cok:tutorial', '') !== 'off' && !isOpen()) open(true, true);
    onNamePage = now;
  }
  let sw = null;
  function syncSetting() { if (sw) sw.checked = store.get('cok:tutorial', '') !== 'off'; }
  function settingsRows() {
    const card = document.querySelector('#settings .sec-game .card');
    if (!card) return;
    const row = mk('div', 'hintsrow tutrow', card);
    const lab = mk('label', 'switch', row);
    sw = mk('input', '', lab); sw.type = 'checkbox';
    const sp = mk('span', '', lab);
    const b = btn(row, '', 'minor', () => { CokUI.closeSettings(); open(false); });
    sw.addEventListener('change', () => store.set('cok:tutorial', sw.checked ? '' : 'off'));
    syncSetting();
    const texts = () => { sp.textContent = T('set.tutorial'); b.textContent = T('set.tutorial.open'); };
    texts(); CokUI.onLang(texts);
  }
  function menuTile() {
    const gear = $('setbtn'), tiles = $('tiles');
    if (!tiles) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'tutbtn';
    b.innerHTML = '<i class="ic">' + H.icon('book') + '</i><span class="lbl"></span>';
    tiles.insertBefore(b, gear && tiles.contains(gear) ? gear : null);
    b.addEventListener('click', (e) => { e.preventDefault(); b.blur(); open(false); });
    const texts = () => { b.lastChild.textContent = T('bar.tut'); b.title = T('bar.tut.tip'); };
    texts(); CokUI.onLang(texts);
  }
  function bind() {
    CokUI.onTick(watch);
    CokUI.onLang(() => { if (isOpen()) draw(); });
    window.addEventListener('keydown', (e) => {
      if (!isOpen()) return;
      e.stopImmediatePropagation();
      const k = e.key;
      if (k === 'F5' || k === 'F9' || k === 'Tab' && mode !== 'cards' || ((e.ctrlKey || e.metaKey) && (e.code === 'KeyS' || e.code === 'KeyQ'))) e.preventDefault();
      if (k === 'Escape') { e.preventDefault(); if (mode === 'cards') finish(); else if (mode === 'sure') { mode = 'ask'; draw(); } }
      else if (mode === 'cards' && k === 'ArrowRight') { e.preventDefault(); if (step < CARDS.length - 1) { step++; draw(); } }
      else if (mode === 'cards' && k === 'ArrowLeft') { e.preventDefault(); if (step > 0) { step--; draw(); } }
      else if (k === ' ' && !(e.target && e.target.tagName === 'BUTTON')) e.preventDefault();
    }, true);
    window.addEventListener('keyup', (e) => { if (isOpen()) e.stopImmediatePropagation(); }, true);
  }
  settingsRows();
  menuTile();
  bind();
  return { open, isOpen, close };
})();
