// Line drawings (front elevations with dimensions) for each project type.
// Plain strings with no Node APIs. Lines use currentColor and dimensions use the
// accent color through CSS, so they follow the brand. Every path has pathLength="1"
// so the page can draw it on scroll with stroke-dashoffset.

const r = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}Z`;
const l = (x1, y1, x2, y2) => `M${x1} ${y1}L${x2} ${y2}`;

function dimH(x1, x2, y, label) {
  return {
    d: `${l(x1, y, x2, y)}${l(x1, y - 6, x1, y + 6)}${l(x2, y - 6, x2, y + 6)}`,
    label: { x: (x1 + x2) / 2, y: y - 9, text: label, anchor: 'middle' },
  };
}

function dimV(x, y1, y2, label) {
  return {
    d: `${l(x, y1, x, y2)}${l(x - 6, y1, x + 6, y1)}${l(x - 6, y2, x + 6, y2)}`,
    label: { x: x + 10, y: (y1 + y2) / 2 + 4, text: label, anchor: 'start' },
  };
}

const FLOOR = 340;

const DRAWINGS = {
  kitchen() {
    const lines = [r(54, 242, 492, 9), l(60, 328, 540, 328)];
    for (let i = 0; i < 4; i++) {
      const x = 60 + i * 120;
      lines.push(r(x, 251, 120, 89), r(x + 8, 258, 104, 18), r(x + 8, 283, 104, 38), l(x + 52, 267, x + 68, 267));
    }
    for (const x of [60, 380]) {
      lines.push(r(x, 70, 160, 104), r(x + 8, 78, 68, 88), r(x + 84, 78, 68, 88));
    }
    lines.push(r(252, 80, 96, 120), l(300, 80, 300, 200), l(252, 140, 348, 140), l(240, 206, 360, 206));
    return { lines, dims: [dimH(60, 540, 372, "18'-0\""), dimV(562, 242, FLOOR, '36"')] };
  },
  table() {
    const lines = [
      r(60, 168, 480, 14),
      r(136, 182, 26, 140),
      r(438, 182, 26, 140),
      `M96 340V330Q96 322 106 322H192Q202 322 202 330V340Z`,
      `M398 340V330Q398 322 408 322H494Q504 322 504 330V340Z`,
      r(162, 226, 276, 18),
      r(464, 228, 14, 14),
      l(470, 222, 472, 248),
    ];
    return { lines, dims: [dimH(60, 540, 140, "9'-0\""), dimV(566, 168, FLOOR, '30"')] };
  },
  stool() {
    const lines = [
      `M226 150Q300 162 374 150V166Q300 176 226 166Z`,
      `M246 168L218 340H232L258 170`,
      `M354 168L382 340H368L342 170`,
      l(236, 270, 364, 270),
      l(228, 304, 372, 304),
      // turned leg profile, enlarged
      `M470 120V340M494 120V340`,
      `M470 150Q462 158 470 166M494 150Q502 158 494 166M470 210Q464 220 470 230M494 210Q500 220 494 230`,
      l(470, 120, 494, 120),
      l(470, 340, 494, 340),
    ];
    return { lines, dims: [dimV(190, 150, FLOOR, '26"'), dimH(458, 506, 106, 'Leg')] };
  },
  desk() {
    const lines = [
      r(110, 170, 380, 14),
      r(124, 184, 352, 40),
      r(140, 192, 150, 24),
      r(310, 192, 150, 24),
      l(205, 204, 225, 204),
      l(375, 204, 395, 204),
      `M124 224H146L141 340H129Z`,
      `M454 224H476L471 340H459Z`,
      r(160, 118, 280, 52),
      l(230, 118, 230, 170),
      l(300, 118, 300, 170),
      l(370, 118, 370, 170),
    ];
    return { lines, dims: [dimH(110, 490, 96, '48"'), dimV(512, 170, FLOOR, '30"')] };
  },
  bookcase() {
    const lines = [r(60, 40, 480, 300), l(60, 62, 540, 62)];
    for (let i = 1; i < 4; i++) lines.push(l(60 + i * 120, 62, 60 + i * 120, 340));
    for (const y of [104, 146, 188, 230]) lines.push(l(60, y, 540, y));
    lines.push(l(60, 250, 540, 250));
    for (let i = 0; i < 4; i++) {
      const x = 60 + i * 120;
      lines.push(r(x + 8, 258, 50, 74), r(x + 62, 258, 50, 74));
    }
    lines.push(`M372 62L414 340M402 62L444 340`, l(377, 100, 408, 100), l(385, 150, 416, 150), l(392, 200, 423, 200), l(400, 250, 431, 250), l(407, 300, 438, 300));
    return { lines, dims: [dimH(60, 540, 372, "14'-0\""), dimV(562, 40, FLOOR, "9'-6\"")] };
  },
  windowseat() {
    const lines = [r(150, 50, 300, 160), l(250, 50, 250, 210), l(350, 50, 350, 210), l(150, 130, 450, 130)];
    lines.push(r(140, 230, 320, 12), r(146, 242, 308, 98));
    for (let i = 0; i < 3; i++) {
      const x = 154 + i * 100;
      lines.push(r(x, 252, 92, 78), l(x + 36, 270, x + 56, 270));
    }
    for (const x of [64, 466]) {
      lines.push(r(x, 40, 70, 300));
      for (const y of [100, 160, 220, 280]) lines.push(l(x, y, x + 70, y));
    }
    return { lines, dims: [dimH(140, 460, 372, "8'-0\""), dimV(552, 230, FLOOR, '18"')] };
  },
  door() {
    const lines = [
      `M206 340V124A94 94 0 0 1 394 124V340`,
      `M220 340V128A80 80 0 0 1 380 128V340Z`,
      `M240 196V136A60 60 0 0 1 360 136V196Z`,
      l(300, 76, 300, 196),
      l(240, 150, 360, 150),
      r(240, 220, 52, 100),
      r(308, 220, 52, 100),
      r(248, 228, 36, 84),
      r(316, 228, 36, 84),
      `M366 268h6v20h-6Z`,
    ];
    return { lines, dims: [dimH(220, 380, 372, '42"'), dimV(424, 34, FLOOR, '96"')] };
  },
  bed() {
    const lines = [
      r(70, 130, 22, 210),
      r(92, 150, 8, 120),
      r(92, 270, 450, 40),
      r(520, 310, 22, 30),
      r(92, 310, 22, 30),
    ];
    for (let x = 104; x < 160; x += 12) lines.push(l(x, 150, x, 230));
    lines.push(l(92, 150, 160, 150), l(92, 230, 160, 230));
    return {
      lines,
      ghost: [r(100, 230, 432, 40)],
      dims: [dimH(70, 542, 372, "7'-0\""), dimV(30, 130, FLOOR, '42"')],
    };
  },
};

export const DRAWING_TYPES = Object.keys(DRAWINGS);

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

/** SVG markup for a project drawing. `label` becomes the accessible title. */
export function drawingSvg(type, label = 'Front elevation') {
  const make = DRAWINGS[type];
  if (!make) throw new Error(`Unknown drawing "${type}". Use one of: ${DRAWING_TYPES.join(', ')}`);
  const { lines, dims = [], ghost = [] } = make();
  const p = (d, cls) => `<path class="${cls}" d="${d}" pathLength="1"/>`;
  return [
    `<svg class="drawing" viewBox="0 0 600 400" role="img" aria-label="${esc(label)}" focusable="false">`,
    `<path class="dw-floor" d="M30 ${FLOOR}H570" pathLength="1"/>`,
    ...ghost.map((d) => p(d, 'dw-ghost')),
    ...lines.map((d) => p(d, 'dw-line')),
    ...dims.map((dm) => p(dm.d, 'dw-dim')),
    ...dims.map((dm) => `<text class="dw-label" x="${dm.label.x}" y="${dm.label.y}" text-anchor="${dm.label.anchor}">${esc(dm.label.text)}</text>`),
    `<text class="dw-title" x="30" y="392">Front elevation</text>`,
    `</svg>`,
  ].join('');
}
