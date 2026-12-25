// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Small sculpting kit: shapes are distance functions blended together, then turned into a mesh.
import { len3 } from './maths.js';
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);

export const ball = (c, r) => (x, y, z) => len3(x - c[0], y - c[1], z - c[2]) - r;
export const egg = (c, r) => (x, y, z) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = len3(a, b, d), k1 = len3(a / r[0], b / r[1], d / r[2]);
  return k1 < 1e-9 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
};
export const box = (c, h, r) => (x, y, z) => {
  const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r;
  return len3(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r;
};
// Tapered capsule from a to b.
export const limb = (a, b, r1, r2) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (px, py, pz) => {
    const x = px - a[0], y0 = py - a[1], z0 = pz - a[2], y = x * bx + y0 * by + z0 * bz, z = y - l2;
    const cx = x * l2 - bx * y, cy = y0 * l2 - by * y, cz = z0 * l2 - bz * y, x2 = cx * cx + cy * cy + cz * cz, y2 = y * y * l2, z2 = z * z * l2, k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  };
};
export const blend = (k, ...fs) => (x, y, z) => { let d = fs[0](x, y, z); for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y, z), k); return d; };

const E = 0.0012;
export function gradient(f, x, y, z) {
  const a = f(x + E, y, z) - f(x - E, y, z), b = f(x, y + E, z) - f(x, y - E, z), c = f(x, y, z + E) - f(x, y, z - E), n = len3(a, b, c) || 1;
  return [a / n, b / n, c / n];
}

// Surface nets, then each vertex is pulled onto the true surface. `rough` shuffles vertices for a hand-cut low-poly look.
export function mesh(f, lo, hi, cell, rough = 0) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 3), o = lo.map(v => v - cell), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  const S = 5, far = S * cell * 1.5;                   // blocks whose centre is far from the surface get one value
  for (let k = 0; k < nz; k += S) for (let j = 0; j < ny; j += S) for (let i = 0; i < nx; i += S) {
    const c = f(o[0] + (i + 2) * cell, o[1] + (j + 2) * cell, o[2] + (k + 2) * cell), skip = Math.abs(c) > far;
    for (let w = k; w < Math.min(nz, k + S); w++) for (let v = j; v < Math.min(ny, j + S); v++) for (let u = i; u < Math.min(nx, i + S); u++) F[id(u, v, w)] = skip ? c : f(o[0] + u * cell, o[1] + v * cell, o[2] + w * cell);
  }
  const at = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], idx = [];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0, mask = 0; const v = [];
    for (let q = 0; q < 8; q++) { v[q] = F[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v[q] < 0) mask |= 1 << q; }
    if (!mask || mask === 255) continue;
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) { if (a & b) continue; const e = a | b; if ((v[a] < 0) === (v[e] < 0)) continue; const t = v[a] / (v[a] - v[e]); sx += (a & 1) + (b === 1 ? t : 0); sy += ((a >> 1) & 1) + (b === 2 ? t : 0); sz += (a >> 2) + (b === 4 ? t : 0); c++; }
    let x = o[0] + (i + sx / c) * cell, y = o[1] + (j + sy / c) * cell, z = o[2] + (k + sz / c) * cell;
    if (rough) { x += rnd() * rough * cell; y += rnd() * rough * cell; z += rnd() * rough * cell; }
    for (let q = 0; q < 3; q++) { const d = f(x, y, z), g = gradient(f, x, y, z), m = Math.max(-cell, Math.min(cell, d)); x -= g[0] * m; y -= g[1] * m; z -= g[2] * m; }
    at[id(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(...gradient(f, x, y, z));
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = F[id(i, j, k)] < 0;
    if (s !== F[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !s);
    if (s !== F[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !s);
    if (s !== F[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !s);
  }
  return { pos, nor, idx };
}
