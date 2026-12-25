# Woodworking company website: walk through finished rooms in 360° (Node.js, Express 5)

Open-source sample project with a fictional business, Alder Row Joinery.

A five-page website for a custom woodworking company that only has a logo: Home, About, Portfolio, Services and a Get a quote page. The home page opens with a scroll-driven walk through three bright, finished rooms in real 360° photos: a sunlit kitchen, a pine-lined attic room and a stair hall. Each room has a caption that names the woodwork. The Portfolio page lets visitors look around the same rooms themselves and tap hotspots that open a card about each piece. The quote form takes project type, rooms, budget, timeline and photos, is checked on the server and is emailed to the shop. Colors, fonts and logo come from one brand file.

**Live demo:** https://calvyrn.github.io/portfolio/sites/woodworking-showroom-360/
(The demo is the static export: the form checks your input and previews photos but sends nothing.)

| Desktop | Phone |
|---|---|
| ![Home page on desktop](docs/desktop.jpg) | ![Home page on a phone](docs/mobile.jpg) |

## What it does

- **Five pages plus thank-you and 404**, rendered on the server with EJS. No front-end framework.
- **360° walk through finished rooms** on the home page: real equirectangular photos in a Three.js sphere, driven by scroll with smoothed keyframes and crossfades between rooms. A still poster of the first view shows at once (a portrait one on phones); the 3D viewer starts when the visitor begins to scroll and only redraws when the view changes. Keyframes and captions live in `content/site.json`.
- **Interactive 360° tour** on the Portfolio page: room buttons, drag and arrow-key look-around, zoom, full screen, and hotspots that open a card with the wood, the finish and a "quote for something similar" link.
- **Portfolio** with a filter (kitchens, built-ins, furniture, stairs), counts, shareable `?category=` and `?project=` links, and a lightbox with the project story, previous/next, keyboard arrows, swipe and focus return.
- **Services with prices**: a "from" price, a typical range, what is included and the lead time for each service, plus what moves the price, the woods we use (real grain photos) and an FAQ.
- **Craft promises** instead of invented reviews or numbers: a two-year guarantee, one written price, solid wood where it counts and a clean install.
- **Quote form**:
  - Project type, rooms (tick any), budget, timeline, location, details, name, email, phone.
  - Up to 4 photos (JPG, PNG, WebP, HEIC, 8 MB each) with previews and remove buttons. On the server, photos are kept in memory, checked by their actual bytes (not the file name) and attached to the email. Nothing is written to disk.
  - Every error says what to fix, with an error summary linking to each field. The browser uses the same rules as the server (one shared module).
  - Honeypot field and rate limiting (5 requests per 15 minutes per IP by default), checked before uploads are read.
  - Nodemailer over SMTP. Without SMTP settings the request is printed to the console, so it works out of the box in development.
  - Post/redirect/get to a thank-you page, so refreshing never resubmits.
- **Logo-matched theming** from `config/brand.json`, with `npm run palette` to suggest colors from a logo file. Text colors are checked against WCAG AA.
- **Mobile-first and accessible**: skip link, visible focus, labels and fieldsets, 44 px touch targets, `prefers-reduced-motion`, no horizontal scroll at 360 px.
- **Fast**: self-hosted variable fonts, a trimmed Three.js bundle, WebP photos in two sizes (`srcset`, lazy loading), 3K panoramas on phones and 6K on large screens, gzip and long caching in production.
- **Secure defaults**: Helmet headers with a Content Security Policy, body and upload limits, escaped output, safe attachment names.
- **Static export** (`npm run build:static`) for GitHub Pages or any static host.

Lighthouse (mobile, static demo served locally without compression): Home: Performance 84, Accessibility 100, Best Practices 100, SEO 100. Other pages: Performance 91 to 98, 100 for the rest.

## Quick start

Requires Node.js 22 or newer.

```bash
npm install
npm run dev          # http://localhost:3000, restarts on file changes
npm test             # 59 tests: pages, form, rooms, uploads, honeypot, rate limit, theming, content checks, static export
npm run lint
```

To send real email locally, copy `.env.example` to `.env` and fill in the SMTP settings. `npm run dev` reads `.env` automatically.

## Project structure

```
config/brand.json        name, logo, 4 colors, fonts
content/site.json        all page text, the 360° walk (keyframes and captions), tour hotspots, services and prices, woods, form options
content/projects.json    portfolio projects (title, category, wood, finish, place, story, photo, alt text)
public/                  css, js, fonts, images, panoramas, vendor (three-lite, lenis)
views/                   EJS pages and partials
src/app.js               routes, quote form handling, security middleware
src/lib/                 theming, validation, uploads, mailer, content loader
src/client/three-lite.js the Three.js parts the viewer uses (bundled by `npm run vendor`)
scripts/                 static export, palette from logo, photo resizing, vendor bundling
test/                    node:test + supertest
docs/CREDITS.md          where every photo and panorama comes from
```

## Updating the site (for the shop)

**Text.** All words on the site are in `content/site.json`: headings, the three room captions, tour hotspots, services, prices (`from`, `range`), lead times, woods, FAQ, contact details and form options. Edit, save, refresh. In development every change shows on refresh; in production restart the server.

**A new portfolio project.**

1. Resize the photo (any size from your phone is fine):
   ```bash
   npm run images -- ~/Pictures/walnut-table.jpg walnut-table
   ```
   This writes `public/projects/walnut-table-960.webp` and `-1440.webp` (narrower for tall photos) and prints the `image` and `size` values to use.
2. Add an entry to `content/projects.json`:
   ```json
   {
     "slug": "walnut-table",
     "title": "Walnut dining table",
     "category": "furniture",
     "wood": "Black walnut",
     "finish": "Hardwax oil",
     "place": "Stowe",
     "time": "7 weeks",
     "summary": "A trestle table for eight with a breadboard top.",
     "story": ["What the client asked for.", "What we made and how."],
     "image": "/projects/walnut-table",
     "size": [1440, 960],
     "alt": "Walnut dining table with a trestle base in a bright dining room",
     "featured": true
   }
   ```
   `category` is one of `kitchens`, `built-ins`, `furniture`, `stairs`. `featured: true` also shows it on the home page. If something is missing, the server stops with a message that says which project and which field to fix.

**Logo and colors.** Put the logo in `public/img/`, set `logo` in `config/brand.json`, then:
```bash
npm run palette -- public/img/logo.svg --write
```
It picks a dark primary (buttons), an accent (honey details) and a light page color from the logo and saves them to `brand.json`. Adjust by hand if you like; text colors are recalculated for contrast automatically.

**Your own 360° photos.** Save equirectangular JPEGs (2:1) as `public/pano/<name>-3k.jpg` (3072 wide) and optionally `<name>-6k.jpg` (6144 wide, used on large screens only), set `walk.scenes.*.file` in `content/site.json`, and adjust the keyframes `[progress, yaw, pitch, field of view]` so each caption lands on the right view. Yaw 0 is the center of the photo; positive turns right. Keep pitch between -18 and +10 so the camera never stares at the floor or ceiling (a test checks this). Tour hotspots use the same yaw and pitch.

## Deploying

**Node host (Render, Railway, a VPS with PM2, Hostinger Node.js apps).** Build command `npm ci --omit=dev`, start command `npm start`. Set the variables from `.env.example` (`SMTP_*`, `MAIL_FROM`, `QUOTE_TO`, `NODE_ENV=production`, and `TRUST_PROXY=1` behind a proxy so rate limiting sees real visitor IPs).

**Static host (GitHub Pages, Netlify).** `npm run build:static` writes `dist/` with relative links that work from any folder. The form there is a demo; for a static site, point the form at a form service instead.

Options: `--out <dir>` and `--shared-pano <scene>=<folder>/` to reuse 360° photos already hosted in another folder instead of copying them.

## Credits

360° photos: [Poly Haven](https://polyhaven.com) (CC0), real photographs: studio_country_hall, pine_attic and church_stairway; signs and brand marks were painted out. Other photos: Unsplash photographers, listed file by file in [docs/CREDITS.md](docs/CREDITS.md). Fonts: Noto Serif Display and Plus Jakarta Sans (SIL Open Font License, see `public/fonts/`). Three.js and Lenis (MIT).

The business, projects, prices and the 555 phone number are fictional.
