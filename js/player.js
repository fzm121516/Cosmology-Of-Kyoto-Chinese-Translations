'use strict';
const MAC_KEYCODES = { KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyH: 4, KeyG: 5, KeyZ: 6, KeyX: 7, KeyC: 8, KeyV: 9, KeyB: 11,
  KeyQ: 12, KeyW: 13, KeyE: 14, KeyR: 15, KeyY: 16, KeyT: 17, Digit1: 18, Digit2: 19, Digit3: 20, Digit4: 21, Digit6: 22,
  Digit5: 23, Equal: 24, Digit9: 25, Digit7: 26, Minus: 27, Digit8: 28, Digit0: 29, BracketRight: 30, KeyO: 31, KeyU: 32,
  BracketLeft: 33, KeyI: 34, KeyP: 35, Enter: 36, KeyL: 37, KeyJ: 38, Quote: 39, KeyK: 40, Semicolon: 41, Backslash: 42,
  Comma: 43, Slash: 44, KeyN: 45, KeyM: 46, Period: 47, Tab: 48, Space: 49, Backquote: 50, Backspace: 51, Escape: 53,
  NumpadEnter: 76, ArrowLeft: 123, ArrowRight: 124, ArrowDown: 125, ArrowUp: 126 };
const SPRITE_PROPS = [null, 'type', 'backColor', 'bottom', 'castNum', 'constraint', 'cursor', 'foreColor', 'height',
  'immediate', 'ink', 'left', 'lineSize', 'locH', 'locV', 'movieRate', 'movieTime', 'pattern', 'puppet', 'right', 'startTime',
  'stopTime', 'stretch', 'top', 'trails', 'visible', 'volume', 'width', 'blend', 'scriptNum', 'moveableSprite', 'editableText', 'scoreColor'];
const ANIM_PROPS = [null, 'beepOn', 'buttonStyle', 'centerStage', 'checkBoxAccess', 'checkBoxType', 'colorDepth', 'colorQD',
  'exitLock', 'fixStageSize', 'fullColorPermit', 'imageDirect', 'doubleClick', 'key', 'lastClick', 'lastEvent', 'keyCode',
  'lastKey', 'lastRoll', 'timeoutLapsed', 'multiSound', 'pauseState', 'quickTimePresent', 'selEnd', 'selStart',
  'soundEnabled', 'soundLevel', 'stageColor', null, 'switchColorDepth', 'timeoutKeyDown', 'timeoutLength',
  'timeoutMouse', 'timeoutPlay', 'timer'];
const MOVIE_PROPS0 = [null, 'floatPrecision', 'mouseDownScript', 'mouseUpScript', 'keyDownScript', 'keyUpScript', 'timeoutScript'];
const CAST_PROPS = [null, 'name', 'text', 'textStyle', 'textFont', 'textHeight', 'textAlign', 'textSize', 'picture', 'hilite',
  'number', 'size', 'loop', 'duration', 'controller', 'directToStage', 'sound', 'foreColor', 'backColor'];
class Player {
  constructor(canvas, iso, opts = {}) {
    this.canvas = canvas;
    this.view = canvas.getContext('2d');
    this.buf = document.createElement('canvas');
    this.buf.width = 640; this.buf.height = 480;
    this.ctx = this.buf.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    try { this.scaleMode = localStorage.getItem('cok:scale2') || 'sharp'; } catch (_) { this.scaleMode = 'sharp'; }   // sharp pixels by default
    try { this.bigText = localStorage.getItem('cok:bigtext') !== '0'; } catch (_) { this.bigText = true; }          // large text (see fitText)
    this.iso = iso;
    this.opts = opts;
    this.vm = new VM(this);
    installBuiltins(this.vm, this);
    if (typeof installXObjects === 'function') installXObjects(this.vm, this);
    this.movieCache = new Map();
    this.state = 'idle';
    this.mouse = { x: 0, y: 0, down: false };
    this.clickOn = 0; this.lastClickTime = performance.now(); this.lastEventTime = performance.now();
    this.keyChar = ''; this.keyCode = 0; this.mods = { shift: false, alt: false, ctrl: false };
    this.props = { mouseDownScript: '', mouseUpScript: '', keyDownScript: '', keyUpScript: '', timeoutScript: '',
      soundLevel: 7, soundEnabled: 1, exitLock: 0, timeoutLength: 10800, timeoutLapsed: 0, stageColor: 0, floatPrecision: 4 };
    this.timerStart = performance.now();
    this.events = [];
    this.puppets = new Map();     // channel -> sprite state when puppeted
    this.sprites = new Map();     // channel -> current sprite state
    this.pal = macSystemPalette(); this.palId = '-1';
    this.audio = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.audio.createGain();
    this.master.connect(this.audio.destination);
    let vol = 0.35;
    try { const v = parseFloat(localStorage.getItem('cok:volume')); if (!isNaN(v)) vol = v; } catch (_) {}
    this.setVolume(vol);
    this.soundToken = new Map();   // channel -> number of the latest play request (async decoding must not start stale sounds)
    this.cursorCss = 'default'; this.cursorCache = new Map();
    this.chanCursor = new Map();
    this.installOverrides();
    this.soundChannels = new Map();
    this.debugLines = [];
    this.imgCache = new Map();
    this.loopPos = new Map();
    this.bindInput();
  }
  debug(msg) {
    this.debugLines.push(msg);
    if (this.debugLines.length > 30) this.debugLines.shift();
    if (this.opts.onDebug) this.opts.onDebug(this.debugLines);
  }
  resolvePath(name, fromDir) {
    let s = lstr(name).trim().replace(/^@:?/, '').replace(/[\\:]/g, '/').replace(/^\/+/, '');
    s = s.replace(/\.(dir|dxr)$/i, '');
    const tries = [];
    if (s.includes('/')) tries.push(s);
    if (fromDir) tries.push(fromDir + '/' + s);
    tries.push(s);
    for (const t of tries) if (this.iso.has(t + '.DXR')) return t + '.DXR';
    const base = s.split('/').pop().toUpperCase() + '.DXR';
    const hint = this.pathHint && String(this.pathHint).toUpperCase();
    if (hint && hint.endsWith('/' + base.slice(0, -4))) {
      for (const k of this.iso.files.keys()) if (k.toUpperCase().endsWith('/' + hint + '.DXR')) { this.pathHint = null; return k; }
    }
    for (const k of this.iso.files.keys()) if (k.endsWith('/' + base) || k === base) return k;
    return null;
  }
  async loadMovieFile(path) {
    if (this.movieCache.has(path)) return this.movieCache.get(path);
    const mv = this.iso.movie ? await this.iso.movie(path) : new Movie(await this.iso.file(path), path);
    this.prepareMovie(mv);
    this.movieCache.set(path, mv);
    return mv;
  }
  fixGameScripts(mv) {
    const LITERAL_FIXES = { 'I am NichizÖ.': 'I am Nichizô.', ' Do you mean to cut me?': 'Do you mean to cut me?' };
    for (const scr of mv.scriptList) {
      const L = scr.literals || [];
      for (let i = 0; i < L.length; i++) if (typeof L[i] === 'string' && LITERAL_FIXES[L[i]] !== undefined) L[i] = LITERAL_FIXES[L[i]];
    }
    for (const scr of mv.scriptList) {
      const lit = (scr.literals || []).findIndex((l) => typeof l === 'string' && l.toUpperCase() === 'MAYU2-');
      if (lit < 0) continue;
      for (const h of scr.handlers) {
        const c = h.code;
        for (let i = 0; i + 5 < c.length; i++) {
          if (c[i] === 0x44 && c[i + 1] === lit * 6 && c[i + 2] === 0x45 && c[i + 4] === 0x41 && c[i + 5] === 16) { c[i + 5] = 15; h.ops = null; }
        }
      }
    }
    if (/OPENING\/ID_INPUT/i.test(mv.name || '') && typeof decodeHandler === 'function') {
      for (const scr of mv.scriptList) for (const h of scr.handlers || []) {
        const ops = decodeHandler(h);
        const scroll = ops.some((o) => o.op === 'pushint8' && o.arg === 20) && ops.some((o) => o.op === 'pushint8' && o.arg === 4);
        if (!scroll || !Array.isArray(scr.names)) continue;
        for (let i = 1; i + 2 < ops.length; i++) {
          if (ops[i].op === 'pushint8' && ops[i].arg === 5 && ops[i + 1].op === 'pusharglistnoret' && ops[i + 1].arg === 1 &&
              ops[i + 2].op === 'extcall' && String(scr.names[ops[i + 2].arg]).toLowerCase() === 'wait') {
            scr.names = scr.names.slice(); scr.names[ops[i + 2].arg] = 'cokIntroWait'; scr.introScroll = true;
          }
        }
      }
    }
  }
  prepareMovie(mv) {
    mv.frames = mv.score();
    mv.labelMap = mv.labels();
    mv.scriptList = mv.scripts();
    mv.scriptByCast = new Map();
    mv.movieScripts = [];
    mv.factories = new Map();
    this.fixGameScripts(mv);
    for (const s of mv.scriptList) {
      s.movie = mv;
      mv.scriptByCast.set(s.cast, s);
      if (s.flags & 0x10 || s.factoryName) {
        const fac = { script: s, methods: new Map() };
        for (const h of s.handlers) fac.methods.set(h.name.toLowerCase(), h);
        mv.factories.set((s.factoryName || '').toLowerCase(), fac);
        s.isFactory = true;
      } else if (s.flags & 0x2) mv.movieScripts.push(s);
    }
    for (const s of mv.scriptList) for (const h of s.handlers) h.lname = h.name.toLowerCase();
  }
  async goMovie(name, frame) {
    const fromDir = this.movie ? this.movie.name.split('/').slice(0, -1).join('/') : '';
    const path = this.resolvePath(name, fromDir);
    if (!path) { this.debug('Не найден фильм ' + lstr(name)); return; }
    this.state = 'loading';
    this.chanCursor.clear();
    if (this.movie && /^CK_DATA\//i.test(this.movie.name) && !/^CK_DATA\/(OPENING|FINDFLDR)\//i.test(this.movie.name)) this.lastSceneState = this.subtitleForSave();
    this.stoppingMovie = true;     // mstop wipes the subtitle; that wipe is not the scene's own line
    try {
      if (this.movie) this.dispatchMovieEvent('stopMovie');
      await this.drainVM();
    } finally { this.stoppingMovie = false; }
    const mv = await this.loadMovieFile(path);
    const dir = path.split('/').slice(0, -1).join('/');
    const sharedPath = (dir ? dir + '/' : '') + 'SHARED.DXR';
    this.shared = (path.toUpperCase() !== sharedPath && this.iso.has(sharedPath)) ? await this.loadMovieFile(sharedPath) : null;
    this.movie = mv;
    this.props.stageColor = mv.stageColor;
    this.puppets.clear();
    this.sprites.clear();
    this.imgCache.clear();
    this.paused = false;          // a new movie always starts playing
    this.setPalette(mv.defaultPalette || -1);   // each movie starts with its own palette, not the last movie's
    this.frameIndex = this.frameNumber(frame) - 1;
    if (this.frameIndex < 0 || this.frameIndex >= mv.frames.length) this.frameIndex = 0;
    if (this.opts.onMovie) this.opts.onMovie(path);
    this.loadFrameSprites();
    this.setCursor(0);
    this.dispatchMovieEvent('startMovie');
    await this.drainVM();
    this.restoreSubtitle(path);
    this.enterFrame();
  }
  restoreSubtitle(path) {
    const s = this.pendingSubtitle;
    if (!s) return;
    if (s.movie !== path) {
      if (!/^CK_DATA\/(OPENING|FINDFLDR)\//i.test(path)) this.pendingSubtitle = null;   // went somewhere else
      return;
    }
    this.pendingSubtitle = null;
    for (const ic of s.icons || []) {
      const want = this.memberByName(ic.name);
      if (!want) continue;
      const base = ic.name.replace(/OK(-E)?$/i, '').toLowerCase();
      const sp = this.sprites.get(ic.ch);
      const cur = sp && this.member(sp.cast);
      if (!cur || lstr(cur.m.name).toLowerCase() !== base + 'off') continue;
      this.puppets.set(ic.ch, true);
      this.setSpriteProp(ic.ch, 'castNum', want);
    }
    const pd = this.vm.globals.get('myparadata');
    const on = pd instanceof Instance ? toNum(pd.props.get('__array_22')) : 1;
    if (on && (lstr(s.e).trim() || lstr(s.j).replace(/[\s　Å@]/g, ''))) {
      this.setFieldText('Jimaku', s.j);
      this.setFieldText('JimakuE', s.e);
      this.subtitle = { movie: s.movie, j: s.j, e: s.e };
    }
    this.needRender = true;
  }
  subtitleForSave() {
    if (!this.movie) return null;
    const out = { movie: this.movie.name, j: '', e: '', icons: [] };
    const s = this.subtitle;
    if (s && s.movie === this.movie.name && (lstr(s.e).trim() || lstr(s.j).replace(/[\s　Å@]/g, ''))) { out.j = s.j; out.e = s.e; }
    for (const sp of this.sprites.values()) {
      const r = sp.visible && sp.cast && this.member(sp.cast);
      const name = r ? lstr(r.m.name) : '';
      if (/^[a-z]+OK(-E)?$/i.test(name) && this.puppets.has(sp.ch)) out.icons.push({ ch: sp.ch, name });
    }
    return out.e || out.j || out.icons.length ? out : null;
  }
  async boot(exeName = 'PLAY_E.EXE') {
    try {
      if (this.iso.file && this.iso.has('CKFONT.FON')) this.font = BitmapFont.parseFon('CKFont', await this.iso.file('CKFONT.FON'));
      if (this.font && typeof CKFONT_CYR !== 'undefined') this.font.addGlyphs(CKFONT_CYR);    // Russian letters in the font's style
    }
    catch (e) { console.warn('CKFONT.FON', e); }
    let mv;
    if (this.iso.movie) mv = await this.iso.movie(exeName);
    else {
    const bytes = await this.iso.file(exeName);
    let at = -1;
    for (let i = 0; i + 12 < bytes.length; i++) {
      if (bytes[i] === 0x58 && bytes[i + 1] === 0x46 && bytes[i + 2] === 0x49 && bytes[i + 3] === 0x52 &&
          bytes[i + 8] === 0x33 && bytes[i + 9] === 0x39 && bytes[i + 10] === 0x56 && bytes[i + 11] === 0x4d) { at = i; break; }
    }
    if (at < 0) throw new Error('在 ' + exeName + ' 中找不到开场场景');
    mv = new Movie(bytes.subarray(at), exeName, at);
    }
    this.prepareMovie(mv);
    this.movieCache.set(exeName, mv);
    this.movie = mv;
    this.shared = null;
    this.frameIndex = 0;
    this.dispatchMovieEvent('startMovie');
    await this.drainVM();
    this.enterFrame();
    this.start();
  }
  drainVM() {
    return new Promise((resolve) => {
      const step = () => { if (this.vm.run(50000)) resolve(); else setTimeout(step, 8); };
      step();
    });
  }
  currentFrameNumber() {
    const g = this.pendingGo;
    if (g && (g.movie === undefined || g.movie === null) && g.frame !== undefined) return this.frameNumber(g.frame);
    return this.frameIndex + 1;
  }
  frameNumber(f) {
    if (f === undefined || f === null) return 1;
    if (typeof f === 'number') return f;
    const k = lstr(f).toLowerCase();
    if (this.movie && this.movie.labelMap[k] !== undefined) return this.movie.labelMap[k];
    const n = parseInt(k, 10);
    return isNaN(n) ? 1 : n;
  }
  get frame() { return this.movie ? this.movie.frames[this.frameIndex] : null; }
  member(ref) {
    if (ref === undefined || ref === null) return null;
    let num = ref;
    if (typeof ref === 'string') num = this.memberByName(ref);
    if (typeof num !== 'number' || num <= 0) return null;
    const m = this.movie && this.movie.member(num);
    if (m && m.type !== 'none') return { m, mv: this.movie };
    const s = this.shared && this.shared.member(num);
    if (s && s.type !== 'none') return { m: s, mv: this.shared };
    return null;
  }
  memberByName(name) {
    const k = lstr(name).toLowerCase();
    for (const mv of [this.movie, this.shared]) {
      if (!mv) continue;
      if (!mv.nameIndex) {
        mv.nameIndex = new Map();
        for (const num of [...mv.members.keys()].sort((a, b) => a - b)) { const m = mv.member(num); if (m && m.name && !mv.nameIndex.has(m.name.toLowerCase())) mv.nameIndex.set(m.name.toLowerCase(), num); }
      }
      if (mv.nameIndex.has(k)) return mv.nameIndex.get(k);
    }
    return 0;
  }
  scriptForCast(num) {
    for (const mv of [this.movie, this.shared]) if (mv && mv.scriptByCast.has(num)) return mv.scriptByCast.get(num);
    return null;
  }
  factory(lname) {
    for (const mv of [this.movie, this.shared]) if (mv && mv.factories.has(lname)) return mv.factories.get(lname);
    return null;
  }
  findMovieHandler(lname) {
    for (const mv of [this.movie, this.shared]) {
      if (!mv) continue;
      for (const s of mv.movieScripts) for (const h of s.handlers) if (h.lname === lname) return { script: s, handler: h };
    }
    return null;
  }
  handlerIn(script, lname, role) {
    if (!script) return null;
    const named = script.handlers.find((h) => !h.unnamed && h.lname === lname);
    if (named) return named;
    const body = script.handlers.find((h) => h.unnamed);
    if (body && ((role === 'sprite' && lname === 'mouseup') || (role === 'frame' && lname === 'exitframe'))) return body;
    return null;
  }
  dispatchMovieEvent(ev) {
    const h = this.findMovieHandler(ev.toLowerCase());
    if (h) this.vm.call(h.script, h.handler, []);
  }
  dispatchEvent(ev, channel) {
    const lname = ev.toLowerCase();
    const sp = channel ? this.spriteState(channel) : null;
    const chain = [];
    if (sp && sp.spriteScript) chain.push([this.scriptForCast(sp.spriteScript), 'sprite']);
    if (sp && sp.cast) { const cs = this.castScript(sp.cast); if (cs) chain.push([cs, 'sprite']); }
    if (this.frame && this.frame.script) chain.push([this.scriptForCast(this.frame.script), 'framechain']);
    for (const [s, role] of chain) {
      const h = this.handlerIn(s, lname, role);
      if (h) { this.vm.call(s, h, []); return true; }
    }
    const mh = this.findMovieHandler(lname);
    if (mh) { this.vm.call(mh.script, mh.handler, []); return true; }
    return false;
  }
  castScript(num) {
    const r = this.member(num);
    if (!r) return null;
    const s = r.mv.scriptByCast.get(num);
    return s && !(s.flags & 0x604) && !(s.flags & 0x2) ? s : null;
  }
  runPrimary(prop) {
    const code = lstr(this.props[prop]).trim();
    if (!code || code.toLowerCase() === 'nothing') return false;
    this.doString(code);
    return false;
  }
  doString(code) {
    const t = lstr(code).trim();
    if (!t || t.toLowerCase() === 'nothing') return;
    try {
      const c = compileDoString(t);
      this.vm.call(c.script, c.handler, []);
    } catch (e) { this.vm.warn('do: ' + t.slice(0, 60) + ' — ' + e.message); }
  }
  bindInput() {
    const c = this.canvas;
    const pos = (e) => { const r = c.getBoundingClientRect(); return { x: Math.floor((e.clientX - r.left) * 640 / r.width), y: Math.floor((e.clientY - r.top) * 480 / r.height) }; };
    const release = (e) => {
      if (!this.mouse.down) return;
      if (e && e.clientX !== undefined) Object.assign(this.mouse, pos(e));
      this.mouse.down = false;
      this.mouse.lastUp = { t: performance.now(), held: performance.now() - (this.mouse.downAt || 0) };   // introWait
      this.events.push({ type: 'mouseUp', x: this.mouse.x, y: this.mouse.y });
    };
    c.addEventListener('mousemove', (e) => {
      Object.assign(this.mouse, pos(e)); this.updateCursor();
      if (this.mouse.down && !(e.buttons & 1)) release(e);
    });
    c.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();                  // no text selection or image drag starting from the stage
      if (this.audio.state === 'suspended') this.audio.resume();
      Object.assign(this.mouse, pos(e)); this.mouse.down = true; this.mouse.downAt = performance.now();
      this.events.push({ type: 'mouseDown', x: this.mouse.x, y: this.mouse.y });
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) release(e); });
    window.addEventListener('blur', () => release(null));
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(null); });
    c.addEventListener('dragstart', (e) => e.preventDefault());
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      this.mods = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
      if (this.introActive() && (e.key === ' ' || e.key === 'Enter') && !this.mods.ctrl && !this.mods.alt) {
        e.preventDefault();
        if (!e.repeat) this.intro.adv++;
        return;
      }
      if (this.mods.ctrl && (e.code === 'KeyS' || e.code === 'KeyQ')) {
        e.preventDefault();
        this.keyChar = e.code === 'KeyS' ? 'S' : 'Q'; this.keyCode = MAC_KEYCODES[e.code];
        this.saveKey();
        return;
      }
      if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Escape') {
        this.keyChar = e.key === 'Enter' ? '\r' : e.key === 'Backspace' ? '\b' : e.key === 'Escape' ? '\x1b' : e.key;
        this.keyCode = MAC_KEYCODES[e.code] ?? e.keyCode;
        this.events.push({ type: 'keyDown' });
      }
    });
    window.addEventListener('keyup', (e) => {
      this.mods = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
      if (e.target && e.target.tagName === 'INPUT') return;
      if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace') this.events.push({ type: 'keyUp' });
    });
  }
  processEvent(e) {
    this.lastEventTime = performance.now();
    if (e.type === 'mouseDown') {
      this.waitClick = false;
      const nowT = performance.now();
      this.doubleClick = nowT - (this.lastDownTime || 0) < 450 && Math.abs(e.x - (this.lastDownX || -99)) < 6 && Math.abs(e.y - (this.lastDownY || -99)) < 6;
      this.lastDownTime = nowT; this.lastDownX = e.x; this.lastDownY = e.y;
      this.clickOn = this.mouseSpriteAt(e.x, e.y);
      { const csp = this.clickOn && this.sprites.get(this.clickOn); this.clickCast = csp ? csp.cast : 0; }
      this.lastClickTime = performance.now();
      this.editField(this.clickOn);              // the field gets the caret; its scripts still get the click
      this.runPrimary('mouseDownScript');
      this.dispatchEvent('mouseDown', this.clickOn);
    } else if (e.type === 'mouseUp') {
      if (this.cancelClick) { this.cancelClick = false; this.clickOn = 0; return; }
      if (this.keyFromSubmit) { this.keyFromSubmit = false; if (this.keyCode === 36 || this.keyCode === 76) this.keyCode = 0; }
      if (this.clickCast) {
        const now = this.clickOn && this.sprites.get(this.clickOn);
        if (!now || now.cast !== this.clickCast) {
          const alt = [...this.sprites.values()].find((q) => q.cast === this.clickCast && q.visible && this.hitSprite(q, e.x, e.y));
          this.clickOn = alt ? alt.ch : this.mouseSpriteAt(e.x, e.y);   // else whatever is under the pointer now
        }
      }
      this.runPrimary('mouseUpScript');
      this.dispatchEvent('mouseUp', this.clickOn);
      this.referenceFallback(this.clickOn);
    } else if (e.type === 'submitCtrl') {
      this.mods = Object.assign({}, this.mods, { ctrl: true });
      this.runPrimary('mouseUpScript');
      this.vm.run(200000);                 // CheckQuit reads "the commandDown" right away
      this.mods = Object.assign({}, this.mods, { ctrl: false });
    } else if (e.type === 'submit') {
      this.keyFromSubmit = true;
      this.runPrimary('mouseUpScript');
    } else if (e.type === 'keyUp') {
      this.runPrimary('keyUpScript');
      this.dispatchEvent('keyUp', 0);
    } else if (e.type === 'keyDown') {
      this.keyFromSubmit = false;
      this.waitClick = false;
      this.runPrimary('keyDownScript');
      this.dispatchEvent('keyDown', 0);
    }
  }
  start() {
    this.running = true;
    const loop = () => { if (!this.running) return; const n = this.skip ? 60 : 1; for (let i = 0; i < n && this.running; i++) this.tick(performance.now()); setTimeout(loop, 8); };
    setTimeout(loop, 0);
  }
  tick(now) {
    if (this.state === 'loading' || !this.movie) return;
    if (this.trans) {
      if (this.skip) { this.trans = null; this.needRender = true; return; }
      const done = stepTransition(this.trans, now);
      if (done) { this.trans = null; this.needRender = true; this.nextFrameTime = now + 1000 / (this.fps || 15); }
      this.present();
      return;
    }
    if (this.vm.running) {
      this.vm.run(100000);
      if (this.needRender) this.render();
      if (this.vm.running) return;
    }
    if (this.pendingGo) { const g = this.pendingGo; this.pendingGo = null; this.applyGo(g); return; }
    if (this.events.length) { this.processEvent(this.events.shift()); return; }
    if (this.state === 'wait') {
      if (this.skip) {
        if (this.waitClick || this.paused || performance.now() - this.skip.t > 4000 || this.skip.frames > 600) this.endSkip();
        else { this.nextFrameTime = 0; this.waitSound = 0; }
      }
      if (this.waitSound) { const e = this.soundChannels.get(this.waitSound); if (!e || !e.playing || (e.loop && this.audio.currentTime - e.started >= e.duration - 0.02)) this.waitSound = 0; }
      if (now >= this.nextFrameTime && !this.paused && !this.waitClick && !this.waitSound) {
        this.state = 'exit';
        if (this.frame && this.frame.script) {
          const s = this.scriptForCast(this.frame.script);
          const h = this.handlerIn(s, 'exitframe', 'frame');
          if (h) { this.vm.call(s, h, []); return; }
        }
        this.dispatchMovieEvent('exitFrame');
        return;
      }
      this.dispatchMovieEvent('idle');
      this.render();
      return;
    }
    if (this.state === 'exit') {
      if (this.pendingGo) { this.state = 'next'; return; }
      if (this.paused) { this.state = 'wait'; return; }     // 'pause' in exitFrame keeps the playhead here
      this.state = 'next';
      this.frameIndex = this.frameIndex + 1 < this.movie.frames.length ? this.frameIndex + 1 : this.frameIndex;
      this.enterFrame();
    }
  }
  enterFrame() {
    const f = this.frame;
    if (!f) return;
    if (this.skip) {
      const sk = this.skip;
      if (sk.movie !== this.movie || this.frameIndex <= sk.last) this.endSkip();
      else { sk.last = this.frameIndex; sk.frames++; sk.held = []; }
    }
    let delay = 0;
    this.waitClick = false; this.waitSound = 0;
    if (f.tempo > 0 && f.tempo <= 120) this.fps = f.tempo;
    else if (f.tempo === 128) this.waitClick = true;
    else if (f.tempo === 135 || f.tempo === 134) this.waitSound = f.tempo === 135 ? 1 : 2;
    else if (f.tempo > 150) delay = (256 - f.tempo) * 1000;
    if (!this.fps) this.fps = 15;
    if (f.palette) this.setPalette(f.palette);
    this.loadFrameSprites();
    this.advanceFilmLoops();
    [f.sound1, f.sound2].forEach((id, i) => {
      const ch = i + 1;
      if (id && (i ? f.soundType2 : f.soundType1) !== 0x16) this.playMemberSound(ch, id, false, true);
      else {
        const e = this.soundChannels.get(ch);
        if (e && e.fromScore) { if (e.loop || e.stopOnExit) this.stopSound(ch); else e.leftScore = true; }
      }
    });
    const pt = this.puppetTrans, tType = f.transType || (pt && pt.type);
    let from = null;
    if (tType) { from = document.createElement('canvas'); from.width = 640; from.height = 480; from.getContext('2d').drawImage(this.buf, 0, 0); }
    this.render();
    if (from) {
      const quarters = f.transType ? (f.transFlags & 0x7f) : pt.dur, chunk = f.transType ? f.transChunk : pt.chunk;
      try { this.trans = startTransition(from, this.buf, tType, quarters, chunk); this.present(); } catch (e) { this.trans = null; }
      this.puppetTrans = null;
    }
    this.state = 'wait';
    this.nextFrameTime = performance.now() + (delay || 1000 / this.fps);
    this.dispatchMovieEvent('enterFrame');
  }
  setPalette(id) {
    let pal = null, key = String(id);
    if (id < 0) pal = builtinPalette(id);
    else {
      const r = this.member(id);
      if (r && r.mv.palette) { pal = r.mv.palette(id); key = r.mv.name + ':' + id; }
    }
    if (!pal || key === this.palId) return;
    this.pal = pal; this.palId = key; this.needRender = true;
  }
  loadFrameSprites() {
    const f = this.frame;
    const seen = new Set();
    for (const sp of f.sprites) {
      seen.add(sp.ch);
      if (this.puppets.has(sp.ch)) {
        const cur = this.sprites.get(sp.ch);
        if (cur && !cur.scriptSet) cur.spriteScript = sp.spriteScript;
        continue;
      }
      this.sprites.set(sp.ch, Object.assign({}, sp, { visible: 1 }));
    }
    for (const ch of [...this.sprites.keys()]) {
      if (seen.has(ch)) continue;
      if (!this.puppets.has(ch)) { this.sprites.delete(ch); continue; }
      const cur = this.sprites.get(ch);
      if (cur && !cur.scriptSet) cur.spriteScript = 0;
    }
  }
  chNum(v) {
    const n = toNum(v);
    if (typeof n === 'number' && n >= 1 && n <= 48) return Math.trunc(n);
    if (v !== undefined && v !== null && v !== '') this.vm.warn('номер спрайта не число: ' + lstr(v));   // VOID / empty: ignored, as in Director
    return null;
  }
  spriteState(ch) {
    ch = this.chNum(ch);
    if (ch === null) return { ch: -1, type: 0, cast: 0, x: 0, y: 0, w: 0, h: 0, ink: 0, fore: 255, back: 0, visible: 0, spriteScript: 0 };
    if (!this.sprites.has(ch)) this.sprites.set(ch, { ch, type: 0, cast: 0, x: 0, y: 0, w: 0, h: 0, ink: 0, fore: 255, back: 0, visible: 1, spriteScript: 0 });
    return this.sprites.get(ch);
  }
  goTo(target, movie) {
    this.pendingGo = { frame: target, movie };
    this.paused = false;
    if (this.vm.running) return;
  }
  applyGo(g) {
    if (g.movie !== undefined && g.movie !== null) { this.goMovie(g.movie, g.frame); return; }
    if (typeof g.frame === 'string' && isNaN(parseInt(g.frame, 10)) && this.movie.labelMap[g.frame.toLowerCase()] === undefined) {
      this.vm.warn('нет метки ' + g.frame + ' в ' + this.movie.name.split('/').pop());
      return;
    }
    this.frameIndex = Math.max(0, Math.min(this.movie.frames.length - 1, this.frameNumber(g.frame) - 1));
    this.enterFrame();
  }
  render() {
    this.needRender = false;
    const ctx = this.ctx;
    ctx.fillStyle = 'rgb(' + this.pal[this.props.stageColor || 0].join(',') + ')';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const chans = [...this.sprites.keys()].sort((a, b) => a - b);
    this.capListSizes(chans);
    const late = [];
    for (const ch of chans) {
      const sp = this.sprites.get(ch);
      if (!sp.visible || (!sp.cast && sp.type !== 2 && !sp.shapeCast)) continue;
      const r = sp.type === 7 ? this.member(sp.cast) : null;
      if (r && r.m.type === 'text' && !this.isEditable(sp, r.m)) { this.drawSprite(sp); continue; }
      if (r && r.m.type === 'text') { late.push(sp); continue; }
      this.drawSprite(sp);
    }
    for (const sp of late) this.drawSprite(sp);
    this.syncEditors();
    this.present();
    if (this.opts.onRender) this.opts.onRender();
  }
  present() {
    const c = this.canvas, dpr = window.devicePixelRatio || 1;
    const src = this.trans ? this.trans.out : this.buf;
    if (this.scaleMode === 'sharp') {
      const area = this.stageArea();   // the window minus the bar, safe areas and the other half of a foldable
      const fit = Math.min(area.w * dpr / 640, area.h * dpr / 480);
      const k = Math.max(1, Math.floor(fit + 1e-6));
      if (fit >= 1 && !(area.fill && k / fit < 0.9)) {
        const cssW = 640 * k / dpr + 'px';
        if (c.style.width !== cssW) { c.style.width = cssW; c.style.maxWidth = 'none'; c.style.maxHeight = 'none'; }
        if (c.width !== 640 * k || c.height !== 480 * k) { c.width = 640 * k; c.height = 480 * k; }
        const v = this.view;
        v.save(); v.imageSmoothingEnabled = false; v.filter = 'none';
        v.drawImage(src, 0, 0, c.width, c.height);
        v.restore();
        c.style.imageRendering = 'pixelated';
        return;
      }
    }
    if (c.style.width) { c.style.width = ''; c.style.maxWidth = ''; c.style.maxHeight = ''; }
    const r = { width: c.offsetWidth || c.getBoundingClientRect().width, height: c.offsetHeight || c.getBoundingClientRect().height };
    const w = Math.max(640, Math.round(r.width * dpr)), h = Math.max(480, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const v = this.view;
    v.save();
    v.imageSmoothingQuality = 'high';
    v.imageSmoothingEnabled = this.scaleMode !== 'sharp';
    v.filter = this.scaleMode === 'smooth' ? 'blur(' + (0.38 * w / 640).toFixed(2) + 'px)' : 'none';
    v.drawImage(src, 0, 0, w, h);
    v.restore();
    c.style.imageRendering = this.scaleMode === 'sharp' ? 'pixelated' : 'auto';
  }
  cursorCssFor(spec) {
    if (spec === undefined || spec === null) return null;
    const isList = Array.isArray(spec);
    const list = isList ? spec.map(toNum) : [toNum(spec)];
    const key = (this.movie ? this.movie.name : '') + (isList ? 'L' : 'N') + list.join(',');
    if (this.cursorCache.has(key)) return this.cursorCache.get(key);
    let css = null;
    const c = list[0];
    const own = (pair, fallback) => { const v = this.member(pair[0]) && this.member(pair[0]).m.type === 'bitmap' ? this.cursorCssFor(pair) : null; return v && v !== 'default' ? v : fallback; };
    if (!isList && (c === 0 || c === -1)) css = own([1001, 1002], 'default');
    else if (!isList && c === 4) css = own([1015, 1016], 'wait');
    else if (!isList && c === 200) css = 'none';
    else if (!isList && c === 1) css = 'text';
    else if (!isList && (c === 2 || c === 3)) css = 'crosshair';
    else if (!isList && c >= 128 && c < 1000 && !(this.member(c) && this.member(c).m.type === 'bitmap')) css = c === 129 ? 'help' : 'pointer';
    else {
      const img = this.member(c), mask = list[1] ? this.member(list[1]) : null;
      if (img && img.m.type === 'bitmap') {
        const pi = img.mv.bitmapPixels(img.m), pm = mask && mask.m.type === 'bitmap' ? mask.mv.bitmapPixels(mask.m) : null;
        const bit = (px, depth, x, y) => depth === 1 ? (px.raw[y * px.pitch + (x >> 3)] & (0x80 >> (x & 7))) !== 0 : px.raw[y * px.pitch + x] !== 0;
        const S = 2, cv = document.createElement('canvas');     // twice the size, like the enlarged game picture
        cv.width = pi.w * S; cv.height = pi.h * S;
        const g = cv.getContext('2d');
        for (let y = 0; y < pi.h; y++) for (let x = 0; x < pi.w; x++) {
          const on = bit(pi, img.m.depth, x, y);
          const opaque = pm ? (x < pm.w && y < pm.h && bit(pm, mask.m.depth, x, y)) : on;
          if (!opaque && !on) continue;
          g.fillStyle = on ? '#000' : '#fff';
          g.fillRect(x * S, y * S, S, S);
        }
        const hx = Math.max(0, Math.min(pi.w - 1, img.m.regX || 0)) * S, hy = Math.max(0, Math.min(pi.h - 1, img.m.regY || 0)) * S;
        css = 'url(' + cv.toDataURL() + ') ' + hx + ' ' + hy + ', default';
      } else css = 'default';
    }
    this.cursorCache.set(key, css);
    return css;
  }
  setCursor(spec) {
    if (toNum(spec) === 200) spec = 0;
    const n0 = toNum(Array.isArray(spec) ? spec[0] : spec);
    if (Player.isDirCursor(n0)) { this.cursorCss = (this.dirCursorCss && this.dirCursorCss[Player.dirKey(n0)]) || 'default'; this.updateCursor(); return; }
    this.cursorCss = this.cursorCssFor(spec) || 'default'; this.updateCursor();
  }
  updateCursor() {
    let css = this.cursorCss;
    const ch = this.spriteAt(this.mouse.x, this.mouse.y);
    const sp = ch && this.sprites.get(ch);
    const cc = sp && (this.chanCursor.has(sp.ch) ? this.chanCursor.get(sp.ch) : sp.cursor);
    const dirCursor = Array.isArray(cc) && Player.isDirCursor(toNum(cc[0]));
    if (cc && !dirCursor) css = this.cursorCssFor(cc) || css;
    else if (dirCursor && this.dirCursorCss) css = this.dirCursorCss[Player.dirKey(toNum(cc[0]))] || css;     // the option (ui_qol.js)
    if (this.canvas.style.cursor !== css) this.canvas.style.cursor = css;
  }
  installOverrides() {
    const norm = (t) => lstr(t).toLowerCase().normalize('NFKC').replace(/[\u3002\uff0e\u3001\uff01\uff1f]/g, ' ')
      .replace(/[.,!?;:"'`´’“”()\[\]\-]/g, ' ').replace(/\s+/g, ' ').trim();
    const lev = (a, b) => {
      if (Math.abs(a.length - b.length) > 1) return 2;
      const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
      for (let j = 1; j <= b.length; j++) d[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      return d[a.length][b.length];
    };
    const matches = (typed, list) => {
      if (!typed) return false;
      for (const item of lstr(list).split(',')) {
        const ph = norm(item);
        if (!ph) continue;
        if (ph === typed || ph.startsWith(typed + ' ') || typed.startsWith(ph + ' ')) return true;
        if (typed.length >= 2 && ph.startsWith(typed)) return true;              // what the original accepted
        if (ph.length >= 4 && lev(ph, typed) <= 1) return true;                   // one typo
      }
      return false;
    };
    const FOOL = 'あほんだら,ばか,うんこ,しっこ,しね,死ね,うるさい,うるせえ,fool,simpleton,stupid person,kill,Shut up!,Get out of my hair!';
    const score = (typed, list) => {
      const t = typed.replace(/ё/g, 'е');
      if (!t) return 0;
      let best = 0;
      for (const item of lstr(list).split(',')) {
        const ph = norm(item).replace(/ё/g, 'е');
        if (!ph) continue;
        if (ph === t || KyotoZh.normalize(ph) === KyotoZh.normalize(t)) return 4;
        if (/[一-鿿]/.test(ph+t)) continue;
        if (ph.length >= 4 && lev(ph, t) <= 1) best = Math.max(best, 3);
        else if (ph.startsWith(t + ' ') || t.startsWith(ph + ' ')) best = Math.max(best, 2);
        else if (t.length >= 2 && ph.startsWith(t)) best = Math.max(best, 1);
      }
      return best;
    };
    this.observers = {
      putjimaku: (a) => {
        if (!this.stoppingMovie && this.movie) this.subtitle = { movie: this.movie.name, j: lstr(a[0]), e: lstr(a[1]) };
        if (this.skip) { const t = (lstr(a[0]) + '|' + lstr(a[1])).replace(/[\s　]|Å@/g, ''); if (t !== '|' && t !== this.skip.from) this.endSkip(); }
      },
    };
    this.overrides = {
      cokintrowait: (a) => this.introWait(a),     // the intro text scroll (fixGameScripts)
      checkkaiwa: (a) => {
        if (this.keyCode !== 36 && this.keyCode !== 76) return undefined;     // only after Return / Enter
        const typed = norm(this.fieldText('KaiwaWindow'));
        const done = (r) => { this.props.mouseUpScript = ' CheckQuit\r'; this.setFieldText('KaiwaWindow', ''); this.keyCode = 0; return r; };
        const ys = score(typed, a[0]), ns = score(typed, a[1]);     // ru answers (translation session)
        if (ys && ys >= ns) return done('YES');
        if (ns) return done('NO');
        if (matches(typed, FOOL + (typeof COK2 !== 'undefined' && COK2.ruFool ? ',' + COK2.ruFool : ''))) {
          const pd = this.vm.globals.get('myparadata');
          if (pd instanceof Instance) { pd.props.set('__array_2', (toNum(pd.props.get('__array_2')) || 0) + 1); this.needRender = true; }
        }
        return done('error');
      },
    };
  }
  referenceFallback(ch) {
    const top = this.spriteAt(this.mouse.x, this.mouse.y);
    const sp = top ? this.sprites.get(top) : null;
    if (!sp || sp.spriteScript || (ch && ch !== top && this.sprites.get(ch) && ch > top) || !this.movie || this.state === 'loading') return;
    const r = this.member(sp.cast);
    const name = r && lstr(r.m.name).toLowerCase();
    if (name !== 'find' && name !== 'finde') return;
    if (/nothing/i.test(lstr(this.props.mouseUpScript))) return;
    if (!this.findMovieHandler('playfind')) return;
    this.doString('playfind "", ""');
  }
  submitField(m) {
    if (m) m.liveText = lstr(m.liveText !== undefined ? m.liveText : m.text).replace(/[\r\n]+/g, ' ').trim();
    this.keyChar = '\r'; this.keyCode = 36;
    this.events.push({ type: 'keyDown' }, { type: 'submit' });
  }
  uiText(key, fallback) { return typeof UiText !== 'undefined' && UiText.t ? UiText.t(key) : fallback; }
  saveKey(letter) {
    if (letter) this.keyChar = letter;
    if (this.movie && /\/OPENING\/(ID_INPUT|OPENING1|OPENING2)\.DXR$/i.test(this.movie.name)) { this.debug(this.uiText('nosave', 'Здесь сохранить нельзя: только в игре')); return false; }
    if (/checkkaiwa/i.test(lstr(this.props.mouseUpScript))) {
      const fs = this.frame && this.frame.script ? this.scriptForCast(this.frame.script) : null;
      const asks = !!(fs && (fs.literals || []).some((l) => typeof l === 'string' && /checkKaiwa/i.test(l)));
      if (!asks) this.props.mouseUpScript = ' CheckQuit\r';
    }
    if (!/checkquit/i.test(lstr(this.props.mouseUpScript))) { this.debug(this.uiText('nosave', 'Здесь сохранить нельзя: только в игре, не в меню и не в диалоге')); return false; }
    this.mods = Object.assign({}, this.mods, { ctrl: true });
    this.events.push({ type: 'submitCtrl' });
    return true;
  }
  skipLine() {
    if (!this.movie || this.state === 'loading' || this.skip) return false;
    for (const [ch, e] of [...this.soundChannels]) if (!e.loop) this.cancelSound(ch);
    const cur = this.subtitle ? (lstr(this.subtitle.j) + '|' + lstr(this.subtitle.e)).replace(/[\s　]|Å@/g, '') : '';
    this.skip = { movie: this.movie, last: this.frameIndex, frames: 0, t: performance.now(), held: [], from: cur };
    this.waitSound = 0; this.nextFrameTime = 0;
    return true;
  }
  endSkip() {
    const sk = this.skip;
    if (!sk) return;
    this.skip = null;
    for (const [ch, buf, tag] of sk.held || []) this.playBuffer(ch, buf, tag, false);
    this.needRender = true;
    this.nextFrameTime = performance.now() + 1000 / (this.fps || 15);
  }
  mouseLine() {
    const chans = [...this.sprites.keys()].sort((a, b) => b - a);
    for (const ch of chans) {
      const sp = this.sprites.get(ch);
      const r = sp && sp.visible && this.member(sp.cast);
      if (!r || r.m.type !== 'text') continue;
      const rc = this.spriteRect(sp), ts = this.textSpec(r.m), fp = r.m.fieldProps || {};
      const h = Math.max(rc.h, ts.rect ? ts.rect.bottom - ts.rect.top : 0);
      if (this.mouse.x < rc.l || this.mouse.x >= rc.l + rc.w || this.mouse.y < rc.t || this.mouse.y >= rc.t + h) continue;
      const runs = r.m.runs && r.m.runs.length ? r.m.runs : [{ size: 12 }];
      const size = toNum(fp.textSize) || runs[0].size || 12;
      const ck = this.useGameFont(r.m.liveText !== undefined ? r.m.liveText : r.m.text);
      const lh = (ck && r.m._fit && r.m._fit.lh) || toNum(fp.textHeight) || ts.textHeight || (ck ? this.font.size(size).height : (runs[0].height || size + 2));
      const pad = (ts.border || 0) + (ts.gutter || 1);
      return Math.max(1, Math.floor((this.mouse.y - rc.t - pad) / lh) + 1);
    }
    return -1;
  }
  canSkipIntro() {
    if (!this.movie || this.state === 'loading') return false;
    const name = this.movie.name.split('/').pop().toUpperCase().replace('.DXR', ''), f = this.frameIndex + 1;
    if (name === 'ID_INPUT') return f >= 22 && f <= 35;
    if (name === 'OPENING1') return true;
    if (name === 'OPENING2') return f < (this.movie.labelMap.e || 296) && f < (this.movie.labelMap.j || 290);
    return false;
  }
  introActive() { return !!(this.intro && this.intro.live && performance.now() - this.intro.last < 400 && this.movie === this.intro.mv); }
  introWait(a) {
    const now = performance.now(), I = this.intro || (this.intro = { adv: 0 });
    const sleep = (ms) => { I.until = now + ms; throw { suspend: new Promise((res) => setTimeout(res, ms)) }; };
    if (I.until) {
      if (now + 2 >= I.until) { I.until = 0; return 0; }     // the resumed call: the wait is over
      sleep(I.until - now);
    }
    const ticks = toNum(a[0]) || 0;
    const sp = this.sprites.get(1);
    if (ticks > 30 || !sp) { I.live = false; sleep(ticks * 1000 / 60); }
    const SLOW = 16, FAST = 260, PAGE_TOP = 54, PAGE_BOTTOM = 470, PAUSE = 8000;
    const top = () => this.spriteRect(sp).t;
    if (I.mv !== this.movie || I.cast !== sp.cast || now - I.last > 1500) {
      Object.assign(I, { mv: this.movie, cast: sp.cast, y: top() + 4, mode: 'slow', seenUp: (this.mouse.lastUp || {}).t || 0,
        adv: 0, pages: 0, bands: this.introBands(sp), last: now });
    }
    I.live = true;
    for (let i = this.events.length - 1; i >= 0; i--) if (/^(mouse|key)/.test(this.events[i].type)) this.events.splice(i, 1);
    const dt = Math.min(100, now - I.last) / 1000; I.last = now;
    const up = this.mouse.lastUp;
    if (up && up.t > I.seenUp) { I.seenUp = up.t; if (up.held < 350) I.adv++; }
    const h = this.spriteRect(sp).h;
    if (I.adv) {
      I.adv = 0; I.pages++;
      const b = I.bands.find((x) => I.y + x[1] > PAGE_BOTTOM), v = I.bands.find((x) => I.y + x[0] >= 0);
      if (!b) { I.mode = 'end'; I.target = 9 - h - 1; }
      else {
        I.mode = 'page';
        I.target = v && I.y + v[0] - PAGE_TOP >= 160 ? PAGE_TOP - v[0] : PAGE_TOP - b[0];
        I.target = Math.min(I.y, Math.max(I.target, PAGE_BOTTOM - h));
      }
    }
    const held = this.mouse.down && now - (this.mouse.downAt || now) > 350;
    if (held) { I.y -= FAST * dt; if (I.mode !== 'end') I.mode = 'slow'; }
    else if (I.mode === 'page' || I.mode === 'end') {
      const d = I.y - I.target;
      I.y -= Math.min(d, Math.max(90, d * 4) * dt);
      if (I.y <= I.target + 0.5) { I.y = I.target; if (I.mode === 'page') { I.mode = 'pause'; I.pauseEnd = now + PAUSE; } }
    } else if (I.mode === 'pause') { if (now >= I.pauseEnd) I.mode = 'slow'; }
    else I.y -= SLOW * dt;
    sp.y += Math.round(I.y) - top();
    this.needRender = true;
    sleep(30);
  }
  introBands(sp) {
    try {
      const r = this.member(sp.cast), c = this.bitmapCanvas(r.mv, r.m, sp.ink, sp.fore, sp.back), cv = c.canvas || c;
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, W = cv.width, bands = [];
      let start = -1;
      for (let y = 0; y <= cv.height; y++) {
        let ink = false;
        if (y < cv.height) for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 120) { ink = true; break; }
        }
        if (ink && start < 0) start = y;
        if (!ink && start >= 0) { bands.push([start, y]); start = -1; }
      }
      return bands;
    } catch (e) { return []; }
  }
  async skipIntro() {
    if (!this.canSkipIntro()) return;
    for (const ch of [...this.soundChannels.keys()]) this.cancelSound(ch);
    this.vm.calls.length = 0;          // drop the running scroll loop of the frame script
    this.pendingGo = null; this.paused = false;
    await this.goMovie('@:CK_DATA:OPENING:OPENING2', this.gameLang() === 0 ? 'J' : 'E');     // E = English edition (PLAY_E)
  }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.testMute === undefined) this.testMute = /[?&]mute\b/.test(location.search);
    this.master.gain.value = this.testMute ? 0 : this.volume;
    if (this.testMute) return;
    try { localStorage.setItem('cok:volume', String(this.volume)); } catch (_) {}
  }
  setScaleMode(mode) { this.scaleMode = mode; try { localStorage.setItem('cok:scale2', mode); } catch (_) {} this.present(); }
  spriteRect(sp) {
    const r = this.member(sp.cast);
    if (r && r.m.type === 'bitmap') {
      const m = r.m;
      const nw = m.rect.right - m.rect.left, nh = m.rect.bottom - m.rect.top;
      const w = sp.stretch && sp.w ? sp.w : nw, h = sp.stretch && sp.h ? sp.h : nh;
      const sx = w / nw, sy = h / nh;
      return { l: sp.x - m.regX * sx, t: sp.y - m.regY * sy, w, h };
    }
    if (r && r.m.type === 'filmloop' && r.m.rect) {
      const nw = r.m.rect.right - r.m.rect.left, nh = r.m.rect.bottom - r.m.rect.top;
      const w = sp.w || nw, h = sp.h || nh;
      return { l: sp.x - Math.floor(nw / 2) * (w / nw), t: sp.y - Math.floor(nh / 2) * (h / nh), w, h };
    }
    if (r && r.m.type === 'text') return { l: sp.x, t: sp.y, w: this.textWidth(sp, r.m), h: this.textBoxHeight(sp, r.m) };
    return { l: sp.x, t: sp.y, w: sp.w, h: sp.h };
  }
  fieldBoxH(sp, m, ts, tr) {
    let rh = tr ? tr.bottom - tr.top : 0;
    const set = toNum((m.fieldProps || {}).textHeight), run = m.runs && m.runs[0] && m.runs[0].height;
    if (ts.textType === 2 && set && run && set > run && rh) rh = Math.min(Math.round(rh * set / run), 480 - sp.y);
    return Math.max(sp.h || 0, rh) || 20;
  }
  textBoxHeight(sp, m) {
    const ts = this.textSpec(m), fp = m.fieldProps || {};
    const tr = ts.rect || (m.textInfo && m.textInfo.rect);
    const h = this.fieldBoxH(sp, m, ts, tr);
    const text = m.liveText !== undefined ? m.liveText : (m.text || '');
    if (ts.textType || !this.useGameFont(text)) return h;          // fixed boxes keep their own height
    const runs = m.runs && m.runs.length ? m.runs : [{ size: 12 }];
    const size = toNum(fp.textSize) || runs[0].size || 12;
    const w = this.textWidth(sp, m), pad = (ts.border || 0) + (ts.gutter || 1);
    const fit = this.fitText(m, text, size, w - 2 * pad, toNum(fp.textHeight) || ts.textHeight || 0, ts, sp, tr, pad, this.isEditable(sp, m));
    const one = this.font.size(fit.size).height + 2 * pad;
    return Math.max(h, one, Math.min(fit.lines.length * fit.lh + 2 * pad, 480 - sp.y));
  }
  textWidth(sp, m) {
    const tr = this.textSpec(m).rect || (m.textInfo && m.textInfo.rect);
    if (!sp.stretch && tr && tr.right > tr.left) return tr.right - tr.left;
    return sp.w || (tr ? tr.right - tr.left : 200);
  }
  drawSprite(sp) {
    const ctx = this.ctx;
    const r = this.member(sp.cast);
    if (!r) return;
    const m = r.m;
    if (m.type === 'bitmap') {
      const img = this.bitmapCanvas(r.mv, m, sp.ink, sp.fore, sp.back);
      if (!img) return;
      const rc = this.spriteRect(sp);
      ctx.save();
      if (sp.ink === 32) ctx.globalAlpha = sp.blend !== undefined ? Math.max(0, Math.min(1, toNum(sp.blend) / 100)) : 0.5;
      if (sp.ink === 37) ctx.globalCompositeOperation = 'lighten';
      else if (sp.ink === 39) ctx.globalCompositeOperation = 'darken';
      else if (sp.ink === 33 || sp.ink === 34) ctx.globalCompositeOperation = 'lighter';
      else if (sp.ink === 2 || (sp.ink === 3 && m.depth !== 1)) ctx.globalCompositeOperation = 'difference';
      else if (sp.ink === 4 || (sp.ink === 5 && m.depth !== 1)) ctx.filter = 'invert(1)';
      ctx.drawImage(img, Math.round(rc.l), Math.round(rc.t), Math.round(rc.w), Math.round(rc.h));
      ctx.restore();
    } else if (m.type === 'shape') {
      const col = (i) => 'rgb(' + (this.pal[i] || [0, 0, 0]).join(',') + ')';
      if ((sp.ink === 36 || sp.ink === 1 || sp.ink === 8 || sp.ink === 7) && sp.fore === 0) return;
      if ((sp.ink === 36 || sp.ink === 1) && sp.fore === sp.back) return;
      const filled = sp.type === 16 ? !!m.filled : sp.type === 2 || m.filled || sp.type >= 4 && sp.type <= 5;
      if (!filled && !m.line && sp.type === 16) return;    // unfilled shape without a border: an invisible click zone
      ctx.save();
      ctx.fillStyle = col(sp.fore); ctx.strokeStyle = col(sp.fore);
      ctx.lineWidth = Math.max(1, m.line || 1);
      const { x, y, w, h } = { x: sp.x, y: sp.y, w: sp.w, h: sp.h };
      ctx.beginPath();
      if (m.shape === 3 || sp.type === 4) ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
      else if (m.shape === 4 || sp.type === 5) { ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); }
      else if (m.shape === 5 || sp.type === 6) { ctx.moveTo(x, y + h); ctx.lineTo(x + w, y); }
      else ctx.rect(x, y, w, h);
      if (m.shape >= 4) ctx.stroke(); else if (filled) ctx.fill(); else ctx.stroke();
      ctx.restore();
    } else if (m.type === 'text') {
      this.drawText(sp, m);
    } else if (m.type === 'filmloop') {
      this.drawFilmLoop(sp, r);
    }
  }
  filmFrames(r) { if (!r.m.loopFrames) r.m.loopFrames = r.mv.filmloop(r.m.num); return r.m.loopFrames; }
  drawFilmLoop(sp, r) {
    const frames = this.filmFrames(r);
    if (!frames.length || !r.m.rect) return;
    const st = this.loopPos.get(sp.ch);
    const fr = frames[(st && st.cast === sp.cast ? st.i : 0) % frames.length];
    const rc = this.spriteRect(sp), m = r.m;
    const sx = rc.w / (m.rect.right - m.rect.left || 1), sy = rc.h / (m.rect.bottom - m.rect.top || 1);
    for (const inner of fr.sprites.slice().sort((a, b) => a.ch - b.ch)) {
      if (!inner.cast) continue;
      const ir = this.member(inner.cast);
      if (!ir || ir.m.type === 'filmloop') continue;
      const nat = ir.m.type === 'bitmap' ? { w: ir.m.rect.right - ir.m.rect.left, h: ir.m.rect.bottom - ir.m.rect.top } : { w: inner.w, h: inner.h };
      this.drawSprite(Object.assign({}, inner, {
        x: rc.l + (inner.x - m.rect.left) * sx, y: rc.t + (inner.y - m.rect.top) * sy,
        w: (inner.w || nat.w) * sx, h: (inner.h || nat.h) * sy, visible: 1, ch: -1,
        ink: inner.ink || sp.ink, stretch: true }));
    }
  }
  advanceFilmLoops() {
    for (const [ch, sp] of this.sprites) {
      const r = sp.cast && this.member(sp.cast);
      if (!r || r.m.type !== 'filmloop') { this.loopPos.delete(ch); continue; }
      const st = this.loopPos.get(ch);
      if (!st || st.cast !== sp.cast) this.loopPos.set(ch, { cast: sp.cast, i: 0 });
      else st.i = (st.i + 1) % Math.max(1, this.filmFrames(r).length);
    }
  }
  bitmapCanvas(mv, m, ink, fore, back) {
    const key = this.palId + '|' + mv.name + ':' + m.num + ':' + ink + ':' + (m.depth === 1 || ink === 36 || ink === 1 ? fore + ',' + back : '');
    if (this.imgCache.has(key)) return this.imgCache.get(key);
    const px = mv.bitmapPixels(m);
    if (!px) { this.imgCache.set(key, null); return null; }
    const { w, h, pitch, raw } = px;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c2 = cv.getContext('2d');
    const id = c2.createImageData(w, h);
    const out = id.data;
    const idx = new Uint8Array(w * h);
    if (m.depth === 8) for (let y = 0; y < h; y++) idx.set(raw.subarray(y * pitch, y * pitch + w), y * w);
    else if (m.depth === 1) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) idx[y * w + x] = (raw[y * pitch + (x >> 3)] & (0x80 >> (x & 7))) ? 255 : 0;
    }
    const isWhite = (i) => i === 0;
    let trans = null;
    const notOr1 = ink === 5 && m.depth === 1;
    const bic1 = (ink === 3 || ink === 7) && m.depth === 1;
    if (notOr1) trans = (p) => idx[p] === 255;
    else if (bic1) trans = ink === 3 ? (p) => idx[p] === 0 : (p) => idx[p] === 255;
    else if (ink === 5) trans = (p) => idx[p] === 0;
    else if (ink === 36 || ink === 1) { const bg = m.depth === 1 ? 0 : (back === undefined ? 0 : back); trans = (p) => idx[p] === bg; }
    else if (ink === 7) trans = (p) => isWhite(idx[p]);
    else if (ink === 33 || ink === 34) trans = (p) => isWhite(idx[p]);
    else if (ink === 8 || ink === 9) {
      const mask = new Uint8Array(w * h);
      const stack = [];
      for (let x = 0; x < w; x++) { stack.push(x, (h - 1) * w + x); }
      for (let y = 0; y < h; y++) { stack.push(y * w, y * w + w - 1); }
      while (stack.length) {
        const p = stack.pop();
        if (p < 0 || p >= w * h || mask[p] || !isWhite(idx[p])) continue;
        mask[p] = 1;
        const x = p % w;
        if (x > 0) stack.push(p - 1);
        if (x < w - 1) stack.push(p + 1);
        stack.push(p - w, p + w);
      }
      trans = (p) => mask[p] === 1;
    }
    for (let p = 0; p < w * h; p++) {
      let c;
      if (notOr1) c = this.pal[fore] || [0, 0, 0];
      else if (bic1) c = this.pal[back] || [255, 255, 255];
      else if (m.depth === 1) c = idx[p] ? this.pal[fore] || [0, 0, 0] : this.pal[back] || [255, 255, 255];
      else c = this.pal[idx[p]];
      const o = p * 4;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2];
      out[o + 3] = trans && trans(p) ? 0 : 255;
    }
    c2.putImageData(id, 0, 0);
    cv.idx = idx;
    cv.trans = trans;
    this.imgCache.set(key, cv);
    return cv;
  }
  textSpec(m) {
    if (m.tspec) return m.tspec;
    const o = { border: 0, gutter: 0, shadow: 0, align: 0, bg: null, rect: null, textHeight: 0 };
    const sp = m.spec;
    if (sp && sp.length >= 29) {
      const v = new DataView(sp.buffer, sp.byteOffset, sp.byteLength);
      o.border = sp[1]; o.gutter = sp[2]; o.shadow = sp[3]; o.textType = sp[4]; o.align = v.getInt16(5);
      o.bg = [sp[7], sp[9], sp[11]];
      o.rect = { top: v.getInt16(15), left: v.getInt16(17), bottom: v.getInt16(19), right: v.getInt16(21) };
      o.textHeight = v.getUint16(27);
      const rh = o.rect.bottom - o.rect.top, run = m.runs && m.runs[0] && m.runs[0].height;
      if (o.textHeight === rh && run && rh > 2 * run) o.textHeight = run;
    }
    m.tspec = o;
    return o;
  }
  fontNameOf(id) { return id === 137 ? 'CKFont' : (id === 1001 || id === 16641) ? 'Osaka' : 'Geneva'; }
  useGameFont(text) { return !!this.font && !/[　-鿿＀-￯]/.test(lstr(text)); }
  drawText(sp, m) {
    const ctx = this.ctx;
    const ts = this.textSpec(m), fp = m.fieldProps || {};
    const runs = m.runs && m.runs.length ? m.runs : [{ start: 0, size: 12, color: [0, 0, 0], font: 3 }];
    const tr = ts.rect || (m.textInfo && m.textInfo.rect);
    const w = this.textWidth(sp, m);
    const editing = this.isEditable(sp, m) && this.editorKey && this.editorM === m;
    ctx.save();
    const fontName = lstr(fp.textFont) || this.fontNameOf(runs[0].font);
    const size = toNum(fp.textSize) || runs[0].size || 12;
    const alignName = lstr(fp.textAlign).toLowerCase();
    const align = alignName === 'center' ? 1 : alignName === 'right' ? -1 : alignName === 'left' ? 0 : ts.align;
    const text = m.liveText !== undefined ? m.liveText : (m.text || '');
    const ck = this.useGameFont(text);
    const family = /[一-鿿]/.test(text) ? KyotoZh.font : /osaka|gothic|mincho/i.test(fontName) ? '"MS Gothic", "Osaka", monospace' : 'Geneva, "MS Sans Serif", Tahoma, Arial, sans-serif';
    if (!ck) { ctx.font = size + 'px ' + family; ctx.textBaseline = 'top'; }
    const pad = (ts.border || 0) + (ts.gutter || 1);
    const fit = ck ? this.fitText(m, text, size, w - 2 * pad, toNum(fp.textHeight) || ts.textHeight || 0, ts, sp, tr, pad, editing || this.isEditable(sp, m)) : null;
    const dsize = fit ? fit.size : size;
    const measure = ck ? (t) => this.font.width(t, dsize) : (t) => ctx.measureText(t).width;
    const lines = fit ? fit.lines : layoutLines(text, w - 2 * pad, measure);
    let lh = fit ? fit.lh : toNum(fp.textHeight) || ts.textHeight || (runs[0].height || size + 2);
    if (!fit && !ts.textType && tr && tr.bottom - tr.top >= 200 && lines.length * lh > 440 - sp.y - 2 * pad) {
      lh = Math.max(size + 2, Math.floor((440 - sp.y - 2 * pad) / lines.length));
    }
    let h = this.fieldBoxH(sp, m, ts, tr);
    h = Math.max(h, (ck ? this.font.size(dsize).height : size + 4) + 2 * pad);
    if (!ts.textType) h = Math.max(h, Math.min(lines.length * lh + 2 * pad, 480 - sp.y));
    if (sp.ink === 0 || sp.ink === undefined) {             // copy ink: the field's own background colour
      ctx.fillStyle = 'rgb(' + (ts.bg || [255, 255, 255]).join(',') + ')';
      ctx.fillRect(sp.x, sp.y, w, h);
    }
    if (ts.border) { ctx.strokeStyle = '#000'; ctx.lineWidth = ts.border; ctx.strokeRect(sp.x + ts.border / 2, sp.y + ts.border / 2, w - ts.border, h - ts.border); }
    ctx.beginPath(); ctx.rect(sp.x, sp.y, w, h); ctx.clip();
    const inv = sp.ink === 2 || sp.ink === 3 || sp.ink === 4 || sp.ink === 6 || sp.ink === 7;
    const colorOf = (r) => { const c = r.color || [0, 0, 0]; return inv ? c.map((v) => 255 - v) : c; };
    const runAt = (i) => { let r = runs[0]; for (const x of runs) if (x.start <= i) r = x; return r; };
    let y = sp.y + pad - (ck ? 0 : 0), from = 0;
    for (const ln of lines) {
      const at = ln.text ? text.indexOf(ln.text, from) : from;
      const start = at < 0 ? from : at;
      from = start + ln.text.length;
      const lw = measure(ln.text);
      let x = align === 1 ? sp.x + (w - lw) / 2 : align === -1 ? sp.x + w - pad - lw : sp.x + pad;
      if (ck) {
        let i = start;
        for (const ch of ln.text) {
          const col = colorOf(runAt(i)).join(',');
          x = this.font.draw(ctx, ch, x, y, dsize, col);
          i++;
        }
      } else {
        ctx.fillStyle = 'rgb(' + colorOf(runAt(start)).join(',') + ')';
        ctx.fillText(ln.text, x, y);
      }
      y += lh;
      if (y > sp.y + h) break;
    }
    if (editing && performance.now() % 1000 < 550) {         // caret
      const caret = m.caret !== undefined ? Math.min(m.caret, text.length) : text.length;
      let cy = sp.y + pad, cx = sp.x + pad, from2 = 0;
      for (const ln of lines) {
        const at = ln.text ? text.indexOf(ln.text, from2) : from2, st = at < 0 ? from2 : at;
        if (caret >= st && caret <= st + ln.text.length) {
          const lw = measure(ln.text);
          const x0 = align === 1 ? sp.x + (w - lw) / 2 : align === -1 ? sp.x + w - pad - lw : sp.x + pad;
          cx = x0 + measure(ln.text.slice(0, caret - st)); break;
        }
        from2 = st + ln.text.length; cy += lh;
      }
      ctx.fillStyle = 'rgb(' + (runs[0].color || [0, 0, 0]).join(',') + ')';
      ctx.fillRect(Math.round(cx), cy, 1, Math.min(lh, ck ? this.font.size(dsize).height : size + 2));
    }
    ctx.restore();
  }
  capListSizes(chans) {
    const groups = new Map();
    for (const ch of chans) {
      const sp = this.sprites.get(ch);
      const r = sp && sp.visible && sp.type === 7 ? this.member(sp.cast) : null;
      if (!r || r.m.type !== 'text' || this.isEditable(sp, r.m)) continue;
      const m = r.m, ts = this.textSpec(m);
      const text = m.liveText !== undefined ? m.liveText : (m.text || '');
      if (ts.textType !== 2 || !this.useGameFont(text) || lstr(text).split(/\r\n|\r|\n/).filter((l) => l.trim()).length < 3) { m._sizeCap = 0; continue; }
      const fp = m.fieldProps || {}, runs = m.runs && m.runs.length ? m.runs : [{ size: 12 }];
      const size = toNum(fp.textSize) || runs[0].size || 12, tr = ts.rect || (m.textInfo && m.textInfo.rect);
      const pad = (ts.border || 0) + (ts.gutter || 1), w = this.textWidth(sp, m);
      const keep = m._fit;
      m._sizeCap = 0; m._fit = m._fitFree;
      const fit = this.fitText(m, text, size, w - 2 * pad, toNum(fp.textHeight) || ts.textHeight || 0, ts, sp, tr, pad, false);
      m._fitFree = fit; m._fit = keep;
      const k = size + '|' + (toNum(fp.textHeight) || ts.textHeight || 0);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ m, size: fit.size });
    }
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      const min = Math.min(...g.map((x) => x.size));
      for (const x of g) x.m._sizeCap = min;
    }
  }
  fitText(m, text, size, width, textHeight, ts, sp, tr, pad, editable) {
    const base = this.font.size(size);
    const lhFor = (sz) => textHeight ? Math.max(textHeight, sz.height) : sz.height;
    const lay = (sz) => layoutLines(text, width, (t) => this.font.width(t, sz.height));
    const cap = m._sizeCap || 0;          // set by capListSizes: list columns side by side share one size
    const key = text + '|' + width + '|' + size + '|' + textHeight + '|' + (ts.textType || 0) + '|' + (sp.h || 0) + '|' + this.bigText + '|' + cap;
    if (m._fit && m._fit.key === key) return m._fit;
    const baseLines = lay(base);
    let best = { size: base.height, lines: baseLines, lh: lhFor(base) };
    if (this.bigText !== false && !editable && text.trim() && !/^jimaku/i.test(lstr(m.name))) {
      const boxH = Math.max(sp.h || 0, tr ? tr.bottom - tr.top : 0);
      let room = ts.textType === 2 ? boxH - 2 * pad : Math.max(boxH - 2 * pad, baseLines.length * best.lh);
      if (!ts.textType && boxH >= 200) room = Math.max(room, 440 - sp.y - 2 * pad);
      const words = text.split(/\s+/).filter(Boolean);
      for (const sz of this.font.sizes) {
        if (sz.height <= base.height) continue;
        if (cap && sz.height > cap) break;
        if (words.some((wd) => this.font.width(wd, sz.height) > width)) break;
        const lines = lay(sz), lh = lhFor(sz);
        if (ts.textType === 2 ? lines.length > baseLines.length || lh > best.lh : lines.length * lh > room + 1) break;
        best = { size: sz.height, lines, lh };
      }
    }
    best.key = key;
    m._fit = best;
    return best;
  }
  respondsToMouse(sp) {
    if (sp.moveable) return true;
    { const rm = sp.type === 7 && this.member(sp.cast); if (rm && rm.m.type === 'text' && this.isEditable(sp, rm.m)) return true; }
    const r = this.member(sp.cast);
    if (r && r.m.type === 'button') return true;
    const has = (scr) => scr && (this.handlerIn(scr, 'mouseup', 'sprite') || this.handlerIn(scr, 'mousedown', 'sprite'));
    if (sp.spriteScript && has(this.scriptForCast(sp.spriteScript))) return true;
    return !!(sp.cast && has(this.castScript(sp.cast)));
  }
  mouseSpriteAt(x, y) {
    const chans = [...this.sprites.keys()].sort((a, b) => b - a);
    for (const ch of chans) { const sp = this.sprites.get(ch); if (this.hitSprite(sp, x, y) && this.respondsToMouse(sp)) return ch; }
    return 0;
  }
  spriteAt(x, y) {
    const chans = [...this.sprites.keys()].sort((a, b) => b - a);
    for (const ch of chans) if (this.hitSprite(this.sprites.get(ch), x, y)) return ch;
    return 0;
  }
  hitSprite(sp, x, y) {
    if (!sp.visible || !sp.cast) return false;
    const r = this.member(sp.cast);
    if (!r) return false;
    const rc = this.spriteRect(sp);
    if (x < rc.l || y < rc.t || x >= rc.l + rc.w || y >= rc.t + rc.h) return false;
    if (r.m.type === 'bitmap' && sp.ink === 8) {
      const img = this.bitmapCanvas(r.mv, r.m, sp.ink, sp.fore, sp.back);
      if (img && img.trans) {
        const ix = Math.floor((x - rc.l) * img.width / rc.w), iy = Math.floor((y - rc.t) * img.height / rc.h);
        if (!img.trans(iy * img.width + ix)) return true;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const qx = ix + dx, qy = iy + dy;
          if (qx >= 0 && qy >= 0 && qx < img.width && qy < img.height && !img.trans(qy * img.width + qx)) return true;
        }
        return false;
      }
    }
    return true;
  }
  spritesIntersect(a, b) {
    const A = this.spriteRect(this.spriteState(a)), B = this.spriteRect(this.spriteState(b));
    return A.l < B.l + B.w && B.l < A.l + A.w && A.t < B.t + B.h && B.t < A.t + A.h;
  }
  spriteWithin(a, b) {
    const A = this.spriteRect(this.spriteState(a)), B = this.spriteRect(this.spriteState(b));
    return A.l >= B.l && A.t >= B.t && A.l + A.w <= B.l + B.w && A.t + A.h <= B.t + B.h;
  }
  editField(ch) {
    if (!ch) return false;
    const sp = this.sprites.get(ch);
    const r = sp && this.member(sp.cast);
    if (!r || r.m.type !== 'text' || !this.isEditable(sp, r.m)) return false;
    this.editorM = r.m; this.editorKey = this.movie.name + ':' + r.m.num;
    if (this.opts.onEditField) { this.opts.onEditField(sp, r.m, this.spriteRect(sp)); return true; }
    return false;
  }
  isEditable(sp, m) {
    if (sp.editable !== undefined) return !!sp.editable;
    if (sp.colorcode !== undefined) return !!(sp.colorcode & 0x40);
    return sp.type === 7 && this.textSpec(m).textType === 2;
  }
  syncEditors() {
    let target = null;
    for (const sp of this.sprites.values()) {
      if (!sp.visible || !sp.cast) continue;
      const r = this.member(sp.cast);
      if (r && r.m.type === 'text' && this.isEditable(sp, r.m)) {
        if (r.m === this.editorM) { target = { sp, m: r.m }; break; }   // keep the field the player clicked
        if (!target) target = { sp, m: r.m };
      }
    }
    const key = target ? this.movie.name + ':' + target.m.num : null;
    this.editorM = target ? target.m : null;
    if (key !== this.editorKey) {
      this.editorKey = key;
      if (target && this.opts.onEditField) this.opts.onEditField(target.sp, target.m, this.spriteRect(target.sp));
      else if (!target && this.opts.onHideEditor) this.opts.onHideEditor();
    }
  }
  fieldMember(ref) {
    const r = this.member(typeof ref === 'number' ? ref : this.memberByName(ref) || ref);
    return r && r.m.type === 'text' ? r.m : null;
  }
  fieldText(ref) {
    const m = this.fieldMember(ref);
    if (!m) return '';
    return (m.liveText !== undefined ? m.liveText : m.text || '').replace(/\n/g, '\r');
  }
  setFieldText(ref, v) {
    const m = this.fieldMember(ref);
    if (m) { m.liveText = lstr(v).replace(/\r/g, '\n'); this.needRender = true; if (this.opts.onFieldChanged) this.opts.onFieldChanged(m); }
  }
  targetName(f, target) {
    if (target instanceof VarRef) return target.name.toLowerCase();
    const n = f.script.names[target];
    return (n === undefined ? String(target) : n).toLowerCase();
  }
  put(f, arg, S, vm) {
    const kind = arg >> 4, varType = arg & 0x0f;
    const target = S.pop(), value = S.pop();
    const join = (old) => kind === 1 ? lstr(value) : kind === 2 ? lstr(old) + lstr(value) : lstr(value) + lstr(old);
    if (varType === 6) { this.setFieldText(target, join(this.fieldText(target))); return; }
    if (varType === 1 || varType === 2) { const n = this.targetName(f, target); vm.globals.set(n, kind === 1 ? value : join(vm.globals.get(n))); return; }
    if (varType === 3) { const n = this.targetName(f, target); const o = f.me ? f.me.props : vm.globals; o.set(n, kind === 1 ? value : join(o.get(n))); return; }
    const idx = (list) => target instanceof VarRef ? list.findIndex((a) => a && a.toLowerCase() === target.name.toLowerCase()) : Math.floor(target / 6);
    if (varType === 4) { const i = idx(f.handler.args); f.args[i] = kind === 1 ? value : join(f.args[i]); return; }
    if (varType === 5) { const i = idx(f.handler.locals); f.locals.set(i, kind === 1 ? value : join(f.locals.get(i))); return; }
    vm.warn('put type ' + arg);
  }
  chunkVar(f, varType, target, vm) {
    const loc = (t) => t instanceof VarRef ? f.handler.locals.findIndex((a) => a && a.toLowerCase() === t.name.toLowerCase()) : Math.floor(t / 6);
    const par = (t) => t instanceof VarRef ? f.handler.args.findIndex((a) => a && a.toLowerCase() === t.name.toLowerCase()) : Math.floor(t / 6);
    const holder = () => (varType === 3 && f.me) ? f.me.props : vm.globals;
    return {
      get: () => varType === 6 ? this.fieldText(target) : varType === 5 ? f.locals.get(loc(target)) : varType === 4 ? f.args[par(target)] : holder().get(this.targetName(f, target)),
      set: (v) => { if (varType === 6) this.setFieldText(target, v); else if (varType === 5) f.locals.set(loc(target), v); else if (varType === 4) f.args[par(target)] = v; else holder().set(this.targetName(f, target), v); },
    };
  }
  putChunk(f, arg, S, vm) {
    const varType = arg & 0x0f, kind = arg >> 4;
    const target = S.pop(); const spec = vm.popChunkSpec(S); const value = S.pop();
    const v = this.chunkVar(f, varType, target, vm);
    v.set(replaceChunk(lstr(v.get()), spec, lstr(value), kind));
  }
  deleteChunk(f, arg, S, vm) {
    const varType = arg & 0x0f;
    const target = S.pop(); const spec = vm.popChunkSpec(S);
    const v = this.chunkVar(f, varType, target, vm);
    v.set(replaceChunk(lstr(v.get()), spec, '', 1));
  }
  theGet(cat, S, vm) {
    const id = S.pop();
    if (cat === 0) return this.props[MOVIE_PROPS0[id]] ?? '';
    if (cat === 1) { const str = lstr(S.pop()); return countChunks(str, id); }
    if (cat === 4) { const ch = S.pop(); return id === 1 ? (this.soundVolume?.[ch] ?? 255) : 0; }
    if (cat === 6) { const ch = S.pop(); return this.spriteProp(ch, SPRITE_PROPS[id] || 'p' + id); }
    if (cat === 7) return this.animProp(ANIM_PROPS[id] || 'a' + id);
    if (cat === 8) { if (id === 2) return this.movie ? this.movie.maxMember : 0; return 0; }
    if (cat === 9) { const ref = S.pop(); return this.castProp(ref, CAST_PROPS[id] || 'c' + id); }
    if (cat === 11) { const m = this.fieldMember(S.pop()); return m ? (m.fieldProps || {})[CAST_PROPS[id]] ?? (CAST_PROPS[id] === 'text' ? this.fieldText(m.num) : 0) : 0; }
    vm.warn('the: категория ' + cat + ' свойство ' + id);
    return 0;
  }
  theSet(cat, S, vm) {
    const id = S.pop(), value = S.pop();
    if (cat === 0) { this.props[MOVIE_PROPS0[id]] = value; return; }
    if (cat === 4) { const ch = S.pop(); this.soundVolume = this.soundVolume || {}; this.soundVolume[ch] = value; this.applyVolume(ch); return; }
    if (cat === 6) { const ch = S.pop(); this.setSpriteProp(ch, SPRITE_PROPS[id] || 'p' + id, value); return; }
    if (cat === 7) { this.props[ANIM_PROPS[id] || 'a' + id] = value; if (ANIM_PROPS[id] === 'timer') this.timerStart = performance.now(); return; }
    if (cat === 9) { const ref = S.pop(); this.setCastProp(ref, CAST_PROPS[id] || 'c' + id, value); return; }
    if (cat === 11) {    // field text properties: textStyle, textFont, textHeight, textAlign, textSize, text
      const m = this.fieldMember(S.pop());
      if (m) { if (CAST_PROPS[id] === 'text') this.setFieldText(m.num, value); else { m.fieldProps = m.fieldProps || {}; m.fieldProps[CAST_PROPS[id]] = value; } this.needRender = true; }
      return;
    }
    vm.warn('set the: категория ' + cat + ' свойство ' + id);
  }
  spriteProp(ch, p) {
    const sp = this.spriteState(ch);
    const rc = () => this.spriteRect(sp);
    switch (p) {
      case 'castNum': return sp.cast;
      case 'locH': return sp.x; case 'locV': return sp.y;
      case 'left': return Math.round(rc().l); case 'top': return Math.round(rc().t);
      case 'right': return Math.round(rc().l + rc().w); case 'bottom': return Math.round(rc().t + rc().h);
      case 'width': return Math.round(rc().w); case 'height': return Math.round(rc().h);
      case 'visible': return sp.visible ? 1 : 0; case 'ink': return sp.ink;
      case 'foreColor': return sp.fore; case 'backColor': return sp.back;
      case 'puppet': return this.puppets.has(toNum(ch)) ? 1 : 0;
      case 'type': return sp.type; case 'trails': return sp.trails ? 1 : 0;
      case 'scriptNum': return sp.spriteScript; case 'immediate': return sp.immediate ? 1 : 0; case 'blend': return sp.blend ?? 100; case 'editableText': { const r = this.member(sp.cast); return r && r.m.type === 'text' && this.isEditable(sp, r.m) ? 1 : 0; } case 'cursor': return this.chanCursor.has(sp.ch) ? this.chanCursor.get(sp.ch) : (sp.cursor || 0);
      case 'moveableSprite': return sp.moveable ? 1 : 0; case 'stretch': return sp.stretch ? 1 : 0; case 'lineSize': return sp.thick || 1;
      default: return 0;
    }
  }
  setSpriteProp(ch, p, v) {
    const sp = this.spriteState(ch);
    if (sp.ch < 0) return;
    const n = toNum(v);
    switch (p) {
      case 'castNum': {
        const old = this.member(sp.cast), nw = this.member(n);
        const natural = (r) => r && r.m.type === 'bitmap' && r.m.rect ? { w: r.m.rect.right - r.m.rect.left, h: r.m.rect.bottom - r.m.rect.top } : null;
        const a = natural(old), b = natural(nw);
        const stretched = a && sp.w && sp.h && (sp.w !== a.w || sp.h !== a.h);
        if (b && !stretched) { sp.w = b.w; sp.h = b.h; }
        sp.cast = n; if (!sp.type) sp.type = 1;
        break;
      }
      case 'locH': sp.x = n; break; case 'locV': sp.y = n; break;
      case 'width': sp.w = n; sp.stretch = true; break; case 'height': sp.h = n; sp.stretch = true; break;
      case 'stretch': sp.stretch = truthy(v); break;
      case 'visible': sp.visible = truthy(v) ? 1 : 0; break; case 'ink': sp.ink = n; break;
      case 'foreColor': sp.fore = n; break; case 'backColor': sp.back = n; break;
      case 'puppet': if (sp.ch >= 0) { if (truthy(v)) this.puppets.set(sp.ch, true); else this.puppets.delete(sp.ch); } break;
      case 'trails': sp.trails = truthy(v); break; case 'cursor': sp.cursor = v; this.chanCursor.set(sp.ch, v); break;
      case 'immediate': sp.immediate = truthy(v); break; case 'blend': sp.blend = toNum(v); break;
      case 'editableText': sp.editable = truthy(v); this.needRender = true; break;
      case 'moveableSprite': sp.moveable = truthy(v); break;
      case 'type': sp.type = n; break;
      case 'scriptNum': sp.spriteScript = n; sp.scriptSet = true; break;
      default: break;
    }
    this.needRender = true;
  }
  animProp(p) {
    switch (p) {
      case 'colorDepth': return 8;
      case 'key': return this.keyChar; case 'keyCode': return this.keyCode;
      case 'lastClick': return Math.floor((performance.now() - this.lastClickTime) / 1000 * 60);
      case 'lastEvent': return Math.floor((performance.now() - this.lastEventTime) / 1000 * 60);
      case 'lastRoll': return 0;
      case 'timer': return Math.floor((performance.now() - this.timerStart) / 1000 * 60);
      case 'soundLevel': return this.props.soundLevel; case 'soundEnabled': return this.props.soundEnabled;
      case 'pauseState': return this.paused ? 1 : 0;
      case 'quickTimePresent': return 0; case 'multiSound': return 1;
      default: return this.props[p] ?? 0;
    }
  }
  castProp(ref, p) {
    const num = typeof ref === 'number' ? ref : this.memberByName(ref);
    const r = this.member(num);
    switch (p) {
      case 'number': return r ? num : -1;
      case 'name': return r ? r.m.name : '';
      case 'text': return this.fieldText(num);
      case 'hilite': return r && r.m.hilite ? 1 : 0;
      default: this.vm.warn('свойство роли ' + p); return 0;
    }
  }
  setCastProp(ref, p, v) {
    const num = typeof ref === 'number' ? ref : this.memberByName(ref);
    const r = this.member(num);
    if (p === 'text') this.setFieldText(num, v);
    else if (p === 'hilite' && r) r.m.hilite = truthy(v);
    else if (p === 'name' && r) r.m.name = lstr(v);
    else this.vm.warn('установка свойства роли ' + p);
  }
  movieProp(name) {
    const n = name.toLowerCase();
    const map = { mouseh: this.mouse.x, mousev: this.mouse.y, mousedown: this.mouse.down ? 1 : 0, mouseup: this.mouse.down ? 0 : 1,
      clickon: this.clickOn, frame: this.currentFrameNumber(), movie: this.movie ? this.movie.name.split('/').pop().replace(/\.DXR$/i, '') : '',
      ticks: Math.floor(performance.now() / 1000 * 60), timer: this.animProp('timer'), key: this.keyChar, keycode: this.keyCode,
      shiftdown: this.mods.shift ? 1 : 0, optiondown: this.mods.alt ? 1 : 0, commanddown: this.mods.ctrl ? 1 : 0, controldown: this.mods.ctrl ? 1 : 0,
      machinetype: 256, colordepth: 8, pathname: '', moviepath: '', freeblock: 8e6, freebytes: 16e6, memorysize: 16e6,
      soundlevel: this.props.soundLevel, stagecolor: this.props.stageColor, exitlock: this.props.exitLock };
    if (n in map) return map[n];
    if (n in this.props) return this.props[n];
    this.vm.warn('the ' + name);
    return 0;
  }
  setMovieProp(name, v) { this.props[name.toLowerCase()] = v; this.props[name] = v; }
  pollingYield() {
    this.loopCount = (this.loopCount || 0) + 1;
    if (this.loopCount % 200 === 0) { this.needRender = true; return true; }
    return false;
  }
  async decodeMemberSound(r) {
    if (r.m.audio) return r.m.audio;
    const snd = r.mv.sound(r.m.num);
    if (!snd) return null;
    const data = new Float32Array(snd.samples.length);
    for (let i = 0; i < snd.samples.length; i++) data[i] = (snd.samples[i] - 128) / 128;
    const buf = this.makeAudioBuffer([data], snd.rate);
    r.m.audio = buf;
    return buf;
  }
  makeAudioBuffer(chans, rate) {
    let k = 1;
    while (rate * k < 3000) k++;
    const n = chans[0].length * k;
    const buf = this.audio.createBuffer(chans.length, Math.max(1, n), Math.round(rate * k));
    chans.forEach((src, c) => {
      const dst = buf.getChannelData(c);
      if (k === 1) { dst.set(src); return; }
      for (let i = 0; i < n; i++) { const x = i / k, a = Math.floor(x), f = x - a; dst[i] = src[a] * (1 - f) + (src[Math.min(a + 1, src.length - 1)] || 0) * f; }
    });
    return buf;
  }
  async playMemberSound(chNum, castNum, restart = true, fromScore = false) {
    const cur = this.soundChannels.get(chNum);
    const token = (this.soundToken.get(chNum) || 0) + 1;
    if (cur && cur.cast === castNum && !restart && !cur.fadedOut && !cur.leftScore && (cur.playing || (fromScore && cur.fromScore && !cur.loop))) return;
    const r = this.member(castNum);
    if (!r || r.m.type !== 'sound') return;
    this.soundToken.set(chNum, token);
    const buf = await this.decodeMemberSound(r);
    if (!buf || this.soundToken.get(chNum) !== token) return;
    // Both street encounters mark Nichizo's chant as looping ambience.
    // Play it once per cue, but still cut it off when the cue ends.
    const chant = r.m.name === '日蔵-お経';
    this.playBuffer(chNum, buf, castNum, r.m.loop && !chant);
    const ent = this.soundChannels.get(chNum);       // none while a line is skipped (the sound is held)
    if (ent) {
      ent.fromScore = fromScore;
      ent.stopOnExit = chant;
    }
  }
  playBuffer(chNum, buf, tag, loop = false) {
    if (this.skip && !loop) { this.skip.held = (this.skip.held || []).filter((h) => h[0] !== chNum); this.skip.held.push([chNum, buf, tag]); this.stopSound(chNum); return; }
    this.stopSound(chNum);
    const src = this.audio.createBufferSource();
    src.buffer = buf; src.loop = !!loop;
    const gain = this.audio.createGain();
    gain.gain.value = this.volumeFor(chNum);
    src.connect(gain).connect(this.mixIn || this.master);     // mixIn: the soft-scares compressor (ui_qol.js)
    const entry = { src, gain, cast: tag, playing: true, loop: !!loop, started: this.audio.currentTime, duration: buf.duration };
    src.onended = () => { entry.playing = false; };
    src.start();
    this.soundChannels.set(chNum, entry);
  }
  volumeFor(ch) { const v = this.soundVolume && this.soundVolume[ch] !== undefined ? toNum(this.soundVolume[ch]) / 255 : 1; return v * (toNum(this.props.soundLevel) / 7); }
  applyVolume(ch) { const e = this.soundChannels.get(toNum(ch)); if (e) e.gain.gain.value = this.volumeFor(toNum(ch)); }
  cancelSound(ch) { this.soundToken.set(ch, (this.soundToken.get(ch) || 0) + 1); this.stopSound(ch); }
  stopSound(ch) { const e = this.soundChannels.get(ch); if (e) { try { e.src.stop(); } catch (_) {} e.playing = false; this.soundChannels.delete(ch); } }
  async playFile(ch, file) {
    const dir = this.movie.name.split('/').slice(0, -1).join('/');
    let path = lstr(file).replace(/^@:?/, '').replace(/[\\:]/g, '/');
    const cands = [path, dir + '/' + path, path.split('/').pop()];
    let found = null;
    for (const c of cands) { for (const ext of ['', '.AIF', '.WAV']) if (this.iso.has(c + ext)) { found = c + ext; break; } if (found) break; }
    if (!found) { const base = path.split('/').pop().toUpperCase(); for (const k of this.iso.files.keys()) if (k.split('/').pop().startsWith(base)) { found = k; break; } }
    if (!found) { this.debug('нет звукового файла ' + file); return; }
    const c = toNum(ch), token = (this.soundToken.get(c) || 0) + 1;
    this.soundToken.set(c, token);
    let buf;
    if (this.iso.soundFile) { const sf = await this.iso.soundFile(found); buf = this.makeAudioBuffer(bundlePcmToFloat(sf), sf.rate); }
    else buf = decodeAiffOrWav(this.audio, await this.iso.file(found));
    if (buf && this.soundToken.get(c) === token) this.playBuffer(c, buf, found);
  }
  stageArea() { return this.opts.stageArea ? this.opts.stageArea() : { w: window.innerWidth, h: window.innerHeight }; }
  paraGet(n) { const pd = this.vm.globals.get('myparadata'); return pd instanceof Instance ? pd.props.get('__array_' + n) : undefined; }
  paraSet(n, v) { const pd = this.vm.globals.get('myparadata'); if (pd instanceof Instance) pd.props.set('__array_' + n, v); }
  gameLang() { const v = toNum(this.paraGet(21)); return v === 0 ? 0 : 1; }
}
function wrapText(ctx, text, width) {
  const out = [];
  for (const para of text.split('\n')) {
    if (!para) { out.push(''); continue; }
    let line = '';
    for (const ch of para.split(/(\s+)/)) {
      const test = line + ch;
      if (ctx.measureText(test).width > width && line) { out.push(line.trimEnd()); line = ch.trimStart(); }
      else line = test;
    }
    out.push(line);
  }
  return out;
}
function countChunks(str, id) {
  if (id === 1) return str.length;
  if (id === 2) return str.split(/[ \t\r\n]+/).filter((w) => w).length;
  if (id === 3) return str ? str.split(',').length : 0;
  if (id === 4) return str ? str.split(/\r|\n/).length : 0;
  return 0;
}
function replaceChunk(str, spec, value, kind) {
  const mod = (parts, sep, a, b) => {
    a = toNum(a); b = toNum(b) || a;
    while (parts.length < b) parts.push('');
    const old = parts.slice(a - 1, b).join(sep);
    const nv = kind === 1 ? value : kind === 2 ? old + value : value + old;
    parts.splice(a - 1, b - a + 1, nv);
    return parts.join(sep);
  };
  if (spec.firstLine) return mod(str.split(/\r|\n/), '\r', spec.firstLine, spec.lastLine);
  if (spec.firstItem) return mod(str.split(','), ',', spec.firstItem, spec.lastItem);
  if (spec.firstWord) return mod(str.split(' '), ' ', spec.firstWord, spec.lastWord);
  if (spec.firstChar) return mod(str.split(''), '', spec.firstChar, spec.lastChar);
  return value;
}
function decodeAiffOrWav(audio, b) {
  const s4 = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (s4(0) === 'FORM' && (s4(8) === 'AIFF' || s4(8) === 'AIFC')) {
    let p = 12, ch = 1, bits = 8, rate = 22050, data = null, frames = 0;
    while (p + 8 <= b.length) {
      const id = s4(p), len = dv.getUint32(p + 4);
      if (id === 'COMM') { ch = dv.getUint16(p + 8); frames = dv.getUint32(p + 10); bits = dv.getUint16(p + 14); rate = extended80(b.subarray(p + 16, p + 26)); }
      if (id === 'SSND') { const off = dv.getUint32(p + 8); data = b.subarray(p + 16 + off, p + 8 + len); }
      p += 8 + len + (len & 1);
    }
    if (!data) return null;
    const bps = bits / 8, n = Math.min(frames, Math.floor(data.length / (bps * ch)));
    const buf = audio.createBuffer(ch, n, Math.round(rate));
    const dd = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (let c = 0; c < ch; c++) {
      const out = buf.getChannelData(c);
      for (let i = 0; i < n; i++) {
        const o = (i * ch + c) * bps;
        out[i] = bps === 1 ? dd.getInt8(o) / 128 : dd.getInt16(o) / 32768;
      }
    }
    return buf;
  }
  if (s4(0) === 'RIFF' && s4(8) === 'WAVE') {
    let p = 12, ch = 1, bits = 8, rate = 22050, data = null;
    while (p + 8 <= b.length) {
      const id = s4(p), len = dv.getUint32(p + 4, true);
      if (id === 'fmt ') { ch = dv.getUint16(p + 10, true); rate = dv.getUint32(p + 12, true); bits = dv.getUint16(p + 22, true); }
      if (id === 'data') data = b.subarray(p + 8, p + 8 + len);
      p += 8 + len + (len & 1);
    }
    if (!data) return null;
    const bps = bits / 8, n = Math.floor(data.length / (bps * ch));
    const buf = audio.createBuffer(ch, n, rate);
    const dd = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (let c = 0; c < ch; c++) {
      const out = buf.getChannelData(c);
      for (let i = 0; i < n; i++) { const o = (i * ch + c) * bps; out[i] = bps === 1 ? (data[o] - 128) / 128 : dd.getInt16(o, true) / 32768; }
    }
    return buf;
  }
  return null;
}
Player.isDirCursor = (n) => (n >= 1007 && n <= 1014) || (n >= 907 && n <= 914);
Player.dirKey = (n) => (n >= 907 && n <= 914 ? n + 100 : n);
