// Copied from the builder by tools/bring-over.mjs. Change it there, not here.
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Exact critically damped spring. Same result at 30, 60 or 120 fps.
export class Spring {
  constructor(x = 0, halfLife = 0.15) { this.x = x; this.v = 0; this.halfLife = halfLife; }
  to(target, dt, halfLife = this.halfLife) {
    const y = (2 * Math.LN2) / Math.max(halfLife, 1e-5);
    const j0 = this.x - target, j1 = this.v + j0 * y, e = Math.exp(-y * dt);
    this.x = e * (j0 + j1 * dt) + target;
    this.v = e * (this.v - j1 * y * dt);
    return this.x;
  }
  set(x) { this.x = x; this.v = 0; return x; }
}
// Length of a vector. Much faster than Math.hypot, which matters when a shape is sampled a million times.
export const len2 = (a, b) => Math.sqrt(a * a + b * b), len3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
