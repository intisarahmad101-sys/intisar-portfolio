// Renders every page to plain HTML for static hosting (GitHub Pages, Netlify, S3).
// All links are relative, so the output works from any sub-folder.
// The quote form validates in the browser but sends nothing ("Demo: nothing was sent").
//
// Usage: npm run build:static [-- --out <dir>]
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ejs from 'ejs';
import { ROOT, loadContent } from '../src/lib/content.js';
import { brandCss } from '../src/lib/brand.js';
import { PAGES, pageLocals } from '../src/app.js';

export async function buildStatic(outDir = join(ROOT, 'dist')) {
  const content = loadContent();
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  cpSync(join(ROOT, 'public'), outDir, { recursive: true });
  cpSync(join(ROOT, 'src', 'lib', 'validate.js'), join(outDir, 'js', 'validate.js'));
  writeFileSync(join(outDir, 'css', 'brand.css'), brandCss(content.brand, '../fonts/'));

  const targets = [
    ...PAGES.map((p) => ({ id: p.id, view: p.view, path: p.path })),
    { id: 'thanks', view: 'thanks', path: '/contact/thanks' },
    ...content.projects.map((p) => ({ id: 'project', view: 'project', path: `/work/${p.slug}`, project: p })),
  ];
  const written = [];
  for (const t of targets) {
    const depth = t.path === '/' ? 0 : t.path.split('/').filter(Boolean).length;
    const locals = pageLocals(content, t.id, { isStatic: true, depth, path: t.path, project: t.project || null });
    const html = await ejs.renderFile(join(ROOT, 'views', 'pages', `${t.view}.ejs`), locals, { async: false });
    const dir = join(outDir, ...t.path.split('/').filter(Boolean));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html);
    written.push(join(dir, 'index.html'));
  }
  // 404 page sits at the root, so it uses depth 0 links.
  const notFound = await ejs.renderFile(join(ROOT, 'views', 'pages', '404.ejs'), pageLocals(content, 'notFound', { isStatic: true, depth: 0, path: '/404' }));
  writeFileSync(join(outDir, '404.html'), notFound);
  written.push(join(outDir, '404.html'));
  return written;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const i = process.argv.indexOf('--out');
  const out = i > -1 ? resolve(process.argv[i + 1]) : join(ROOT, 'dist');
  const files = await buildStatic(out);
  console.log(`Wrote ${files.length} pages to ${out}`);
}
