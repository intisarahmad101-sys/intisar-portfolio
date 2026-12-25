// Renders the real theme files (layout, JSON templates, sections, snippets, locales) with liquidjs
// and demo store data into a static site in preview/dist. No Shopify store is needed.
//
//   npm run preview:build && npm run preview:serve
//
// Shopify-only tags and filters ({% section %}, {% form %}, image_url, money, t, ...) are emulated
// closely enough for visual review, screenshots, accessibility and performance audits.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Liquid, Tag, Value } from 'liquidjs';
import * as art from './art.mjs';
import { coffees, gear, collectionsDef, coffeeSizes, grinds, menus, pages, seedCart, shop } from './data.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const themeDir = path.resolve(here, '..', 'theme');
const dist = path.join(here, 'dist');
const readJSON = (file) => JSON.parse(fs.readFileSync(path.join(themeDir, file), 'utf8'));

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'images'), { recursive: true });
fs.mkdirSync(path.join(dist, 'fonts'), { recursive: true });
fs.cpSync(path.join(themeDir, 'assets'), path.join(dist, 'assets'), { recursive: true });

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

const imagesByUrl = new Map();
let nextId = 1000;

function addImage(file, svgMarkup, width, height, alt) {
  fs.writeFileSync(path.join(dist, 'images', file), svgMarkup);
  const src = `images/${file}`;
  const image = { id: nextId++, src, url: src, width, height, alt, aspect_ratio: width / height, media_type: 'image' };
  image.preview_image = image;
  imagesByUrl.set(src, image);
  return image;
}

const shopImages = {
  'hero-roastery.svg': addImage('hero-roastery.svg', art.heroRoastery(), 2400, 1350, 'A bag of Highland Sunrise coffee and a fresh cup on a dark roastery table'),
  'hero-pourover.svg': addImage('hero-pourover.svg', art.heroPourover(), 2400, 1350, 'Coffee dripping through a ceramic pour-over into a glass carafe'),
  'story-cupping.svg': addImage('story-cupping.svg', art.storyCupping(), 1400, 1120, 'Five cupping bowls of coffee on a wooden table, seen from above'),
  'velloro-logo.svg': addImage('velloro-logo.svg', art.logo(), 320, 72, 'Velloro Coffee Roasters'),
  'gift-box.svg': addImage('gift-box.svg', art.giftBox({ bg: '#eadfd2' }), 800, 1000, "Roaster's Gift Box with two bags of coffee"),
};

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

const round100 = (n) => Math.round(n / 100) * 100;
let variantId = 40000000;

function buildProduct(def, kind) {
  const product = {
    id: nextId++,
    handle: def.handle,
    title: def.title,
    url: `product-${def.handle}.html`,
    vendor: shop.name,
    type: kind === 'coffee' ? 'Coffee' : def.type,
    description: def.description,
    tags: [],
    metafields: { custom: { tasting_notes: def.notes } },
    filterFacts: {},
  };

  let media = [];
  let options = [];
  let variants = [];

  if (kind === 'coffee') {
    const artProps = { id: def.handle, label: def.label, bg: def.bg, name: splitName(def.title), origin: def.origin, roast: def.roast, seed: def.handle.length * 7 };
    media = [
      addImage(`${def.handle}.svg`, art.coffeeBag(artProps), 800, 1000, `${def.title} coffee bag, ${def.roast.toLowerCase()} roast`),
      addImage(`${def.handle}-scene.svg`, art.coffeeBagScene(artProps), 800, 1000, `${def.title} bag next to a cup of coffee and scattered beans`),
    ];
    product.filterFacts = { roast: def.roast, origin: def.origin.includes(' and ') ? 'Blend' : def.origin };
    const sizes = def.coarseOnly ? coffeeSizes.slice(1) : coffeeSizes;
    if (def.coarseOnly) {
      options = ['Size'];
      variants = sizes.map((size, i) => ({ options: [size.value], price: round100(def.price * (i === 0 ? 1 : 1.85)) }));
    } else {
      options = ['Size', 'Grind'];
      sizes.forEach((size) => {
        grinds.forEach((grind) => {
          variants.push({ options: [size.value, grind], price: size.factor ? round100(def.price * size.factor) : def.price });
        });
      });
    }
    variants.forEach((v) => {
      v.available = !def.allSoldOut && !(def.soldOut || []).some((combo) => combo.every((value, i) => v.options[i] === value));
      v.compare_at_price = def.compareAt ? round100((v.price * def.compareAt) / def.price) : null;
      v.featured_media = null;
    });
  } else if (def.colors) {
    options = ['Color'];
    def.colors.forEach((c) => {
      const svgMarkup = def.art === 'dripper' ? art.dripper(c) : art.mug(c);
      const image = addImage(`${def.handle}-${c.name.toLowerCase()}.svg`, svgMarkup, 800, 1000, `${def.title} in ${c.name}`);
      media.push(image);
      variants.push({ options: [c.name], price: def.price, compare_at_price: null, available: !c.soldOut, featured_media: image });
    });
  } else {
    options = ['Title'];
    const svgMarkup = art[{ grinder: 'grinder', kettle: 'kettle', filters: 'filters', gift: 'giftBox' }[def.art]]({ bg: def.bg });
    media = [addImage(`${def.handle}.svg`, svgMarkup, 800, 1000, def.title)];
    variants = [{ options: ['Default Title'], price: def.price, compare_at_price: def.compareAt || null, available: true, featured_media: null }];
  }
  if (kind !== 'coffee') product.filterFacts = { type: def.type };

  product.variants = variants.map((v) => ({
    id: variantId++,
    title: v.options.join(' / '),
    options: v.options,
    option1: v.options[0],
    price: v.price,
    compare_at_price: v.compare_at_price,
    available: v.available,
    featured_media: v.featured_media,
    featured_image: v.featured_media,
    unit_price_measurement: null,
  }));
  product.has_only_default_variant = options[0] === 'Title';
  product.options = options;
  product.media = media;
  product.images = media;
  product.featured_media = media[0];
  product.featured_image = media[0];
  product.available = product.variants.some((v) => v.available);
  const prices = product.variants.map((v) => v.price);
  product.price = Math.min(...prices);
  product.price_max = Math.max(...prices);
  product.price_varies = product.price !== product.price_max;
  product.selected_or_first_available_variant = product.variants.find((v) => v.available) || product.variants[0];
  product.compare_at_price = product.selected_or_first_available_variant.compare_at_price;
  product.options_with_values = options.map((name, i) => ({
    name,
    position: i + 1,
    values: [...new Set(product.variants.map((v) => v.options[i]))],
    selected_value: product.selected_or_first_available_variant.options[i],
  }));
  return product;
}

function splitName(title) {
  const words = title.replace(' Espresso', '').replace(' Blend', '').split(' ');
  if (words.length < 2) return title;
  const mid = Math.ceil(words.length / 2);
  return `${words.slice(0, mid).join(' ')}|${words.slice(mid).join(' ')}`;
}

const products = [...coffees.map((c) => buildProduct(c, 'coffee')), ...gear.map((g) => buildProduct(g, 'gear'))];
const productsByHandle = Object.fromEntries(products.map((p) => [p.handle, p]));

const sortOptions = [
  ['manual', 'Featured'],
  ['best-selling', 'Best selling'],
  ['title-ascending', 'Alphabetically, A-Z'],
  ['title-descending', 'Alphabetically, Z-A'],
  ['price-ascending', 'Price, low to high'],
  ['price-descending', 'Price, high to low'],
  ['created-descending', 'Date, new to old'],
].map(([value, name]) => ({ value, name }));

// Value order as a merchant would set it in Search & Discovery: roast levels light to dark,
// everything else A-Z with blends last.
const ROAST_ORDER = ['Light', 'Medium', 'Medium-dark', 'Dark'];
function filterValueOrder(param) {
  if (param.endsWith('roast_level')) return (a, b) => ROAST_ORDER.indexOf(a) - ROAST_ORDER.indexOf(b);
  return (a, b) => (a === 'Blend') - (b === 'Blend') || a.localeCompare(b);
}

function listFilter(label, param, url, items, getValue) {
  const counts = new Map();
  items.forEach((p) => {
    const v = getValue(p);
    if (v != null) counts.set(v, (counts.get(v) || 0) + 1);
  });
  if (counts.size < 2) return null;
  const order = filterValueOrder(param);
  const values = [...counts.entries()].sort(([a], [b]) => order(a, b)).map(([value, count]) => ({
    label: value,
    value,
    param_name: param,
    count,
    active: false,
    url_to_add: `${url}?${param}=${encodeURIComponent(value)}`,
    url_to_remove: url,
  }));
  return { type: 'list', label, param_name: param, values, active_values: [], url_to_remove: url };
}

function buildFilters(items, url) {
  const filters = [];
  const availability = {
    type: 'list',
    label: 'Availability',
    param_name: 'filter.v.availability',
    active_values: [],
    url_to_remove: url,
    values: [
      ['In stock', '1', items.filter((p) => p.available).length],
      ['Out of stock', '0', items.filter((p) => !p.available).length],
    ].map(([label, value, count]) => ({ label, value, count, param_name: 'filter.v.availability', active: false, url_to_add: url, url_to_remove: url })),
  };
  filters.push(availability);
  filters.push({
    type: 'price_range',
    label: 'Price',
    range_max: Math.max(...items.map((p) => p.price_max)),
    min_value: { param_name: 'filter.v.price.gte', value: null },
    max_value: { param_name: 'filter.v.price.lte', value: null },
    url_to_remove: url,
    active_values: [],
  });
  [
    ['Roast level', 'filter.p.m.custom.roast_level', (p) => p.filterFacts.roast],
    ['Origin', 'filter.p.m.custom.origin', (p) => p.filterFacts.origin],
    ['Product type', 'filter.p.product_type', (p) => p.filterFacts.type],
  ].forEach(([label, param, get]) => {
    const f = listFilter(label, param, url, items, get);
    if (f) filters.push(f);
  });
  return filters;
}

function buildCollection(def) {
  const items = def.products.map((h) => productsByHandle[h]);
  const url = `collection-${def.handle}.html`;
  return {
    id: nextId++,
    handle: def.handle,
    title: def.title,
    description: def.description,
    url,
    products: items,
    all_products_count: items.length,
    products_count: items.length,
    featured_image: null,
    filters: buildFilters(items, url),
    sort_options: sortOptions,
    sort_by: '',
    default_sort_by: 'manual',
  };
}

const collectionsList = [
  ...collectionsDef.map(buildCollection),
  buildCollection({ handle: 'all', title: 'All products', description: '', products: products.map((p) => p.handle) }),
];
const collectionsByHandle = Object.fromEntries(collectionsList.map((c) => [c.handle, c]));

// Collection images, as a merchant would upload them in Products > Collections.
const collectionImages = {
  coffee: shopImages['story-cupping.svg'],
  'single-origin': productsByHandle['kiambu-aa'].media[1],
  blends: productsByHandle['midnight-ember-espresso'].media[0],
  'brewing-gear': productsByHandle['hand-burr-grinder'].media[0],
  'best-sellers': productsByHandle['huila-red-honey'].media[1],
  gifts: productsByHandle['roasters-gift-box'].media[0],
};
Object.entries(collectionImages).forEach(([handle, image]) => {
  collectionsByHandle[handle].featured_image = image;
});

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

function lineItemFor(product, variant, quantity) {
  const image = variant.featured_media || product.featured_media;
  return {
    key: `${variant.id}:preview`,
    id: variant.id,
    variant_id: variant.id,
    product_id: product.id,
    url: `${product.url}?variant=${variant.id}`,
    image,
    product: { title: product.title, has_only_default_variant: product.has_only_default_variant },
    variant: { title: variant.title },
    quantity,
    final_price: variant.price,
    final_line_price: variant.price * quantity,
    original_line_price: variant.price * quantity,
    url_to_remove: 'cart.html',
  };
}

const cartItems = seedCart.map(({ handle, options, quantity }) => {
  const product = productsByHandle[handle];
  const variant = product.variants.find((v) => v.options.join('|') === options.join('|'));
  return lineItemFor(product, variant, quantity);
});
const cart = {
  items: cartItems,
  item_count: cartItems.reduce((n, i) => n + i.quantity, 0),
  total_price: cartItems.reduce((n, i) => n + i.final_line_price, 0),
  currency: { iso_code: 'USD', symbol: '$' },
  taxes_included: false,
  note: '',
};

// Variant lookup used by the in-browser Cart API mock.
const previewCatalog = {};
products.forEach((product) => {
  product.variants.forEach((variant) => {
    const image = variant.featured_media || product.featured_media;
    previewCatalog[variant.id] = {
      product_id: product.id,
      product_title: product.title,
      variant_title: product.has_only_default_variant ? null : variant.title,
      product_has_only_default_variant: product.has_only_default_variant,
      url: `${product.url}?variant=${variant.id}`,
      image: image ? image.src : null,
      price: variant.price,
      available: variant.available,
    };
  });
});

// ---------------------------------------------------------------------------
// Settings resolution
// ---------------------------------------------------------------------------

let currentUrl = '';

const fonts = {
  playfair_display_n7: { family: '"Playfair Display"', fallback_families: 'Georgia, serif', weight: 700, style: 'normal', file: 'playfair-display' },
  work_sans_n4: { family: '"Work Sans"', fallback_families: 'Arial, sans-serif', weight: 400, style: 'normal', file: 'work-sans' },
};
const usedFontFiles = new Set();

function colorObject(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return Object.assign(new String(hex), { red: (n >> 16) & 255, green: (n >> 8) & 255, blue: n & 255 });
}

function resolveUrl(value) {
  if (!value) return null;
  const match = String(value).match(/^shopify:\/\/(collections|products|pages)\/(.+)$/);
  if (!match) return value;
  const prefix = { collections: 'collection', products: 'product', pages: 'page' }[match[1]];
  return `${prefix}-${match[2]}.html`;
}

function linklist(handle) {
  const items = menus[handle];
  if (!items) return null;
  const map = (links) => (links || []).map((l) => ({ title: l.title, url: l.url, links: map(l.links), active: false, current: false, child_active: false }));
  return { handle, links: map(items) };
}

function resolveSetting(type, value) {
  if (value === undefined) return undefined;
  switch (type) {
    case 'image_picker': {
      if (!value) return null;
      const file = String(value).replace('shopify://shop_images/', '');
      return shopImages[file] || null;
    }
    case 'collection':
      return value ? collectionsByHandle[value] || null : null;
    case 'product':
      return value ? productsByHandle[value] || null : null;
    case 'link_list': {
      const menu = value ? linklist(value) : null;
      markCurrent(menu, currentUrl);
      return menu;
    }
    case 'url':
      return resolveUrl(value);
    case 'color':
      return value ? colorObject(value) : null;
    case 'font_picker':
      return fonts[value];
    case 'page':
      return null;
    default:
      return value;
  }
}

function resolveSettings(schemaSettings = [], values = {}) {
  const out = {};
  schemaSettings.forEach((s) => {
    if (!s.id) return;
    const raw = values[s.id] !== undefined ? values[s.id] : s.default;
    const resolved = resolveSetting(s.type, raw);
    out[s.id] = resolved === undefined ? null : resolved;
  });
  return out;
}

const settingsSchema = readJSON('config/settings_schema.json');
const settingsData = readJSON('config/settings_data.json').current;
const settings = resolveSettings(
  settingsSchema.flatMap((g) => g.settings || []),
  settingsData
);

const schemaCache = new Map();
function sectionSchema(type) {
  if (!schemaCache.has(type)) {
    const source = fs.readFileSync(path.join(themeDir, 'sections', `${type}.liquid`), 'utf8');
    const match = source.match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/);
    schemaCache.set(type, match ? JSON.parse(match[1]) : {});
  }
  return schemaCache.get(type);
}

// ---------------------------------------------------------------------------
// Liquid engine with Shopify tags and filters
// ---------------------------------------------------------------------------

const engine = new Liquid({
  root: [path.join(themeDir, 'sections'), path.join(themeDir, 'layout')],
  partials: path.join(themeDir, 'snippets'),
  extname: '.liquid',
  strictFilters: true,
  cache: true,
});

const locale = readJSON('locales/en.default.json');

function translate(key, vars = {}) {
  let entry = key.split('.').reduce((node, part) => (node ? node[part] : undefined), locale);
  if (entry && typeof entry === 'object') entry = vars.count === 1 ? entry.one : entry.other;
  if (typeof entry !== 'string') throw new Error(`Missing translation: ${key}`);
  return entry.replace(/{{\s*(\w+)\s*}}/g, (_, name) => (vars[name] !== undefined ? vars[name] : ''));
}

const kwargs = (args) => Object.fromEntries(args.filter(Array.isArray));

function formatMoney(cents, withCurrency = false) {
  const amount = (Number(cents || 0) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return withCurrency ? `$${amount} USD` : `$${amount}`;
}

function imageFrom(input) {
  if (!input) return null;
  if (typeof input === 'string' || input instanceof String) return imagesByUrl.get(String(input).split('?')[0]) || null;
  return input.preview_image || input;
}

const attr = (name, value) => (value === undefined || value === null || value === '' ? '' : ` ${name}="${String(value).replace(/"/g, '&quot;')}"`);

engine.registerFilter('t', (key, ...args) => translate(key, kwargs(args)));
engine.registerFilter('money', (c) => formatMoney(c));
engine.registerFilter('money_with_currency', (c) => formatMoney(c, true));
engine.registerFilter('money_without_currency', (c) => formatMoney(c).slice(1));
engine.registerFilter('json', (v) => JSON.stringify(v ?? null));
engine.registerFilter('asset_url', (name) => `assets/${name}`);
engine.registerFilter('stylesheet_tag', (url) => `<link href="${url}" rel="stylesheet" type="text/css" media="all">`);
engine.registerFilter('handleize', (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
engine.registerFilter('link_to', (text, url) => `<a href="${url}">${text}</a>`);
engine.registerFilter('default_errors', () => '');
engine.registerFilter('media_tag', () => '');
engine.registerFilter('payment_button', () =>
  '<div class="shopify-payment-button"><button type="button" class="button button--secondary button--full button--large" data-preview-checkout>Buy it now</button></div>'
);
engine.registerFilter('image_url', (input, ...args) => {
  const image = imageFrom(input);
  if (!image) return '';
  const { width } = kwargs(args);
  return width ? `${image.src}?width=${width}` : image.src;
});
engine.registerFilter('image_tag', (url, ...args) => {
  const options = kwargs(args);
  const image = imageFrom(url) || {};
  const alt = options.alt !== undefined ? options.alt : image.alt || '';
  return `<img src="${url}" alt="${String(alt).replace(/"/g, '&quot;')}"${attr('width', image.width)}${attr('height', image.height)}${attr('loading', options.loading)}${attr('fetchpriority', options.fetchpriority === 'auto' ? '' : options.fetchpriority)}${attr('class', options.class)}${attr('sizes', options.sizes)}>`;
});
engine.registerFilter('placeholder_svg_tag', (_name, className) => art.placeholderArt(className || ''));
engine.registerFilter('payment_type_svg_tag', (type, ...args) => {
  const labels = { visa: 'VISA', master: 'MC', american_express: 'AMEX', paypal: 'PayPal', apple_pay: 'Pay', google_pay: 'G Pay' };
  const { class: cls } = kwargs(args);
  return `<svg class="${cls || ''}" viewBox="0 0 38 24" width="38" height="24" role="img" aria-label="${type.replace(/_/g, ' ')}"><rect width="38" height="24" rx="4" fill="#fffaf3"/><text x="19" y="15.5" text-anchor="middle" font-family="Arial, sans-serif" font-size="8" font-weight="700" fill="#231a15">${labels[type] || type}</text></svg>`;
});
engine.registerFilter('font_modify', (font, prop, value) => {
  if (!font || prop !== 'weight') return font;
  const weight = value === 'bold' ? 700 : Number(value);
  return { ...font, weight };
});
engine.registerFilter('font_face', (font) => {
  if (!font) return '';
  const file = `${font.file}-latin-${font.weight}-normal.woff2`;
  usedFontFiles.add(file);
  return `@font-face { font-family: ${font.family}; font-weight: ${font.weight}; font-style: normal; font-display: swap; src: url("fonts/${file}") format("woff2"); }`;
});
engine.registerFilter('structured_data', (product) =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    brand: { '@type': 'Brand', name: product.vendor },
    image: product.featured_media ? product.featured_media.src : undefined,
    offers: product.variants.map((v) => ({
      '@type': 'Offer',
      sku: String(v.id),
      price: (v.price / 100).toFixed(2),
      priceCurrency: 'USD',
      availability: v.available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    })),
  })
);

/** Tags whose body is ignored ({% schema %}, {% doc %}). */
function skipTag(name) {
  return class extends Tag {
    constructor(token, remainTokens, liquid) {
      super(token, remainTokens, liquid);
      while (remainTokens.length) {
        const t = remainTokens.shift();
        if (t.name === `end${name}`) return;
      }
      throw new Error(`${name} not closed`);
    }
    *render() {}
  };
}
engine.registerTag('schema', skipTag('schema'));
engine.registerTag('doc', skipTag('doc'));

/** Block tags that wrap their rendered body. */
function blockTag(name, open, close, scope) {
  return class extends Tag {
    constructor(token, remainTokens, liquid, parser) {
      super(token, remainTokens, liquid);
      this.args = token.args;
      this.templates = [];
      const stream = parser
        .parseStream(remainTokens)
        .on(`tag:end${name}`, () => stream.stop())
        .on('template', (tpl) => this.templates.push(tpl))
        .on('end', () => {
          throw new Error(`${name} not closed`);
        });
      stream.start();
    }
    *render(ctx, emitter) {
      const head = yield open(this, ctx);
      emitter.write(head);
      if (scope) ctx.push(yield scope(this, ctx));
      yield this.liquid.renderer.renderTemplates(this.templates, ctx, emitter);
      if (scope) ctx.pop();
      emitter.write(close);
    }
  };
}

engine.registerTag('style', blockTag('style', () => '<style data-shopify>', '</style>'));

function splitArgs(raw) {
  const parts = [];
  let current = '';
  let quote = null;
  for (const ch of raw) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === ',') {
      parts.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const formActions = { product: 'cart/add', customer: 'contact#newsletter', storefront_password: 'password' };
engine.registerTag(
  'form',
  blockTag(
    'form',
    function* open(tag, ctx) {
      const [typeExpr, ...rest] = splitArgs(tag.args);
      const type = yield new Value(typeExpr, tag.liquid).value(ctx);
      let attrs = '';
      for (const part of rest) {
        const m = part.match(/^([\w-]+)\s*:\s*(.+)$/);
        if (!m) continue;
        const value = yield new Value(m[2], tag.liquid).value(ctx);
        attrs += attr(m[1], value);
      }
      return `<form method="post" action="${formActions[type] || ''}" accept-charset="UTF-8"${type === 'product' ? ' enctype="multipart/form-data"' : ''}${attrs}><input type="hidden" name="form_type" value="${type}"><input type="hidden" name="utf8" value="&#10003;">`;
    },
    '</form>',
    () => ({ form: { errors: null, 'posted_successfully?': false, email: '' } })
  )
);

engine.registerTag(
  'paginate',
  blockTag('paginate', () => '', '', () => ({
    paginate: { pages: 1, current_page: 1, parts: [], previous: null, next: null, items: 0 },
  }))
);

class SectionTag extends Tag {
  constructor(token, remainTokens, liquid) {
    super(token, remainTokens, liquid);
    this.name = token.args.trim().replace(/^['"]|['"]$/g, '');
  }
}

engine.registerTag(
  'section',
  class extends SectionTag {
    *render(ctx, emitter) {
      const data = (settingsData.sections || {})[this.name] || { type: this.name, settings: {} };
      emitter.write(yield renderSection(this.name, data, this.name, 0, ctx.getAll()));
    }
  }
);

engine.registerTag(
  'sections',
  class extends SectionTag {
    *render(ctx, emitter) {
      const group = readJSON(`sections/${this.name}.json`);
      let html = '';
      for (const key of group.order) {
        html += yield renderSection(group.sections[key].type, group.sections[key], `sections--${this.name}__${key}`, 0, ctx.getAll(), `shopify-section-group-${this.name}`);
      }
      emitter.write(html);
    }
  }
);

// Cart drawer upsell: a static section reads its settings from settings_data in a real store.
settingsData.sections = {
  'cart-drawer': { type: 'cart-drawer', settings: { upsell_product: 'paper-filters', upsell_heading: 'Pairs well with' } },
};

async function renderSection(type, data, id, index, globals, extraClass = '') {
  const schema = sectionSchema(type);
  const blocks = (data.block_order || []).map((key) => {
    const block = data.blocks[key];
    const blockSchema = (schema.blocks || []).find((b) => b.type === block.type) || {};
    return { id: key, type: block.type, settings: resolveSettings(blockSchema.settings, block.settings), shopify_attributes: '' };
  });
  const section = { id, index, settings: resolveSettings(schema.settings, data.settings), blocks };
  const html = await engine.renderFile(type, { section }, { globals });
  const tag = schema.tag || 'div';
  return `<${tag} id="shopify-section-${id}" class="shopify-section ${extraClass} ${schema.class || ''}">${html}</${tag}>\n`;
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

// Absolute URLs (canonical) need an origin. serve.mjs swaps this placeholder for the request origin;
// set PREVIEW_ORIGIN when deploying the preview to a static host.
const ORIGIN = process.env.PREVIEW_ORIGIN || '__PREVIEW_ORIGIN__';

const routes = {
  root_url: 'index.html',
  account_url: '#account',
  cart_url: 'cart.html',
  cart_add_url: 'cart/add',
  cart_change_url: 'cart/change',
  search_url: 'search.html',
  collections_url: 'collections.html',
  all_products_collection_url: 'collection-all.html',
};

const cartMock = fs.readFileSync(path.join(here, 'cart-mock.js'), 'utf8');
const contentForHeader = `<script>window.__PREVIEW_CATALOG=${JSON.stringify(previewCatalog)};window.__PREVIEW_SEED=${JSON.stringify(
  cartItems.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity }))
)};</script>\n<script>${cartMock}</script>`;

function markCurrent(menu, url) {
  if (!menu) return;
  menu.links.forEach((link) => {
    link.current = link.url === url;
    link.links.forEach((child) => {
      child.current = child.url === url;
      child.links.forEach((g) => (g.current = g.url === url));
    });
    link.child_active = link.links.some((c) => c.current || c.links.some((g) => g.current));
    link.active = link.current || link.child_active;
  });
}

async function renderPage({ file, template, suffix, title, description, pageType, extra = {} }) {
  const json = readJSON(`templates/${template}${suffix ? `.${suffix}` : ''}.json`);
  const globals = {
    shop,
    settings,
    routes,
    cart,
    collections: collectionsList.filter((c) => c.handle !== 'all'),
    request: { locale: { iso_code: 'en' }, page_type: pageType, origin: 'https://velloro.example' },
    template: { name: template, suffix: suffix || null },
    canonical_url: `${ORIGIN}/${file}`,
    page_title: title,
    page_description: description || shop.description,
    current_page: 1,
    current_tags: null,
    content_for_header: contentForHeader,
    additional_checkout_buttons: false,
    ...extra,
  };
  currentUrl = file; // used to mark the active menu item

  let content = '';
  let index = 1;
  for (const key of json.order) {
    content += await renderSection(json.sections[key].type, json.sections[key], `template--${template}__${key}`, index, globals);
    index += 1;
  }
  const layout = json.layout || 'theme';
  const html = await engine.renderFile(layout, {}, { globals: { ...globals, content_for_layout: content } });
  fs.writeFileSync(path.join(dist, file), html);
  return file;
}

const built = [];
const pageJobs = [
  { file: 'index.html', template: 'index', title: shop.name, description: shop.description, pageType: 'index' },
  { file: 'collections.html', template: 'list-collections', title: 'Collections', pageType: 'list-collections' },
  { file: 'cart.html', template: 'cart', title: 'Your cart', pageType: 'cart' },
  { file: '404.html', template: '404', title: 'Page not found', pageType: '404' },
  { file: 'password.html', template: 'password', title: shop.name, pageType: 'password' },
  ...collectionsList.map((collection) => ({
    file: collection.url,
    template: 'collection',
    title: collection.title,
    description: collection.description.replace(/<[^>]+>/g, ''),
    pageType: 'collection',
    extra: { collection },
  })),
  ...products.map((product) => ({
    file: product.url,
    template: 'product',
    suffix: product.type === 'Coffee' ? null : 'gear', // alternate template, as assigned in Shopify admin
    title: product.title,
    description: product.description.replace(/<[^>]+>/g, '').slice(0, 155),
    pageType: 'product',
    extra: { product, page_image: product.featured_image },
  })),
  ...pages.map((page) => ({
    file: `page-${page.handle}.html`,
    template: 'page',
    title: page.title,
    pageType: 'page',
    extra: { page },
  })),
];

const searchTerms = 'blend';
const searchResults = products.filter((p) => p.title.toLowerCase().includes(searchTerms));
pageJobs.push({
  file: 'search.html',
  template: 'search',
  title: `Search: ${searchTerms}`,
  pageType: 'search',
  extra: {
    search: {
      performed: true,
      terms: searchTerms,
      results: searchResults.map((p) => ({ ...p, object_type: 'product' })),
      results_count: searchResults.length,
      filters: [],
      sort_options: sortOptions,
    },
  },
});

for (const job of pageJobs) built.push(await renderPage(job));

for (const file of usedFontFiles) {
  const pkg = file.startsWith('playfair') ? '@fontsource/playfair-display' : '@fontsource/work-sans';
  fs.copyFileSync(path.resolve(here, '..', 'node_modules', pkg, 'files', file), path.join(dist, 'fonts', file));
}

console.log(`Preview built: ${built.length} pages, ${imagesByUrl.size} images -> ${path.relative(process.cwd(), dist)}/`);
