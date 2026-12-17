'use strict';
const CokSettings = (() => {
  const H = CokUI.h, store = H.store, touch = H.touchUI;
  const $ = (id) => document.getElementById(id);
  const T = (...a) => UiText.t(...a);
  const panel = $('settings') && $('settings').firstElementChild;
  if (!panel) return {};
  const mk = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  const qrow = (key) => { const sp = panel.querySelector('[data-qt="' + key + '"], [data-t="' + key + '"]'); return sp && (sp.closest('.hintsrow') || sp.closest('label')); };
  const texts = [];
  const txt = (el, key) => { texts.push(() => { el.textContent = T(key); }); el.textContent = T(key); return el; };
  const parked = mk('div', 'sparked'); parked.hidden = true; panel.appendChild(parked);
  const head = panel.querySelector('.panel-head');
  const langBtns = panel.querySelector('.sec-lang .btns'), langNote = $('langnote');
  const hintsRow = $('hints') && $('hints').closest('.hintsrow');
  const volSet = panel.querySelector('.vol-set'), volPresets = panel.querySelector('.volpresets');
  const rows = {
    gold: qrow('set.gold'), interact: qrow('set.interact'), itemicons: qrow('set.itemicons'), itemtips: qrow('set.itemtips'), dircursor: qrow('set.dircursor'),
    softscare: qrow('set.softscare'), autosave: qrow('set.autosave'), tutorial: panel.querySelector('.tutrow'),
  };
  for (const el of [panel.querySelector('.sec-game .btns'), $('st-continue'), $('fs2'), $('st-help'), $('scale'), qrow('set.arrows'),
    panel.querySelector('.qol-mode'), ...panel.querySelectorAll('.help, .qnote')]) if (el) parked.appendChild(el);
  const tabs = mk('div', 'stabs'); tabs.setAttribute('role', 'tablist');
  const pages = { main: mk('div', 'spage'), help: mk('div', 'spage') };
  const tabBtn = {};
  for (const [id, key] of [['main', 'set.tab.main'], ['help', 'set.tab.help']]) {
    const b = mk('button', '', tabs); b.type = 'button'; b.setAttribute('role', 'tab'); txt(b, key);
    b.addEventListener('click', () => show(id));
    tabBtn[id] = b;
  }
  function row(page, nameKey, descKey, control, wide) {
    const r = mk('div', 'srow' + (wide ? ' wide' : ''), page);
    const t = mk('div', 'st', r);
    if (nameKey) txt(mk('div', 'sn', t), nameKey);
    if (descKey) txt(mk('div', 'sd', t), descKey);
    if (control) { const c = mk('div', 'sc', r); c.appendChild(control); }
    return r;
  }
  function switchRow(page, el, descKey) {
    if (!el) return null;
    const r = mk('div', 'srow sw', page);
    const lab = el.matches('label') ? el : el.querySelector('label.switch');
    const extra = el !== lab ? [...el.children].filter((c) => c !== lab) : [];
    r.appendChild(lab);
    const span = lab.querySelector('span');
    if (descKey && span) { const d = txt(mk('span', 'sd'), descKey); lab.insertBefore(d, span.nextSibling); }
    for (const x of extra) r.appendChild(x);
    if (el !== lab) parked.appendChild(el);
    return r;
  }
  function seg(options, get, set) {
    const s = mk('div', 'sseg');
    const bs = options.map(([val, key]) => { const b = mk('button', '', s); b.type = 'button'; b.dataset.v = val; txt(b, key); b.addEventListener('click', () => { set(val); sync(); }); return b; });
    const sync = () => { const v = get(); for (const b of bs) b.classList.toggle('on', b.dataset.v === v); };
    sync(); syncers.push(sync);
    return s;
  }
  const syncers = [];
  if (store.get('cok:defaults', '') === '4') {
    store.set('cok:defaults', '5'); store.set('cok:interact', '0'); if (!touch) store.set('cok:arrowsmode', 'hover');
    const i = rows.interact && rows.interact.querySelector('input'); if (i) i.checked = false;
  }
  if (store.get('cok:defaults', '') === '3') {
    store.set('cok:defaults', '5'); store.set('cok:itemicons', '1'); store.set('cok:interact', '0'); if (!touch) store.set('cok:arrowsmode', 'hover');
    { const i = rows.itemicons && rows.itemicons.querySelector('input'); if (i) i.checked = true; }
    { const i = rows.interact && rows.interact.querySelector('input'); if (i) i.checked = false; }
  }
  if (!/^[45]$/.test(store.get('cok:defaults', ''))) {
    store.set('cok:defaults', '5'); store.set('cok:itemicons', '1'); store.set('cok:interact', '0');
    store.set('cok:gold', '1'); store.set('cok:arrows', '1'); store.set('cok:arrowsmode', touch ? 'always' : 'hover'); store.set('cok:tutorial', '');
    store.set('cok:hints', '1'); if (CokUI._state) CokUI._state.hints = true;
    const hb = $('hints'); if (hb) hb.checked = true;
    for (const r of [rows.gold, rows.tutorial, rows.itemicons]) { const i = r && r.querySelector('input'); if (i) i.checked = true; }
    { const i = rows.interact && rows.interact.querySelector('input'); if (i) i.checked = false; }
  }
  if (langBtns) { langBtns.classList.add('sseg'); row(pages.main, 'set.lang', null, langBtns, true); if (langNote) pages.main.lastChild.appendChild(langNote); }
  const sound = mk('div', 'ssound');
  if (volSet) sound.appendChild(volSet);
  if (volPresets) sound.appendChild(volPresets);
  row(pages.main, 'set.sound', null, sound, true);
  switchRow(pages.main, rows.softscare, 'set.softscare.d');
  const SCALES = ['sharp', 'smooth', 'soft'];
  row(pages.main, 'set.picture', 'set.picture.d', seg(SCALES.map((m) => [m, 'set.pic.' + m]),
    () => (window.player ? window.player.scaleMode : store.get('cok:scale2', 'sharp')) || 'sharp',
    (m) => { if (window.player) window.player.setScaleMode(m); else store.set('cok:scale2', m); }), true);
  switchRow(pages.main, rows.autosave, 'set.autosave.d');
  const dbg = $('dbg');
  if (dbg) { const f = mk('div', 'sfoot', pages.main); f.appendChild(dbg); }
  if (hintsRow) switchRow(pages.help, hintsRow, 'set.hints.d');
  const arrowsSeg = seg((touch ? [['off', 'set.arrows.off'], ['always', 'set.arrows.always']] : [['off', 'set.arrows.off'], ['hover', 'set.arrows.hover'], ['always', 'set.arrows.always']]),
    () => (store.get('cok:arrows', '1') !== '1' ? 'off' : touch ? 'always' : store.get('cok:arrowsmode', 'hover')),
    (v) => { store.set('cok:arrows', v === 'off' ? '0' : '1'); if (v !== 'off' && !touch) store.set('cok:arrowsmode', v); });
  row(pages.help, 'set.arrows', 'set.arrows.d', arrowsSeg, true);
  switchRow(pages.help, rows.interact, 'set.interact.d');
  switchRow(pages.help, rows.gold, 'set.gold.d');
  switchRow(pages.help, rows.itemicons, 'set.itemicons.d');
  switchRow(pages.help, rows.itemtips, 'set.itemtips.d');
  if (!touch) switchRow(pages.help, rows.dircursor, 'set.dircursor.d');
  const tr = switchRow(pages.help, rows.tutorial, 'set.tutorial.d');
  if (tr) tr.classList.add('withbtn');
  for (const s of panel.querySelectorAll(':scope > section')) parked.appendChild(s);
  const body = mk('div', 'sbody');
  body.append(pages.main, pages.help);
  head.after(tabs, body);
  panel.classList.add('v2');
  function show(id) {
    for (const [k, p] of Object.entries(pages)) { p.hidden = k !== id; tabBtn[k].classList.toggle('on', k === id); tabBtn[k].setAttribute('aria-selected', k === id ? 'true' : 'false'); }
    store.set('cok:settab', id);
    body.scrollTop = 0;
  }
  show(store.get('cok:settab', 'main') === 'help' ? 'help' : 'main');
  new MutationObserver(() => { if (panel.classList.contains('low') || panel.classList.contains('vlow')) panel.classList.remove('low', 'vlow'); })
    .observe(panel, { attributes: true, attributeFilter: ['class'] });
  const sync = () => { for (const f of syncers) f(); };
  new MutationObserver(() => { if ($('settings').style.display === 'flex') sync(); }).observe($('settings'), { attributes: true, attributeFilter: ['style'] });
  CokUI.onLang(() => { for (const f of texts) f(); });
  return { show, sync };
})();
