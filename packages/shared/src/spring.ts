/**
 * Analytic critically damped spring and frame-rate-independent smoothing helpers.
 * Produces identical trajectories at 30, 60, and 120 Hz without overshoot or
 * velocity resets when a moving target changes mid-flight.
 */

export const MAX_FRAME_DT_SECONDS = 0.1;

/** Convert a millisecond delta to clamped seconds `[0, maxDt]` so backgrounding never teleports. */
export function clampDt(deltaMs: number, maxDt = MAX_FRAME_DT_SECONDS): number {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0;
  return Math.min(maxDt, deltaMs / 1000);
}

/** Frame-rate-independent exponential smoothing (`halfLife` in seconds). */
export function expSmooth(
  current: number,
  target: number,
  dt: number,
  halfLife: number,
): number {
  if (dt <= 0) return current;
  if (halfLife <= 1e-5) return target;
  return current + (target - current) * (1 - 2 ** (-dt / halfLife));
}

/** Return the target angle (degrees) equivalent to `target` closest to `from`. */
export function unwrapAngleDeg(from: number, target: number): number {
  return from + ((((target - from) % 360) + 540) % 360) - 180;
}

/** Return the target angle (radians) equivalent to `target` closest to `from`. */
export function unwrapAngleRad(from: number, target: number): number {
  const tau = Math.PI * 2;
  return from + ((((target - from) % tau) + tau * 1.5) % tau) - Math.PI;
}

/** Exact critically damped spring (`halfLife` in seconds). */
export class Spring {
  x: number;
  v = 0;
  halfLife: number;

  constructor(initial = 0, halfLife = 0.15) {
    this.x = initial;
    this.halfLife = halfLife;
  }

  to(target: number, dt: number, halfLife = this.halfLife): number {
    if (dt <= 0) return this.x;
    if (halfLife <= 1e-5) {
      this.x = target;
      this.v = 0;
      return this.x;
    }
    const y = (2 * Math.LN2) / halfLife;
    const j0 = this.x - target;
    const j1 = this.v + j0 * y;
    const e = Math.exp(-y * dt);
    this.x = e * (j0 + j1 * dt) + target;
    this.v = e * (this.v - j1 * y * dt);
    return this.x;
  }

  set(value: number): number {
    this.x = value;
    this.v = 0;
    return value;
  }

  atRest(target: number, eps = 1e-4): boolean {
    return Math.abs(this.x - target) <= eps && Math.abs(this.v) <= eps;
  }
}
