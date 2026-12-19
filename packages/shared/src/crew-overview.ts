import { APP_TIMEZONE, weeklyPeriodBounds } from "./period";
import { crewWeekRelay, type CrewWeekRelayInput } from "./compete/crew-relay";
import { formatCrewRelayVolume } from "./crew-relay-presentation";
import type { CrewActivityPage } from "./crew-activity";
import { distanceUnitLabel, formatDistanceM } from "./compete/engine";
import type { CrewContractMetric } from "./crew-passport";
import type { SportId, UnitSystem } from "./compete/sports";

export type CrewOverviewInput = Omit<CrewWeekRelayInput, "entries"> & {
  entries: (CrewWeekRelayInput["entries"][number] & { started_at: string })[];
  units?: UnitSystem;
  now: string;
  replayEntries?: CrewOverviewInput["entries"];
  /** Account calendar for replay labels (defaults to Eastern). */
  displayTimeZone?: string;
};

export function crewLineup<T extends { user_id: string; display_name: string }>(
  members: readonly T[],
  entries: CrewOverviewInput["entries"],
  sport: string,
  metric?: CrewContractMetric,
) {
  const activeMetric = metric ?? (sport === "strength" || sport === "all" ? "sessions" : "distance_m");
  const totals = new Map<string, number>();
  for (const e of entries) {
    const add = activeMetric === "sessions"
      ? Number(e.session_count ?? 1)
      : activeMetric === "moving_sec"
        ? Number(e.moving_sec || 0)
        : activeMetric === "contributors"
          ? (Number(e.session_count ?? 1) > 0 ? 1 : 0)
          : Number(e.distance_m);
    totals.set(
      e.user_id,
      activeMetric === "contributors"
        ? Math.max(totals.get(e.user_id) ?? 0, add)
        : (totals.get(e.user_id) ?? 0) + add,
    );
  }
  return members.slice().sort((a, b) => (totals.get(b.user_id) ?? 0) - (totals.get(a.user_id) ?? 0) || a.display_name.localeCompare(b.display_name) || a.user_id.localeCompare(b.user_id));
}

function crewMetricReading(metric: CrewContractMetric, value: number, units?: UnitSystem): string {
  if (metric === "moving_sec") return String(Number((value / 3600).toFixed(1)));
  if (metric === "sessions" || metric === "contributors") return String(Math.floor(value + 1e-9));
  return formatDistanceM(value, units);
}

function crewMetricUnit(metric: CrewContractMetric, units?: UnitSystem): string {
  if (metric === "moving_sec") return "hours";
  if (metric === "sessions") return "sessions";
  if (metric === "contributors") return "teammates";
  return distanceUnitLabel(units);
}

/** Chronological activity events; equal timestamps still replay one event at a time. */
/** Member whose activity is currently animating during weekly replay scrub/playback. */
export function crewReplayHighlightMember(
  events: readonly { user_id: string }[],
  progress: number,
): string | null {
  if (!events.length || progress >= 1) return null;
  const cursor = Math.max(0, Math.min(1, progress)) * events.length;
  const step = Math.min(events.length - 1, Math.floor(cursor));
  return events[step]!.user_id;
}

export function crewReplayEvents(input: CrewOverviewInput, entries: CrewOverviewInput["entries"]) {
  const week = weeklyPeriodBounds(new Date(input.now));
  const members = new Set(input.members.map(m => m.user_id));
  return entries.filter(e => {
    const at = Date.parse(e.started_at);
    return members.has(e.user_id) && at >= week.startsAt.getTime() && at < week.endsAt.getTime() && at <= Date.parse(input.now);
  }).slice().sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at) || a.user_id.localeCompare(b.user_id));
}

/** Fractional event cursors are display-only, matching competition replay. */
export function crewContractRemainingText(view: {
  relay: {
    target: number | null;
    metric: CrewContractMetric;
    model: { total: number };
  };
  sport: string;
  units?: UnitSystem;
}): string | null {
  const { target, metric, model } = view.relay;
  if (typeof target !== "number" || !Number.isFinite(target) || target <= 0) return null;
  const total = Number.isFinite(model.total) ? model.total : 0;
  if (total >= target) return "Goal reached";
  const remaining = Math.max(0, target - total);
  if (metric === "moving_sec") {
    const hours = Math.max(0.1, Number((remaining / 3600).toFixed(1)));
    return `${hours} ${hours === 1 ? "hour" : "hours"} to go`;
  }
  if (metric === "sessions") {
    const count = Math.max(1, Math.ceil(remaining));
    return `${count} ${count === 1 ? "session" : "sessions"} to go`;
  }
  if (metric === "contributors") {
    const count = Math.max(1, Math.ceil(remaining));
    return `${count} ${count === 1 ? "member" : "members"} to go`;
  }
  return `${formatCrewRelayVolume(false, view.sport as SportId, remaining, view.units, metric)} to go`;
}

export function crewOverview(input: CrewOverviewInput, progress = 1, events: CrewOverviewInput["entries"] = []) {
  const cursor = Math.max(0, Math.min(1, progress)) * events.length;
  const step = Math.floor(cursor), fraction = cursor - step;
  const entries = progress >= 1 ? input.entries : events.slice(0, step + (fraction > 0 ? 1 : 0)).map((e, i) => {
    const weight = i < step ? 1 : fraction;
    return { ...e, distance_m: e.distance_m * weight, moving_sec: e.moving_sec * weight, session_count: (e.session_count ?? 1) * weight };
  });
  const relay = crewWeekRelay({ ...input, entries });
  const full = crewWeekRelay(input);
  const scale = Math.max(1, full.model.total, full.target ?? 0) * 1.2;
  let offset = 0;
  const partial = new Map(relay.model.segments.map(s => [s.id, s]));
  // Keep scale, avatar positions and teammate colors stable while a block grows.
  relay.model = { ...relay.model, finish: full.model.finish, segments: full.model.segments.map(s => {
    const row = partial.get(s.id), value = row?.value ?? 0, start = offset / scale;
    offset += value;
    return { ...s, value, sessions: row?.sessions ?? 0, start, fraction: value / scale, share: relay.model.total ? value / relay.model.total : 0 };
  }) };
  const discrete = relay.metric === "sessions" || relay.metric === "contributors";
  const volume = (value: number) =>
    formatCrewRelayVolume(relay.sessions, input.sport as SportId, discrete ? Math.floor(value + 1e-9) : value, input.units, relay.metric);
  const contributors = full.model.segments.filter(s => s.value > 0).length;
  const complete = full.target != null && full.model.total >= full.target;
  const fullCrew = input.members.length > 0 && contributors === input.members.length;
  const lineup = crewLineup(input.members, input.entries, input.sport, full.metric);
  const event = events[Math.min(events.length - 1, step)];
  const displayTz = input.displayTimeZone ?? APP_TIMEZONE;
  const replayLabel = progress >= 1 ? "Now" : progress <= 0 ? "Start" : event ? new Date(event.started_at).toLocaleDateString("en-US", { weekday: "short", timeZone: displayTz }) : "Start";
  const reading = crewMetricReading(relay.metric, relay.model.total, input.units);
  const targetReading = relay.target == null ? null : crewMetricReading(relay.metric, relay.target, input.units);
  const unit = crewMetricUnit(relay.metric, input.units);
  const remainingText = crewContractRemainingText({ relay, sport: input.sport, units: input.units });
  return { relay, entries, volume, contributors, complete, fullCrew, lineup, replayLabel,
    reading,
    targetReading,
    unit,
    remainingText,
  };
}

/** Exhaust the existing scoped activity reader so replay is never a partial week. */
export async function readCrewReplay(read: (cursor: CrewActivityPage["next"]) => Promise<CrewActivityPage>, sport?: string | null) {
  const entries: CrewOverviewInput["entries"] = [];
  let cursor: CrewActivityPage["next"] = null;
  do {
    const page = await read(cursor);
    entries.push(...page.activities.filter(a => !sport || a.sport === sport).map(a => ({ user_id: a.userId, distance_m: a.distanceM, moving_sec: a.movingSec, started_at: a.startedAt })));
    cursor = page.next;
  } while (cursor);
  return entries;
}
