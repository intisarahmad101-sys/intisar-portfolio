import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import { join } from 'node:path';
import { ROOT, loadContent } from './lib/content.js';
import { brandCss, preloadFonts } from './lib/brand.js';
import * as pricing from './lib/pricing.js';
import { validateQuote, FIELD_ORDER } from './lib/validate.js';
import { createMailer, quoteEmail } from './lib/mailer.js';

export const PAGES = [
  { id: 'home', path: '/', view: 'home', nav: 'Home' },
  { id: 'about', path: '/about', view: 'about', nav: 'About' },
  { id: 'work', path: '/work', view: 'work', nav: 'Gallery' },
  { id: 'services', path: '/services', view: 'services', nav: 'Services' },
  { id: 'contact', path: '/contact', view: 'contact', nav: 'Get a quote' },
];

const TITLES = {
  home: (c) => `${c.brand.legalName} | ${c.site.home.title}`,
  about: (c) => `${c.site.about.title} | ${c.brand.legalName}`,
  work: (c) => `Gallery: tables, furniture and joinery | ${c.brand.legalName}`,
  services: (c) => `Services | ${c.brand.legalName}`,
  contact: (c) => `${c.site.quote.title} | ${c.brand.legalName}`,
  thanks: (c) => `Request received | ${c.brand.legalName}`,
  notFound: (c) => `Page not found | ${c.brand.legalName}`,
};

const DESCRIPTIONS = {
  home: (c) => c.site.home.lead,
  about: (c) => c.site.about.lead,
  work: () => 'Dining tables, benches, desks and the joinery inside them, plus photos from the workshop. Filter by category and open any piece.',
  services: (c) => c.site.services.map((s) => `${s.name}: ${s.summary}`).join(' '),
  contact: (c) => c.site.quote.lead,
  thanks: (c) => c.site.quote.thanks.text,
  notFound: () => 'The page you asked for does not exist.',
};

/**
 * Template locals shared by the server and the static export.
 * In static mode every link is relative, so the build works from any sub-folder.
 */
export function pageLocals(content, id, { isStatic = false, depth = 0, path = '/' } = {}) {
  const prefix = depth === 0 ? './' : '../'.repeat(depth);
  const href = (target) => {
    if (!isStatic) return target;
    const clean = target.replace(/^\//, '');
    const [p, hash] = clean.split('#');
    const pathPart = p === '' ? '' : p.includes('?') ? p.replace('?', '/?') : `${p}/`;
    return prefix + pathPart + (hash ? `#${hash}` : '');
  };
  const asset = (target) => (isStatic ? prefix + target.replace(/^\//, '') : target);
  return {
    ...content,
    pages: PAGES,
    page: { id, path, title: TITLES[id](content), description: DESCRIPTIONS[id](content) },
    href,
    asset,
    isStatic,
    year: new Date().getFullYear(),
    errors: {},
    values: {},
    fieldOrder: FIELD_ORDER,
    notice: null,
    pricing,
    design: null,
    fontPreloads: preloadFonts(content.brand),
    json: (v) => JSON.stringify(v).replace(/</g, '\\u003c'),
  };
}

/** Form values prefilled from a configurator design (also done in the browser on the static site). */
export function designValues(design, catalog) {
  return {
    projectType: 'Dining table',
    dimensions: `${design.length} x ${design.width} cm, seats ${pricing.seatsFor(design.length, design.width, catalog)}`,
    design: pricing.encodeDesign(design),
    message: `${pricing.describe(design, catalog)}\n\n`,
  };
}

export function createApp(options = {}) {
  const env = options.env || process.env;
  const mailer = options.mailer || createMailer(env);
  const limit = options.rateLimit || { windowMs: 15 * 60 * 1000, limit: Number(env.QUOTE_RATE_LIMIT || 5) };
  const getContent = options.content ? () => options.content : loadContent;

  const app = express();
  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', join(ROOT, 'views'));
  if (env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'img-src': ["'self'", 'data:', 'blob:'], 'form-action': ["'self'"], 'upgrade-insecure-requests': null },
      },
    }),
  );
  app.use(compression());

  app.get('/css/brand.css', (req, res) => {
    res.type('text/css').set('Cache-Control', 'no-cache').send(brandCss(getContent().brand));
  });
  app.use(express.static(join(ROOT, 'public'), { maxAge: env.NODE_ENV === 'production' ? '7d' : 0 }));

  const render = (res, id, view, extra = {}, status = 200) => {
    const content = getContent();
    res.status(status).render(`pages/${view}`, { ...pageLocals(content, id, { path: res.req.path }), ...extra });
  };

  for (const p of PAGES) {
    if (p.id === 'contact') continue;
    app.get(p.path, (req, res) => render(res, p.id, p.view));
  }

  app.get('/contact', (req, res) => {
    const { site, configurator } = getContent();
    const design = typeof req.query.design === 'string' ? pricing.parseDesign(req.query.design, configurator) : null;
    if (design) {
      return render(res, 'contact', 'contact', { design, values: designValues(design, configurator) });
    }
    const service = site.services.find((s) => s.slug === req.query.service);
    render(res, 'contact', 'contact', { values: service ? { projectType: service.quoteType } : {} });
  });

  const quoteLimiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      const { site } = getContent();
      render(res, 'contact', 'contact', {
        values: req.body || {},
        notice: { kind: 'error', text: `Too many requests from your connection. Please wait 15 minutes and try again, or call us at ${site.contact.phone}.` },
      }, 429);
    },
  });

  app.post('/contact', express.urlencoded({ extended: false, limit: '20kb' }), quoteLimiter, async (req, res, next) => {
    try {
      const content = getContent();
      // Hidden field that people never see. Bots that fill it get the normal thank-you page and nothing is sent.
      if (req.body?.company_website) return res.redirect(303, '/contact/thanks');

      const { values, errors, ok } = validateQuote(req.body, { ...content.site.quote, catalog: content.configurator });
      const design = values.design ? pricing.parseDesign(values.design, content.configurator) : null;
      if (!ok) return render(res, 'contact', 'contact', { values, errors, design }, 422);

      try {
        await mailer.send(quoteEmail(values, content.brand.legalName, content.configurator));
      } catch (err) {
        console.error('[quote] sending failed:', err.message);
        return render(res, 'contact', 'contact', {
          values,
          design,
          notice: { kind: 'error', text: `Your request could not be sent just now. Nothing was lost: please try again in a minute, or email ${content.site.contact.email}.` },
        }, 502);
      }
      res.redirect(303, '/contact/thanks');
    } catch (err) {
      next(err);
    }
  });

  app.get('/contact/thanks', (req, res) => render(res, 'thanks', 'thanks'));

  app.use((req, res) => render(res, 'notFound', '404', {}, 404));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    if (status === 413) {
      return res.status(413).type('text/plain').send('That request is too large. Please shorten the project details and try again.');
    }
    if (status >= 500) console.error(err);
    res.status(status).type('text/plain').send(status >= 500 ? 'Something went wrong on our side. Please try again, or call the shop.' : 'That request could not be read. Please go back and try again.');
  });

  return app;
}
