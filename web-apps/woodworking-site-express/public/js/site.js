import { validateQuote, FIELD_ORDER } from './validate.js';

document.documentElement.classList.add('js');

// Mobile menu
const menuBtn = document.querySelector('[data-menu-btn]');
const nav = document.querySelector('[data-nav]');
if (menuBtn && nav) {
  const setOpen = (open) => {
    menuBtn.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  };
  menuBtn.addEventListener('click', () => setOpen(menuBtn.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      setOpen(false);
      menuBtn.focus();
    }
  });
}

// Gallery filter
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
    if (announce && status) status.textContent = `Showing ${shown} project${shown === 1 ? '' : 's'}.`;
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

// Project lightbox
const dialog = document.querySelector('[data-lightbox-dialog]');
if (dialog && typeof dialog.showModal === 'function') {
  const img = dialog.querySelector('[data-lb-img]');
  let opener = null;
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lightbox]');
    if (!btn) return;
    opener = btn;
    img.src = btn.dataset.src;
    img.alt = btn.dataset.alt;
    dialog.querySelector('[data-lb-title]').textContent = btn.dataset.title;
    dialog.querySelector('[data-lb-meta]').textContent = btn.dataset.meta;
    dialog.querySelector('[data-lb-summary]').textContent = btn.dataset.summary;
    dialog.showModal();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => opener?.focus());
}

// Quote form: same rules as the server, shown instantly. On the static demo nothing is sent.
const form = document.querySelector('[data-quote-form]');
if (form) {
  const LABELS = { name: 'Name', email: 'Email', phone: 'Phone', projectType: 'Project type', budget: 'Budget', timeline: 'Timeline', location: 'Project location', message: 'Project details' };
  const options = {
    projectTypes: [...form.querySelectorAll('input[name="projectType"]')].map((i) => i.value),
    budgets: [...form.querySelectorAll('#budget option')].map((o) => o.value).filter(Boolean),
    timelines: [...form.querySelectorAll('#timeline option')].map((o) => o.value).filter(Boolean),
  };
  const summary = document.querySelector('[data-error-summary]');
  const demoResult = form.querySelector('[data-demo-result]');

  // Preselect a project type from ?service= (static demo; the server does this itself).
  const service = new URL(location.href).searchParams.get('service');
  const map = { kitchens: 'Kitchen', furniture: 'Furniture', 'built-ins': 'Built-ins', doors: 'Doors' };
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
      p.dataset.client = '';
      p.textContent = errors[k];
      const anchor = field.querySelector('.choice-grid') || input;
      anchor.before(p);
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
    summary.scrollIntoView({ block: 'start' });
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
      demoResult.textContent = 'Demo: nothing was sent. On the live site this request is emailed to the shop and you see a thank-you page.';
      demoResult.hidden = false;
      demoResult.focus?.();
    }
  });
}
