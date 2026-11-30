import { weeklyPeriodBounds } from "../period";
import { competeNow } from "./engine";
import { pendingPeriodResults } from "./history";
import { competitionTrack } from "./sports";
import type { CompeteState, PeriodResult } from "./sports";

/** One round, all pending tracks acknowledged together, the sport default preferred for display. */
export function roundReveal(state: CompeteState, latestClosedWeekOnly = false) {
  const close = weeklyPeriodBounds(competeNow(state)).startsAt.getTime();
  const pending = pendingPeriodResults(latestClosedWeekOnly
    ? state.periodResults.filter((row) => Date.parse(row.periodEnd) === close)
    : state.periodResults);
  const latest = pending[0];
  if (!latest) return null;
  const round = pending.filter((row) => latestClosedWeekOnly || (row.periodStart === latest.periodStart && row.periodEnd === latest.periodEnd));
  const results = round.filter((row) => row.track === competitionTrack(row.sport) || !round.some((other) => other.sport === row.sport && other.track === competitionTrack(row.sport)));
  const key = latestClosedWeekOnly ? String(close) : `${latest.periodStart}:${latest.periodEnd}`;
  return { key, results, ids: round.map((row) => row.id) };
}

/** Describe the actual current enrollment, never infer renewal from an archived result. */
export function roundEnrollment(state: CompeteState, result: PeriodResult) {
  const enrollment = state.enrollments.find((row) => row.sport === result.sport);
  if (!enrollment) return { status: "inactive" as const, startsAt: null, renews: false };
  const startsAt = new Date(enrollment.waveStart);
  return { status: startsAt > competeNow(state) ? "upcoming" as const : "active" as const, startsAt, renews: enrollment.autoEnrollNext };
}
