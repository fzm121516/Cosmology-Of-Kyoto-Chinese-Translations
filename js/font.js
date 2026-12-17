'use strict';
const MACROMAN = (() => {
  const m = new Map();
  try { const dec = new TextDecoder('macintosh'); for (let i = 128; i < 256; i++) { const ch = dec.decode(new Uint8Array([i])); if (!m.has(ch)) m.set(ch, i); } } catch (_) {}
  return m;
})();
const WIN1252 = (() => {
  const m = new Map(), dec = new TextDecoder('windows-1252');
  for (let i = 32; i < 256; i++) { const ch = dec.decode(new Uint8Array([i])); if (!m.has(ch)) m.set(ch, i); }
  return m;
})();
const MACRON = new Map([['ō', 0xF4], ['ū', 0xFB], ['Ō', 0xD6], ['Ū', 0xDC]]);
class BitmapFont {
  constructor(name, sizes) { this.name = name; this.sizes = sizes; this.cache = new Map(); }
  static parseFon(name, b) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const ne = dv.getUint32(0x3c, true), rt = ne + dv.getUint16(ne + 0x24, true), shift = dv.getUint16(rt, true);
    let p = rt + 2;
    const res = [];
    for (;;) {
      const t = dv.getUint16(p, true); if (!t) break;
      const cnt = dv.getUint16(p + 2, true); p += 8;
      for (let i = 0; i < cnt; i++) { if (t === 0x8008) res.push([dv.getUint16(p, true) << shift, dv.getUint16(p + 2, true) << shift]); p += 12; }
    }
    const sizes = res.map(([off]) => {
      const f = new DataView(b.buffer, b.byteOffset + off);
      const ver = f.getUint16(0, true), pts = f.getUint16(0x44, true), ascent = f.getUint16(0x4a, true);
      const height = f.getUint16(0x58, true), first = f.getUint8(0x5f), last = f.getUint8(0x60);
      const entry = ver >= 0x300 ? 6 : 4, table = ver >= 0x300 ? 0x94 : 0x76;
      const glyphs = new Map();
      for (let c = first; c <= last; c++) {
        const e = table + (c - first) * entry, w = f.getUint16(e, true);
        const o = ver >= 0x300 ? f.getUint32(e + 2, true) : f.getUint16(e + 2, true);
        const bits = new Uint8Array(w * height);
        for (let bc = 0; bc < Math.ceil(w / 8); bc++) for (let y = 0; y < height; y++) {
          const byte = f.getUint8(o + bc * height + y);
          for (let bit = 0; bit < 8 && bc * 8 + bit < w; bit++) if (byte & (0x80 >> bit)) bits[y * w + bc * 8 + bit] = 1;
        }
        glyphs.set(c, { w, bits });
      }
      const filler = glyphs.get(0x81);
      return { pts, height, ascent, glyphs, filler };
    }).sort((a, b) => a.pts - b.pts);
    return new BitmapFont(name, sizes);
  }
  addGlyphs(set) {
    for (const [pts, chars] of Object.entries(set)) {
      const sz = this.sizes.find((s) => s.pts === Number(pts));
      if (!sz) continue;
      for (const [ch, g] of Object.entries(chars)) {
        const bits = new Uint8Array(g.w * sz.height);
        g.rows.forEach((row, y) => { for (let x = 0; x < g.w; x++) if (row[x] === '#') bits[y * g.w + x] = 1; });
        sz.glyphs.set(ch, { w: g.w, bits });
      }
    }
    this.cache.clear();
  }
  size(pt) {
    let best = this.sizes[0];
    for (const s of this.sizes) if (s.height <= pt) best = s;
    return best;
  }
  glyph(sz, ch) {
    if (sz.glyphs.has(ch)) return sz.glyphs.get(ch);
    const cc = ch.charCodeAt(0);
    if (cc < 128 && sz.glyphs.has(cc)) return sz.glyphs.get(cc);
    const ok = (code) => {
      const g = code !== undefined && sz.glyphs.get(code);
      if (!g) return null;
      const f = sz.filler;
      if (f && (g === f || (g.w === f.w && g.bits.every((v, i) => v === f.bits[i])))) return null;
      return g;
    };
    return ok(MACRON.get(ch)) || ok(MACROMAN.get(ch)) || ok(WIN1252.get(ch)) || sz.glyphs.get(63);     // '?'
  }
  width(text, pt) { const sz = this.size(pt); let w = 0; for (const ch of text) { const g = this.glyph(sz, ch); w += g ? g.w : 0; } return w; }
  glyphCanvas(sz, ch, rgb) {
    const key = sz.pts + ':' + ch + ':' + rgb;
    let c = this.cache.get(key);
    if (c) return c;
    const g = this.glyph(sz, ch);
    if (!g || !g.w) { this.cache.set(key, null); return null; }
    c = document.createElement('canvas'); c.width = g.w; c.height = sz.height;
    const x = c.getContext('2d'), img = x.createImageData(g.w, sz.height), [r, gg, b] = rgb.split(',').map(Number);
    for (let i = 0; i < g.bits.length; i++) if (g.bits[i]) { img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255; }
    x.putImageData(img, 0, 0);
    this.cache.set(key, c);
    return c;
  }
  draw(ctx, text, x, y, pt, rgb) {
    const sz = this.size(pt);
    for (const ch of text) {
      const c = this.glyphCanvas(sz, ch, rgb);
      if (c) ctx.drawImage(c, Math.round(x), Math.round(y));
      const g = this.glyph(sz, ch);
      x += g ? g.w : 0;
    }
    return x;
  }
}
function layoutLines(text, width, measure) {
  const out = [];
  for (const para of String(text).split(/\r\n|\r|\n/)) {
    if (!para) { out.push({ text: '', start: 0 }); continue; }
    let line = '';
    for (const part of para.split(/(\s+)/)) {
      if (!part) continue;
      const test = line + part;
      if (line && measure(test.trimEnd()) > width) {
        out.push({ text: line.trimEnd() });
        line = part.trimStart();
      } else line = test;
      while (line && !/\s/.test(line) && measure(line) > width && line.length > 1) {
        let k = -1;
        for (let i = line.length - 1; i > 1; i--) if (line[i - 1] === '-' && measure(line.slice(0, i)) <= width) { k = i; break; }
        if (k < 0) {
          k = line.length - 1; while (k > 1 && measure(line.slice(0, k)) > width) k--;
          if (k > 1 && /^[、。，．・：；？！ー」』）】〕〉》ぁぃぅぇぉっゃゅょァィゥェォッャュョ”’]/.test(line.slice(k))) k--;
          if (k > 1 && /[「『（【〔〈《“‘]$/.test(line.slice(0, k))) k--;
        }
        out.push({ text: line.slice(0, k) }); line = line.slice(k);
      }
    }
    out.push({ text: line });
  }
  return out;
}
