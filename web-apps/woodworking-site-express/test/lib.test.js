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
import { buildStatic } from '../scripts/build-static.js';

const { site, brand } = loadContent();
const opts = site.quote;
const base = { name: 'Sam', email: 'sam@example.com', projectType: 'Doors', budget: 'Not sure yet', message: 'An arched front door to match the trim.' };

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
    assert.match(brandCss(brand, '../fonts/'), /url\('\.\.\/fonts\/fraunces/);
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
    await m.send(quoteEmail({ ...base, phone: '', timeline: '', location: '' }, 'Test Shop'));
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
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
