'use strict';
// Draws the app icon (rounded gradient square with a git-branch glyph) as PNG/ICO, no image files needed.
const zlib = require('zlib');

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(S, px) {
  const raw = Buffer.alloc((S * 4 + 1) * S);
  for (let y = 0; y < S; y++) { raw[y * (S * 4 + 1)] = 0; px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function makeIconPng(S) {
  const SS = 4, R = 0.23, H = 0.47;
  const nodes = [[0.36, 0.29], [0.36, 0.71], [0.66, 0.35]];
  const segs = [[0.36, 0.29, 0.36, 0.71], [0.66, 0.35, 0.66, 0.45], [0.66, 0.45, 0.36, 0.63]];
  const px = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const u = (x + (sx + 0.5) / SS) / S, v = (y + (sy + 0.5) / SS) / S;
      const qx = Math.abs(u - 0.5) - (H - R), qy = Math.abs(v - 0.5) - (H - R);
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R;
      if (d > 0) continue;
      let glyph = false;
      for (const [ax, ay, bx, by] of segs) if (segDist(u, v, ax, ay, bx, by) < 0.045) glyph = true;
      for (const [nx, ny] of nodes) if (Math.hypot(u - nx, v - ny) < 0.085) glyph = true;
      if (glyph) { r += 255; g += 255; b += 255; }
      else { const t = (u + v) / 2; r += 139 + (59 - 139) * t; g += 92 + (130 - 92) * t; b += 246; }
      a += 255;
    }
    const n = SS * SS, i = (y * S + x) * 4, cov = a / n / 255;
    px[i] = cov ? r / n / cov : 0; px[i + 1] = cov ? g / n / cov : 0; px[i + 2] = cov ? b / n / cov : 0; px[i + 3] = a / n;
  }
  return encodePng(S, px);
}
function makeIco(sizes) {
  const pngs = sizes.map(makeIconPng);
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = head.length;
  pngs.forEach((p, i) => {
    const s = sizes[i], o = 6 + 16 * i;
    head[o] = s >= 256 ? 0 : s; head[o + 1] = s >= 256 ? 0 : s;
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(p.length, o + 8); head.writeUInt32LE(off, o + 12);
    off += p.length;
  });
  return Buffer.concat([head, ...pngs]);
}
module.exports = { makeIconPng, makeIco };
