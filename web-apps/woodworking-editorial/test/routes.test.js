import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadContent } from '../src/lib/content.js';

function fakeMailer() {
  const sent = [];
  return { sent, mode: 'test', send: async (m) => sent.push(m) };
}

const valid = {
  name: 'Jordan Lee',
  email: 'jordan@example.com',
  phone: '(845) 555-0199',
  projectType: 'Kitchen',
  size: 'A whole room',
  budget: '$15,000 to $40,000',
  timeline: 'In 3 to 6 months',
  location: '12401',
  message: 'White oak kitchen, about 14 feet of base cabinets and an island.',
};

describe('pages', () => {
  const app = createApp({ mailer: fakeMailer() });
  const pages = [
    ['/', 'Drawn for the room.'],
    ['/about', 'A small shop, on purpose.'],
    ['/work', 'Filter projects by category'],
    ['/services', 'Get a quote for kitchens'],
    ['/contact', 'Four steps to a first price.'],
    ['/contact/thanks', 'your request is in'],
    ['/work/walnut-trestle-table', 'The joinery'],
  ];
  for (const [path, text] of pages) {
    test(`GET ${path} returns 200 with page content`, async () => {
      const res = await request(app).get(path);
      assert.equal(res.status, 200);
      assert.match(res.type, /html/);
      assert.ok(res.text.includes(text), `expected "${text}" on ${path}`);
    });
  }

  test('current page is marked in the navigation', async () => {
    const res = await request(app).get('/work');
    assert.match(res.text, /href="\/work" aria-current="page"/);
  });

  test('case study pages show the brief, wood, joinery, finish and a drawing', async () => {
    const { projects } = loadContent();
    const app2 = createApp({ mailer: fakeMailer() });
    for (const p of projects) {
      const res = await request(app2).get(`/work/${p.slug}`);
      assert.equal(res.status, 200, p.slug);
      for (const text of [p.title, p.problem, p.woodNote, p.joinery, p.finish]) assert.ok(res.text.includes(text.replace(/&/g, '&amp;').replace(/'/g, '&#39;')), `${p.slug}: ${text.slice(0, 30)}`);
      assert.match(res.text, /<svg class="drawing"/);
    }
  });

  test('unknown project slug returns 404', async () => {
    const res = await request(app).get('/work/no-such-project');
    assert.equal(res.status, 404);
  });

  test('home page has the logo intro, the depth-3D story and the selected work rail', async () => {
    const res = await request(app).get('/');
    assert.match(res.text, /data-intro/);
    assert.match(res.text, /class="logo-svg"/);
    assert.match(res.text, /pathLength="1"/);
    assert.equal((res.text.match(/data-chapter="/g) || []).length, 5);
    assert.match(res.text, /data-rail-track/);
    assert.doesNotMatch(res.text, /fill="#|stroke="#/, 'logo colors are brand variables, not fixed hex');
  });

  test('brand preview embeds three sample palettes with tokens', async () => {
    const res = await request(app).get('/about');
    const json = /<script type="application\/json" id="brand-samples">([^<]*)<\/script>/.exec(res.text)[1];
    const samples = JSON.parse(json);
    assert.equal(samples.length, 3);
    for (const s of samples) assert.match(s.tokens['--primary'], /^#[0-9a-f]{6}$/);
    assert.equal((res.text.match(/class="bp-chip"/g) || []).length, 6, 'about panel plus footer');
  });

  test('gallery lists every project from content/projects.json', async () => {
    const { projects } = loadContent();
    const res = await request(app).get('/work');
    for (const p of projects) assert.ok(res.text.includes(p.title), p.title);
    assert.equal((res.text.match(/data-category="/g) || []).length, projects.length);
  });

  test('unknown page returns the 404 page', async () => {
    const res = await request(app).get('/no-such-page');
    assert.equal(res.status, 404);
    assert.ok(res.text.includes('We could not find that page.'));
  });

  test('?service= preselects the project type', async () => {
    const res = await request(app).get('/contact?service=doors');
    assert.match(res.text, /value="Doors" checked/);
    assert.match(res.text, /data-step="3"/);
  });

  test('brand.css is generated from config/brand.json', async () => {
    const { brand } = loadContent();
    const res = await request(app).get('/css/brand.css');
    assert.equal(res.status, 200);
    assert.match(res.type, /css/);
    assert.ok(res.text.includes(`--primary: ${brand.colors.primary}`));
    assert.ok(res.text.includes(`font-family: '${brand.fonts.heading.family}'`));
  });

  test('security headers are set', async () => {
    const res = await request(app).get('/');
    assert.ok(res.headers['content-security-policy']);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-powered-by'], undefined);
  });
});

describe('quote form', () => {
  test('valid request is emailed and redirects to the thank-you page', async () => {
    const mailer = fakeMailer();
    const res = await request(createApp({ mailer })).post('/contact').type('form').send(valid);
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, '/contact/thanks');
    assert.equal(mailer.sent.length, 1);
    assert.match(mailer.sent[0].subject, /Kitchen from Jordan Lee/);
    assert.equal(mailer.sent[0].replyTo, 'Jordan Lee <jordan@example.com>');
    assert.ok(mailer.sent[0].text.includes('Budget: $15,000 to $40,000'));
    assert.ok(mailer.sent[0].text.includes('Size: A whole room'));
  });

  test('invalid request re-renders with field errors and keeps what was typed', async () => {
    const mailer = fakeMailer();
    const res = await request(createApp({ mailer }))
      .post('/contact')
      .type('form')
      .send({ ...valid, email: 'jordan@', message: 'short', budget: '' });
    assert.equal(res.status, 422);
    assert.equal(mailer.sent.length, 0);
    assert.ok(res.text.includes('Please fix these 3 to send your request'));
    assert.ok(res.text.includes('It should look like name@example.com'));
    assert.ok(res.text.includes('Choose a budget range.'));
    assert.match(res.text, /id="email-error"/);
    assert.match(res.text, /aria-invalid="true" aria-describedby="email-error"/);
    assert.match(res.text, /id="budget-error"/);
    assert.ok(res.text.includes('value="Jordan Lee"'), 'name is kept');
  });

  test('typed values are escaped when re-rendered', async () => {
    const res = await request(createApp({ mailer: fakeMailer() }))
      .post('/contact')
      .type('form')
      .send({ ...valid, name: '<script>alert(1)</script>', email: '' });
    assert.equal(res.status, 422);
    assert.ok(!res.text.includes('<script>alert(1)</script>'));
    assert.ok(res.text.includes('&lt;script&gt;'));
  });

  test('filled honeypot is silently dropped', async () => {
    const mailer = fakeMailer();
    const res = await request(createApp({ mailer })).post('/contact').type('form').send({ ...valid, company_website: 'http://spam.example' });
    assert.equal(res.status, 303);
    assert.equal(mailer.sent.length, 0);
  });

  test('mail failure shows a friendly error and keeps the form filled', async () => {
    const mailer = { send: async () => { throw new Error('SMTP down'); } };
    const orig = console.error;
    console.error = () => {};
    try {
      const res = await request(createApp({ mailer })).post('/contact').type('form').send(valid);
      assert.equal(res.status, 502);
      assert.ok(res.text.includes('could not be sent just now'));
      assert.ok(res.text.includes('value="jordan@example.com"'));
    } finally {
      console.error = orig;
    }
  });

  test('rate limit blocks repeated submissions', async () => {
    const mailer = fakeMailer();
    const app = createApp({ mailer, rateLimit: { windowMs: 60_000, limit: 3 } });
    for (let i = 0; i < 3; i++) {
      const ok = await request(app).post('/contact').type('form').send(valid);
      assert.equal(ok.status, 303);
    }
    const blocked = await request(app).post('/contact').type('form').send(valid);
    assert.equal(blocked.status, 429);
    assert.ok(blocked.text.includes('Too many requests'));
    assert.equal(mailer.sent.length, 3);
  });

  test('oversized body is rejected', async () => {
    const res = await request(createApp({ mailer: fakeMailer() }))
      .post('/contact')
      .type('form')
      .send({ ...valid, message: 'x'.repeat(30_000) });
    assert.equal(res.status, 413);
  });
});
