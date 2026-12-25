import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { brandTokens } from './brand.js';
import { DRAWING_TYPES } from './drawings.js';

export const ROOT = join(import.meta.dirname, '..', '..');

function readJson(rel) {
  return JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
}

export const CATEGORIES = [
  { slug: 'kitchens', name: 'Kitchens' },
  { slug: 'furniture', name: 'Furniture' },
  { slug: 'built-ins', name: 'Built-ins' },
  { slug: 'doors', name: 'Doors' },
];

/** Photos live in public/img as <name>-1440.webp and <name>-800.webp, with a depth map in public/img/depth/<name>.webp. */
export function photoExists(name) {
  return existsSync(join(ROOT, 'public', 'img', `${name}-1440.webp`)) && existsSync(join(ROOT, 'public', 'img', `${name}-800.webp`));
}

/**
 * Reads an SVG logo from public/ so it can be placed inline (the home page draws it
 * stroke by stroke). Fixed colors are kept as data attributes and swapped for brand
 * variables, so the logo re-colors with the theme.
 */
export function inlineLogo(publicPath, colors) {
  const file = join(ROOT, 'public', publicPath.replace(/^\//, ''));
  let svg = readFileSync(file, 'utf8')
    .replace(/<\?xml[^>]*>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .trim();
  const role = (hex) => {
    const h = hex.toLowerCase();
    if (h === colors.accent.toLowerCase()) return 'var(--accent)';
    if (h === colors.surface.toLowerCase()) return 'var(--surface)';
    if (h === colors.text.toLowerCase()) return 'var(--text)';
    return 'var(--primary-text)';
  };
  // var() does not work in SVG presentation attributes, so colors move into a style attribute.
  svg = svg.replace(/<[a-z]+\b[^>]*>/gi, (tag) => {
    const styles = [];
    const out = tag.replace(/\s(fill|stroke)="(#[0-9a-f]{3,6})"/gi, (m, attr, hex) => {
      styles.push(`${attr.toLowerCase()}:${role(hex)}`);
      return '';
    });
    return styles.length ? out.replace(/\/?>$/, (end) => ` style="${styles.join(';')}"${end}`) : out;
  });
  // pathLength="1" on every shape lets CSS draw any logo stroke by stroke.
  svg = svg.replace(/<(path|circle|rect|ellipse|line|polyline|polygon)\b(?![^>]*pathLength)/g, '<$1 pathLength="1"');
  return svg.replace(/^<svg\b/, '<svg class="logo-svg" aria-hidden="true" focusable="false"');
}

/** Loads brand, text and projects. Read on every call in development so edits show on refresh. */
export function loadContent() {
  const brand = readJson('config/brand.json');
  const site = readJson('content/site.json');
  const projects = readJson('content/projects.json');
  for (const p of projects) {
    if (!CATEGORIES.some((c) => c.slug === p.category)) {
      throw new Error(`content/projects.json: "${p.slug}" has category "${p.category}". Use one of: ${CATEGORIES.map((c) => c.slug).join(', ')}`);
    }
    if (!DRAWING_TYPES.includes(p.drawing)) {
      throw new Error(`content/projects.json: "${p.slug}" has drawing "${p.drawing}". Use one of: ${DRAWING_TYPES.join(', ')}`);
    }
    for (const ph of p.photos || []) {
      if (!photoExists(ph.img)) throw new Error(`content/projects.json: "${p.slug}" uses photo "${ph.img}", but public/img/${ph.img}-1440.webp or -800.webp is missing.`);
    }
  }
  const logoSvg = inlineLogo(brand.logo, brand.colors);
  const samples = brand.preview?.enabled
    ? brand.preview.samples.map((s) => ({
        ...s,
        tokens: brandTokens({ ...brand, colors: s.colors }),
        svg: inlineLogo(s.logo, s.colors),
      }))
    : [];
  return { brand, site, projects, categories: CATEGORIES, logoSvg, samples };
}
