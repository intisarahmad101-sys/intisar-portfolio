// Original SVG illustrations for the static preview: coffee bags, brewing gear and hero scenes.
// Everything here is drawn from basic shapes, so the preview ships no photos or third-party assets.

const SERIF = "Georgia, 'Gelasio', 'DejaVu Serif', serif";
const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";

function svg(width, height, body, defs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><defs>${defs}</defs>${body}</svg>\n`;
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) + amount);
  const g = clamp(((n >> 8) & 255) + amount);
  const b = clamp((n & 255) + amount);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function bean(x, y, scale, rotation, color = '#5a3520') {
  const dark = shade(color, -38);
  const light = shade(color, 30);
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rotation.toFixed(0)}) scale(${scale.toFixed(2)})">
<ellipse cx="0" cy="3" rx="17" ry="12" fill="#000" opacity=".18"/>
<ellipse cx="0" cy="0" rx="17" ry="12" fill="${color}"/>
<ellipse cx="-4" cy="-4" rx="9" ry="4.5" fill="${light}" opacity=".45"/>
<path d="M-14 1 C-6 -5 6 6 14 -1" stroke="${dark}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
</g>`;
}

function beanScatter(seed, count, area, scaleRange = [0.9, 1.3], color) {
  const rand = rng(seed);
  let out = '';
  for (let i = 0; i < count; i += 1) {
    const x = area.x + rand() * area.w;
    const y = area.y + rand() * area.h;
    const s = scaleRange[0] + rand() * (scaleRange[1] - scaleRange[0]);
    out += bean(x, y, s, rand() * 360, color);
  }
  return out;
}

function roastDots(level, x, y, color) {
  const levels = { Light: 1, Medium: 2, 'Medium-dark': 3, Dark: 4 };
  const filled = levels[level] || 2;
  let out = '';
  for (let i = 0; i < 4; i += 1) {
    out += `<circle cx="${x + i * 22}" cy="${y}" r="6.5" fill="${i < filled ? color : 'none'}" stroke="${color}" stroke-width="2"/>`;
  }
  return out;
}

/** A stand-up kraft pouch with a coloured label. */
function bagShape(p, cx, top, w, h) {
  const left = cx - w / 2;
  const right = cx + w / 2;
  const bottom = top + h;
  const id = p.id;
  const label = p.label;
  const labelText = p.labelText || '#fffaf3';
  const nameLines = p.name.split('|');
  const labelTop = top + h * 0.3;
  const longest = Math.max(...nameLines.map((line) => line.length));
  const nameSize = Math.min(w * 0.1, (w * 0.68) / (longest * 0.56));
  const labelH = h * 0.5;
  const crimp = Array.from({ length: 16 }, (_, i) => {
    const x = left + 10 + ((w - 20) / 15) * i;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${top + (i % 2 ? 10 : 2)}`;
  }).join(' ');

  return `
<g>
  <path d="M${left + 6} ${top + 20} L${right - 6} ${top + 20} L${right + 8} ${bottom - 30} Q${right + 10} ${bottom} ${right - 24} ${bottom} L${left + 24} ${bottom} Q${left - 10} ${bottom} ${left - 8} ${bottom - 30} Z" fill="url(#kraft-${id})"/>
  <path d="M${left + 6} ${top + 20} L${right - 6} ${top + 20} L${right + 8} ${bottom - 30} Q${right + 10} ${bottom} ${right - 24} ${bottom} L${left + 24} ${bottom} Q${left - 10} ${bottom} ${left - 8} ${bottom - 30} Z" fill="url(#bagshade-${id})"/>
  <rect x="${left + 4}" y="${top}" width="${w - 8}" height="${h * 0.075}" rx="4" fill="${shade(p.kraft || '#c8a173', -18)}"/>
  <path d="${crimp}" stroke="${shade(p.kraft || '#c8a173', -45)}" stroke-width="2" fill="none" opacity=".55"/>
  <rect x="${left + 4}" y="${top + h * 0.11}" width="${w - 8}" height="9" rx="4.5" fill="${shade(p.kraft || '#c8a173', -60)}" opacity=".35"/>
  <rect x="${left + w * 0.1}" y="${labelTop}" width="${w * 0.8}" height="${labelH}" rx="10" fill="${label}"/>
  <rect x="${left + w * 0.1 + 10}" y="${labelTop + 10}" width="${w * 0.8 - 20}" height="${labelH - 20}" rx="6" fill="none" stroke="${labelText}" stroke-opacity=".35" stroke-width="1.5"/>
  <text x="${cx}" y="${labelTop + labelH * 0.17}" text-anchor="middle" font-family="${SANS}" font-size="${w * 0.052}" letter-spacing="${w * 0.018}" font-weight="700" fill="${labelText}">VELLORO</text>
  <line x1="${cx - w * 0.12}" y1="${labelTop + labelH * 0.23}" x2="${cx + w * 0.12}" y2="${labelTop + labelH * 0.23}" stroke="${labelText}" stroke-opacity=".5" stroke-width="1.5"/>
  ${nameLines
    .map(
      (line, i) =>
        `<text x="${cx}" y="${labelTop + labelH * (nameLines.length > 1 ? 0.42 : 0.5) + i * w * 0.115}" text-anchor="middle" font-family="${SERIF}" font-size="${nameSize.toFixed(1)}" font-weight="700" fill="${labelText}">${line}</text>`
    )
    .join('')}
  <text x="${cx}" y="${labelTop + labelH * 0.74}" text-anchor="middle" font-family="${SANS}" font-size="${w * 0.042}" letter-spacing="${w * 0.008}" fill="${labelText}" fill-opacity=".85">${p.origin.toUpperCase()}</text>
  <g transform="translate(${cx - 33} ${labelTop + labelH * 0.86})">${roastDots(p.roast, 0, 0, labelText)}</g>
  <path d="M${right - 2} ${top + 20} L${right + 8} ${bottom - 30} Q${right + 10} ${bottom} ${right - 24} ${bottom}" stroke="#000" stroke-opacity=".12" stroke-width="6" fill="none"/>
</g>`;
}

function bagDefs(p) {
  const kraft = p.kraft || '#c8a173';
  return `
<linearGradient id="kraft-${p.id}" x1="0" x2="1" y1="0" y2="0">
  <stop offset="0" stop-color="${shade(kraft, 22)}"/>
  <stop offset=".55" stop-color="${kraft}"/>
  <stop offset="1" stop-color="${shade(kraft, -28)}"/>
</linearGradient>
<linearGradient id="bagshade-${p.id}" x1="0" x2="0" y1="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity=".12"/>
  <stop offset=".4" stop-color="#fff" stop-opacity="0"/>
  <stop offset="1" stop-color="#000" stop-opacity=".14"/>
</linearGradient>
<radialGradient id="glow-${p.id}" cx=".5" cy=".38" r=".75">
  <stop offset="0" stop-color="${shade(p.bg, 18)}"/>
  <stop offset="1" stop-color="${shade(p.bg, -14)}"/>
</radialGradient>`;
}

export function coffeeBag(p) {
  const W = 800;
  const H = 1000;
  const body = `
<rect width="${W}" height="${H}" fill="url(#glow-${p.id})"/>
<circle cx="${W * 0.78}" cy="${H * 0.16}" r="150" fill="${p.label}" opacity=".08"/>
<ellipse cx="400" cy="858" rx="230" ry="30" fill="#000" opacity=".16"/>
${bagShape(p, 400, 190, 380, 680)}
${beanScatter(p.seed, 7, { x: 150, y: 860, w: 500, h: 70 }, [1.0, 1.35])}`;
  return svg(W, H, body, bagDefs(p));
}

export function coffeeBagScene(p) {
  const W = 800;
  const H = 1000;
  const table = shade(p.bg, -55);
  const body = `
<rect width="${W}" height="${H}" fill="${shade(p.bg, -8)}"/>
<rect y="640" width="${W}" height="360" fill="${table}"/>
<rect y="640" width="${W}" height="10" fill="#000" opacity=".08"/>
<ellipse cx="330" cy="700" rx="190" ry="24" fill="#000" opacity=".22"/>
${bagShape(p, 330, 150, 330, 560)}
<g transform="translate(600 640)">
  <ellipse cx="0" cy="78" rx="110" ry="20" fill="#000" opacity=".22"/>
  <path d="M-80 -10 L80 -10 L68 70 Q66 84 50 84 L-50 84 Q-66 84 -68 70 Z" fill="#f4ede3"/>
  <path d="M80 8 q42 6 36 34 q-6 24 -42 20" stroke="#f4ede3" stroke-width="13" fill="none"/>
  <ellipse cx="0" cy="-10" rx="80" ry="15" fill="#e6dccd"/>
  <ellipse cx="0" cy="-8" rx="68" ry="11" fill="#4a2a17"/>
  <ellipse cx="-8" cy="-10" rx="40" ry="5" fill="#b07a4f" opacity=".6"/>
  <path d="M-20 -40 q-14 -24 4 -44 q14 -18 0 -40" stroke="#fff" stroke-opacity=".45" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M18 -40 q-12 -20 4 -38 q12 -16 0 -34" stroke="#fff" stroke-opacity=".3" stroke-width="5" fill="none" stroke-linecap="round"/>
</g>
${beanScatter(p.seed + 7, 16, { x: 60, y: 760, w: 680, h: 200 }, [1.1, 1.6])}`;
  return svg(W, H, body, bagDefs(p));
}

function gearBackdrop(bg, W, H) {
  return `<rect width="${W}" height="${H}" fill="url(#gearglow)"/>
<ellipse cx="${W / 2}" cy="${H * 0.83}" rx="250" ry="34" fill="#000" opacity=".15"/>`;
}

function gearDefs(bg) {
  return `<radialGradient id="gearglow" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="${shade(bg, 16)}"/><stop offset="1" stop-color="${shade(bg, -16)}"/></radialGradient>`;
}

export function dripper({ bg, color }) {
  const W = 800;
  const H = 1000;
  const dark = shade(color, -30);
  const light = shade(color, 25);
  const ribs = Array.from({ length: 7 }, (_, i) => {
    const t = (i + 1) / 8;
    const x1 = 230 + 340 * t;
    const x2 = 330 + 140 * t;
    return `<line x1="${x1}" y1="370" x2="${x2}" y2="610" stroke="${dark}" stroke-opacity=".28" stroke-width="5" stroke-linecap="round"/>`;
  }).join('');
  const body = `${gearBackdrop(bg, W, H)}
<path d="M200 640 L600 640 L585 700 Q580 720 560 720 L240 720 Q220 720 215 700 Z" fill="${shade(color, -12)}"/>
<path d="M310 600 L490 600 L500 650 L300 650 Z" fill="${dark}"/>
<path d="M190 340 L610 340 L500 620 L300 620 Z" fill="${color}"/>
<path d="M190 340 L610 340 L590 390 L210 390 Z" fill="${light}" opacity=".5"/>
${ribs}
<path d="M600 380 q110 10 100 110 q-8 90 -150 100" stroke="${color}" stroke-width="38" fill="none" stroke-linecap="round"/>
<path d="M600 380 q110 10 100 110 q-8 90 -150 100" stroke="${light}" stroke-width="10" fill="none" stroke-linecap="round" opacity=".5"/>
<ellipse cx="400" cy="340" rx="210" ry="30" fill="${dark}"/>
<ellipse cx="400" cy="336" rx="188" ry="20" fill="#4a2a17"/>
<path d="M210 360 L300 610" stroke="#fff" stroke-opacity=".25" stroke-width="10" stroke-linecap="round"/>`;
  return svg(W, H, body, gearDefs(bg));
}

export function mug({ bg, color }) {
  const W = 800;
  const H = 1000;
  const dark = shade(color, -30);
  const light = shade(color, 28);
  const body = `${gearBackdrop(bg, W, H)}
<path d="M500 470 q150 0 150 120 q0 120 -150 120" stroke="${color}" stroke-width="44" fill="none"/>
<path d="M500 470 q150 0 150 120 q0 120 -150 120" stroke="${light}" stroke-width="10" fill="none" opacity=".35"/>
<path d="M220 380 L580 380 L570 760 Q568 820 510 820 L290 820 Q232 820 230 760 Z" fill="${color}"/>
<path d="M250 380 L290 380 L282 800 Q262 796 252 770 Z" fill="#fff" opacity=".18"/>
<path d="M220 380 L580 380 L578 430 L222 430 Z" fill="${dark}" opacity=".25"/>
<ellipse cx="400" cy="380" rx="180" ry="30" fill="${shade(color, 12)}"/>
<ellipse cx="400" cy="384" rx="160" ry="22" fill="#4a2a17"/>
<ellipse cx="380" cy="380" rx="90" ry="8" fill="#b07a4f" opacity=".55"/>
<path d="M360 330 q-20 -40 6 -76 q20 -30 0 -66" stroke="#fff" stroke-opacity=".5" stroke-width="8" fill="none" stroke-linecap="round"/>
<path d="M430 330 q-16 -34 6 -64 q18 -26 0 -56" stroke="#fff" stroke-opacity=".35" stroke-width="7" fill="none" stroke-linecap="round"/>
<path d="M232 700 Q400 730 572 700" stroke="${dark}" stroke-width="3" opacity=".3" fill="none"/>`;
  return svg(W, H, body, gearDefs(bg));
}

export function grinder({ bg }) {
  const W = 800;
  const H = 1000;
  const body = `${gearBackdrop(bg, W, H)}
<rect x="300" y="420" width="200" height="400" rx="26" fill="url(#steel)"/>
<rect x="300" y="420" width="200" height="400" rx="26" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="3"/>
<rect x="300" y="560" width="200" height="110" fill="#6b4a33"/>
<rect x="300" y="560" width="200" height="110" fill="url(#woodgrain)" opacity=".35"/>
<rect x="290" y="400" width="220" height="40" rx="14" fill="#3b3836"/>
<rect x="385" y="300" width="30" height="110" rx="8" fill="#3b3836"/>
<path d="M400 310 L590 250" stroke="#3b3836" stroke-width="22" stroke-linecap="round"/>
<circle cx="400" cy="310" r="26" fill="#2c2a28"/>
<rect x="572" y="190" width="44" height="90" rx="22" fill="#7b5236" transform="rotate(-18 594 235)"/>
<rect x="330" y="440" width="26" height="360" rx="13" fill="#fff" opacity=".22"/>
<rect x="300" y="780" width="200" height="40" rx="10" fill="#000" opacity=".1"/>`;
  const defs = `${gearDefs(bg)}
<linearGradient id="steel" x1="0" x2="1"><stop offset="0" stop-color="#9a9792"/><stop offset=".35" stop-color="#e3e0da"/><stop offset=".7" stop-color="#b9b5ae"/><stop offset="1" stop-color="#7d7a75"/></linearGradient>
<pattern id="woodgrain" width="200" height="16" patternUnits="userSpaceOnUse"><path d="M0 8 q50 -8 100 0 t100 0" stroke="#2a1a10" stroke-width="2" fill="none"/></pattern>`;
  return svg(W, H, body, defs);
}

export function filters({ bg }) {
  const W = 800;
  const H = 1000;
  let cones = '';
  for (let i = 0; i < 6; i += 1) {
    const y = 360 + i * 20;
    cones += `<path d="M240 ${y} L560 ${y} L470 ${y + 330} L330 ${y + 330} Z" fill="${i % 2 ? '#fbf7f0' : '#f3ece1'}" stroke="#d8ccb9" stroke-width="2"/>`;
  }
  const body = `${gearBackdrop(bg, W, H)}
${cones}
<path d="M240 460 L560 460" stroke="#d8ccb9" stroke-width="2"/>
<rect x="300" y="520" width="200" height="120" rx="10" fill="#2f2520"/>
<text x="400" y="565" text-anchor="middle" font-family="${SANS}" font-size="20" letter-spacing="6" font-weight="700" fill="#fffaf3">VELLORO</text>
<text x="400" y="602" text-anchor="middle" font-family="${SERIF}" font-size="26" fill="#f0c9a6">100 filters</text>`;
  return svg(W, H, body, gearDefs(bg));
}

export function kettle({ bg }) {
  const W = 800;
  const H = 1000;
  const body = `${gearBackdrop(bg, W, H)}
<path d="M260 470 Q250 800 300 820 L520 820 Q570 800 560 470 Z" fill="#2c2a28"/>
<path d="M280 480 Q272 760 310 800" stroke="#fff" stroke-opacity=".18" stroke-width="18" fill="none" stroke-linecap="round"/>
<ellipse cx="410" cy="470" rx="150" ry="26" fill="#3d3a37"/>
<ellipse cx="410" cy="452" rx="70" ry="18" fill="#2c2a28"/>
<circle cx="410" cy="430" r="16" fill="#7b5236"/>
<path d="M290 760 C200 760 190 640 170 520 C160 450 140 400 110 380" stroke="#2c2a28" stroke-width="22" fill="none" stroke-linecap="round"/>
<path d="M560 520 q90 10 80 120 q-6 90 -80 110" stroke="#7b5236" stroke-width="30" fill="none" stroke-linecap="round"/>`;
  return svg(W, H, body, gearDefs(bg));
}

export function giftBox({ bg }) {
  const W = 800;
  const H = 1000;
  const body = `${gearBackdrop(bg, W, H)}
<g>${bagShape({ id: 'g1', label: '#b4472e', name: 'Huila', origin: 'Colombia', roast: 'Medium', kraft: '#c8a173' }, 300, 250, 190, 330)}</g>
<g>${bagShape({ id: 'g2', label: '#2f6b4f', name: 'Kiambu', origin: 'Kenya', roast: 'Light', kraft: '#c8a173' }, 500, 270, 190, 320)}</g>
<path d="M160 520 L640 520 L620 820 Q618 840 598 840 L202 840 Q182 840 180 820 Z" fill="#2f2520"/>
<path d="M150 500 L650 500 L650 560 L150 560 Z" fill="#3b2f29"/>
<rect x="370" y="500" width="60" height="340" fill="#b4572e"/>
<text x="400" y="720" text-anchor="middle" font-family="${SANS}" font-size="22" letter-spacing="7" font-weight="700" fill="#fffaf3" transform="rotate(0)">VELLORO</text>
<path d="M400 500 q-90 -70 -120 -20 q-20 40 120 20 q140 20 120 -20 q-30 -50 -120 20" fill="#d06a3c"/>`;
  return svg(W, H, body, gearDefs(bg) + bagDefs({ id: 'g1', bg, kraft: '#c8a173' }) + bagDefs({ id: 'g2', bg, kraft: '#c8a173' }));
}

/** Wide hero scene: dark roastery table with a bag, cup and beans. Text sits on the left. */
export function heroRoastery() {
  const W = 2400;
  const H = 1350;
  const p = { id: 'hero', label: '#b4472e', name: 'Highland|Sunrise', origin: 'Ethiopia · Yirgacheffe', roast: 'Light', kraft: '#c8a173', bg: '#3a2a20' };
  const body = `
<rect width="${W}" height="${H}" fill="url(#heroBg)"/>
<circle cx="1750" cy="420" r="620" fill="url(#heroLight)"/>
<rect y="980" width="${W}" height="370" fill="url(#heroTable)"/>
<rect y="980" width="${W}" height="6" fill="#000" opacity=".25"/>
<ellipse cx="1600" cy="1035" rx="270" ry="34" fill="#000" opacity=".35"/>
${bagShape(p, 1600, 330, 470, 720)}
<g transform="translate(2050 960)">
  <ellipse cx="0" cy="92" rx="160" ry="26" fill="#000" opacity=".35"/>
  <ellipse cx="0" cy="80" rx="190" ry="34" fill="#efe6d8"/>
  <path d="M-115 -30 L115 -30 L98 70 Q95 92 70 92 L-70 92 Q-95 92 -98 70 Z" fill="#f6efe4"/>
  <path d="M114 -6 q58 8 50 48 q-8 34 -60 28" stroke="#f6efe4" stroke-width="18" fill="none"/>
  <ellipse cx="0" cy="-30" rx="115" ry="22" fill="#e3d8c8"/>
  <ellipse cx="0" cy="-27" rx="98" ry="16" fill="#3e2213"/>
  <ellipse cx="-10" cy="-30" rx="58" ry="7" fill="#b07a4f" opacity=".6"/>
  <path d="M-30 -70 q-22 -40 6 -76 q22 -30 0 -70" stroke="#fff" stroke-opacity=".35" stroke-width="9" fill="none" stroke-linecap="round"/>
  <path d="M30 -70 q-18 -34 6 -66 q18 -28 0 -60" stroke="#fff" stroke-opacity=".22" stroke-width="8" fill="none" stroke-linecap="round"/>
</g>
${beanScatter(11, 34, { x: 1180, y: 1060, w: 1180, h: 260 }, [1.6, 2.4], '#4e2c18')}
${beanScatter(23, 10, { x: 900, y: 1150, w: 300, h: 180 }, [1.6, 2.2], '#4e2c18')}`;
  const defs = `${bagDefs(p)}
<linearGradient id="heroBg" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#1b130f"/><stop offset=".55" stop-color="#3a281e"/><stop offset="1" stop-color="#5a3f2e"/></linearGradient>
<radialGradient id="heroLight"><stop offset="0" stop-color="#f0b37e" stop-opacity=".35"/><stop offset="1" stop-color="#f0b37e" stop-opacity="0"/></radialGradient>
<linearGradient id="heroTable" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#4a3123"/><stop offset="1" stop-color="#22160f"/></linearGradient>`;
  return svg(W, H, body, defs);
}

export function heroPourover() {
  const W = 2400;
  const H = 1350;
  const body = `
<rect width="${W}" height="${H}" fill="url(#poBg)"/>
<circle cx="1700" cy="380" r="560" fill="url(#poLight)"/>
<rect y="1010" width="${W}" height="340" fill="#2b1d15"/>
<rect y="1010" width="${W}" height="6" fill="#000" opacity=".25"/>
<g transform="translate(1700 0)">
  <ellipse cx="0" cy="1040" rx="260" ry="30" fill="#000" opacity=".35"/>
  <path d="M-190 640 Q-230 1000 -150 1030 L150 1030 Q230 1000 190 640 Z" fill="#cfe0e6" opacity=".35"/>
  <path d="M-190 640 Q-230 1000 -150 1030 L150 1030 Q230 1000 190 640 Z" fill="none" stroke="#e8f1f4" stroke-opacity=".6" stroke-width="5"/>
  <path d="M-196 880 Q-200 1000 -150 1022 L150 1022 Q200 1000 196 880 Z" fill="#5a2f17" opacity=".9"/>
  <path d="M-160 660 Q-190 900 -150 1000" stroke="#fff" stroke-opacity=".35" stroke-width="14" fill="none" stroke-linecap="round"/>
  <rect x="-200" y="600" width="400" height="50" rx="12" fill="#efe6d8"/>
  <path d="M-260 300 L260 300 L120 600 L-120 600 Z" fill="#f4ede3"/>
  <path d="M-260 300 L260 300 L240 350 L-240 350 Z" fill="#fff" opacity=".5"/>
  <ellipse cx="0" cy="300" rx="262" ry="36" fill="#e3d8c8"/>
  <ellipse cx="0" cy="296" rx="236" ry="24" fill="#4a2a17"/>
  <path d="M260 340 q120 10 110 120 q-8 90 -150 110" stroke="#f4ede3" stroke-width="40" fill="none" stroke-linecap="round"/>
</g>

<path d="M1700 0 L1700 280" stroke="#d9b48c" stroke-width="7" stroke-linecap="round" opacity=".8"/>
${beanScatter(5, 22, { x: 900, y: 1080, w: 1400, h: 230 }, [1.6, 2.3], '#4e2c18')}`;
  const defs = `<linearGradient id="poBg" x1="0" x2="1"><stop offset="0" stop-color="#16110e"/><stop offset=".6" stop-color="#33261d"/><stop offset="1" stop-color="#4f3b2c"/></linearGradient>
<radialGradient id="poLight"><stop offset="0" stop-color="#e9c8a0" stop-opacity=".32"/><stop offset="1" stop-color="#e9c8a0" stop-opacity="0"/></radialGradient>`;
  return svg(W, H, body, defs);
}

/** Top-down cupping table for the "image with text" story section. */
export function storyCupping() {
  const W = 1400;
  const H = 1120;
  const cups = [
    [330, 330],
    [700, 300],
    [1070, 340],
    [470, 720],
    [880, 740],
  ];
  const cupMarkup = cups
    .map(
      ([x, y], i) => `<g transform="translate(${x} ${y})">
  <circle r="150" fill="#000" opacity=".18" transform="translate(12 16)"/>
  <circle r="150" fill="#f6efe4"/>
  <circle r="124" fill="${['#4a2a17', '#5a321b', '#43260f', '#6a3d22', '#51301c'][i]}"/>
  <circle r="124" fill="url(#crema)" opacity=".8"/>
  <ellipse cx="-30" cy="-40" rx="40" ry="16" fill="#fff" opacity=".12" transform="rotate(-30)"/>
</g>`
    )
    .join('');
  const body = `
<rect width="${W}" height="${H}" fill="#7a5a43"/>
<rect width="${W}" height="${H}" fill="url(#wood)" opacity=".4"/>
${cupMarkup}
<g transform="translate(1130 830) rotate(-35)">
  <rect x="-20" y="-200" width="40" height="300" rx="20" fill="#cfcac2"/>
  <ellipse cx="0" cy="-220" rx="60" ry="70" fill="#dcd7cf"/>
  <ellipse cx="-10" cy="-230" rx="25" ry="35" fill="#fff" opacity=".35"/>
</g>
${beanScatter(41, 26, { x: 80, y: 900, w: 900, h: 180 }, [1.5, 2.1], '#4e2c18')}
${beanScatter(52, 12, { x: 1150, y: 80, w: 220, h: 300 }, [1.5, 2.1], '#4e2c18')}`;
  const defs = `<pattern id="wood" width="${W}" height="60" patternUnits="userSpaceOnUse"><path d="M0 30 q175 -18 350 0 t350 0 t350 0 t350 0" stroke="#3b2618" stroke-width="3" fill="none"/></pattern>
<radialGradient id="crema" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="#c08a5c" stop-opacity=".9"/><stop offset=".55" stop-color="#8a5532" stop-opacity=".5"/><stop offset="1" stop-color="#3b200f" stop-opacity="0"/></radialGradient>`;
  return svg(W, H, body, defs);
}

export function placeholderArt(className = '') {
  return `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><rect width="400" height="500" fill="#efe6da"/>${beanScatter(3, 9, { x: 60, y: 120, w: 280, h: 260 }, [1.4, 1.9], '#b89474')}</svg>`;
}

/** Wordmark logo used as the theme's Logo image setting in the preview. */
export function logo() {
  return svg(
    320,
    72,
    `<g transform="translate(22 36) rotate(-30)"><ellipse rx="15" ry="20" fill="#231a15"/><path d="M0 -18 C-7 -6 7 6 0 18" stroke="#faf6f0" stroke-width="3" fill="none" stroke-linecap="round"/></g>
<text x="52" y="40" font-family="${SERIF}" font-size="34" font-weight="700" letter-spacing="5" fill="#231a15">VELLORO</text>
<text x="54" y="60" font-family="${SANS}" font-size="10.5" font-weight="700" letter-spacing="4.6" fill="#b4572e">COFFEE ROASTERS</text>`
  );
}
