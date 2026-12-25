// Home page: the scroll-driven walk through three real 360° rooms.
// The chapter captions work straight away over a still poster; the WebGL viewer (Three.js)
// loads after the page has finished loading, then fades in over the poster.
const walk = document.querySelector('[data-walk]');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

if (walk) {
  const data = JSON.parse(document.getElementById('walk-data').textContent);
  const mob = innerWidth < 760;
  // Keyframes are written for a centered subject. Phones need a wider view and a lower gaze, so
  // the subject sits in the top half above the caption card. On wide screens the copy and cards
  // sit on the left, so the camera turns a little left and the subject moves right.
  const F = mob ? 14 : 0;
  const dp = mob ? -12 : 0;
  const dy = mob ? 0 : -12;
  const segs = data.segments.map((s) => ({ id: s.scene, until: s.until, K: s.keys.map(([p, y, pi, f]) => [p, y + dy, Math.max(-18, pi + dp), f + F]) }));
  const intro = walk.querySelector('[data-walk-intro]');
  const chapters = [...walk.querySelectorAll('[data-chapter]')];
  const rail = [...walk.querySelectorAll('[data-rail]')];
  const railBox = walk.querySelector('.walk-rail');
  const end = walk.querySelector('[data-walk-end]');
  const endBtns = [...walk.querySelectorAll('[data-walk-end-btn]')];
  const chapterLinks = [...walk.querySelectorAll('[data-chapter-link]')];
  const hint = walk.querySelector('[data-walk-hint]');
  const badge = walk.querySelector('[data-walk-load]');
  const progress = () => {
    const r = walk.getBoundingClientRect();
    return clamp(-r.top / (walk.offsetHeight - innerHeight));
  };

  let current = -2;
  let director = null;
  function ui(p) {
    const a = clamp(p / 0.07);
    intro.style.opacity = String(1 - a);
    intro.style.transform = `translate3d(0,${(-a * 48).toFixed(1)}px,0)`;
    intro.style.visibility = a >= 1 ? 'hidden' : 'visible';
    const i = data.chapters.findIndex(([from, to]) => p >= from && p < to);
    if (i !== current) {
      current = i;
      chapters.forEach((c, k) => c.classList.toggle('is-on', k === i));
      chapterLinks.forEach((a, k) => { a.tabIndex = k === i ? 0 : -1; });
    }
    rail.forEach((el, k) => {
      const [from, to] = data.chapters[k];
      el.querySelector('i').style.setProperty('--k', clamp((p - from) / (to - from)).toFixed(3));
      el.classList.toggle('is-on', k === i);
    });
    railBox.style.opacity = p > 0.06 && p < 0.955 ? '1' : '0';
    const done = p >= 0.955;
    end.classList.toggle('is-on', done);
    endBtns.forEach((b) => { b.tabIndex = done ? 0 : -1; });
    hint.style.opacity = p > 0.015 ? '0' : '1';
  }

  let lastP = -1;
  const tick = () => {
    const p = progress();
    if (p !== lastP) {
      lastP = p;
      ui(p);
      if (director) director(p);
    }
    requestAnimationFrame(tick);
  };
  ui(progress());
  requestAnimationFrame(tick);

  const startViewer = async () => {
    let rv;
    try {
      rv = await import('./realview.js');
    } catch {
      badge.textContent = 'Photo view';
      return;
    }
    const scenes = {};
    for (const s of segs) {
      const src = data.scenes[s.id];
      scenes[s.id] = { src: src.large || src.small, srcMobile: src.small, yaw: s.K[0][1], pitch: s.K[0][2] };
    }
    try {
      const pano = rv.createPano(walk.querySelector('[data-walk-canvas]'), {
        scenes,
        start: segs[0].id,
        fov: segs[0].K[0][3],
        auto: 0,
        label: 'Real 360 degree photos of finished rooms, moved by scrolling the page.',
        onProgress: (id, k) => { if (id === segs[0].id) badge.textContent = `Loading 360° photo · ${Math.round(k * 100)}%`; },
        onReady: () => {
          walk.classList.add('is-live');
          badge.textContent = 'Real 360° photo';
        },
      });
      pano.interactive(false);
      pano.renderer.domElement.tabIndex = -1;
      pano.renderer.domElement.removeAttribute('role');
      director = rv.scrollDirector(pano, segs, 0.06);
      lastP = -1;
    } catch {
      badge.textContent = 'Photo view (3D is not available on this device)';
    }

  };

  // The still poster is the first frame of the walk, so the 3D viewer is only needed once the
  // visitor starts to scroll. Start it on the first interaction (or after a few quiet seconds),
  // and warm the browser cache with the first panorama in the meantime.
  let started = false;
  const go = () => {
    if (started) return;
    started = true;
    EVENTS.forEach((t) => removeEventListener(t, go));
    startViewer();
  };
  const EVENTS = ['scroll', 'wheel', 'touchstart', 'pointerdown', 'keydown'];
  const arm = () => {
    if (progress() > 0) return go();
    EVENTS.forEach((t) => addEventListener(t, go, { passive: true, once: true }));
    setTimeout(go, 6500);
    const first = data.scenes[segs[0].id];
    const url = mob || !first.large ? first.small : first.large;
    const warm = () => fetch(url, { priority: 'low' }).catch(() => {});
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 3000 });
    else setTimeout(warm, 1500);
  };
  if (document.readyState === 'complete') arm();
  else addEventListener('load', arm, { once: true });
}
