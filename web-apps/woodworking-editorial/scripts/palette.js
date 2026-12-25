// Suggests the four brand colors from a logo file (SVG or PNG).
//
//   npm run palette -- path/to/logo.svg           print a suggestion
//   npm run palette -- path/to/logo.png --write   also save it to config/brand.json
//
// Primary is the most used dark, saturated color; accent the most used color that is
// clearly different from it; surface is a very light tint of the primary; text a near-black.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { PNG } from 'pngjs';
import { ROOT } from '../src/lib/content.js';
import { parseHex, toHex, mix, luminance, contrast } from '../src/lib/brand.js';

function colorsFromSvg(text) {
  const counts = new Map();
  for (const m of text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const hex = toHex(parseHex(m[0]));
    counts.set(hex, (counts.get(hex) || 0) + 1);
  }
  return counts;
}

function colorsFromPng(buffer) {
  const png = PNG.sync.read(buffer);
  const counts = new Map();
  for (let i = 0; i < png.data.length; i += 4 * 3) {
    if (png.data[i + 3] < 200) continue; // skip transparent pixels
    // Round to 16 levels per channel so near-identical pixels group together.
    const rgb = [0, 1, 2].map((c) => Math.round(png.data[i + c] / 17) * 17);
    const hex = toHex(rgb);
    counts.set(hex, (counts.get(hex) || 0) + 1);
  }
  return counts;
}

function saturation(hex) {
  const [r, g, b] = parseHex(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

export function suggestPalette(counts) {
  const ranked = [...counts.entries()]
    .filter(([hex]) => luminance(hex) > 0.004 && luminance(hex) < 0.85)
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => hex);
  if (!ranked.length) throw new Error('No usable colors found in the logo (it may be only black and white).');
  const primary = ranked.find((h) => luminance(h) < 0.2) || ranked[0];
  const accent = ranked.find((h) => h !== primary && contrast(h, primary) > 2.2 && saturation(h) > 0.25) || mix(primary, '#ffffff', 0.45);
  return {
    primary,
    accent,
    surface: mix(primary, '#ffffff', 0.94),
    text: mix(primary, '#000000', 0.6),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2];
  if (!file) {
    console.error('Give a logo file: npm run palette -- path/to/logo.svg');
    process.exit(1);
  }
  const buf = readFileSync(file);
  const ext = extname(file).toLowerCase();
  if (ext !== '.svg' && ext !== '.png') {
    console.error('Use an SVG or PNG logo. Export JPG logos as PNG first.');
    process.exit(1);
  }
  const counts = ext === '.svg' ? colorsFromSvg(buf.toString('utf8')) : colorsFromPng(buf);
  const colors = suggestPalette(counts);
  console.log(JSON.stringify(colors, null, 2));
  if (process.argv.includes('--write')) {
    const path = join(ROOT, 'config', 'brand.json');
    const brand = JSON.parse(readFileSync(path, 'utf8'));
    brand.colors = colors;
    writeFileSync(path, JSON.stringify(brand, null, 2) + '\n');
    console.log('Saved to config/brand.json. Restart the server or rebuild to see it.');
  }
}
