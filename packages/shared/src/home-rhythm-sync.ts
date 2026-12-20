import { dayKey } from "./timezone";

/** Minimum unsynced window before showing gap chrome (avoids hairline artifacts). */
export const HOME_RHYTHM_SYNC_MIN_GAP_MINUTES = 5;

/** Delay before frosted gap + spinner appear on slow syncs. */
export const HOME_RHYTHM_SYNC_UI_DELAY_MS = 275;

/** Catch-up sweep duration when fresh home data lands. */
export const HOME_RHYTHM_CATCHUP_MS = 950;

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
    hour12: false,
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