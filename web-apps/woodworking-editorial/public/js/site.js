import { validateQuote, FIELD_ORDER, FIELD_STEP } from './validate.js';

const root = document.documentElement;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduce = root.classList.contains('reduce');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const hasGsap = !!(window.gsap && window.ScrollTrigger);

/* ---------- Smooth scroll: Lenis owns the scroll, GSAP's ticker drives it ---------- */
let lenis = null;
if (hasGsap) gsap.registerPlugin(ScrollTrigger);
if (!reduce && window.Lenis) {
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1 });
  if (hasGsap) {
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  } else {
    const loop = (t) => {
      lenis.raf(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  // In-page links go through Lenis too.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href*="#"]');
    if (!a || a.origin !== location.origin || a.pathname !== location.pathname || !a.hash) return;
    const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(target, { offset: -80 });
    history.pushState(null, '', a.hash);
  });
}

/* ---------- Header ---------- */
const header = $('[data-header]');
const onScrollHeader = () => header?.classList.toggle('is-scrolled', scrollY > 8);
addEventListener('scroll', onScrollHeader, { passive: true });
onScrollHeader();

const menuBtn = $('[data-menu-btn]');
const nav = $('[data-nav]');
if (menuBtn && nav) {
  const setOpen = (open) => {
    menuBtn.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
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
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a')) setOpen(false);
  });
}

/* ---------- Draw-on-view and reveals ---------- */
for (const host of $$('[data-draw]')) {
  $$('.dw-line, .dw-dim, .dw-floor', host).forEach((p, i) => p.style.setProperty('--i', String(Math.min(i, 40))));
}
for (const h of $$('main .h2')) h.classList.add('reveal');
for (const f of $$('.img-frame, .hero-img-wrap')) f.classList.add('img-reveal');
const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add(e.target.hasAttribute('data-draw') ? 'is-drawn' : 'is-in');
      io.unobserve(e.target);
    }
  },
  { rootMargin: '0px 0px -12% 0px' },
);
$$('[data-draw], .reveal, .img-reveal').forEach((el) => io.observe(el));

/* ---------- Home intro: the logo draws itself and its palette blooms into the page ---------- */
const intro = $('[data-intro]');
const heroTitle = $('[data-rise]');
function heroIn() {
  heroTitle?.classList.add('is-in');
}
if (intro && root.classList.contains('intro-on')) {
  try {
    sessionStorage.setItem('intro-seen', '1');
  } catch {
    /* ignore */
  }
  lenis?.stop();
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    root.classList.add('intro-out');
    heroIn();
    setTimeout(() => {
      root.classList.remove('intro-on', 'intro-out');
      intro.remove();
      lenis?.start();
      if (hasGsap) ScrollTrigger.refresh();
    }, 520);
    removeEventListener('wheel', finish);
    removeEventListener('touchstart', finish);
    removeEventListener('keydown', finish);
  };
  const timer = setTimeout(finish, 3250);
  $('[data-intro-skip]', intro).addEventListener('click', finish);
  addEventListener('wheel', finish, { passive: true });
  addEventListener('touchstart', finish, { passive: true });
  addEventListener('keydown', finish);
} else {
  intro?.remove();
  heroIn();
}

/* ---------- Brand preview: re-theme the whole site around a sample logo ---------- */
const samplesEl = document.getElementById('brand-samples');
const samples = samplesEl ? JSON.parse(samplesEl.textContent) : [];
const pill = $('[data-bp-pill]');
const defaultName = document.body.dataset.defaultName;

function currentSampleId() {
  return root.dataset.sample || samples[0]?.id;
}

function syncPreviewUi(id, announce) {
  const s = samples.find((x) => x.id === id);
  if (!s) return;
  const isDefault = id === samples[0].id;
  $$('.bp-chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sample === id)));
  const chipSvg = $(`.bp-chip[data-sample="${id}"] .bp-mark svg`);
  if (chipSvg) {
    $$('[data-brand-mark]').forEach((m) => {
      if (!announce && isDefault) return;
      m.innerHTML = chipSvg.outerHTML;
      if (announce) {
        m.classList.remove('redraw');
        void m.offsetWidth;
        m.classList.add('redraw');
      }
    });
  }
  $$('[data-brand-name]').forEach((n) => (n.textContent = isDefault ? defaultName : s.name));
  $$('[data-swatch-hex]').forEach((c) => (c.textContent = s.tokens[c.dataset.swatchHex]));
  $$('[data-swatch-name]').forEach((c) => (c.textContent = s.colorNames[c.dataset.swatchName] || c.textContent));
  if (pill) {
    pill.hidden = isDefault;
    $('[data-bp-pill-name]', pill).textContent = s.name;
  }
  if (announce) $$('[data-bp-status]').forEach((el) => (el.textContent = isDefault ? 'Back to the shop’s own logo and colors.' : `Now showing the site with the ${s.name} sample logo and colors.`));
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = s.tokens['--surface'];
  document.dispatchEvent(new CustomEvent('brandchange', { detail: s }));
}

function applySample(id, origin) {
  const s = samples.find((x) => x.id === id);
  if (!s || id === currentSampleId()) return;
  const isDefault = id === samples[0].id;
  const run = () => {
    for (const [k, v] of Object.entries(s.tokens)) {
      if (!k.startsWith('--') || k.startsWith('--font')) continue;
      if (isDefault) root.style.removeProperty(k);
      else root.style.setProperty(k, v);
    }
    root.style.colorScheme = isDefault ? '' : s.tokens['--scheme'];
    if (isDefault) delete root.dataset.sample;
    else root.dataset.sample = id;
    try {
      if (isDefault) sessionStorage.removeItem('brand-sample');
      else sessionStorage.setItem('brand-sample', id);
    } catch {
      /* ignore */
    }
    syncPreviewUi(id, true);
  };
  if (document.startViewTransition && !reduce) {
    const r = origin?.getBoundingClientRect();
    const x = r ? r.left + r.width / 2 : innerWidth / 2;
    const y = r ? r.top + r.height / 2 : innerHeight / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = document.startViewTransition(run);
    vt.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 950, easing: 'cubic-bezier(.65,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => {});
  } else if (!reduce) {
    root.classList.add('theming');
    run();
    setTimeout(() => root.classList.remove('theming'), 700);
  } else {
    run();
  }
}

if (samples.length) {
  syncPreviewUi(currentSampleId(), false);
  document.addEventListener('click', (e) => {
    const chip = e.target.closest('.bp-chip');
    if (chip) return applySample(chip.dataset.sample, chip);
    const reset = e.target.closest('[data-bp-reset]');
    if (reset) applySample(samples[0].id, reset);
  });
}

/* ---------- The making: depth-3D photo story pinned while you scroll ---------- */
const making = $('[data-making]');
if (making && !reduce) {
  const canvas = $('[data-making-canvas]', making);
  const test = document.createElement('canvas');
  const webgl = !!(test.getContext('webgl') || test.getContext('experimental-webgl'));
  if (webgl && canvas) {
    root.classList.add('making-live');
    const chapters = $$('[data-chapter]', making);
    const indexEl = $('[data-making-index]', making);
    const bar = $('[data-making-bar]', making);
    const base = $('.making-poster', making).getAttribute('src').replace(/[^/]+$/, '');
    const size = innerWidth < 900 ? 800 : 1440;
    const items = chapters.map((c) => ({ src: `${base}${c.dataset.img}-${size}.webp`, depth: `${base}depth/${c.dataset.img}.webp` }));
    let stage = null;
    let progress = 0;
    let active = 0;

    const progressOf = () => {
      const r = making.getBoundingClientRect();
      return Math.min(1, Math.max(0, -r.top / (making.offsetHeight - innerHeight)));
    };
    const setActive = (i) => {
      if (i === active) return;
      chapters[active].classList.remove('is-active');
      chapters[i].classList.add('is-active');
      active = i;
      indexEl.textContent = String(i + 1).padStart(2, '0');
    };
    const update = () => {
      progress = progressOf();
      bar.style.transform = `scaleX(${progress})`;
      if (stage) {
        stage.setProgress(progress);
        setActive(stage.chapterAt(progress).active);
      } else {
        setActive(Math.min(chapters.length - 1, Math.floor(progress * chapters.length)));
      }
    };
    if (hasGsap) ScrollTrigger.create({ trigger: making, start: 'top bottom', end: 'bottom top', onUpdate: update });
    else addEventListener('scroll', update, { passive: true });

    const accentRgb = () => {
      const hex = getComputedStyle(root).getPropertyValue('--accent').trim();
      const m = /^#?([0-9a-f]{6})$/i.exec(hex);
      return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : [147, 160, 91];
    };

    const boot = async () => {
      const { createDepthStage } = await import('./depth-stage.js');
      stage = createDepthStage(canvas, items, {
        strength: innerWidth < 900 ? 0.045 : 0.06,
        maxDpr: innerWidth < 900 ? 1.5 : 1.75,
        onReady: () => root.classList.add('stage-ready'),
      });
      if (!stage) {
        root.classList.remove('making-live');
        return;
      }
      stage.setAccent(accentRgb());
      stage.jump(progressOf());
      update();
      document.addEventListener('brandchange', () => stage.setAccent(accentRgb()));
      addEventListener('resize', () => stage.resize());
      new IntersectionObserver(([e]) => (e.isIntersecting ? stage.start() : stage.stop())).observe(making);
      if (finePointer) {
        making.addEventListener('pointermove', (e) => stage.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1));
        making.addEventListener('pointerleave', () => stage.setPointer(0, 0));
      }
    };
    // Create the WebGL scene shortly before the section scrolls into view.
    const near = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        near.disconnect();
        boot();
      },
      { rootMargin: '600px 0px' },
    );
    near.observe(making);
  }
}

/* ---------- Selected work: horizontal rail pinned on desktop ---------- */
const rail = $('[data-rail]');
if (rail && hasGsap && !reduce) {
  const track = $('[data-rail-track]', rail);
  const mm = gsap.matchMedia();
  mm.add('(min-width: 900px)', () => {
    rail.classList.add('is-pinned-rail');
    const distance = () => Math.max(0, track.scrollWidth - innerWidth);
    const setHeight = () => (rail.style.height = `${distance() + innerHeight * 1.1}px`);
    setHeight();
    const tween = gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: { trigger: rail, start: 'top top', end: 'bottom bottom', scrub: true, invalidateOnRefresh: true, onRefreshInit: setHeight },
    });
    return () => {
      tween.scrollTrigger?.kill();
      tween.kill();
      rail.classList.remove('is-pinned-rail');
      rail.style.height = '';
      gsap.set(track, { clearProps: 'transform' });
    };
  });
}

/* ---------- Hero photo drifts slower than the page ---------- */
const heroImg = $('[data-hero-img] img');
if (heroImg && hasGsap && !reduce) {
  gsap.fromTo(heroImg, { yPercent: 0, scale: 1.04 }, { yPercent: 8, scale: 1.12, ease: 'none', scrollTrigger: { trigger: heroImg.parentElement, start: 'top top', end: 'bottom top', scrub: true } });
}

/* ---------- Process: the pencil line draws as you scroll ---------- */
const processPath = $('[data-process-path]');
if (processPath && hasGsap && !reduce) {
  gsap.to(processPath, { strokeDashoffset: 0, ease: 'none', scrollTrigger: { trigger: '[data-process]', start: 'top 70%', end: 'bottom 70%', scrub: true } });
} else if (processPath) {
  processPath.style.strokeDashoffset = '0';
}

/* ---------- Services: a photo follows the pointer over each row ---------- */
const svcList = $('[data-svc-list]');
const svcFloat = $('[data-svc-float]');
if (svcList && svcFloat && finePointer && !reduce) {
  const img = $('img', svcFloat);
  let x = 0;
  let y = 0;
  let cx = 0;
  let cy = 0;
  let on = false;
  let raf = 0;
  const loop = () => {
    cx += (x - cx) * 0.14;
    cy += (y - cy) * 0.14;
    svcFloat.style.transform = `translate3d(${cx - 140}px, ${cy - 95}px, 0) scale(${on ? 1 : 0.85})`;
    if (on || Math.abs(x - cx) > 0.5) raf = requestAnimationFrame(loop);
  };
  svcList.addEventListener('pointermove', (e) => {
    x = e.clientX + 30;
    y = e.clientY;
    if (!raf) {
      cx = x;
      cy = y;
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  });
  for (const row of $$('.svc-row', svcList)) {
    row.addEventListener('pointerenter', () => {
      img.src = row.dataset.img;
      on = true;
      svcFloat.classList.add('is-on');
    });
  }
  svcList.addEventListener('pointerleave', () => {
    on = false;
    svcFloat.classList.remove('is-on');
  });
}

/* ---------- Work: filter by category ---------- */
const filters = $('[data-filters]');
const grid = $('[data-project-grid]');
if (filters && grid) {
  const status = $('[data-filter-status]');
  const apply = (cat, announce = true) => {
    let shown = 0;
    for (const item of grid.children) {
      const show = cat === 'all' || item.dataset.category === cat;
      item.hidden = !show;
      if (show) shown++;
    }
    grid.classList.toggle('is-filtered', cat !== 'all');
    for (const b of $$('[data-filter]', filters)) b.setAttribute('aria-pressed', String(b.dataset.filter === cat));
    if (announce && status) status.textContent = `Showing ${shown} project${shown === 1 ? '' : 's'}.`;
    $$('[data-draw]', grid).forEach((d) => d.classList.add('is-drawn'));
    if (hasGsap) ScrollTrigger.refresh();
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

/* ---------- Case study: photo lightbox ---------- */
const dialog = $('[data-lightbox-dialog]');
if (dialog && typeof dialog.showModal === 'function') {
  const img = $('[data-lb-img]', dialog);
  const cap = $('[data-lb-cap]', dialog);
  let opener = null;
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lightbox]');
    if (!btn) return;
    opener = btn;
    img.src = btn.dataset.src;
    img.alt = btn.dataset.caption;
    cap.textContent = btn.dataset.caption;
    dialog.showModal();
    lenis?.stop();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    lenis?.start();
    opener?.focus();
  });
}

/* ---------- Quote wizard: four steps, same rules as the server ---------- */
const form = $('[data-quote-form]');
if (form) {
  const LABELS = { projectType: 'Project type', size: 'Size', budget: 'Budget', timeline: 'Timeline', location: 'Project location', name: 'Name', email: 'Email', phone: 'Phone', message: 'Project details' };
  const GROUPS = ['projectType', 'size', 'budget', 'timeline'];
  const values = (name) => $$(`input[name="${name}"]`, form).map((i) => i.value);
  const options = { projectTypes: values('projectType'), sizes: values('size'), budgets: values('budget'), timelines: values('timeline') };
  const summary = $('[data-error-summary]');
  const demoResult = $('[data-demo-result]', form);
  const panels = $$('[data-step]', form);
  const progressBox = $('[data-wz-progress]', form);
  const stepBtns = $$('[data-goto]', form);
  const bar = $('[data-wz-bar]', form);
  const count = $('[data-wz-count]', form);
  const back = $('[data-wz-back]', form);
  const next = $('[data-wz-next]', form);
  const submit = $('[data-wz-submit]', form);
  const reviewBox = $('[data-wz-summary]', form);
  const stepNames = stepBtns.map((b) => $('.wz-l', b).textContent.trim());
  let step = 0;
  let reached = 0;

  // ?service= preselects the project type (the server does this too).
  const map = { kitchens: 'Kitchen', furniture: 'Furniture', 'built-ins': 'Built-ins', doors: 'Doors' };
  const service = new URL(location.href).searchParams.get('service');
  if (service && map[service] && !$('input[name="projectType"]:checked', form)) {
    const radio = $(`input[name="projectType"][value="${map[service]}"]`, form);
    if (radio) radio.checked = true;
  }

  const fieldBox = (k) => {
    const input = $(`#${k}`, form);
    if (k === 'projectType') return { box: input.closest('fieldset'), anchor: $('.type-grid', form), owner: input.closest('fieldset'), input };
    if (GROUPS.includes(k)) {
      const g = input.closest('.group');
      return { box: g, anchor: $('.chip-row', g), owner: g, input };
    }
    return { box: input.closest('.field'), anchor: input, owner: input, input };
  };

  const clearErrors = (keys = FIELD_ORDER) => {
    for (const k of keys) {
      const { box, owner, input } = fieldBox(k);
      $(`#${k}-error`, form)?.remove();
      box.classList.remove('has-error');
      if (!GROUPS.includes(k)) input.removeAttribute('aria-invalid');
      const ids = (owner.getAttribute('aria-describedby') || '').split(' ').filter((x) => x && x !== `${k}-error`);
      if (ids.length) owner.setAttribute('aria-describedby', ids.join(' '));
      else owner.removeAttribute('aria-describedby');
    }
  };

  const showFieldErrors = (errors) => {
    const keys = FIELD_ORDER.filter((k) => errors[k]);
    for (const k of keys) {
      const { box, anchor, owner, input } = fieldBox(k);
      box.classList.add('has-error');
      const p = document.createElement('p');
      p.className = 'field-error';
      p.id = `${k}-error`;
      p.textContent = errors[k];
      anchor.before(p);
      if (!GROUPS.includes(k)) input.setAttribute('aria-invalid', 'true');
      const ids = new Set((owner.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      ids.add(p.id);
      owner.setAttribute('aria-describedby', [...ids].join(' '));
    }
    return keys;
  };

  const showSummary = (errors) => {
    const keys = FIELD_ORDER.filter((k) => errors[k]);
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
  };

  const data = () => Object.fromEntries(new FormData(form));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const renderReview = () => {
    const d = data();
    const rows = [
      ['Project', d.projectType, 0],
      ['Size', d.size, 1],
      ['Budget', d.budget, 1],
      ['Timeline', d.timeline || 'Not given', 2],
      ['Location', d.location || 'Not given', 2],
    ];
    reviewBox.innerHTML = `<h3>Your project so far</h3><dl>${rows.map(([k, v, s]) => `<dt>${k}</dt><dd>${esc(v || '')}</dd><dd><button type="button" class="wz-edit" data-goto="${s}">Edit<span class="sr-only"> ${k.toLowerCase()}</span></button></dd>`).join('')}</dl>`;
    reviewBox.hidden = false;
  };

  const show = (n, { focus = true } = {}) => {
    step = n;
    reached = Math.max(reached, n);
    panels.forEach((p, i) => {
      p.hidden = i !== n;
      p.classList.toggle('is-entering', i === n && focus && !reduce);
    });
    stepBtns.forEach((b, i) => {
      b.disabled = i > reached || i === n;
      if (i === n) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    bar.style.transform = `scaleX(${(n + 1) / panels.length})`;
    count.textContent = `Step ${n + 1} of ${panels.length}: ${stepNames[n]}`;
    back.hidden = n === 0;
    next.hidden = n === panels.length - 1;
    submit.hidden = n !== panels.length - 1;
    if (n === panels.length - 1) renderReview();
    if (focus) {
      panels[n].setAttribute('tabindex', '-1');
      panels[n].focus({ preventScroll: true });
      const top = form.getBoundingClientRect().top + scrollY - 110;
      if (scrollY > top) (lenis ? lenis.scrollTo(top) : scrollTo({ top }));
    }
  };

  const stepErrors = (n) => {
    const { errors } = validateQuote(data(), options);
    return Object.fromEntries(Object.entries(errors).filter(([k]) => FIELD_STEP[k] === n));
  };

  const goNext = () => {
    const fields = FIELD_ORDER.filter((k) => FIELD_STEP[k] === step);
    clearErrors(fields);
    const errs = stepErrors(step);
    const keys = showFieldErrors(errs);
    if (keys.length) {
      $(`#${keys[0]}`, form).focus();
      return;
    }
    summary.hidden = true;
    show(step + 1);
  };

  // Turn the long form into a wizard.
  form.classList.add('is-wizard');
  progressBox.hidden = false;
  next.addEventListener('click', goNext);
  back.addEventListener('click', () => show(Math.max(0, step - 1)));
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-goto]');
    if (b && !b.disabled) show(Number(b.dataset.goto));
  });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input') && step < panels.length - 1) {
      e.preventDefault();
      goNext();
    }
  });
  form.addEventListener('change', (e) => {
    const k = e.target.name;
    if (k && $(`#${k}-error`, form)) clearErrors([k]);
  });

  summary.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const k = a.getAttribute('href').slice(1);
    e.preventDefault();
    show(FIELD_STEP[k] ?? 0, { focus: false });
    $(`#${k}`, form)?.focus();
  });

  form.addEventListener('submit', (e) => {
    clearErrors();
    const { errors, ok } = validateQuote(data(), options);
    if (!ok) {
      e.preventDefault();
      showFieldErrors(errors);
      showSummary(errors);
      const first = FIELD_ORDER.find((k) => errors[k]);
      show(FIELD_STEP[first], { focus: false });
      summary.focus();
      return;
    }
    summary.hidden = true;
    if (form.hasAttribute('data-demo')) {
      e.preventDefault();
      demoResult.textContent = 'Demo: nothing was sent. On the live site this request is emailed to the shop and you see a thank-you page.';
      demoResult.hidden = false;
      demoResult.focus();
    }
  });

  // Server sent errors back: open the first step that has one.
  const serverErr = $('.field-error', form);
  if (serverErr) {
    const k = serverErr.id.replace(/-error$/, '');
    for (let i = 0; i <= (FIELD_STEP[k] ?? 0); i++) reached = i;
    reached = panels.length - 1;
    show(FIELD_STEP[k] ?? 0, { focus: false });
    summary.focus();
  } else {
    show(0, { focus: false });
  }
}

if (hasGsap) addEventListener('load', () => ScrollTrigger.refresh());
