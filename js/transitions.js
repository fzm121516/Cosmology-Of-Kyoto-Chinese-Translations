'use strict';
const TRANS_W = 640, TRANS_H = 480;
const TRANS_NAMES = { 1: 'wipe right', 2: 'wipe left', 3: 'wipe down', 4: 'wipe up', 5: 'center out horizontal',
  6: 'edges in horizontal', 7: 'center out vertical', 8: 'edges in vertical', 9: 'center out square',
  10: 'edges in square', 23: 'dissolve pixels fast', 24: 'dissolve boxy rects', 25: 'dissolve boxy squares',
  26: 'dissolve patterns', 27: 'random rows', 28: 'random columns', 39: 'strips bottom build left',
  40: 'strips bottom build right', 50: 'dissolve bits fast', 51: 'dissolve pixels', 52: 'dissolve bits' };
const BAYER8 = (() => {
  const m = [[0, 2], [3, 1]];
  let b = m;
  for (let s = 2; s < 8; s *= 2) {
    const n = [];
    for (let y = 0; y < s * 2; y++) { n.push([]); for (let x = 0; x < s * 2; x++) n[y].push(4 * b[y % s][x % s] + m[Math.floor(y / s)][Math.floor(x / s)]); }
    b = n;
  }
  return b;          // 8x8, values 0..63
})();
function transRandom(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const TRANS_MAPS = new Map();
function transitionMap(type, chunk) {
  const key = type + ':' + chunk;
  if (TRANS_MAPS.has(key)) return TRANS_MAPS.get(key);
  const W = TRANS_W, H = TRANS_H, cx = W / 2, cy = H / 2;
  const thr = new Float32Array(W * H);
  const rnd = transRandom(type * 7919 + chunk);
  const blocks = (size, fn) => {           // one value per size x size block
    const bw = Math.ceil(W / size), bh = Math.ceil(H / size), v = new Float32Array(bw * bh);
    for (let i = 0; i < v.length; i++) v[i] = fn(i % bw, Math.floor(i / bw));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) thr[y * W + x] = v[Math.floor(y / size) * bw + Math.floor(x / size)];
  };
  const each = (fn) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) thr[y * W + x] = fn(x, y); };
  switch (type) {
    case 1: each((x) => x / W); break;
    case 2: each((x) => 1 - x / W); break;
    case 3: each((x, y) => y / H); break;
    case 4: each((x, y) => 1 - y / H); break;
    case 5: each((x) => Math.abs(x - cx) / cx); break;
    case 6: each((x) => 1 - Math.abs(x - cx) / cx); break;
    case 7: each((x, y) => Math.abs(y - cy) / cy); break;
    case 8: each((x, y) => 1 - Math.abs(y - cy) / cy); break;
    case 9: each((x, y) => Math.max(Math.abs(x - cx) / cx, Math.abs(y - cy) / cy)); break;
    case 10: each((x, y) => 1 - Math.max(Math.abs(x - cx) / cx, Math.abs(y - cy) / cy)); break;
    case 27: { const r = Array.from({ length: H }, rnd); each((x, y) => r[y]); break; }
    case 28: { const r = Array.from({ length: W }, rnd); each((x) => r[x]); break; }
    case 39: case 40: {                    // strips: columns of chunk*4 pixels, each built from the bottom, one after another
      const sw = Math.max(8, chunk * 4), n = Math.ceil(W / sw);
      each((x, y) => { let i = Math.floor(x / sw); if (type === 40) i = n - 1 - i; return (i + (1 - y / H)) / n; });
      break;
    }
    case 24: case 25: blocks(Math.max(4, chunk * 2), () => rnd()); break;
    case 26: {                             // dissolve patterns: ordered 8x8 pattern, coarser for bigger chunks
      const s = Math.max(1, Math.round(chunk / 8));
      each((x, y) => (BAYER8[Math.floor(y / s) % 8][Math.floor(x / s) % 8] + rnd() * 0.9) / 64);
      break;
    }
    default: blocks(Math.max(1, Math.min(4, chunk || 1)), () => rnd()); break;   // pixel/bit dissolves and the rest
  }
  TRANS_MAPS.set(key, thr);
  return thr;
}
function startTransition(from, to, type, quarters, chunk) {
  const W = TRANS_W, H = TRANS_H;
  const a = from.getContext('2d').getImageData(0, 0, W, H), b = to.getContext('2d').getImageData(0, 0, W, H);
  const dissolve = type === 26 || type >= 23 && type <= 25 || type >= 50;
  const dur = quarters > 0 ? quarters * 250 : (dissolve ? 350 : 250);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  return { a, b, thr: transitionMap(type, chunk), start: performance.now(), dur, out, img: out.getContext('2d').createImageData(W, H), lastT: -1 };
}
function stepTransition(tr, now) {
  let t = Math.min(1, (now - tr.start) / tr.dur);
  t = Math.round(t * 24) / 24;             // the original advanced in visible steps
  if (t === tr.lastT) return t >= 1;
  tr.lastT = t;
  const A = tr.a.data, B = tr.b.data, O = tr.img.data, thr = tr.thr;
  for (let p = 0, o = 0; p < thr.length; p++, o += 4) {
    const S = thr[p] < t ? B : A;
    O[o] = S[o]; O[o + 1] = S[o + 1]; O[o + 2] = S[o + 2]; O[o + 3] = 255;
  }
  tr.out.getContext('2d').putImageData(tr.img, 0, 0);
  return t >= 1;
}
