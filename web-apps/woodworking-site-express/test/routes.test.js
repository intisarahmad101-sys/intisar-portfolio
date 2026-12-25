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
  phone: '(828) 555-0199',
  projectType: 'Kitchen',
  budget: '$15,000 to $40,000',
  timeline: 'In 3 to 6 months',
  location: '28801',
  message: 'White oak kitchen, about 14 feet of base cabinets and an island.',
};

describe('pages', () => {
  const app = createApp({ mailer: fakeMailer() });
  const pages = [
    ['/', 'Woodwork drawn for your room'],
    ['/about', 'A small shop that builds things properly.'],
    ['/work', 'Filter projects by category'],
    ['/services', 'Get a quote for kitchens'],
    ['/contact', 'Tell us about your project.'],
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
    const res = await request(app).get('/contact?service=doors');
    assert.match(res.text, /value="Doors" checked/);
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
