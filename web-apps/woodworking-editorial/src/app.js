import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import { join } from 'node:path';
import { ROOT, loadContent } from './lib/content.js';
import { brandCss } from './lib/brand.js';
import { validateQuote, FIELD_ORDER } from './lib/validate.js';
import { createMailer, quoteEmail } from './lib/mailer.js';
import { drawingSvg } from './lib/drawings.js';

export const PAGES = [
  { id: 'home', path: '/', view: 'home', nav: 'Home' },
  { id: 'about', path: '/about', view: 'about', nav: 'About' },
  { id: 'work', path: '/work', view: 'work', nav: 'Work' },
  { id: 'services', path: '/services', view: 'services', nav: 'Services' },
  { id: 'contact', path: '/contact', view: 'contact', nav: 'Get a quote' },
];

const TITLES = {
  home: (c) => `${c.brand.legalName} | ${c.site.home.title}`,
  about: (c) => `${c.site.about.title} | ${c.brand.legalName}`,
  work: (c) => `Selected work: kitchens, furniture, built-ins and doors | ${c.brand.legalName}`,
  project: (c, p) => `${p.title} | ${c.brand.legalName}`,
  services: (c) => `Services | ${c.brand.legalName}`,
  contact: (c) => `${c.site.quote.title} | ${c.brand.legalName}`,
  thanks: (c) => `Request received | ${c.brand.legalName}`,
  notFound: (c) => `Page not found | ${c.brand.legalName}`,
};

const DESCRIPTIONS = {
  home: (c) => c.site.home.lead,
  about: (c) => c.site.about.lead,
  work: () => 'Kitchens, furniture, built-ins and doors designed and built in our shop, each with drawings, wood, joinery and finish notes.',
  project: (c, p) => `${p.summary} ${p.wood}, ${p.size}.`,
  services: (c) => c.site.services.map((s) => `${s.name}: ${s.summary}`).join(' '),
  contact: (c) => c.site.quote.lead,
  thanks: (c) => c.site.quote.thanks.text,
  notFound: () => 'The page you asked for does not exist.',
};

/**
 * Template locals shared by the server and the static export.
 * In static mode every link is relative, so the build works from any sub-folder.
 */
export function pageLocals(content, id, { isStatic = false, depth = 0, path = '/', project = null } = {}) {
  const prefix = depth === 0 ? './' : '../'.repeat(depth);
  const href = (target) => {
    if (!isStatic) return target;
    const clean = target.replace(/^\//, '');
    const [p, hash] = clean.split('#');
    const pathPart = p === '' ? '' : p.includes('?') ? p.replace('?', '/?') : `${p}/`;
    return prefix + pathPart + (hash ? `#${hash}` : '');
  };
  const asset = (target) => (isStatic ? prefix + target.replace(/^\//, '') : target);
  // Responsive photo attributes for a name in public/img (see README: adding photos).
  const photo = (name, sizes = '100vw') => ({
    src: asset(`/img/${name}-1440.webp`),
    srcset: `${asset(`/img/${name}-800.webp`)} 800w, ${asset(`/img/${name}-1440.webp`)} 1440w`,
    sizes,
  });
  return {
    ...content,
    pages: PAGES,
    page: { id, path, title: TITLES[id](content, project), description: DESCRIPTIONS[id](content, project) },
    project,
    href,
    asset,
    photo,
    drawingSvg,
    samplesJson: JSON.stringify(content.samples.map((s) => ({ id: s.id, name: s.name, colorNames: s.colorNames || {}, tokens: s.tokens }))).replace(/</g, '\\u003c'),
    isStatic,
    year: new Date().getFullYear(),
    errors: {},
    values: {},
    fieldOrder: FIELD_ORDER,
    notice: null,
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
  app.get('/js/validate.js', (req, res) => {
    res.type('text/javascript').set('Cache-Control', 'no-cache').sendFile(join(ROOT, 'src', 'lib', 'validate.js'));
  });
  app.use(express.static(join(ROOT, 'public'), { maxAge: env.NODE_ENV === 'production' ? '7d' : 0 }));

  const render = (res, id, view, extra = {}, status = 200, project = null) => {
    const content = getContent();
    res.status(status).render(`pages/${view}`, { ...pageLocals(content, id, { path: res.req.path, project }), ...extra });
  };

  for (const p of PAGES) {
    if (p.id === 'contact') continue;
    app.get(p.path, (req, res) => render(res, p.id, p.view));
  }

  app.get('/work/:slug', (req, res, next) => {
    const project = getContent().projects.find((p) => p.slug === req.params.slug);
    if (!project) return next();
    render(res, 'project', 'project', {}, 200, project);
  });

  app.get('/contact', (req, res) => {
    const { site } = getContent();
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

      const { values, errors, ok } = validateQuote(req.body, content.site.quote);
      if (!ok) return render(res, 'contact', 'contact', { values, errors }, 422);

      try {
        await mailer.send(quoteEmail(values, content.brand.legalName));
      } catch (err) {
        console.error('[quote] sending failed:', err.message);
        return render(res, 'contact', 'contact', {
          values,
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
