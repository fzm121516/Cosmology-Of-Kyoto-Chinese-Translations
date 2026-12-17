'use strict';
function installBuiltins(vm, P) {
  const B = vm.builtins;
  const n = (v) => toNum(v);
  const def = (names, fn) => { for (const k of names.split(' ')) B[k] = fn; };
  for (const k of ['mouseh', 'mousev', 'mousedown', 'mouseup', 'clickon', 'ticks', 'timer', 'machinetype', 'optiondown',
    'shiftdown', 'commanddown', 'controldown', 'key', 'keycode', 'pathname', 'moviepath', 'freeblock', 'freebytes',
    'colordepth', 'frame', 'movie', 'memorysize', 'stilldown'])
    B[k] = () => (k === 'stilldown' ? (P.mouse.down ? 1 : 0) : P.movieProp(k));
  def('lastclick', () => P.animProp('lastClick'));
  def('lastevent', () => P.animProp('lastEvent'));
  def('lastroll', () => 0);
  def('date', () => new Date().toLocaleDateString('en-US'));
  def('time', () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
  def('short long abbr abbrev abbreviated', () => undefined);
  def('go', (a) => {
    if (a.length >= 2) P.goTo(a[0], a[1]);
    else if (a.length === 1) P.goTo(a[0]);
    vm.yieldRequested = true;
  });
  P.playStack = P.playStack || [];
  const playBack = () => {
    const r = P.playStack.pop();
    if (r && r.subtitle) P.pendingSubtitle = r.subtitle;
    if (r) P.goTo(r.frame, r.movie === P.movie.name ? undefined : r.movie);
    vm.yieldRequested = true;
  };
  def('play', (a) => {
    if (!a.length || (a[0] instanceof Sym && a[0].name.toLowerCase() === 'done')) { playBack(); return; }
    const sub = P.subtitleForSave && P.subtitleForSave();
    P.playStack.push({ movie: P.movie.name, frame: P.currentFrameNumber(), subtitle: sub && sub.movie === P.movie.name ? sub : null });
    if (P.playStack.length > 20) P.playStack.shift();
    if (a.length >= 2) P.goTo(a[0], a[1]); else P.goTo(a[0]);
    vm.yieldRequested = true;
  });
  def('playdone', () => playBack());
  P.playBack = playBack;
  def('pause', () => { P.paused = true; });
  def('continue', () => { P.paused = false; });
  def('delay', (a) => { P.nextFrameTime = performance.now() + n(a[0]) / 60 * 1000; });
  def('label', (a) => P.frameNumber(a[0]));
  const labelFrames = () => {
    const mv = P.movie;
    const list = mv.labelFrames ? mv.labelFrames() : Object.entries(mv.labelMap).map(([k, f]) => [f, k]).sort((x, y) => x[0] - y[0]);
    return [...new Set(list.map((l) => l[0]))].sort((x, y) => x - y);
  };
  def('marker', (a) => {
    const frames = labelFrames(), cur = P.currentFrameNumber(), k = n(a[0]);
    const before = frames.filter((f) => f <= cur);
    if (!k) return before.length ? before[before.length - 1] : 1;
    if (k > 0) return frames.filter((f) => f > cur)[k - 1] || cur;
    return before[before.length - 1 + k] || 1;
  });
  def('jumpframe', () => undefined);
  def('quit halt', () => { P.running = false; P.debug(P.uiText ? P.uiText('ended', 'Игра завершена') : 'Игра завершена'); if (P.opts.onQuit) P.opts.onQuit(); });
  def('restart shutdown', () => location.reload());
  def('nothing', () => undefined);
  def('clearglobals', () => { for (const [k, v] of [...vm.globals]) if (!(v instanceof Instance) && !(v && v.xobjMethod)) vm.globals.delete(k); });
  def('showglobals showlocals', () => undefined);
  def('do', (a) => { P.doString(a[0]); });
  def('result', () => vm.result);
  def('mouseline', () => P.mouseLine());
  def('mouseword mouseitem mousechar', () => -1);
  def('put', () => undefined);                       // 'put x' writes to the message window
  def('stageleft stagetop', () => 0);
  def('stageright', () => 640);
  def('stagebottom', () => 480);
  def('labellist', () => (P.movie.labelFrames ? P.movie.labelFrames().map((l) => l[1])
    : Object.entries(P.movie.labelMap).sort((a, b) => a[1] - b[1]).map(([k]) => k)).join('\r') + '\r');
  def('doubleclick', () => (P.doubleClick ? 1 : 0));
  def('rearwindow', () => undefined);
  def('updatestage', () => { P.render(); vm.yieldRequested = true; });
  def('puppetsprite', (a) => { const ch = P.chNum(a[0]); if (ch === null) return; if (truthy(a[1])) { P.puppets.set(ch, true); P.spriteState(ch); } else P.puppets.delete(ch); });
  def('puppettempo', (a) => { P.fps = n(a[0]); });
  def('puppettransition', (a) => { P.puppetTrans = { type: n(a[0]), dur: a.length > 1 ? n(a[1]) : 0, chunk: a.length > 2 ? n(a[2]) : 4 }; });
  def('puppetpalette', () => undefined);
  def('rollover', (a) => { const ch = P.chNum(a[0]); const sp = ch && P.sprites.get(ch); return sp && P.hitSprite(sp, P.mouse.x, P.mouse.y) ? 1 : 0; });
  def('cursor', (a) => { P.setCursor(Array.isArray(a[0]) ? a[0] : n(a[0])); });
  def('spritebox', (a) => {
    const sp = P.spriteState(n(a[0])); if (sp.ch < 0) return;
    const l = n(a[1]), t = n(a[2]), w = n(a[3]) - l, h = n(a[4]) - t;
    const r = P.member(sp.cast);
    sp.w = w; sp.h = h; sp.stretch = true;
    if (r && r.m.type === 'bitmap' && r.m.rect) {
      const nw = r.m.rect.right - r.m.rect.left || 1, nh = r.m.rect.bottom - r.m.rect.top || 1;
      sp.x = l + r.m.regX * w / nw; sp.y = t + r.m.regY * h / nh;
    } else { sp.x = l; sp.y = t; }
    P.needRender = true;
  });
  def('zoombox', () => undefined);
  def('constrainh', (a) => { const r = P.spriteRect(P.spriteState(n(a[0]))); return Math.max(r.l, Math.min(r.l + r.w, n(a[1]))); });
  def('constrainv', (a) => { const r = P.spriteRect(P.spriteState(n(a[0]))); return Math.max(r.t, Math.min(r.t + r.h, n(a[1]))); });
  def('editabletext', () => undefined);
  def('installmenu', () => undefined);
  def('enablemenu', () => undefined);
  B.sound = (a) => {
    const what = a[0] instanceof Sym ? a[0].name.toLowerCase() : lstr(a[0]).toLowerCase();
    const ch = a.length > 1 ? n(a[1]) : 1;
    if (what === 'playfile') P.playFile(ch, a[2]);
    else if (what === 'stop') P.cancelSound(ch);
    else if (what === 'fadein' || what === 'fadeout') {
      const e = P.soundChannels.get(ch);
      if (e) {
        const t = P.audio.currentTime, d = a[2] !== undefined ? n(a[2]) / 60 : 1, g = e.gain.gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(what === 'fadein' ? 0 : g.value, t);
        g.linearRampToValueAtTime(what === 'fadein' ? P.volumeFor(ch) : 0, t + d);
        if (what === 'fadeout') { e.fadedOut = true; try { e.src.stop(t + d); } catch (_) {} }
        else e.fadedOut = false;
      }
    } else if (what === 'close') P.stopSound(ch);
    else vm.warn('sound ' + what);
  };
  def('puppetsound', (a) => { if (a.length >= 2) P.playMemberSound(n(a[0]), typeof a[1] === 'string' ? P.memberByName(a[1]) : n(a[1])); else if (!n(a[0]) && !(typeof a[0] === 'string')) P.stopSound(1); else P.playMemberSound(1, typeof a[0] === 'string' ? P.memberByName(a[0]) : n(a[0])); });
  def('soundbusy', (a) => { const e = P.soundChannels.get(n(a[0])); return e && e.playing ? 1 : 0; });
  def('beep', () => { const o = P.audio.createOscillator(); o.frequency.value = 880; o.connect(P.master); o.start(); o.stop(P.audio.currentTime + 0.1); });
  def('field', (a) => P.fieldText(a[0]));
  def('cast', (a) => (typeof a[0] === 'string' ? P.memberByName(a[0]) : n(a[0])));
  def('castnum', (a) => (typeof a[0] === 'string' ? P.memberByName(a[0]) : n(a[0])));
  def('preloadcast preload unload unloadcast', () => undefined);
  def('alert', (a) => { if (P.opts.onAlert) P.opts.onAlert(lstr(a[0])); else alert(lstr(a[0])); });
  def('random', (a) => 1 + Math.floor(Math.random() * Math.max(1, n(a[0]))));
  def('abs', (a) => Math.abs(n(a[0])));
  def('integer', (a) => Math.round(n(a[0])));
  def('float', (a) => n(a[0]) * 1.0);
  def('sqrt', (a) => Math.sqrt(n(a[0])));
  def('sin', (a) => Math.sin(n(a[0]))); def('cos', (a) => Math.cos(n(a[0]))); def('atan', (a) => Math.atan(n(a[0])));
  def('power', (a) => n(a[0]) ** n(a[1])); def('exp', (a) => Math.exp(n(a[0]))); def('log', (a) => Math.log(n(a[0])));
  def('pi', () => Math.PI);
  def('max', (a) => Math.max(...(Array.isArray(a[0]) ? a[0] : a).map(n)));
  def('min', (a) => Math.min(...(Array.isArray(a[0]) ? a[0] : a).map(n)));
  def('string', (a) => lstr(a[0]));
  def('value', (a) => { const s = lstr(a[0]).trim(); if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s); if (/^".*"$/.test(s)) return s.slice(1, -1); if (s.startsWith('#')) return sym(s.slice(1)); return vm.globals.get(s.toLowerCase()); });
  def('objectp', (a) => (a[0] instanceof Instance || (a[0] && a[0].xobjMethod) || Array.isArray(a[0]) || a[0] instanceof PropList ? 1 : 0));
  def('stringp', (a) => (typeof a[0] === 'string' ? 1 : 0));
  def('integerp', (a) => (Number.isInteger(a[0]) ? 1 : 0));
  def('floatp', (a) => (typeof a[0] === 'number' && !Number.isInteger(a[0]) ? 1 : 0));
  def('symbolp', (a) => (a[0] instanceof Sym ? 1 : 0));
  def('voidp', (a) => (a[0] === undefined || a[0] === null ? 1 : 0));
  def('listp', (a) => (Array.isArray(a[0]) || a[0] instanceof PropList ? 1 : 0));
  def('ilk', (a) => sym(Array.isArray(a[0]) ? 'list' : a[0] instanceof PropList ? 'propList' : typeof a[0] === 'string' ? 'string' : typeof a[0] === 'number' ? (Number.isInteger(a[0]) ? 'integer' : 'float') : 'void'));
  def('length', (a) => lstr(a[0]).length);
  def('chars', (a) => lstr(a[0]).substring(n(a[1]) - 1, n(a[2])));
  def('offset', (a) => lstr(a[1]).toLowerCase().indexOf(lstr(a[0]).toLowerCase()) + 1);
  def('chartonum', (a) => { const s = lstr(a[0]); return s ? s.charCodeAt(0) : 0; });
  def('numtochar', (a) => String.fromCharCode(n(a[0])));
  def('return', () => '\r');
  B.empty = () => '';
  def('space', () => ' '); def('tab', () => '\t'); def('quote', () => '"'); def('enter', () => '\x03');
  def('backspace', () => '\b');
  def('true', () => 1); def('false', () => 0); def('void', () => undefined);
  def('list', (a) => a.slice());
  def('count', (a) => (Array.isArray(a[0]) ? a[0].length : a[0] instanceof PropList ? a[0].keys.length : 0));
  def('getat', (a) => (Array.isArray(a[0]) ? a[0][n(a[1]) - 1] : a[0] instanceof PropList ? a[0].vals[n(a[1]) - 1] : undefined));
  def('setat', (a) => { if (Array.isArray(a[0])) a[0][n(a[1]) - 1] = a[2]; else if (a[0] instanceof PropList) a[0].vals[n(a[1]) - 1] = a[2]; });
  def('append add', (a) => { if (Array.isArray(a[0])) a[0].push(a[1]); });
  def('addat', (a) => { if (Array.isArray(a[0])) a[0].splice(n(a[1]) - 1, 0, a[2]); });
  def('deleteat', (a) => { if (Array.isArray(a[0])) a[0].splice(n(a[1]) - 1, 1); else if (a[0] instanceof PropList) { a[0].keys.splice(n(a[1]) - 1, 1); a[0].vals.splice(n(a[1]) - 1, 1); } });
  def('getpos', (a) => (Array.isArray(a[0]) ? a[0].findIndex((x) => leq(x, a[1])) + 1 : 0));
  def('getone', (a) => (Array.isArray(a[0]) ? a[0].findIndex((x) => leq(x, a[1])) + 1 : a[0] instanceof PropList ? a[0].keys[a[0].vals.findIndex((x) => leq(x, a[1]))] || 0 : 0));
  def('getprop', (a) => { const pl = a[0]; if (!(pl instanceof PropList)) return undefined; const i = pl.keys.findIndex((k) => leq(k, a[1])); return i >= 0 ? pl.vals[i] : undefined; });
  def('getaprop', (a) => B.getprop(a));
  def('setaprop setprop addprop', (a) => { const pl = a[0]; if (!(pl instanceof PropList)) return; const i = pl.keys.findIndex((k) => leq(k, a[1])); if (i >= 0) pl.vals[i] = a[2]; else { pl.keys.push(a[1]); pl.vals.push(a[2]); } });
  def('getlast', (a) => (Array.isArray(a[0]) ? a[0][a[0].length - 1] : undefined));
  def('sort', (a) => { if (Array.isArray(a[0])) a[0].sort((x, y) => lcmp(x, y)); });
  def('point', (a) => [n(a[0]), n(a[1])]);
  def('rect', (a) => [n(a[0]), n(a[1]), n(a[2]), n(a[3])]);
  def('inside', (a) => { const p = a[0], r = a[1]; return p[0] >= r[0] && p[1] >= r[1] && p[0] < r[2] && p[1] < r[3] ? 1 : 0; });
  def('openxlib closexlib openresfile closeresfile showxlib', () => undefined);
  def('starttimer', () => { P.timerStart = performance.now(); });
  def('printfrom', () => undefined);
  B.fileio = (a) => {
    const method = a[0] instanceof Sym ? a[0].name.toLowerCase() : lstr(a[0]).toLowerCase();
    if (method === 'merror') return n(a[1]) === -43 ? 'File not found' : 'File error';
    if (method !== 'mnew') return undefined;
    let mode = lstr(a[1]).toLowerCase(), name = lstr(a[2]);
    if (mode.startsWith('?')) {
      if (P.fileAnswer !== undefined) {
        const ans = P.fileAnswer; P.fileAnswer = undefined;
        if (!ans && mode.includes('write') && P.movie && /\/ID_INPUT\.DXR$/i.test(P.movie.name)) {
          const lm = P.movie.labelMap || {}, cur = P.currentFrameNumber();
          if (lm.saver && cur >= lm.saver && (!lm.quit || cur < lm.quit)) {      // labelMap keys are lower case
            const o = new FileIOObj('w', '', P); o.discard = true;
            const msg = P.uiText ? P.uiText('save.cancel', 'Сохранение отменено.') : 'Сохранение отменено.';
            if (typeof CokUI !== 'undefined' && CokUI.toast) CokUI.toast(msg); else P.debug(msg);
            return o;
          }
        }
        if (!ans) return -43;
        name = ans;
      } else if (P.opts.onFileDialog) {
        throw { suspend: P.opts.onFileDialog(mode.slice(1), name, FileIOObj.list()).then((ans) => { P.fileAnswer = ans || null; }) };
      } else {
        const ans = window.prompt(mode.includes('write') ? 'Имя сохранения:' : 'Какое сохранение загрузить?\n' + FileIOObj.list().join('\n'), mode.includes('write') ? name : (FileIOObj.list()[0] || ''));
        if (!ans) return -43;
        name = ans;
      }
      mode = mode.slice(1);
    }
    const o = new FileIOObj(mode, name, P);
    return o.err ? o.err : o;
  };
}
class FileIOObj {
  constructor(mode, path, P) {
    this.P = P;
    this.mode = mode.toLowerCase();
    this.pos = 0;
    this.err = 0;
    const name = path;
    this.name = FileIOObj.norm(name);
    this.data = this.mode.startsWith('w') ? '' : (localStorage.getItem('cok:file:' + this.name) ?? null);
    if (this.data === null) { this.data = ''; if (this.mode.startsWith('r')) this.err = -43; }
    if (this.mode.startsWith('r')) {
      const mm = this.data.match(/[\r\n]#COKSUB (\{.*\})\s*$/);
      if (mm) { try { const o = JSON.parse(mm[1]); if (o && o.movie) P.pendingSubtitle = { movie: o.movie, j: lstr(o.j), e: lstr(o.e), icons: Array.isArray(o.icons) ? o.icons : [] }; } catch (e) { /* not ours */ } }
    }
  }
  static norm(p) { return lstr(p).replace(/^.*[\\/:]/, '').toUpperCase(); }
  static list() { return Object.keys(localStorage).filter((k) => k.startsWith('cok:file:')).map((k) => k.slice(9)); }
  lingoString() { return '<FileIO ' + this.name + '>'; }
  save() { if (!this.discard && this.name &&(this.mode.startsWith('w') || this.mode.startsWith('a'))) localStorage.setItem('cok:file:' + this.name, this.data); }
  xobjMethod(m, args) {
    switch (m) {
      case 'mreadline': { if (this.pos >= this.data.length) return ''; let i = this.data.indexOf('\r', this.pos); if (i < 0) i = this.data.length - 1; const s = this.data.slice(this.pos, i + 1); this.pos = i + 1; return s; }
      case 'mreadfile': { const s = this.data.slice(this.pos); this.pos = this.data.length; return s; }
      case 'mreadchar': { if (this.pos >= this.data.length) return ''; return this.data[this.pos++]; }
      case 'mreadword': { const rest = this.data.slice(this.pos); const mm = rest.match(/^\s*(\S+)/); if (!mm) { this.pos = this.data.length; return ''; } this.pos += mm[0].length; return mm[1]; }
      case 'mreadtoken': {
        const skip = lstr(args[0]), stop = lstr(args[1]);
        if (skip === stop) { if (this.pos > 0 && this.pos < this.data.length && stop.includes(this.data[this.pos])) this.pos++; }
        else while (this.pos < this.data.length && skip.includes(this.data[this.pos])) this.pos++;
        let out = '';
        while (this.pos < this.data.length && !stop.includes(this.data[this.pos])) out += this.data[this.pos++];
        return out;
      }
      case 'mwritestring': this.data += lstr(args[0]); this.save(); return undefined;
      case 'mwritechar': this.data += String.fromCharCode(toNum(args[0])); this.save(); return undefined;
      case 'mgetposition': return this.pos;
      case 'msetposition': this.pos = toNum(args[0]); return undefined;
      case 'mgetlength': return this.data.length;
      case 'merror': return this.err;
      case 'mstatus': return this.err;
      case 'mfilename': return this.name;
      case 'mdelete': localStorage.removeItem('cok:file:' + this.name); return 0;
      case 'mdispose':
        if (this.discard) return undefined;
        if (this.mode.startsWith('w') && this.data.startsWith('KYOTO-Prefs') && !this.data.includes('#COKSUB ')) {
          const s = this.P.lastSceneState || (this.P.subtitleForSave && this.P.subtitleForSave());     // the scene being saved, not the save screen
          if (s) this.data += (/[\r\n]$/.test(this.data) ? '' : '\r') + '#COKSUB ' + JSON.stringify({ movie: s.movie, j: s.j, e: s.e, icons: s.icons || [] }) + '\r';
        }
        this.save(); if (this.mode.startsWith('w') && this.P.opts.onFileSaved) this.P.opts.onFileSaved(this.name, this.data); return undefined;
      case 'msetfinderinfo': case 'mgetfinderinfo': return 0;
      default: this.P.vm.warn('FileIO.' + m); return undefined;
    }
  }
}
