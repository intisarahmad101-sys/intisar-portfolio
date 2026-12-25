// Resizes a photo for the website and prints the line to paste into content/projects.json.
//
//   npm run images -- path/to/photo.jpg walnut-desk                 -> public/projects/walnut-desk-960.jpg and -1440.jpg
//   npm run images -- path/to/photo.jpg workbench --dir img          -> public/img/...
//   npm run images -- path/to/photo.jpg hero --widths 960,1440,2560
//
// Photos are auto-rotated from their EXIF data, converted to sRGB and saved as progressive
// JPEGs small enough to load quickly on phones (about 150-300 KB at 1440 wide).
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { ROOT } from '../src/lib/content.js';

export async function processImage(input, name, { dir = 'projects', widths = [960, 1440], quality = 74 } = {}) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Use a short name with lowercase letters, numbers and dashes, like "walnut-desk" (got "${name}")`);
  const outDir = join(ROOT, 'public', dir);
  mkdirSync(outDir, { recursive: true });
  const meta = await sharp(input).rotate().metadata();
  const ratio = (meta.autoOrient?.height || meta.height) / (meta.autoOrient?.width || meta.width);
  const written = [];
  for (const w of widths) {
    const file = join(outDir, `${name}-${w}.jpg`);
    const info = await sharp(input)
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .toColorspace('srgb')
      .jpeg({ quality, mozjpeg: true, progressive: true })
      .toFile(file);
    written.push({ file, width: info.width, height: info.height, bytes: info.size });
  }
  return { written, ratio, base: `/${dir}/${name}` };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [input, name] = process.argv.slice(2);
  if (!input || !name) {
    console.error('Usage: npm run images -- path/to/photo.jpg short-name [--dir projects|img] [--widths 960,1440]');
    process.exit(1);
  }
  const flag = (f) => {
    const i = process.argv.indexOf(f);
    return i > -1 ? process.argv[i + 1] : undefined;
  };
  const widths = flag('--widths') ? flag('--widths').split(',').map(Number) : undefined;
  const { written, ratio, base } = await processImage(resolve(input), name, { dir: flag('--dir'), widths });
  for (const w of written) console.log(`${w.file}  ${w.width}x${w.height}  ${Math.round(w.bytes / 1024)} KB`);
  console.log('\nIn content/projects.json use:');
  console.log(JSON.stringify({ image: base, ratio: Math.round(ratio * 1000) / 1000 }));
}
