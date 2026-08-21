/**
 * create_icons_svg.js — Fallback icon generator using pure SVG (no native deps).
 *
 * Writes SVG icons. To convert to PNG for Chrome, you have two options:
 *
 * Option A (recommended): Use this script to generate SVG, then convert:
 *   npm install sharp
 *   node create_icons_sharp.js
 *
 * Option B: Just use the SVGs — Chrome accepts PNG but you can reference SVG
 *   in your manifest via the "icons" field... actually Chrome requires PNG.
 *   Use create_icons.js (needs canvas) or create_icons_sharp.js (needs sharp).
 *
 * This script generates the SVG source so you can use any converter you like.
 */

const fs   = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, 'icons');
if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

function makeSVG(size) {
  const r    = size / 2;
  const cx   = r;
  const cy   = r;
  const sc   = size / 128;

  // Mic capsule dimensions
  const micW   = Math.round(22 * sc);
  const micH   = Math.round(34 * sc);
  const micX   = Math.round(cx - micW / 2);
  const micY   = Math.round(cy - micH / 2 - 8 * sc);
  const micRad = Math.round(micW / 2);

  // Arc base
  const arcY  = micY + micH + Math.round(2 * sc);
  const arcRx = Math.round(micW * 0.9);
  const stemEnd = Math.round(arcRx + 8 * sc);

  // AI dot
  const dotR = Math.round(5 * sc);
  const dotX = micX + micW - 1;
  const dotY = micY + 1;

  // Stem / base
  const baseHalf = Math.round(micW * 0.6);
  const stemY1   = Math.round(arcY + arcRx - 1);
  const stemY2   = Math.round(arcY + stemEnd);
  const sw       = Math.max(1.5, Math.round(2.5 * sc * 10) / 10);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <!-- Background gradient -->
    <radialGradient id="bg" cx="50%" cy="35%" r="65%">
      <stop offset="0%"   stop-color="#5b4ef0"/>
      <stop offset="60%"  stop-color="#3a2abf"/>
      <stop offset="100%" stop-color="#1a0f6e"/>
    </radialGradient>
    <!-- AI dot gradient -->
    <radialGradient id="dot" cx="30%" cy="30%" r="70%">
      <stop offset="0%"   stop-color="#7df9ff"/>
      <stop offset="100%" stop-color="#4fc3f7"/>
    </radialGradient>
  </defs>

  <!-- Background circle -->
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#bg)"/>

  <!-- Microphone capsule (rounded rect) -->
  <rect
    x="${micX}" y="${micY}"
    width="${micW}" height="${micH}"
    rx="${micRad}" ry="${micRad}"
    fill="white"
  />

  <!-- Mic arc stand -->
  <path
    d="M ${Math.round(cx - arcRx)} ${arcY} A ${arcRx} ${arcRx} 0 0 0 ${Math.round(cx + arcRx)} ${arcY}"
    fill="none" stroke="white" stroke-width="${sw}" stroke-linecap="round"
  />

  <!-- Vertical stem -->
  <line
    x1="${cx}" y1="${stemY1}"
    x2="${cx}" y2="${stemY2}"
    stroke="white" stroke-width="${sw}" stroke-linecap="round"
  />

  <!-- Horizontal base -->
  <line
    x1="${cx - baseHalf}" y1="${stemY2}"
    x2="${cx + baseHalf}" y2="${stemY2}"
    stroke="white" stroke-width="${sw}" stroke-linecap="round"
  />

  <!-- AI accent dot (top right of capsule) -->
  <circle cx="${dotX}" cy="${dotY}" r="${dotR}" fill="url(#dot)"/>
</svg>`;
}

const SIZES = [16, 48, 128];

for (const size of SIZES) {
  const svg     = makeSVG(size);
  const svgPath = path.join(OUT_DIR, `icon-${size}.svg`);
  fs.writeFileSync(svgPath, svg, 'utf8');
  console.log(`✅  SVG written: ${svgPath}`);
}

console.log('\nSVG icons created. To convert to PNG, run:');
console.log('  npm install sharp && node create_icons_sharp.js');
