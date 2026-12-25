// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Makes finished parts lighter. Points are removed one at a time, but only where nobody could see the difference:
// the shape, its shading, its colour lines and the way it bends all have to stay within a set tolerance.
// Points are never moved, so everything stored on the ones that stay is still exact.
import { len3 } from './maths.js';

// d: shape, in metres. n: shading, in radians. ao: contact shading. w: share of a bone. span: most a single edge may change bone. c: colour lines, in metres.
export const DETAIL = {
  near: { d: 0.0006, n: 0.10, ao: 0.07, w: 0.04, span: 0.40, c: 0.0010 },    // one person filling the screen
  group: { d: 0.0020, n: 0.24, ao: 0.16, w: 0.09, span: 0.60, c: 0.0035 },   // several people side by side
};
const SIZE = { p: 3, n: 3, pal: 2, cut: 4, ao: 1, si: 4, sw: 4 };

export function lighten(k, levels = Object.values(DETAIL)) {
  const { p, n, pal, cut, ao, si, sw } = k, N = p.length / 3, bones = si?.length > 0;
  /* ---------- join points that are the same, and hold on to seams ---------- */
  const rep = new Int32Array(N), lock = new Uint8Array(N), spots = new Map();
  const same = (a, b) => { if (pal[a * 2] !== pal[b * 2] || pal[a * 2 + 1] !== pal[b * 2 + 1] || Math.abs(ao[a] - ao[b]) > 0.05) return false; let dot = 0; for (let e = 0; e < 3; e++) dot += n[a * 3 + e] * n[b * 3 + e]; if (dot < 0.98) return false; for (let e = 0; e < 4; e++) if (Math.abs(cut[a * 4 + e] - cut[b * 4 + e]) > 1e-3) return false; return true; };
  const next = new Int32Array(N).fill(-1);             // points in the same spot, chained together
  for (let v = 0; v < N; v++) {
    const key = (Math.round(p[v * 3] * 2e4) * 131072 + Math.round(p[v * 3 + 1] * 2e4)) * 131072 + Math.round(p[v * 3 + 2] * 2e4), first = spots.get(key); rep[v] = v;
    if (first === undefined) { spots.set(key, v); continue; } let twin = first; while (twin >= 0 && !same(twin, v)) twin = next[twin];
    if (twin >= 0) rep[v] = twin; else { next[v] = next[first]; next[first] = v; for (let u = first; u >= 0; u = next[u]) lock[u] = 1; }
  }
  const T = [], none = [], near = Array.from({ length: N }, (_, v) => rep[v] === v ? [] : none);
  for (let t = 0; t < k.i.length; t += 3) { const a = rep[k.i[t]], b = rep[k.i[t + 1]], c = rep[k.i[t + 2]]; if (a === b || b === c || a === c) continue; const id = T.length / 3; T.push(a, b, c); near[a].push(id); near[b].push(id); near[c].push(id); }
  const live = new Uint8Array(T.length / 3).fill(1), gone = new Uint8Array(N), rim = new Uint8Array(N);

  /* ---------- how far each point may drift from the planes around it ---------- */
  const Q = new Float64Array(N * 10), W = new Float64Array(N);
  const plane = (v, a, b, c, d, w) => { const o = v * 10; Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d; };
  const drift = (u, v) => { const o = u * 10, q = v * 10, x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2], g = e => Q[o + e] + Q[q + e]; return Math.sqrt(Math.max(0, g(0) * x * x + 2 * g(1) * x * y + 2 * g(2) * x * z + 2 * g(3) * x + g(4) * y * y + 2 * g(5) * y * z + 2 * g(6) * y + g(7) * z * z + 2 * g(8) * z + g(9)) / (W[u] + W[v])); };
  const A = [0, 0, 0], face = (a, b, c) => { const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]; A[0] = uy * vz - uz * vy; A[1] = uz * vx - ux * vz; A[2] = ux * vy - uy * vx; return len3(A[0], A[1], A[2]); };
  const edges = new Map();
  for (let t = 0; t < live.length; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], l = face(a, b, c); if (l < 1e-14) { live[t] = 0; continue; }
    const x = A[0] / l, y = A[1] / l, z = A[2] / l, d = -(x * p[a * 3] + y * p[a * 3 + 1] + z * p[a * 3 + 2]); for (const v of [a, b, c]) { plane(v, x, y, z, d, l); W[v] += l; }
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { const key = u < v ? u * N + v : v * N + u, e = edges.get(key); e ? e.push(t) : edges.set(key, [t]); }
  }
  for (const [key, ts] of edges) {
    const u = Math.floor(key / N), v = key % N; if (ts.length === 2) continue; if (ts.length > 2) { lock[u] = lock[v] = 1; continue; }
    rim[u] = rim[v] = 1; const t = ts[0]; face(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); const nx = A[0], ny = A[1], nz = A[2], ex = p[v * 3] - p[u * 3], ey = p[v * 3 + 1] - p[u * 3 + 1], ez = p[v * 3 + 2] - p[u * 3 + 2], x = ey * nz - ez * ny, y = ez * nx - ex * nz, z = ex * ny - ey * nx, l = len3(x, y, z) || 1, w = (ex * ex + ey * ey + ez * ez) * 4;
    for (const s of [u, v]) plane(s, x / l, y / l, z / l, -(x * p[u * 3] + y * p[u * 3 + 1] + z * p[u * 3 + 2]) / l, w);
  }

  /* ---------- may point u slide onto its neighbour v? ---------- */
  const mark = new Int32Array(N); let stamp = 0;
  const share = (a, b) => { let s = 0; for (let e = 0; e < 4; e++) { const w = sw[a * 4 + e]; if (w) for (let f = 0; f < 4; f++) if (si[b * 4 + f] === si[a * 4 + e] && sw[b * 4 + f]) s += Math.min(w, sw[b * 4 + f]); } return s; };
  const may = (u, v, L) => {
    // The two may share only the corners of the triangles between them, or the surface would fold shut.
    stamp++; let between = 0, common = 0; for (const t of near[u]) if (live[t]) for (let e = 0; e < 3; e++) mark[T[t * 3 + e]] = stamp;
    const seen = stamp; stamp++; for (const t of near[v]) if (live[t]) { let has = false; for (let e = 0; e < 3; e++) if (T[t * 3 + e] === u) has = true; if (has) between++; for (let e = 0; e < 3; e++) { const x = T[t * 3 + e]; if (x !== u && x !== v && mark[x] === seen) { mark[x] = stamp; common++; } } }
    if (common !== between || between > 2 || (rim[u] && (!rim[v] || between !== 1))) return false;
    let count = 0; for (const t of near[u]) {
      if (!live[t]) continue; const i = T[t * 3], j = T[t * 3 + 1], l = T[t * 3 + 2]; if (i === v || j === v || l === v) continue;
      const s0 = face(i, j, l), ox = A[0], oy = A[1], oz = A[2], a = i === u ? v : i, b = j === u ? v : j, c = l === u ? v : l, s1 = face(a, b, c), nx = A[0], ny = A[1], nz = A[2]; if (s1 < 1e-12 || ox * nx + oy * ny + oz * nz < 0.5 * s0 * s1) return false;
      // Never against its own shading, never a needle, never one edge across a whole joint.
      let long = 0; for (const q of [a, b, c]) { if (n[q * 3] * nx + n[q * 3 + 1] * ny + n[q * 3 + 2] * nz < 0.25 * s1) return false; if (q === v) continue; const e = reach(q, v) ** 2; long = Math.max(long, e); if (bones && e > 0.0002 && 1 - share(q, v) > L.span) return false; }
      if (s1 < 0.10 * long) return false;
      const o = count++ * 14, x = p[a * 3], y = p[a * 3 + 1], z = p[a * 3 + 2]; F[o] = t; F[o + 1] = a; F[o + 2] = b; F[o + 3] = c; F[o + 4] = nx; F[o + 5] = ny; F[o + 6] = nz; F[o + 7] = s1; F[o + 8] = p[b * 3] - x; F[o + 9] = p[b * 3 + 1] - y; F[o + 10] = p[b * 3 + 2] - z; F[o + 11] = p[c * 3] - x; F[o + 12] = p[c * 3 + 1] - y; F[o + 13] = p[c * 3 + 2] - z;
    }
    // Every point ever removed here has to look right on the new triangles, not only this one, so small errors cannot add up.
    move.length = 0; if (!count) return rim[u] === 1; if (!fits(u, count, L)) return false; for (const t of near[u]) if (live[t]) for (const q of lost[t]) if (!fits(q, count, L)) return false;
    return true;
  };
  const F = new Float64Array(14 * 64), move = [], lost = Array.from({ length: live.length }, () => []);
  const fits = (u, count, L) => {
    const x = p[u * 3], y = p[u * 3 + 1], z = p[u * 3 + 2]; let best = -9, at = 0, wa = 0, wb = 0, wc = 0;
    for (let o = 0; o < count * 14; o += 14) {
      const a = F[o + 1] * 3, px = x - p[a], py = y - p[a + 1], pz = z - p[a + 2], nx = F[o + 4], ny = F[o + 5], nz = F[o + 6], s2 = F[o + 7] ** 2, g = ((py * F[o + 13] - pz * F[o + 12]) * nx + (pz * F[o + 11] - px * F[o + 13]) * ny + (px * F[o + 12] - py * F[o + 11]) * nz) / s2, h = ((F[o + 9] * pz - F[o + 10] * py) * nx + (F[o + 10] * px - F[o + 8] * pz) * ny + (F[o + 8] * py - F[o + 9] * px) * nz) / s2, low = Math.min(1 - g - h, g, h);
      if (low > best) { best = low; at = o; wa = 1 - g - h; wb = g; wc = h; }
    }
    if (best < 0) { wa = Math.max(0, wa); wb = Math.max(0, wb); wc = Math.max(0, wc); const s = wa + wb + wc; wa /= s; wb /= s; wc /= s; }
    const a = F[at + 1], b = F[at + 2], c = F[at + 3], mix = (d, k, e) => d[a * k + e] * wa + d[b * k + e] * wb + d[c * k + e] * wc;
    if (len3(mix(p, 3, 0) - x, mix(p, 3, 1) - y, mix(p, 3, 2) - z) > L.d * (best < -0.05 ? 2 : 1.05) && Math.abs((x - p[a * 3]) * F[at + 4] + (y - p[a * 3 + 1]) * F[at + 5] + (z - p[a * 3 + 2]) * F[at + 6]) > L.d * F[at + 7]) return false;
    const X = mix(n, 3, 0), Y = mix(n, 3, 1), Z = mix(n, 3, 2), m = len3(X, Y, Z) || 1; if (len3(X / m - n[u * 3], Y / m - n[u * 3 + 1], Z / m - n[u * 3 + 2]) > L.n || Math.abs(mix(ao, 1, 0) - ao[u]) > L.ao) return false;
    for (let e = 0; e < 4; e++) { const w = cut[u * 4 + e], r = Math.max(Math.abs(cut[a * 4 + e] - w), Math.abs(cut[b * 4 + e] - w), Math.abs(cut[c * 4 + e] - w)); if (r > 1e-6 && Math.abs(mix(cut, 4, e) - w) * Math.max(reach(u, a), reach(u, b), reach(u, c)) > L.c * r) return false; }
    if (bones) for (let e = 0; e < 4; e++) { const w = sw[u * 4 + e], i = si[u * 4 + e]; if (w && Math.abs(w - hold(a, i) * wa - hold(b, i) * wb - hold(c, i) * wc) > L.w) return false; }
    move.push(u, F[at]); return true;
  };
  const reach = (a, b) => len3(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]), hold = (v, b) => { let s = 0; for (let e = 0; e < 4; e++) if (si[v * 4 + e] === b) s += sw[v * 4 + e]; return s; };

  /* ---------- cheapest first, in rounds ---------- */
  const todo = new Uint8Array(N), used = new Uint8Array(N), list = new Int32Array(N), cost = new Float64Array(N * 4), to = new Int32Array(N * 4), ways = new Uint8Array(N), out = [];
  for (const L of levels) {
    todo.fill(1);
    for (let round = 0; round < 30; round++) {
      let size = 0;
      for (let u = 0; u < N; u++) {
        if (!todo[u] || gone[u] || lock[u] || rep[u] !== u || !near[u].length) continue; let m = 0; const o = u * 4; stamp++;
        // The four cheapest neighbours to slide onto, best first. Short moves win ties.
        for (const t of near[u]) if (live[t]) for (let e = 0; e < 3; e++) {
          const v = T[t * 3 + e]; if (v === u || mark[v] === stamp) continue; mark[v] = stamp; const c = drift(u, v); if (c >= L.d) continue; const w = c + reach(u, v) * 0.004;
          let q = m < 4 ? m++ : 4; while (q > 0 && cost[o + q - 1] > w) { if (q < 4) { cost[o + q] = cost[o + q - 1]; to[o + q] = to[o + q - 1]; } q--; } if (q < 4) { cost[o + q] = w; to[o + q] = v; }
        }
        ways[u] = m; if (m) list[size++] = u; else todo[u] = 0;
      }
      if (!size) break; const order = list.subarray(0, size).sort((a, b) => cost[a * 4] - cost[b * 4]), most = Math.max(cost[order[Math.floor(size * 0.6)] * 4] * 1.4, L.d * 0.2); used.fill(0); let done = 0;
      for (const u of order) {
        if (cost[u * 4] > most) break; if (used[u]) continue; let wait = false, v = -1; for (let e = 0; e < ways[u]; e++) { const q = to[u * 4 + e]; if (used[q] || gone[q]) { wait = true; continue; } if (may(u, q, L)) { v = q; break; } }
        if (v < 0) { if (!wait) todo[u] = 0; continue; }
        for (let e = 0; e < 10; e++) Q[v * 10 + e] += Q[u * 10 + e]; W[v] += W[u]; gone[u] = 1; used[v] = 1; done++;
        const keep = []; for (const t of near[v]) if (live[t]) { if (T[t * 3] === u || T[t * 3 + 1] === u || T[t * 3 + 2] === u) live[t] = 0; else keep.push(t); }
        for (const t of near[u]) if (live[t]) { for (let e = 0; e < 3; e++) { if (T[t * 3 + e] === u) T[t * 3 + e] = v; todo[T[t * 3 + e]] = 1; } keep.push(t); } near[v] = keep; for (const t of near[u]) lost[t] = []; for (let e = 0; e < move.length; e += 2) lost[move[e + 1]].push(move[e]); near[u] = [];
      }
      if (!done && most >= cost[order[size - 1] * 4]) break;
    }
    out.push(copy());
  }
  function copy() {
    const id = new Int32Array(N).fill(-1), order = [], idx = []; for (let t = 0; t < live.length; t++) if (live[t]) for (let e = 0; e < 3; e++) { const v = T[t * 3 + e]; if (id[v] < 0) { id[v] = order.length; order.push(v); } idx.push(id[v]); }
    const r = { ...k, i: Uint32Array.from(idx) }; for (const a in SIZE) { if (!k[a]) continue; const s = SIZE[a], from = k[a], to = new from.constructor(from.length ? order.length * s : 0); if (from.length) order.forEach((v, q) => { for (let e = 0; e < s; e++) to[q * s + e] = from[v * s + e]; }); r[a] = to; } return r;
  }
  return out;
}
