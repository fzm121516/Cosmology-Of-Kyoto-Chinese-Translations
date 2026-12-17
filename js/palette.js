'use strict';
function builtinPalette(id) {
  if (id === -3) { const p = []; for (let i = 0; i < 256; i++) p.push([255 - i, 255 - i, 255 - i]); return p; }
  if (id === -2) {
    const p = [[255, 255, 255]];
    for (let i = 1; i < 255; i++) {
      const h = (i - 1) / 254 * 6, k = Math.floor(h), f = h - k, q = 1 - f;
      const c = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][k % 6];
      p.push(c.map((v) => Math.round(v * 255)));
    }
    p.push([0, 0, 0]);
    return p;
  }
  return macSystemPalette();
}
function macSystemPalette() {
  const pal = [];
  const lv = [0xff, 0xcc, 0x99, 0x66, 0x33, 0x00];
  for (const r of lv) for (const g of lv) for (const b of lv) pal.push([r, g, b]);
  pal.length = 215;
  const ramp = [0xee, 0xdd, 0xbb, 0xaa, 0x88, 0x77, 0x55, 0x44, 0x22, 0x11];
  for (const c of ramp) pal.push([c, 0, 0]);
  for (const c of ramp) pal.push([0, c, 0]);
  for (const c of ramp) pal.push([0, 0, c]);
  for (const c of ramp) pal.push([c, c, c]);
  pal.push([0, 0, 0]);
  return pal;
}
