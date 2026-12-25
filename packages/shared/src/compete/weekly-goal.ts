import { dayKey, weeklyPeriodBounds } from "../period";
import { METRES_PER_MILE } from "./effort-score";
import type { CompeteState, SportId, UnitSystem } from "./sports";

export interface WeeklyGoalSnapshot {
  /** Monday start in America/New_York (YYYY-MM-DD). */
  weekId: string;
  /** Canonical weekly target volume: metres (running/cycling), steps (walking), or seconds (strength). */
  targetVolume: number;
  /** Settled baselineWeeklyVolume the target was derived from, if any. */
  baselineVolume: number | null;
  /** Strictly private by default; kept ready for future opt-in visibility. */
  isPublic: boolean;
}

const FLOAT_EPSILON = 1e-9;

function ceilStep(value: number, step: number): number {
  return Math.ceil(value / step - FLOAT_EPSILON) * step;
}

/**
 * Deterministic weekly volume goal from a user's settled EffortState baseline.
 * Rounds up via `ceil` to a clean whole unit per sport; cold-start falls back
 * to the sport's Rookie starter floor.
 */
export function computeWeeklyGoalVolume(
  sport: SportId,
  baselineWeeklyVolume: number | null | undefined,
  units: UnitSystem,
): number {
  const hasBaseline =
    typeof baselineWeeklyVolume === "number" &&
    Number.isFinite(baselineWeeklyVolume) &&
    baselineWeeklyVolume > 0;

  if (sport === "running") {
    const unitMetres = units === "us" ? METRES_PER_MILE : 1000;
    if (!hasBaseline) return (units === "us" ? 3 : 5) * unitMetres;
    return ceilStep(baselineWeeklyVolume / unitMetres, 1) * unitMetres;
  }
  if (sport === "cycling") {
    const unitMetres = units === "us" ? METRES_PER_MILE : 1000;
    if (!hasBaseline) return (units === "us" ? 15 : 25) * unitMetres;
    return ceilStep(baselineWeeklyVolume / unitMetres, 5) * unitMetres;
  }
  if (sport === "walking") {
    if (!hasBaseline) return 14_000;
    return ceilStep(baselineWeeklyVolume, 1000);
  }
  // strength (canonical seconds, rounded to 10-minute increments)
  if (!hasBaseline) return 60 * 60;
  return ceilStep(baselineWeeklyVolume / 60, 10) * 60;
}

/**
 * Resolve the active weekly goal for a sport: prefers the locked DB snapshot
 * for the current Eastern Monday week, falling back deterministically to the
 * current EffortState baseline.
 */
export function resolveWeeklyGoal(
  state: Pick<CompeteState, "effortAccounts" | "weeklyGoals" | "units">,
  sport: SportId,
  now: Date,
): WeeklyGoalSnapshot {
  const weekId = dayKey(weeklyPeriodBounds(now).startsAt);
  const existing = state.weeklyGoals?.[sport];
  if (
    existing &&
    existing.weekId === weekId &&
    Number.isFinite(existing.targetVolume) &&
    existing.targetVolume > 0
  ) {
    return existing;
  }
  const baseline = state.effortAccounts?.[sport]?.state?.baselineWeeklyVolume ?? null;
  return {
    weekId,
    targetVolume: computeWeeklyGoalVolume(sport, baseline, state.units),
    baselineVolume: baseline,
    isPublic: false,
  };
}

/** Convert canonical weekly goal volume into the display unit used by standings/arena rows. */
export function weeklyGoalDisplayValue(
  sport: SportId,
  targetVolume: number,
  unit: string,
): number {
  if (!Number.isFinite(targetVolume) || targetVolume <= 0) return 0;
  if (sport === "walking" || unit === "steps") return targetVolume;
  if (sport === "strength" || unit === "min") return targetVolume / 60;
  if (unit === "h") return targetVolume / 3600;
  if (unit === "mi") return targetVolume / METRES_PER_MILE;
  return targetVolume / 1000;
}

/** Format a canonical weekly goal volume into a concise human label (e.g. "20 km", "15 mi", "43,000 steps", "150 min"). */
export function formatWeeklyGoalValue(
  sport: SportId,
  targetVolume: number,
  units: UnitSystem,
): string {
  if (sport === "walking") {
    return `${Math.round(targetVolume).toLocaleString("en-US")} steps`;
  }
  if (sport === "strength") {
    return `${Math.round(targetVolume / 60)} min`;
  }
  const unit = units === "us" ? "mi" : "km";
  const value = weeklyGoalDisplayValue(sport, targetVolume, unit);
  const rounded = Math.abs(value - Math.round(value)) < 0.05
    ? String(Math.round(value))
    : value.toFixed(1);
  return `${rounded} ${unit}`;
}

/** Distance along a geographic course polyline for the personal weekly goal pin. */
export function weeklyGoalRouteMetres(targetVolume: number, courseLength: number): number {
  if (!Number.isFinite(targetVolume) || targetVolume <= 0) return 0;
  return Math.min(Math.max(0, targetVolume), courseLength);
}

/**
 * Index in a descending-sorted standings list where the weekly goal dotted line
 * should be inserted: immediately after the last athlete at or above the goal.
 */
export function weeklyGoalStandingsIndex(
  ranked: readonly { value: number }[],
  goalValue: number,
): number {
  if (!Number.isFinite(goalValue) || goalValue <= 0) return ranked.length;
  let index = 0;
  while (index < ranked.length && ranked[index]!.value >= goalValue - FLOAT_EPSILON) {
    index += 1;
  }
  return index;
}
