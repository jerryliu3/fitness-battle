import type { FieldViewDimension } from "./compete-time-series";
import type { CheckpointSeries } from "./compete/track";
import { sportById, type CompeteState, type SportId } from "./compete/sports";

export type CompeteArenaEvent = SportId | "sleep";

export function isGeographicCompete(event: CompeteArenaEvent): boolean {
  return event !== "sleep" && (sportById(event).gps || event === "walking");
}

export function isMetricCompete(event: CompeteArenaEvent): boolean {
  return !isGeographicCompete(event);
}

export function defaultCompeteFieldView(event: CompeteArenaEvent): FieldViewDimension {
  return isGeographicCompete(event) ? "4d" : "graph";
}

export function allowedCompeteFieldViews(
  event: CompeteArenaEvent,
  includeHybrid4d = false,
): FieldViewDimension[] {
  if (event === "sleep") return ["graph"];
  if (!isGeographicCompete(event)) return ["graph", "2d"];
  return includeHybrid4d ? ["5d", "4d", "2d", "graph"] : ["4d", "2d", "graph"];
}

export function competeFieldViewLabel(view: FieldViewDimension): string {
  if (view === "5d") return "4D";
  if (view === "4d") return "3D";
  if (view === "graph") return "Timeline";
  return "2D";
}

export function competeFieldSwitcherOptions(
  event: CompeteArenaEvent,
  includeHybrid4d = false,
) {
  return allowedCompeteFieldViews(event, includeHybrid4d).map((value) => ({
    value,
    label: competeFieldViewLabel(value),
  }));
}

export function competeChartUnit(
  sport: SportId,
  units: CompeteState["units"],
): string {
  if (sportById(sport).gps) return units === "metric" ? "km" : "mi";
  if (sport === "walking") return "steps";
  return "hrs";
}

export function competeVolumeFromTotals(
  sport: SportId,
  totals: { distanceM: number; movingSec: number; effort: number },
  units: CompeteState["units"],
): number {
  const spec = sportById(sport);
  const divisor = units === "metric" ? 1000 : 1609.344;
  if (spec.gps) return totals.distanceM / divisor;
  if (sport === "walking") return totals.effort;
  return totals.movingSec / 3600;
}

export function formatArenaVolume(
  sport: SportId,
  totals: { distanceM: number; movingSec: number; effort: number },
  units: CompeteState["units"],
): string {
  const unit = competeChartUnit(sport, units);
  const value = competeVolumeFromTotals(sport, totals, units);
  return `${value.toLocaleString("en-US", {
    maximumFractionDigits: arenaValueDecimals(unit),
  })} ${unit}`;
}

/** Short step labels for the competition field and standings. */
export function formatArenaSteps(value: number): string {
  const steps = Math.round(value);
  return Math.abs(steps) < 1_000 ? String(steps) : `${Math.round(steps / 100) / 10}K`;
}

export function formatArenaValue(value: number, unit: string): string {
  return `${value.toLocaleString("en-US", {
    maximumFractionDigits: arenaValueDecimals(unit),
  })} ${unit}`;
}

export function arenaLaneValues(
  sport: SportId,
  series: CheckpointSeries,
  units: CompeteState["units"],
): [number, number, number] {
  const indices = [0, 1, 2] as const;
  return indices.map((index) =>
    competeVolumeFromTotals(
      sport,
      {
        distanceM: series.distanceM[index] ?? 0,
        movingSec: series.movingSec[index] ?? 0,
        effort: series.effort[index] ?? 0,
      },
      units,
    ),
  ) as [number, number, number];
}

export function normalizeCompeteFieldView(
  event: CompeteArenaEvent,
  requested: FieldViewDimension,
  includeHybrid4d = false,
): FieldViewDimension {
  const view = requested === "3d" ? "2d" : requested;
  if (allowedCompeteFieldViews(event, includeHybrid4d).includes(view)) return view;
  return defaultCompeteFieldView(event);
}

/**
 * True when the active field view renders the geographic Mapbox course:
 *   - "4d" (UI label "3D"): standard Mapbox course
 *   - "5d" (UI label "4D"): Mapbox Hybrid (painted walls + 3D avatars)
 * Leaves "2d" (LaneTrack) and "graph" (Timeline) untouched.
 */
export function usesGeographicCourseMap(
  event: CompeteArenaEvent,
  dimension: FieldViewDimension,
): boolean {
  if (dimension === "4d") return true;
  return dimension === "5d" && isGeographicCompete(event);
}

/** Lane and replay presentation units (not compete field view dimensions). */
export function isGeographicArenaUnit(unit: string): boolean {
  return unit === "km" || unit === "mi";
}

/** Units that can drive the weekly geographic Mapbox course (including step-based walking). */
export function isGeographicCourseMapUnit(unit: string): boolean {
  return isGeographicArenaUnit(unit) || unit === "steps";
}

/** Legacy persisted baselines may still read `pts`; treat like hours lanes. */
export function isHoursLikeArenaUnit(unit: string): boolean {
  return unit === "hrs" || unit === "pts";
}

export function fieldZoomLimits(unit: string): { min: number; max: number } {
  if (unit === "steps") return { min: 500, max: 40_000 };
  if (unit === "hrs" || unit === "pts") return { min: 2, max: 100 };
  return { min: 0.5, max: 40 };
}

export function arenaValueDecimals(unit: string): number {
  if (unit === "steps") return 0;
  if (unit === "hrs" || unit === "pts") return 1;
  return 2;
}

export function arenaStandingsQuantityLabel(unit: string): "distance" | "volume" {
  return unit === "km" || unit === "mi" ? "distance" : "volume";
}
