# Woodworking company website with a 360° workshop walk (Node.js, Express 5)

Open-source sample project with a fictional business, Kerfwright Woodworks.

A five-page website for a custom woodworking company: Home, About, Portfolio, Services and a Get a quote page. The home page opens with a scroll-driven walk through a real 360° workshop: scrolling moves the camera from the timber store to the machines, the bench and the finishing loft, with a caption for each step. The quote form takes project type, budget, timeline and photos, is checked on the server and is emailed to the shop. Colors, fonts and logo come from one brand file.

**Live demo:** https://calvyrn.github.io/portfolio/sites/woodworking-workshop-360/
(The demo is the static export: the form checks your input and previews photos but sends nothing.)

| Desktop | Phone |
|---|---|
| ![Home page on desktop](docs/desktop.jpg) | ![Home page on a phone](docs/mobile.jpg) |

## What it does

- **Five pages plus thank-you and 404**, rendered on the server with EJS. No front-end framework.
- **Real 360° workshop walk** on the home page: equirectangular photos in a Three.js sphere, driven by scroll with smoothed keyframes, crossfading between rooms. A still poster of the first view shows instantly; the viewer loads after the page and fades in. It only redraws when the view changes. Keyframes and captions live in `content/site.json`.
- **Depth-3D photo**: a hand-finishing photo with a depth map, rendered as a relief the camera moves through while you scroll.
- **Interactive 360° tour** on the About page with room buttons, hotspots, zoom and full screen.
- **Portfolio** with a filter (kitchens and built-ins, furniture, doors), counts, shareable `?category=` and `?project=` links, and a lightbox with previous/next, keyboard arrows, swipe and focus return.
- **Services with prices**: a "from" price, a typical range, what is included and the lead time for each service, plus what moves the price and an FAQ.
- **Quote form**:
  - Project type and budget as large tap targets, timeline, location, details, name, email, phone.
  - Up to 4 photos (JPG, PNG, WebP, HEIC, 8 MB each) with previews and remove buttons. On the server, photos are kept in memory, checked by their actual bytes (not the file name) and attached to the email. Nothing is written to disk.
  - Every error says what to fix, with an error summary linking to each field. The browser uses the same rules as the server (one shared module).
  - Honeypot field and rate limiting (5 requests per 15 minutes per IP by default), checked before uploads are read.
  - Nodemailer over SMTP. Without SMTP settings the request is printed to the console, so it works out of the box in development.
  - Post/redirect/get to a thank-you page, so refreshing never resubmits.
- **Logo-matched theming** from `config/brand.json`, with `npm run palette` to suggest colors from a logo file. Text colors on light and dark sections are checked against WCAG AA.
- **Mobile-first and accessible**: skip link, visible focus, labels and fieldsets, 44 px touch targets, `prefers-reduced-motion` (no smooth scroll, pinning or parallax), no horizontal scroll at 360 px.
- **Fast**: self-hosted variable fonts, a trimmed Three.js bundle, responsive JPEGs (`srcset`, lazy loading), 3K panoramas on phones and 6K on large screens, gzip and long caching in production.
- **Secure defaults**: Helmet headers with a Content Security Policy, body and upload limits, escaped output, safe attachment names.
- **Static export** (`npm run build:static`) for GitHub Pages or any static host.

Lighthouse (mobile, static demo): Home: Performance 85, Accessibility 100, Best Practices 100, SEO 100. Other pages: Performance 97 to 99, 100 for the rest.

## Quick start

Requires Node.js 22 or newer.

```bash
npm install
npm run dev          # http://localhost:3000, restarts on file changes
npm test             # 52 tests: pages, form, uploads, honeypot, rate limit, theming, content checks, static export
npm run lint
```

To send real email locally, copy `.env.example` to `.env` and fill in the SMTP settings. `npm run dev` reads `.env` automatically.

## Project structure

```
config/brand.json        name, logo, 4 colors, fonts
content/site.json        all page text, 360° walk keyframes and captions, services and prices, form options
content/projects.json    portfolio projects (title, category, wood, finish, photo, alt text)
public/                  css, js, fonts, images, panoramas, vendor (three-lite, lenis)
views/                   EJS pages and partials
src/app.js               routes, quote form handling, security middleware
src/lib/                 theming, validation, uploads, mailer, content loader
src/client/three-lite.js the Three.js parts the viewer uses (bundled by `npm run vendor`)
scripts/                 static export, palette from logo, image resizing, vendor bundling
test/                    node:test + supertest
```

## Updating the site (for the shop)

**Text.** All words on the site are in `content/site.json`: headings, the four walk captions, services, prices (`from`, `range`), lead times, FAQ, contact details and form options. Edit, save, refresh. In development every change shows on refresh; in production restart the server.

**A new portfolio project.**

1. Resize the photo (any size from your phone is fine):
   ```bash
   npm run images -- ~/Pictures/walnut-table.jpg walnut-table
   ```
   This writes `public/projects/walnut-table-960.jpg` and `-1440.jpg` and prints the `image` and `size` values to use.
2. Add an entry to `content/projects.json`:
   ```json
   {
     "slug": "walnut-table",
     "title": "Walnut dining table",
     "category": "furniture",
     "wood": "Black walnut",
     "finish": "Hardwax oil",
     "place": "Lake Oswego",
     "summary": "A trestle table for eight with a breadboard top.",
     "image": "/projects/walnut-table",
     "size": [1440, 960],
     "alt": "Walnut dining table with a trestle base in a bright dining room",
     "featured": true
   }
   ```
   `category` is one of `kitchens`, `furniture`, `doors`. `featured: true` also shows it in the strip on the home page. If something is missing, the server stops with a message that says which project and which field to fix.

**Logo and colors.** Put the logo in `public/img/`, set `logo` in `config/brand.json`, then:
```bash
npm run palette -- public/img/logo.svg --write
```
It picks a dark primary, an accent and a light surface from the logo and saves them to `brand.json`. Adjust by hand if you like; text colors are recalculated for contrast automatically.

**Your own 360° photos.** Save equirectangular JPEGs (2:1) as `public/pano/<name>-3k.jpg` (3072 wide) and optionally `<name>-6k.jpg` (6144 wide, used on large screens only), set `walk.scenes.*.file` in `content/site.json`, and adjust the keyframes `[progress, yaw, pitch, field of view]` so each caption lands on the right view. Yaw 0 is the center of the photo; positive turns right.

## Deploying

**Node host (Render, Railway, a VPS with PM2, Hostinger Node.js apps).** Build command `npm ci --omit=dev`, start command `npm start`. Set the variables from `.env.example` (`SMTP_*`, `MAIL_FROM`, `QUOTE_TO`, `NODE_ENV=production`, and `TRUST_PROXY=1` behind a proxy so rate limiting sees real visitor IPs).

**Static host (GitHub Pages, Netlify).** `npm run build:static` writes `dist/` with relative links that work from any folder. The form there is a demo; for a static site, point the form at a form service instead.

Options: `--out <dir>` and `--shared-pano <scene>=<folder>/` to reuse 360° photos already hosted in another folder instead of copying them.

## Credits

360° photos and workshop photos: [Poly Haven](https://polyhaven.com) (CC0), real photographs; brand names and readable signs were painted out of the machine-shop panorama. Other photos: Unsplash. Fonts: Besley and Schibsted Grotesk (SIL Open Font License, see `public/fonts/`). Three.js and Lenis (MIT).

The business, projects, prices and the 555 phone number are fictional.
