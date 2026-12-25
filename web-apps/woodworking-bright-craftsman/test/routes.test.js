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
  budget: '$25,000 to $50,000',
  timeline: 'In 3 to 6 months',
  location: '12401',
  message: 'White oak kitchen, about 14 feet of base cabinets and an island.',
};

// Smallest valid JPEG header bytes plus padding: enough for the type check.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
const multipart = (app, fields, files = []) => {
  let req = request(app).post('/contact');
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  for (const f of files) req = req.attach('photos', f.buffer, { filename: f.name, contentType: f.type });
  return req;
};

describe('pages', () => {
  const app = createApp({ mailer: fakeMailer() });
  const pages = [
    ['/', 'Custom woodwork, built in our shop and fitted in your home.'],
    ['/about', 'A small shop with a long bench.'],
    ['/work', 'Filter projects by type'],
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

  test('home page has the hero slides, services, wood species, before/after and process', async () => {
    const { site, projects } = loadContent();
    const res = await request(app).get('/');
    assert.equal((res.text.match(/data-slide /g) || []).length, site.home.slides.length);
    const slides = JSON.parse(res.text.match(/<script type="application\/json" id="slides-data">(.*?)<\/script>/s)[1]);
    assert.equal(slides[0].title, projects.find((p) => p.slug === site.home.slides[0].project).title);
    for (const s of site.services) assert.ok(res.text.includes(`From <strong>$${s.from.toLocaleString('en-US')}</strong>`), s.name);
    for (const w of site.home.woods.species) assert.ok(res.text.includes(w.name), w.name);
    assert.match(res.text, /type="range"[^>]*data-ba-range/);
    assert.equal((res.text.match(/class="step reveal"/g) || []).length, site.home.process.steps.length);
    assert.match(res.text, /data-hero-pause/);
  });

  test('home page preloads the right hero photo for phones and for desktops', async () => {
    const res = await request(app).get('/');
    assert.match(res.text, /rel="preload" as="image" href="\/projects\/hero-walnut-island-portrait\.webp" media="\(max-width: 760px\)"/);
    assert.match(res.text, /rel="preload" as="image" href="\/projects\/hero-walnut-island-1600\.webp"[^>]*media="\(min-width: 761px\)"/);
  });

  test('footer credits every photographer', async () => {
    const { credits } = loadContent();
    const res = await request(app).get('/about');
    for (const c of credits) assert.ok(res.text.includes(c.photographer.replace(/&/g, '&amp;')), c.photographer);
  });

  test('services show a "from" price for each service', async () => {
    const { site } = loadContent();
    const res = await request(app).get('/services');
    for (const s of site.services) assert.ok(res.text.includes(`<dt>From</dt><dd>$${s.from.toLocaleString('en-US')}</dd>`), s.name);
  });

  test('gallery lists every project from content/projects.json', async () => {
    const { projects } = loadContent();
    const res = await request(app).get('/work');
    for (const p of projects) assert.ok(res.text.includes(p.title), p.title);
    assert.equal((res.text.match(/data-category="/g) || []).length, projects.length);
    const data = JSON.parse(res.text.match(/<script type="application\/json" id="projects-data">(.*?)<\/script>/s)[1]);
    assert.equal(data.length, projects.length);
    assert.ok(data.every((p) => /-(1200|1440|1600)\.webp$/.test(p.src)));
    assert.ok(data.every((p) => p.story.length > 40));
  });

  test('unknown page returns the 404 page', async () => {
    const res = await request(app).get('/no-such-page');
    assert.match(res.type, /html/);
    assert.equal(res.status, 404);
    assert.ok(res.text.includes('We could not find that page.'));
  });

  test('?service= preselects the project type', async () => {
    const res = await request(app).get('/contact?service=doors-stairs');
    assert.match(res.text, /value="Doors or stairs" checked/);
    const res2 = await request(app).get('/contact?service=built-ins');
    assert.match(res2.text, /value="Built-ins or shelving" checked/);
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
    assert.ok(mailer.sent[0].text.includes('Budget: $25,000 to $50,000'));
  });

  test('ticked rooms arrive in the email, from a urlencoded or a multipart form', async () => {
    const mailer = fakeMailer();
    const app = createApp({ mailer });
    const a = await request(app).post('/contact').type('form').send({ ...valid, rooms: ['Kitchen', 'Dining room'] });
    assert.equal(a.status, 303);
    assert.ok(mailer.sent[0].text.includes('Rooms: Kitchen, Dining room'));
    let req = request(app).post('/contact');
    for (const [k, v] of Object.entries(valid)) req = req.field(k, v);
    const b = await req.field('rooms', 'Bedroom').field('rooms', 'Hallway or stairs');
    assert.equal(b.status, 303);
    assert.ok(mailer.sent[1].text.includes('Rooms: Bedroom, Hallway or stairs'));
  });

  test('a room that is not in the list is refused and the ticks are kept', async () => {
    const mailer = fakeMailer();
    const res = await request(createApp({ mailer })).post('/contact').type('form').send({ ...valid, rooms: ['Kitchen', 'Moon base'] });
    assert.equal(res.status, 422);
    assert.equal(mailer.sent.length, 0);
    assert.ok(res.text.includes('Choose rooms from the list'));
    assert.match(res.text, /value="Kitchen" checked/);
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

  test('multipart request with photos emails them as attachments', async () => {
    const mailer = fakeMailer();
    const res = await multipart(createApp({ mailer }), valid, [
      { buffer: JPEG, name: 'kitchen-wall.jpg', type: 'image/jpeg' },
      { buffer: JPEG, name: '../sneaky name.jpg', type: 'image/jpeg' },
    ]);
    assert.equal(res.status, 303);
    assert.equal(mailer.sent.length, 1);
    const att = mailer.sent[0].attachments;
    assert.equal(att.length, 2);
    assert.deepEqual(att.map((a) => a.filename), ['kitchen-wall.jpg', 'sneaky-name.jpg']);
    assert.ok(Buffer.isBuffer(att[0].content));
    assert.match(mailer.sent[0].text, /Photos: 2 attached/);
  });

  test('multipart request without photos still works', async () => {
    const mailer = fakeMailer();
    const res = await multipart(createApp({ mailer }), valid);
    assert.equal(res.status, 303);
    assert.equal(mailer.sent[0].attachments.length, 0);
  });

  test('a file that is not really an image is refused with a fix-it message', async () => {
    const mailer = fakeMailer();
    const res = await multipart(createApp({ mailer }), valid, [{ buffer: Buffer.from('<?php system($_GET[1]); ?>'.padEnd(64)), name: 'photo.jpg', type: 'image/jpeg' }]);
    assert.equal(res.status, 422);
    assert.equal(mailer.sent.length, 0);
    assert.ok(res.text.includes('is not a photo we can open'));
    assert.ok(res.text.includes('value="jordan@example.com"'), 'typed values kept');
  });

  test('more than 4 photos are refused', async () => {
    const mailer = fakeMailer();
    const five = Array.from({ length: 5 }, (_, i) => ({ buffer: JPEG, name: `p${i}.jpg`, type: 'image/jpeg' }));
    const res = await multipart(createApp({ mailer }), valid, five);
    assert.equal(res.status, 422);
    assert.ok(res.text.includes('Attach up to 4 photos'));
    assert.equal(mailer.sent.length, 0);
  });

  test('a photo over 8 MB is refused', async () => {
    const mailer = fakeMailer();
    const big = Buffer.concat([JPEG, Buffer.alloc(8 * 1024 * 1024 + 10)]);
    const res = await multipart(createApp({ mailer }), valid, [{ buffer: big, name: 'huge.jpg', type: 'image/jpeg' }]);
    assert.equal(res.status, 422);
    assert.ok(res.text.includes('larger than 8 MB'));
    assert.equal(mailer.sent.length, 0);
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

  test('oversized text field in a multipart form is rejected', async () => {
    const res = await multipart(createApp({ mailer: fakeMailer() }), { ...valid, message: 'x'.repeat(30_000) });
    assert.equal(res.status, 413);
  });
});
