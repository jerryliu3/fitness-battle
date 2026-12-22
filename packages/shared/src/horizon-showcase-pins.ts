import type { SportId } from "./compete/sports";
import { sportingWorldAngularDistanceRad } from "./sporting-world";
import type { WeeklyRaceRoutePin } from "./weekly-race-route-catalog";

/** Non-route hubs for sparse ocean spans when route coverage still leaves long spin gaps. */
export const OCEAN_SMOOTHING_FILLERS: ReadonlyArray<{
  id: string;
  shortLabel: string;
  location: string;
  sport: SportId;
  coordinate: [number, number];
}> = [
  { id: "filler-honolulu", shortLabel: "Honolulu", location: "Honolulu, USA", sport: "running", coordinate: [-157.8583, 21.3069] },
  { id: "filler-papeete", shortLabel: "Papeete", location: "Papeete, French Polynesia", sport: "cycling", coordinate: [-149.5665, -17.5516] },
  { id: "filler-reykjavik", shortLabel: "Reykjavik", location: "Reykjavik, Iceland", sport: "cycling", coordinate: [-21.9426, 64.1466] },
  { id: "filler-mauritius", shortLabel: "Mauritius", location: "Port Louis, Mauritius", sport: "walking", coordinate: [57.5012, -20.1609] },
  { id: "filler-perth", shortLabel: "Perth", location: "Perth, Australia", sport: "running", coordinate: [115.8605, -31.9505] },
];

/** Always-eligible showcase hub for sparse Middle East / west-Asia spans (shown when no nearby pin already covers it). */
export const MIDDLE_EAST_SHOWCASE_HUB = {
  id: "filler-dubai",
  shortLabel: "Dubai",
  location: "Dubai, UAE",
  sport: "running" as const,
  coordinate: [55.2708, 25.2048] as [number, number],
};

const FILLER_MIN_DISTANCE_RAD = 0.35;
const GAP_TRIGGER_RAD = 1.05;

function normalizedCityKey(location: string): string {
  return location.split(",")[0]?.trim().toLowerCase() ?? location.trim().toLowerCase();
}

function pinExcluded(pin: WeeklyRaceRoutePin, excludeCityKeys: ReadonlySet<string>): boolean {
  return excludeCityKeys.has(normalizedCityKey(pin.location));
}

/** Farthest-point sampling for a stable, spread Screen 0 pin set (~20 route hosts). */
export function selectSpreadRoutePins(
  candidates: readonly WeeklyRaceRoutePin[],
  excludeCityKeys: ReadonlySet<string>,
  maxPins = 20,
): WeeklyRaceRoutePin[] {
  const pool = candidates.filter((pin) => !pinExcluded(pin, excludeCityKeys));
  if (pool.length <= maxPins) return [...pool];
  const sorted = [...pool].sort((a, b) => a.id.localeCompare(b.id));
  const selected: WeeklyRaceRoutePin[] = [sorted[0]!];
  const remaining = new Set(sorted.slice(1));
  while (selected.length < maxPins && remaining.size > 0) {
    let best: WeeklyRaceRoutePin | undefined;
    let bestScore = -1;
    for (const candidate of remaining) {
      let minDist = Infinity;
      for (const pick of selected) {
        const dist = sportingWorldAngularDistanceRad(candidate.coordinate, pick.coordinate);
        if (dist < minDist) minDist = dist;
      }
      if (minDist > bestScore) {
        bestScore = minDist;
        best = candidate;
      }
    }
    if (!best) break;
    selected.push(best);
    remaining.delete(best);
  }
  return selected;
}

function largestVisibleGapRad(pins: readonly { coordinate: [number, number] }[]): number {
  if (pins.length < 2) return Math.PI;
  const ordered = [...pins].sort((a, b) => a.coordinate[0] - b.coordinate[0]);
  let maxGap = 0;
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i]!;
    const b = ordered[(i + 1) % ordered.length]!;
    const gap = sportingWorldAngularDistanceRad(a.coordinate, b.coordinate);
    if (gap > maxGap) maxGap = gap;
  }
  return maxGap;
}

export function middleEastShowcaseHubIfNeeded(
  occupied: readonly { coordinate: [number, number] }[],
): typeof MIDDLE_EAST_SHOWCASE_HUB | null {
  const tooClose = occupied.some(
    (pin) => sportingWorldAngularDistanceRad(pin.coordinate, MIDDLE_EAST_SHOWCASE_HUB.coordinate) < FILLER_MIN_DISTANCE_RAD,
  );
  return tooClose ? null : MIDDLE_EAST_SHOWCASE_HUB;
}

export function oceanSmoothingFillersForPins(
  routePins: readonly WeeklyRaceRoutePin[],
  maxFillers = 5,
): typeof OCEAN_SMOOTHING_FILLERS[number][] {
  if (largestVisibleGapRad(routePins) < GAP_TRIGGER_RAD) return [];
  const out: typeof OCEAN_SMOOTHING_FILLERS[number][] = [];
  const occupied = routePins.map((p) => p.coordinate);
  for (const filler of OCEAN_SMOOTHING_FILLERS) {
    if (out.length >= maxFillers) break;
    const tooClose = occupied.some(
      (coord) => sportingWorldAngularDistanceRad(coord, filler.coordinate) < FILLER_MIN_DISTANCE_RAD,
    );
    if (tooClose) continue;
    out.push(filler);
    occupied.push(filler.coordinate);
  }
  return out;
}

export function horizonShowcaseCityKeys(existingPins: readonly { shortLabel: string }[]): ReadonlySet<string> {
  return new Set(existingPins.map((pin) => pin.shortLabel.trim().toLowerCase()));
}