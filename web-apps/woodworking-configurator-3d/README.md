# Furniture maker website with a real-time 3D table configurator (Node.js, Express 5, Three.js)

Open-source sample project with a fictional business.

A five-page website for a custom woodworking shop whose home page is a live 3D dining table. Visitors scroll through the table (the edge, then the mortise-and-tenon joint pulling apart and closing again, then the boards), and land in a configurator: wood, edge, base, finish, length, width and seats. The price range and lead time update as they go, and **Get a quote for this design** carries the exact table into the quote form, which is checked on the server and emailed to the shop. The whole look comes from one brand file built around the logo.

**Live demo:** https://calvyrn.github.io/portfolio/sites/woodworking-configurator-3d/
(The demo is the static export: the form checks your input but sends nothing.)

| Desktop | Phone |
|---|---|
| ![Home page on desktop](docs/desktop.jpg) | ![Configurator on a phone](docs/mobile.jpg) |
| ![The joint pulled apart](docs/joint.jpg) | ![Gallery](docs/gallery.jpg) |

## What it does

- **Five pages plus thank-you and 404:** Home (3D story and configurator), About, Gallery, Services, Get a quote. EJS templates, plain modern CSS, no front-end framework.
- **3D configurator (Three.js):**
  - The table is modelled in code: square or live-edge top, tapered legs with aprons, a trestle with wedged through tenons, or a blackened steel sled. Mortises are real cavities in the legs, so the joint can come apart.
  - Real wood: scanned walnut, white oak, cherry and maple veneers (Poly Haven, CC0) with color, normal and roughness maps at true 1 m scale, tinted to each wood's oiled color. Finishes change sheen and clear coat (hardwax oil, matte waterborne, satin lacquer).
  - Studio light built in code (no HDR download), soft shadows, damped camera, drag to turn the table.
  - Scroll story: four beats with a camera move each; the joint opens with labels (tenon, mortise, pin) and closes again. The joint copy changes with the base you pick.
  - Performance: Three.js is loaded only when the visitor starts interacting (or after the page settles), the first paint is a pre-rendered poster of the same scene, rendering happens only when something changes, pauses off screen, and the pixel ratio is capped. Textures for the other woods are prefetched when the browser is idle.
  - Without WebGL the configurator still works; it says the 3D preview is unavailable and keeps pricing.
- **Live price and lead time** from `content/configurator.json`, using the same module in the browser and on the server (`src/lib/pricing.js`). "How this price is built" shows every line. The design is shareable in the URL (`?design=walnut-live-trestle-oil-240x100`).
- **Gallery** with category filter (shareable `?category=`), result count for screen readers, and a lightbox with previous/next and keyboard arrows. Design renders come from the same 3D engine; shop photos are labelled as such.
- **Services** with "from" prices, what is included and lead times, plus a six-step process timeline.
- **Quote form**: name, email, phone, project type, sizes, budget, timeline, location, details, plus the 3D design when there is one.
  - Server-side validation; every error says how to fix it. Error summary linking to each field, inline messages with `aria-describedby`, typed values kept. The browser runs the same rules (one shared module).
  - The design code is parsed and priced again on the server; a tampered one is dropped. The email to the shop includes the design in words, the estimate and the lead time.
  - Honeypot field and `express-rate-limit` (5 requests per 15 minutes per IP by default). Nodemailer over SMTP, or printed to the console when SMTP is not set. Post/redirect/get to a thank-you page.
- **Logo-matched theming** from `config/brand.json` (four colors, two fonts). Readable text colors on buttons, dark bands and the 3D stage are chosen by WCAG contrast ratio.
- **Accessible and fast**: skip link, visible focus, real radio buttons and range inputs in the configurator, 44 px touch targets, `prefers-reduced-motion`, no horizontal scroll at 360 px. Self-hosted fonts, WebP images with `srcset`, lazy loading, gzip, Helmet headers with a Content Security Policy.

Lighthouse (mobile, static demo): Performance 95 (home) to 99, Accessibility 100, Best Practices 100, SEO 100 on every page.

## Quick start

Requires Node.js 22 or newer.

```bash
npm install
npm run dev          # http://localhost:3000, restarts on file changes
npm test             # 49 tests: pages, configurator pricing, design hand-off, form validation, honeypot, rate limit, theming, static export
npm run lint
```

The browser code lives in `client/` and is bundled (with Three.js and Lenis, tree-shaken) into `public/js/` by `npm run build:js`. The bundle is committed, so `npm start` works without a build step; run `npm run build:js` after changing anything in `client/` or `src/lib/pricing.js` / `validate.js`.

To send real email locally, copy `.env.example` to `.env` and fill in the SMTP settings.

## Project structure

```
config/brand.json          name, logo, 4 colors, fonts
content/site.json          all page text, services and "from" prices, process steps, contact details, form options
content/configurator.json  woods, edges, bases, finishes, sizes, prices, lead times
content/projects.json      gallery items (title, category, photo or render, alt text)
client/                    browser code: site.js (shared), home.js (scroll story, configurator UI), stage.js + table.js (3D)
public/                    css, bundled js, fonts, logo, photos, renders, wood textures
views/                     EJS pages and partials
src/app.js                 routes, design hand-off, quote form, security middleware
src/lib/                   pricing, validation, mailer, brand theming, content loader
scripts/                   JS bundle, static export, palette from logo
test/                      node:test + supertest
```

## Change prices and options (no code)

Everything the configurator sells is in `content/configurator.json`:

| Key | What it controls |
|---|---|
| `species[].ratePerSqM` | price per square meter of top for each wood |
| `edges`, `bases`, `finishes` | name, price and extra weeks of each option |
| `length`, `width` | slider range and step in cm, and the default |
| `shopBase` | fixed design, milling and joinery cost |
| `rangeLow`, `rangeHigh`, `roundTo` | the range shown (total -8% to +12%, rounded to $50) |
| `baseWeeks`, `longTableCm`, `longTableWeeks`, `leadSpreadWeeks` | lead time: 6 weeks plus option weeks, +1 for tables 260 cm and longer, shown as a 2-week window |
| `seatWidthCm`, `endSeatsMinWidthCm` | seats: one per 65 cm along each side, plus the ends from 90 cm wide |

Worked example (the default table): 1,600 + 2.20 x 0.95 m x $1,450 + legs $900 = $5,531, shown as $5,100 to $6,200, 6 to 8 weeks, seats 8. The "from" price for dining tables on the Services page is the cheapest table (a test checks they match).

## Re-theme for a new client: logo and four colors

1. Put the logo in `public/img/` (SVG is best; PNG works).
2. Edit `config/brand.json`:

```json
{
  "name": "Alder & Vise",
  "legalName": "Alder & Vise Furniture Makers",
  "tagline": "Furniture makers",
  "logo": "/img/logo.svg",
  "colors": { "primary": "#1d2a2c", "accent": "#8fc2b0", "surface": "#eeebe5", "text": "#111417" }
}
```

| Color | Where it is used |
|---|---|
| `primary` | process band, primary buttons |
| `accent` | main buttons, active options in the configurator, the call-to-action band, focus rings |
| `surface` | light page background |
| `text` | body text, and the background of the 3D stage, footer and dark bands |

`/css/brand.css` is generated from this file, including text colors that stay readable on each background. Don't know the colors? `npm run palette -- public/img/client-logo.svg` suggests four from the logo (`--write` saves them).

**Fonts:** drop `.woff2` files in `public/fonts/` and list them under `fonts.heading.files` and `fonts.body.files` (keys like `"600"` or `"500 italic"`). Cormorant Garamond and Geist are under the SIL Open Font License (see `public/fonts/`).

## Update text and photos

**Text:** everything on the site is in `content/site.json`: headings, the four scroll beats, services and their "from" prices, process steps, woods, contact details and the quote form options. Edit and refresh.

**Gallery:** add a photo to `public/photos/` as two WebP files, `name-1400.webp` and `name-800.webp` (1400 and 800 px wide), then add an entry to `content/projects.json`:

```json
{
  "slug": "walnut-sideboard",
  "title": "Walnut sideboard",
  "category": "furniture",
  "wood": "Black walnut",
  "kind": "photo",
  "summary": "Four doors with hand-cut dovetails and a solid top.",
  "image": "/photos/walnut-sideboard-1400.webp",
  "thumb": "/photos/walnut-sideboard-800.webp",
  "width": 1400,
  "height": 1050,
  "alt": "Walnut sideboard with four doors against a white wall",
  "featured": true
}
```

`category` is one of `tables`, `furniture`, `joinery`, `shop`. `kind` is `photo` or `render` (shown as "Shop photo" or "Design render"). `featured: true` puts it in the strip on the home page. Write `alt` as a short description for screen readers. Replace the sample shop photos with the client's own before launch.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | no | Port to listen on (default 3000). |
| `NODE_ENV` | no | `production` turns on long cache headers for static files. |
| `SMTP_HOST` | for email | SMTP server. If unset, quote requests are printed to the log. |
| `SMTP_PORT` | no | 587 (default) or 465. |
| `SMTP_SECURE` | no | `true` for port 465. |
| `SMTP_USER`, `SMTP_PASS` | usually | SMTP login. |
| `MAIL_FROM` | yes with SMTP | Sender, e.g. `"Shop website <website@yourdomain.com>"`. |
| `QUOTE_TO` | yes with SMTP | Inbox that receives quote requests. The customer's address is set as Reply-To. |
| `QUOTE_RATE_LIMIT` | no | Submissions per IP per 15 minutes (default 5). |
| `TRUST_PROXY` | behind a proxy | `1` on Render, Railway or behind Nginx, so rate limiting sees the visitor's IP. |

## Deployment

A standard Node.js web server: `npm install --omit=dev` then `npm start`.

- **Render:** new Web Service, Root Directory = this folder, build `npm install --omit=dev`, start `npm start`, add the variables with `NODE_ENV=production` and `TRUST_PROXY=1`.
- **Railway:** new project from the repository, set the service Root Directory, add the variables with `TRUST_PROXY=1`, generate a domain.
- **VPS with PM2 and Nginx:** `npm install --omit=dev`, `cp .env.example .env`, `pm2 start src/server.js --name woodworking --node-args="--env-file=.env"`, `pm2 save && pm2 startup`, then proxy Nginx to port 3000 and add HTTPS with Certbot.
- **cPanel (Setup Node.js App):** Node.js 22, startup file `src/server.js`, add the variables (with `TRUST_PROXY=1`), Run NPM Install, Restart.
- **Static hosting (no email):** `npm run build:static` writes `dist/` with relative links (works from any sub-folder, e.g. GitHub Pages). The form validates in the browser and shows "Demo: nothing was sent". To keep emailing quotes on a static host, point the form `action` at a form service and remove `data-demo`.

## Tests

`npm test` runs 49 tests with the built-in Node test runner and supertest:

- every page returns 200 with its content; unknown URLs get the 404 page
- the home page renders the configurator with the default price; `?design=` prefills the quote form and shows the design card; a broken design is ignored
- pricing worked by hand for the default table and a table with every option; seats; the Services "from" price matches the cheapest table; designs round-trip and bad ones are rejected
- a valid request is emailed with Reply-To and the server-priced design; a tampered design is dropped; invalid requests return 422 with field errors and kept values; output is escaped
- honeypot submissions are dropped; the rate limit returns 429; oversized bodies return 413; an SMTP failure shows a friendly error
- brand contrast (including the dark stage), fonts, palette extraction, console mailer fallback
- the static export writes every page with no root-absolute URLs

## Credits and notes

The business, address, phone number (a 555 number), email (example.com) and prices are fictional. There are no customer reviews, ratings or client names on the site; add real ones only with permission.

- Wood textures: Poly Haven (CC0) — walnut veneer, oak veneer 01, cherry veneer, white maple veneer.
- Shop photos: Unsplash (Unsplash License). Replace with the client's own.
- Fonts: Cormorant Garamond and Geist, SIL Open Font License.
- Three.js and Lenis: MIT License.
