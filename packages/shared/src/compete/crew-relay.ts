import type { CrewContractMetric } from "../crew-passport";

export const RELAY_COLORS = [
  "#f1c75b",
  "#819486",
  "#b8c8c0",
  "#d8bc8d",
  "#a5b7c9",
  "#c2b6cc",
];

export function crewRelay(
  members: readonly {
    id: string;
    name: string;
    value: number;
    sessions: number;
  }[],
  target: number | null,
) {
  target =
    typeof target === "number" && Number.isFinite(target) && target > 0
      ? target
      : null;
  const rows = [...members]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((m) => ({
      ...m,
      value: Number.isFinite(m.value) ? Math.max(0, m.value) : 0,
    }));
  const total = rows.reduce((sum, m) => sum + m.value, 0),
    // Leave runway after both the finish and the current crew, including over-goal weeks.
    scale = Math.max(1, total, target ?? 0) * 1.2;
  let offset = 0;
  return {
    total,
    target,
    remaining: target == null ? null : Math.max(0, target - total),
    finish: target == null ? null : Math.min(1, target / scale),
    segments: rows.map((m, i) => {
      const start = offset / scale;
      offset += m.value;
      return {
        ...m,
        start,
        fraction: m.value / scale,
        share: total ? m.value / total : 0,
        color: RELAY_COLORS[i % RELAY_COLORS.length]!,
      };
    }),
  };
}

export type CrewRelayModel = ReturnType<typeof crewRelay>;

/** Stable relay stripe color per member, matching segment order in `crewRelay`. */
export function crewMemberRelayColor(
  userId: string,
  memberIds: readonly string[],
  relay?: CrewRelayModel,
): string {
  const fromSegment = relay?.segments.find((segment) => segment.id === userId)?.color;
  if (fromSegment) return fromSegment;
  const sorted = [...memberIds].sort((a, b) => a.localeCompare(b));
  const index = sorted.indexOf(userId);
  return RELAY_COLORS[
    (index < 0 ? 0 : index) % RELAY_COLORS.length
  ]!;
}

export function crewRelayIsEmpty(model: CrewRelayModel): boolean {
  return model.segments.length === 0;
}

/** Crew-wide lap progress (0 = finish line, 1 = full weekly route). */
export function crewVenueRouteProgress(model: CrewRelayModel): number {
  const { total, target, finish, segments } = model;
  const safeTotal = Number.isFinite(total) ? Math.max(0, total) : 0;
  if (target != null && target > 0) return Math.min(1, safeTotal / target);
  const relaySpan = segments.reduce((sum, segment) => sum + segment.fraction, 0);
  if (finish != null && finish > 0) return Math.min(1, Math.max(0, relaySpan / finish));
  return Math.min(1, Math.max(0, relaySpan));
}

/** Per-member lap progress on the same route scale as `crewVenueRouteProgress`. */
export function crewVenueMemberRoute(
  model: CrewRelayModel,
  value: number,
  relayStripeFraction: number,
): number {
  const { target, finish } = model;
  const safeValue = Number.isFinite(value) ? Math.max(0, value) : 0;
  const safeRelay = Number.isFinite(relayStripeFraction) ? Math.max(0, relayStripeFraction) : 0;
  if (target != null && target > 0) return Math.min(1, safeValue / target);
  if (finish != null && finish > 0) return Math.min(1, safeRelay / finish);
  return Math.min(1, safeRelay);
}

/** Contiguous colored slices for the 3D track — route space, not relay-stripe layout. */
export function crewVenueRouteSegments(model: CrewRelayModel) {
  const { segments, target, total, finish } = model;
  if (target != null && target > 0) {
    const routeCap = Math.min(1, Math.max(0, total / target));
    let offset = 0;
    return segments
      .filter((segment) => segment.value > 0)
      .map((segment) => {
        const span = Math.min(routeCap - offset, Math.max(0, segment.value / target));
        const row = {
          id: segment.id,
          start: offset,
          fraction: span,
          color: segment.color,
        };
        offset += span;
        return row;
      })
      .filter((segment) => segment.fraction > 0);
  }
  const finishNorm = finish != null && finish > 0 ? finish : 1;
  const relaySpan = segments.reduce((sum, segment) => sum + segment.fraction, 0);
  const routeCap = Math.min(1, Math.max(0, relaySpan / finishNorm));
  let offset = 0;
  return segments
    .filter((segment) => segment.fraction > 0)
    .map((segment) => {
      const span = Math.min(routeCap - offset, Math.max(0, segment.fraction / finishNorm));
      const row = {
        id: segment.id,
        start: offset,
        fraction: span,
        color: segment.color,
      };
      offset += span;
      return row;
    })
    .filter((segment) => segment.fraction > 0);
}

export function crewRelayRosterFootnote(
  sessions: boolean,
  inactiveCount: number,
  rosterSize: number,
): string | null {
  if (!sessions || inactiveCount <= 0 || rosterSize <= 0) return null;
  const noun = inactiveCount === 1 ? "member hasn’t" : "members haven’t";
  return `Target counts all ${rosterSize} members; ${inactiveCount} ${noun} logged yet.`;
}

export function crewEntryTotals(entries: CrewWeekRelayInput["entries"]) {
  const byUser = new Map<
    string,
    { distance: number; movingSec: number; sessions: number }
  >();
  for (const entry of entries) {
    const row = byUser.get(entry.user_id) ?? {
      distance: 0,
      movingSec: 0,
      sessions: 0,
    };
    row.distance += Number(entry.distance_m);
    row.movingSec += Number(entry.moving_sec || 0);
    row.sessions += Number(entry.session_count ?? 1);
    byUser.set(entry.user_id, row);
  }
  return byUser;
}

export function resolveCrewWeekMetric(
  input: Pick<CrewWeekRelayInput, "format" | "sport" | "contract">,
): CrewContractMetric {
  if (input.contract?.metric) return input.contract.metric;
  if (input.format === "duration") return "moving_sec";
  if (input.format === "personal_target" || input.sport === "strength" || input.sport === "all") {
    return "sessions";
  }
  return "distance_m";
}

function crewMemberWeekValueForMetric(
  row: { distance: number; movingSec: number; sessions: number },
  metric: CrewContractMetric,
): number {
  if (metric === "sessions") return row.sessions;
  if (metric === "moving_sec") return row.movingSec;
  if (metric === "contributors") return row.sessions > 0 ? 1 : 0;
  return row.distance;
}

export function crewMemberWeekValue(
  entries: CrewWeekRelayInput["entries"],
  userId: string,
  metric: CrewContractMetric,
): number {
  const row = crewEntryTotals(entries).get(userId);
  if (!row) return 0;
  return crewMemberWeekValueForMetric(row, metric);
}

export function filterCrewMembersWithPeriodActivity<
  T extends { user_id: string },
>(
  members: readonly T[],
  entries: CrewWeekRelayInput["entries"],
  metric: CrewContractMetric,
): T[] {
  const totals = crewEntryTotals(entries);
  return members.filter((m) => {
    const row = totals.get(m.user_id);
    if (!row) return false;
    return crewMemberWeekValueForMetric(row, metric) > 0;
  });
}

function crewMemberContributions(
  input: CrewWeekRelayInput,
  metric: CrewContractMetric,
) {
  const byUser = crewEntryTotals(input.entries);
  return input.members.map((m) => {
    const totals = byUser.get(m.user_id) ?? {
      distance: 0,
      movingSec: 0,
      sessions: 0,
    };
    const value =
      metric === "sessions"
        ? totals.sessions
        : metric === "moving_sec"
          ? totals.movingSec
          : metric === "contributors"
            ? totals.sessions > 0
              ? 1
              : 0
            : totals.distance;
    return {
      id: m.user_id,
      name: m.display_name,
      value,
      sessions: totals.sessions,
    };
  });
}

export interface CrewWeekRelayInput {
  members: {
    user_id: string;
    display_name: string;
    avatar_url?: string | null;
  }[];
  entries: {
    user_id: string;
    distance_m: number;
    moving_sec: number;
    session_count?: number;
  }[];
  sport: string;
  format: string;
  targetSessions: number;
  targetHours?: number | null;
  targetDistanceM?: number | null;
  previousDistanceM?: number | null;
  contract?: {
    metric: CrewContractMetric;
    target: number;
  } | null;
}
/** An explicit distance goal and a previous-week comparison are distinct, labeled baselines. */
export function crewWeekRelay(input: CrewWeekRelayInput) {
  const contractTarget =
    input.contract &&
    Number.isFinite(input.contract.target) &&
    Number(input.contract.target) > 0
      ? Number(input.contract.target)
      : null;
  const metric = resolveCrewWeekMetric(input);
  const sessions = metric === "sessions";
  const durationTarget =
    metric === "moving_sec" &&
    Number.isFinite(input.targetHours) &&
    Number(input.targetHours) > 0
      ? Number(input.targetHours) * 3600
      : null;
  const distanceTarget =
    Number.isFinite(input.targetDistanceM) && Number(input.targetDistanceM) > 0
      ? Number(input.targetDistanceM)
      : null;
  const baseline =
    Number.isFinite(input.previousDistanceM) &&
    Number(input.previousDistanceM) > 0
      ? Number(input.previousDistanceM)
      : null;
  const target =
    contractTarget ??
    (metric === "moving_sec"
      ? durationTarget
      : sessions
        ? input.targetSessions * input.members.length
        : (distanceTarget ?? baseline));
  const kind =
    metric === "moving_sec"
      ? "time"
      : metric === "contributors"
        ? "contributors"
        : sessions
          ? "sessions"
          : distanceTarget || contractTarget != null
            ? "distance"
            : baseline
              ? "baseline"
              : "unknown";
  const contributions = crewMemberContributions(input, metric);
  // Assign colors from the full roster before hiding members without activity.
  const model = crewRelay(contributions, target);
  model.segments = model.segments.filter((m) => m.value > 0);
  const rosterSize = input.members.length;
  const inactiveCount = Math.max(0, rosterSize - model.segments.length);
  return {
    model,
    metric,
    sessions,
    kind,
    target: model.target,
    rosterSize,
    activeCount: model.segments.length,
    inactiveCount,
    label:
      kind === "time"
        ? "Shared time target"
        : kind === "contributors"
          ? "Active teammates target"
          : kind === "sessions"
            ? "Shared session target"
            : kind === "distance"
              ? "Shared distance target"
              : kind === "baseline"
                ? "Last week’s distance"
                : input.previousDistanceM === 0
                  ? "No distance recorded last week"
                  : "Last-week comparison unavailable",
  };
}
