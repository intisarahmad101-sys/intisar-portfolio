// Resizes a photo for the website and prints the values to paste into content/projects.json.
//
//   npm run images -- path/to/photo.jpg walnut-desk                -> public/projects/walnut-desk-960.webp and -1440.webp
//   npm run images -- path/to/photo.jpg grain-oak --dir img         -> public/img/...
//
// Two sizes are written: a large one (1440 wide for landscape photos; narrower for tall photos, so
// the long side stays near 1620 px) and a small one two thirds of that width for phones.
// Photos are auto-rotated from their EXIF data, converted to sRGB and saved as WebP, which every
// current browser shows and which is about half the size of a JPEG (60-150 KB for the large size).
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { ROOT } from '../src/lib/content.js';

/** Large and small widths for a photo of the given size. Both are multiples of 12. */
export function widthsFor(width, height, maxWidth = 1440, maxLong = 1620) {
  const large = Math.min(maxWidth, width, Math.floor((maxLong * width) / height / 12) * 12);
  return [Math.round((large * 2) / 3), large];
}

export async function processImage(input, name, { dir = 'projects', quality = 74, maxWidth = 1440 } = {}) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Use a short name with lowercase letters, numbers and dashes, like "walnut-desk" (got "${name}")`);
  const outDir = join(ROOT, 'public', dir);
  mkdirSync(outDir, { recursive: true });
  const meta = await sharp(input).rotate().metadata();
  const w0 = meta.autoOrient?.width || meta.width;
  const h0 = meta.autoOrient?.height || meta.height;
  const written = [];
  for (const w of widthsFor(w0, h0, maxWidth)) {
    const file = join(outDir, `${name}-${w}.webp`);
    const info = await sharp(input)
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .toColorspace('srgb')
      .webp({ quality, effort: 6 })
      .toFile(file);
    written.push({ file, width: info.width, height: info.height, bytes: info.size });
  }
  const large = written[written.length - 1];
  return { written, base: `/${dir}/${name}`, size: [large.width, large.height] };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [input, name] = process.argv.slice(2);
  if (!input || !name) {
    console.error('Usage: npm run images -- path/to/photo.jpg short-name [--dir projects|img] [--quality 74] [--max-width 1440]');
    process.exit(1);
  }
  const flag = (f) => {
    const i = process.argv.indexOf(f);
    return i > -1 ? process.argv[i + 1] : undefined;
  };
  const opts = { dir: flag('--dir'), quality: flag('--quality') ? Number(flag('--quality')) : undefined, maxWidth: flag('--max-width') ? Number(flag('--max-width')) : undefined };
  const { written, base, size } = await processImage(resolve(input), name, Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)));
  for (const w of written) console.log(`${w.file}  ${w.width}x${w.height}  ${Math.round(w.bytes / 1024)} KB`);
  console.log('\nIn content/projects.json use:');
  console.log(JSON.stringify({ image: base, size }));
}
