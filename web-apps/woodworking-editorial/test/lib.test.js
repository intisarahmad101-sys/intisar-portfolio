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
import { drawingSvg, DRAWING_TYPES } from '../src/lib/drawings.js';
import { FIELD_ORDER, FIELD_STEP } from '../src/lib/validate.js';

const { site, brand } = loadContent();
const opts = site.quote;
const base = { name: 'Sam', email: 'sam@example.com', projectType: 'Doors', size: 'One piece', budget: 'Not sure yet', message: 'An arched front door to match the trim.' };

describe('validateQuote', () => {
  test('accepts a complete request and tidies whitespace', () => {
    const r = validateQuote({ ...base, name: '  Sam   Park ', email: ' SAM@Example.com ' }, opts);
    assert.equal(r.ok, true);
    assert.equal(r.values.name, 'Sam Park');
    assert.equal(r.values.email, 'sam@example.com');
  });

  test('requires name, email, project type, size, budget and details', () => {
    const r = validateQuote({}, opts);
    assert.deepEqual(Object.keys(r.errors).sort(), ['budget', 'email', 'message', 'name', 'projectType', 'size']);
  });

  test('every field belongs to one wizard step, in order', () => {
    assert.deepEqual(Object.keys(FIELD_STEP).sort(), [...FIELD_ORDER].sort());
    const steps = FIELD_ORDER.map((k) => FIELD_STEP[k]);
    assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
  });

  test('rejects malformed email with a fix-it message', () => {
    for (const email of ['sam', 'sam@', 'sam@example', 'sam @example.com']) {
      const r = validateQuote({ ...base, email }, opts);
      assert.match(r.errors.email, /name@example\.com/, email);
    }
  });

  test('phone is optional but checked when given', () => {
    assert.equal(validateQuote({ ...base, phone: '' }, opts).ok, true);
    assert.equal(validateQuote({ ...base, phone: '+1 845 555 0182' }, opts).ok, true);
    assert.match(validateQuote({ ...base, phone: '12' }, opts).errors.phone, /7 to 15 digits/);
    assert.ok(validateQuote({ ...base, phone: 'call me' }, opts).errors.phone);
  });

  test('select values must come from the list', () => {
    const r = validateQuote({ ...base, projectType: 'Boat', size: 'Huge', budget: '$1', timeline: 'Yesterday' }, opts);
    assert.ok(r.errors.projectType && r.errors.size && r.errors.budget && r.errors.timeline);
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
    assert.match(brandCss(brand, '../fonts/'), /url\('\.\.\/fonts\/cormorant/);
    assert.match(brandCss(brand, '../fonts/'), /font-style: italic/);
  });

  test('every sample palette in the brand preview keeps text readable', () => {
    for (const s of brand.preview.samples) {
      const t = brandTokens({ ...brand, colors: s.colors });
      assert.ok(contrast(t['--on-primary'], s.colors.primary) >= 4.5, `${s.id} on-primary`);
      assert.ok(contrast(s.colors.text, s.colors.surface) >= 7, `${s.id} body text`);
      assert.ok(contrast(t['--muted'], t['--surface-2']) >= 4.5, `${s.id} muted`);
      assert.ok(contrast(t['--accent-text'], t['--surface-2']) >= 4.5, `${s.id} accent text`);
      assert.ok(contrast(t['--primary-text'], s.colors.surface) >= 4.5, `${s.id} primary text`);
      assert.ok(contrast(t['--error'], t['--surface-2']) >= 4.5, `${s.id} error`);
    }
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

describe('drawings', () => {
  test('every project type has a drawing with dimensions and drawable paths', () => {
    for (const type of DRAWING_TYPES) {
      const svg = drawingSvg(type, 'Test <drawing>');
      assert.match(svg, /^<svg class="drawing"/);
      assert.match(svg, /class="dw-dim"/, type);
      assert.ok(!svg.includes('<drawing>'), 'label is escaped');
      assert.equal((svg.match(/<path /g) || []).length, (svg.match(/pathLength="1"/g) || []).length, type);
    }
  });

  test('unknown drawing type fails with the list of valid ones', () => {
    assert.throws(() => drawingSvg('boat'), /Use one of: kitchen/);
  });
});

describe('logo', () => {
  test('inline logo uses brand variables and can be drawn stroke by stroke', async () => {
    const { logoSvg } = loadContent();
    assert.doesNotMatch(logoSvg, /(fill|stroke)="#/);
    assert.match(logoSvg, /var\(--accent\)/);
    assert.match(logoSvg, /pathLength="1"/);
    assert.doesNotMatch(logoSvg, /<script/i);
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
      const { projects } = loadContent();
      for (const f of ['index.html', 'about/index.html', 'work/index.html', 'services/index.html', 'contact/index.html', 'contact/thanks/index.html', '404.html', 'css/brand.css', 'js/validate.js', 'js/site.js', 'js/depth-stage.js', 'js/theme-boot.js', 'vendor/gsap.min.js', 'img/depth/plane.webp', ...projects.map((p) => `work/${p.slug}/index.html`)]) {
        assert.ok(existsSync(join(out, f)), f);
      }
      for (const f of ['index.html', 'work/index.html', 'contact/index.html', 'contact/thanks/index.html', `work/${projects[0].slug}/index.html`]) {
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
