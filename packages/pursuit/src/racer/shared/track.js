// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// A closed 400 m circuit defined by curvature, so bends always ease in and out.
// The second half is the first half turned 180 degrees, which closes the loop exactly.
import { clamp, lerp, DEG } from './maths.js';

const STEP = 0.25, HALF_WIDTH = 4.2;
const PLAN = [[52, 0], [null, 1 / 25, 122], [6, 0], [null, -1 / 30, -52], [12, 0], [null, 1 / 27, 110]];   // [metres, curvature, degrees]

export function makeTrack(lapLength = 400) {
  const parts = PLAN.map(([m, k, deg]) => [m ?? Math.abs(deg * DEG / k), k]);
  const scale = lapLength / 2 / parts.reduce((t, p) => t + p[0], 0);
  const n = Math.round(lapLength / 2 / STEP), raw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = (i + 0.5) * STEP / scale, j = 0;
    while (m > parts[j][0] && j < parts.length - 1) m -= parts[j++][0];
    raw[i] = parts[j][1] / scale;
  }
  // Two box blurs give a smooth ramp about 16 m long into every bend.
  const blur = src => { const r = Math.round(4 / STEP), out = new Float64Array(n); for (let i = 0; i < n; i++) { let t = 0; for (let d = -r; d <= r; d++) t += src[(i + d + n) % n]; out[i] = t / (2 * r + 1); } return out; };
  const k = blur(blur(raw)), turn = k.reduce((t, x) => t + x * STEP, 0);
  for (let i = 0; i < n; i++) k[i] *= Math.PI / turn;

  const N = n * 2, P = [];
  let x = 0, z = 0, h = 0;
  for (let i = 0; i < N; i++) {
    const c = k[i % n], bank = clamp(c * 130 * DEG, -5 * DEG, 5 * DEG);
    P.push({ s: i * STEP, x, z, h, k: (k[(i - 1 + n) % n] + c) / 2, bank, y: HALF_WIDTH * Math.sin(Math.abs(bank)) });
    const mid = h - c * STEP / 2;
    x += Math.sin(mid) * STEP; z += Math.cos(mid) * STEP; h -= c * STEP;
  }
  const gap = Math.hypot(x, z), cx = P.reduce((t, p) => t + p.x, 0) / N, cz = P.reduce((t, p) => t + p.z, 0) / N;
  for (const p of P) { p.x -= cx; p.z -= cz; }

  return {
    points: P, length: lapLength, halfWidth: HALF_WIDTH, step: STEP, closureGap: gap, centre: [cx, cz],
    at(s) {
      const u = ((s % lapLength) + lapLength) % lapLength / STEP, i = Math.floor(u) % N, t = u - Math.floor(u);
      const a = P[i], b = P[(i + 1) % N], bh = i === N - 1 ? b.h - Math.PI * 2 : b.h;
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), h: lerp(a.h, bh, t), k: lerp(a.k, b.k, t), bank: lerp(a.bank, b.bank, t) };
    },
  };
}
