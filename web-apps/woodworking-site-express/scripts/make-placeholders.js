// Draws placeholder project images (wood grain plus a line drawing of the piece) as SVG files.
// They stand in until the shop's own photos arrive: replace any file in public/projects/
// with a JPG or WebP and point content/projects.json at it.
//
// Usage: npm run placeholders
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'projects');
const imgDir = join(root, 'public', 'img');

// Base, light and dark tones for each wood.
const TONES = {
  oak: ['#c9a273', '#dcbd92', '#8f6a40'],
  walnut: ['#6b4a33', '#86603f', '#3f2a1c'],
  cherry: ['#9c5a3c', '#b8724f', '#64341f'],
  maple: ['#e0c9a2', '#ecdcbd', '#b39467'],
};

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

const f = (n) => Math.round(n * 10) / 10;

function grain(w, h, tone, seed) {
  const [base, light, dark] = TONES[tone];
  const r = rng(seed);
  const lines = [];
  const count = Math.round(h / 9);
  const knotY = h * (0.25 + r() * 0.5);
  const knotX = w * (0.2 + r() * 0.6);
  for (let i = 0; i < count; i++) {
    const y0 = (i / count) * h + r() * 6;
    const amp = 3 + r() * 9;
    const len = 0.6 + r() * 0.8;
    let d = `M0 ${f(y0)}`;
    for (let x = 0; x <= w; x += w / 8) {
      const bump = Math.exp(-(((x - knotX) / (w * 0.12)) ** 2)) * Math.exp(-(((y0 - knotY) / (h * 0.18)) ** 2)) * 26;
      const y = y0 + Math.sin((x / w) * Math.PI * 2 * len + i * 0.7) * amp + (y0 < knotY ? -bump : bump);
      d += ` L${f(x)} ${f(y)}`;
    }
    const op = f(0.08 + r() * 0.22);
    const sw = f(0.6 + r() * 2.2);
    lines.push(`<path d="${d}" stroke="${r() > 0.35 ? dark : light}" stroke-opacity="${op}" stroke-width="${sw}" fill="none"/>`);
  }
  const knot = [1, 2, 3, 4].map((k) => `<ellipse cx="${f(knotX)}" cy="${f(knotY)}" rx="${k * 7}" ry="${k * 3.2}" fill="none" stroke="${dark}" stroke-opacity="${f(0.35 - k * 0.06)}" stroke-width="1.4"/>`).join('');
  return `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${base}"/><stop offset="1" stop-color="${dark}" stop-opacity=".9"/></linearGradient>
<radialGradient id="v" cx=".5" cy=".45" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>${lines.join('')}${knot}`;
}

// Line drawings, all on an 800 x 600 grid.
const DRAW = {
  kitchen: () => `
<path d="M120 300h560v190H120zM120 330h560M120 490v20h560v-20"/>
<path d="M150 345h120v130H150zM290 345h100v130H290zM410 345h100v130H410zM530 345h120v40H530zM530 395h120v35H530zM530 440h120v35H530"/>
<path d="M150 110h130v150H150zM300 110h200v150H300zM520 110h130v150H520zM400 110v150"/>
<path d="M230 405h20M330 405h20M450 405h20M580 365h20M580 412h20M580 457h20"/>`,
  island: () => `
<path d="M250 70v90M400 70v110M550 70v90"/>
<path d="M225 160h50l-10 22h-30zM375 180h50l-10 22h-30zM525 160h50l-10 22h-30z"/>
<path d="M140 300h520v24H140zM160 324h480v170H160z"/>
<path d="M185 345h135v125H185zM340 345h120v38H340zM340 395h120v35H340zM340 442h120v28H340zM480 345h135v125H480z"/>
<path d="M300 400v20M500 400v20M390 364h20M390 412h20"/>`,
  table: () => `
<path d="M110 250h580v26H110z"/>
<path d="M200 276l-25 200M210 276l25 200M590 276l-25 200M600 276l25 200"/>
<path d="M165 476h80M555 476h80M215 350h370"/>
<path d="M330 250c0-30 20-50 30-60 10 10 30 30 30 60M420 250v-34h56v34"/>`,
  desk: () => `
<path d="M160 260h480v22H160zM180 282h440v70H180zM360 282v70"/>
<path d="M255 317h30M500 317h30"/>
<path d="M195 352l-12 140M605 352l12 140"/>
<path d="M480 260v-90h110v90M500 190h70v60h-70z"/>`,
  bed: () => `
<path d="M130 180h540v150H130zM160 205h480v100H160z"/>
<path d="M110 330h580v70H110zM110 400v40M690 400v40"/>
<path d="M180 300c20-40 160-40 180 0M440 300c20-40 160-40 180 0"/>`,
  library: () => `
<path d="M120 80h560v430H120zM260 80v430M400 80v430M540 80v430M120 166h560M120 252h560M120 338h560M120 424h560"/>
<path d="M140 100v60M156 108v52M172 100v60M300 100v60M318 112v48M436 186v60M452 186v60M468 196v50M570 272v60M588 272v60M150 360v60M170 352v68"/>
<path d="M120 60h560M480 60l90 470M530 60l90 470M492 120h48M504 180h48M516 240h48M528 300h48M540 360h48M552 420h48"/>`,
  seat: () => `
<path d="M220 70h360v230H220zM400 70v230M220 185h360"/>
<path d="M140 300h520v26H140zM150 326h500v170H150z"/>
<path d="M175 350h215v120H175zM410 350h215v120H410zM265 410h35M500 410h35"/>
<path d="M180 290c30-30 120-30 150 0M470 290c30-30 120-30 150 0"/>`,
  arched: () => `
<path d="M260 520V230a140 140 0 0 1 280 0v290z"/>
<path d="M290 520V240a110 110 0 0 1 220 0v280z"/>
<path d="M320 250a80 80 0 0 1 160 0v70H320z"/>
<path d="M320 350h160v140H320zM400 350v140M360 250v70M440 250v70M320 285h160"/>
<path d="M490 420v24"/><path d="M200 520h400"/>`,
  barn: () => `
<path d="M150 90h500M180 90v-12M620 90v-12"/>
<circle cx="300" cy="104" r="14"/><circle cx="500" cy="104" r="14"/>
<path d="M240 118h320v400H240zM304 118v400M368 118v400M432 118v400M496 118v400"/>
<path d="M240 170h320M240 466h320M246 466l308-296"/>
<path d="M530 300v60"/><path d="M180 518h440"/>`,
};

function pill(w, h) {
  const pw = 230;
  return `<g transform="translate(${w - pw - 20} ${h - 52})"><rect width="${pw}" height="32" rx="16" fill="#1f1a16" fill-opacity=".62"/><text x="${pw / 2}" y="21" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="14" letter-spacing=".5" fill="#fffaf2">Placeholder: replace with photo</text></g>`;
}

function picture({ w, h, tone, draw, seed, label = true }) {
  const scale = Math.min(w / 800, h / 600);
  const tx = (w - 800 * scale) / 2;
  const ty = (h - 600 * scale) / 2;
  const art = draw
    ? `<g transform="translate(${f(tx)} ${f(ty)}) scale(${f(scale * 100) / 100})" fill="none" stroke="#fff8ec" stroke-opacity=".88" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${DRAW[draw]()}</g>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${grain(w, h, tone, seed)}<rect width="${w}" height="${h}" fill="url(#v)"/>${art}${label ? pill(w, h) : ''}</svg>\n`;
}

mkdirSync(outDir, { recursive: true });
const projects = JSON.parse(readFileSync(join(root, 'content', 'projects.json'), 'utf8'));
let n = 0;
for (const p of projects) {
  if (!p.placeholder) continue;
  const file = join(root, 'public', p.image.replace(/^\//, ''));
  writeFileSync(file, picture({ w: 800, h: 600, tone: p.placeholder.tone, draw: p.placeholder.draw, seed: hash(p.slug) }));
  n++;
}
writeFileSync(join(imgDir, 'hero.svg'), picture({ w: 900, h: 1000, tone: 'oak', draw: 'kitchen', seed: 7 }));
writeFileSync(join(imgDir, 'shop.svg'), picture({ w: 800, h: 600, tone: 'walnut', draw: 'desk', seed: 11 }));
for (const tone of Object.keys(TONES)) {
  writeFileSync(join(imgDir, `wood-${tone}.svg`), picture({ w: 400, h: 260, tone, seed: hash(tone), label: false }));
}
console.log(`Wrote ${n} project placeholders, hero, shop and ${Object.keys(TONES).length} wood swatches.`);
