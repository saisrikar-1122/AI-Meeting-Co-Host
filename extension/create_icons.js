/**
 * create_icons.js — Generates PNG icons for the AI Meeting Co-Host extension.
 *
 * Uses the 'canvas' npm package (server-side Canvas API for Node.js).
 * Run from the extension/ directory:
 *   npm install canvas
 *   node create_icons.js
 *
 * Outputs: icons/icon-16.png, icons/icon-48.png, icons/icon-128.png
 */

const { createCanvas } = require('canvas');
const fs   = require('fs');
const path = require('path');

const SIZES   = [16, 48, 128];
const OUT_DIR = path.join(__dirname, 'icons');

// ── Ensure output directory exists ────────────────────────────────────────────
if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log(`Created directory: ${OUT_DIR}`);
}

// ── Draw icon for each size ───────────────────────────────────────────────────
for (const size of SIZES) {
  const canvas = createCanvas(size, size);
  const ctx    = canvas.getContext('2d');
  const cx     = size / 2;
  const cy     = size / 2;
  const r      = size / 2;
  const scale  = size / 128; // Base design at 128px

  // ── 1. Background — deep indigo gradient circle ───────────────────────────
  const bgGrad = ctx.createRadialGradient(cx, cy * 0.7, r * 0.1, cx, cy, r);
  bgGrad.addColorStop(0,   '#5b4ef0');   // bright indigo
  bgGrad.addColorStop(0.6, '#3a2abf');   // mid indigo
  bgGrad.addColorStop(1,   '#1a0f6e');   // deep navy

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // ── 2. Inner glow ring ────────────────────────────────────────────────────
  if (size >= 48) {
    const ringGrad = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 0.95);
    ringGrad.addColorStop(0, 'rgba(255,255,255,0)');
    ringGrad.addColorStop(1, 'rgba(100, 160, 255, 0.18)');

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = ringGrad;
    ctx.fill();
  }

  // ── 3. Microphone icon ────────────────────────────────────────────────────
  // Draw a simple, clean mic glyph scaled to size
  ctx.fillStyle   = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth   = Math.max(1, 1.5 * scale);
  ctx.lineCap     = 'round';
  ctx.lineJoin    = 'round';

  if (size >= 48) {
    // Mic capsule body (rounded rectangle)
    const micW = 20 * scale;
    const micH = 30 * scale;
    const micX = cx - micW / 2;
    const micY = cy - micH / 2 - 8 * scale;
    const micR = micW / 2;

    ctx.beginPath();
    ctx.moveTo(micX + micR, micY);
    ctx.arcTo(micX + micW, micY, micX + micW, micY + micH, micR);
    ctx.arcTo(micX + micW, micY + micH, micX, micY + micH, micR);
    ctx.arcTo(micX, micY + micH, micX, micY, micR);
    ctx.arcTo(micX, micY, micX + micW, micY, micR);
    ctx.closePath();
    ctx.fill();

    // Arc / stand
    const arcY   = micY + micH + 1 * scale;
    const arcR   = micW * 0.9;
    ctx.beginPath();
    ctx.arc(cx, arcY, arcR, Math.PI, 0, false);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth   = Math.max(1.5, 2.5 * scale);
    ctx.stroke();

    // Vertical stem
    ctx.beginPath();
    ctx.moveTo(cx, arcY + arcR - 1 * scale);
    ctx.lineTo(cx, arcY + arcR + 8 * scale);
    ctx.stroke();

    // Horizontal base
    const baseHalf = micW * 0.6;
    ctx.beginPath();
    ctx.moveTo(cx - baseHalf, arcY + arcR + 8 * scale);
    ctx.lineTo(cx + baseHalf, arcY + arcR + 8 * scale);
    ctx.stroke();

    // Small electric spark / AI accent dot (top-right)
    const dotR = 4 * scale;
    const dotX = cx + micW / 2 - 1 * scale;
    const dotY = micY + 2 * scale;

    const dotGrad = ctx.createRadialGradient(dotX, dotY, 0, dotX, dotY, dotR);
    dotGrad.addColorStop(0, '#7df9ff');   // cyan core
    dotGrad.addColorStop(1, '#4fc3f7');

    ctx.beginPath();
    ctx.arc(dotX, dotY, dotR, 0, Math.PI * 2);
    ctx.fillStyle = dotGrad;
    ctx.fill();
  } else {
    // 16px — simplified: just a filled circle with a mic-like notch
    // (anything smaller than 48px needs a very simple glyph)
    const dotR = r * 0.35;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.1, dotR, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.15, r * 0.5, Math.PI, 0, false);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth   = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.65);
    ctx.lineTo(cx, cy + r * 0.85);
    ctx.stroke();
  }

  // ── 4. Save ───────────────────────────────────────────────────────────────
  const outPath = path.join(OUT_DIR, `icon-${size}.png`);
  const buffer  = canvas.toBuffer('image/png');
  fs.writeFileSync(outPath, buffer);
  console.log(`✅  Wrote ${outPath}  (${size}x${size})`);
}

console.log('\nAll icons generated successfully. Load the extension in Chrome.');
