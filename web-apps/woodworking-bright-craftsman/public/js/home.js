// Home page: the crossfading hero, the sticky "recent work" list, the wood species strip,
// the before/after slider and the process line. GSAP is used for the opening headline only.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

// ---------- hero slideshow ----------
const hero = $('[data-hero]');
if (hero) {
  const slides = $$('[data-slide]', hero);
  const dots = $$('[data-dot]', hero);
  const data = JSON.parse($('#slides-data').textContent);
  const pauseBtn = $('[data-hero-pause]', hero);
  const SLIDE_MS = 7000;
  hero.style.setProperty('--slide-ms', `${SLIDE_MS}ms`);
  let index = 0;
  let timer = null;
  let paused = reduce;
  let startedAt = 0;
  let remaining = SLIDE_MS;

  // Load the other photos once the first one is on screen, so they are ready to fade in.
  // Their URLs are kept in data- attributes so they do not compete with the first photo.
  const warm = () => slides.slice(1).forEach((s) => {
    for (const el of $$('[data-srcset], [data-src]', s)) {
      if (el.dataset.srcset) el.srcset = el.dataset.srcset;
      if (el.dataset.src) el.src = el.dataset.src;
    }
  });
  if (document.readyState === 'complete') setTimeout(warm, 600);
  else addEventListener('load', () => setTimeout(warm, 600), { once: true });

  const setCaption = (i) => {
    const d = data[i];
    $('[data-hc-num]', hero).textContent = String(i + 1).padStart(2, '0');
    $('[data-hc-title]', hero).textContent = d.title;
    $('[data-hc-meta]', hero).textContent = d.meta;
    $('[data-hc-link]', hero).href = d.href;
  };
  const go = (i) => {
    if (i === index) return;
    const prev = slides[index];
    prev.classList.remove('is-active');
    prev.classList.add('is-leaving');
    setTimeout(() => prev.classList.remove('is-leaving'), 1900);
    index = (i + slides.length) % slides.length;
    slides[index].classList.add('is-active');
    dots.forEach((d, k) => (k === index ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current')));
    // restart the progress animation on the current dot
    const bar = $('span', dots[index]);
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = '';
    setCaption(index);
    schedule(SLIDE_MS);
  };
  function schedule(ms) {
    clearTimeout(timer);
    if (paused) return;
    remaining = ms;
    startedAt = performance.now();
    timer = setTimeout(() => go(index + 1), ms);
  }
  const setPaused = (p) => {
    paused = p;
    hero.classList.toggle('is-paused', p);
    pauseBtn.setAttribute('aria-pressed', String(p));
    $('use', pauseBtn).setAttribute('href', p ? '#i-play' : '#i-pause');
    $('.sr-only', pauseBtn).textContent = p ? 'Play slideshow' : 'Pause slideshow';
    if (p) {
      clearTimeout(timer);
      remaining = Math.max(400, remaining - (performance.now() - startedAt));
    } else schedule(remaining);
  };
  dots.forEach((d, k) => d.addEventListener('click', () => go(k)));
  pauseBtn.addEventListener('click', () => setPaused(!paused));
  if (reduce) {
    hero.classList.add('is-static');
    setPaused(true);
  } else schedule(SLIDE_MS);
  // Stop when the tab is hidden or the hero is scrolled away; resume where it left off.
  document.addEventListener('visibilitychange', () => {
    if (reduce || pauseBtn.getAttribute('aria-pressed') === 'true') return;
    if (document.hidden) { clearTimeout(timer); remaining = Math.max(400, remaining - (performance.now() - startedAt)); }
    else schedule(remaining);
  });

  // Scroll: photo drifts slower than the page, copy fades as it leaves.
  const media = $('[data-hero-media]', hero);
  const fades = $$('[data-hero-fade], [data-hero-h]', hero);
  if (!reduce) {
    let last = -1;
    const tick = () => {
      const y = scrollY;
      if (y !== last && y < innerHeight * 1.3) {
        last = y;
        const p = clamp(y / hero.offsetHeight);
        media.style.transform = `translate3d(0,${(p * 18).toFixed(2)}%,0)`;
        const o = String(1 - clamp((p - 0.05) / 0.45));
        fades.forEach((el) => { el.style.opacity = o; });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // Opening: the headline rises line by line (GSAP), then the rest fades in.
  const h1 = $('[data-hero-h]', hero);
  if (window.gsap && !reduce) {
    // Split into lines exactly as the browser wrapped them (text-wrap: balance included).
    const text = h1.textContent.trim().replace(/\s+/g, ' ');
    h1.textContent = text;
    h1.setAttribute('aria-label', text);
    const node = h1.firstChild;
    const range = document.createRange();
    const lines = [];
    for (const m of text.matchAll(/\S+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const top = range.getClientRects()[0]?.top ?? 0;
      const line = lines.at(-1);
      if (!line || Math.abs(line.top - top) > 4) lines.push({ top, words: [m[0]] });
      else line.words.push(m[0]);
    }
    h1.innerHTML = lines.map((l) => `<span class="line" aria-hidden="true"><span>${l.words.join(' ')}</span></span>`).join('');
    const gsap = window.gsap;
    gsap.set($$('[data-hero-fade]', hero), { opacity: 0, y: 18 });
    gsap.timeline({ defaults: { ease: 'expo.out' } })
      .from($$('.line > span', h1), { yPercent: 110, duration: 1.4, stagger: 0.09 }, 0.15)
      .to($$('[data-hero-fade]', hero), { opacity: 1, y: 0, duration: 1.1, stagger: 0.12, clearProps: 'transform' }, 0.7);
  }
}

// ---------- recent work: the list follows the photo in view ----------
const featured = $('[data-featured]');
if (featured) {
  const items = $$('[data-feat-item]', featured);
  const cards = $$('[data-feat]', featured);
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const i = Number(en.target.dataset.feat);
      items.forEach((it, k) => it.classList.toggle('is-current', k === i));
    }
  }, { rootMargin: '-45% 0px -45% 0px' });
  cards.forEach((c) => io.observe(c));
}

// ---------- wood species: hover or press to open ----------
const woods = $('[data-woods]');
if (woods) {
  const all = $$('[data-wood]', woods);
  const open = (w) => {
    all.forEach((x) => {
      x.classList.toggle('is-open', x === w);
      $('.wood-btn', x).setAttribute('aria-pressed', String(x === w));
    });
  };
  all.forEach((w) => {
    $('.wood-btn', w).addEventListener('click', () => open(w));
    if (finePointer) w.addEventListener('pointerenter', () => open(w));
  });
}

// ---------- before / after ----------
for (const ba of $$('[data-ba]')) {
  const range = $('[data-ba-range]', ba);
  const set = () => ba.style.setProperty('--pos', `${range.value}%`);
  range.addEventListener('input', set);
  set();
  // A short nudge when it first comes into view shows that it can be dragged.
  if (!reduce) {
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const anim = (t) => {
        const k = clamp((t - t0) / 1600);
        if (range.dataset.touched) return;
        range.value = String(Math.round(50 + Math.sin(k * Math.PI * 2) * 14 * (1 - k)));
        set();
        if (k < 1) requestAnimationFrame(anim);
      };
      requestAnimationFrame(anim);
    }, { threshold: 0.6 });
    io.observe(ba);
    range.addEventListener('pointerdown', () => { range.dataset.touched = '1'; }, { once: true });
    range.addEventListener('keydown', () => { range.dataset.touched = '1'; }, { once: true });
  }
}

// ---------- process line draws as you read ----------
const proc = $('[data-process]');
if (proc) {
  const line = $('[data-process-line]', proc);
  const img = $('.step-img', proc);
  const place = () => proc.style.setProperty('--step-img-h', `${img.offsetHeight + 12}px`);
  place();
  addEventListener('resize', place);
  addEventListener('load', place);
  let lastY = -1;
  const tick = () => {
    if (scrollY !== lastY) {
      lastY = scrollY;
      const r = proc.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0) line.style.setProperty('--p', clamp((innerHeight * 0.85 - r.top) / (r.height * 0.9)).toFixed(3));
    }
    requestAnimationFrame(tick);
  };
  if (reduce) line.style.setProperty('--p', '1');
  else requestAnimationFrame(tick);
}
