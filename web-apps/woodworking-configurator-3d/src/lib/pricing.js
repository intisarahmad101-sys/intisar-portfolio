// Dining table configurator: price range, lead time and seats.
// Plain ES module with no Node APIs, so the browser configurator and the server
// (which re-checks the design sent with a quote request) use the same numbers.
// All prices and options live in content/configurator.json.

const pick = (list, id) => list.find((o) => o.id === id);

/** Round to the nearest `step` (for example $50). */
export function roundTo(value, step) {
  return Math.round(value / step) * step;
}

export function clampSize(value, range) {
  const n = Number(value);
  if (!Number.isFinite(n)) return range.default;
  const stepped = range.min + Math.round((n - range.min) / range.step) * range.step;
  return Math.min(range.max, Math.max(range.min, stepped));
}

export function defaultDesign(cat) {
  return { ...cat.defaults, length: cat.length.default, width: cat.width.default };
}

/** Seats: one place per 65 cm along each long side, plus one at each end once the table is 90 cm wide. */
export function seatsFor(length, width, cat) {
  const perSide = Math.floor(length / cat.seatWidthCm);
  return perSide * 2 + (width >= cat.endSeatsMinWidthCm ? 2 : 0);
}

/** Shortest length (in steps) that seats `n` people at this width, or null if no length in range does. */
export function lengthForSeats(n, width, cat) {
  for (let l = cat.length.min; l <= cat.length.max; l += cat.length.step) {
    if (seatsFor(l, width, cat) >= n) return l;
  }
  return null;
}

/** "walnut-live-trestle-oil-240x100" */
export function encodeDesign(d) {
  return `${d.species}-${d.edge}-${d.base}-${d.finish}-${d.length}x${d.width}`;
}

/** Parses an encoded design. Returns null unless every part is a known option and the size is in range. */
export function parseDesign(text, cat) {
  if (typeof text !== 'string' || text.length > 60) return null;
  const m = /^([a-z]+)-([a-z]+)-([a-z]+)-([a-z]+)-(\d{2,3})x(\d{2,3})$/.exec(text.trim());
  if (!m) return null;
  const [, species, edge, base, finish, l, w] = m;
  if (!pick(cat.species, species) || !pick(cat.edges, edge) || !pick(cat.bases, base) || !pick(cat.finishes, finish)) return null;
  const length = Number(l);
  const width = Number(w);
  if (clampSize(length, cat.length) !== length || clampSize(width, cat.width) !== width) return null;
  return { species, edge, base, finish, length, width };
}

/**
 * Price range and lead time for a design.
 * total = shop base + top area (m²) x wood rate + base + edge + finish
 * range = total x 0.92 to total x 1.12, each rounded to $50
 * lead  = 6 weeks + option weeks (+1 for tables 260 cm and longer), shown as a two-week window
 */
export function quote(d, cat) {
  const species = pick(cat.species, d.species);
  const edge = pick(cat.edges, d.edge);
  const base = pick(cat.bases, d.base);
  const finish = pick(cat.finishes, d.finish);
  if (!species || !edge || !base || !finish) throw new Error('Unknown option in design');
  const area = (d.length / 100) * (d.width / 100);
  const lines = [
    { label: 'Design, milling and joinery', amount: cat.shopBase },
    { label: `${species.name} top, ${area.toFixed(2)} m² at $${species.ratePerSqM.toLocaleString('en-US')}/m²`, amount: Math.round(area * species.ratePerSqM) },
    { label: `${base.name} base`, amount: base.price },
    { label: `${edge.name} edge`, amount: edge.price },
    { label: `${finish.name} finish`, amount: finish.price },
  ];
  const total = lines.reduce((s, l) => s + l.amount, 0);
  const weeksMin = cat.baseWeeks + edge.weeks + base.weeks + finish.weeks + (d.length >= cat.longTableCm ? cat.longTableWeeks : 0);
  return {
    total,
    low: roundTo(total * cat.rangeLow, cat.roundTo),
    high: roundTo(total * cat.rangeHigh, cat.roundTo),
    weeksMin,
    weeksMax: weeksMin + cat.leadSpreadWeeks,
    seats: seatsFor(d.length, d.width, cat),
    lines,
  };
}

export const money = (n) => `$${n.toLocaleString('en-US')}`;

/** One-line description used in the quote form and the email. */
export function describe(d, cat) {
  const q = quote(d, cat);
  return `${pick(cat.species, d.species).name} dining table, ${pick(cat.edges, d.edge).name.toLowerCase()} top, ${pick(cat.bases, d.base).name.toLowerCase()} base, ${pick(cat.finishes, d.finish).name.toLowerCase()}, ${d.length} x ${d.width} cm, seats ${q.seats}. Estimate ${money(q.low)} to ${money(q.high)}, ${q.weeksMin} to ${q.weeksMax} weeks.`;
}
