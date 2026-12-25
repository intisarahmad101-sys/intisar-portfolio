// Home page: the scroll track (story beats + configurator) and the live price.
// The 3D stage itself (Three.js) is loaded only when the browser is idle or the
// visitor starts to interact, so the first paint is just text and a poster image.
import { defaultDesign, encodeDesign, parseDesign, quote, money, lengthForSeats, clampSize } from '../src/lib/pricing.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function initHome({ lenis }) {
  const cat = JSON.parse(document.getElementById('catalog').textContent);
  const track = document.querySelector('[data-track]');
  const stageEl = document.querySelector('[data-stage]');
  const glHost = document.querySelector('[data-gl]');
  const poster = document.querySelector('[data-poster]');
  const beats = [...document.querySelectorAll('[data-beat]')];
  const chapters = [...document.querySelectorAll('[data-ch]')];
  const config = document.querySelector('[data-config]');
  const form = document.querySelector('[data-config-form]');
  const labelsEl = document.querySelector('[data-labels]');
  const mobileMq = matchMedia('(max-width: 760px)');
  const CONFIG_IN = 0.84;

  // ---------- design state ----------
  const fromUrl = parseDesign(new URL(location.href).searchParams.get('design') || '', cat);
  let design = fromUrl || defaultDesign(cat);
  let stage = null;

  const name = (list, id) => list.find((o) => o.id === id).name;
  function syncForm() {
    for (const k of ['species', 'edge', 'base', 'finish']) {
      const r = form.querySelector(`input[name="${k}"][value="${design[k]}"]`);
      if (r) r.checked = true;
    }
    form.querySelector('[name="length"]').value = design.length;
    form.querySelector('[name="width"]').value = design.width;
  }
  function render() {
    const q = quote(design, cat);
    form.querySelector('[data-out="length"]').textContent = `${design.length} cm`;
    form.querySelector('[data-out="width"]').textContent = `${design.width} cm`;
    form.querySelector('[data-low]').textContent = money(q.low);
    form.querySelector('[data-high]').textContent = money(q.high);
    form.querySelector('[data-weeks]').textContent = `${q.weeksMin} to ${q.weeksMax} weeks`;
    form.querySelector('[data-seats-out]').textContent = q.seats;
    form.querySelector('[data-sum]').textContent = `${name(cat.species, design.species)} · ${design.length} × ${design.width} cm · seats ${q.seats}`;
    form.querySelector('[data-note="species"]').textContent = cat.species.find((s) => s.id === design.species).note;
    form.querySelector('[data-note="base"]').textContent = cat.bases.find((s) => s.id === design.base).note;
    const lines = form.querySelector('[data-lines]');
    lines.replaceChildren(...q.lines.map((l) => {
      const li = document.createElement('li');
      const a = document.createElement('span');
      const b = document.createElement('span');
      a.textContent = l.label;
      b.textContent = money(l.amount);
      li.append(a, b);
      return li;
    }));
    for (const b of form.querySelectorAll('[data-seats]')) b.setAttribute('aria-pressed', String(Number(b.dataset.seats) === q.seats));
    const link = form.querySelector('[data-quote-link]');
    link.href = `${document.body.dataset.quoteUrl}?design=${encodeDesign(design)}`;
    for (const c of document.querySelectorAll('[data-base-copy]')) c.hidden = c.dataset.baseCopy !== design.base;
    // keep the address bar shareable
    const url = new URL(location.href);
    url.searchParams.set('design', encodeDesign(design));
    history.replaceState(null, '', url);
  }
  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.name === 'length' || t.name === 'width') design = { ...design, [t.name]: clampSize(t.value, cat[t.name]) };
    else if (['species', 'edge', 'base', 'finish'].includes(t.name)) design = { ...design, [t.name]: t.value };
    else return;
    render();
    stage?.setDesign(design);
    wantStage();
  });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-seats]');
    if (!b) return;
    const n = Number(b.dataset.seats);
    let width = design.width;
    // end seats need a 90 cm table; widen narrow tables rather than making them very long
    if (n >= 6 && width < cat.endSeatsMinWidthCm) width = cat.endSeatsMinWidthCm;
    const length = lengthForSeats(n, width, cat) ?? cat.length.max;
    design = { ...design, length, width };
    syncForm();
    render();
    stage?.setDesign(design);
    wantStage();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  syncForm();
  if (fromUrl) render();

  // ---------- scroll track ----------
  let progress = 0;
  let lastKey = '';
  function panelSize() {
    if (mobileMq.matches) return { x: 0, y: config.offsetHeight * 0.8 };
    return { x: config.offsetWidth + 40, y: 0 };
  }
  function onScroll() {
    const r = track.getBoundingClientRect();
    const span = track.offsetHeight - innerHeight;
    progress = clamp(-r.top / span, 0, 1);
    const key = progress.toFixed(4);
    if (key === lastKey) return;
    lastKey = key;
    for (const b of beats) {
      const a = Number(b.dataset.in);
      const z = Number(b.dataset.out);
      const fadeIn = a < 0 ? 1 : smooth(a, a + 0.035, progress);
      const o = fadeIn * (1 - smooth(z - 0.035, z, progress));
      b.style.opacity = o.toFixed(3);
      b.style.transform = `translate3d(0, ${((1 - o) * (progress < (a + z) / 2 ? 24 : -24)).toFixed(1)}px, 0)`;
      b.classList.toggle('is-on', o > 0.5);
    }
    const open = smooth(CONFIG_IN - 0.04, CONFIG_IN + 0.02, progress);
    config.style.setProperty('--open', open.toFixed(3));
    config.classList.toggle('is-open', open > 0.5);
    config.inert = open < 0.5;
    stageEl.classList.toggle('config-mode', open > 0.5);
    stageEl.classList.toggle('joint-on', progress > 0.45 && progress < 0.62);
    stageEl.classList.toggle('hero-on', progress < 0.16);
    const ch = progress < 0.19 ? 0 : progress < 0.4 ? 1 : progress < 0.65 ? 2 : progress < 0.82 ? 3 : 4;
    chapters.forEach((c, i) => c.classList.toggle('on', i === ch));
    stageEl.style.setProperty('--p', progress.toFixed(4));
    if (stage) {
      stage.setProgress(progress);
      stage.setConfigOpen(open, panelSize());
    }
    if (progress > 0.02) wantStage();
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  const jumpToConfig = (e) => {
    e?.preventDefault();
    const y = track.offsetTop + (track.offsetHeight - innerHeight) * 0.97;
    wantStage();
    if (lenis) lenis.scrollTo(y, { duration: 2.2 });
    else scrollTo({ top: y });
    config.querySelector('input:checked')?.focus({ preventScroll: true });
  };
  document.querySelectorAll('[data-jump="config"]').forEach((a) => a.addEventListener('click', jumpToConfig));
  if (location.hash === '#build' || fromUrl) {
    requestAnimationFrame(() => {
      const y = track.offsetTop + (track.offsetHeight - innerHeight) * 0.97;
      if (lenis) lenis.scrollTo(y, { immediate: true });
      else scrollTo({ top: y });
      onScroll();
    });
  }

  // ---------- labels for the joinery moment ----------
  const labelEls = new Map();
  function onLabels(list) {
    const seen = new Set();
    for (const l of list) {
      let el = labelEls.get(l.id);
      if (!el) {
        el = document.createElement('span');
        el.className = 'tag';
        labelsEl.append(el);
        labelEls.set(l.id, el);
      }
      el.textContent = l.text;
      el.style.opacity = l.o.toFixed(3);
      el.style.transform = `translate3d(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px, 0)`;
      seen.add(l.id);
    }
    for (const [id, el] of labelEls) if (!seen.has(id)) el.style.opacity = '0';
  }

  // ---------- lazy 3D ----------
  let requested = false;
  function supportsWebGL() {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }
  function wantStage() {
    if (requested) return;
    requested = true;
    if (!supportsWebGL()) {
      stageEl.classList.add('no-gl');
      form.querySelector('[data-hint]').textContent = 'The 3D preview is not available in this browser. Prices and lead times still update.';
      return;
    }
    import('./stage.js').then(({ createStage }) => {
      stage = createStage(glHost, {
        design,
        texBase: document.body.dataset.texBase,
        mobile: mobileMq.matches,
        onLabels,
      });
      stage.setProgress(progress);
      stage.setConfigOpen(Number(getComputedStyle(config).getPropertyValue('--open')) || 0, panelSize());
      stage.ready.then(() => {
        stageEl.classList.add('gl-ready');
        poster.addEventListener('transitionend', () => poster.remove(), { once: true });
        setTimeout(() => poster.isConnected && poster.remove(), 1500);
        const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
        idle(() => stage.prefetch(cat.species.map((s) => s.id).filter((id) => id !== design.species)));
      });
      window.__stage = stage; // used by the screenshot and test scripts
    });
  }
  // Start on the first sign of interest, or once the page has settled.
  const kick = () => wantStage();
  for (const ev of ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel']) addEventListener(ev, kick, { once: true, passive: true });
  const settle = () => setTimeout(() => (window.requestIdleCallback || setTimeout)(kick, { timeout: 3000 }), 6000);
  if (document.readyState === 'complete') settle();
  else addEventListener('load', settle, { once: true });
  if (fromUrl || location.hash === '#build') wantStage();
}
