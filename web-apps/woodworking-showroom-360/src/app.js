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
  { id: 'contact', path: '/contact', view: 'contact', nav: 'Get a quote' },
];

const TITLES = {
  home: (c) => `${c.brand.legalName} | ${c.site.home.title}`,
  about: (c) => `${c.site.about.title} | ${c.brand.legalName}`,
  work: (c) => `Portfolio: kitchens, built-ins, stairs and furniture | ${c.brand.legalName}`,
  services: (c) => `Services and prices | ${c.brand.legalName}`,
  contact: (c) => `${c.site.quote.title} | ${c.brand.legalName}`,
  thanks: (c) => `Request received | ${c.brand.legalName}`,
  notFound: (c) => `Page not found | ${c.brand.legalName}`,
};

const DESCRIPTIONS = {
  home: (c) => `${c.site.home.lead} Walk through three finished rooms in real 360° photos.`,
  about: (c) => c.site.about.lead,
  work: () => 'Kitchens, built-ins, stairs and furniture designed and built in our shop. Look around three finished rooms in 360° and filter the portfolio by type.',
  services: (c) => c.site.services.map((s) => `${s.name} from $${s.from.toLocaleString('en-US')}`).join(', ') + '. Fixed written quotes after a site visit.',
  contact: (c) => c.site.quote.lead,
  thanks: (c) => c.site.quote.thanks.text,
  notFound: () => 'The page you asked for does not exist.',
};


export const money = (n) => '$' + Number(n).toLocaleString('en-US');

/**
 * Template locals shared by the server and the static export.
 * In static mode every link is relative, so the build works from any sub-folder.
 * `sharedPano` (static builds only) maps a scene id to another folder that already holds its
 * 360° photos (<file>-3k.jpg and <file>-6k.jpg), relative to the site root.
 */
export function pageLocals(content, id, { isStatic = false, depth = 0, path = '/', sharedPano = {} } = {}) {
  const prefix = depth === 0 ? './' : '../'.repeat(depth);
  const href = (target) => {
    if (!isStatic) return target;
    const clean = target.replace(/^\//, '');
    const [p, hash] = clean.split('#');
    const pathPart = p === '' ? '' : p.includes('?') ? p.replace('?', '/?') : `${p}/`;
    return prefix + pathPart + (hash ? `#${hash}` : '');
  };
  const asset = (target) => (isStatic ? prefix + target.replace(/^\//, '') : target);
  const panos = {};
  for (const [sid, s] of Object.entries(content.site.walk.scenes)) {
    const shared = sharedPano[sid];
    panos[sid] = shared
      ? { small: `${prefix}${shared}${s.file}-3k.jpg`, large: `${prefix}${shared}${s.file}-6k.jpg` }
      : { small: asset(content.panos[sid].small), large: content.panos[sid].large ? asset(content.panos[sid].large) : null };
  }
  // Each photo has two WebP files: <base>-<large width>.webp and a small one two thirds as wide
  // (see scripts/images.js). `size` is the large file's [width, height].
  const img = (base, size, sizes = '(min-width: 900px) 50vw, 100vw') => {
    const [w] = size;
    const small = Math.round((w * 2) / 3);
    return {
      src: `${asset(base)}-${small}.webp`,
      srcset: `${asset(base)}-${small}.webp ${small}w, ${asset(base)}-${w}.webp ${w}w`,
      sizes,
      large: `${asset(base)}-${w}.webp`,
    };
  };
  return {
    ...content,
    panos,
    pages: PAGES,
    page: { id, path, title: TITLES[id](content), description: DESCRIPTIONS[id](content), over: id === 'home' },
    href,
    asset,
    img,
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
