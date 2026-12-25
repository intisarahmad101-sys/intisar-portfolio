# Woodworking company website, editorial edition (Node.js, Express 5)

Open-source sample project with a fictional business, Sorrel & Kerf Joinery.

A five-page website for a custom woodworking shop, designed around its logo: Home, About, Work (gallery plus a case-study page per project), Services and a four-step quote request that is validated on the server and emailed to the shop. Every color on the site comes from one brand file filled in from the logo, and a built-in Brand preview lets a client watch the whole site re-theme around three sample logos in real time.

**Live demo:** https://calvyrn.github.io/portfolio/sites/woodworking-editorial/
(The demo is the static export: the quote form checks your input but sends nothing.)

| Desktop | Phone |
|---|---|
| ![Home page on desktop](docs/desktop.jpg) | ![Home page on a phone](docs/mobile.jpg) |

## What it does

- **Logo-first intro.** On the first visit the home page draws the logo stroke by stroke, shows the three colors taken from it, and blooms those colors out into the page. It works with any SVG logo you drop in (see below), plays once per visit, can be skipped, and is turned off for visitors who prefer reduced motion.
- **"How a piece is made" depth-3D story.** A pinned section where five real workshop photos move in depth as you scroll: each photo has a depth map estimated from it, so the camera seems to move through the scene, and each photo grows out of the next from near to far. Plain WebGL (about 8 KB), loaded only when the section is close, paused off screen. Without WebGL or with reduced motion it becomes a normal list of photos and captions.
- **Selected work rail.** Featured projects scroll sideways while the section is pinned on desktop, and swipe on phones.
- **Case-study page for every project:** the brief, the wood, the joinery, the finish, a measured front-elevation drawing that draws itself, and shop photos with a lightbox.
- **Services with "from" prices**, what each job includes, lead times, woods and FAQs.
- **Four-step quote wizard** (project type, size and budget, timeline and place, contact details) with a progress bar, step-by-step validation, a review of your answers before sending, and a fallback to one plain form without JavaScript:
  - Server-side validation with the same rules the browser uses; every error says how to fix it.
  - Error summary linking to each field; the wizard opens the step that has the problem.
  - Honeypot field and `express-rate-limit` (5 requests per 15 minutes per IP by default).
  - Sends with Nodemailer over SMTP; without SMTP settings it prints the request to the console.
  - Post/redirect/get to a thank-you page, so refreshing never resubmits.
- **Brand preview** (About page and footer): three sample logos with their palettes. Clicking one re-themes every page with a circular reveal, swaps the logo in the header and footer, and stays applied while you browse. Contrast for text and buttons is recalculated for each palette.
- **Fast and accessible:** Lighthouse mobile on the static demo: Performance 99, Accessibility 100, Best Practices 100, SEO 100 (home page). Self-hosted fonts, WebP photos with `srcset`, lazy loading, WCAG AA contrast, visible focus, 44 px targets, keyboard paths for every control.
- **Secure defaults:** Helmet headers with a Content Security Policy (no inline scripts), 20 KB body limit, escaped output, logo files cleaned of scripts before they are placed in the page.
- **Static export** (`npm run build:static`) for GitHub Pages or any static host.

Stack: Express 5, EJS, GSAP with ScrollTrigger, Lenis smooth scrolling (one scroll owner: Lenis is driven from GSAP's ticker), a small WebGL module, Nodemailer. No front-end framework or build step.

## Quick start

Requires Node.js 22 or newer.

```bash
npm install
npm run dev          # http://localhost:3000, restarts on file changes
npm test             # 45 tests
npm run lint
```

To send real email locally, copy `.env.example` to `.env` and fill in the SMTP settings. `npm run dev` reads `.env` automatically. Add `?nointro` to the home page URL to skip the logo intro while you work.

## Project structure

```
config/brand.json        name, logo, 4 colors, fonts, Brand preview samples
content/site.json        all page text, services and prices, contact details, quote options
content/projects.json    projects: title, category, drawing type, brief, wood, joinery, finish, photos
public/img/              logo.svg, sample logos, photos (-1440.webp and -800.webp) and depth maps
public/js/               site.js (motion, wizard, preview), depth-stage.js (WebGL), theme-boot.js
public/vendor/           GSAP, ScrollTrigger and Lenis (self-hosted, no CDN)
views/                   EJS pages and partials
src/app.js               routes, quote form handling, security middleware
src/lib/                 brand theming, validation, mailer, content loader, drawings
scripts/                 static export, palette from logo
test/                    node:test + supertest
```

## Re-theme for a new client: logo, colors and type

1. Save the client's logo as `public/img/logo.svg`. An SVG made of paths, circles or rectangles works best; the intro draws each shape's outline, then fades in its fill. Fixed colors in the SVG are swapped for the brand colors automatically.
2. Pull a palette from the logo, or type the four colors yourself:

```bash
npm run palette -- public/img/logo.svg            # prints 4 colors
npm run palette -- public/img/logo.svg --write    # saves them to config/brand.json
```

3. Check `config/brand.json`:

```json
{
  "name": "Sorrel & Kerf",
  "legalName": "Sorrel & Kerf Joinery",
  "tagline": "Joinery and furniture",
  "logo": "/img/logo.svg",
  "colors": { "primary": "#4a2620", "accent": "#93a05b", "surface": "#ece8e1", "text": "#1a1714" },
  "colorNames": { "primary": "Sorrel", "accent": "Leaf", "surface": "Bone" }
}
```

| Color | Where it is used |
|---|---|
| `primary` | buttons, the call-to-action band, the logo outline, selected choices |
| `accent` | the logo fill, dimension lines, step numbers, the reveal glow in the depth story |
| `surface` | page background (alternate sections are a slight tint of it); a dark surface gives a dark site |
| `text` | body text |

Refresh the page. `/css/brand.css` is generated from this file, including text colors that stay readable on each background (checked against WCAG AA). `colorNames` are the swatch labels shown on the home page.

**Fonts:** put `.woff2` files in `public/fonts/` and change `fonts.heading` and `fonts.body`. The included Cormorant Garamond and Familjen Grotesk are under the SIL Open Font License (see `public/fonts/`).

**Brand preview:** it is a sales tool for showing the client what the site looks like with other logos. Edit or replace the samples under `preview.samples`, or set `"preview": { "enabled": false }` before launch to remove it from every page.

## Update text and photos (no code)

**Text:** everything you read is in `content/site.json`: headings, the five "How a piece is made" stages, services with their "from" prices and what they include, woods, FAQs, contact details and the choices in the quote wizard. Edit and refresh.

**Photos:** each photo needs two sizes in `public/img/`: `name-1440.webp` (1440 px wide) and `name-800.webp`. Keep each under about 300 KB. Then refer to it by `name` in the content files, for example `"img": "lathe"` in a stage of `home.making.chapters`, or in a project's `photos`.

For the depth effect in the "How a piece is made" section, a photo also needs a grayscale depth map at `public/img/depth/name.webp` (about 512 px wide, white is near, black is far). The included maps were made with the open Depth Anything V2 model; any depth estimation tool works, and a photo without a map can still be used everywhere else on the site.

**Projects:** add or edit an entry in `content/projects.json`:

```json
{
  "slug": "walnut-trestle-table",
  "title": "Walnut trestle dining table",
  "category": "furniture",
  "featured": true,
  "drawing": "table",
  "wood": "Black walnut",
  "size": "9 ft by 40 in, seats ten",
  "leadTime": "8 weeks",
  "summary": "A ten-seat table with a bookmatched top...",
  "problem": "A family of eight needed one table...",
  "woodNote": "Two wide walnut boards from the same log...",
  "joinery": "Through-tenons with tapered wedges...",
  "finish": "Hand-rubbed oil and wax...",
  "photos": [{ "img": "plane", "caption": "Laying out the trestle tenons." }]
}
```

`category` is one of `kitchens`, `furniture`, `built-ins`, `doors`. `drawing` is one of `kitchen`, `table`, `stool`, `desk`, `bookcase`, `windowseat`, `door`, `bed`. `featured: true` puts the project in the home page rail. The server checks these values on start and tells you exactly what is wrong.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | no | Port to listen on (default 3000). Most hosts set this for you. |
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

The app is a standard Node.js web server: `npm install --omit=dev` then `npm start`.

### Render or Railway

1. Create a web service from the repository and set the root directory to this folder.
2. Build command `npm install --omit=dev`, start command `npm start`.
3. Add the environment variables above, including `NODE_ENV=production` and `TRUST_PROXY=1`.

### Any VPS (Ubuntu) with PM2 and Nginx

```bash
git clone <repo> && cd <repo>/web-apps/woodworking-editorial
npm install --omit=dev
cp .env.example .env && nano .env           # SMTP settings, NODE_ENV=production, TRUST_PROXY=1
npm install -g pm2
pm2 start src/server.js --name woodworking --node-args="--env-file=.env"
pm2 save && pm2 startup
```

Point an Nginx `server` block at `http://127.0.0.1:3000` and add HTTPS with `sudo certbot --nginx -d example.com`.

### cPanel (Setup Node.js App)

Upload the folder without `node_modules`, create a Node.js 22 application with startup file `src/server.js`, add the environment variables (with `TRUST_PROXY=1`), then **Run NPM Install** and **Restart**.

### Static hosting (no email)

```bash
npm run build:static                      # writes dist/
npm run build:static -- --out ../some/dir
```

Every page becomes `folder/index.html` with relative links, so the output works from a domain root or any sub-folder. The form validates in the browser and shows "Demo: nothing was sent".

## Tests

`npm test` runs 45 tests with the built-in Node test runner and supertest:

- every page and every case study returns 200 with its content; unknown pages and projects get the 404 page
- the home page has the logo intro, five depth stages and the work rail; the logo uses brand variables, not fixed colors
- a valid request is emailed with Reply-To and redirects; invalid requests return 422 with field errors and kept values; output is escaped
- honeypot submissions are dropped; the rate limit returns 429; oversized bodies return 413; an SMTP failure shows a friendly error
- validation rules and wizard step order, contrast for the brand and every Brand preview palette, drawings, palette extraction
- the static export writes every page, script and depth map with no root-absolute URLs

## Credits and notes

Workshop photos: Unsplash. Depth maps estimated from those photos with Depth Anything V2. GSAP and ScrollTrigger (GreenSock standard license), Lenis (MIT). Fonts under the SIL Open Font License.

The business, address, phone number (a 555 number) and email (example.com) are fictional, and so are the projects and prices. There are no customer reviews, ratings or client names on the site; add real ones only with permission.
