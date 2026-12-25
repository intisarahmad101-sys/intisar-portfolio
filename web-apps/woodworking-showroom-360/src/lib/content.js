import { existsSync, readFileSync } from 'node:fs';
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
  { slug: 'stairs', name: 'Stairs' },
];

const REQUIRED = ['slug', 'title', 'category', 'wood', 'summary', 'image', 'size', 'alt'];

/** Checks content/projects.json and explains how to fix the first problem found. */
export function checkProjects(projects) {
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
    if (p.story !== undefined && (!Array.isArray(p.story) || p.story.some((t) => typeof t !== 'string'))) throw new Error(`content/projects.json: "${name}" has a "story" that is not a list of paragraphs. Use "story": ["First paragraph.", "Second paragraph."]`);
    if (seen.has(p.slug)) throw new Error(`content/projects.json: the slug "${p.slug}" is used twice. Make each one different.`);
    seen.add(p.slug);
  }
}

/** Which panorama sizes are present: 6K files are optional and only used on large screens. */
export function panoFiles(site, root = ROOT) {
  const out = {};
  for (const [id, s] of Object.entries(site.walk.scenes)) {
    out[id] = { small: `/pano/${s.file}-3k.jpg`, large: existsSync(join(root, 'public', 'pano', `${s.file}-6k.jpg`)) ? `/pano/${s.file}-6k.jpg` : null };
  }
  return out;
}

/** Loads brand, text and projects. Read on every call in development so edits show on refresh. */
export function loadContent() {
  const brand = readJson('config/brand.json');
  const site = readJson('content/site.json');
  const projects = readJson('content/projects.json');
  checkProjects(projects);
  return { brand, site, projects, categories: CATEGORIES, panos: panoFiles(site) };
}
