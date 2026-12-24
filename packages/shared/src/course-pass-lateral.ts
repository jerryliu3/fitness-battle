import type { ArenaOvertakePlan } from "./arena-view";
import { raceEffortMetres } from "./race-course";

export interface CoursePassScrubberMarker {
  kind: "gain" | "loss";
  peerIds?: readonly string[];
  timeMs?: number;
}

/** Peak side offset during a pass on shared-lane geographic maps (metres). */
export const COURSE_PASS_LATERAL_PEAK_M = 5;
/** Half-width of the pass envelope along route metres (lane change within ~5–10 m of crossing). */
export const COURSE_PASS_METRE_HALF_WIDTH = 7;
/** Half-width of the pass envelope on moment replay travel [0, 1] when metres are unavailable. */
export const COURSE_PASS_TRAVEL_HALF_WIDTH = 0.05;
/** Half-width of the pass envelope on competition scrub replay (wall-clock ms). */
export const COURSE_PASS_TIME_HALF_WIDTH_MS = 2_000;
/** Along-route metre buckets for overlap fan and pass overlap suppression. */
export const COURSE_METRE_OVERLAP_BUCKET_M = 0.25;
/** Clamp stacked pass envelopes so markers stay on the virtual roadway. */
export const COURSE_PASS_LATERAL_MAX_M = 14;

export function courseMetreBucket(metres: number): number {
  return Math.round(metres / COURSE_METRE_OVERLAP_BUCKET_M);
}

export interface CoursePassEvent {
  moverId: string;
  otherId: string;
  kind: "gain" | "loss";
  crossingTravel?: number;
  crossingTimeMs?: number;
  crossingMetres?: number;
}

export interface CoursePassLateralAt {
  travel?: number;
  timeMs?: number;
  alongMetres?: number;
}

function passBell(normalizedDistance: number): number {
  const u = normalizedDistance;
  if (Math.abs(u) >= 1) return 0;
  return (1 + Math.cos(u * Math.PI)) / 2;
}

/** Stable outside lane for the mover (presentation only). */
export function coursePassSideSign(moverId: string, otherId: string): number {
  return moverId.localeCompare(otherId) <= 0 ? 1 : -1;
}

function eventHalfWidth(event: CoursePassEvent, at: CoursePassLateralAt): number | null {
  if (at.alongMetres !== undefined && event.crossingMetres !== undefined) {
    return COURSE_PASS_METRE_HALF_WIDTH;
  }
  if (at.travel !== undefined && event.crossingTravel !== undefined) {
    return COURSE_PASS_TRAVEL_HALF_WIDTH;
  }
  if (at.timeMs !== undefined && event.crossingTimeMs !== undefined) {
    return COURSE_PASS_TIME_HALF_WIDTH_MS;
  }
  return null;
}

function eventCrossing(event: CoursePassEvent, at: CoursePassLateralAt): number | null {
  if (at.alongMetres !== undefined && event.crossingMetres !== undefined) return event.crossingMetres;
  if (at.travel !== undefined && event.crossingTravel !== undefined) return event.crossingTravel;
  if (at.timeMs !== undefined && event.crossingTimeMs !== undefined) return event.crossingTimeMs;
  return null;
}

function eventCenter(at: CoursePassLateralAt): number | null {
  if (at.alongMetres !== undefined) return at.alongMetres;
  if (at.travel !== undefined) return at.travel;
  if (at.timeMs !== undefined) return at.timeMs;
  return null;
}

function moverContribution(
  athleteId: string,
  events: readonly CoursePassEvent[],
  at: CoursePassLateralAt,
  peakM: number,
): number {
  let lateral = 0;
  for (const event of events) {
    if (event.moverId !== athleteId) continue;
    const crossing = eventCrossing(event, at);
    const halfWidth = eventHalfWidth(event, at);
    const center = eventCenter(at);
    if (crossing === null || halfWidth === null || halfWidth <= 0 || center === null) continue;
    const bell = passBell((center - crossing) / halfWidth);
    lateral +=
      coursePassSideSign(event.moverId, event.otherId) * peakM * bell;
  }
  if (lateral > COURSE_PASS_LATERAL_MAX_M) return COURSE_PASS_LATERAL_MAX_M;
  if (lateral < -COURSE_PASS_LATERAL_MAX_M) return -COURSE_PASS_LATERAL_MAX_M;
  return lateral;
}

/** Envelope laterals for each athlete; only movers leave the centerline. */
export function coursePassLaterals(
  athleteIds: readonly string[],
  events: readonly CoursePassEvent[],
  at: CoursePassLateralAt,
  peakM = COURSE_PASS_LATERAL_PEAK_M,
): Record<string, number> {
  if (!events.length) return {};
  const out: Record<string, number> = {};
  for (const id of athleteIds) {
    const lateral = moverContribution(id, events, at, peakM);
    if (Math.abs(lateral) > 1e-6) out[id] = lateral;
  }
  return out;
}

function youValueAtMomentTravel(plan: ArenaOvertakePlan, travel: number): number {
  return plan.youBefore + (plan.youAfter - plan.youBefore) * travel;
}

export function coursePassEventsFromMoment(plan: ArenaOvertakePlan, unit: string): CoursePassEvent[] {
  const peers = Object.values(plan.rivals).filter((r) => r.overtaken || r.passedYou);
  if (!peers.length) return [];
  const passedBy = !plan.hasOvertake;
  const events: CoursePassEvent[] = [];
  for (const rival of peers) {
    const crossing = passedBy
      ? (plan.youBefore - rival.startValue) /
        Math.max(0.00001, rival.endValue - rival.startValue - (plan.youAfter - plan.youBefore))
      : (rival.endValue - plan.youBefore) /
        Math.max(0.00001, plan.youAfter - plan.youBefore);
    const crossingTravel = Math.max(0.04, Math.min(0.96, crossing));
    const crossingMetres =
      raceEffortMetres(youValueAtMomentTravel(plan, crossingTravel), unit) ?? undefined;
    if (passedBy) {
      events.push({
        moverId: rival.id,
        otherId: plan.youId,
        kind: "loss",
        crossingTravel,
        crossingMetres,
      });
    } else {
      events.push({
        moverId: plan.youId,
        otherId: rival.id,
        kind: "gain",
        crossingTravel,
        crossingMetres,
      });
    }
  }
  return events;
}

export function coursePassEventsFromScrubberMarkers(
  markers: readonly CoursePassScrubberMarker[],
  focusId: string,
): CoursePassEvent[] {
  const events: CoursePassEvent[] = [];
  for (const marker of markers) {
    const peers = marker.peerIds ?? [];
    for (const peerId of peers) {
      events.push({
        moverId: marker.kind === "gain" ? focusId : peerId,
        otherId: marker.kind === "gain" ? peerId : focusId,
        kind: marker.kind,
        crossingTimeMs: marker.timeMs,
      });
    }
  }
  return events;
}

/** Hard side-by-side offsets when athletes share the same along-route metres (non-pass overlap). */
export function courseOverlapLaterals(
  roster: readonly { id: string; metres: number }[],
  spacing: number,
): Map<string, number> {
  const offsets = new Map<string, number>();
  const buckets = new Map<number, string[]>();
  for (const athlete of roster) {
    const key = courseMetreBucket(athlete.metres);
    const group = buckets.get(key) ?? [];
    group.push(athlete.id);
    buckets.set(key, group);
  }
  for (const ids of buckets.values()) {
    if (ids.length < 2) continue;
    const sorted = [...ids].sort((a, b) => a.localeCompare(b));
    sorted.forEach((id, index) => {
      offsets.set(id, (index - (sorted.length - 1) / 2) * spacing);
    });
  }
  return offsets;
}