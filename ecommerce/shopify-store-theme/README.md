# Velloro: Shopify Online Store 2.0 Theme

![Velloro theme home page on desktop and mobile](docs/cover.png)

A complete, production-ready Shopify theme I built around a specialty coffee roaster: mega menu, hero slideshow, storefront filtering, a product page with a real variant picker, and an **AJAX cart drawer with a free-shipping progress bar and an upsell**. It is plain Liquid, CSS and about 11 KB (gzipped) of dependency-free JavaScript, it passes **Shopify Theme Check with zero errors and zero warnings**, and every section can be edited by the store owner in the theme editor without touching code.

**Velloro Coffee Roasters is a fictional brand.** All products, prices and stock levels in the preview are demo data, and every image is an original SVG illustration drawn for this project (no stock photos, no third-party assets).

## The problem

Most small stores start on a free theme and hit the same walls:

1. **The cart breaks the flow.** "Add to cart" reloads the page or jumps to `/cart`, so shoppers lose their place and abandon.
2. **Filters and variants feel clumsy.** Collection pages have no filtering, and the product page shows prices or "Add to cart" for combinations that are sold out.
3. **Customization needs a developer.** Changing the hero, the menu promo or the upsell means editing code, and heavy page builders slow the store down.

## The solution

| Need | How the theme handles it |
|---|---|
| Add to cart without leaving the page | `<product-form>` posts to the Cart API (`/cart/add.js`), then the `<cart-drawer>` re-renders from `/cart.js` and slides in. Quantity steppers and Remove call `/cart/change.js` (debounced, so three quick taps are one request). Cart API errors such as "sold out" or "only 2 left" are shown next to the button. |
| Bigger orders | Free-shipping progress bar in the drawer and on the cart page, updated live after every change ("You are $14.00 away from free shipping"). A one-tap upsell product in the drawer that hides itself once it is in the cart. |
| Variants that make sense | Pill-style option picker. Price, compare-at price, sold-out state, the selected image and the URL (`?variant=`) update instantly. Values with no stock for the current selection are struck through and announced to screen readers. |
| Shoppers find products fast | Shopify storefront filtering (availability, price range, product type and metafield filters set up in Search & Discovery) plus sorting. Results update in place through the Section Rendering API, with a slide-out filter panel on mobile and a plain form fallback without JavaScript. |
| Navigation for a growing catalog | Mega menu with columns and an optional image promo, standard dropdowns, a full-screen accordion menu on mobile and a search panel in the header. |
| Store owner in control | Everything is a section or block with settings: slides, feature columns, featured collections, image with text, newsletter, footer columns, product page blocks (including app blocks). Colors, fonts, corner radius, page width and cart behavior live in Theme settings. |
| Fast and accessible | No jQuery, no frameworks. JavaScript is split per feature and only the product and collection pages load their own scripts. Skip link, visible focus styles, keyboard-operable menus, focus trap in the drawer, `aria-live` updates, labeled controls and alt text throughout. |

## Screens

| Collection with filters | Product page, variant selected | Cart drawer |
|---|---|---|
| ![Collection page with filters and sorting](docs/collection.png) | ![Product page with Charcoal color selected and Terracotta sold out](docs/product.png) | ![Cart drawer with free shipping progress and upsell](docs/cart-drawer.png) |

![Mobile: product page, cart drawer and filter panel](docs/mobile.png)

## What's in the theme

```
theme/
  layout/          theme.liquid, password.liquid
  config/          settings_schema.json (theme settings), settings_data.json
  locales/         en.default.json (every storefront string is translatable)
  templates/       index, product, product.gear (alternate), collection, list-collections,
                   cart, search, 404, page, password (all JSON templates)
  sections/        header-group.json and footer-group.json (section groups), header,
                   announcement-bar, hero-slideshow, feature-columns, featured-collection,
                   image-with-text, newsletter, footer, cart-drawer, main-* page sections
  snippets/        product-card, price, facets, cart-item, free-shipping-bar, pagination,
                   icon, meta-tags, css-variables, social-links (documented with {% doc %})
  assets/          base.css, theme.js, cart.js, product.js, facets.js, theme-utils.js
preview/           static preview: liquidjs renderer, demo catalog, SVG art, screenshots
tests/             Vitest + jsdom unit tests for the JavaScript
scripts/           Theme Check runner (fails on any error or warning)
```

| Page | Sections and features |
|---|---|
| Home | Announcement bar (rotating), header with mega menu, hero slideshow (autoplay with pause control), feature columns, featured collection, image with text, second featured collection, newsletter signup, footer |
| Collection | Breadcrumbs, description, filters (list, price range), sorting, active filter pills, product grid with quick add, pagination |
| Product | Image gallery with thumbnails and keyboard support, variant picker, quantity, add to cart, dynamic checkout button, description, collapsible tabs, related products (current product left out), Product JSON-LD |
| Cart | Line items with quantity and remove, order note, free-shipping bar, subtotal, checkout and accelerated checkout buttons, cross-sell collection |
| Other | Search with filters, collections list, 404 with search, content pages, password page |

## Customizing in the theme editor

Everything below is changed in **Online Store > Themes > Customize**, no code needed.

**Theme settings**

| Group | Settings |
|---|---|
| Logo | Logo image, logo width, favicon |
| Colors | Background, surface (cards and panels), text, accent (buttons), text on accent, highlight (badges, progress bar), sale price |
| Typography | Heading font, body font (Shopify font library), heading size |
| Layout | Page width, corner radius |
| Product cards | Second image on hover, show vendor, quick add button, image ratio (portrait, square, natural) |
| Cart | Cart type (drawer or page), free-shipping bar on or off, free-shipping threshold |
| Social media | Instagram, Facebook, TikTok and YouTube links |

**Sections and blocks**

| Section | Settings |
|---|---|
| Announcement bar | Up to 4 messages with links, colors, seconds between messages |
| Header | Menu, sticky header, mega menu promo block (menu item, image, heading, link) |
| Hero slideshow | Height, autoplay and speed, screen reader label; per slide: image, small heading, heading, text, two buttons, content position, overlay strength |
| Feature columns | Heading, background; up to 4 features with icon, title and text |
| Featured collection | Small heading, heading, collection, number of products, columns, "View all" link, background |
| Image with text | Image, image position, small heading, heading, text, button, background |
| Newsletter | Heading and text (subscribers go to Customers with the `newsletter` tag) |
| Product information | Blocks: text, title, price, variant picker, quantity, buy buttons (dynamic checkout on or off), description, collapsible tabs (icon, rich text or a page), app blocks |
| Product grid | Products per page, columns, collection description, filtering and sorting on or off |
| Cart drawer | Upsell product and heading |
| Cart, search, collections list, password | Order notes, results per page, page heading |
| Footer | Brand text with social icons, menu columns, text columns, payment icons |

Filters themselves (which options appear, their order and labels) are managed in the free **Shopify Search & Discovery** app. The roast-level and origin filters in the preview are product metafield filters; the card's tasting notes come from a `custom.tasting_notes` metafield.

## Installing on a store

Requires a Shopify store (any plan, or a free development store) and Node.js 20+ for the command line route.

**Option A: Shopify CLI (recommended)**

```bash
npm install -g @shopify/cli
shopify theme push --path theme --store your-store.myshopify.com --unpublished
# preview it, then publish from Online Store > Themes, or:
shopify theme publish --store your-store.myshopify.com
```

For live editing while developing: `shopify theme dev --path theme --store your-store.myshopify.com`.

**Option B: upload a zip**

```bash
shopify theme package --path theme     # creates a zip of the theme folder
```

Then in the admin: **Online Store > Themes > Add theme > Upload zip file**.

After installing:

1. Create the menus `main-menu`, `footer` and `help` (Online Store > Navigation), or pick your own menus in the header and footer sections.
2. In Search & Discovery, add the filters you want (availability, price and product type work straight away).
3. Upload the logo and the hero, story and menu promo images (the templates reference the demo file names, which a new store does not have), set colors and fonts in Theme settings, and set the free-shipping threshold to match your shipping rate.
4. For products that need different tabs (gear instead of coffee), assign the `product.gear` template in the product's admin page.

## Static preview (no Shopify store needed)

The preview renders **the real theme files** (layout, JSON templates, sections, snippets and the locale file) with [liquidjs](https://liquidjs.com) and a demo catalog shaped like Shopify's Liquid objects. Shopify-only tags and filters (`{% section %}`, `{% sections %}`, `{% form %}`, `{% paginate %}`, `image_url`, `money`, `t` and others) are emulated, and a small in-browser stand-in for the Cart API makes the drawer, quick add and quantity changes work.

```bash
npm install
npm run preview:build     # renders 29 pages into preview/dist
npm run preview:serve     # http://localhost:4173
npm run screenshots       # regenerates docs/*.png with Playwright (set CHROME_PATH to use installed Chrome)
```

Checkout, the newsletter form and filtering show the demo layout only: on a live store those requests go to Shopify. The preview is for review and screenshots; the `theme/` folder is what gets installed.

## Testing and quality checks

```bash
npm ci
npm run theme-check   # Shopify Theme Check (recommended config): 0 errors, 0 warnings
npm test              # 37 Vitest unit tests with jsdom
npm run preview:build # renders every template, so a Liquid error fails the build
```

- **Cart** (`cart.js`): Cart API requests (form and JSON bodies, line changes by key), Shopify error messages surfaced to the shopper, drawer rendering (items, subtotal, count bubble, empty state), upsell hiding, free-shipping message and progress, open from the header, focus trap, Escape and overlay close with focus returned, debounced quantity changes, remove, error recovery, and the add-to-cart flow including "cart type: page".
- **Variant picker** (`product.js`): variant matching, available values per option, price and compare-at updates, sold-out and unavailable states, URL update, variant image switching, gallery thumbnails and arrow keys.
- **Helpers**: money formatting for all Shopify money formats, HTML escaping in rendered cart lines, image resizing, focus trapping, filter query building.

CI runs Theme Check, the unit tests and the preview build on every push ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)).

**Lighthouse** (v13.9, static preview served locally, default simulated throttling):

| Page | Mobile: Performance / Accessibility / Best practices / SEO | Desktop: Performance / Accessibility / Best practices / SEO |
|---|---|---|
| Home | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
| Collection | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
| Product | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
| Cart | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |

Mobile Performance can move by a point between runs (I saw 98 or 99 on the home and collection pages). On a live store, scores also depend on the merchant's photos, installed apps and Shopify's own scripts, so I re-run Lighthouse on the client's store after launch.

To reproduce: `npm run preview:serve`, then `npx lighthouse http://localhost:4173/ --preset=desktop` (omit `--preset` for mobile).

## What a client gets

- The theme as a zip and as a Git repository, installed on their store as an unpublished theme for review.
- Their branding applied: logo, colors, fonts, menus, homepage sections and product templates.
- A short editor guide (the settings tables above, adapted to their store) so their team can change content without code.
- Theme Check, unit tests and Lighthouse results for their store, and a handover call.
- Bug fixes for issues found after launch, for the period agreed in the contract.

## Stack

Shopify Online Store 2.0 (Liquid, JSON templates, section groups, app blocks), vanilla JavaScript (custom elements, ES modules), CSS custom properties, Shopify Cart API, Section Rendering API, Theme Check, Vitest, jsdom, liquidjs, Playwright, Lighthouse.

## Limitations

- **Customer accounts** use Shopify's new customer accounts (hosted by Shopify), so the theme ships no classic `customers/*` templates. Classic account pages can be added if a store still uses them.
- **Blog and article templates** and a gift card template are not included in this sample; they follow the same section pattern.
- The preview's filters and search are static: the markup is real, but the demo server returns the same products for every query.
- Product media supports images in the preview; videos and 3D models render through Shopify's `media_tag` on a live store.
- Translations ship in English only; other languages are added by copying `locales/en.default.json`.
