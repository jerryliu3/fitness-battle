import { dayKey } from "./timezone";

/** Minimum unsynced window before showing gap chrome (avoids hairline artifacts). */
export const HOME_RHYTHM_SYNC_MIN_GAP_MINUTES = 5;

/** Delay before frosted gap + spinner appear on slow syncs. */
export const HOME_RHYTHM_SYNC_UI_DELAY_MS = 275;

/** Catch-up sweep duration when fresh home data lands. */
export const HOME_RHYTHM_CATCHUP_MS = 950;

/** Aurora sweep segment timings at 1× (grow / fade / pause). */
export const HOME_RHYTHM_AURORA_GROW_MS = 2400;
export const HOME_RHYTHM_AURORA_FADE_MS = 1600;
export const HOME_RHYTHM_AURORA_HOLD_MS = 400;
/** Production dial uses 2× sweep cadence. */
export const HOME_RHYTHM_AURORA_SPEED = 2;
/** Min tip travel (minutes) before drawing aurora stroke. */
export const HOME_RHYTHM_AURORA_MIN_SWEEP_MINUTES = 1.5;

/** Cubic ease-out for catch-up progress in [0, 1]. */
export function homeRhythmCatchupEase(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - (1 - x) ** 3;
}

export function minuteOfDayInTimeZone(atMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date(atMs));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

/**
 * Minute on today's ring representing cached hydration; null when no prior sync timestamp exists.
 * Rolls forward to midnight when last sync was on a previous calendar day.
 */
export function homeRhythmSyncAnchorMinute(
  lastSyncedAtMs: number | null,
  nowMs: number,
  timeZone: string,
): number | null {
  if (lastSyncedAtMs == null || !Number.isFinite(lastSyncedAtMs)) return null;
  const now = new Date(nowMs);
  if (dayKey(new Date(lastSyncedAtMs), timeZone) !== dayKey(now, timeZone)) return 0;
  return minuteOfDayInTimeZone(lastSyncedAtMs, timeZone);
}

export function shouldShowHomeRhythmSyncGap(anchorMinute: number, nowMinute: number): boolean {
  return nowMinute - anchorMinute >= HOME_RHYTHM_SYNC_MIN_GAP_MINUTES;
}

/** phase01 ∈ [0,1] — sin² breathe (aurora flow dimming curve). */
export function auroraPulseOpacity(phase01: number): number {
  const s = Math.sin(phase01 * Math.PI * 2);
  const norm = (s + 1) / 2;
  return norm * norm * 0.97 + 0.02;
}

export function easeInOutSine01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

export interface AuroraSweepFrame {
  /** Progress 0→1 along anchor → now during grow; 1 during fade. */
  u: number;
  opacity: number;
  active: boolean;
}

/** Grow: ease 0→1 opacity. Fade: aurora pulse phase ¼→¾. */
export function homeRhythmAuroraSweepFrame(
  elapsedMs: number,
  speed: number = HOME_RHYTHM_AURORA_SPEED,
): AuroraSweepFrame {
  const grow = HOME_RHYTHM_AURORA_GROW_MS / speed;
  const fade = HOME_RHYTHM_AURORA_FADE_MS / speed;
  const hold = HOME_RHYTHM_AURORA_HOLD_MS / speed;
  const cycle = grow + fade + hold;
  const phase = ((elapsedMs % cycle) + cycle) % cycle;
  if (phase < grow) {
    const t = phase / grow;
    const u = easeInOutSine01(t);
    return { u, opacity: u, active: u > 0 };
  }
  if (phase < grow + fade) {
    const f = (phase - grow) / fade;
    return { u: 1, opacity: auroraPulseOpacity(0.25 + f * 0.5), active: true };
  }
  return { u: 0, opacity: 0, active: false };
}