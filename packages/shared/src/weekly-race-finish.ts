import { POINTS_PER_RANK, SPORT_CONFIG } from "./compete/effort-score";
import type { SportId } from "./compete/sports";
import type { RaceCourse } from "./race-course";

function medianEntryElo(entryElos: readonly number[]): number | null {
  const values = entryElos.filter((elo) => Number.isFinite(elo)).sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 === 1
    ? values[mid]!
    : (values[mid - 1]! + values[mid]!) / 2;
}

/** Shared weekly volume target from the field median entry effort score. */
export function weeklyFieldFinishVolume(sport: SportId, entryElos: readonly number[]): number {
  const median = medianEntryElo(entryElos);
  if (median === null) return SPORT_CONFIG[sport].referenceVolume;
  const rankIndex = Math.min(8, Math.max(0, Math.floor(median / POINTS_PER_RANK)));
  const anchors = SPORT_CONFIG[sport]?.anchors;
  if (!anchors?.length) return 0;
  return anchors[rankIndex] ?? SPORT_CONFIG[sport].referenceVolume;
}

/** Distance along the course polyline for the shared finish line (native volume units = route metres / steps). */
export function weeklyFieldFinishRouteMetres(
  sport: SportId,
  entryElos: readonly number[],
  course: RaceCourse,
): number {
  const volume = weeklyFieldFinishVolume(sport, entryElos);
  return Math.min(Math.max(0, volume), course.length);
}