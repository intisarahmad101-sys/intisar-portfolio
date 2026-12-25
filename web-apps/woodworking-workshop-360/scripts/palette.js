// Suggests the four brand colors from a logo file (SVG or PNG).
//
//   npm run palette -- path/to/logo.svg           print a suggestion
//   npm run palette -- path/to/logo.png --write   also save it to config/brand.json
//
// Primary is the most used dark color; accent the most used saturated color that stands
// apart from it; surface is the logo's own light color (or a pale tint); text a near-black.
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
  const all = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
  const ranked = all.filter((hex) => luminance(hex) > 0.004 && luminance(hex) < 0.6);
  if (!ranked.length) throw new Error('No usable colors found in the logo (it may be only black and white).');
  // Primary: the most used dark color (dark bands, header, footer).
  const primary = ranked.find((h) => luminance(h) < 0.05) || ranked.find((h) => luminance(h) < 0.2) || ranked[0];
  // Accent: the most used saturated color that stands apart from the primary (links, buttons, highlights).
  const accent = ranked.find((h) => h !== primary && contrast(h, primary) > 2.2 && saturation(h) > 0.25) || mix(primary, '#ffffff', 0.45);
  // Surface: a light color from the logo if it has one (warm paper, cream), else a pale tint of the primary.
  const light = all.find((h) => luminance(h) > 0.6 && luminance(h) < 0.95);
  const surface = light || mix(primary, '#ffffff', 0.92);
  // Text: near-black that leans toward the primary.
  const text = luminance(primary) < 0.02 ? mix(primary, '#000000', 0.1) : mix(primary, '#000000', 0.6);
  return { primary, accent, surface, text };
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
