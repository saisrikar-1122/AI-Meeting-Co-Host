/**
 * create_icons_pure.js — Zero-dependency PNG icon generator.
 *
 * Generates icon-16.png, icon-48.png, icon-128.png using a hand-rolled
 * PNG encoder that only uses Node.js builtins (zlib, fs, Buffer).
 *
 * Run: node create_icons_pure.js
 *
 * Design: Deep indigo gradient circle with white microphone glyph
 * and a cyan AI accent dot.
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT_DIR = path.join(__dirname, 'icons');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

// ── PNG helpers ───────────────────────────────────────────────────────────────

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  const table = crc32.table || (crc32.table = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) c = (c & 1) ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[i] = c;
    }
    return t;
  })());
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len       = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crcData   = Buffer.concat([typeBytes, data]);
  const crcBuf    = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(crcData));
  return Buffer.concat([len, crcData, crcBuf]);
}

function makePNG(width, height, pixels) {
  // pixels: Uint8Array of RGBA values, length = width * height * 4

  // IHDR
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width,  0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8]  = 8;   // bit depth
  ihdrData[9]  = 2;   // color type: RGB (we'll use 6 = RGBA below)
  ihdrData[9]  = 6;   // RGBA
  ihdrData[10] = 0;   // compression
  ihdrData[11] = 0;   // filter
  ihdrData[12] = 0;   // interlace

  // Raw image data with filter bytes
  const raw = Buffer.alloc((1 + width * 4) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter type: None
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = y * (width * 4 + 1) + 1 + x * 4;
      raw[dst]     = pixels[src];
      raw[dst + 1] = pixels[src + 1];
      raw[dst + 2] = pixels[src + 2];
      raw[dst + 3] = pixels[src + 3];
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), // PNG signature
    chunk('IHDR', ihdrData),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── Pixel drawing helpers ─────────────────────────────────────────────────────

function setPixel(pixels, width, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= width) return;
  const i = (y * width + x) * 4;
  // Alpha-blend over existing pixel
  const srcA = a / 255;
  const dstA = pixels[i + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA === 0) return;
  pixels[i]     = Math.round((r * srcA + pixels[i]     * dstA * (1 - srcA)) / outA);
  pixels[i + 1] = Math.round((g * srcA + pixels[i + 1] * dstA * (1 - srcA)) / outA);
  pixels[i + 2] = Math.round((b * srcA + pixels[i + 2] * dstA * (1 - srcA)) / outA);
  pixels[i + 3] = Math.round(outA * 255);
}

// Anti-aliased filled circle
function fillCircle(pixels, size, cx, cy, radius, colorFn) {
  const x0 = Math.max(0, Math.floor(cx - radius - 1));
  const x1 = Math.min(size - 1, Math.ceil(cx  + radius + 1));
  const y0 = Math.max(0, Math.floor(cy - radius - 1));
  const y1 = Math.min(size - 1, Math.ceil(cy  + radius + 1));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx   = x - cx;
      const dy   = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const aa   = Math.max(0, Math.min(1, radius - dist + 0.5));
      if (aa <= 0) continue;
      const [r, g, b] = colorFn(dx, dy, dist);
      setPixel(pixels, size, x, y, r, g, b, Math.round(aa * 255));
    }
  }
}

// Anti-aliased filled rectangle with rounded corners
function fillRoundRect(pixels, size, rx, ry, rw, rh, cornerR, r, g, b) {
  for (let y = Math.floor(ry); y <= Math.ceil(ry + rh); y++) {
    for (let x = Math.floor(rx); x <= Math.ceil(rx + rw); x++) {
      // Distance to nearest rounded-rect edge
      const cx2 = Math.max(rx + cornerR, Math.min(rx + rw - cornerR, x));
      const cy2 = Math.max(ry + cornerR, Math.min(ry + rh - cornerR, y));
      const dist = Math.sqrt((x - cx2) ** 2 + (y - cy2) ** 2);
      const aa   = Math.max(0, Math.min(1, cornerR - dist + 0.5));
      if (aa <= 0) continue;
      setPixel(pixels, size, x, y, r, g, b, Math.round(aa * 255));
    }
  }
}

// Anti-aliased line
function drawLine(pixels, size, x0, y0, x1, y1, r, g, b, width = 1.5) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return;
  const nx = -dy / len, ny = dx / len;
  const steps = Math.ceil(len * 2);

  for (let s = 0; s <= steps; s++) {
    const t  = s / steps;
    const px = x0 + dx * t;
    const py = y0 + dy * t;
    const hw = width / 2;

    for (let w = -hw - 1; w <= hw + 1; w++) {
      const qx = px + nx * w;
      const qy = py + ny * w;
      const aa = Math.max(0, Math.min(1, hw - Math.abs(w) + 0.5));
      if (aa <= 0) continue;
      setPixel(pixels, size, Math.round(qx), Math.round(qy), r, g, b, Math.round(aa * 255));
    }
  }
}

// Semi-circle arc (open top/bottom half)
function drawArc(pixels, size, cx, cy, radius, startAngle, endAngle, r, g, b, lineWidth = 1.5) {
  const steps = Math.max(50, Math.ceil(radius * Math.PI * 2));
  const da    = (endAngle - startAngle) / steps;

  for (let s = 0; s <= steps; s++) {
    const angle = startAngle + da * s;
    const px    = cx + Math.cos(angle) * radius;
    const py    = cy + Math.sin(angle) * radius;

    const px2 = cx + Math.cos(angle + da) * radius;
    const py2 = cy + Math.sin(angle + da) * radius;
    drawLine(pixels, size, px, py, px2, py2, r, g, b, lineWidth);
  }
}

// ── Icon drawing ──────────────────────────────────────────────────────────────

function drawIcon(size) {
  const pixels = new Uint8Array(size * size * 4); // RGBA, transparent initially
  const cx = size / 2;
  const cy = size / 2;
  const r  = size / 2;
  const sc = size / 128;

  // ── 1. Background gradient circle ─────────────────────────────────────────
  fillCircle(pixels, size, cx, cy, r, (dx, dy, dist) => {
    // Radial gradient: bright indigo center → deep navy edge
    const t  = dist / r;
    const t2 = Math.max(0, Math.min(1, t));
    // Lerp colors: #5b4ef0 (91,78,240) → #1a0f6e (26,15,110)
    return [
      Math.round(91  + (26  - 91)  * t2),
      Math.round(78  + (15  - 78)  * t2),
      Math.round(240 + (110 - 240) * t2),
    ];
  });

  if (size >= 48) {
    // ── 2. Mic capsule ───────────────────────────────────────────────────────
    const micW   = 22 * sc;
    const micH   = 34 * sc;
    const micX   = cx - micW / 2;
    const micY   = cy - micH / 2 - 8 * sc;
    const micRad = micW / 2;

    fillRoundRect(pixels, size, micX, micY, micW, micH, micRad, 255, 255, 255);

    // ── 3. Arc stand ─────────────────────────────────────────────────────────
    const arcCY  = micY + micH + 2 * sc;
    const arcR   = micW * 0.9;
    const sw     = Math.max(1.5, 2.5 * sc);
    drawArc(pixels, size, cx, arcCY, arcR, Math.PI, 0, 255, 255, 255, sw);

    // ── 4. Vertical stem ─────────────────────────────────────────────────────
    const stemX  = cx;
    const stemY1 = arcCY + arcR - 1 * sc;
    const stemY2 = arcCY + arcR + 9 * sc;
    drawLine(pixels, size, stemX, stemY1, stemX, stemY2, 255, 255, 255, sw);

    // ── 5. Horizontal base ───────────────────────────────────────────────────
    const bH = micW * 0.6;
    drawLine(pixels, size, cx - bH, stemY2, cx + bH, stemY2, 255, 255, 255, sw);

    // ── 6. Cyan AI accent dot ────────────────────────────────────────────────
    const dotR = 5 * sc;
    const dotX = micX + micW - 1;
    const dotY = micY + 1;
    fillCircle(pixels, size, dotX, dotY, dotR, (dx, dy, dist) => {
      const t = dist / dotR;
      // #7df9ff (125,249,255) → #4fc3f7 (79,195,247)
      return [
        Math.round(125 + (79  - 125) * t),
        Math.round(249 + (195 - 249) * t),
        Math.round(255 + (247 - 255) * t),
      ];
    });

  } else {
    // ── 16px — simplified mic: small capsule + mini arc ──────────────────────
    const dotR  = r * 0.35;
    const capX  = cx - dotR;
    const capY  = cy - r * 0.55;
    const capW  = dotR * 2;
    const capH  = dotR * 2.2;
    fillRoundRect(pixels, size, capX, capY, capW, capH, dotR, 255, 255, 255);

    const arcCY = capY + capH + 0.5;
    const arcRa = dotR * 0.9;
    drawArc(pixels, size, cx, arcCY, arcRa, Math.PI, 0, 255, 255, 255, 1.2);
    drawLine(pixels, size, cx, arcCY + arcRa - 0.5, cx, arcCY + arcRa + 2, 255, 255, 255, 1.2);
  }

  return pixels;
}

// ── Generate all sizes ────────────────────────────────────────────────────────

const SIZES = [16, 48, 128];

for (const size of SIZES) {
  const pixels = drawIcon(size);
  const png    = makePNG(size, size, pixels);
  const out    = path.join(OUT_DIR, `icon-${size}.png`);
  fs.writeFileSync(out, png);
  console.log(`✅  ${out}  (${size}x${size}, ${png.length} bytes)`);
}

console.log('\nAll PNG icons generated with zero dependencies!');
console.log('Load the extension folder in Chrome: chrome://extensions → Load unpacked');
