# Woodworking company website, bright and photo-led (Node.js, Express 5)

Open-source sample project with a fictional business, Halden & Ash Woodworks.

A five-page website for a custom woodworking company that only has a logo: Home, About, Portfolio, Services and Contact (quote request). Colors and type are built around the logo, every page leads with real photographs of finished rooms, and the quote form is checked on the server and emailed to the shop through Nodemailer.

**Live demo:** https://calvyrn.github.io/portfolio/sites/woodworking-bright-craftsman/
(The demo is the static export: the form checks your input and previews photos but sends nothing.)

| Desktop | Phone |
|---|---|
| ![Home page on desktop](docs/desktop.jpg) | ![Home page on a phone](docs/mobile.jpg) |

## What it does

- **Home page**: a full-screen hero that crossfades slowly between four finished kitchens and dining rooms (with pause and project buttons), the four services with real photos and "from" prices, a sticky "recent work" list that follows the photo in view, a wood species strip with real grain close-ups, a before/after slider for refinishing, a four-step process, written promises (no invented stats or reviews) and a quote band.
- **Portfolio**: 20 projects in a masonry gallery, filtered by kitchens, built-ins, furniture or doors and stairs, with shareable `?category=` and `?project=` links and a lightbox that tells each project's story (keyboard arrows, swipe, focus return).
- **Services**: kitchens, built-ins, custom furniture, and doors and stairs, each with what is included, a "from" price, the typical range, lead time and links to a quote and matching projects. Plus what moves the price and an FAQ.
- **About**: the shop story with workshop photos, how the shop works and where it works.
- **Contact / quote request**:
  - Project type, rooms (tick any), budget, timeline, location, details, up to 4 photos, name, email, phone. A map placeholder that becomes a live Google map when you paste an embed link into `content/site.json`.
  - Photos are kept in memory, checked by their actual bytes (not the file name) and attached to the email. Nothing is written to disk.
  - Every error says what to fix, with a summary that links to each field. The browser uses the same rules as the server (one shared module).
  - Honeypot field and rate limiting (5 requests per 15 minutes per IP by default), checked before uploads are read.
  - Without SMTP settings the request is printed to the console, so it works out of the box in development.
  - Post/redirect/get to a thank-you page, so refreshing never resubmits.
- **Built around the logo**: `config/brand.json` holds the logo and four colors; `npm run palette` suggests them from a logo file. Text colors on every background are checked against WCAG AA.
- **Fast and mobile-first**: WebP photos in two sizes with `srcset`, a portrait crop of each hero photo for phones, the first hero photo preloaded and the others loaded only after the page, self-hosted variable fonts, no third-party requests. Lenis smooth scroll and a light GSAP headline reveal; `prefers-reduced-motion` turns motion and the slideshow off.
- **Accessible**: skip link, visible focus, labels and fieldsets, 44 px touch targets, keyboard-operable slider and filters, pause button on the slideshow.
- **Secure defaults**: Helmet headers with a Content Security Policy, body and upload limits, escaped output, safe attachment names.
- **Static export** (`npm run build:static`) for GitHub Pages or any static host.

Lighthouse (mobile, static demo): Home Performance 88 to 90, Accessibility 100, Best Practices 100, SEO 100. Other pages Performance 94 to 98, 100 for the rest.

## Quick start

Requires Node.js 22 or newer.

```bash
npm install
npm run dev          # http://localhost:3000, restarts on file changes
npm test             # 58 tests: pages, form, rooms, uploads, honeypot, rate limit, theming, content and photo checks, static export
npm run lint
```

To send real email locally, copy `.env.example` to `.env` and fill in the SMTP settings. `npm run dev` reads `.env` automatically.

## Project structure

```
config/brand.json        name, logo files, 4 colors, fonts
content/site.json        all page text: hero slides, services and prices, wood species, process, FAQ, contact details, form options
content/projects.json    portfolio projects (title, category, wood, finish, place, summary, story, photo, alt text)
content/credits.json     photographer for every photo (shown in the footer)
public/                  css, js, fonts, photos (projects/ and img/), vendor (lenis, gsap)
views/                   EJS pages and partials
src/app.js               routes, quote form handling, security middleware
src/lib/                 theming, validation, uploads, mailer, content loader
scripts/                 static export, palette from logo, photo resizing, vendor copy
test/                    node:test + supertest
```

## Updating the site (for the shop)

**Text and prices.** Every word on the site is in `content/site.json`: headings, services, `from` prices, ranges, lead times, the process steps, FAQ, contact details and the form options. Edit, save, refresh. In development every change shows on refresh; in production restart the server.

**A new portfolio project.**

1. Resize the photo (any size from your phone is fine):
   ```bash
   npm run images -- ~/Pictures/walnut-table.jpg walnut-table
   ```
   This writes `public/projects/walnut-table-800.webp` and `-1440.webp` and prints the `image`, `widths` and `size` lines to paste.
2. Add an entry to `content/projects.json`:
   ```json
   {
     "slug": "walnut-table",
     "title": "Walnut dining table",
     "category": "furniture",
     "wood": "Black walnut",
     "finish": "Hardwax oil",
     "place": "Rhinebeck, NY",
     "summary": "A trestle table for eight with a breadboard top.",
     "story": "Two or three sentences about the project, shown when someone opens it.",
     "image": "/projects/walnut-table",
     "widths": [800, 1440],
     "size": [1440, 960],
     "alt": "Walnut dining table with a trestle base in a bright dining room",
     "featured": false
   }
   ```
   `category` is one of `kitchens`, `built-ins`, `furniture`, `doors-stairs`. `featured: true` shows it in "Recent work" on the home page (the first four are used). If something is missing, the server stops with a message that says which project and which field to fix.

**Hero photos.** `home.slides` in `content/site.json` lists project slugs. For a new slide, also make a phone crop: `npm run images -- photo.jpg walnut-table-portrait --widths 1000` gives a file you rename to `walnut-table-portrait.webp` (crop it to a tall 5:8 shape first). `position` and `mobilePosition` set which part of the photo stays in view.

**Logo and colors.** Put the logo in `public/img/`, set `logo` (and `logoLight`, a version for photos) in `config/brand.json`, then:
```bash
npm run palette -- public/img/logo.svg --write
```
It picks a dark primary, an accent and a light surface from the logo and saves them. Text colors are recalculated for contrast automatically.

**Map.** Paste a Google Maps embed URL into `contact.mapEmbed` in `content/site.json`.

## Deploying

**Node host (Render, Railway, a VPS with PM2, Hostinger Node.js apps).** Build command `npm ci --omit=dev`, start command `npm start`. Set the variables from `.env.example` (`SMTP_*`, `MAIL_FROM`, `QUOTE_TO`, `NODE_ENV=production`, and `TRUST_PROXY=1` behind a proxy so rate limiting sees real visitor IPs).

**Static host (GitHub Pages, Netlify).** `npm run build:static -- --out <folder>` writes the site with relative links that work from any folder. The form there is a demo; for a static site, point the form at a form service instead.

## Credits

All 31 photos are real photographs from [Unsplash](https://unsplash.com) (Unsplash License). Photographers: Clay Banks, GoodLifeConstruction, ASR Design Studio, Lisa Anna, Brad Chapman, Callum Hill, mk. s, Pickawood, McFollis, Jonathan Borba, Julia, Jason Leung, Costa Live, Pavel Egorov, Filipp Romanovski, Domingo Alvarez E, Craft Kitties, Ryno Marais, Paulina Herpel, HENG YIN, Maria Kovalets, The Cleveland Museum of Art, Hansel Gonzalez, Compagnons, Christopher Stark. The full list with links to each photo is in `content/credits.json`. The "before" photo of the refinished table is a digital edit of the "after" photo. Fonts: Noto Serif Display and Plus Jakarta Sans (SIL Open Font License, see `public/fonts/`). Lenis (MIT), GSAP (free license).

The business, projects, prices and the 555 phone number are fictional.
