'use strict';
const CokUI = (() => {
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };
  const LANGS = ['ru', 'en', 'ja'];
  const S = {
    lang: 'ru', bundleLang: null, ruMissing: false, hints: store.get('cok:hints', '1') === '1',
    player: null, game: null, area: { x: 0, y: 0, w: innerWidth, h: innerHeight }, panelRect: null,
    chipsKey: '', prefilled: '', mainMenuFix: 0, barHidden: store.get('cok:bar', '') === 'hidden', barPinned: store.get('cok:barpin', '') === '1',
  };
  const touchUI = matchMedia('(pointer: coarse)').matches;
  (function initialLang() {
    const q = (new URLSearchParams(location.search).get('lang') || '').toLowerCase();
    if (LANGS.includes(q)) { S.lang = q; store.set('cok:zh:lang', q); return; }
    const s = store.get('cok:zh:lang', 'ru');
    S.lang = LANGS.includes(s) ? s : 'ru';
  })();
  UiText.lang = S.lang;
  async function openBundle(lang) {
    if (lang === 'ru') {
      try { const g = await Bundle.open({ lang: 'ru' }); S.ruMissing = false; S.bundleLang = 'ru'; S.game = g; renderSettings(); return g; }
      catch (e) { S.ruMissing = true; }
    }
    S.bundleLang = null;
    S.game = await Bundle.open();
    renderSettings();
    return S.game;
  }
  async function setLang(lang) {
    if (!LANGS.includes(lang)) return;
    S.lang = lang; store.set('cok:zh:lang', lang);
    const wantRu = lang === 'ru';
    if (wantRu ? S.bundleLang !== 'ru' : S.bundleLang === 'ru') {
      const old = S.game;
      const g = await openBundle(lang);
      if (g !== old && S.player) {
        S.player.iso = g; S.player.movieCache.clear();
        if (S.player.movie && !/OPENING\/ID_INPUT/i.test(S.player.movie.name)) toast(T('lang.nextscene'));
      }
    }
    if (wantRu && S.ruMissing) toast(T('ru.missing'));
    applyGameLang();
    renderSettings();
    if (S.player) S.player.present();
  }
  function applyGameLang() {
    const p = S.player;
    if (!p || !p.movie || p.paraGet(21) === undefined) return;
    const want = S.lang === 'ja' ? 0 : 1;
    if (p.gameLang() === want) return;
    p.paraSet(21, want);
    const nm = movieName();
    if (nm === 'ID_INPUT') { fixMainMenuLang(); return; }
    const pd = p.vm.globals.get('myparadata'), h = pd instanceof Instance && pd.factory && pd.factory.methods.get('mgengochange');
    if (h && spriteNamed(/^(find|findE)$/i)) { p.vm.invoke(null, pd.script, h, [want], true, pd); p.vm.run(200000); p.needRender = true; }
  }
  function movieName() { const p = S.player; return p && p.movie ? p.movie.name.split('/').pop().replace(/\.DXR$/i, '').toUpperCase() : ''; }
  function label(name) { const p = S.player; const v = p && p.movie && p.movie.labelMap[name.toLowerCase()]; return v === undefined ? -1 : v; }
  function frameNo() { const p = S.player; return p ? p.frameIndex + 1 : 0; }
  function castName(sp) { const r = sp && sp.cast && S.player.member(sp.cast); return r ? lstr(r.m.name) : ''; }
  function spriteNamed(re) {
    const p = S.player;
    if (!p) return null;
    for (const sp of p.sprites.values()) if (sp.visible && re.test(castName(sp))) return sp;
    return null;
  }
  function inGame() { const p = S.player; return !!(p && p.movie && !/\/OPENING\/(ID_INPUT|OPENING1|OPENING2)\.DXR$/i.test(p.movie.name)); }
  function toast(text, ms = 3200) {
    const t = $('toast');
    t.textContent = text; t.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), ms);
  }
  function confirmBox(text, okText) {
    return new Promise((resolve) => {
      const box = $('confirm');
      $('cf-text').textContent = text; $('cf-ok').textContent = okText || T('yes');
      const done = (v) => { box.style.display = 'none'; $('cf-ok').onclick = $('cf-cancel').onclick = null; resolve(v); };
      $('cf-ok').onclick = () => done(true); $('cf-cancel').onclick = () => done(false);
      box.style.display = 'flex'; $('cf-ok').focus();
    });
  }
  function physW() { return document.documentElement.clientWidth || innerWidth; }
  function viewW() { return S.rot ? innerHeight : physW(); }
  function viewH() { return S.rot ? physW() : innerHeight; }
  function vpoint(cx, cy) { return S.rot ? { x: cy, y: physW() - cx } : { x: cx, y: cy }; }
  function vrect(el) {
    const r = el.getBoundingClientRect();
    if (!S.rot) return r;
    const left = r.top, top = physW() - r.right;
    return { left, top, width: r.height, height: r.width, right: left + r.height, bottom: top + r.width };
  }
  function stageRect() { return vrect(S.player ? S.player.canvas : $('stage')); }
  function toScreen(x, y) { const r = stageRect(); return { x: r.left + x * r.width / 640, y: r.top + y * r.height / 480, k: r.width / 640 }; }
  async function resetTo(lbl) {
    const p = S.player;
    if (!p || p.state === 'loading') return false;
    for (const ch of [...p.soundChannels.keys()]) p.cancelSound(ch);
    p.vm.calls.length = 0; p.pendingGo = null; p.paused = false; p.events.length = 0; p.mouse.down = false;
    p.trans = null; p.puppetTrans = null; p.pendingSubtitle = null; p.subtitle = null;
    if (p.opts.onHideEditor) p.opts.onHideEditor();
    for (const [k, v] of [...p.vm.globals]) if (!(v instanceof Instance) && !(v && v.xobjMethod)) p.vm.globals.delete(k);
    await p.goMovie('@:CK_DATA:OPENING:ID_Input', lbl);
    const fac = p.factory('paradata'), mnew = fac && fac.methods.get('mnew');
    if (mnew) {
      const inst = new Instance(fac.script, p.vm);
      inst.factory = fac;
      p.vm.invoke(null, fac.script, mnew, [], true, inst);
      p.vm.run(200000);
      p.vm.globals.set('myparadata', inst);
    }
    p.paraSet(21, S.lang === 'ja' ? 0 : 1);
    p.needRender = true;
    return true;
  }
  async function goMainMenu() {
    closeSettings();
    if (!S.player) return;
    if (inGame() && !await confirmBox(T('cf.menu'), T('cf.menu.ok'))) return;
    await resetTo(S.lang === 'ja' ? 'OpenJ' : 'OpenE');
  }
  async function loadGame(force) {
    closeSettings();
    if (!S.player) return;
    if (!force && inGame() && !await confirmBox(T('cf.load'), T('cf.load.ok'))) return;
    S.prefilled = '';
    await resetTo(S.lang === 'ja' ? 'InputJ2' : 'inPutE2');
    if (S.player) S.player.vm.globals.set('gengo', S.lang === 'ja' ? 0 : 1);
  }
  function saveGame() {
    closeSettings();
    if (typeof CokSaves !== 'undefined') { CokSaves.open(); return; }     // the save window (ui_saves.js)
    if (S.player && !S.player.saveKey('S')) {
      $('msgtext').textContent = T('nosave');
      $('msg').style.display = 'flex';
    }
  }
  function openSettings() { renderSettings(); $('settings').style.display = 'flex'; placePanel(); }
  function closeSettings() { $('settings').style.display = 'none'; }
  function renderSettings() {
    for (const b of document.querySelectorAll('[data-lang]')) b.classList.toggle('on', b.dataset.lang === S.lang);
    if (UiText.lang !== S.lang) { UiText.lang = S.lang; UiText.apply(); for (const f of langHooks) try { f(); } catch (_) {} }
    const note = S.lang === 'ru' && S.ruMissing ? T('ru.missing') : '';
    for (const id of ['langnote', 'startlangnote']) { const n = $(id); if (n) { n.textContent = note; n.hidden = !note; } }
    const h = $('hints');
    if (h) h.checked = S.hints;
    const inPlay = !!S.player;
    for (const id of ['st-save', 'st-menu']) { const b = $(id); if (b) b.disabled = !inPlay; }
  }
  function placePanel() {
    const box = $('settings').firstElementChild, r = S.panelRect;
    if (r) Object.assign(box.style, { position: 'fixed', left: r.x + r.w / 2 + 'px', top: r.y + r.h / 2 + 'px', transform: 'translate(-50%, -50%)', maxHeight: (r.h - 16) + 'px', width: Math.min(440, r.w - 16) + 'px' });
    else box.removeAttribute('style');
    box.classList.remove('low');
    if (box.scrollHeight > box.clientHeight + 1 && viewW() >= 560) box.classList.add('low');
    box.classList.remove('vlow');
    if (box.classList.contains('low') && box.scrollHeight > box.clientHeight + 1 && viewW() >= 700) box.classList.add('vlow');
  }
  const COMPASS = {
    ru: { N: '北', NE: '东北', E: '东', SE: '东南', S: '南', SW: '西南', W: '西', NW: '西北' },
    en: { N: 'North', NE: 'North-east', E: 'East', SE: 'South-east', S: 'South', SW: 'South-west', W: 'West', NW: 'North-west' },
  };
  const BANNERS = {
    ru: { hell: '地狱', asura: '阿修罗', gaki: '饿鬼', beast: '畜生', ten: '天人' },
    en: { hell: 'Hell', asura: 'Asuras', gaki: 'Hungry ghosts', beast: 'Animals', ten: 'Heavenly beings' },
  };
  const REALM_CAST = { 801: 'asura', 802: 'gaki', 803: 'beast', 804: 'ten' };
  function bannerKind(sp) {
    const n = castName(sp);
    if (/^map-(N|NE|E|SE|S|SW|W|NW)$/i.test(n)) return 'dir:' + n.split('-')[1].toUpperCase();
    if (n === '地獄') return S.lang === 'ru' && S.bundleLang === 'ru' ? null : 'hell';   // zh-CN_images.js includes the Chinese label
    if (/\/ROKUDOU\//i.test(S.player.movie.name) && REALM_CAST[sp.cast]) {
      const r = S.player.spriteRect(sp);
      if (Math.round(r.w) === 314 && Math.round(r.h) === 23) return REALM_CAST[sp.cast];
    }
    return null;
  }
  function topBanner() { const p = S.player; for (const sp of p.sprites.values()) if (sp.visible && bannerKind(sp)) return sp; return null; }
  function bannerWord(sp) {
    const k = bannerKind(sp);
    if (k.startsWith('dir:')) { const d = k.slice(4); return (COMPASS[S.lang] || COMPASS.en)[d] || d; }
    return (BANNERS[S.lang] || BANNERS.en)[k] || '';
  }
  const CORNER = { ru: ['业', '钱财'], en: ['Karma', 'Money'], ja: ['業（カルマ）', '銭'] };
  let comp = null, compCtx = null;
  const compassBox = new Map();      // movie:cast -> {box, bg, fg}
  const rgbAt = (d, i) => d[i] + ',' + d[i + 1] + ',' + d[i + 2];
  function drawLabel(ctx, text, x, y, rgb, alignRight) {
    const p = S.player;
    if (S.lang === 'ru') {
      ctx.save();
      ctx.font = '13px ' + KyotoZh.font;
      ctx.textBaseline = 'middle';
      ctx.textAlign = alignRight ? 'right' : 'left';
      ctx.fillStyle = 'rgb(' + rgb + ')';
      ctx.fillText(text, x, y + 8);
      ctx.restore();
      return;
    }
    if (S.lang === 'ja' || !p.font) {
      ctx.save(); ctx.font = '15px "MS Gothic", "Osaka", monospace'; ctx.textBaseline = 'top'; ctx.fillStyle = 'rgb(' + rgb + ')';
      ctx.textAlign = alignRight ? 'right' : 'left'; ctx.fillText(text, x, y + 1); ctx.restore();
      return;
    }
    const w = p.font.width(text, 16);
    p.font.draw(ctx, text, alignRight ? x - w : x, y, 16, rgb);
  }
  function composeOverlay(src) {
    const p = S.player;
    const screen = spriteNamed(/^StoryScreen/i);
    const compass = topBanner();
    const corners = screen && S.hints, words = compass && S.lang !== 'ja';
    const extra = overlayHooks.filter((h) => { try { return h.need(p); } catch (_) { return false; } });
    if (!corners && !words && !extra.length) return null;
    if (!comp) { comp = document.createElement('canvas'); comp.width = 640; comp.height = 480; compCtx = comp.getContext('2d', { willReadFrequently: true }); compCtx.imageSmoothingEnabled = false; }
    const ctx = compCtx;
    ctx.drawImage(src, 0, 0);
    if (corners) {
      const sq = ctx.getImageData(0, 462, 16, 18).data;
      let rgb = '255,153,0';
      for (let i = 0; i < sq.length; i += 4) if (sq[i] + sq[i + 1] + sq[i + 2] > 120) { rgb = rgbAt(sq, i); break; }
      const names = CORNER[S.lang] || CORNER.en;
      const held = p.mouse.down && p.mouse.y >= 462;
      const val = (n) => { const v = toNum(p.paraGet(n)); return typeof v === 'number' ? Math.round(v) : 0; };
      const left = held && p.mouse.x < 16 ? names[0] + ': ' + val(2) : names[0];
      const right = held && p.mouse.x > 624 ? names[1] + ': ' + val(1) : names[1];
      drawLabel(ctx, left, 20, 463, rgb, false);
      drawLabel(ctx, right, 620, 463, rgb, true);
    }
    if (words) {
      const rc = p.spriteRect(compass), key = p.movie.name + ':' + compass.cast;
      let c = null;
      {
        const x0 = Math.max(0, Math.round(rc.l)), y0 = Math.max(0, Math.round(rc.t)), w = Math.max(1, Math.min(640 - x0, Math.round(rc.w))), h = Math.max(1, Math.min(480 - y0, Math.round(rc.h)));
        const d = ctx.getImageData(x0, y0, w, h).data, bg = rgbAt(d, 0);
        let l = w, t = h, r = -1, b = -1;
        const count = new Map();
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4, col = rgbAt(d, i);
          if (col === bg) continue;
          l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
          count.set(col, (count.get(col) || 0) + 1);
        }
        const dist = (a, b2) => { const x = a.split(',').map(Number), y = b2.split(',').map(Number); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]); };
        let most = 0; for (const n of count.values()) most = Math.max(most, n);
        let fg = null, far = -1;
        for (const [col, n] of count) if (n >= most * 0.25 && dist(col, bg) > far) { far = dist(col, bg); fg = col; }
        if (r >= 0 && fg && far >= 60) c = { x: x0 + l, y: y0 + t, w: r - l + 1, h: b - t + 1, bg, fg, mid: y0 + h / 2, far };
        const old = compassBox.get(key);
        if (c && !p.trans && (!old || c.far >= old.far * 0.8)) compassBox.set(key, c);
        if (!c || p.trans) c = old || c;
      }
      if (c) {
        const word = bannerWord(compass);
        const w = p.font ? p.font.width(word, 16) : word.length * 8;
        const hgt = p.font ? p.font.size(16).height : 16;
        ctx.fillStyle = 'rgb(' + c.bg + ')';
        ctx.fillRect(c.x - 1, c.y - 1, c.w + 2, c.h + 2);
        if (S.lang === 'ru') {
          ctx.save();
          ctx.font = '14px ' + KyotoZh.font;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgb(' + c.fg + ')';
          ctx.fillText(word, Math.round(c.x + c.w / 2), Math.round(c.mid));
          ctx.restore();
        } else if (p.font) p.font.draw(ctx, word, Math.round(c.x + c.w / 2 - w / 2), Math.round(c.mid - hgt / 2), 16, c.fg);
      }
    }
    for (const h of extra) try { h.draw(ctx, p); } catch (e) { console.warn('overlay', e); }
    return comp;
  }
  function hookPresent(p) {
    const orig = Object.getPrototypeOf(p).present;
    p.present = function () {
      if (!this.movie) return orig.call(this);
      const t = this.trans, src = t ? t.out : this.buf;
      let c = null;
      try { c = composeOverlay(src); } catch (e) { console.warn('hints', e); }
      if (!c) return orig.call(this);
      if (t) { const o = t.out; t.out = c; try { return orig.call(this); } finally { t.out = o; } }
      const b = this.buf; this.buf = c;
      try { return orig.call(this); } finally { this.buf = b; }
    };
  }
  const JA = /[぀-ヿ㐀-鿿ｦ-ﾟ]/, CYR = /[Ѐ-ӿ]/;
  const RUDE = /fuck|shit|stupid|idiot|あほ|ばか|うんこ|しっこ|死ね/i;
  function kaiwaLists(script) {
    const s = lstr(script).replace(/[ﾂ¬][ \t]*[\r\n]+/g, '');
    const m = /checkKaiwa\s*\(\s*"([^"]*)"\s*,\s*"([^"]*)"/i.exec(s);
    return m ? [m[1], m[2]] : null;
  }
  function chantTitles(lists) {
    if (!/南无|南無|なむ|namu|наму/i.test(lists.join(' '))) return null;
    const avg = (l) => { const a = pickAnswers(l); return a.length ? a.reduce((s, t) => s + t.length, 0) / a.length : 0; };
    return avg(lists[0]) <= avg(lists[1]) ? ['chips.chant.part', 'chips.chant.full'] : ['chips.chant.full', 'chips.chant.part'];
  }
  const CANON = /^(yes|no|да|нет|はい|いいえ)$/i;
  const normA = (t) => t.toLowerCase().replace(/[.。!?！？、,\s]+/g, ' ').trim();
  function pickAnswers(list) {
    // Display a single Chinese example per branch, retaining all accepted aliases.
    if (S.lang === 'ru') {
      const chantOptions = list.split(',').map(t => t.trim());
      if (chantOptions.includes('南无阿弥陀佛')) return ['南无阿弥陀佛'];
      if (chantOptions.includes('南无')) return ['南无'];
      // The first Chinese alias is tailored to this question.
      const example = chantOptions.find(t => /^[一-鿿]+$/.test(t) && !RUDE.test(t));
      if (example) return [example];
    }
    let items = list.split(',').map((t) => t.replace(/[\r\n]+/g, ' ').trim()).filter((t) => t && !RUDE.test(t));
    items = items.filter((t) => { const k = normA(t); return CANON.test(k) || k.length > 4 || !items.some((o) => o !== t && normA(o).startsWith(k + (/[a-zа-яё]$/i.test(k) ? ' ' : ''))); });
    items.sort((a, b) => (CANON.test(normA(b)) ? 1 : 0) - (CANON.test(normA(a)) ? 1 : 0));
    items = items.map((t) => /^[A-Z]{2}[a-z]/.test(t) ? t[0] + t.slice(1).toLowerCase() : t);   // "OKay" -> "Okay"
    let pool;
    const q = typeof CokQoL !== 'undefined' && CokQoL.lastLineText ? CokQoL.lastLineText() : '';
    const lang = JA.test(q) ? 'ja' : CYR.test(q) ? 'ru' : /[a-z]/i.test(q) ? 'en' : S.lang;
    if(S.lang==='ru' && items.some(t=>/^[一-鿿]+$/.test(t))) pool=items.filter(t=>/^[一-鿿]+$/.test(t));
    else if (lang === 'ja') pool = items.filter((t) => JA.test(t));
    else {
      const cyr = items.filter((t) => CYR.test(t)), lat = items.filter((t) => !JA.test(t) && !CYR.test(t) && /[a-z]/i.test(t));
      pool = lang === 'ru' && cyr.length ? cyr : lat;
      if (!pool.length) pool = items.filter((t) => !JA.test(t));
    }
    const seen = new Set(), out = [];
    for (const t of pool) {
      const k = t.toLowerCase().replace(/[.。!?！？、,\s]+/g, '');
      if (!k || seen.has(k)) continue;
      seen.add(k); out.push(t);
      if (out.length >= 3) break;
    }
    return out;
  }
  function answer(text) {
    const p = S.player, m = p.fieldMember('KaiwaWindow');
    p.setFieldText('KaiwaWindow', text);
    if (m) m.liveText = text;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();   // Space / Enter must not click it again
    p.submitField(m);
    S.answeredAt = performance.now();
    hideChips();
  }
  function hideChips() { const c = $('chips'); if (c.style.display !== 'none') c.style.display = 'none'; S.chipsKey = ''; }
  function frameAsks(p) {
    const f = p.frame, s = f && f.script ? p.scriptForCast(f.script) : null;
    return !!(s && (s.literals || []).some((l) => typeof l === 'string' && /checkKaiwa/i.test(l)));
  }
  function sceneKey(p) {
    const f = p.frame, parts = p.movie.name.replace(/\.DXR$/i, '').split('/');
    return f && f.script ? parts.slice(-2).join('/') + ':' + f.script : '';
  }
  function threeWay(p) { return typeof KAIWA_THREE !== 'undefined' && KAIWA_THREE.has(sceneKey(p)); }
  const CHIP_TITLES = { 'MAP02/HD04R:107': ['chips.chant.part', 'chips.chant.full'], 'RAJOUMON/RAJOU_TU:139': ['chips.feel.yes', 'chips.feel.no'],
    'MAP03/SUZAKMN0:96': ['chips.dice.no', 'chips.dice.yes'] };
  function rudeWords() {
    if (S.lang === 'ja') return ['ばか', 'うるさい'];
    if (S.lang === 'ru' && typeof COK2 !== 'undefined' && COK2.ruFool) {
      const w = COK2.ruFool.split(',').map((x) => x.trim()).filter(Boolean);
      return [...new Set([w[0], w.includes('отвали') ? 'отвали' : w[w.length > 2 ? 2 : 1]])].filter(Boolean);
    }
    return ['fool', 'Shut up!'];
  }
  function updateChips() {
    const p = S.player, box = $('chips'), now = performance.now();
    const answered = now - (S.answeredAt || 0) < 1500;     // the asking frame runs once more after an answer
    const lists = S.hints && !answered && p.state !== 'loading' && frameAsks(p) ? kaiwaLists(p.props.mouseUpScript) : null;
    const field = lists && spriteNamed(/^KaiwaWindow$/i);
    if (!lists || !field) {
      if (answered || !S.hints) { hideChips(); return; }
      if (!S.chipsOffAt) S.chipsOffAt = now;
      if (now - S.chipsOffAt > 450) hideChips();
      return;
    }
    S.chipsOffAt = 0;
    const key = S.lang + '|' + lists.join('|');
    const keep = key !== S.chipsKey && box.style.display === 'flex' && S.chipsMovie === p.movie.name && S.chipsLang === S.lang;
    if (keep && S.lang !== 'ru') S.chipsKey = key;
    if (key !== S.chipsKey) {
      S.chipsKey = key; S.chipsMovie = p.movie.name; S.chipsLang = S.lang;
      box.innerHTML = '';
      const head = document.createElement('div'); head.className = 'chiphead'; head.textContent = T('chips.title');
      const genshinPrompt = S.lang === 'ru' && /GENSHIN2(?:[.]DXR)?$/i.test(p.movie.name);
      const acquaintance = genshinPrompt && lists[0].split(',').includes('认识');
      if (acquaintance) head.textContent = '您认识这位亡者吗？';
      else if (genshinPrompt && chantTitles(lists)) head.textContent = '请跟念佛号';
      const cols = document.createElement('div'); cols.className = 'chipcols';
      box.append(head, cols);
      const group = (title, arr, cls) => {
        const g = document.createElement('div'); g.className = 'chipgroup ' + cls;
        const t = document.createElement('div'); t.className = 'chiptitle'; t.textContent = title; g.appendChild(t);
        arr.forEach((a, i) => {
          const [label, text, tip] = Array.isArray(a) ? a : [a.replace(/[.。]$/, ''), a, T('chips.answer', a)];
          const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (i >= 2 ? ' extra' : '');
          b.textContent = label; b.title = tip;
          b.addEventListener('click', (e) => { e.preventDefault(); answer(text); });
          g.appendChild(b);
        });
        cols.appendChild(g);
      };
      const titles = CHIP_TITLES[sceneKey(p)] || chantTitles(lists) || ['chips.yes', 'chips.no'];
      group(T(titles[0]), acquaintance ? ['认识'] : pickAnswers(lists[0]), 'yes');
      group(T(titles[1]), acquaintance ? ['不认识'] : pickAnswers(lists[1]), 'no');
      const three = threeWay(p), rude = rudeWords();
      const other = rude.map((w) => [w, w, T('chips.rude.tip')]);
      if (three) other.unshift([T('chips.silent'), '…', T('chips.silent.tip')]);   // first: stays in the dense layout
      group(three ? T('chips.other') : T('chips.rude'), other, 'other');
      if (touchUI) {
        const k = document.createElement('button'); k.type = 'button'; k.className = 'chip kbd'; k.title = T('chips.own');
        k.innerHTML = '⌨<span class="kbdlbl"></span>'; k.lastChild.textContent = ' ' + T('chips.own').replace(/^⌨\s*/, '');
        k.addEventListener('click', () => { const ed = $('edit'); if (ed.style.display === 'block') ed.focus(); });
        box.appendChild(k);
      }
    }
    placeChips(box, p.spriteRect(field));
  }
  function placeChips(box, rc) {
    const sr = stageRect(), vw = viewW(), vh = viewH();
    box.style.display = 'flex';
    const set = (cls, left, width) => { box.className = cls; box.style.left = left + 'px'; box.style.width = width + 'px'; box.style.top = '0px'; box.style.maxHeight = ''; return box.offsetHeight; };
    const left = sr.left - 16;
    if (left >= 100) {
      const w = Math.min(left, 260), x = Math.max(8, sr.left - 8 - w);
      let h = left >= 140 ? set('side', x, w) : sr.height + 1;
      if (h > sr.height - 4) h = set('side tight', x, w);       // short / narrow phone screens: denser buttons
      if (h > sr.height - 4) {                                    // long answers: the box scrolls, it stays in the margin
        box.style.maxHeight = (sr.height - 4) + 'px'; box.style.top = (sr.top + 2) + 'px';
        return;
      }
      const mid = toScreen(0, rc.t + rc.h / 2).y;
      box.style.top = Math.max(sr.top, Math.min(sr.bottom - h, mid - h / 2)) + 'px';
      return;
    }
    const w = Math.min(sr.width - 16, 460);
    let h = set('grid', sr.left + (sr.width - w) / 2, w);
    if (vh - sr.bottom - 12 >= h) { box.style.top = (sr.bottom + 6) + 'px'; return; }
    const pl = toScreen(162, 0).x, pr = toScreen(478, 0).x;
    h = set('grid inside', pl + 2, Math.max(180, pr - pl - 4));
    if (box.offsetWidth > pr - pl) { const ww = Math.min(sr.width - 8, 460); h = set('grid inside', sr.left + (sr.width - ww) / 2, ww); }
    const below = toScreen(0, rc.t + rc.h).y + 4, above = toScreen(0, rc.t).y - 4, panelTop = toScreen(0, 258).y;
    const roomBelow = sr.bottom - 2 - below, roomAbove = above - panelTop;
    if (h > roomBelow) { box.classList.add('tight'); h = box.offsetHeight; }
    if (h <= roomBelow) box.style.top = below + 'px';
    else if (h <= roomAbove) box.style.top = (above - h) + 'px';
    else { box.style.top = below + 'px'; box.style.maxHeight = Math.max(60, roomBelow) + 'px'; }
  }
  function updateBackButton() {
    const b = $('backmenu');
    const f = frameNo(), first = label('nInputJ'), end = label('go');
    const show = !!S.player && S.player.state !== 'loading' && movieName() === 'ID_INPUT' && first > 0 && f >= first && f < end &&
      !(f >= label('Jump0') && f < label('PassE')) && f < label('Jump1');
    b.hidden = !show;
    if (show) { const r = stageRect(); b.style.left = (r.left + 8) + 'px'; b.style.top = (r.top + 8) + 'px'; }
  }
  function updateClickHint() {
    const h = $('clickhint'), p = S.player;
    const f = frameNo(), show = movieName() === 'ID_INPUT' && p.state !== 'loading' &&
      ['KaoJ', 'KaoE', 'KaradaJ', 'KaradaE'].some((l) => label(l) === f);
    if (h.hidden !== !show) h.hidden = !show;
    if (show) { const r = stageRect(); h.style.left = (r.left + r.width / 2) + 'px'; h.style.top = (r.top + r.height * 0.8) + 'px'; }
  }
  function updateKeyButton() {
    const b = $('keybtn'), p = S.player;
    const ks = lstr(p.props.keyUpScript);
    let show = (touchUI || S.hints) && p.state !== 'loading' && /go to marker\s*\(\s*1\s*\)|"NAMUAMI"/i.test(ks);
    if (show) {
      const f = p.frameIndex, now = performance.now(), h = S.keyHold;
      if (!h || h.movie !== p.movie || Math.abs(f - h.f) > 6) S.keyHold = { movie: p.movie, f, t: now };
      const later = (p.movie.labelFrames ? p.movie.labelFrames().map((l) => l[0]) : Object.values(p.movie.labelMap || {})).some((x) => x > f + 1);
      show = now - S.keyHold.t > 900 && !frameAsks(p) && (later || /NAMUAMI/i.test(ks));
    }
    if (b.hidden !== !show) b.hidden = !show;
    if (show) {
      const q = toScreen(560, 400), sr = stageRect(), w = b.offsetWidth || 160;
      b.style.left = Math.min(q.x, sr.right - w / 2 - 4) + 'px'; b.style.top = q.y + 'px';
    }
  }
  function pressKey() {
    const p = S.player;
    p.keyChar = ' '; p.keyCode = 49;
    p.events.push({ type: 'keyDown' }, { type: 'keyUp' });
    $('keybtn').hidden = true;
  }
  function updateLoading() {
    const p = S.player, el = $('loading');
    if (p.state === 'loading') { if (!S.loadSince) S.loadSince = performance.now(); }
    else S.loadSince = 0;
    const show = !!S.loadSince && performance.now() - S.loadSince > 400;
    if (el.hidden !== !show) el.hidden = !show;
    if (show) { const r = stageRect(); el.style.left = (r.left + r.width / 2) + 'px'; el.style.top = (r.top + r.height / 2) + 'px'; }
  }
  function updateMenuButton() {
    const b = $('mainbtn'), off = !S.player || !S.player.movie || movieName() === 'ID_INPUT';
    const sv = $('savebtn'), offSave = !inGame();
    if (b.disabled !== off) b.disabled = off;
    if (sv.disabled !== offSave) sv.disabled = offSave;
  }
  function handleQuit() {
    const p = S.player;
    hideChips(); closeVolPop(); closeSettings();
    $('backmenu').hidden = true; $('clickhint').hidden = true;
    if (p && p.opts.onHideEditor) p.opts.onHideEditor();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    setTimeout(async () => {          // "quit" runs inside the Lingo VM: reset after it returned
      if (!p) return;
      if (!p.running) p.start();
      await resetTo(S.lang === 'ja' ? 'OpenJ' : 'OpenE');
      toast(T('ended.menu'));
    }, 0);
  }
  function fixMainMenuLang() {
    const p = S.player;
    if (!p || movieName() !== 'ID_INPUT' || p.vm.running || p.pendingGo) return;
    const f = frameNo(), oj = label('OpenJ'), oe = label('OpenE');
    const onJ = f >= oj && f < oj + 6, onE = f >= oe && f < oe + 5;
    if (onJ || onE) S.prefilled = '';            // a new visit of the menu: the next load fills the name again
    if (S.lang === 'ja' && onE) { p.paraSet(21, 0); p.goTo('OpenJ'); }
    else if (S.lang !== 'ja' && onJ) { p.paraSet(21, 1); p.goTo('OpenE'); }
  }
  function prefillPassword() {
    const p = S.player;
    if (movieName() !== 'ID_INPUT') return;
    const f = frameNo();
    const e = label('inPutE2'), j = label('InputJ2');
    const field = f > e + 1 && f < label('KaoJ') ? 'MyNameE' : f > j + 1 && f < label('nInputE') ? 'MyName' : null;
    const cname = lstr(p.vm.globals.get('cname') ?? '').trim();
    if (!field || !cname || S.prefilled === cname || lstr(p.fieldText(field)).trim()) return;
    S.prefilled = cname;
    p.setFieldText(field, cname);
  }
  function followGameLang() {
    const p = S.player;
    if (!/FINDFLDR\/CONTROL/i.test(p.movie ? p.movie.name : '')) return;
    const g = p.gameLang();
    if (g === 0 && S.lang !== 'ja') { S.lang = 'ja'; store.set('cok:zh:lang', 'ja'); renderSettings(); }
    else if (g === 1 && S.lang === 'ja') { S.lang = S.bundleLang === 'ru' ? 'ru' : 'en'; store.set('cok:zh:lang', S.lang); renderSettings(); }
  }
  function keepGameLang() {
    const p = S.player;
    if (!inGame() || p.state === 'loading' || p.vm.running || /FINDFLDR\/CONTROL/i.test(p.movie.name) || p.paraGet(21) === undefined) return;
    if (p.gameLang() !== (S.lang === 'ja' ? 0 : 1)) applyGameLang();
  }
  function snap(pt) {
    const p = S.player;
    if (spriteNamed(/^StoryScreen/i) && pt.y > 436) {
      if (pt.x < 48) return { x: 8, y: 471 };
      if (pt.x > 592) return { x: 632, y: 471 };
    }
    const small = (ch) => { if (!ch) return false; const r = p.spriteRect(p.sprites.get(ch)); return r.w * r.h < 160 * 120; };
    if (small(p.mouseSpriteAt(pt.x, pt.y))) return pt;
    for (const d of [5, 10, 15, 20, 26]) {
      for (let a = 0; a < 8; a++) {
        const q = { x: Math.round(pt.x + d * Math.cos(a * Math.PI / 4)), y: Math.round(pt.y + d * Math.sin(a * Math.PI / 4)) };
        if (q.x < 0 || q.y < 0 || q.x >= 640 || q.y >= 480) continue;
        if (small(p.mouseSpriteAt(q.x, q.y))) return q;
      }
    }
    return pt;
  }
  function bindTouch(p) {
    const c = p.canvas;
    let tid = null, off = { x: 0, y: 0 };
    const raw = (t) => { const r = vrect(c), q = vpoint(t.clientX, t.clientY); return { x: Math.floor((q.x - r.left) * 640 / r.width), y: Math.floor((q.y - r.top) * 480 / r.height) }; };
    const find = (e) => [...e.changedTouches].find((t) => t.identifier === tid);
    c.addEventListener('touchstart', (e) => {
      e.preventDefault();                       // no emulated mouse events, no zoom, no long-press menu
      if (tid !== null) return;
      const t = e.changedTouches[0]; tid = t.identifier;
      if (p.audio.state === 'suspended') p.audio.resume();
      const r = raw(t), at = snap(r);
      off = { x: at.x - r.x, y: at.y - r.y };
      p.mouse.x = at.x; p.mouse.y = at.y; p.mouse.down = true;
      p.events.push({ type: 'mouseDown', x: at.x, y: at.y });
    }, { passive: false });
    c.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const t = find(e); if (!t) return;
      const r = raw(t); p.mouse.x = Math.max(0, Math.min(639, r.x + off.x)); p.mouse.y = Math.max(0, Math.min(479, r.y + off.y));
    }, { passive: false });
    const end = (e) => {
      const t = find(e); if (!t) return;
      e.preventDefault();
      tid = null;
      if (!p.mouse.down) return;
      p.mouse.down = false;
      p.events.push({ type: 'mouseUp', x: p.mouse.x, y: p.mouse.y });
      const ch = p.spriteAt(p.mouse.x, p.mouse.y), sp = ch && p.sprites.get(ch), r = sp && p.member(sp.cast), ed = $('edit');
      if (r && r.m.type === 'text' && p.isEditable(sp, r.m) && ed.style.display === 'block') ed.focus();
    };
    c.addEventListener('touchend', end, { passive: false });
    c.addEventListener('touchcancel', end, { passive: false });
  }
  const ICON = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5M10 20v-6h4v6"/>',
    eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    map: '<path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
    book: '<path d="M3 5.5c3-1.3 6-1.3 9 .8 3-2.1 6-2.1 9-.8v13.5c-3-1.3-6-1.3-9 .8-3-2.1-6-2.1-9-.8z"/><path d="M12 6.3v14"/>',
    set: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    fs: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  };
  const icon = (n) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[n] || '') + '</svg>';
  function fillIcons(root) { for (const e of (root || document).querySelectorAll('.ic[data-ic]')) if (!e.firstChild) e.innerHTML = icon(e.dataset.ic); }
  const BAR = 46;
  function safeInsets() {
    const cs = getComputedStyle($('safeprobe'));
    return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  }
  function segments() {
    try {
      const s = (window.viewport && window.viewport.segments) || (window.visualViewport && window.visualViewport.segments) ||
        (typeof window.getWindowSegments === 'function' ? window.getWindowSegments() : null);
      return s && s.length === 2 ? [...s] : null;
    } catch (_) { return null; }
  }
  function layout() {
    S.lastSize = physW() + 'x' + innerHeight;
    const PW = physW(), PH = innerHeight;
    S.rot = touchUI && Math.min(PW, PH) <= 600 && PH > PW && !segments();
    document.body.classList.toggle('rot', S.rot);
    const root = $('root');
    if (S.rot) Object.assign(root.style, { width: PH + 'px', height: PW + 'px', transform: 'translateX(' + PW + 'px) rotate(90deg)' });
    else root.removeAttribute('style');
    const W = S.rot ? PH : PW, H = S.rot ? PW : PH;
    let ins = safeInsets();
    if (S.rot) ins = { t: ins.r, r: ins.b, b: ins.l, l: ins.t };
    let R = { x: ins.l, y: ins.t, w: W - ins.l - ins.r, h: H - ins.t - ins.b }, mode, barBox = null;
    const seg = segments();
    S.panelRect = null;
    if (seg) {
      const [a, b] = seg;
      R = { x: a.left, y: a.top, w: a.width, h: a.height };
      if (a.left === 0 && a.top === 0 && b.left === 0) R = { x: a.left, y: Math.max(a.top, ins.t), w: a.width, h: a.height - Math.max(0, ins.t - a.top) };
      barBox = { x: b.left, y: b.top, w: b.width };
      S.panelRect = { x: b.left, y: b.top, w: b.width, h: b.height };
      mode = 'seg';
    } else {
      const k = Math.min(R.w / 640, R.h / 480), side = (R.w - 640 * k) / 2, top = (R.h - 480 * k) / 2;
      const phone = touchUI && Math.min(W, H) <= 600;     // touch laptops and tablets keep the desktop bar
      if (top >= 250 || (top >= BAR && (phone || side < 150))) mode = 'top';
      else if (side >= (phone ? 64 : 150)) mode = 'side';
      else if (top >= BAR) mode = 'top';
      else if (!phone) mode = 'over';
      else if (S.barHidden) mode = 'over';            // folded bar: only the ☰ button over the picture's corner
      else { mode = 'reserve'; R = { x: R.x, y: R.y + BAR, w: R.w, h: R.h - BAR }; }
      if (mode === 'side') {
        const k2 = Math.min(R.w / 640, R.h / 480), m = (R.w - 640 * k2) / 2;
        barBox = { x: R.x + R.w - m + 6, y: R.y + 6, w: Math.min(m - 12, phone ? 220 : 240) };
        barBox.x = R.x + R.w - barBox.w - 6;
      }
    }
    S.area = R;
    const wrap = $('wrap');
    Object.assign(wrap.style, { left: R.x + 'px', top: R.y + 'px', width: R.w + 'px', height: R.h + 'px', right: 'auto', bottom: 'auto' });
    wrap.style.setProperty('--aw', R.w + 'px'); wrap.style.setProperty('--ah', R.h + 'px');
    const bar = $('bar');
    bar.className = mode + (S.barHidden ? ' collapsed' : '');
    if (mode === 'top' || mode === 'reserve' || mode === 'over') Object.assign(bar.style, { left: 'auto', right: (ins.r + 8) + 'px', top: (ins.t + 6) + 'px', width: 'auto' });
    else Object.assign(bar.style, { left: barBox.x + 'px', right: 'auto', top: (barBox.y + 6) + 'px', width: S.barHidden ? 'auto' : barBox.w + 'px' });
    const sk = $('skip');
    if (mode === 'side') Object.assign(sk.style, { left: (R.x + 6) + 'px', right: 'auto', width: barBox.w + 'px', top: 'auto', bottom: (ins.b + 12) + 'px' });
    else sk.removeAttribute('style');
    if (S.player) S.player.present();
    fitBar();                 // after present: it measures the stage on screen
    autoHideBar();
    if ($('settings').style.display === 'flex') placePanel();
    for (const f of layoutHooks) try { f(); } catch (_) {}
  }
  const layoutHooks = [], langHooks = [], overlayHooks = [], tickHooks = [];
  function fitBar() {
    const bar = $('bar'), tiles = $('tiles'), panel = $('barpanel');
    bar.classList.remove('compact', 'wrap', 'row', 'list');
    bar.style.maxWidth = ''; panel.style.maxHeight = '';
    tiles.style.setProperty('--cols', 3);
    if (S.barHidden) return;
    if (bar.classList.contains('side')) {
      const w = bar.offsetWidth, cols = w >= 168 ? 2 : 1;
      tiles.style.setProperty('--cols', cols);
      if (cols === 1) bar.classList.add('list');
      if (w < 96) bar.classList.add('compact');
      const h = (S.area ? S.area.h : viewH()) - $('bartoggle').offsetHeight - ($('quick') ? $('quick').offsetHeight + 6 : 0) - 24;
      panel.style.maxHeight = Math.max(120, h) + 'px';
      if (panel.scrollHeight > panel.clientHeight + 1) {
        bar.classList.remove('list'); bar.classList.add('compact'); tiles.style.setProperty('--cols', 2);
      }
      return;
    }
    if (bar.classList.contains('seg')) return;
    if (bar.classList.contains('reserve')) { bar.classList.add('row', 'compact'); return; }
    if (bar.classList.contains('top')) {
      const free = stageRect().top - 4;
      if (vrect(bar).left < 4) bar.classList.add('compact');                    // a very narrow window: icon tiles
      void free;                                                                // tiles, never one long row
    }
  }
  function autoHideBar() {
    const bar = $('bar');
    bar.classList.remove('autohide');
    if (!S.barHidden && !bar.classList.contains('side') && !bar.classList.contains('seg') && S.player) {
      const a = vrect(bar), b = stageRect();
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) bar.classList.add('autohide');
    }
    bar.classList.toggle('pinned', S.barPinned && bar.classList.contains('autohide'));
    showToggle();
  }
  function showToggle() {
    const bar = $('bar'), b = $('bartoggle');
    const folded = S.barHidden || (bar.classList.contains('autohide') && !bar.classList.contains('pinned'));
    const ic = b.querySelector('.ic');
    if (ic && ic.dataset.ic !== (folded ? 'menu' : 'close')) { ic.dataset.ic = folded ? 'menu' : 'close'; ic.innerHTML = icon(ic.dataset.ic); }
    b.setAttribute('aria-expanded', folded ? 'false' : 'true');
    b.dataset.tTitle = folded ? 'bar.show' : 'bar.hide'; b.title = T(b.dataset.tTitle);
  }
  function bindTyping() {
    const ed = $('edit');
    ed.setAttribute('enterkeyhint', 'send'); ed.setAttribute('autocapitalize', 'off'); ed.setAttribute('autocorrect', 'off'); ed.spellcheck = false;
    const ph = () => { ed.placeholder = T('edit.ph'); };
    ph(); langHooks.push(ph);
    if (!touchUI) return;
    const vv = window.visualViewport;
    const place = () => {
      if (!ed.classList.contains('typing')) return;
      const top = vv ? vv.offsetTop + vv.height - 52 : innerHeight - 52, left = vv ? vv.offsetLeft : 0;
      ed.style.setProperty('--ty', top + 'px'); ed.style.setProperty('--tx', (left + 8) + 'px'); ed.style.setProperty('--tw', ((vv ? vv.width : innerWidth) - 16) + 'px');
    };
    ed.addEventListener('focus', () => { ed.classList.add('typing'); place(); });
    ed.addEventListener('blur', () => ed.classList.remove('typing'));
    if (vv) { vv.addEventListener('resize', place); vv.addEventListener('scroll', place); }
    window.addEventListener('resize', place); layoutHooks.push(place);
  }
  function phoneLandscape() {
    if (!(touchUI && Math.min(screen.width, screen.height) <= 600)) return;
    const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
    const lock = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}).finally(() => setTimeout(layout, 300)); } catch (_) {} };
    try {
      if (!document.fullscreenElement && !document.webkitFullscreenElement && req) Promise.resolve(req.call(el, { navigationUI: 'hide' })).then(lock, lock);
      else lock();
    } catch (_) { lock(); }
  }
  const testMute = /[?&]mute\b/.test(location.search);
  function curVol() { return S.player ? S.player.volume : S.vol; }
  function setVol(v) {
    v = Math.max(0, Math.min(1, v));
    if (S.player) S.player.setVolume(v);
    else { S.vol = v; if (!testMute) store.set('cok:volume', String(v)); }
    renderVol();
  }
  function toggleMute() {
    const v = curVol();
    if (v > 0) { S.volPrev = v; if (!testMute) store.set('cok:volprev', String(v)); setVol(0); }
    else setVol(S.volPrev || parseFloat(store.get('cok:volprev', '')) || 0.35);
  }
  const volIcon = (v) => v <= 0 ? '🔇' : v < 0.34 ? '🔈' : v < 0.67 ? '🔉' : '🔊';
  function renderVol() {
    const v = curVol(), pct = Math.round(v * 100);
    for (const b of document.querySelectorAll('.volmute')) { b.textContent = volIcon(v); b.title = T(v > 0 ? 'vol.mute' : 'vol.unmute'); }
    for (const r of document.querySelectorAll('.volrange')) { if (document.activeElement !== r) r.value = pct; r.style.setProperty('--p', pct + '%'); }
    for (const e of document.querySelectorAll('.volpct')) e.textContent = pct + '%';
    for (const b of document.querySelectorAll('[data-vol]')) b.classList.toggle('on', Math.abs(+b.dataset.vol - pct) < 1);
  }
  function openVolPop(anchor) {
    const pop = $('volpop');
    renderVol();
    pop.hidden = false;
    const a = vrect(anchor.closest('#volbox') || anchor), pw = pop.offsetWidth, ph = pop.offsetHeight, vw = viewW(), vh = viewH();
    let x, y;
    if ($('bar').classList.contains('side')) { x = a.left - pw - 8; y = a.top + a.height / 2 - ph / 2; }   // left of the column
    else { x = a.right - pw; y = a.bottom + 6; }                                                          // under the bar
    if (anchor.closest('#settings')) { x = a.left + a.width / 2 - pw / 2; y = a.top - ph - 6; }
    pop.style.left = Math.max(8, Math.min(vw - pw - 8, x)) + 'px';
    pop.style.top = Math.max(8, Math.min(vh - ph - 8, y)) + 'px';
  }
  function closeVolPop() { $('volpop').hidden = true; }
  function bindVolume() {
    S.vol = parseFloat(store.get('cok:volume', '0.35')); if (isNaN(S.vol)) S.vol = 0.35;
    document.body.classList.toggle('touch', touchUI);
    for (const b of document.querySelectorAll('.volmute')) {
      let timer = 0, longDone = false;
      b.addEventListener('pointerdown', (e) => { longDone = false; if (e.pointerType !== 'mouse') timer = setTimeout(() => { longDone = true; openVolPop(b); }, 500); });
      const stop = () => clearTimeout(timer);
      b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop); b.addEventListener('pointercancel', stop);
      b.addEventListener('click', (e) => { e.preventDefault(); if (longDone) { longDone = false; return; } toggleMute(); });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    for (const r of document.querySelectorAll('.volrange')) r.addEventListener('input', () => setVol(r.value / 100));
    for (const b of document.querySelectorAll('button.volpct')) b.addEventListener('click', (e) => { e.preventDefault(); const p = $('volpop'); if (p.hidden) openVolPop(b); else closeVolPop(); });
    for (const b of document.querySelectorAll('[data-vol]')) b.addEventListener('click', () => { setVol(+b.dataset.vol / 100); closeVolPop(); });
    document.addEventListener('pointerdown', (e) => { const p = $('volpop'); if (!p.hidden && !p.contains(e.target) && !e.target.closest('.volpct, .volmute')) closeVolPop(); }, true);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('volpop').hidden) { closeVolPop(); e.stopImmediatePropagation(); } }, true);
    langHooks.push(renderVol);
    renderVol();
  }
  function addClose(box, fn) {
    if (!box || box.querySelector(':scope > .xclose')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'xclose'; b.textContent = '×';
    b.dataset.tTitle = 'saves.close'; b.title = T('saves.close');
    b.addEventListener('click', (e) => { e.preventDefault(); fn(); });
    box.prepend(b);
  }
  function bindControls() {
    fillIcons();
    $('savebtn').disabled = true; $('mainbtn').disabled = true;     // the start screen: no game yet
    if (touchUI) {
      const q = document.createElement('div'); q.id = 'quick';
      $('bartoggle').after(q);
      q.append($('volbox'), $('setbtn'));
      if ($('lookbtn')) q.prepend($('lookbtn'));        // ui_qol.js may have made it already
    }
    addClose($('confirm').firstElementChild, () => $('cf-cancel').click());
    addClose($('filedlg').querySelector('form'), () => $('fd-cancel').click());
    addClose($('msg').firstElementChild, () => $('msgok').click());
    addClose($('volpop'), () => closeVolPop());
    $('setbtn').addEventListener('click', openSettings);
    $('keybtn').addEventListener('click', (e) => { e.preventDefault(); pressKey(); });
    $('bartoggle').addEventListener('click', () => {
      const bar = $('bar');
      if (!S.barHidden && bar.classList.contains('autohide')) {
        S.barPinned = !S.barPinned; store.set('cok:barpin', S.barPinned ? '1' : '');
        bar.classList.toggle('pinned', S.barPinned); showToggle();
        return;
      }
      S.barHidden = !S.barHidden; store.set('cok:bar', S.barHidden ? 'hidden' : ''); showToggle(); layout();
    });
    langHooks.push(showToggle);
    showToggle();
    $('settings').addEventListener('click', (e) => { if (e.target === $('settings')) closeSettings(); });
    $('st-close').addEventListener('click', closeSettings);
    $('st-help').addEventListener('click', () => $('settings').firstElementChild.classList.toggle('showhelp'));
    $('st-save').addEventListener('click', saveGame);
    $('st-load').addEventListener('click', () => (typeof CokSaves !== 'undefined' ? (closeSettings(), CokSaves.open()) : loadGame()));
    $('st-menu').addEventListener('click', goMainMenu);
    $('mainbtn').addEventListener('click', goMainMenu);
    $('backmenu').addEventListener('click', async () => { $('backmenu').hidden = true; await resetTo(S.lang === 'ja' ? 'OpenJ' : 'OpenE'); });
    for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));
    $('hints').addEventListener('change', () => {
      S.hints = $('hints').checked; store.set('cok:hints', S.hints ? '1' : '0');
      if (!S.hints) hideChips();
      if (S.player) S.player.present();
    });
    const open = (id) => $(id).style.display === 'flex';
    window.addEventListener('keydown', (e) => {
      const win = ['confirm', 'msg', 'filedlg', 'settings'].find(open);
      if (!win) return;
      e.stopImmediatePropagation();
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (win === 'confirm') $('cf-cancel').click();
      else if (win === 'msg') $('msgok').click();
      else if (win === 'filedlg') $('fd-cancel').click();
      else closeSettings();
    }, true);
    window.addEventListener('keyup', (e) => { if (['confirm', 'msg', 'filedlg', 'settings'].some(open)) e.stopImmediatePropagation(); }, true);
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS' && S.player && !inGame() && !['confirm', 'msg', 'filedlg', 'settings'].some(open)) {
        $('msgtext').textContent = T('nosave'); $('msg').style.display = 'flex';
      }
    }, true);
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('#bar button, #chips button, #backmenu, #skip, #settings button');
      if (b && e.detail > 0) b.blur();
    });
    window.addEventListener('resize', layout);
    if (window.ResizeObserver) { let last = ''; new ResizeObserver(() => { const k = physW() + 'x' + innerHeight; if (k !== last) { last = k; layout(); } }).observe(document.documentElement); }
    window.addEventListener('orientationchange', () => setTimeout(layout, 250));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { if (!$('edit').classList.contains('typing')) layout(); });
    if (window.viewport && window.viewport.addEventListener) try { window.viewport.addEventListener('segmentschange', layout); } catch (_) {}
    document.addEventListener('fullscreenchange', () => setTimeout(layout, 100));
    if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) for (const id of ['fs', 'fs2']) { const b = $(id); if (b) b.hidden = true; }
    bindTyping();
    bindVolume();
    UiText.apply();
    renderSettings();
    layout();
  }
  function attach(p) {
    S.player = p;
    hookPresent(p);
    renderVol();
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) bindTouch(p);
    renderSettings();
    layout();
    setInterval(() => {
      const sz = physW() + 'x' + innerHeight;
      if (sz !== S.lastSize) { S.lastSize = sz; layout(); }
      if (!p.movie) return;
      try {
        fixMainMenuLang();
        prefillPassword();
        followGameLang();
        keepGameLang();
        updateBackButton();
        updateClickHint();
        updateKeyButton();
        updateLoading();
        updateMenuButton();
        updateChips();
        for (const f of tickHooks) f(p);
      } catch (e) { console.warn('ui', e); }
    }, 150);
    if (S.lang === 'ru' && S.ruMissing) toast(T('ru.missing'), 5000);
  }
  return {
    attach, handleQuit, openBundle, phoneLandscape, isPhone: () => touchUI && Math.min(screen.width, screen.height) <= 600, onLayout: (f) => layoutHooks.push(f), onLang: (f) => langHooks.push(f), setLang, bindControls, layout, toast, confirmBox, goMainMenu, loadGame, saveGame,
    openSettings, closeSettings,
    lang: () => S.lang, game: () => S.game, hints: () => S.hints,
    stageArea: () => ({ w: S.area.w, h: S.area.h, fill: touchUI }),
    _state: S, _kaiwaLists: kaiwaLists, _pickAnswers: pickAnswers,
    onTick: (f) => tickHooks.push(f), onOverlay: (h) => overlayHooks.push(h), renderSettings: () => renderSettings(),
    h: { icon, fillIcons, store, touchUI, stageRect, toScreen, vrect, vpoint, spriteNamed, castName, movieName, inGame, frameAsks, label, frameNo, T: (...a) => T(...a), resetTo, toast, closeSettings, isRot: () => !!S.rot },
  };
})();
