// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Track, ground and scenery in the soft toy palette. Trees are grouped by area, so only the ones in view are drawn.
import * as THREE from 'three';
import { TAU } from './maths.js';
import { LOOK } from './look.js';

const W0 = { sky: ['#6fb3ec', '#ffe9cf'], ground: '#79c08c', ground2: '#6cb480', road: '#5b5c7a', line: '#fff6e6', curb: ['#ff6a4d', '#fff3df'], far: ['#a9d6b4', '#93c9a6'], prop: ['#3f9a78', '#58b083', '#f2b84b'], trunk: '#8a5b45' };
const C = c => new THREE.Color(c), T = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
function merged(list) {                                // [geometry, colour, matrix]
  const p = [], n = [], c = [];
  for (const [g0, col, m] of list) { const g = g0.index ? g0.toNonIndexed() : g0; g.applyMatrix4(m); p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); const q = C(col); for (let i = 0; i < g.attributes.position.count; i++) c.push(q.r, q.g, q.b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}

export function makeWorld(track) {
  const w = W0, scene = new THREE.Scene(), lit = p => new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.25, ...p }), lift = 0.03;
  const rows = 256, px = new Uint8Array(rows * 4), top = new THREE.Color().setStyle(w.sky[0], THREE.LinearSRGBColorSpace), low = new THREE.Color().setStyle(w.sky[1], THREE.LinearSRGBColorSpace), mix = new THREE.Color();
  for (let r = 0; r < rows; r++) { mix.lerpColors(low, top, 1 - Math.min(1, (1 - (r + 0.5) / rows) / 0.62)); px.set([mix.r * 255, mix.g * 255, mix.b * 255, 255].map(Math.round), r * 4); }
  scene.background = new THREE.DataTexture(px, 1, rows); scene.background.magFilter = scene.background.minFilter = THREE.LinearFilter; scene.background.needsUpdate = true; scene.background.colorSpace = THREE.SRGBColorSpace; scene.fog = new THREE.Fog(w.sky[1], 55, 210);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 64), lit({ color: w.ground })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const stripes = new THREE.InstancedMesh(new THREE.PlaneGeometry(5, 300), lit({ color: w.ground2 }), 24); for (let i = 0; i < 24; i++) stripes.setMatrixAt(i, T((i - 12) * 10, 0.008, 0, 1, 1, 1, 0, -Math.PI / 2)); stripes.receiveShadow = true; stripes.frustumCulled = false; scene.add(stripes);

  // Road cross-section: kerb, line, surface, line, kerb. Colours are baked per strip so edges stay sharp.
  const W = track.halfWidth, P = track.points, pos = [], col = [], idx = [], strip = (u0, u1, colour, from = 0, to = P.length, up = 0) => {
    const S = 4; for (let i = from; i < to; i += S) {
      const c = C(typeof colour === 'function' ? colour(i * track.step) : colour), b = pos.length / 3;
      for (const j of [i, Math.min(i + S, to)]) { const p = P[j % P.length], cb = Math.cos(p.bank), sb = Math.sin(p.bank); for (const u of [u0, u1]) { pos.push(p.x - Math.cos(p.h) * u * cb, p.y - u * sb + lift + up, p.z + Math.sin(p.h) * u * cb); col.push(c.r, c.g, c.b); } }
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  };
  const curb = s => w.curb[Math.floor(s / 2) % 2]; strip(-W - 0.45, -W, curb); strip(W, W + 0.45, curb); strip(-W, -W + 0.12, w.line); [-W + 0.12, -W * 2 / 3, -W / 3, 0, W / 3, W * 2 / 3, W - 0.12].forEach((u, i, e) => i && strip(e[i - 1], u, w.road)); strip(W - 0.12, W, w.line);
  for (const u of [-W / 3, W / 3]) for (let i = 0; i < P.length; i += 24) strip(u - 0.045, u + 0.045, w.line, i, i + 8, 0.004);
  for (let r = 0; r < 2; r++) for (let q = 0; q < 14; q++) strip(-W + 0.12 + q * (2 * W - 0.24) / 14, -W + 0.12 + (q + 1) * (2 * W - 0.24) / 14, (q + r) % 2 ? w.line : w.road, 80 + r * 2, 82 + r * 2, 0.005);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); rg.setIndex(idx); rg.computeVertexNormals();
  const road = new THREE.Mesh(rg, lit({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide })); road.receiveShadow = true; scene.add(road);

  // Trees, kept clear of every stretch of road, further back on the camera's side.
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, spots = [];
  const clear = (X, Z) => { let m = 1e9, side = 0; for (let i = 0; i < P.length; i += 6) { const dx = X - P[i].x, dz = Z - P[i].z, d = dx * dx + dz * dz; if (d < m) { m = d; side = dx * Math.cos(P[i].h) - dz * Math.sin(P[i].h); } } return Math.sqrt(m) > W + (side > 0 ? 8.5 : 6.5); };
  for (let i = 0; i < P.length; i += 13) for (const m of [-1, 1]) { const u = m * (W + 3 + rnd() * rnd() * 26), X = P[i].x - Math.cos(P[i].h) * u, Z = P[i].z + Math.sin(P[i].h) * u; if (clear(X, Z)) spots.push([X, Z, 0.8 + rnd() * 0.8, rnd() * TAU, Math.floor(rnd() * 3)]); }
  const S = () => new THREE.IcosahedronGeometry(1, 2), mat = lit({ vertexColors: true }), dark = new THREE.MeshBasicMaterial({ color: C(w.ground).multiplyScalar(0.72) }), disc = new THREE.CircleGeometry(1.15, 20);
  const kinds = w.prop.map((c, i) => merged([[new THREE.CylinderGeometry(0.13, 0.18, 1.5, 8), w.trunk, T(0, 0.75, 0)], [S(), c, T(0, 2.1, 0, 1.05, 1.15, 1.05)], [S(), c, T(0.62, 1.65 + i * 0.1, 0.2, 0.68)], [S(), c, T(-0.6, 1.75, -0.15, 0.62)]]));
  const areas = new Map(); for (const q of spots) { const k = `${Math.floor(q[0] / 28)},${Math.floor(q[1] / 28)}`; areas.set(k, [...(areas.get(k) || []), q]); }
  for (const list of areas.values()) {
    kinds.forEach((geo, n) => { const L = list.filter(q => q[4] === n); if (!L.length) return; const m = new THREE.InstancedMesh(geo, mat, L.length); L.forEach((q, i) => m.setMatrixAt(i, T(q[0], 0, q[1], q[2], q[2], q[2], q[3]))); m.computeBoundingSphere(); scene.add(m); });
    const m = new THREE.InstancedMesh(disc, dark, list.length); list.forEach((q, i) => m.setMatrixAt(i, T(q[0], 0.016, q[1], q[2], q[2], 1, 0, -Math.PI / 2))); m.computeBoundingSphere(); scene.add(m);
  }
  const hills = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 4), lit({ color: '#ffffff' }), 22);
  for (let i = 0; i < 22; i++) { const a = i / 22 * TAU + rnd() * 0.2, r = 150 + rnd() * 35, h = 14 + rnd() * 20; hills.setMatrixAt(i, T(Math.cos(a) * r, -3, Math.sin(a) * r, 30 + rnd() * 26, h, 30 + rnd() * 20)); hills.setColorAt(i, C(w.far[i % 2])); } hills.frustumCulled = false; scene.add(hills);
  for (const s of [20, 118, 220, 318]) { const p = track.at(s), a = new THREE.Mesh(new THREE.TorusGeometry(W + 0.9, 0.28, 12, 40, Math.PI), lit({ color: w.curb[0], roughness: 0.7, envMapIntensity: 0.4 })); a.position.set(p.x, 0, p.z); a.rotation.y = p.h; scene.add(a); }

  scene.add(new THREE.HemisphereLight(LOOK.skyFill, LOOK.groundFill, LOOK.fill));
  const sun = new THREE.DirectionalLight(LOOK.keyColor, LOOK.key), cam = sun.shadow.camera; sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); cam.near = 1; cam.far = 16; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.012; sun.shadow.radius = 4; scene.add(sun, sun.target);
  let size = 0;
  // Light follows the group; `reach` is how wide the shadow area has to be.
  return { scene, follow(p, h, reach) { if (Math.abs(reach - size) > 0.05) { size = reach; cam.left = cam.bottom = -reach; cam.right = cam.top = reach; cam.updateProjectionMatrix(); } const a = h + 0.75; sun.target.position.set(p.x, p.y + 0.6, p.z); sun.position.set(p.x + Math.sin(a) * 4.5, p.y + 6.8, p.z + Math.cos(a) * 4.5); } };
}
