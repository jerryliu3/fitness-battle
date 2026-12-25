// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Collects shapes into one part. Colour comes from a palette slot, so recolouring never rebuilds geometry.
import * as THREE from 'three';
import { lighten } from './light.js';

export const SLOT = { skin: 0, kit: 1, kit2: 2, accent: 3, hair: 4, shoe: 5, dark: 6, glove: 7, cheek: 8, metal: 9, tyre: 10, trim: 11, white: 12, frame: 13 };
export const SUIT = -1;   // the race suit is coloured by its own rule in the shader

export class Kit {
  constructor(names, shade) { this.names = names; this.shade = shade; this.p = []; this.n = []; this.i = []; this.pal = []; this.cut = []; this.ao = []; this.si = []; this.sw = []; }
  // m: {pos, nor, idx, ao?}; o: {a, b, cut(x,y,z), band(x,y,z) -> [across, gate, half width] for a crisp stripe} or {suit(x,y,z)}, then weights(x,y,z) or bone, at: matrix, bright: skip contact shading
  add(m, o) {
    const base = this.p.length / 3, count = m.pos.length / 3, M = o.at, v = new THREE.Vector3(), N = M && new THREE.Matrix3().getNormalMatrix(M), fixed = this.names && !o.weights && [this.names.indexOf(o.bone), 0, 0, 0];
    for (let q = 0; q < count; q++) {
      const x = m.pos[q * 3], y = m.pos[q * 3 + 1], z = m.pos[q * 3 + 2];
      v.set(x, y, z); if (M) v.applyMatrix4(M); const px = v.x, py = v.y, pz = v.z; this.p.push(px, py, pz);
      v.set(m.nor[q * 3], m.nor[q * 3 + 1], m.nor[q * 3 + 2]); if (N) v.applyMatrix3(N).normalize(); this.n.push(v.x, v.y, v.z);
      const own = m.ao ? m.ao[q] : o.ao ? o.ao(x, y, z) : 1;   // below zero: deep inside a sleeve or trouser leg
      this.ao.push(own <= 0 ? own : own * (this.shade && !o.bright ? this.shade(px, py, pz, v.x, v.y, v.z) : 1));
      if (o.suit) { this.pal.push(SUIT, SUIT); this.cut.push(...o.suit(x, y, z)); }
      else { this.pal.push(SLOT[o.a], SLOT[o.b ?? o.a]); this.cut.push(o.cut ? o.cut(x, y, z) : -1, ...(o.band ? o.band(x, y, z) : [0, 0, 0])); }
      if (fixed) { this.si.push(...fixed); this.sw.push(1, 0, 0, 0); }
      else if (this.names) { const w = o.weights(x, y, z, q); for (let e = 0; e < 4; e++) { this.si.push(w[e] ? this.names.indexOf(w[e][0]) : 0); this.sw.push(w[e] ? w[e][1] : 0); } }
    }
    const flip = M && M.determinant() < 0;
    for (let q = 0; q < m.idx.length; q += 3) this.i.push(base + m.idx[q], base + m.idx[q + (flip ? 2 : 1)], base + m.idx[q + (flip ? 1 : 2)]);
    return this;
  }
  shape(g, o) { const idx = g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i); this.add({ pos: g.attributes.position.array, nor: g.attributes.normal.array, idx }, o); g.dispose(); return this; }
  // Finished part at both levels of detail: { near, group }.
  pack() { for (const n of ['p', 'n', 'pal', 'cut', 'ao', 'sw']) this[n] = Float32Array.from(this[n]); this.si = Uint16Array.from(this.si); this.i = Uint32Array.from(this.i); const [near, group] = lighten(this); return { near, group }; }
  // A loose piece of a vehicle. Each level is a geometry that knows the other one.
  build() { const k = this.pack(), levels = { near: join([k.near]), group: join([k.group]) }; levels.near.levels = levels.group.levels = levels; return levels.near; }
}

// Glue finished parts together. This is a plain copy, so swapping one part of an avatar costs almost nothing.
export function join(parts) {
  const total = k => parts.reduce((n, p) => n + p[k].length, 0), g = new THREE.BufferGeometry(), skinned = !!parts[0].names;
  const pack = (k, size, T, A) => { const a = new T(total(k)); let o = 0; for (const p of parts) { a.set(p[k], o); o += p[k].length; } return new A(a, size); };
  for (const [name, k, size] of [['position', 'p', 3], ['normal', 'n', 3], ['pal', 'pal', 2], ['cuts', 'cut', 4], ['ao', 'ao', 1]]) g.setAttribute(name, pack(k, size, Float32Array, THREE.BufferAttribute));
  if (skinned) { g.setAttribute('skinIndex', pack('si', 4, Uint16Array, THREE.BufferAttribute)); g.setAttribute('skinWeight', pack('sw', 4, Float32Array, THREE.BufferAttribute)); }
  const idx = new Uint32Array(total('i')); let o = 0, base = 0; for (const p of parts) { for (const v of p.i) idx[o++] = v + base; base += p.p.length / 3; }
  g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}

// Straight tube between two points.
export function rod(a, b, r1, r2 = r1, seg = 14, cap = false) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r1, d.length(), seg, 1, !cap);
  g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
  return g;
}
export function curve(pts, r, n = 40, seg = 10, round = false) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), n, r, seg, false); if (!round) return g;
  // Taper the last ring at each end to a rounded tip.
  const p = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3(), ring = i => { c.set(0, 0, 0); for (let j = 0; j < seg; j++) c.add(v.fromBufferAttribute(p, i * (seg + 1) + j)); return c.divideScalar(seg); };
  for (const [i, k] of [[0, 0.05], [1, 0.75], [n - 1, 0.75], [n, 0.05]]) { ring(i); for (let j = 0; j <= seg; j++) { v.fromBufferAttribute(p, i * (seg + 1) + j).sub(c).multiplyScalar(k).add(c); p.setXYZ(i * (seg + 1) + j, v.x, v.y, v.z); } }
  return g;
}
