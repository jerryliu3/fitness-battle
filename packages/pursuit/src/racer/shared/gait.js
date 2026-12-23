// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
// Running gait. Swing follows measured joint angles; stance is solved from a foot that is locked to the road.
// Reference curves: Frontiers in Sports and Active Living 2025, 1560756, figure 2, runners aged 19-35 at about 2.9 m/s.
// Everything is in leg lengths and cycle fractions, so any body gets the same run.
import { DEG, clamp, smooth } from './maths.js';

export const DUTY = 0.365, STRIDE = 2.60;            // share of the cycle a foot is planted; road covered per two steps, in leg lengths
export const FOOT = { heel: -0.056, toe: 0.160 };    // contact points of the shoe, ahead of the ankle, for foot size 1

// Smooth curve through keys [x, y, slope?]. Missing slopes come from the neighbours (one-sided at the ends).
export function curve(keys) {
  const m = keys.map((k, i) => k[2] ?? (() => { const a = keys[i - 1], b = keys[i + 1], l = a && (k[1] - a[1]) / (k[0] - a[0]), r = b && (b[1] - k[1]) / (b[0] - k[0]); return !a ? r : !b ? l : l * r <= 0 ? 0 : 0.5 * (l + r); })());
  return x => { let i = 0; while (i < keys.length - 2 && x > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = clamp((x - a[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * h * m[i + 1]; };
}

// Height of the pelvis above its lowest point: sinks after landing, rises into push-off, then falls freely.
const RISE = curve([[0, 0.022, -0.40], [0.15, 0, 0], [0.33, 0.042, 0.20], [0.415, 0.050, 0], [0.5, 0.022, -0.40]]);
export const rise = ph => RISE((ph % 0.5 + 0.5) % 0.5);

// Foot pitch while planted, toe-down positive: heel first, flat, then rolling up over the toes.
const LAND = -11, OFF = 64;
export function stancePitch(t) { return t < 0.17 ? LAND * (1 - smooth(-0.12, 0.17, t)) / (1 - smooth(-0.12, 0.17, 0)) : OFF * Math.pow(clamp((t - 0.40) / 0.60, 0, 1), 1.75); }
const toeBend = p => p > 0 ? 34 * Math.tanh(p / 34) : p * 0.4;

const turn = (z, y, a) => [z * Math.cos(a) + y * Math.sin(a), -z * Math.sin(a) + y * Math.cos(a)];

export function makeGait(body) {
  const L = body.leg, q = body.d.foot / L, a = body.d.ankle / L, heel = [FOOT.heel * q, -a], ball = [body.ball.z / L, -a], toe = (FOOT.toe * q) - ball[0], l1 = body.d.thigh / L, l2 = body.d.shin / L;
  let HIP = 0.938 + a; const LEAD = 0.29;                 // lowest hip height; how far ahead of the hip the ankle is when the foot is flat at landing
  // Planted foot, measured from the hip centre line. The road moves back at constant speed.
  const stance = ph => {
    const deg = stancePitch(ph / DUTY), p = deg * DEG, z0 = LEAD - STRIDE * ph;
    if (deg < 0) { const h = turn(...heel, p); return { z: z0 + heel[0] - h[0], y: -h[1], p, b: toeBend(deg) * DEG }; }
    const bend = toeBend(deg) * DEG, t = turn(toe, 0, p - bend), b = turn(...ball, p);
    return { z: z0 + ball[0] + toe - t[0] - b[0], y: -t[1] - b[1], p, b: bend };
  };
  // Joint angles that reach an ankle position. `up` is where the hip joint sits relative to the pelvis centre.
  const solve = (z, dy) => { const r = Math.min(Math.hypot(z, dy), 0.998), dir = Math.atan2(z, -dy), k = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - r * r) / (2 * l1 * l2), -1, 1)), t = dir + Math.asin(clamp(l2 * Math.sin(k) / r, -1, 1)); return { t, k, r }; };
  // Bodies with small feet for their legs run a touch lower, so the push-off leg never has to stretch.
  for (const most = () => { let m = 0; for (let i = 0; i <= 120; i++) { const ph = DUTY * i / 120, s = stance(ph); m = Math.max(m, Math.hypot(s.z, s.y - HIP - rise(ph))); } return m; }; most() > 0.9968;) HIP -= 0.0005;
  const hipY = ph => HIP + rise(ph);
  const angles = ph => { const s = stance(ph), j = solve(s.z, s.y - hipY(ph)); return { t: j.t / DEG, k: j.k / DEG, d: -(s.p + j.t - j.k) / DEG, b: s.b / DEG, r: j.r }; };
  const e = 0.002, slopes = (ph, s) => { const A = angles(ph), B = angles(ph + s * e); return ['t', 'k', 'd', 'b'].map(n => (B[n] - A[n]) / (s * e)); };
  const off = angles(DUTY), on = angles(0), so = slopes(DUTY, -1), sn = slopes(0, 1);
  const thigh = curve([[DUTY, off.t, so[0]], [0.41, -21.5, 0], [0.50, -12], [0.60, 10], [0.70, 30], [0.79, 37, 0], [0.90, 32], [1, on.t, sn[0]]]);
  const knee = curve([[DUTY, off.k, so[1]], [0.42, 25], [0.50, 64], [0.57, 91], [0.635, 101, 0], [0.70, 91], [0.75, 76], [0.80, 56], [0.90, 21], [0.96, on.k - 3, 0], [1, on.k, sn[1]]]);
  const ankle = curve([[DUTY, off.d, so[2]], [0.41, off.d - 4, 0], [0.52, off.d + 4], [0.68, -6], [0.82, 1], [0.93, on.d + 1], [1, on.d, sn[2]]]);
  const bend = curve([[DUTY, off.b, so[3]], [0.46, 4], [0.55, 0, 0], [0.90, 0, 0], [1, on.b, sn[3]]]);
  // Ankle position, foot pitch and toe bend for one leg at phase 0..1, relative to a level hip.
  const at = ph => {
    if (ph <= DUTY) return stance(ph);
    const t = thigh(ph) * DEG, k = knee(ph) * DEG, s = t - k;
    return { z: l1 * Math.sin(t) + l2 * Math.sin(s), y: hipY(ph) - l1 * Math.cos(t) - l2 * Math.cos(s), p: -s - ankle(ph) * DEG, b: bend(ph) * DEG };
  };
  const N = 720, table = Array.from({ length: N + 1 }, (_, i) => at(i / N)); table[N] = table[0];
  return {
    L, hipY: ph => hipY(ph) * L, angles, off, on,
    leg(ph) { if (ph <= DUTY) { const s = stance(ph); return { z: s.z * L, y: s.y * L, p: s.p, b: s.b }; } const u = ph * N, i = Math.min(N - 1, Math.floor(u)), f = u - i, A = table[i], B = table[i + 1], m = n => A[n] + (B[n] - A[n]) * f; return { z: m('z') * L, y: m('y') * L, p: m('p'), b: m('b') }; },
    joints(ph) { return ph <= DUTY ? angles(ph) : { t: thigh(ph), k: knee(ph), d: ankle(ph), b: bend(ph) }; },
  };
}
