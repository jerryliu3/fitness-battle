/**
 * Even vsync-aligned frame pacing (`Beat`) and spare-time budgeting (`Spare`).
 *
 * Adapted from avatar-race-app 3 (`phone/src/race/beat.ts`):
 * - `Beat` infers the display refresh period (`every` ms) and advances animation
 *   time in whole refresh steps so uneven JS callback jitter does not cause micro-stutter.
 *   With `cap = true` (recommended on native mobile), 120 Hz ProMotion screens are
 *   capped to ~60 fps so phones stay cool and avoid thermal throttling, while 90 Hz
 *   screens stay at 90 fps.
 * - `Spare` tracks average frame draw time and budgets leftover milliseconds for
 *   incremental background work (asset/tile prep) without dropping frames.
 */

const FRAME_60_MS = 1000 / 60;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export class Beat {
  /** Estimated display refresh interval in ms (clamped between 6.5 ms and 17.5 ms). */
  every = FRAME_60_MS;

  private odd = 0;
  private shown = 0;
  private behind = 0;
  private last = 0;
  private drawn = 0;
  private readonly cap: boolean;

  constructor(cap = false) {
    this.cap = cap;
  }

  /** Reset after a pause/background switch so the next frame does not count the gap. */
  rest(): void {
    this.last = 0;
    this.drawn = 0;
  }

  /**
   * Call once per `requestAnimationFrame(time)`.
   * Returns the smoothed monotonic time (ms) to render, or `null` if this refresh
   * should be skipped to stay within the 60 Hz thermal cap.
   */
  at(time: number): number | null {
    const gap = time - this.last;
    this.last = time;
    if (gap > 0 && gap < 100) {
      const n = Math.max(1, Math.round(gap / this.every));
      const one = gap / n;
      this.odd += (Math.abs(one / this.every - 1) * n - this.odd) * 0.05;
      if (one < this.every * 1.25) {
        this.every = clamp(this.every + (one - this.every) * 0.04, 6.5, 17.5);
      }
    }

    if (!this.drawn) {
      this.drawn = time;
      this.behind = 0;
      this.shown = Math.max(time, this.shown);
      return this.shown;
    }

    const went = time - this.drawn;
    if (
      this.cap &&
      went < (Math.floor(FRAME_60_MS / this.every + 0.25) - 0.5) * this.every
    ) {
      return null;
    }
    this.drawn = time;

    if (went > 100 || this.odd > 0.2) {
      const all = Math.max(1, went + this.behind);
      this.behind = 0;
      this.shown += all;
      return this.shown;
    }

    let n = Math.max(1, Math.round(went / this.every));
    const far = this.behind + went - n * this.every;
    if (far > this.every) n++;
    else if (far < -this.every && n > 1) n--;
    const step = n * this.every;
    this.behind += went - step;
    const fix = clamp(this.behind * 0.05, -0.4, 0.4);
    this.behind -= fix;
    this.shown += step + fix;
    return this.shown;
  }
}

export class Spare {
  /** Smoothed draw time (ms) excluding spare work. */
  usual = 8;
  /** Budget (ms) available for spare work in the current frame. */
  total = 6;
  private used = 0;

  start(): void {
    this.used = 0;
  }

  /** Allocate a bounded slice of remaining frame headroom to incremental work. */
  give(work: (budgetMs: number) => void, maxMs: number, now = () => performance.now()): void {
    const t = now();
    work(clamp((this.total - this.used) * 0.6, 0.7, maxMs));
    this.used += now() - t;
  }

  /** Record total frame duration (ms) to adapt future spare-time budgets. */
  end(tookMs: number): void {
    this.usual += (Math.min(40, tookMs - this.used) - this.usual) * 0.08;
    this.total = clamp(13 - this.usual, 2.5, 9);
  }
}
