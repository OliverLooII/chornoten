#!/usr/bin/env node
// Erzeugt die App-Symbole (PNG) ohne Zusatzprogramme:  node werkzeuge/make-icons.js
// Motiv: Notenblatt, eine Notenzeile gelb markiert, darauf zwei Achtelnoten.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.resolve(__dirname, '..', 'app', 'icons');
const NAVY = [31, 58, 95], PAPER = [255, 253, 247], LINE = [150, 160, 178], HL = [255, 213, 74], INK = [24, 40, 66];

function inRRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function inEllipse(x, y, cx, cy, rx, ry, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const dx = x - cx, dy = y - cy, u = dx * c + dy * s, v = -dx * s + dy * c;
  return (u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1;
}
function inPoly(x, y, pts) {
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const cr = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cr !== 0) { const sg = Math.sign(cr); if (sign && sg !== sign) return false; sign = sg; }
  }
  return true;
}

// Farbe an einer Stelle (Koordinaten im 512er-Raster); scale = Größe des Motivs, rounded = Ecken rund
function colorAt(X, Y, scale, rounded) {
  if (rounded && !inRRect(X, Y, 0, 0, 512, 512, 112)) return null;
  const x = 256 + (X - 256) / scale, y = 256 + (Y - 256) / scale;
  let col = NAVY;
  if (inRRect(x, y, 104, 84, 408, 428, 30)) col = PAPER;
  if (inRRect(x, y, 122, 186, 390, 338, 18)) col = HL;
  for (const ly of [200, 232, 264, 296, 328]) if (x >= 136 && x <= 376 && Math.abs(y - ly) <= 3.6) col = LINE;
  if (inEllipse(x, y, 196, 300, 31, 23, -22) || inEllipse(x, y, 302, 268, 31, 23, -22)) col = INK;
  if ((x >= 215 && x <= 227 && y >= 140 && y <= 300) || (x >= 321 && x <= 333 && y >= 112 && y <= 268)) col = INK;
  if (inPoly(x, y, [[215, 140], [333, 112], [333, 144], [215, 172]])) col = INK;
  return col;
}

function render(size, scale, rounded) {
  const buf = Buffer.alloc(size * size * 4), SS = 4;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = colorAt(((px + (sx + 0.5) / SS) / size) * 512, ((py + (sy + 0.5) / SS) / size) * 512, scale, rounded);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
        }
      }
      const i = (py * size + px) * 4;
      if (a) { buf[i] = Math.round(r / a); buf[i + 1] = Math.round(g / a); buf[i + 2] = Math.round(b / a); }
      buf[i + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  return encodePNG(size, size, buf);
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const stride = w * 4 + 1, raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) { raw[y * stride] = 0; rgba.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(OUT, { recursive: true });
const jobs = [
  ['icon-192.png', 192, 1, true],
  ['icon-512.png', 512, 1, true],
  ['icon-maskable-512.png', 512, 0.84, false],
  ['apple-touch-icon.png', 180, 0.92, false],
  ['favicon-32.png', 32, 1.12, true],
];
for (const [name, size, scale, rounded] of jobs) {
  fs.writeFileSync(path.join(OUT, name), render(size, scale, rounded));
  console.log('geschrieben:', name);
}
