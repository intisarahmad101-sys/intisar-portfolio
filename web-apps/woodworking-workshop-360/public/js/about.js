// About page: interactive 360° tour of the workshop (drag, hotspots, zoom, full screen).
// Three.js is only downloaded when the viewer is about to scroll into view.
const viewer = document.querySelector('[data-viewer]');

if (viewer) {
  const data = JSON.parse(document.getElementById('tour-data').textContent);
  const S = (id) => ({ src: data.scenes[id].large || data.scenes[id].small, srcMobile: data.scenes[id].small });
  const scenes = {
    shop: {
      ...S('shop'), yaw: -40, pitch: -6,
      hotspots: [
        { to: 'loft', yaw: 150, pitch: -2, label: 'Up to the finishing loft', arrive: 40 },
        { yaw: -30, pitch: -2, label: 'Timber store' },
        { yaw: -112, pitch: -6, label: 'Bandsaws' },
        { yaw: -178, pitch: -16, label: 'Joinery bench' },
      ],
    },
    loft: {
      ...S('loft'), yaw: 40, pitch: -9,
      hotspots: [
        { to: 'shop', yaw: -75, pitch: -10, label: 'Down to the machine shop', arrive: -40 },
        { yaw: 50, pitch: -4, label: 'Finishing benches by the windows' },
        { yaw: 140, pitch: 6, label: 'Original mill machinery' },
      ],
    },
  };
  const io = new IntersectionObserver(async (entries) => {
    if (!entries[0].isIntersecting) return;
    io.disconnect();
    try {
      const { wireTour } = await import('./realview.js');
      wireTour({ viewer, scenes, start: 'shop', names: data.names, fov: 72 });
    } catch {
      viewer.querySelector('[data-load] span').textContent = 'The 360° view needs WebGL, which this browser does not offer.';
    }
  }, { rootMargin: '600px' });
  io.observe(viewer);
}
