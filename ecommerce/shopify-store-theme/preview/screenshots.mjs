// Takes the README screenshots from the static preview with Playwright.
//   npm run preview:build && npm run screenshots
// Set CHROME_PATH to use an installed Chrome instead of Playwright's bundled Chromium.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { startServer } from './serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '..', 'docs');
const raw = path.join(here, 'dist', '_shots');
fs.mkdirSync(docs, { recursive: true });
fs.mkdirSync(raw, { recursive: true });

const server = await startServer(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

async function capture(file, url, viewport, { scale = 1, action, clip, fullPage = false } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base + url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (action) await action(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: file, clip, fullPage });
  await context.close();
  return file;
}

// Raw captures used to compose the cover and the mobile strip.
const homeDesktop = await capture(path.join(raw, 'home-desktop.png'), 'index.html', DESKTOP);
const homeMobile = await capture(path.join(raw, 'home-mobile.png'), 'index.html', MOBILE, { scale: 2 });
const productMobile = await capture(path.join(raw, 'product-mobile.png'), 'product-highland-sunrise.html', MOBILE, { scale: 2 });
const drawerMobile = await capture(path.join(raw, 'drawer-mobile.png'), 'product-stoneware-mug.html', MOBILE, {
  scale: 2,
  action: async (page) => {
    await page.click('[data-add-button]');
    await page.waitForSelector('cart-drawer.is-open');
  },
});
const filtersMobile = await capture(path.join(raw, 'filters-mobile.png'), 'collection-coffee.html', MOBILE, {
  scale: 2,
  action: async (page) => {
    await page.click('[data-facets-open]');
    await page.waitForTimeout(400);
  },
});

// README screenshots.
await capture(path.join(docs, 'collection.png'), 'collection-coffee.html', DESKTOP, { clip: { x: 0, y: 0, width: 1440, height: 1100 }, fullPage: true });
await capture(path.join(docs, 'product.png'), 'product-ceramic-pour-over-dripper.html', DESKTOP, {
  action: async (page) => {
    await page.click('label[for$="-0-1"]');
  },
});
await capture(path.join(docs, 'cart-drawer.png'), 'product-hand-burr-grinder.html', DESKTOP, {
  action: async (page) => {
    await page.click('#CartIcon');
    await page.waitForSelector('cart-drawer.is-open');
  },
});

const dataUri = (file) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;

function phone(src, width) {
  return `<div class="phone" style="width:${width}px"><img src="${dataUri(src)}" alt=""></div>`;
}

const frameCss = `
  * { box-sizing: border-box; }
  body { margin: 0; }
  .phone { padding: 12px; border-radius: 46px; background: #15100d; box-shadow: 0 40px 80px -30px rgba(0,0,0,.6), inset 0 0 0 2px #3a2f29; }
  .phone img { display: block; width: 100%; border-radius: 34px; }
  .browser { border-radius: 14px; overflow: hidden; background: #fff; box-shadow: 0 50px 100px -40px rgba(0,0,0,.65); }
  .browser__bar { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; background: #efe8de; }
  .browser__bar span { width: 12px; height: 12px; border-radius: 50%; background: #d8cbbb; }
  .browser__url { margin-left: 18px; flex: 1; max-width: 420px; height: 22px; border-radius: 6px; background: #faf6f0; }
  .browser img { display: block; width: 100%; }
`;

async function compose(file, html, size) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.setContent(`<!doctype html><html><head><style>${frameCss}</style></head><body>${html}</body></html>`, { waitUntil: 'load' });
  await page.screenshot({ path: file });
  await context.close();
}

await compose(
  path.join(docs, 'cover.png'),
  `<div style="position:relative;width:1600px;height:1000px;overflow:hidden;background:radial-gradient(circle at 75% 30%, #5a4031 0%, #2f2520 55%, #1d1612 100%)">
     <div class="browser" style="position:absolute;left:70px;top:90px;width:1180px">
       <div class="browser__bar"><span></span><span></span><span></span><div class="browser__url"></div></div>
       <img src="${dataUri(homeDesktop)}" alt="">
     </div>
     <div style="position:absolute;right:70px;top:150px">${phone(homeMobile, 330)}</div>
   </div>`,
  { width: 1600, height: 1000 }
);

await compose(
  path.join(docs, 'mobile.png'),
  `<div style="display:flex;justify-content:center;align-items:center;gap:48px;width:1600px;height:1000px;background:#f1e9dd">
     ${phone(productMobile, 340)}${phone(drawerMobile, 340)}${phone(filtersMobile, 340)}
   </div>`,
  { width: 1600, height: 1000 }
);

await browser.close();
server.close();

// Palette PNGs keep each file well under 600 KB without visible loss on these flat illustrations.
for (const name of fs.readdirSync(docs).filter((f) => f.endsWith('.png'))) {
  const file = path.join(docs, name);
  const buffer = await sharp(file).png({ palette: true, quality: 95, effort: 10, dither: 0.8 }).toBuffer();
  if (buffer.length < fs.statSync(file).size) fs.writeFileSync(file, buffer);
}
fs.rmSync(raw, { recursive: true, force: true });
console.log(`Screenshots saved to ${path.relative(process.cwd(), docs)}/`);
