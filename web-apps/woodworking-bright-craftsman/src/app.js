import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import { join } from 'node:path';
import { ROOT, loadContent } from './lib/content.js';
import { brandCss } from './lib/brand.js';
import { validateQuote, FIELD_ORDER } from './lib/validate.js';
import { createMailer, quoteEmail } from './lib/mailer.js';
import { photoUpload, PHOTO_LIMITS } from './lib/uploads.js';

export const PAGES = [
  { id: 'home', path: '/', view: 'home', nav: 'Home' },
  { id: 'about', path: '/about', view: 'about', nav: 'About' },
  { id: 'work', path: '/work', view: 'work', nav: 'Portfolio' },
  { id: 'services', path: '/services', view: 'services', nav: 'Services' },
  { id: 'contact', path: '/contact', view: 'contact', nav: 'Contact' },
];

const TITLES = {
  home: (c) => `${c.brand.legalName} | ${c.site.home.title}`,
  about: (c) => `${c.site.about.title} | ${c.brand.legalName}`,
  work: (c) => `Portfolio: kitchens, built-ins, furniture, doors and stairs | ${c.brand.legalName}`,
  services: (c) => `Services and prices | ${c.brand.legalName}`,
  contact: (c) => `${c.site.quote.title} | ${c.brand.legalName}`,
  thanks: (c) => `Request received | ${c.brand.legalName}`,
  notFound: (c) => `Page not found | ${c.brand.legalName}`,
};

const DESCRIPTIONS = {
  home: (c) => `${c.site.home.lead} Workshop in Kingston, NY, serving the ${c.site.contact.area}.`,
  about: (c) => c.site.about.lead,
  work: () => 'Kitchens, built-ins, furniture, doors and stairs designed, built and fitted by our shop. Filter by type and open any project for the story.',
  services: (c) => c.site.services.map((s) => `${s.name} from $${s.from.toLocaleString('en-US')}`).join(', ') + '. Fixed written quotes after a free visit.',
  contact: (c) => c.site.quote.lead,
  thanks: (c) => c.site.quote.thanks.text,
  notFound: () => 'The page you asked for does not exist.',
};

// Pages whose first section is a full-bleed photo, so the header starts with light text.
const OVER_PHOTO = new Set(['home']);

export const money = (n) => '$' + Number(n).toLocaleString('en-US');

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
  // Responsive photo: `base` is the path without the size, e.g. /projects/oak-desk -> oak-desk-800.webp, oak-desk-1440.webp
  const img = (base, widths = [800, 1440], sizes = '(min-width: 900px) 50vw, 100vw') => {
    const ws = [...widths].sort((a, b) => a - b);
    return {
      src: `${asset(base)}-${ws[0]}.webp`,
      srcset: ws.map((w) => `${asset(base)}-${w}.webp ${w}w`).join(', '),
      sizes,
      large: `${asset(base)}-${ws.at(-1)}.webp`,
    };
  };
  const project = (slug) => content.projects.find((p) => p.slug === slug);
  return {
    ...content,
    pages: PAGES,
    page: { id, path, title: TITLES[id](content), description: DESCRIPTIONS[id](content), over: OVER_PHOTO.has(id) },
    href,
    asset,
    img,
    project,
    money,
    isStatic,
    year: new Date().getFullYear(),
    errors: {},
    values: {},
    fieldOrder: FIELD_ORDER,
    photoLimits: PHOTO_LIMITS,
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
        directives: {
          'img-src': ["'self'", 'data:', 'blob:'],
          'form-action': ["'self'"],
          'frame-src': ['https://www.google.com'],
          'upgrade-insecure-requests': null,
        },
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

  const render = (res, id, view, extra = {}, status = 200) => {
    const content = getContent();
    res.status(status).render(`pages/${view}`, { ...pageLocals(content, id, { path: res.req.path }), ...extra });
  };

  for (const p of PAGES) {
    if (p.id === 'contact') continue;
    app.get(p.path, (req, res) => render(res, p.id, p.view));
  }

  app.get('/contact', (req, res) => {
    const { site } = getContent();
    const service = site.services.find((s) => s.slug === req.query.service);
    render(res, 'contact', 'contact', { values: service ? { projectType: service.quoteType } : {} });
  });

  // Checked before the form is parsed, so repeated uploads are refused without being read.
  const quoteLimiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      const { site } = getContent();
      render(res, 'contact', 'contact', {
        notice: { kind: 'error', text: `Too many requests from your connection. Please wait 15 minutes and try again, or call us at ${site.contact.phone}.` },
      }, 429);
    },
  });

  app.post('/contact', quoteLimiter, express.urlencoded({ extended: false, limit: '20kb' }), photoUpload(), async (req, res, next) => {
    try {
      const content = getContent();
      // Hidden field that people never see. Bots that fill it get the normal thank-you page and nothing is sent.
      if (req.body?.company_website) return res.redirect(303, '/contact/thanks');

      const { values, errors } = validateQuote(req.body, content.site.quote);
      if (req.uploadError) errors.photos = req.uploadError;
      if (Object.keys(errors).length) return render(res, 'contact', 'contact', { values, errors }, 422);

      try {
        await mailer.send(quoteEmail(values, content.brand.legalName, req.files || []));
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
