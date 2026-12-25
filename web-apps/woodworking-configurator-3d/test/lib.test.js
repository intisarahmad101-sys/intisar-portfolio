import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateQuote } from '../src/lib/validate.js';
import { brandTokens, brandCss, contrast, ensureContrast, parseHex } from '../src/lib/brand.js';
import { createMailer, quoteEmail } from '../src/lib/mailer.js';
import { loadContent } from '../src/lib/content.js';
import { suggestPalette } from '../scripts/palette.js';
import * as pricing from '../src/lib/pricing.js';
import { buildStatic } from '../scripts/build-static.js';

const { site, brand, configurator: cat } = loadContent();
const opts = { ...site.quote, catalog: cat };
const base = { name: 'Sam', email: 'sam@example.com', projectType: 'Built-ins', budget: 'Not sure yet', message: 'A bookcase wall either side of the fireplace.' };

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

  test('select values must come from the list', () => {
    const r = validateQuote({ ...base, projectType: 'Boat', budget: '$1', timeline: 'Yesterday' }, opts);
    assert.ok(r.errors.projectType && r.errors.budget && r.errors.timeline);
  });

  test('details must be between 20 and 2000 characters', () => {
    assert.match(validateQuote({ ...base, message: 'Too short' }, opts).errors.message, /at least 20/);
    assert.match(validateQuote({ ...base, message: 'x'.repeat(2001) }, opts).errors.message, /2000/);
  });

  test('sizes are optional and limited to 120 characters', () => {
    assert.equal(validateQuote({ ...base, dimensions: '' }, opts).ok, true);
    assert.match(validateQuote({ ...base, dimensions: 'x'.repeat(121) }, opts).errors.dimensions, /120 characters/);
  });

  test('a valid design is kept, a broken one is dropped without an error', () => {
    assert.equal(validateQuote({ ...base, design: 'cherry-live-legs-matte-180x85' }, opts).values.design, 'cherry-live-legs-matte-180x85');
    const r = validateQuote({ ...base, design: '<b>x</b>' }, opts);
    assert.equal(r.ok, true);
    assert.equal(r.values.design, '');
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
    assert.match(brandCss(brand, '../fonts/'), /url\('\.\.\/fonts\/cormorant-garamond-latin-600-normal\.woff2'\)/);
    assert.match(brandCss(brand), /font-style: italic; font-weight: 500/);
  });

  test('dark bands keep readable text', () => {
    const t = brandTokens(brand);
    assert.ok(contrast(t['--on-ink-muted'], t['--ink-2']) >= 4.5);
    assert.ok(contrast(t['--accent-on-ink'], t['--ink-2']) >= 4.5);
    assert.ok(contrast(t['--on-ink'], t['--ink']) >= 7);
  });
});

describe('pricing', () => {
  const d = (over = {}) => ({ ...pricing.defaultDesign(cat), ...over });

  test('default walnut table, worked by hand', () => {
    // 1600 + 2.2 x 0.95 x 1450 = 3030.5 -> 3031, + legs 900 = 5531
    const q = pricing.quote(d(), cat);
    assert.equal(q.total, 5531);
    assert.equal(q.low, 5100); // 5531 x 0.92 = 5088.5 -> 5100
    assert.equal(q.high, 6200); // 5531 x 1.12 = 6194.7 -> 6200
    assert.deepEqual([q.weeksMin, q.weeksMax, q.seats], [6, 8, 8]);
  });

  test('every option adds its price and weeks', () => {
    // maple 300 x 110: 3.3 x 1000 = 3300; + 1600 + trestle 1400 + live 650 + satin 320 = 7270
    const q = pricing.quote(d({ species: 'maple', edge: 'live', base: 'trestle', finish: 'satin', length: 300, width: 110 }), cat);
    assert.equal(q.total, 7270);
    assert.equal(q.low, 6700); // 6688.4
    assert.equal(q.high, 8150); // 8142.4
    // 6 + live 2 + trestle 1 + satin 1 + long 1 = 11
    assert.deepEqual([q.weeksMin, q.weeksMax], [11, 13]);
    assert.equal(q.lines.reduce((s, l) => s + l.amount, 0), q.total);
  });

  test('seats: one per 65 cm a side, plus the ends from 90 cm wide', () => {
    assert.equal(pricing.seatsFor(160, 80, cat), 4);
    assert.equal(pricing.seatsFor(160, 90, cat), 6);
    assert.equal(pricing.seatsFor(260, 100, cat), 10);
    assert.equal(pricing.lengthForSeats(10, 95, cat), 260);
    assert.equal(pricing.lengthForSeats(4, 80, cat), 160);
    assert.equal(pricing.lengthForSeats(20, 110, cat), null);
  });

  test('the cheapest table matches the "from" price on the Services page', () => {
    const cheapest = pricing.quote(d({ species: 'maple', length: 160, width: 80 }), cat).low;
    assert.equal(site.services.find((s) => s.slug === 'dining-tables').from, cheapest);
  });

  test('designs round-trip and bad ones are rejected', () => {
    const x = d({ species: 'cherry', edge: 'live', base: 'steel', finish: 'matte', length: 190, width: 85 });
    assert.deepEqual(pricing.parseDesign(pricing.encodeDesign(x), cat), x);
    for (const bad of ['', 'walnut', 'teak-square-legs-oil-220x95', 'walnut-square-legs-oil-225x95', 'walnut-square-legs-oil-400x95', 'walnut-square-legs-oil-220x95-x', null, 42]) {
      assert.equal(pricing.parseDesign(bad, cat), null, String(bad));
    }
  });

  test('sizes snap to the step and stay in range', () => {
    assert.equal(pricing.clampSize(223, cat.length), 220);
    assert.equal(pricing.clampSize(999, cat.length), 300);
    assert.equal(pricing.clampSize('abc', cat.width), 95);
  });
});

describe('palette from logo', () => {
  test('picks a dark primary and a contrasting accent', () => {
    const counts = new Map([['#3d2b1f', 40], ['#c98b3f', 20], ['#ffffff', 90], ['#f7f2ea', 5]]);
    const p = suggestPalette(counts);
    assert.equal(p.primary, '#3d2b1f');
    assert.equal(p.accent, '#c98b3f');
    assert.ok(contrast(p.text, p.surface) > 7);
  });
});

describe('mailer', () => {
  test('logs to the console when SMTP is not configured', async () => {
    const lines = [];
    const m = createMailer({}, { info: (s) => lines.push(s) });
    assert.equal(m.mode, 'console');
    await m.send(quoteEmail({ ...base, phone: '', timeline: '', location: '', dimensions: '' }, 'Test Shop', cat));
    assert.match(lines[0], /SMTP_HOST not set/);
    assert.match(lines[0], /Phone: not given/);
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
      for (const f of ['index.html', 'about/index.html', 'work/index.html', 'services/index.html', 'contact/index.html', 'contact/thanks/index.html', '404.html', 'css/brand.css', 'js/site.js', 'tex/walnut-2k.jpg', 'img/poster-d.webp']) {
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
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
