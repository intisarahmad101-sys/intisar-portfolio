# Woodworking company website (Node.js, Express 5)

Open-source sample project with a fictional business.

A five-page website for a custom woodworking shop: Home, About, Our work (filterable gallery), Services and a Get a quote page whose form is validated on the server and emailed to the shop. The whole look comes from one brand file, so a new logo and four colors re-theme every page.

**Live demo:** https://calvyrn.github.io/portfolio/sites/woodworking-express/
(The demo is the static export: the form checks your input but sends nothing.)

| Desktop | Phone |
|---|---|
| ![Home page on desktop](docs/desktop.jpg) | ![Home page on a phone](docs/mobile.jpg) |

## What it does

- **Five pages plus thank-you and 404**, rendered with EJS templates and plain modern CSS. No front-end framework; all CSS and JS together is about 35 KB before compression.
- **Gallery filter** by kitchens, furniture, built-ins and doors, with result counts, a shareable `?category=` URL and a keyboard-friendly project dialog.
- **Quote form** with name, email, phone, location, project type, budget, timeline and details:
  - Server-side validation; every error says what to fix ("Enter a phone number with 7 to 15 digits, for example (828) 555-0147, or leave it blank").
  - Error summary at the top linking to each field, inline messages tied to inputs with `aria-describedby`, and the typed values kept.
  - The browser runs the same rules (one shared module) for instant feedback.
  - Honeypot field and `express-rate-limit` (5 requests per 15 minutes per IP by default).
  - Sends with Nodemailer over SMTP. Without SMTP settings it prints the request to the console, so it works out of the box in development.
  - Post/redirect/get to a thank-you page, so refreshing never resubmits.
- **Logo-matched theming** from `config/brand.json`. Readable text colors on buttons and dark bands are chosen by WCAG contrast ratio, so a new palette stays accessible.
- **Mobile-first and accessible**: skip link, visible focus states, labels and fieldsets, 44 px touch targets, `prefers-reduced-motion`, no horizontal scroll at 360 px.
- **Fast**: self-hosted fonts (preloaded, `font-display: swap`), SVG images with fixed dimensions, lazy loading below the fold, gzip, long cache for static files in production.
- **Secure defaults**: Helmet headers with a Content Security Policy, 20 KB body limit, escaped output, no inline scripts.
- **Static export** (`npm run build:static`) for GitHub Pages or any static host.

Lighthouse (mobile, static demo): Performance 100, Accessibility 100, Best Practices 100, SEO 100.

## Quick start

Requires Node.js 22 or newer.

```bash
npm install
npm run dev          # http://localhost:3000, restarts on file changes
npm test             # 35 tests: pages, form validation, honeypot, rate limit, theming, static export
npm run lint
```

To send real email locally, copy `.env.example` to `.env` and fill in the SMTP settings. `npm run dev` reads `.env` automatically.

## Project structure

```
config/brand.json        name, logo, 4 colors, fonts
content/site.json        all page text, services, contact details, form options
content/projects.json    gallery projects (title, category, wood, photo, alt text)
public/                  css, js, fonts, logo, project photos
views/                   EJS pages and partials (header, footer, cards)
src/app.js               routes, quote form handling, security middleware
src/lib/                 brand theming, validation, mailer, content loader
scripts/                 static export, palette from logo, placeholder images
test/                    node:test + supertest
```

## Re-theme for a new client: logo and four colors

1. Put the logo in `public/img/` (SVG is best; PNG works).
2. Edit `config/brand.json`:

```json
{
  "name": "Hartwell & Grain",
  "legalName": "Hartwell & Grain Woodworks",
  "tagline": "Custom woodworking",
  "logo": "/img/logo.svg",
  "colors": {
    "primary": "#3d2b1f",
    "accent": "#c98b3f",
    "surface": "#f7f2ea",
    "text": "#1f1a16"
  }
}
```

| Color | Where it is used |
|---|---|
| `primary` | header links, dark "How it works" band, call-to-action panel, selected filters |
| `accent` | main buttons, step numbers, underline on the current page, focus rings |
| `surface` | page background (alternate sections are a slight tint of it) |
| `text` | body text and footer background |

Refresh the page. `/css/brand.css` is generated from this file, including text colors that stay readable on each background. If an accent is too light to use as text, a darker shade is calculated for headings and labels automatically.

**Don't know the colors?** Pull a suggestion from the logo:

```bash
npm run palette -- public/img/client-logo.svg           # prints 4 colors
npm run palette -- public/img/client-logo.png --write   # saves them to brand.json
```

**Fonts:** drop the `.woff2` files in `public/fonts/` and change `fonts.heading` and `fonts.body` in `brand.json`. The included Fraunces and Figtree are under the SIL Open Font License (see `public/fonts/`).

## Update text and photos (no code)

**Text:** everything you read on the site is in `content/site.json`: headings, paragraphs, services and what they include, lead times, woods, contact details, and the options in the quote form (project types, budgets, timelines). Edit and refresh.

**Gallery photos:**

1. Add the photo to `public/projects/`, ideally a 1600 x 1200 JPG or WebP under 300 KB.
2. Add or edit an entry in `content/projects.json`:

```json
{
  "slug": "white-oak-shaker-kitchen",
  "title": "White oak shaker kitchen",
  "category": "kitchens",
  "wood": "Rift-sawn white oak",
  "summary": "Full-height cabinets with inset shaker doors...",
  "image": "/projects/white-oak-shaker-kitchen.jpg",
  "alt": "White oak kitchen with inset shaker doors and brass pulls",
  "featured": true
}
```

`category` must be one of `kitchens`, `furniture`, `built-ins` or `doors`. `featured: true` puts the project on the home page (the first five are shown). Write `alt` as a short description of the photo for screen readers.

The images that ship with the project are placeholders drawn by `scripts/make-placeholders.js` (wood grain and a line drawing, labelled "Placeholder"). Remove the `placeholder` key from an entry once it has a real photo. The hero and About images are `public/img/hero.svg` and `public/img/shop.svg`; replace them the same way and update the `src` in `views/pages/home.ejs` and `about.ejs`.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | no | Port to listen on (default 3000). Most hosts set this for you. |
| `NODE_ENV` | no | `production` turns on long cache headers for static files. |
| `SMTP_HOST` | for email | SMTP server. If unset, quote requests are printed to the log. |
| `SMTP_PORT` | no | 587 (default) or 465. |
| `SMTP_SECURE` | no | `true` for port 465. |
| `SMTP_USER`, `SMTP_PASS` | usually | SMTP login. |
| `MAIL_FROM` | yes with SMTP | Sender, e.g. `"Shop website <website@yourdomain.com>"`. Use an address on a domain your SMTP provider is allowed to send for. |
| `QUOTE_TO` | yes with SMTP | Inbox that receives quote requests. The customer's address is set as Reply-To. |
| `QUOTE_RATE_LIMIT` | no | Submissions per IP per 15 minutes (default 5). |
| `TRUST_PROXY` | behind a proxy | `1` on Render, Railway, Heroku-style hosts or behind Nginx, so rate limiting sees the visitor's IP. |

## Deployment

The app is a standard Node.js web server: `npm install --omit=dev` then `npm start`.

### Render

1. New **Web Service**, connect the repository, set **Root Directory** to this folder.
2. Build command `npm install --omit=dev`, start command `npm start`.
3. Add the environment variables above, including `NODE_ENV=production` and `TRUST_PROXY=1`.

### Railway

1. New project from the repository, set the service **Root Directory** to this folder.
2. Railway detects Node and runs `npm start`. Add the variables under **Variables**, with `TRUST_PROXY=1`.
3. Under **Networking**, generate a domain or attach your own.

### Any VPS (Ubuntu) with PM2 and Nginx

```bash
# on the server, as a non-root user with Node 22 installed
git clone <repo> && cd <repo>/web-apps/woodworking-site-express
npm install --omit=dev
cp .env.example .env && nano .env           # SMTP settings, NODE_ENV=production, TRUST_PROXY=1
npm install -g pm2
pm2 start src/server.js --name woodworking --node-args="--env-file=.env"
pm2 save && pm2 startup                     # restart on reboot
```

Nginx site (`/etc/nginx/sites-available/woodworking`):

```nginx
server {
    server_name example.com www.example.com;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable it, then add HTTPS with Certbot: `sudo certbot --nginx -d example.com -d www.example.com`.

### cPanel (Setup Node.js App)

1. Upload this folder (without `node_modules`) to, for example, `~/woodworking`.
2. In cPanel open **Setup Node.js App** > **Create Application**: Node.js 22, mode Production, application root `woodworking`, application URL your domain, startup file `src/server.js`.
3. Add the environment variables in the same screen, then click **Run NPM Install** and **Restart**.
4. cPanel runs the app behind its own proxy, so set `TRUST_PROXY=1`. Use the SMTP details of a mailbox created in cPanel **Email Accounts** (host is usually `mail.yourdomain.com`, port 465, `SMTP_SECURE=true`).

### Static hosting (no email)

```bash
npm run build:static                      # writes dist/
npm run build:static -- --out ../some/dir
```

Every page becomes `folder/index.html` with relative links, so the output works from a domain root or any sub-folder (GitHub Pages, Netlify, S3). The form validates in the browser and shows "Demo: nothing was sent". For a static site that still emails quotes, point the form `action` at a form service and remove `data-demo`.

## Tests

`npm test` runs 35 tests with the built-in Node test runner and supertest:

- every page returns 200 with its content; unknown URLs get the 404 page
- the gallery lists every project; `?service=` preselects the form
- a valid request is emailed with Reply-To and redirects; invalid requests return 422 with field errors and kept values; output is escaped
- honeypot submissions are dropped; the rate limit returns 429; oversized bodies return 413; an SMTP failure shows a friendly error
- validation rules, brand contrast for several palettes, palette extraction, console mailer fallback
- the static export writes every page with no root-absolute URLs

## Notes

The business, address, phone number (a 555 number) and email (example.com) are fictional. There are no customer reviews, ratings or client names on the site; add real ones only with permission.
