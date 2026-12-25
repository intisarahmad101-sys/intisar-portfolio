import { readFileSync } from 'node:fs';
import { join } from 'node:path';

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

/** Loads brand, text and projects. Read on every call in development so edits show on refresh. */
export function loadContent() {
  const brand = readJson('config/brand.json');
  const site = readJson('content/site.json');
  const projects = readJson('content/projects.json');
  for (const p of projects) {
    if (!CATEGORIES.some((c) => c.slug === p.category)) {
      throw new Error(`content/projects.json: "${p.slug}" has category "${p.category}". Use one of: ${CATEGORIES.map((c) => c.slug).join(', ')}`);
    }
  }
  return { brand, site, projects, categories: CATEGORIES };
}
