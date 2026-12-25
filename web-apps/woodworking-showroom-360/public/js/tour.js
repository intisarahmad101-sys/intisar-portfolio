// Portfolio page: interactive 360° tour of three finished rooms. Room buttons switch rooms;
// each circle opens a card describing that piece of woodwork, with a link to ask for a quote.
// Three.js is only downloaded when the viewer is about to scroll into view.
const viewer = document.querySelector('[data-viewer]');

if (viewer) {
  const data = JSON.parse(document.getElementById('tour-data').textContent);
  const card = viewer.querySelector('[data-spot-card]');
  const q = (s) => card.querySelector(s);
  const quote = q('[data-spot-quote]');
  let opener = null;

  const closeCard = (focusBack = true) => {
    if (card.hidden) return;
    card.hidden = true;
    viewer.querySelectorAll('.rv-spot[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    if (focusBack && opener && document.contains(opener)) opener.focus();
  };
  const openCard = (room, h) => {
    q('[data-spot-room]').textContent = data.names[room];
    q('[data-spot-title]').textContent = h.title;
    q('[data-spot-text]').textContent = h.text;
    q('[data-spot-wood]').textContent = h.wood;
    q('[data-spot-finish]').textContent = h.finish;
    quote.href = `${data.quote}?service=${encodeURIComponent(h.service)}`;
    card.hidden = false;
    opener = document.activeElement;
    viewer.querySelectorAll('.rv-spot').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.title === h.title)));
    q('[data-spot-close]').focus({ preventScroll: true });
  };
  q('[data-spot-close]').addEventListener('click', () => closeCard());
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });

  const scenes = {};
  let currentRoom = Object.keys(data.rooms)[0];
  for (const [id, r] of Object.entries(data.rooms)) {
    scenes[id] = {
      src: data.scenes[id].large || data.scenes[id].small,
      srcMobile: data.scenes[id].small,
      yaw: r.yaw,
      pitch: r.pitch,
      hotspots: r.hotspots.map((h) => ({ ...h, room: id })),
    };
  }

  const io = new IntersectionObserver(async (entries) => {
    if (!entries[0].isIntersecting) return;
    io.disconnect();
    try {
      const { wireTour } = await import('./realview.js');
      wireTour({
        viewer,
        scenes,
        start: currentRoom,
        names: data.names,
        fov: 70,
        onScene: (id) => {
          currentRoom = id;
          closeCard(false);
          viewer.classList.add('is-live');
          viewer.querySelectorAll('.rv-spot').forEach((b, i) => {
            const h = scenes[id].hotspots[i];
            if (!h) return;
            b.dataset.title = h.title;
            b.setAttribute('aria-expanded', 'false');
            b.setAttribute('aria-label', `${h.label}: show details`);
          });
        },
        onInfo: (h) => openCard(h.room || currentRoom, h),
      });
    } catch {
      viewer.querySelector('[data-load] span').textContent = 'The 360° view needs WebGL, which this browser does not offer.';
    }
  }, { rootMargin: '600px' });
  io.observe(viewer);
}
