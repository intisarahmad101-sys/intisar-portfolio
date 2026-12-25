// The 3D stage: a lit studio with the configured table, a scroll-driven camera,
// the exploded joinery moment and drag-to-orbit in the configurator.
// Renders only when something changes, pauses off screen, caps pixel ratio.
import * as THREE from 'three';
import { buildTable, applyExplode } from './table.js';

const SPECIES = {
  // rot: the walnut and oak scans have vertical grain, cherry and maple horizontal.
  // tint: multiplies the scan toward the oiled color of the real wood.
  // rough: scales each roughness map to the same average, so the finish decides the sheen.
  walnut: { rot: Math.PI / 2, tint: [0.5, 0.41, 0.35], rough: 1 / 0.58, pin: 0xc9a46e },
  oak: { rot: Math.PI / 2, tint: [1.0, 0.95, 0.86], rough: 1 / 0.53, pin: 0x3b2618 },
  cherry: { rot: 0, tint: [0.46, 0.26, 0.22], rough: 1 / 0.7, pin: 0x3b2618 },
  maple: { rot: 0, tint: [1.0, 0.96, 0.88], rough: 1 / 0.77, pin: 0x3b2618 },
};
const FINISH = {
  oil: { tint: [0.92, 0.87, 0.82], rough: 0.5, cc: 0.3, ccr: 0.38 },
  matte: { tint: [1.0, 0.98, 0.96], rough: 0.72, cc: 0, ccr: 0.6 },
  satin: { tint: [0.95, 0.91, 0.86], rough: 0.46, cc: 0.65, ccr: 0.2 },
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Small studio for image-based light: soft boxes on a grey room, no download needed. */
function studioEnvironment(renderer) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 12), new THREE.MeshBasicMaterial({ color: 0x3a3937, side: THREE.BackSide }));
  room.position.y = 3;
  scene.add(room);
  const panel = (w, h, color, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    scene.add(m);
  };
  panel(5, 3, 0xfff1e0, [-2, 6.3, 1.5], [0, 0, 0]);
  panel(1.2, 5, 0xffe8d2, [-5.8, 2.4, -1], [0, 1, 0]);
  panel(1.2, 5, 0xd6e6ff, [5.8, 2.6, -2.5], [0, 1, 0]);
  panel(6, 1.2, 0xffffff, [0, 3.2, -5.8], [0, 1, 0]);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0.04).texture;
  pm.dispose();
  return tex;
}

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/**
 * @param {HTMLElement} host element the canvas goes into
 * @param {{design: object, texBase: string, mobile: boolean, onLabels?: Function, onReady?: Function}} opts
 */
export function createStage(host, opts) {
  const mobile = opts.mobile;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.75;

  const key = new THREE.DirectionalLight(0xfff0dc, 3.0);
  key.position.set(-2.2, 4.8, 3.0);
  key.castShadow = true;
  key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 0.5, far: 12 });
  key.shadow.radius = mobile ? 8 : 14;
  key.shadow.blurSamples = 16;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.004;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xcfe4ff, 1.4);
  rim.position.set(2.5, 1.6, -4);
  scene.add(rim);
  const fill = new THREE.HemisphereLight(0xfff6ea, 0x1a1c1d, 0.25);
  scene.add(fill);

  // floor that fades into the page background
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x23282b,
    roughness: 0.9,
    transparent: true,
    alphaMap: radialTexture([[0, '#fff'], [0.45, '#bbb'], [1, '#000']]),
    depthWrite: false,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(0,0,0,.55)'], [0.6, 'rgba(0,0,0,.2)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.002;
  scene.add(contact);
  // warm pool of light on the floor under the table
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 5),
    new THREE.MeshBasicMaterial({ map: radialTexture([[0, 'rgba(255,214,170,0.16)'], [0.5, 'rgba(255,214,170,0.05)'], [1, 'rgba(255,214,170,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(-0.3, 0.001, 0.2);
  scene.add(pool);

  // materials
  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const cache = new Map();
  const load = (url, srgb) =>
    new Promise((resolve, reject) => {
      if (cache.has(url)) return resolve(cache.get(url));
      loader.load(url, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = maxAniso;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.center.set(0.5, 0.5);
        cache.set(url, t);
        resolve(t);
      }, undefined, reject);
    });
  const texSet = (id) =>
    Promise.all([
      load(`${opts.texBase}${id}-${mobile ? '1k' : '2k'}.jpg`, true),
      load(`${opts.texBase}${id}-nor.jpg`, false),
      load(`${opts.texBase}${id}-rough.jpg`, false),
    ]);

  const wood = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.6, normalScale: new THREE.Vector2(0.55, 0.55) });
  const edgeWood = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.85, normalScale: new THREE.Vector2(1.4, 1.4) });
  const pin = new THREE.MeshPhysicalMaterial({ color: 0x3b2618, roughness: 0.55 });
  const steel = new THREE.MeshPhysicalMaterial({ color: 0x232527, metalness: 1, roughness: 0.42 });
  const brass = new THREE.MeshPhysicalMaterial({ color: 0xc8a165, metalness: 1, roughness: 0.3 });
  const cavity = new THREE.MeshStandardMaterial({ color: 0x140d08, roughness: 1, side: THREE.BackSide, envMapIntensity: 0.15 });
  const hole = new THREE.MeshStandardMaterial({ color: 0x120b07, roughness: 1, envMapIntensity: 0.1 });
  const mats = { wood, edgeWood, pin, steel, brass, cavity, hole };

  let design = { ...opts.design };
  let table = null;
  let explode = 0;
  let dirty = true;
  let speciesToken = 0;

  async function applyMaterials(d) {
    const token = ++speciesToken;
    const [map, nor, rough] = await texSet(d.species);
    if (token !== speciesToken) return;
    const sp = SPECIES[d.species];
    const fin = FINISH[d.finish];
    for (const t of [map, nor, rough]) t.rotation = sp.rot;
    for (const m of [wood, edgeWood]) {
      m.map = map;
      m.normalMap = nor;
      m.roughnessMap = rough;
      m.needsUpdate = true;
    }
    wood.color.setRGB(sp.tint[0] * fin.tint[0], sp.tint[1] * fin.tint[1], sp.tint[2] * fin.tint[2]);
    wood.roughness = fin.rough * sp.rough;
    edgeWood.roughness = Math.min(1, 0.85 * sp.rough);
    wood.clearcoat = fin.cc;
    wood.clearcoatRoughness = fin.ccr;
    edgeWood.color.copy(wood.color).multiplyScalar(0.78);
    pin.color.setHex(sp.pin);
    dirty = true;
  }

  function rebuild(d) {
    if (table) {
      scene.remove(table);
      table.traverse((o) => o.geometry?.dispose());
    }
    const still = opts.still;
    const dd = still?.size ? { ...d, length: still.size[0], width: still.size[1] } : d;
    table = buildTable(dd, mats, { height: still?.height });
    applyExplode(table, explode);
    scene.add(table);
    const { L, W } = table.userData;
    contact.scale.set(L * 1.25, W * 1.5, 1);
    dirty = true;
  }

  // ---------- camera ----------
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40);
  const cur = { pos: new THREE.Vector3(5, 3, 5), tgt: new THREE.Vector3(0, 0.5, 0), sh: 0.17 };
  const want = { pos: cur.pos.clone(), tgt: cur.tgt.clone(), sh: 0.17 };
  let progress = 0;
  let configT = 0; // 0..1, how much the configurator panel is open (shifts the framing)
  let panel = { x: 0, y: 0 };
  const orbit = { yaw: 0, pitch: 0, zoom: 1, vy: 0 };
  let pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let w = 1;
  let h = 1;

  function sizeScale() {
    const { L, W } = table.userData;
    const aspect = w / h;
    let s = Math.max(L, W * 1.7) / 2.2;
    if (aspect < 1) s *= Math.pow(1.05 / aspect, 0.72);
    return s;
  }

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  function keyframes() {
    const { L, W, focus } = table.userData;
    if (opts.still) {
      // fixed views for gallery stills
      const v = opts.still.view;
      const hgt = table.userData.height;
      const t0 = V(0, hgt * 0.55, 0);
      const r = Math.max(L, W * 1.6) * 1.9 + 0.6;
      const dir = { hero: V(0.62, 0.42, 0.92), side: V(0.12, 0.28, 1), high: V(0.45, 1.25, 0.75) }[v];
      if (dir) {
        const k = { p: 0, sh: 0, tgt: t0, pos: t0.clone().add(dir.normalize().multiplyScalar(r)) };
        return [k, { ...k, p: 1 }];
      }
    }
    const s = sizeScale();
    const f = focus.clone();
    const base = design.base;
    const jointDir = base === 'trestle' ? V(0.62, 0.22, 0.95) : base === 'steel' ? V(0.55, 0.45, 0.9) : V(-0.55, 0.5, 0.72);
    const jointDist = (base === 'trestle' ? 1.45 : 0.95) * (w / h < 1 ? 1.5 : 1);
    const edgeT = V(L * 0.22, 0.73, W / 2);
    return [
      { p: 0.0, sh: 0.17, tgt: V(0, 0.44, 0), pos: V(0.62, 0.36, 0.95).normalize().multiplyScalar(5.3 * s) },
      { p: 0.12, sh: 0.17, tgt: V(0, 0.44, 0), pos: V(0.85, 0.34, 0.72).normalize().multiplyScalar(5.0 * s) },
      { p: 0.27, sh: 0.1, tgt: edgeT, pos: edgeT.clone().add(V(0.55, 0.2, 0.8).multiplyScalar(w / h < 1 ? 1.7 : 1.3)) },
      { p: 0.36, sh: 0.1, tgt: edgeT.clone().add(V(0.15, 0, 0)), pos: edgeT.clone().add(V(0.9, 0.16, 0.6).multiplyScalar(w / h < 1 ? 1.7 : 1.3)) },
      { p: 0.43, sh: 0.03, tgt: f, pos: f.clone().add(jointDir.clone().normalize().multiplyScalar(jointDist)) },
      { p: 0.6, sh: 0.03, tgt: f.clone().add(V(0, 0.02, 0)), pos: f.clone().add(jointDir.clone().normalize().applyAxisAngle(V(0, 1, 0), -0.32).multiplyScalar(jointDist * 1.08)) },
      { p: 0.74, sh: 0.15, tgt: V(0, 0.55, 0), pos: V(-0.55, 1.05, 0.8).normalize().multiplyScalar(4.1 * s) },
      { p: 0.86, sh: 0.15, tgt: V(0, 0.4, 0), pos: V(0.7, 0.5, 0.95).normalize().multiplyScalar(5.3 * s) },
      { p: 1.0, sh: 0.15, tgt: V(0, 0.4, 0), pos: V(0.7, 0.5, 0.95).normalize().multiplyScalar(5.3 * s) },
    ];
  }
  let kf = null;

  function sample(p) {
    let i = 0;
    while (i < kf.length - 2 && p > kf[i + 1].p) i++;
    const a = kf[i];
    const b = kf[i + 1];
    const t = smooth(a.p, b.p, p);
    return { pos: a.pos.clone().lerp(b.pos, t), tgt: a.tgt.clone().lerp(b.tgt, t), sh: a.sh + (b.sh - a.sh) * t };
  }

  function updateWant() {
    if (!kf) return;
    const s = sample(progress);
    want.tgt.copy(s.tgt);
    want.sh = s.sh;
    // orbit offsets in the configurator only
    const off = s.pos.clone().sub(s.tgt);
    const sph = new THREE.Spherical().setFromVector3(off);
    sph.theta += orbit.yaw * configT + pointer.sx * 0.06 * (1 - configT);
    sph.phi = Math.min(1.45, Math.max(0.35, sph.phi - orbit.pitch * configT - pointer.sy * 0.03 * (1 - configT)));
    sph.radius *= 1 + (orbit.zoom - 1) * configT;
    want.pos.copy(s.tgt).add(new THREE.Vector3().setFromSpherical(sph));
    // explode window: open 0.45-0.52, hold, close 0.6-0.68
    explodeWant = opts.still ? opts.still.explode || 0 : smooth(0.44, 0.53, progress) * (1 - smooth(0.6, 0.69, progress));
  }
  let explodeWant = 0;

  function resize() {
    const r = host.getBoundingClientRect();
    w = Math.max(1, r.width);
    h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 1 ? 38 : 30;
    camera.updateProjectionMatrix();
    if (table) kf = keyframes();
    updateWant();
    dirty = true;
  }

  // Shift the framing: right of the story text on desktop, above it on phones,
  // and clear of the configurator panel once it opens.
  function setView() {
    const portrait = w / h < 1;
    const ox = (panel.x / 2) * configT + (1 - configT) * (portrait ? 0 : -w * cur.sh);
    const oy = (panel.y / 2) * configT + (1 - configT) * (portrait ? h * 0.13 : 0);
    camera.setViewOffset(w, h, ox, oy, w, h);
  }

  // ---------- labels (projected 3D anchors for the joinery captions) ----------
  const tmp = new THREE.Vector3();
  function emitLabels() {
    if (!opts.onLabels) return;
    const vis = smooth(0.47, 0.52, progress) * (1 - smooth(0.58, 0.62, progress));
    const out = [];
    if (vis > 0.01) {
      for (const l of table.userData.labels) {
        const part = table.userData.parts.find((p) => p.userData.label === l.id) || table.userData.parts.find((p) => p.userData.label === 'leg');
        tmp.copy(l.at());
        if (part) tmp.add(part.position).sub(part.userData.base);
        tmp.project(camera);
        out.push({ id: l.id, text: l.text, x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h, o: vis });
      }
    }
    opts.onLabels(out);
  }

  // ---------- interaction ----------
  const el = renderer.domElement;
  let drag = null;
  el.addEventListener('pointerdown', (e) => {
    if (configT < 0.5) return;
    drag = { x: e.clientX, y: e.clientY, yaw: orbit.yaw, pitch: orbit.pitch, id: e.pointerId };
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
  });
  el.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.id) {
      orbit.yaw = drag.yaw - ((e.clientX - drag.x) / w) * 3.2;
      if (e.pointerType === 'mouse') orbit.pitch = Math.max(-0.5, Math.min(0.6, drag.pitch + ((e.clientY - drag.y) / h) * 1.6));
      updateWant();
      wake();
    } else if (e.pointerType === 'mouse') {
      pointer.x = (e.clientX / innerWidth) * 2 - 1;
      pointer.y = (e.clientY / innerHeight) * 2 - 1;
      wake();
    }
  });
  const end = () => {
    drag = null;
    el.classList.remove('dragging');
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('wheel', (e) => {
    if (configT < 0.5 || !e.ctrlKey) return; // pinch-zoom on trackpads; plain wheel keeps scrolling the page
    e.preventDefault();
    orbit.zoom = Math.max(0.6, Math.min(1.4, orbit.zoom * (1 + e.deltaY * 0.004)));
    updateWant();
    wake();
  }, { passive: false });

  // ---------- loop ----------
  let visible = true;
  let running = false;
  let last = performance.now();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame(now) {
    running = false;
    if (!visible) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const k = reduce ? 1 : 1 - Math.pow(1 - 0.085, dt * 60);
    pointer.sx += (pointer.x - pointer.sx) * k;
    pointer.sy += (pointer.y - pointer.sy) * k;
    updateWant();
    const before = cur.pos.distanceToSquared(want.pos) + cur.tgt.distanceToSquared(want.tgt);
    cur.pos.lerp(want.pos, k);
    cur.tgt.lerp(want.tgt, k);
    cur.sh += (want.sh - cur.sh) * k;
    const ex = explode + (explodeWant - explode) * (reduce ? 1 : 1 - Math.pow(1 - 0.12, dt * 60));
    const moving = before > 1e-7 || Math.abs(ex - explode) > 1e-4 || Math.abs(pointer.x - pointer.sx) > 1e-3;
    if (Math.abs(ex - explode) > 1e-5) {
      explode = ex;
      applyExplode(table, explode);
    }
    if (moving || dirty) {
      camera.position.copy(cur.pos);
      camera.lookAt(cur.tgt);
      setView();
      renderer.render(scene, camera);
      emitLabels();
      dirty = false;
    }
    if (moving) wake();
  }
  function wake() {
    if (running || !visible) return;
    running = true;
    requestAnimationFrame(frame);
  }

  const io = new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (visible) {
      last = performance.now();
      dirty = true;
      wake();
    }
  });
  io.observe(host);
  const ro = new ResizeObserver(() => {
    resize();
    wake();
  });
  ro.observe(host);

  // first frame: snap the camera to its spot so there is no fly-in
  rebuild(design);
  resize();
  const s0 = sample(progress);
  cur.pos.copy(s0.pos);
  cur.tgt.copy(s0.tgt);
  cur.sh = s0.sh;
  const ready = applyMaterials(design).then(() => {
    renderer.compile(scene, camera);
    dirty = true;
    wake();
    opts.onReady?.();
  });

  return {
    ready,
    renderer,
    setProgress(p) {
      progress = Math.min(1, Math.max(0, p));
      wake();
    },
    setConfigOpen(t, panelSize) {
      configT = t;
      panel = panelSize || panel;
      wake();
    },
    setDesign(d) {
      const geomChanged = ['length', 'width', 'edge', 'base'].some((k2) => d[k2] !== design[k2]);
      const matChanged = d.species !== design.species || d.finish !== design.finish;
      design = { ...d };
      if (geomChanged) {
        rebuild(design);
        kf = keyframes();
      }
      if (matChanged || geomChanged) applyMaterials(design);
      wake();
    },
    refresh() {
      kf = keyframes();
      updateWant();
      wake();
    },
    resetView() {
      orbit.yaw = 0;
      orbit.pitch = 0;
      orbit.zoom = 1;
      wake();
    },
    /** For stills and tests: jump the camera and explode to their targets now. */
    settle() {
      updateWant();
      cur.pos.copy(want.pos);
      cur.tgt.copy(want.tgt);
      cur.sh = want.sh;
      explode = explodeWant;
      applyExplode(table, explode);
      camera.position.copy(cur.pos);
      camera.lookAt(cur.tgt);
      setView();
      renderer.render(scene, camera);
      emitLabels();
    },
    prefetch(ids) {
      return Promise.all(ids.map((id) => texSet(id).catch(() => null)));
    },
  };
}
