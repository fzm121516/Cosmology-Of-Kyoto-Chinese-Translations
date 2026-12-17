'use strict';
const COK2 = {
  idx: null,
  movies: new Map(),     // id -> movie JSON
  blobs: new Map(),      // id -> base64 (until decoded)
  sfiles: new Map(),     // n -> {meta, b64}
  files: new Map(),      // n -> base64
  texts: {},             // lang -> {key: text}
  waiters: new Map(),    // script key -> resolve
  index(o) { this.idx = o; this.done('index'); },
  movie(id, o) { this.movies.set(id, o); this.done('m:' + id); },
  blob(id, b64) { this.blobs.set(id, b64); this.done('b:' + id); },
  sfile(n, meta, b64) { this.sfiles.set(n, { meta, b64 }); this.done('s:' + n); },
  file(n, b64) { this.files.set(n, b64); this.done('f:' + n); },
  text(lang, o) { this.texts[lang] = Object.assign(this.texts[lang] || {}, o); this.done('t:' + lang); },
  ruImages: null,        // localized image patches: {"movie:cast": [{x, y, w, h, d}]} patches with Russian lettering
  ruImg(o) { this.ruImages = o; this.done('i:ru'); },
  done(key) { const w = this.waiters.get(key); if (w) { this.waiters.delete(key); w(); } },
};
const Bundle = (() => {
  let root = 'game2/';
  const loading = new Map();
  function load(key, src) {
    if (loading.has(key)) return loading.get(key);
    const p = new Promise((resolve, reject) => {
      COK2.waiters.set(key, resolve);
      const s = document.createElement('script');
      const fresh = key === 'index' || key === 't:ru' || key === 'i:ru';
      s.src = root + src + (fresh ? '?t=' + Date.now() : COK2.idx && COK2.idx.build ? '?b=' + COK2.idx.build : '');
      s.onload = () => { s.remove(); if (COK2.waiters.get(key) === resolve) { COK2.waiters.delete(key); reject(new Error('文件内容为空：' + src)); } };
      s.onerror = () => { s.remove(); COK2.waiters.delete(key); loading.delete(key); reject(new Error('无法加载文件：' + root + src)); };
      document.head.appendChild(s);
    });
    loading.set(key, p);
    return p;
  }
  function fromBase64(b64) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64);
    const bin = atob(b64), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function inflate(bytes) {
    const ds = new DecompressionStream('deflate');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }
  async function open(opts = {}) {
    if (opts.root) root = opts.root;
    if (!COK2.idx) await load('index', 'index.js');
    const idx = COK2.idx;
    const files = new Map();
    for (const [p, id] of Object.entries(idx.movies)) files.set(p, { kind: 'movie', id });
    for (const [p, n] of Object.entries(idx.sounds)) files.set(p, { kind: 'sound', n });
    for (const [p, [n, size]] of Object.entries(idx.files)) files.set(p, { kind: 'file', n, size });
    const lang = opts.lang || null;
    if (lang) await load('t:' + lang, 'text/' + (lang === 'ru' ? 'zh-CN' : lang) + '.js');
    if (lang === 'ru') await load('i:ru', 'text/zh-CN_images.js').catch(() => {});     // localized image patches
    const movieCache = new Map();
    return {
      volume: 'COKWIN',
      files,
      lang,
      has(path) { return files.has(path.toUpperCase()); },
      async movie(path) {
        const key = path.toUpperCase(), f = files.get(key);
        if (!f || f.kind !== 'movie') throw new Error('找不到场景文件：' + path);
        if (movieCache.has(key)) return movieCache.get(key);
        const p = (async () => {
          if (COK2.idx.packed) await load('b:' + f.id, 'b/' + f.id + '.js');
          else await Promise.all([load('m:' + f.id, 'm/' + f.id + '.js'), load('b:' + f.id, 'b/' + f.id + '.js')]);
          const j = COK2.movies.get(f.id);
          const z = fromBase64(COK2.blobs.get(f.id));
          const data = await inflate(z);
          if (data.length !== j.blob.size) throw new Error('场景数据块 ' + f.id + ' 已损坏');
          return new BundleMovie(j, data, lang && COK2.texts[lang], f.id);
        })();
        movieCache.set(key, p);
        try { return await p; } catch (e) { movieCache.delete(key); throw e; }
      },
      async soundFile(path) {
        const f = files.get(path.toUpperCase());
        if (!f || f.kind !== 'sound') throw new Error('找不到音频文件：' + path);
        await load('s:' + f.n, 's/' + f.n + '.js');
        const s = COK2.sfiles.get(f.n);
        if (!s.pcm) s.pcm = await inflate(fromBase64(s.b64));
        return Object.assign({}, s.meta, { pcm: s.pcm });
      },
      async file(path) {
        const f = files.get(path.toUpperCase());
        if (!f || f.kind !== 'file') throw new Error('找不到游戏文件：' + path);
        await load('f:' + f.n, 'f/' + f.n + '.js');
        return fromBase64(COK2.files.get(f.n));
      },
      forget(path) {
        const key = path.toUpperCase(), f = files.get(key);
        if (!f || f.kind !== 'movie') return;
        movieCache.delete(key); COK2.movies.delete(f.id); COK2.blobs.delete(f.id);
        loading.delete('m:' + f.id); loading.delete('b:' + f.id);
      },
    };
  }
  return { open, fromBase64, inflate };
})();
function bundlePcmToFloat(s) {
  const out = [];
  const n = s.frames, ch = s.channels;
  const dv = new DataView(s.pcm.buffer, s.pcm.byteOffset, s.pcm.byteLength);
  for (let c = 0; c < ch; c++) {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = s.bits === 8 ? (s.pcm[i * ch + c] - 128) / 128 : dv.getInt16((i * ch + c) * 2, true) / 32768;
    out.push(a);
  }
  return out;
}
const EN_FIX = /*EN_FIX*/{
  "MAP03/SUZAKMN0:68#3": "So, will you play?",
  "MAP03/SUZAKMN0:96#0": " checkKaiwa(\"はい。,いやです。,いやだ。,しません。,しない。,ﾂ\nno.,no thanks.,nope.,I said no.,I won't.,I don't.,Forget it.,Sorry.,go away.,fuck off.,don't want to.,never.\",¬\n\"いいえ。,する。,します。,やります。,やろう。,yes.,yeah.,sure.,I will.,all right.,Let's go.,Let's play.,alright.,allright.,ok.,okay.,fine.\")\n",
  "MAP03/SUZAKMN0:96#6": "NO-1"
}/*END_EN_FIX*/;
const BUNDLE_SPRITE_FIELDS = ['ch', 'scriptFlag', 'type', 'fore', 'back', 'thick', 'ink', 'trails', 'cast', 'y', 'x', 'h', 'w', 'spriteScript', 'colorcode'];   // colorcode: 0x40 editable, 0x80 moveable
class BundleMovie {
  constructor(j, data, tr, id) {
    this.id = id;
    this.j = j;
    this.data = data;
    this.tr = tr || null;     // translation table {key: text} or null for the original texts
    this.name = j.name;
    this.stage = Object.assign({}, j.stage);
    this.minMember = j.minMember;
    this.maxMember = j.maxMember;
    this.stageColor = j.stageColor;
    this.defaultPalette = j.defaultPalette;
    this.members = new Map();
    for (const k of Object.keys(j.cast)) this.members.set(+k, +k);
    this.memberCache = new Map();
  }
  at(ref) { return this.data.subarray(ref[0], ref[0] + ref[1]); }
  text(key, original) {
    if (this.tr && this.tr[key] !== undefined) return this.tr[key];
    return EN_FIX[key] !== undefined ? EN_FIX[key] : original;
  }
  member(num) {
    if (this.memberCache.has(num)) return this.memberCache.get(num);
    const e = this.j.cast[num];
    if (!e) return null;
    const m = { num, type: e.type, spec: this.at(e.spec), name: e.name, info: this.at(e.info) };
    for (const k of Object.keys(e)) {
      if (k in m || k === 'px' || k === 'snd' || k === 'clut' || k === 'film' || k === 'raw') continue;
      m[k] = bundleClone(e[k]);
    }
    if (e.raw) {
      m.raw = this.at(e.raw);
      m.text = this.text(this.id + ':' + num, e.text);
      const { runs, textInfo } = m; delete m.runs; delete m.textInfo;
      if (runs !== undefined) m.runs = runs;
      if (textInfo !== undefined) m.textInfo = textInfo;
    }
    this.memberCache.set(num, m);
    return m;
  }
  bitmapPixels(m) {
    const e = this.j.cast[m.num];
    const w = m.rect.right - m.rect.left, h = m.rect.bottom - m.rect.top;
    if (!e || !e.px || w <= 0 || h <= 0) return null;
    let ri = this.tr && this.tr === COK2.texts.ru && COK2.ruImages && COK2.ruImages[this.id + ':' + m.num];
    if (ri && ri['=']) ri = COK2.ruImages[ri['=']];     // a copy of the same member in another movie
    if (ri) {
      if (!this.ruRaw) this.ruRaw = new Map();
      if (!this.ruRaw.has(m.num)) {
        const raw = this.at(e.px).slice(), pitch = m.pitch;
        for (const p of ri) {
          const d = Bundle.fromBase64(p.d), rb = (p.w + 7) >> 3;
          for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
            const v = p.b ? d[y * rb + (x >> 3)] & (0x80 >> (x & 7)) : d[y * p.w + x], X = p.x + x, Y = p.y + y;
            if (m.depth === 1) { const i = Y * pitch + (X >> 3), b = 0x80 >> (X & 7); raw[i] = v ? raw[i] | b : raw[i] & ~b; }
            else raw[Y * pitch + X] = v;
          }
        }
        this.ruRaw.set(m.num, raw);
      }
      return { w, h, pitch: m.pitch, raw: this.ruRaw.get(m.num) };
    }
    return { w, h, pitch: m.pitch, raw: this.at(e.px) };
  }
  palette(num) {
    const e = this.j.cast[num];
    if (!e || e.clut === undefined) return null;
    const pal = [], hex = e.clut;
    for (let i = 0; i + 6 <= hex.length; i += 6) pal.push([parseInt(hex.substr(i, 2), 16), parseInt(hex.substr(i + 2, 2), 16), parseInt(hex.substr(i + 4, 2), 16)]);
    while (pal.length < 256) pal.push([0, 0, 0]);
    return pal;
  }
  sound(num) {
    const e = this.j.cast[num];
    if (!e || !e.snd) return null;
    return e.snd.ext ? { rate: e.snd.rate, samples: this.at(e.snd.at), ext: true } : { rate: e.snd.rate, samples: this.at(e.snd.at) };
  }
  score() {
    const frames = this._scoreFrames(this.j.score);
    // The English index has an unused third Politics page (Pol5).
    // Reuse page one's Next arrow only when the translation fills that page.
    if ((this.id === 'FINDFLDR/FINDE2' || this.id === 'FINDFLDR/FINDE_M') &&
        this.tr?.[this.id + ':249']) {
      const page = label => frames[this.j.labels[label]].sprites; // first frame after the marker
      const next = page('3-1').find(sp => sp.cast === 94);
      const second = page('3-2');
      second.splice(second.findIndex(sp => sp.ch === 8), 0, { ...next });
    }
    return frames;
  }
  filmloop(num) {
    const e = this.j.cast[num];
    return e && e.film ? this._scoreFrames(e.film) : [];
  }
  _scoreFrames(sc) {
    const out = [];
    let main = null, sp = new Map();
    sc.frames.forEach((e, i) => {
      if (e) {
        if (e.m) main = e.m;
        if (e.x || e.s) {
          sp = new Map(sp);
          if (e.x) for (const ch of e.x) sp.delete(ch);
          if (e.s) for (const s of e.s) sp.set(s[0], s);
        }
      }
      const f = { soundType1: main[0], transFlags: main[1], transChunk: main[2], tempo: main[3], transType: main[4],
        sound1: main[5], sound2: main[6], soundType2: main[7], script: main[8], palette: main[9],
        main: this.data.subarray(sc.main[0] + i * 40, sc.main[0] + i * 40 + 40), sprites: [] };
      for (const ch of [...sp.keys()].sort((a, b) => a - b)) {
        const s = sp.get(ch), o = {};
        BUNDLE_SPRITE_FIELDS.forEach((k, n) => { o[k] = s[n]; });
        o.trails = !!o.trails;
        f.sprites.push(o);
      }
      out.push(f);
    });
    return out;
  }
  labels() { return Object.assign({}, this.j.labels); }
  labelFrames() {
    if (!this.labelList) {
      this.labelList = this.j.labelFrames ? this.j.labelFrames.map((l) => [l[0], l[1]])
        : Object.entries(this.j.labels).map(([k, f]) => [f, k]).sort((a, b) => a[0] - b[0]);
      Object.freeze(this.labelList);
    }
    return this.labelList;
  }
  names() { return this.j.names.slice(); }
  scripts() {
    const names = this.names();
    const nm = (ids) => ids.map((i) => names[i]);
    return this.j.scripts.map((s) => {
      const key = this.id + ':' + (s.cast ? s.cast : 's' + s.number);
      const out = { number: s.number, cast: s.cast, flags: s.flags,
        factoryName: s.factory >= 0 ? names[s.factory] : null,
        vectors: s.vectors.slice(), properties: nm(s.properties), globals: nm(s.globals),
        literals: s.literals.map((l, i) => (typeof l === 'string' && l ? this.text(key + '#' + i, l) : l)), handlers: [] };
      s.handlers.forEach((h, i) => {
        const ops = [], byPos = new Map();
        let pos = 0;
        for (const o of h.ops) {
          const ins = { pos, op: o[0], arg: o[1], size: o[2] };
          if (o.length > 3) ins.ref = o[3];     // resolved name / literal / handler name (for reading and debugging)
          byPos.set(pos, ops.length);
          ops.push(ins);
          pos += o[2];
        }
        out.handlers.push({ name: h.name, unnamed: h.unnamed, index: i, code: this.at(h.code),
          args: nm(h.args), locals: nm(h.locals), globals: nm(h.globals), ops, byPos });
      });
      out.names = names;
      return out;
    });
  }
}
function bundleClone(v) { return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; }
