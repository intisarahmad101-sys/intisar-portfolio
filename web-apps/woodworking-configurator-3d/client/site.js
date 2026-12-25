// Shared page script: smooth scroll, menu, reveals, gallery filter and lightbox,
// quote form validation and the design carried over from the configurator.
// Bundled to public/js/site.js by `npm run build:js`.
import Lenis from 'lenis';
import { validateQuote, FIELD_ORDER } from '../src/lib/validate.js';
import { parseDesign, describe, seatsFor, quote, money } from '../src/lib/pricing.js';

document.documentElement.classList.add('js');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- smooth scroll (Lenis owns scrolling) ----------
export let lenis = null;
if (!reduce) {
  lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
  const raf = (t) => {
    lenis.raf(t);
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
}
window.__lenis = lenis;

// ---------- header ----------
const header = document.querySelector('[data-header]');
const onScroll = () => header?.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

const menuBtn = document.querySelector('[data-menu-btn]');
const nav = document.querySelector('[data-nav]');
if (menuBtn && nav) {
  const setOpen = (open) => {
    menuBtn.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
    document.body.classList.toggle('menu-open', open);
    if (open) lenis?.stop();
    else lenis?.start();
  };
  menuBtn.addEventListener('click', () => setOpen(menuBtn.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      setOpen(false);
      menuBtn.focus();
    }
  });
}

// ---------- reveals (one per section, transform + opacity only) ----------
const io = new IntersectionObserver(
  (es) => es.forEach((en) => {
    if (en.isIntersecting) {
      en.target.classList.add('in');
      io.unobserve(en.target);
    }
  }),
  { rootMargin: '0px 0px -12% 0px' },
);
document.querySelectorAll('.reveal, .reveal-clip').forEach((el) => io.observe(el));

// ---------- home: the 3D configurator track ----------
if (document.querySelector('[data-track]')) {
  import('./home.js').then((m) => m.initHome({ lenis }));
}

// ---------- gallery filter ----------
const filters = document.querySelector('[data-filters]');
const grid = document.querySelector('[data-project-grid]');
if (filters && grid) {
  const status = document.querySelector('[data-filter-status]');
  const apply = (cat, announce = true) => {
    let shown = 0;
    for (const item of grid.children) {
      const show = cat === 'all' || item.dataset.category === cat;
      item.hidden = !show;
      if (show) shown++;
    }
    for (const b of filters.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed', String(b.dataset.filter === cat));
    if (announce && status) status.textContent = `Showing ${shown} item${shown === 1 ? '' : 's'}.`;
  };
  filters.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    apply(btn.dataset.filter);
    const url = new URL(location.href);
    if (btn.dataset.filter === 'all') url.searchParams.delete('category');
    else url.searchParams.set('category', btn.dataset.filter);
    history.replaceState(null, '', url);
  });
  const initial = new URL(location.href).searchParams.get('category');
  if (initial && filters.querySelector(`[data-filter="${CSS.escape(initial)}"]`)) apply(initial, false);
}

// ---------- lightbox with previous / next ----------
const dialog = document.querySelector('[data-lightbox-dialog]');
if (dialog && typeof dialog.showModal === 'function') {
  const img = dialog.querySelector('[data-lb-img]');
  let opener = null;
  const visible = () => [...document.querySelectorAll('[data-lightbox]')].filter((b) => !b.closest('[hidden]'));
  const show = (btn) => {
    opener = btn;
    img.src = btn.dataset.src;
    img.alt = btn.dataset.alt;
    img.width = Number(btn.dataset.w);
    img.height = Number(btn.dataset.h);
    dialog.querySelector('[data-lb-title]').textContent = btn.dataset.title;
    dialog.querySelector('[data-lb-meta]').textContent = btn.dataset.meta;
    dialog.querySelector('[data-lb-summary]').textContent = btn.dataset.summary;
    const list = visible();
    dialog.querySelector('[data-lb-count]').textContent = `${list.indexOf(btn) + 1} of ${list.length}`;
  };
  const step = (dir) => {
    const list = visible();
    const i = list.indexOf(opener);
    show(list[(i + dir + list.length) % list.length]);
  };
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lightbox]');
    if (!btn) return;
    show(btn);
    dialog.showModal();
    lenis?.stop();
  });
  dialog.querySelector('[data-lb-prev]').addEventListener('click', () => step(-1));
  dialog.querySelector('[data-lb-next]').addEventListener('click', () => step(1));
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    lenis?.start();
    opener?.focus();
  });
}

// ---------- quote form ----------
const form = document.querySelector('[data-quote-form]');
if (form) {
  const catalogEl = document.getElementById('catalog');
  const catalog = catalogEl ? JSON.parse(catalogEl.textContent) : null;
  const LABELS = { name: 'Name', email: 'Email', phone: 'Phone', projectType: 'Project type', dimensions: 'Sizes', budget: 'Budget', timeline: 'Timeline', location: 'Project location', message: 'Project details' };
  const options = {
    projectTypes: [...form.querySelectorAll('input[name="projectType"]')].map((i) => i.value),
    budgets: [...form.querySelectorAll('#budget option')].map((o) => o.value).filter(Boolean),
    timelines: [...form.querySelectorAll('#timeline option')].map((o) => o.value).filter(Boolean),
    catalog,
  };
  const summary = document.querySelector('[data-error-summary]');
  const demoResult = form.querySelector('[data-demo-result]');
  const params = new URL(location.href).searchParams;

  // Static site: fill in the design from ?design= (the Node server renders this itself).
  const designField = form.querySelector('input[name="design"]');
  const card = document.querySelector('[data-design-card]');
  const design = catalog && !designField.value ? parseDesign(params.get('design') || '', catalog) : null;
  if (design) {
    designField.value = params.get('design');
    const radio = form.querySelector('input[name="projectType"][value="Dining table"]');
    if (radio && !form.querySelector('input[name="projectType"]:checked')) radio.checked = true;
    const dims = form.querySelector('#dimensions');
    if (!dims.value) dims.value = `${design.length} x ${design.width} cm, seats ${seatsFor(design.length, design.width, catalog)}`;
    const msg = form.querySelector('#message');
    if (!msg.value) msg.value = `${describe(design, catalog)}\n\n`;
    if (card) {
      const q = quote(design, catalog);
      const sp = catalog.species.find((s) => s.id === design.species);
      card.querySelector('[data-dc-title]').textContent = `${sp.name} dining table, ${design.length} × ${design.width} cm`;
      card.querySelector('[data-dc-text]').textContent = describe(design, catalog);
      card.querySelector('[data-dc-price]').textContent = `${money(q.low)} to ${money(q.high)}`;
      card.querySelector('[data-dc-chip]').style.backgroundImage = `url('${document.body.dataset.texBase}swatch-${design.species}.webp')`;
      card.querySelector('[data-dc-edit]').href = `${document.body.dataset.homeUrl}?design=${encodeURIComponent(designField.value)}#build`;
      card.hidden = false;
    }
  }
  card?.querySelector('[data-dc-remove]')?.addEventListener('click', () => {
    designField.value = '';
    card.hidden = true;
  });

  // ?service= preselects a project type on the static site
  const service = params.get('service');
  const map = { 'dining-tables': 'Dining table', furniture: 'Other furniture', kitchens: 'Kitchen or cabinetry', 'built-ins': 'Built-ins' };
  if (service && map[service] && !form.querySelector('input[name="projectType"]:checked')) {
    const radio = form.querySelector(`input[name="projectType"][value="${map[service]}"]`);
    if (radio) radio.checked = true;
  }

  const clearErrors = () => {
    form.querySelectorAll('.field-error').forEach((el) => el.remove());
    form.querySelectorAll('.has-error').forEach((el) => el.classList.remove('has-error'));
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  };

  const showErrors = (errors) => {
    const keys = FIELD_ORDER.filter((k) => errors[k]);
    for (const k of keys) {
      const input = form.querySelector(`#${k}`);
      const field = input.closest('.field');
      field.classList.add('has-error');
      const p = document.createElement('p');
      p.className = 'field-error';
      p.id = `${k}-error`;
      p.textContent = errors[k];
      (field.querySelector('.choice-grid') || input).before(p);
      if (k !== 'projectType') input.setAttribute('aria-invalid', 'true');
      const owner = k === 'projectType' ? field : input;
      const ids = new Set((owner.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      ids.add(p.id);
      owner.setAttribute('aria-describedby', [...ids].join(' '));
    }
    summary.innerHTML = '';
    const h = document.createElement('h2');
    h.textContent = keys.length === 1 ? 'Please fix this to send your request' : `Please fix these ${keys.length} to send your request`;
    const ul = document.createElement('ul');
    for (const k of keys) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `#${k}`;
      a.textContent = `${LABELS[k]}: ${errors[k]}`;
      li.append(a);
      ul.append(li);
    }
    summary.append(h, ul);
    summary.hidden = false;
    if (lenis) lenis.scrollTo(summary, { offset: -100, immediate: true });
    else summary.scrollIntoView({ block: 'start' });
    summary.focus({ preventScroll: true });
  };

  summary.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const target = form.querySelector(a.getAttribute('href'));
    if (target) {
      e.preventDefault();
      target.focus();
      target.scrollIntoView({ block: 'center' });
    }
  });

  form.addEventListener('submit', (e) => {
    clearErrors();
    const data = Object.fromEntries(new FormData(form));
    const { errors, ok } = validateQuote(data, options);
    if (!ok) {
      e.preventDefault();
      showErrors(errors);
      return;
    }
    summary.hidden = true;
    if (form.hasAttribute('data-demo')) {
      e.preventDefault();
      demoResult.textContent = 'Demo: nothing was sent. On the live site this request, with your 3D design, is emailed to the shop and you see a thank-you page.';
      demoResult.hidden = false;
      demoResult.focus();
    }
  });
}
