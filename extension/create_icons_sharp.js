/**
 * create_icons_sharp.js — PNG icon generator using 'sharp' (no node-gyp needed on most systems).
 * Run: npm install sharp && node create_icons_sharp.js
 *
 * Converts the SVG icons (created by create_icons_svg.js) to PNG.
 */

const sharp = require('sharp');
const fs    = require('fs');
const path  = require('path');

const ICON_DIR = path.join(__dirname, 'icons');
const SIZES    = [16, 48, 128];

(async () => {
  for (const size of SIZES) {
    const svgPath = path.join(ICON_DIR, `icon-${size}.svg`);
    const pngPath = path.join(ICON_DIR, `icon-${size}.png`);

    if (!fs.existsSync(svgPath)) {
      console.error(`❌  SVG not found: ${svgPath}`);
      console.error('    Run: node create_icons_svg.js first');
      process.exit(1);
    }

    await sharp(svgPath)
      .resize(size, size)
      .png()
      .toFile(pngPath);

    console.log(`✅  ${pngPath}  (${size}x${size})`);
  }

  console.log('\nAll PNG icons generated!');
  console.log('You can now load the extension in Chrome (chrome://extensions → Load unpacked).');
})().catch((err) => {
  console.error('Error generating icons:', err.message);
  process.exit(1);
});
