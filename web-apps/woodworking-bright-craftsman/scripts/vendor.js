// Copies the browser libraries and fonts from node_modules into public/, so the site makes no
// third-party requests. Run after updating gsap, lenis or the fonts: `npm run vendor`.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/lib/content.js';

const nm = (...p) => join(ROOT, 'node_modules', ...p);
const pub = (...p) => join(ROOT, 'public', ...p);
mkdirSync(pub('vendor'), { recursive: true });
mkdirSync(pub('fonts'), { recursive: true });

copyFileSync(nm('lenis', 'dist', 'lenis.min.js'), pub('vendor', 'lenis.min.js'));
copyFileSync(nm('gsap', 'dist', 'gsap.min.js'), pub('vendor', 'gsap.min.js'));

const fonts = [
  ['@fontsource-variable/noto-serif-display', 'noto-serif-display-latin-wght-normal.woff2'],
  ['@fontsource-variable/plus-jakarta-sans', 'plus-jakarta-sans-latin-wght-normal.woff2'],
];
for (const [pkg, file] of fonts) copyFileSync(nm(pkg, 'files', file), pub('fonts', file));
copyFileSync(nm('@fontsource-variable/noto-serif-display', 'LICENSE'), pub('fonts', 'OFL-Noto-Serif-Display.txt'));
copyFileSync(nm('@fontsource-variable/plus-jakarta-sans', 'LICENSE'), pub('fonts', 'OFL-Plus-Jakarta-Sans.txt'));
console.log('Copied lenis.min.js, gsap.min.js and 2 font files into public/.');
