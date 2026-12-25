// Bundles client/ into public/js/ (site.js plus lazy chunks for the home page and the 3D stage).
// Three.js and Lenis are bundled and tree-shaken, so the browser loads only what is used.
// Usage: npm run build:js
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/lib/content.js';

export async function buildJs() {
  const outdir = join(ROOT, 'public', 'js');
  rmSync(outdir, { recursive: true, force: true });
  await build({
    entryPoints: [join(ROOT, 'client', 'site.js')],
    bundle: true,
    splitting: true,
    format: 'esm',
    target: ['es2020'],
    minify: true,
    outdir,
    chunkNames: 'chunks/[name]-[hash]',
    legalComments: 'none',
    logLevel: 'warning',
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildJs();
  console.log('Bundled client/ to public/js/');
}
