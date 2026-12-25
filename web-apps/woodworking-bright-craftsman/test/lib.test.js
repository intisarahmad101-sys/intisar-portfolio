import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateQuote } from '../src/lib/validate.js';
import { brandTokens, brandCss, contrast, ensureContrast, parseHex } from '../src/lib/brand.js';
import { createMailer, quoteEmail } from '../src/lib/mailer.js';
import { loadContent, checkProjects, checkSlides } from '../src/lib/content.js';
import { existsSync as exists } from 'node:fs';
import { pageLocals } from '../src/app.js';
import { looksLikeImage, safeName } from '../src/lib/uploads.js';
import { suggestPalette } from '../scripts/palette.js';
import { buildStatic } from '../scripts/build-static.js';

const { site, brand } = loadContent();
const opts = site.quote;
const base = { name: 'Sam', email: 'sam@example.com', projectType: 'Doors or stairs', budget: 'Not sure yet', message: 'An arched front door to match the trim.' };

describe('validateQuote', () => {
  test('accepts a complete request and tidies whitespace', () => {
    const r = validateQuote({ ...base, name: '  Sam   Park ', email: ' SAM@Example.com ' }, opts);
    assert.equal(r.ok, true);
    assert.equal(r.values.name, 'Sam Park');
    assert.equal(r.values.email, 'sam@example.com');
  });

  test('requires name, email, project type, budget and details', () => {
    const r = validateQuote({}, opts);
    assert.deepEqual(Object.keys(r.errors).sort(), ['budget', 'email', 'message', 'name', 'projectType']);
  });

  test('rejects malformed email with a fix-it message', () => {
    for (const email of ['sam', 'sam@', 'sam@example', 'sam @example.com']) {
      const r = validateQuote({ ...base, email }, opts);
      assert.match(r.errors.email, /name@example\.com/, email);
    }
  });

  test('phone is optional but checked when given', () => {
    assert.equal(validateQuote({ ...base, phone: '' }, opts).ok, true);
    assert.equal(validateQuote({ ...base, phone: '+1 828 555 0147' }, opts).ok, true);
    assert.match(validateQuote({ ...base, phone: '12' }, opts).errors.phone, /7 to 15 digits/);
    assert.ok(validateQuote({ ...base, phone: 'call me' }, opts).errors.phone);
  });

  test('rooms are optional, may be one or many, and must come from the list', () => {
    assert.deepEqual(validateQuote(base, opts).values.rooms, []);
    assert.deepEqual(validateQuote({ ...base, rooms: 'Kitchen' }, opts).values.rooms, ['Kitchen']);
    const many = validateQuote({ ...base, rooms: ['Kitchen', ' Dining room ', 'Kitchen'] }, opts);
    assert.equal(many.ok, true);
    assert.deepEqual(many.values.rooms, ['Kitchen', 'Dining room']);
    assert.match(validateQuote({ ...base, rooms: ['Kitchen', 'Garage roof'] }, opts).errors.rooms, /from the list/);
  });

  test('select values must come from the list', () => {
    const r = validateQuote({ ...base, projectType: 'Boat', budget: '$1', timeline: 'Yesterday' }, opts);
    assert.ok(r.errors.projectType && r.errors.budget && r.errors.timeline);
  });

  test('details must be between 20 and 2000 characters', () => {
    assert.match(validateQuote({ ...base, message: 'Too short' }, opts).errors.message, /at least 20/);
    assert.match(validateQuote({ ...base, message: 'x'.repeat(2001) }, opts).errors.message, /2000/);
  });

  test('ignores non-string input safely', () => {
    const r = validateQuote({ name: ['a'], email: { x: 1 }, message: 5 }, opts);
    assert.equal(r.ok, false);
    assert.ok(r.errors.name && r.errors.email && r.errors.message);
  });
});

describe('brand', () => {
  test('tokens include the four brand colors', () => {
    const t = brandTokens(brand);
    for (const k of ['primary', 'accent', 'surface', 'text']) assert.equal(t[`--${k}`], brand.colors[k]);
  });

  test('text on buttons and bands meets WCAG AA for any palette', () => {
    const palettes = [brand.colors, { primary: '#0b3d2e', accent: '#e8c547', surface: '#fbfaf6', text: '#111111' }, { primary: '#f2e6d8', accent: '#2a6f97', surface: '#ffffff', text: '#202020' }];
    for (const colors of palettes) {
      const t = brandTokens({ ...brand, colors });
      assert.ok(contrast(t['--on-primary'], colors.primary) >= 4.5, `on-primary ${JSON.stringify(colors)}`);
      assert.ok(contrast(t['--accent-text'], t['--surface-2']) >= 4.5, 'accent text');
      assert.ok(contrast(t['--muted'], t['--surface-2']) >= 4.5, 'muted text');
      assert.ok(contrast(t['--accent-on-primary'], t['--primary-2']) >= 4.5, 'accent on dark bands');
      assert.ok(contrast(t['--muted-on-primary'], t['--primary-2']) >= 4.5, 'muted on dark bands');
      assert.ok(contrast(t['--on-accent'], colors.accent) >= 4.5 || contrast(t['--on-accent'], colors.accent) >= contrast(colors.text, colors.accent), 'button text');
    }
  });

  test('ensureContrast darkens a light color on a light background', () => {
    const out = ensureContrast('#e8c547', '#ffffff', 4.5);
    assert.ok(contrast(out, '#ffffff') >= 4.5);
  });

  test('bad colors fail with a clear message', () => {
    assert.throws(() => parseHex('brown'), /not a hex color/);
  });

  test('brandCss uses the given font path', () => {
    assert.match(brandCss(brand, '../fonts/'), /url\('\.\.\/fonts\/noto-serif-display/);
    assert.match(brandCss(brand), /font-weight: 200 800; font-display: swap; src: url\('\/fonts\/plus-jakarta-sans/);
    assert.match(brandCss({ ...brand, fonts: { ...brand.fonts, heading: { ...brand.fonts.heading, italicFile: 'x-italic.woff2' } } }), /font-style: italic; font-weight: 100 900/);
  });
});

describe('palette from logo', () => {
  test('picks a dark primary, a contrasting accent and the logo\'s own light color', () => {
    const counts = new Map([['#17130f', 40], ['#3f6bde', 20], ['#ede5d6', 30]]);
    const p = suggestPalette(counts);
    assert.equal(p.primary, '#17130f');
    assert.equal(p.accent, '#3f6bde');
    assert.equal(p.surface, '#ede5d6');
    assert.ok(contrast(p.text, p.surface) > 7);
  });

  test('falls back to a pale tint when the logo has no light color', () => {
    const p = suggestPalette(new Map([['#3d2b1f', 40], ['#c98b3f', 20]]));
    assert.equal(p.accent, '#c98b3f');
    assert.ok(contrast(p.text, p.surface) > 7);
  });

  test('the shipped logo gives the shipped brand colors', async () => {
    const { readFileSync: read } = await import('node:fs');
    const svg = read(new URL('../public/img/logo.svg', import.meta.url), 'utf8');
    const counts = new Map();
    for (const m of svg.matchAll(/#([0-9a-f]{6})\b/gi)) counts.set(m[0].toLowerCase(), (counts.get(m[0].toLowerCase()) || 0) + 1);
    const p = suggestPalette(counts);
    assert.equal(p.primary, brand.colors.primary.toLowerCase());
    assert.equal(p.accent, brand.colors.accent.toLowerCase());
  });
});

describe('content checks', () => {
  test('every project has what the gallery needs', () => {
    const { projects } = loadContent();
    assert.doesNotThrow(() => checkProjects(projects));
  });

  test('a bad project explains how to fix it', () => {
    const ok = { slug: 'a', title: 'A', category: 'doors-stairs', summary: 's', image: '/x', widths: [800], size: [1, 1], alt: 'a' };
    assert.doesNotThrow(() => checkProjects([ok]));
    assert.throws(() => checkProjects([{ ...ok, category: 'boats' }]), /Use one of: kitchens, built-ins, furniture, doors-stairs/);
    assert.throws(() => checkProjects([{ ...ok, widths: ['big'] }]), /needs "widths"/);
    assert.throws(() => checkProjects([{ ...ok, alt: '' }]), /missing "alt"/);
    assert.throws(() => checkProjects([ok, ok]), /used twice/);
    assert.throws(() => checkProjects([{ ...ok, size: 5 }]), /"size": \[width, height\]/);
  });

  test('hero slides must point at real projects', () => {
    const { projects } = loadContent();
    assert.doesNotThrow(() => checkSlides(site, projects));
    assert.throws(() => checkSlides({ home: { slides: [{ project: 'nope' }] } }, projects), /"nope", which is not a slug/);
  });

  test('every photo the pages use exists in every listed size', () => {
    const content = loadContent();
    const l = pageLocals(content, 'home');
    const files = [];
    for (const p of content.projects) for (const w of p.widths) files.push(`${p.image}-${w}.webp`);
    for (const s of content.site.home.slides) files.push(`${l.project(s.project).image}-portrait.webp`);
    for (const s of content.site.services) {
      for (const w of s.widths) files.push(`${s.image}-${w}.webp`);
      for (const e of s.extra) files.push(`${e}-800.webp`);
    }
    for (const w of content.site.home.woods.species) files.push(w.image);
    for (const st of content.site.home.process.steps) files.push(st.image);
    for (const sh of content.site.about.shop) for (const w of sh.widths) files.push(`${sh.image}-${w}.webp`);
    files.push(content.site.home.refinish.before, content.site.home.refinish.after);
    for (const f of files) assert.ok(exists(new URL(`../public${f}`, import.meta.url)), f);
  });

  test('every photo has a credit', () => {
    const { credits } = loadContent();
    assert.ok(credits.length >= 20);
    for (const c of credits) {
      assert.ok(c.photographer && c.url.startsWith('https://'), c.photo);
      assert.equal(c.source, 'Unsplash');
    }
  });
});

describe('uploads', () => {
  test('recognizes real image bytes, not file names', () => {
    assert.ok(looksLikeImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])));
    assert.ok(looksLikeImage(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)])));
    assert.ok(looksLikeImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'binary')));
    assert.ok(looksLikeImage(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0', 'binary')));
    assert.ok(!looksLikeImage(Buffer.from('<?php echo 1; ?>  ')));
    assert.ok(!looksLikeImage(Buffer.alloc(3)));
  });

  test('attachment names are made safe', () => {
    assert.equal(safeName('../../etc/passwd', 0), 'passwd');
    assert.equal(safeName('C:\\Users\\me\\.hidden.png', 0), 'hidden.png');
    assert.equal(safeName('My kitchen (1).JPG', 0), 'My-kitchen-1-.JPG');
    assert.equal(safeName('', 2), 'photo-3.jpg');
  });
});

describe('mailer', () => {
  test('logs to the console when SMTP is not configured', async () => {
    const lines = [];
    const m = createMailer({}, { info: (s) => lines.push(s) });
    assert.equal(m.mode, 'console');
    await m.send(quoteEmail({ ...base, rooms: ['Kitchen', 'Dining room'], phone: '', timeline: '', location: '' }, 'Test Shop'));
    assert.match(lines[0], /SMTP_HOST not set/);
    assert.match(lines[0], /Phone: not given/);
    assert.match(lines[0], /Rooms: Kitchen, Dining room/);
  });

  test('attaches uploaded photos', () => {
    const files = [{ originalname: 'room.jpg', buffer: Buffer.from('x'), mimetype: 'image/jpeg' }];
    const m = quoteEmail({ ...base, phone: '', timeline: '', location: '' }, 'Test Shop', files);
    assert.equal(m.attachments.length, 1);
    assert.equal(m.attachments[0].filename, 'room.jpg');
    assert.match(m.text, /Photos: 1 attached/);
  });

  test('uses SMTP when SMTP_HOST is set', () => {
    assert.equal(createMailer({ SMTP_HOST: 'smtp.example.com', QUOTE_TO: 'a@example.com' }).mode, 'smtp');
  });
});

describe('static export', () => {
  test('writes every page with relative links only', async () => {
    const out = mkdtempSync(join(tmpdir(), 'wood-static-'));
    try {
      await buildStatic(out);
      for (const f of ['index.html', 'about/index.html', 'work/index.html', 'services/index.html', 'contact/index.html', 'contact/thanks/index.html', '404.html', 'css/brand.css', 'js/validate.js', 'js/site.js']) {
        assert.ok(existsSync(join(out, f)), f);
      }
      for (const f of ['index.html', 'work/index.html', 'contact/index.html', 'contact/thanks/index.html']) {
        const html = readFileSync(join(out, f), 'utf8');
        assert.doesNotMatch(html, /(href|src|action)="\/(?!\/)/, `${f} has a root-absolute URL`);
      }
      const contact = readFileSync(join(out, 'contact/index.html'), 'utf8');
      assert.match(contact, /data-demo/);
      assert.match(readFileSync(join(out, 'work/index.html'), 'utf8'), /href="\.\.\/css\/site\.css"/);
      assert.match(readFileSync(join(out, 'contact/thanks/index.html'), 'utf8'), /href="\.\.\/\.\.\/about\/"/);
      const home = readFileSync(join(out, 'index.html'), 'utf8');
      assert.match(home, /srcset="\.\/projects\/hero-walnut-island-portrait\.webp"/);
      assert.match(home, /src="\.\/vendor\/gsap\.min\.js"/);
      assert.ok(existsSync(join(out, 'projects', 'hero-walnut-island-1600.webp')));
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
