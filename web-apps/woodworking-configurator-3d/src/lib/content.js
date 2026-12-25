import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..', '..');

function readJson(rel) {
  return JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
}

export const CATEGORIES = [
  { slug: 'tables', name: 'Dining tables' },
  { slug: 'furniture', name: 'Benches and desks' },
  { slug: 'joinery', name: 'Joinery' },
  { slug: 'shop', name: 'In the shop' },
];

/** Loads brand, text and projects. Read on every call in development so edits show on refresh. */
export function loadContent() {
  const brand = readJson('config/brand.json');
  const site = readJson('content/site.json');
  const projects = readJson('content/projects.json');
  const configurator = readJson('content/configurator.json');
  for (const p of projects) {
    if (!CATEGORIES.some((c) => c.slug === p.category)) {
      throw new Error(`content/projects.json: "${p.slug}" has category "${p.category}". Use one of: ${CATEGORIES.map((c) => c.slug).join(', ')}`);
    }
  }
  return { brand, site, projects, configurator, categories: CATEGORIES };
}
