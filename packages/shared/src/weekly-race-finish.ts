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
  const referenceVolume = SPORT_CONFIG[sport]?.referenceVolume ?? 0;
  if (!anchors?.length) return referenceVolume;
  let volume = anchors[rankIndex] ?? referenceVolume;
  // Beginner-tier anchor volume is 0 by design; finish line still needs a positive course target.
  if (volume <= 0) {
    const elevated = anchors[Math.min(rankIndex + 1, anchors.length - 1)] ?? 0;
    volume = elevated > 0 ? elevated : referenceVolume;
  }
  return volume;
}

/** Entry Elos for visible, non-mystery field members (shared by mobile field + web field stage). */
export function weeklyFieldFinishEntryElos(
  board: readonly { id: string; elo: number }[],
  lanes: readonly { id: string; mystery?: boolean }[],
): number[] {
  const laneById = new Map(lanes.map((lane) => [lane.id, lane]));
  return board
    .filter((row) => {
      const lane = laneById.get(row.id);
      return lane && !lane.mystery;
    })
    .map((row) => row.elo);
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