import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..', '..');

function readJson(rel) {
  try {
    return JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
  } catch (err) {
    throw new Error(`${rel} could not be read: ${err.message}. Check for a missing comma or quote near the place named.`, { cause: err });
  }
}

export const CATEGORIES = [
  { slug: 'kitchens', name: 'Kitchens' },
  { slug: 'built-ins', name: 'Built-ins' },
  { slug: 'furniture', name: 'Furniture' },
  { slug: 'doors-stairs', name: 'Doors and stairs' },
];

const REQUIRED = ['slug', 'title', 'category', 'summary', 'image', 'widths', 'size', 'alt'];

/** Checks content/projects.json and explains how to fix the first problem found. */
export function checkProjects(projects) {
  if (!Array.isArray(projects)) throw new Error('content/projects.json must be a list: it starts with [ and ends with ].');
  const seen = new Set();
  for (const [i, p] of projects.entries()) {
    const name = p.slug || `project ${i + 1}`;
    for (const key of REQUIRED) {
      if (p[key] === undefined || p[key] === '') throw new Error(`content/projects.json: "${name}" is missing "${key}".`);
    }
    if (!CATEGORIES.some((c) => c.slug === p.category)) {
      throw new Error(`content/projects.json: "${name}" has category "${p.category}". Use one of: ${CATEGORIES.map((c) => c.slug).join(', ')}`);
    }
    if (!Array.isArray(p.size) || p.size.length !== 2) throw new Error(`content/projects.json: "${name}" needs "size": [width, height] of its largest photo.`);
    if (!Array.isArray(p.widths) || !p.widths.length || p.widths.some((w) => !Number.isInteger(w))) {
      throw new Error(`content/projects.json: "${name}" needs "widths", the photo sizes made by npm run images, for example [800, 1440].`);
    }
    if (seen.has(p.slug)) throw new Error(`content/projects.json: the slug "${p.slug}" is used twice. Make each one different.`);
    seen.add(p.slug);
  }
}

/** Checks that every hero slide points at a project that exists. */
export function checkSlides(site, projects) {
  for (const s of site.home.slides) {
    if (!projects.some((p) => p.slug === s.project)) {
      throw new Error(`content/site.json: home.slides uses "${s.project}", which is not a slug in content/projects.json.`);
    }
  }
}

/** Loads brand, text and projects. Read on every call in development so edits show on refresh. */
export function loadContent() {
  const brand = readJson('config/brand.json');
  const site = readJson('content/site.json');
  const projects = readJson('content/projects.json');
  const credits = readJson('content/credits.json');
  checkProjects(projects);
  checkSlides(site, projects);
  return { brand, site, projects, credits, categories: CATEGORIES };
}
