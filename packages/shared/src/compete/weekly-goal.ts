import { dayKey, getZonedWeekday, weeklyPeriodBounds } from "../period";
import { METRES_PER_MILE, trainingVolumeForXp } from "./effort-score";
import { SPORT_IDS, type Activity, type CompeteState, type SportId, type UnitSystem } from "./sports";
import { eligibleTrainingXp } from "./training-xp";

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

export interface WeeklyGoalProgress {
  sport: SportId;
  weekId: string;
  targetVolume: number;
  currentVolume: number;
  remainingVolume: number;
  progressPct: number;
  barPercent: number;
  reached: boolean;
  currentLabel: string;
  targetLabel: string;
  remainingLabel: string;
  paceHint: string;
}

/**
 * Canonical weekly volume for a sport in the active Eastern Monday–Monday week.
 * Reuses the exact eligibleTrainingXp -> trainingVolumeForXp pipeline as Effort Score.
 */
export function weeklyGoalCurrentVolume(
  state: Pick<CompeteState, "activities" | "dailyHealth">,
  sport: SportId,
  now: Date,
): number {
  const week = weeklyPeriodBounds(now);
  const xp = eligibleTrainingXp(state, sport, week.startsAt, week.endsAt);
  return trainingVolumeForXp(sport, xp);
}

/**
 * Sports to surface on Home: always includes `state.primary`, plus any other
 * sport with logged volume this week or an active week enrollment.
 */
export function activeWeeklyGoalSports(
  state: Pick<CompeteState, "primary" | "activities" | "dailyHealth" | "enrollments">,
  now: Date,
): SportId[] {
  const week = weeklyPeriodBounds(now);
  const weekStartMs = week.startsAt.getTime();
  const weekEndMs = week.endsAt.getTime();
  const active = new Set<SportId>([state.primary]);
  for (const enrollment of state.enrollments ?? []) {
    const start = Date.parse(enrollment.waveStart);
    const end = Date.parse(enrollment.weekEnd);
    if (Number.isFinite(start) && Number.isFinite(end) && start < weekEndMs && end > weekStartMs) {
      active.add(enrollment.sport);
    }
  }
  for (const sport of SPORT_IDS) {
    if (!active.has(sport) && weeklyGoalCurrentVolume(state, sport, now) > 0) {
      active.add(sport);
    }
  }
  return [state.primary, ...SPORT_IDS.filter((sport) => sport !== state.primary && active.has(sport))];
}

/** Format a live progress volume (1 decimal for km/mi, rounded integer for steps/min). */
export function formatWeeklyProgressVolume(
  sport: SportId,
  volume: number,
  units: UnitSystem,
): string {
  const safe = Math.max(0, Number.isFinite(volume) ? volume : 0);
  if (sport === "walking") return `${Math.round(safe).toLocaleString("en-US")} steps`;
  if (sport === "strength") return `${Math.round(safe / 60)} min`;
  const unit = units === "us" ? "mi" : "km";
  const value = weeklyGoalDisplayValue(sport, safe, unit);
  const formatted = Math.abs(value - Math.round(value)) < 0.05
    ? String(Math.round(value))
    : value.toFixed(1);
  return `${formatted} ${unit}`;
}

/** Complete Home/summary progress view model for a user's weekly goal in one sport. */
export function weeklyGoalProgress(
  state: Pick<CompeteState, "effortAccounts" | "weeklyGoals" | "units" | "activities" | "dailyHealth">,
  sport: SportId,
  now: Date,
): WeeklyGoalProgress {
  const goal = resolveWeeklyGoal(state, sport, now);
  const currentVolume = weeklyGoalCurrentVolume(state, sport, now);
  const remainingVolume = Math.max(0, goal.targetVolume - currentVolume);
  const reached = goal.targetVolume > 0 && currentVolume >= goal.targetVolume - FLOAT_EPSILON;
  const progressPct = goal.targetVolume > 0 ? Math.round((currentVolume / goal.targetVolume) * 100) : 0;
  const barPercent = Math.min(100, Math.max(0, progressPct));
  const currentLabel = formatWeeklyProgressVolume(sport, currentVolume, state.units);
  const targetLabel = formatWeeklyGoalValue(sport, goal.targetVolume, state.units);
  const remainingLabel = formatWeeklyProgressVolume(sport, remainingVolume, state.units);

  let paceHint: string;
  if (reached) {
    paceHint = "Weekly goal cleared";
  } else {
    const dayIndex = (getZonedWeekday(now) + 6) % 7; // 0 = Mon .. 6 = Sun
    const expectedFraction = (dayIndex + 1) / 7;
    const onPace = currentVolume >= goal.targetVolume * expectedFraction - FLOAT_EPSILON;
    paceHint = onPace ? `On pace · ${remainingLabel} to go` : `${remainingLabel} left by Sun`;
  }

  return {
    sport,
    weekId: goal.weekId,
    targetVolume: goal.targetVolume,
    currentVolume,
    remainingVolume,
    progressPct,
    barPercent,
    reached,
    currentLabel,
    targetLabel,
    remainingLabel,
    paceHint,
  };
}

export interface WeeklyGoalContribution {
  sport: SportId;
  targetVolume: number;
  beforeVolume: number;
  afterVolume: number;
  addedVolume: number;
  beforePercent: number;
  afterPercent: number;
  addedPct: number;
  reached: boolean;
  newlyCleared: boolean;
  addedLabel: string;
  targetLabel: string;
  summaryLabel: string;
}

/**
 * Compute how a batch of synced/selected activities contributes toward each
 * sport's active weekly goal (deduplicated against activities already in `state`).
 */
export function weeklyGoalSyncContributions(
  state: Pick<CompeteState, "effortAccounts" | "weeklyGoals" | "units" | "activities" | "dailyHealth">,
  selectedActivities: readonly Activity[],
  now: Date,
): WeeklyGoalContribution[] {
  const week = weeklyPeriodBounds(now);
  const weekStartMs = week.startsAt.getTime();
  const weekEndMs = week.endsAt.getTime();
  const inWeek = selectedActivities.filter((a) => {
    const t = Date.parse(a.startedAt);
    return Number.isFinite(t) && t >= weekStartMs && t < weekEndMs;
  });
  if (inWeek.length === 0) return [];

  const selectedIds = new Set(inWeek.map((a) => a.id));
  const priorActivities = state.activities.filter((a) => !selectedIds.has(a.id));
  const mergedActivities = [...priorActivities, ...inWeek];
  const sports = SPORT_IDS.filter((sport) => inWeek.some((a) => a.sport === sport));

  const results: WeeklyGoalContribution[] = [];
  for (const sport of sports) {
    const goal = resolveWeeklyGoal(state, sport, now);
    const beforeVolume = weeklyGoalCurrentVolume(
      { activities: priorActivities, dailyHealth: state.dailyHealth },
      sport,
      now,
    );
    const afterVolume = weeklyGoalCurrentVolume(
      { activities: mergedActivities, dailyHealth: state.dailyHealth },
      sport,
      now,
    );
    const addedVolume = Math.max(0, afterVolume - beforeVolume);
    if (addedVolume <= FLOAT_EPSILON) continue;

    const beforePercent = goal.targetVolume > 0 ? Math.min(100, Math.round((beforeVolume / goal.targetVolume) * 100)) : 0;
    const afterPercent = goal.targetVolume > 0 ? Math.min(100, Math.round((afterVolume / goal.targetVolume) * 100)) : 0;
    const afterPctRaw = goal.targetVolume > 0 ? Math.round((afterVolume / goal.targetVolume) * 100) : 0;
    const addedPct = goal.targetVolume > 0 ? Math.round((addedVolume / goal.targetVolume) * 100) : 0;
    const reached = goal.targetVolume > 0 && afterVolume >= goal.targetVolume - FLOAT_EPSILON;
    const wasReached = goal.targetVolume > 0 && beforeVolume >= goal.targetVolume - FLOAT_EPSILON;
    const newlyCleared = reached && !wasReached;
    const addedLabel = `+${formatWeeklyProgressVolume(sport, addedVolume, state.units)}`;
    const targetLabel = formatWeeklyGoalValue(sport, goal.targetVolume, state.units);
    const summaryLabel = newlyCleared
      ? `${addedLabel} · Weekly goal cleared`
      : reached
        ? `${addedLabel} · Above ${targetLabel} goal`
        : `${addedLabel} · ${afterPctRaw}% of ${targetLabel} goal`;

    results.push({
      sport,
      targetVolume: goal.targetVolume,
      beforeVolume,
      afterVolume,
      addedVolume,
      beforePercent,
      afterPercent,
      addedPct,
      reached,
      newlyCleared,
      addedLabel,
      targetLabel,
      summaryLabel,
    });
  }
  return results;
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
