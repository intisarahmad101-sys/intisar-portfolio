// Renders every page to plain HTML for static hosting (GitHub Pages, Netlify, S3).
// All links are relative, so the output works from any sub-folder.
// The quote form validates in the browser but sends nothing ("Demo: nothing was sent").
//
// Usage: npm run build:static [-- --out <dir>] [--shared-pano <scene>=<relative-folder>/ ...]
//   --shared-pano points one scene's 360° photos at a folder that already holds them (relative
//   to the site root), so the big files are not copied. That folder needs <file>-3k.jpg and <file>-6k.jpg.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ejs from 'ejs';
import { ROOT, loadContent } from '../src/lib/content.js';
import { brandCss } from '../src/lib/brand.js';
import { PAGES, pageLocals } from '../src/app.js';

export async function buildStatic(outDir = join(ROOT, 'dist'), { sharedPano = {} } = {}) {
  const content = loadContent();
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const skip = Object.keys(sharedPano).map((id) => join(ROOT, 'public', 'pano', content.site.walk.scenes[id].file + '-'));
  cpSync(join(ROOT, 'public'), outDir, { recursive: true, filter: (src) => !skip.some((s) => src.startsWith(s)) });
  cpSync(join(ROOT, 'src', 'lib', 'validate.js'), join(outDir, 'js', 'validate.js'));
  writeFileSync(join(outDir, 'css', 'brand.css'), brandCss(content.brand, '../fonts/'));

  const targets = [
    ...PAGES.map((p) => ({ id: p.id, view: p.view, path: p.path })),
    { id: 'thanks', view: 'thanks', path: '/contact/thanks' },
  ];
  const written = [];
  for (const t of targets) {
    const depth = t.path === '/' ? 0 : t.path.split('/').filter(Boolean).length;
    const locals = pageLocals(content, t.id, { isStatic: true, depth, path: t.path, sharedPano });
    const html = await ejs.renderFile(join(ROOT, 'views', 'pages', `${t.view}.ejs`), locals, { async: false });
    const dir = join(outDir, ...t.path.split('/').filter(Boolean));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html);
    written.push(join(dir, 'index.html'));
  }
  // 404 page sits at the root, so it uses depth 0 links.
  const notFound = await ejs.renderFile(join(ROOT, 'views', 'pages', '404.ejs'), pageLocals(content, 'notFound', { isStatic: true, depth: 0, path: '/404', sharedPano }));
  writeFileSync(join(outDir, '404.html'), notFound);
  written.push(join(outDir, '404.html'));
  return written;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const i = process.argv.indexOf('--out');
  const out = i > -1 ? resolve(process.argv[i + 1]) : join(ROOT, 'dist');
  const sharedPano = {};
  process.argv.forEach((a, k) => {
    if (a === '--shared-pano') {
      const [id, folder] = process.argv[k + 1].split('=');
      sharedPano[id] = folder;
    }
  });
  const files = await buildStatic(out, { sharedPano });
  console.log(`Wrote ${files.length} pages to ${out}`);
}
