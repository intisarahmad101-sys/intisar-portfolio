// Turns config/brand.json into CSS custom properties. Change the logo and the four
// colors in brand.json and every page follows, including readable text colors on
// buttons and dark bands, which are picked here by contrast ratio.

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function parseHex(hex) {
  if (!HEX.test(hex)) throw new Error(`Brand color "${hex}" is not a hex color like #3d2b1f`);
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

export function toHex(rgb) {
  return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

export function luminance(hex) {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function mix(a, b, weight) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return toHex(ca.map((v, i) => v * (1 - weight) + cb[i] * weight));
}

/** Text color (from the brand's own text/surface colors) that reads best on a background. */
export function readableOn(bg, dark, light) {
  return contrast(bg, dark) >= contrast(bg, light) ? dark : light;
}

/** Darken or lighten `color` toward `toward` until it reaches `ratio` against `bg`. */
export function ensureContrast(color, bg, ratio = 4.5) {
  const toward = luminance(bg) > 0.4 ? '#000000' : '#ffffff';
  let out = color;
  for (let w = 0.05; contrast(out, bg) < ratio && w <= 1; w += 0.05) out = mix(color, toward, w);
  return out;
}

export function brandTokens(brand) {
  const { primary, accent, surface, text } = brand.colors;
  [primary, accent, surface, text].forEach(parseHex);
  // Alternate section background; text colors are checked against it because it is the darker of the two.
  const surface2 = mix(surface, primary, 0.06);
  return {
    '--primary': primary,
    '--accent': accent,
    '--surface': surface,
    '--text': text,
    '--on-primary': readableOn(primary, text, surface),
    '--on-accent': readableOn(accent, text, surface),
    '--accent-text': ensureContrast(accent, surface2, 4.5),
    '--accent-on-primary': ensureContrast(accent, primary, 4.5),
    '--muted': ensureContrast(mix(text, surface, 0.32), surface2, 4.6),
    '--surface-2': surface2,
    '--line': mix(surface, text, 0.16),
    '--primary-soft': mix(primary, surface, 0.88),
    '--primary-text': ensureContrast(primary, surface, 4.5),
    '--error': ensureContrast('#b3261e', surface2, 4.5),
    '--scrim': luminance(surface) > 0.4 ? 'rgba(20, 16, 12, 0.55)' : 'rgba(0, 0, 0, 0.6)',
    '--scheme': luminance(surface) > 0.4 ? 'light' : 'dark',
    '--radius': brand.radius || '6px',
    '--font-heading': `'${brand.fonts.heading.family}', ${brand.fonts.heading.fallback}`,
    '--font-body': `'${brand.fonts.body.family}', ${brand.fonts.body.fallback}`,
  };
}

/** The full brand.css file: @font-face rules plus :root tokens. `fontBase` is the URL prefix for /fonts. */
export function brandCss(brand, fontBase = '/fonts/') {
  const faces = [];
  const h = brand.fonts.heading;
  faces.push(face(h.family, h.weight || 600, fontBase + h.file));
  if (h.italicFile) faces.push(face(h.family, h.weight || 600, fontBase + h.italicFile, 'italic'));
  for (const [weight, file] of Object.entries(brand.fonts.body.files)) {
    faces.push(face(brand.fonts.body.family, weight, fontBase + file));
  }
  const vars = Object.entries(brandTokens(brand))
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');
  return `/* Generated from config/brand.json. Edit that file, not this one. */\n${faces.join('\n')}\n:root {\n${vars}\n  color-scheme: ${brandTokens(brand)['--scheme']};\n}\n`;
}

function face(family, weight, url, style = 'normal') {
  return `@font-face { font-family: '${family}'; font-style: ${style}; font-weight: ${weight}; font-display: swap; src: url('${url}') format('woff2'); }`;
}
