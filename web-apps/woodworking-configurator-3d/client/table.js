// Procedural dining table: top (square or live edge), base (tapered legs with
// mortise-and-tenon aprons, trestle with wedged through tenons, or steel sled).
// Units are meters. Every part carries explode steps so the joinery can be
// pulled apart on scroll. UVs are in meters along each part's grain, so the
// 1 m wood textures read at true scale and the grain runs the right way.
import * as THREE from 'three';

const H = 0.76; // table height

// ---------- geometry helpers ----------

/** Axis-aligned box [x0,x1]x[y0,y1]x[z0,z1] appended to arrays. grain: 'x' | 'y' | 'z' is the long axis of the wood. */
function pushBox(acc, b, grain, uvOff = 0) {
  const [x0, x1, y0, y1, z0, z1] = b;
  const faces = [
    // normal, 4 corners (counter-clockwise seen from outside)
    [[1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]],
    [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
    [[0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]],
    [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
    [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
    [[0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]],
  ];
  for (const [n, quad] of faces) pushQuad(acc, quad, n, grain, uvOff);
}

function pushQuad(acc, quad, n, grain, uvOff) {
  const base = acc.pos.length / 3;
  for (const p of quad) {
    acc.pos.push(...p);
    acc.nor.push(...n);
    acc.uv.push(...uvFor(p, n, grain, uvOff));
  }
  acc.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** u runs along the grain, v across it, both in meters. */
function uvFor(p, n, grain, off) {
  const [x, y, z] = p;
  const ax = Math.abs(n[0]);
  const ay = Math.abs(n[1]);
  if (grain === 'x') return ay > 0.5 ? [x + off, z + off * 0.37] : ax > 0.5 ? [z + off, y] : [x + off, y + off * 0.37];
  if (grain === 'z') return ay > 0.5 ? [z + off, x + off * 0.37] : ax > 0.5 ? [z + off, y] : [x, y + off];
  // grain along y (legs, posts)
  return ax > 0.5 ? [y + off, z + off * 0.37] : ay > 0.5 ? [x + off, z] : [y + off, x + off * 0.37];
}

/** Hexahedron from 8 corners (bottom 4 then top 4, both counter-clockwise from above). Used for tapers. */
function pushHexa(acc, c, grain, uvOff = 0) {
  const quads = [
    [c[0], c[1], c[5], c[4]],
    [c[1], c[2], c[6], c[5]],
    [c[2], c[3], c[7], c[6]],
    [c[3], c[0], c[4], c[7]],
    [c[4], c[5], c[6], c[7]],
    [c[3], c[2], c[1], c[0]],
  ];
  const center = new THREE.Vector3();
  for (const p of c) center.add(new THREE.Vector3(...p));
  center.divideScalar(8);
  for (let q of quads) {
    const a = new THREE.Vector3(...q[0]);
    let n = new THREE.Vector3(...q[1]).sub(a).cross(new THREE.Vector3(...q[3]).sub(a)).normalize();
    // keep faces pointing outward whatever order (or mirroring) the corners came in
    if (n.dot(a.clone().sub(center)) < 0) {
      q = [q[0], q[3], q[2], q[1]];
      n = n.negate();
    }
    pushQuad(acc, q, [n.x, n.y, n.z], grain, uvOff);
  }
}

/** Solid box minus slot boxes, split into a grid of boxes. Gives real mortise cavities without CSG. */
function pushBoxWithSlots(acc, box, slots, grain, uvOff = 0) {
  const axes = [0, 1, 2].map((a) => {
    const v = new Set([box[a * 2], box[a * 2 + 1]]);
    for (const s of slots) {
      for (const k of [s[a * 2], s[a * 2 + 1]]) if (k > box[a * 2] && k < box[a * 2 + 1]) v.add(k);
    }
    return [...v].sort((p, q) => p - q);
  });
  const inSlot = (c) => slots.some((s) => c[0] > s[0] && c[0] < s[1] && c[1] > s[2] && c[1] < s[3] && c[2] > s[4] && c[2] < s[5]);
  const [X, Y, Z] = axes;
  for (let i = 0; i < X.length - 1; i++) {
    for (let k = 0; k < Z.length - 1; k++) {
      // merge runs along y
      let j = 0;
      while (j < Y.length - 1) {
        const mid = (jj) => [(X[i] + X[i + 1]) / 2, (Y[jj] + Y[jj + 1]) / 2, (Z[k] + Z[k + 1]) / 2];
        if (inSlot(mid(j))) { j++; continue; }
        let j2 = j;
        while (j2 + 1 < Y.length - 1 && !inSlot(mid(j2 + 1))) j2++;
        pushBox(acc, [X[i], X[i + 1], Y[j], Y[j2 + 1], Z[k], Z[k + 1]], grain, uvOff);
        j = j2 + 1;
      }
    }
  }
}

function toGeometry(acc) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  g.setIndex(acc.idx);
  return g;
}
const newAcc = () => ({ pos: [], nor: [], uv: [], idx: [] });

// Small seeded noise for the live edge, so a design always looks the same.
function noise1(seed) {
  const r = (n) => {
    const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  return (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const t = f * f * (3 - 2 * f);
    return r(i) * (1 - t) + r(i + 1) * t;
  };
}

// ---------- the table ----------

/**
 * @param {{length:number,width:number,edge:string,base:string}} d sizes in cm
 * @param {{wood:THREE.Material, edgeWood:THREE.Material, pin:THREE.Material, steel:THREE.Material, brass:THREE.Material}} m
 * @param {{height?:number}} [opts]
 */
export function buildTable(d, m, opts = {}) {
  const height = opts.height || H;
  const L = d.length / 100;
  const W = d.width / 100;
  const live = d.edge === 'live';
  const t = live ? 0.05 : 0.038;
  const group = new THREE.Group();
  const parts = [];
  const add = (mesh, explode = [], label) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.base = mesh.position.clone();
    mesh.userData.explode = explode;
    if (label) mesh.userData.label = label;
    group.add(mesh);
    parts.push(mesh);
    return mesh;
  };

  // --- top ---
  const shape = new THREE.Shape();
  const hl = L / 2;
  const hw = W / 2;
  if (live) {
    const n1 = noise1(d.length * 7 + d.width);
    const n2 = noise1(d.length * 3 + d.width * 5 + 11);
    const N = 64;
    const edge = (n, x) => (n(x * 3.1) - 0.5) * 0.07 + (n(x * 9.7 + 4) - 0.5) * 0.02;
    shape.moveTo(-hl, -hw + edge(n1, 0));
    for (let i = 1; i <= N; i++) {
      const x = -hl + (L * i) / N;
      shape.lineTo(x, -hw + edge(n1, i / N) - 0.012 * Math.sin((i / N) * Math.PI));
    }
    for (let i = N; i >= 0; i--) {
      const x = -hl + (L * i) / N;
      shape.lineTo(x, hw + edge(n2, i / N) + 0.01 * Math.sin((i / N) * Math.PI));
    }
    shape.closePath();
  } else {
    shape.moveTo(-hl, -hw);
    shape.lineTo(hl, -hw);
    shape.lineTo(hl, hw);
    shape.lineTo(-hl, hw);
    shape.closePath();
  }
  const bevel = live ? 0.006 : 0.0025;
  const topGeo = new THREE.ExtrudeGeometry(shape, {
    depth: t - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: live ? 4 : 2,
    curveSegments: 1,
  });
  // shape is in XY; make Y up: rotate so extrusion (Z) becomes Y
  topGeo.rotateX(-Math.PI / 2);
  topGeo.translate(0, height - t + bevel, 0);
  // meter UVs, grain along X
  const p = topGeo.attributes.position;
  topGeo.computeVertexNormals();
  const nrm = topGeo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ny = Math.abs(nrm.getY(i)), nx = Math.abs(nrm.getX(i));
    if (ny > 0.6) { uv[i * 2] = x + 0.13; uv[i * 2 + 1] = z + 0.21; }
    else if (nx > 0.7) { uv[i * 2] = z * 0.35 + 0.5; uv[i * 2 + 1] = y * 4; }
    else { uv[i * 2] = x + 0.13; uv[i * 2 + 1] = y + 0.21; }
  }
  topGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // ExtrudeGeometry groups: 0 = faces, 1 = sides
  const top = new THREE.Mesh(topGeo, live ? [m.wood, m.edgeWood] : m.wood);
  add(top, [{ v: [0, 1, 0], d: d.base === 'steel' ? 0.34 : 0.55, a: 0, b: 0.4 }], 'top');

  const under = height - t;
  const focus = new THREE.Vector3();
  const labels = [];

  if (d.base === 'legs') {
    const s = Math.min(0.075, 0.06 + (L - 1.6) * 0.01);
    const insetX = 0.07;
    const insetZ = 0.06;
    const lx = hl - insetX - s / 2;
    const lz = hw - insetZ - s / 2;
    const apronH = 0.1;
    const apronT = 0.028;
    const setback = 0.01;
    const tenT = 0.015;
    const tenD = 0.032;
    const yA0 = under - apronH;
    const bandLo = yA0 + 0.012;
    const bandHi = under - 0.012;
    const hs = s / 2;
    const cz = hs - setback - apronT / 2; // apron centerline offset inside the leg
    const foot = s * 0.62;
    for (const sx of [1, -1]) {
      for (const sz of [1, -1]) {
        const acc = newAcc();
        // canonical corner (+,+): mortises on the -X face (long apron) and -Z face (short apron)
        const slots = [
          [-hs - 0.001, -hs + tenD, bandLo, bandHi, cz - tenT / 2, cz + tenT / 2],
          [cz - tenT / 2, cz + tenT / 2, bandLo, bandHi, -hs - 0.001, -hs + tenD],
        ].map((b) => mirror(b, sx, sz));
        pushBoxWithSlots(acc, [-hs, hs, yA0, under, -hs, hs], slots, 'y', sx * 0.3 + sz * 0.7);
        // tapered lower leg: inner faces (-X, -Z in canonical frame) taper in
        const fx0 = hs - foot;
        const c = [
          [fx0, 0, fx0], [hs, 0, fx0], [hs, 0, hs], [fx0, 0, hs],
          [-hs, yA0, -hs], [hs, yA0, -hs], [hs, yA0, hs], [-hs, yA0, hs],
        ].map(([x, y, z]) => [x * sx, y, z * sz]);
        pushHexa(acc, c, 'y', sx * 0.3 + sz * 0.7);
        const leg = new THREE.Mesh(toGeometry(acc), m.wood);
        leg.position.set(lx * sx, 0, lz * sz);
        // dark liners so the mortises read as cavities (no ambient occlusion in the scene)
        for (const sl of slots) {
          const inset = 0.0004;
          const bx = [sl[0] + inset, sl[1] - inset, sl[2] + inset, sl[3] - inset, sl[4] + inset, sl[5] - inset];
          const liner = new THREE.Mesh(new THREE.BoxGeometry(bx[1] - bx[0], bx[3] - bx[2], bx[5] - bx[4]), m.cavity);
          liner.position.set((bx[0] + bx[1]) / 2, (bx[2] + bx[3]) / 2, (bx[4] + bx[5]) / 2);
          leg.add(liner);
        }
        // pin holes on the outer faces, seen once the pins are drawn out
        const holes = [
          [(-hs + tenD * 0.5) * sx, (hs + 0.0003) * sz, sz > 0 ? 0 : Math.PI],
          [(hs + 0.0003) * sx, (-hs + tenD * 0.5) * sz, sx > 0 ? Math.PI / 2 : -Math.PI / 2],
        ];
        for (const [hx, hz, ry] of holes) {
          const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0056, 16), m.hole);
          hole.position.set(hx, (bandLo + bandHi) / 2, hz);
          hole.rotation.y = ry;
          leg.add(hole);
        }
        add(leg, [{ v: [sx, 0, sz], d: 0.17, a: 0.38, b: 0.92 }], sx > 0 && sz > 0 ? 'leg' : undefined);
        // drawbore pins through the outer faces into each tenon
        const pinY = (bandLo + bandHi) / 2;
        const pinGeo = new THREE.CylinderGeometry(0.0055, 0.0055, s * 0.9, 14);
        const pinA = new THREE.Mesh(pinGeo, m.pin); // through the long apron's tenon, along Z
        pinA.rotation.x = Math.PI / 2;
        pinA.position.set((lx - hs + tenD * 0.5) * sx, pinY, (lz + 0.05 * s + 0.0008) * sz);
        add(pinA, [{ v: [0, 0, sz], d: 0.07, a: 0.15, b: 0.45 }, { v: [sx, 0, sz], d: 0.17, a: 0.38, b: 0.92 }], sx > 0 && sz > 0 ? 'pin' : undefined);
        const pinB = new THREE.Mesh(pinGeo, m.pin);
        pinB.rotation.z = Math.PI / 2;
        pinB.position.set((lx + 0.05 * s + 0.0008) * sx, pinY, (lz - hs + tenD * 0.5) * sz);
        add(pinB, [{ v: [sx, 0, 0], d: 0.07, a: 0.15, b: 0.45 }, { v: [sx, 0, sz], d: 0.17, a: 0.38, b: 0.92 }]);
      }
    }
    // aprons with tenons
    const longLen = 2 * (lx - hs);
    const shortLen = 2 * (lz - hs);
    for (const sz of [1, -1]) {
      const acc = newAcc();
      const zc = (lz + cz) * sz;
      pushBox(acc, [-longLen / 2, longLen / 2, yA0, under, zc - apronT / 2, zc + apronT / 2], 'x', 0.4 * sz);
      for (const sx of [1, -1]) {
        const x0 = sx > 0 ? longLen / 2 : -longLen / 2 - tenD + 0.002;
        pushBox(acc, [x0, x0 + tenD - 0.002, bandLo + 0.0015, bandHi - 0.0015, zc - tenT / 2 + 0.0008, zc + tenT / 2 - 0.0008], 'x', 0.4 * sz);
      }
      add(new THREE.Mesh(toGeometry(acc), m.wood), [{ v: [0, 0, sz], d: 0.17, a: 0.38, b: 0.92 }], sz > 0 ? 'apron' : undefined);
    }
    for (const sx of [1, -1]) {
      const acc = newAcc();
      const xc = (lx + cz) * sx;
      pushBox(acc, [xc - apronT / 2, xc + apronT / 2, yA0, under, -shortLen / 2, shortLen / 2], 'z', 0.2 * sx);
      for (const sz of [1, -1]) {
        const z0 = sz > 0 ? shortLen / 2 : -shortLen / 2 - tenD + 0.002;
        pushBox(acc, [xc - tenT / 2 + 0.0008, xc + tenT / 2 - 0.0008, bandLo + 0.0015, bandHi - 0.0015, z0, z0 + tenD - 0.002], 'z', 0.2 * sx);
      }
      add(new THREE.Mesh(toGeometry(acc), m.wood), [{ v: [sx, 0, 0], d: 0.17, a: 0.38, b: 0.92 }]);
    }
    const midY = (bandLo + bandHi) / 2;
    focus.set(lx - hs + 0.06, midY - 0.03, lz + 0.07);
    labels.push(
      { id: 'apron', text: 'Tenon', at: () => new THREE.Vector3(lx - hs + tenD * 0.6, bandHi + 0.004, lz + cz) },
      { id: 'mortise', text: 'Mortise', at: () => new THREE.Vector3(lx - hs - 0.002, bandLo + 0.01, lz + cz) },
      { id: 'pin', text: 'Pin', at: () => new THREE.Vector3(lx - hs + tenD * 0.5, midY + 0.008, lz + hs + 0.035) },
    );
  } else if (d.base === 'trestle') {
    const px = hl - Math.min(0.36, L * 0.14);
    const postT = 0.06;
    const postW = 0.16;
    const footH = 0.07;
    const cleatH = 0.055;
    const span = W - 0.14;
    const stY0 = 0.2;
    const stH = 0.12;
    const stT = 0.045;
    const through = 0.11; // tenon protrudes past the post
    const ends = [];
    for (const sx of [1, -1]) {
      const acc = newAcc();
      const x = px * sx;
      // foot with chamfered ends
      pushHexa(acc, [
        [x - 0.04, 0, -span / 2], [x + 0.04, 0, -span / 2], [x + 0.04, 0, span / 2], [x - 0.04, 0, span / 2],
        [x - 0.04, footH, -span / 2 + 0.05], [x + 0.04, footH, -span / 2 + 0.05], [x + 0.04, footH, span / 2 - 0.05], [x - 0.04, footH, span / 2 - 0.05],
      ].map((q, i) => (i < 4 ? [q[0], q[1], q[2] * 0.97] : q)), 'z', sx * 0.5);
      // cleat under the top
      pushBox(acc, [x - 0.035, x + 0.035, under - cleatH, under, -span / 2 + 0.03, span / 2 - 0.03], 'z', sx * 0.2);
      // post with a through mortise for the stretcher
      const slot = [x - postT / 2 - 0.001, x + postT / 2 + 0.001, stY0 + 0.015, stY0 + stH - 0.015, -stT / 2 + 0.006, stT / 2 - 0.006];
      pushBoxWithSlots(acc, [x - postT / 2, x + postT / 2, footH, under - cleatH, -postW / 2, postW / 2], [slot], 'y', sx * 0.8);
      const mesh = new THREE.Mesh(toGeometry(acc), m.wood);
      const liner = new THREE.Mesh(new THREE.BoxGeometry(postT + 0.0012, slot[3] - slot[2] - 0.0008, slot[5] - slot[4] - 0.0008), m.cavity);
      liner.position.set(x, (slot[2] + slot[3]) / 2, 0);
      mesh.add(liner);
      ends.push(add(mesh, [{ v: [sx, 0, 0], d: 0.2, a: 0.35, b: 0.85 }], sx > 0 ? 'post' : undefined));
      // wedge through the tenon, outside the post
      const wx = (px + postT / 2 + through * 0.55) * sx;
      const wacc = newAcc();
      pushHexa(wacc, [
        [wx - 0.006, stY0 - 0.02, -0.02], [wx + 0.006, stY0 - 0.02, -0.02], [wx + 0.006, stY0 - 0.02, 0.02], [wx - 0.006, stY0 - 0.02, 0.02],
        [wx - 0.014, stY0 + stH + 0.035, -0.02], [wx + 0.014, stY0 + stH + 0.035, -0.02], [wx + 0.014, stY0 + stH + 0.035, 0.02], [wx - 0.014, stY0 + stH + 0.035, 0.02],
      ], 'y', 0.6);
      add(new THREE.Mesh(toGeometry(wacc), m.pin), [{ v: [0, 1, 0], d: 0.09, a: 0.06, b: 0.35 }, { v: [sx, 0, 0], d: 0.2, a: 0.35, b: 0.85 }], sx > 0 ? 'wedge' : undefined);
    }
    // stretcher: body between posts, slimmer tenons through them
    const sacc = newAcc();
    const inner = px - postT / 2;
    pushBox(sacc, [-inner, inner, stY0, stY0 + stH, -stT / 2, stT / 2], 'x', 0.33);
    for (const sx of [1, -1]) {
      const a0 = sx > 0 ? inner : -inner - postT - through;
      const wx = (px + postT / 2 + through * 0.55) * sx;
      pushBoxWithSlots(sacc, [a0, a0 + postT + through, stY0 + 0.0165, stY0 + stH - 0.0165, -stT / 2 + 0.0075, stT / 2 - 0.0075],
        [[wx - 0.0125, wx + 0.0125, stY0, stY0 + stH, -0.021, 0.021]], 'x', 0.33);
    }
    add(new THREE.Mesh(toGeometry(sacc), m.wood), [], 'stretcher');
    focus.set(px + 0.05, stY0 + stH * 0.6, 0);
    labels.push(
      { id: 'tenon', text: 'Through tenon', at: () => new THREE.Vector3(px + postT / 2 + 0.02, stY0 + stH + 0.06, 0.16) },
      { id: 'wedge', text: 'Wedge', at: () => new THREE.Vector3(px + postT / 2 + through * 0.55 + 0.16, stY0 + stH + 0.2, 0.06) },
    );
  } else {
    // steel sled: two welded rectangular frames and a spine
    const fx = hl - Math.min(0.3, L * 0.12);
    const tube = 0.04;
    const span = W - 0.16;
    const fzs = span / 2 - tube / 2;
    for (const sx of [1, -1]) {
      const acc = newAcc();
      const x = fx * sx;
      const xb = [x - tube / 2, x + tube / 2];
      pushBox(acc, [...xb, 0, tube, -span / 2, span / 2], 'z');
      pushBox(acc, [...xb, under - tube, under, -span / 2, span / 2], 'z');
      for (const z of [fzs, -fzs]) pushBox(acc, [...xb, tube, under - tube, z - tube / 2, z + tube / 2], 'y');
      add(new THREE.Mesh(toGeometry(acc), m.steel), [{ v: [0, -1, 0], d: 0.0, a: 0, b: 1 }], sx > 0 ? 'frame' : undefined);
      // brass slotted fixing plates on the top rail
      for (const z of [span / 2 - 0.12, -span / 2 + 0.12]) {
        const pacc = newAcc();
        pushBox(pacc, [x - 0.03, x + 0.03, under - 0.003, under + 0.0005, z - 0.018, z + 0.018], 'x');
        add(new THREE.Mesh(toGeometry(pacc), m.brass), [{ v: [0, 1, 0], d: 0.06, a: 0.25, b: 0.75 }], sx > 0 && z > 0 ? 'plate' : undefined);
      }
    }
    const acc = newAcc();
    pushBox(acc, [-fx, fx, under - tube - 0.02, under - 0.02, -tube / 2, tube / 2], 'x');
    add(new THREE.Mesh(toGeometry(acc), m.steel), []);
    focus.set(fx, under - 0.02, span / 2 - 0.12);
    labels.push(
      { id: 'plate', text: 'Slotted brass plate', at: () => new THREE.Vector3(fx + 0.02, under + 0.09, span / 2 - 0.02) },
    );
  }

  group.userData = { parts, focus, labels, L, W, height };
  return group;
}

function mirror(b, sx, sz) {
  const [x0, x1, y0, y1, z0, z1] = b;
  const xs = sx > 0 ? [x0, x1] : [-x1, -x0];
  const zs = sz > 0 ? [z0, z1] : [-z1, -z0];
  return [xs[0], xs[1], y0, y1, zs[0], zs[1]];
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Move every part along its explode steps; e goes 0 (assembled) to 1 (fully apart). */
export function applyExplode(group, e) {
  for (const part of group.userData.parts) {
    part.position.copy(part.userData.base);
    for (const s of part.userData.explode) {
      const k = smooth(s.a, s.b, e) * s.d;
      part.position.x += s.v[0] * k;
      part.position.y += s.v[1] * k;
      part.position.z += s.v[2] * k;
    }
  }
}
