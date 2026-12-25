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
  phone: '(207) 555-0199',
  projectType: 'Dining table',
  dimensions: '240 x 100 cm',
  budget: '$5,000 to $10,000',
  timeline: 'In 3 to 6 months',
  location: '04101',
  message: 'A walnut table for ten with a trestle base, for an old farmhouse.',
};

describe('pages', () => {
  const app = createApp({ mailer: fakeMailer() });
  const pages = [
    ['/', 'See your table in walnut before we cut a single board.'],
    ['/about', 'Four makers, one shed by the water.'],
    ['/work', 'Filter the gallery by category'],
    ['/services', 'Built to order, priced in writing.'],
    ['/contact', 'Tell us about your piece.'],
    ['/contact/thanks', 'your request is in'],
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
    const res = await request(app).get('/contact?service=kitchens');
    assert.match(res.text, /value="Kitchen or cabinetry" checked/);
  });

  test('home page renders the configurator with the default price from content/configurator.json', async () => {
    const res = await request(app).get('/');
    // walnut 220 x 95, legs, square edge, oil: 1600 + 2.09 x 1450 (3031) + 900 = 5531 -> $5,100 to $6,200
    assert.ok(res.text.includes('<span data-low>$5,100</span> to <span data-high>$6,200</span>'));
    assert.ok(res.text.includes('6 to 8 weeks'));
    assert.match(res.text, /href="\/contact\?design=walnut-square-legs-oil-220x95" data-quote-link/);
    assert.match(res.text, /<script type="application\/json" id="catalog">\{"species"/);
  });

  test('?design= from the configurator prefills the quote form and shows the design', async () => {
    const res = await request(app).get('/contact?design=walnut-live-trestle-oil-240x100');
    assert.equal(res.status, 200);
    assert.match(res.text, /value="Dining table" checked/);
    assert.ok(res.text.includes('value="240 x 100 cm, seats 8"'));
    assert.ok(res.text.includes('name="design" value="walnut-live-trestle-oil-240x100"'));
    assert.ok(res.text.includes('Your 3D design is attached'));
    assert.ok(res.text.includes('Black walnut dining table, live edge top, trestle base'));
  });

  test('a broken ?design= is ignored', async () => {
    const res = await request(app).get('/contact?design=gold-square-legs-oil-220x95');
    assert.ok(res.text.includes('name="design" value=""'));
    assert.match(res.text, /data-design-card hidden/);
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
    assert.match(mailer.sent[0].subject, /Dining table from Jordan Lee/);
    assert.equal(mailer.sent[0].replyTo, 'Jordan Lee <jordan@example.com>');
    assert.ok(mailer.sent[0].text.includes('Budget: $5,000 to $10,000'));
    assert.ok(mailer.sent[0].text.includes('Sizes: 240 x 100 cm'));
  });

  test('a design sent with the form is priced again on the server and added to the email', async () => {
    const mailer = fakeMailer();
    const res = await request(createApp({ mailer })).post('/contact').type('form').send({ ...valid, design: 'oak-square-steel-satin-260x100' });
    assert.equal(res.status, 303);
    // oak 2.6 m2 x 1150 = 2990, + 1600 + steel 1100 + satin 320 = 6010 -> $5,550 to $6,750;
    // weeks 6 + steel 1 + satin 1 + long table 1 = 9 to 11
    assert.ok(mailer.sent[0].text.includes('3D design: White oak dining table, square, eased top, steel sled base, satin lacquer, 260 x 100 cm, seats 10. Estimate $5,550 to $6,750, 9 to 11 weeks.'));
  });

  test('a tampered design is dropped, not emailed', async () => {
    const mailer = fakeMailer();
    await request(createApp({ mailer })).post('/contact').type('form').send({ ...valid, design: 'walnut-square-legs-oil-999x95' });
    assert.ok(!mailer.sent[0].text.includes('3D design'));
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
