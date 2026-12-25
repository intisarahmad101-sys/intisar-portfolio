// Shared behavior for every page: smooth scroll, header, menu, scroll-linked motion,
// the portfolio filter and lightbox, and the quote form (same rules as the server).
import { validateQuote, FIELD_ORDER } from './validate.js';

const root = document.documentElement;
root.classList.add('js');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// ---------- demo bar offset ----------
const bar = $('.demo-bar');
const setTb = () => root.style.setProperty('--tb', `${bar ? bar.offsetHeight : 0}px`);
setTb();
addEventListener('resize', setTb);

// ---------- smooth scroll (one scroll owner: Lenis) ----------
let lenis = null;
if (!reduce && window.Lenis) {
  lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true });
  const raf = (t) => {
    lenis.raf(t);
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
}
window.siteLenis = lenis;
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href*="#"]');
  if (!a || a.origin !== location.origin || a.pathname !== location.pathname || a.hash.length < 2) return;
  const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
  if (!target) return;
  e.preventDefault();
  const offset = -($('[data-header]')?.offsetHeight || 0);
  if (lenis) lenis.scrollTo(target, { offset, duration: 1.4 });
  else target.scrollIntoView();
  history.replaceState(null, '', a.hash);
});

// ---------- header ----------
const header = $('[data-header]');
const firstSection = $('main > section');
const startsOver = header?.classList.contains('is-over');
let prevY = scrollY;
function headerTick() {
  if (!header) return;
  const y = scrollY;
  const solid = startsOver && firstSection ? firstSection.getBoundingClientRect().bottom < header.offsetHeight + 8 : y > 8;
  header.classList.toggle('is-solid', solid);
  // Hide while reading down, show again on any scroll up.
  const down = y > prevY + 2, up = y < prevY - 2;
  if (down && y > 240 && !document.body.classList.contains('menu-open') && !header.contains(document.activeElement)) header.classList.add('is-hidden');
  else if (up || y < 240) header.classList.remove('is-hidden');
  prevY = y;
}

// ---------- mobile menu ----------
const menuBtn = $('[data-menu-btn]');
const panel = $('[data-menu-panel]');
if (menuBtn && panel) {
  const setOpen = (open) => {
    menuBtn.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    document.body.classList.toggle('menu-open', open);
    $('.menu-label', menuBtn).textContent = open ? 'Close' : 'Menu';
    if (open) {
      lenis?.stop();
      $('a', panel)?.focus();
    } else lenis?.start();
  };
  menuBtn.addEventListener('click', () => setOpen(menuBtn.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      setOpen(false);
      menuBtn.focus();
    }
    if (e.key === 'Tab' && !panel.hidden) {
      const items = [menuBtn, ...$$('a', panel)];
      const i = items.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); items.at(-1).focus(); }
      else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
    }
  });
}

// ---------- reveal on scroll (sparingly) ----------
const io = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (en.isIntersecting) {
      en.target.classList.add('in');
      io.unobserve(en.target);
    }
  }
}, { rootMargin: '0px 0px -8% 0px' });
$$('.reveal').forEach((el) => io.observe(el));

// chalk lines snap when they come into view
const snapIo = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (en.isIntersecting) {
      en.target.classList.add('is-snapped');
      snapIo.unobserve(en.target);
    }
  }
}, { threshold: 0.6 });
$$('[data-snap]').forEach((el) => snapIo.observe(el));

// ---------- scroll-linked effects, one loop ----------
const effects = [];
const vh = () => innerHeight;

// statement: words light up as the paragraph passes
const words = $('[data-words]');
if (words && !reduce) {
  const spans = $$('.w', words);
  // Only dims while the paragraph is on screen, so it is never left faded.
  effects.push(() => {
    const r = words.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh()) {
      spans.forEach((s) => { s.style.opacity = ''; });
      return;
    }
    const p = clamp((vh() * 0.82 - r.top) / (r.height + vh() * 0.25));
    const k = p * spans.length;
    spans.forEach((s, i) => { s.style.opacity = String(0.18 + 0.82 * clamp(k - i)); });
  });
}

// pinned horizontal strip of projects
const strip = $('[data-hscroll]');
if (strip && !reduce) {
  const track = $('[data-track]', strip);
  const wide = matchMedia('(min-width: 761px)');
  let travel = 0;
  const measure = () => {
    travel = wide.matches ? Math.max(0, track.scrollWidth - innerWidth) : 0;
    strip.style.setProperty('--travel', `${travel}px`);
  };
  measure();
  addEventListener('resize', measure);
  addEventListener('load', measure);
  effects.push(() => {
    if (!travel) return;
    const r = strip.getBoundingClientRect();
    const p = clamp(-r.top / (strip.offsetHeight - vh()));
    track.style.transform = `translate3d(${(-p * travel).toFixed(1)}px,0,0)`;
  });
}

// process timeline fills as you read
const timeline = $('[data-timeline]');
if (timeline) {
  const fill = $('[data-timeline-fill]', timeline);
  const steps = $$('.step', timeline);
  effects.push(() => {
    const r = timeline.getBoundingClientRect();
    if (r.bottom < -200 || r.top > vh() + 200) return;
    fill.style.setProperty('--fill', clamp((vh() * 0.6 - r.top) / r.height).toFixed(3));
    steps.forEach((s) => s.classList.toggle('is-past', s.getBoundingClientRect().top < vh() * 0.6));
  });
}

// gentle parallax on a few photos
if (!reduce) {
  for (const el of $$('[data-parallax]')) {
    const speed = Number(el.dataset.parallax) || 0.05;
    effects.push(() => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh() + 200) return;
      const p = (r.top + r.height / 2 - vh() / 2) / vh();
      el.style.transform = `translate3d(0,${(-p * speed * vh()).toFixed(1)}px,0)`;
    });
  }
  const zoom = $('[data-zoom]');
  if (zoom) {
    effects.push(() => {
      const r = zoom.parentElement.getBoundingClientRect();
      const p = clamp(-r.top / r.height);
      zoom.style.transform = `translate3d(0,${(p * 18).toFixed(2)}%,0) scale(${(1.12 - p * 0.06).toFixed(4)})`;
    });
  }
}

let lastY = -1, lastW = 0;
function loop() {
  if (scrollY !== lastY || innerWidth !== lastW) {
    lastY = scrollY;
    lastW = innerWidth;
    headerTick();
    for (const f of effects) f();
  }
  requestAnimationFrame(loop);
}
loop();

// ---------- service rows: photo follows the cursor ----------
const list = $('[data-hover-list]');
const preview = $('[data-hover-preview]');
if (list && preview && finePointer && !reduce) {
  const img = $('img', preview);
  const host = preview.parentElement;
  const s = { x: 0, y: 0, tx: 0, ty: 0, on: false, running: false };
  const tick = () => {
    s.x += (s.tx - s.x) * 0.14;
    s.y += (s.ty - s.y) * 0.14;
    const rot = clamp((s.tx - s.x) * 0.04, -8, 8);
    preview.style.transform = `translate3d(${s.x - 160}px,${s.y - 120}px,0) rotate(${rot.toFixed(2)}deg)`;
    if (s.on || Math.abs(s.tx - s.x) > 0.5) requestAnimationFrame(tick);
    else s.running = false;
  };
  const move = (e) => {
    const r = host.getBoundingClientRect();
    s.tx = e.clientX - r.left;
    s.ty = e.clientY - r.top;
  };
  for (const row of $$('.svc-row', list)) {
    row.addEventListener('pointerenter', (e) => {
      img.src = row.dataset.hoverSrc;
      move(e);
      if (!s.on && !s.running) { s.x = s.tx; s.y = s.ty; }
      s.on = true;
      preview.classList.add('is-on');
      if (!s.running) { s.running = true; requestAnimationFrame(tick); }
    });
    row.addEventListener('pointermove', move);
    row.addEventListener('pointerleave', () => {
      s.on = false;
      preview.classList.remove('is-on');
    });
  }
}

// ---------- portfolio: filter ----------
const filters = $('[data-filters]');
const gallery = $('[data-gallery]');
if (filters && gallery) {
  const status = $('[data-filter-status]');
  const items = $$('.g-item', gallery);
  const apply = (cat, announce = true) => {
    let shown = 0;
    for (const item of items) {
      const show = cat === 'all' || item.dataset.category === cat;
      if (show && item.hidden && !reduce) {
        item.classList.add('is-entering');
        requestAnimationFrame(() => requestAnimationFrame(() => item.classList.remove('is-entering')));
      }
      item.hidden = !show;
      if (show) shown++;
    }
    for (const b of $$('[data-filter]', filters)) b.setAttribute('aria-pressed', String(b.dataset.filter === cat));
    if (announce && status) status.textContent = `Showing ${shown} project${shown === 1 ? '' : 's'}.`;
  };
  filters.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    apply(btn.dataset.filter);
    const url = new URL(location.href);
    if (btn.dataset.filter === 'all') url.searchParams.delete('category');
    else url.searchParams.set('category', btn.dataset.filter);
    url.searchParams.delete('project');
    history.replaceState(null, '', url);
  });
  const initial = new URL(location.href).searchParams.get('category');
  if (initial && $(`[data-filter="${CSS.escape(initial)}"]`, filters)) apply(initial, false);
}

// ---------- portfolio: lightbox ----------
const dialog = $('[data-lightbox-dialog]');
if (dialog && typeof dialog.showModal === 'function') {
  const data = JSON.parse($('#projects-data').textContent);
  const img = $('[data-lb-img]', dialog);
  const quote = $('[data-lb-quote]', dialog);
  const quoteBase = quote.getAttribute('href');
  let index = 0;
  let opener = null;
  const visible = () => $$('.g-item', gallery).filter((li) => !li.hidden).map((li) => Number($('[data-lightbox]', li).dataset.lightbox));
  const show = (i, swap = false) => {
    index = i;
    const p = data[i];
    const list = visible();
    const set = () => {
      img.src = p.src;
      img.alt = p.alt;
      img.classList.remove('is-swapping');
    };
    if (swap && !reduce) {
      img.classList.add('is-swapping');
      setTimeout(set, 180);
    } else set();
    $('[data-lb-title]', dialog).textContent = p.title;
    $('[data-lb-summary]', dialog).textContent = p.summary;
    $('[data-lb-wood]', dialog).textContent = p.wood;
    $('[data-lb-finish]', dialog).textContent = p.finish;
    $('[data-lb-place]', dialog).textContent = p.place;
    $('[data-lb-time]', dialog).textContent = p.time;
    const story = $('[data-lb-story]', dialog);
    story.replaceChildren(...p.story.map((t) => Object.assign(document.createElement('p'), { textContent: t })));
    $('.lb-info', dialog).scrollTop = 0;
    $('[data-lb-count]', dialog).textContent = `${p.categoryName} · ${list.indexOf(i) + 1} of ${list.length}`;
    quote.href = `${quoteBase}?service=${encodeURIComponent(p.service)}`;
    const url = new URL(location.href);
    url.searchParams.set('project', p.slug);
    history.replaceState(null, '', url);
  };
  const step = (d) => {
    const list = visible();
    const k = list.indexOf(index);
    show(list[(k + d + list.length) % list.length], true);
  };
  const open = (i, from) => {
    opener = from || null;
    show(i);
    dialog.showModal();
    lenis?.stop();
  };
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lightbox]');
    if (btn) open(Number(btn.dataset.lightbox), btn);
  });
  $('[data-lb-prev]', dialog).addEventListener('click', () => step(-1));
  $('[data-lb-next]', dialog).addEventListener('click', () => step(1));
  $('[data-lb-close]', dialog).addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.classList.contains('lb-figure')) dialog.close(); });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
  });
  let x0 = null;
  dialog.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  dialog.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
    x0 = null;
  });
  dialog.addEventListener('close', () => {
    lenis?.start();
    const url = new URL(location.href);
    url.searchParams.delete('project');
    history.replaceState(null, '', url);
    opener?.focus();
  });
  const wanted = new URL(location.href).searchParams.get('project');
  const wi = data.findIndex((p) => p.slug === wanted);
  if (wi > -1) open(wi, $(`[data-lightbox="${wi}"]`));
}

// ---------- quote form ----------
const form = $('[data-quote-form]');
if (form) {
  const LABELS = { name: 'Name', email: 'Email', phone: 'Phone', projectType: 'Project type', rooms: 'Rooms', budget: 'Budget', timeline: 'Timeline', location: 'Project location', message: 'Project details', photos: 'Photos' };
  const options = {
    projectTypes: $$('input[name="projectType"]', form).map((i) => i.value),
    rooms: $$('input[name="rooms"]', form).map((i) => i.value),
    budgets: $$('input[name="budget"]', form).map((i) => i.value),
    timelines: $$('#timeline option', form).map((o) => o.value).filter(Boolean),
  };
  const summary = $('[data-error-summary]');
  const demoResult = $('[data-demo-result]', form);

  // Preselect the project type from ?service= (static demo; the server does this itself).
  const service = new URL(location.href).searchParams.get('service');
  const map = { kitchens: 0, 'built-ins': 1, stairs: 2, furniture: 3 };
  if (service in map && !$('input[name="projectType"]:checked', form)) {
    const radio = $$('input[name="projectType"]', form)[map[service]];
    if (radio) radio.checked = true;
  }

  // Photos: preview, remove, and the same limits as the server.
  const input = $('#photos', form);
  const thumbs = $('[data-thumbs]', form);
  const drop = $('[data-drop]', form);
  const maxFiles = Number(input.dataset.maxFiles);
  const maxBytes = Number(input.dataset.maxBytes);
  let files = [];
  let photoError = '';
  const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
  const syncInput = () => {
    if (typeof DataTransfer === 'undefined') return;
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    input.files = dt.files;
  };
  const render = () => {
    thumbs.querySelectorAll('img').forEach((im) => URL.revokeObjectURL(im.src));
    thumbs.innerHTML = '';
    files.forEach((f, i) => {
      const li = document.createElement('li');
      const im = document.createElement('img');
      im.alt = `Preview of ${f.name}`;
      im.src = URL.createObjectURL(f);
      const cap = document.createElement('small');
      cap.textContent = `${f.name} · ${kb(f.size)}`;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.setAttribute('aria-label', `Remove ${f.name}`);
      rm.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-close"/></svg>';
      rm.addEventListener('click', () => {
        files.splice(i, 1);
        photoError = '';
        syncInput();
        render();
        input.focus();
      });
      li.append(im, rm, cap);
      thumbs.append(li);
    });
  };
  const addFiles = (list) => {
    photoError = '';
    for (const f of list) {
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(f.type)) { photoError = `"${f.name}" is not a photo we can open. Use JPG, PNG, WebP or HEIC images.`; continue; }
      if (f.size > maxBytes) { photoError = `"${f.name}" is larger than 8 MB. Choose a smaller photo, or take a screenshot of it and attach that.`; continue; }
      if (files.length >= maxFiles) { photoError = `Attach up to ${maxFiles} photos. Remove one to add another.`; break; }
      if (!files.some((g) => g.name === f.name && g.size === f.size)) files.push(f);
    }
    syncInput();
    render();
    const field = input.closest('.field');
    $$('.field-error[data-client]', field).forEach((el) => el.remove());
    if (photoError) showFieldError('photos', photoError);
  };
  input.addEventListener('change', () => addFiles([...input.files].filter((f) => !files.includes(f))));
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('is-over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); });
  // When the browser replaces input.files on a new pick, keep earlier picks.
  input.addEventListener('click', () => { input.value = ''; });

  const clearErrors = () => {
    $$('.field-error', form).forEach((el) => el.remove());
    $$('.has-error', form).forEach((el) => el.classList.remove('has-error'));
    $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
  };
  function showFieldError(k, msg) {
    const el = $(`#${k}`, form);
    const field = el.closest('.field');
    field.classList.add('has-error');
    const p = document.createElement('p');
    p.className = 'field-error';
    p.id = `${k}-error`;
    p.dataset.client = '';
    p.textContent = msg;
    const anchor = $('.chips', field) || $('.drop', field) || el;
    anchor.before(p);
    const radios = k === 'projectType' || k === 'budget' || k === 'rooms';
    if (!radios) el.setAttribute('aria-invalid', 'true');
    const owner = radios ? field : el;
    const ids = new Set((owner.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
    ids.add(p.id);
    owner.setAttribute('aria-describedby', [...ids].join(' '));
  }
  const showErrors = (errors) => {
    const keys = FIELD_ORDER.filter((k) => errors[k]);
    keys.forEach((k) => showFieldError(k, errors[k]));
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
    const y = summary.getBoundingClientRect().top + scrollY - 110;
    if (lenis) lenis.scrollTo(y, { immediate: true });
    else scrollTo(0, y);
    summary.focus({ preventScroll: true });
  };
  summary.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const target = $(a.getAttribute('href'), form);
    if (target) {
      e.preventDefault();
      e.stopPropagation();
      target.focus({ preventScroll: true });
      const y = target.getBoundingClientRect().top + scrollY - innerHeight / 3;
      if (lenis) lenis.scrollTo(y); else scrollTo(0, y);
    }
  });

  input.addEventListener('cancel', syncInput);

  form.addEventListener('submit', (e) => {
    syncInput();
    clearErrors();
    const fd = new FormData(form);
    fd.delete('photos');
    const raw = Object.fromEntries(fd);
    raw.rooms = fd.getAll('rooms');
    const { errors, ok } = validateQuote(raw, options);
    if (photoError) errors.photos = photoError;
    if (!ok || photoError) {
      e.preventDefault();
      showErrors(errors);
      return;
    }
    summary.hidden = true;
    if (form.hasAttribute('data-demo')) {
      e.preventDefault();
      const n = files.length;
      demoResult.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = 'Demo: nothing was sent.';
      const p = document.createElement('span');
      p.textContent = `Your request looks complete${n ? ` with ${n} photo${n === 1 ? '' : 's'}` : ''}. On the live site it is emailed to the shop and you see a thank-you page.`;
      demoResult.append(strong, p);
      demoResult.hidden = false;
      demoResult.focus({ preventScroll: true });
      demoResult.scrollIntoView({ block: 'center' });
    }
  });
}
