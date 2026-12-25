import { arenaValueDecimals, isGeographicArenaUnit } from "./compete-field-view";
import { fieldDefaultSpan } from "./field-course";
import { arenaBaselineStorageKey, ordinalPlace, readArenaBaseline, reconcileArenaOvertake, serializeArenaBaseline, type ArenaOvertakePlan, type ArenaSceneLane } from "./arena-view";
import { coursePassEventsFromMoment, coursePassLaterals } from "./course-pass-lateral";
import { raceEffortMetres, type CourseReplayFrame } from "./race-course";
import { buildArenaModel, competePeriodWindow, type ArenaDistanceUnit } from "./phone-views";
import { competeNow, type Action } from "./compete/engine";
import { initialsFromName } from "./compete/track";
import { competitionTrack, sportById, type CompeteState, type SportId } from "./compete/sports";

export interface CompetitionMoment {
  id: string;
  receiptId?: string;
  fieldId?: string;
  sport: SportId;
  periodStart?: string;
  periodEnd?: string;
  unit: ArenaDistanceUnit;
  lanes: ArenaSceneLane[];
  plan: ArenaOvertakePlan;
}

/** Presentation only; never changes accepted volume, rankings or receipts. */
export interface CompetitionReplayTuning {
  durationMs?: number;
  slowdownWeight?: number;
  zoomBoost?: number;
}

/** Separate from the browsable field: visiting a tab must never consume an event. */
/** v2: lane baselines use hrs/steps volumes instead of legacy effort points. */
export const momentStorageKey = (arenaKey: string) => `moment:v2:${arenaKey}`;

export function competitionMomentSnapshots(state: CompeteState, account: string) {
  const now = competeNow(state);
  return state.ratings.filter(r => r.optedIn && state.enrollments.some(e => e.sport === r.sport)).map(r => {
    const enrollment = state.enrollments.find(e => e.sport === r.sport);
    const track = competitionTrack(r.sport);
    const arena = buildArenaModel(state, now, track, r.sport);
    const window = competePeriodWindow(state, now, r.sport);
    const period = window.startsAt.toISOString();
    const lanes: ArenaSceneLane[] = arena.lanes.filter(l => !l.ghost).map(l => ({ id: l.id, name: l.name, initials: initialsFromName(l.name), you: l.you, avatarUrl: l.avatarUrl, lastUpdated: l.lastUpdated, value: l.values[2] }));
    const arenaKey = arenaBaselineStorageKey(account, r.sport, track);
    return { sport: r.sport, fieldId: enrollment?.fieldId ?? undefined, unit: arena.unit, period, periodEnd: window.endsAt.toISOString(), lanes, arenaKey, key: momentStorageKey(arenaKey), value: serializeArenaBaseline(period, lanes, arena.unit) };
  });
}

export function competitionMoments(state: CompeteState, account: string, read: (key: string) => string | null) {
  return competitionMomentSnapshots(state, account).flatMap(s => {
    const previous = readArenaBaseline(read(s.key), s.period, s.unit);
    const plan = reconcileArenaOvertake(s.lanes, previous);
    if (!plan) return [];
    const common = { sport: s.sport, fieldId: s.fieldId, unit: s.unit, lanes: s.lanes, periodStart: s.period, periodEnd: s.periodEnd };
    if (plan.hasOvertake && plan.passedByIds?.length) {
      const middleRank = 1 + Object.values(plan.rivals).filter(r => r.endValue > plan.youBefore + .00001).length;
      const rivalPlan: ArenaOvertakePlan = { ...plan, hasOvertake: false, overtakenIds: [], youAfter: plan.youBefore, rankAfter: middleRank,
        rivals: Object.fromEntries(Object.entries(plan.rivals).map(([id, r]) => [id, { ...r, overtaken: false }])) };
      const ownPlan: ArenaOvertakePlan = { ...plan, passedByIds: [], passedByNames: [], rankBefore: middleRank, anyRivalMoved: false, rivalSlideEnd: 0,
        rivals: Object.fromEntries(Object.entries(plan.rivals).map(([id, r]) => [id, { ...r, startValue: r.endValue, moved: false, passedYou: false }])) };
      return [
        { ...common, id: `${s.key}:${s.value}:rivals`, plan: rivalPlan },
        { ...common, id: `${s.key}:${s.value}:you`, plan: ownPlan },
      ];
    }
    return [{ ...common, id: `${s.key}:${s.value}`, plan } satisfies CompetitionMoment];
  });
}

function momentQueueSlot(id: string, sport: SportId, periodStart: string | undefined): string {
  const period = periodStart ?? "";
  if (id.endsWith(":you")) return `${sport}:${period}:you`;
  if (id.endsWith(":rivals")) return `${sport}:${period}:rivals`;
  return `${sport}:${period}`;
}

/** Reconcile a queued moment with the latest field and baseline (drops stale replays after background refresh). */
export function resolveCompetitionMoment(
  moment: CompetitionMoment,
  state: CompeteState,
  account: string,
  read: (key: string) => string | null,
): CompetitionMoment | null {
  const slot = momentQueueSlot(moment.id, moment.sport, moment.periodStart);
  return (
    competitionMoments(state, account, read).find(
      (row) => momentQueueSlot(row.id, row.sport, row.periodStart) === slot,
    ) ?? null
  );
}

/** Exclude before reducing, so deselected volume never awards a milestone first. */
export function selectedSyncActions(actions: Action[], selected: readonly string[]): Action[] {
  const ids = new Set(selected);
  return actions.flatMap(a => [
    ...(a.activities ?? []).filter(activity => !ids.has(activity.id)).map(activity => ({
      type: "set-disposition", activityId: activity.id, disposition: "excluded", accountId: a.accountId, now: a.now,
    } satisfies Action)),
    { ...a, activities: a.activities?.map(activity => ids.has(activity.id) ? activity : {
      ...activity, disposition: "excluded" as const, dispositionReason: "Deselected during sync review.",
    }) },
  ]);

}

/** Slow down around every crossing, independent of how many peers were passed. */
export function photoFinishFrame(moment: CompetitionMoment, progress: number, slowdownWeight = 18) {
  const p = Math.max(0, Math.min(1, progress));
  const { plan } = moment;
  const peers = Object.values(plan.rivals).filter(r => r.overtaken || r.passedYou);
  const passedBy = !plan.hasOvertake;
  const passEvents = coursePassEventsFromMoment(plan, moment.unit);
  const crossingTravel = (rivalId: string) =>
    passEvents.find((event) =>
      passedBy ? event.moverId === rivalId : event.moverId === plan.youId && event.otherId === rivalId,
    )?.crossingTravel ?? 0.5;
  const crossings = passEvents.map((event) => event.crossingTravel ?? 0.5).sort((a, b) => a - b);
  // Integrate a low speed near each pass and invert its cumulative timeline.
  const weights = Array.from({ length: 240 }, (_, i) => {
    const t = (i + .5) / 240;
    return 1 + crossings.reduce((n, c) => n + slowdownWeight * Math.exp(-Math.pow((t - c) / .045, 2)), 0);
  });
  const total = weights.reduce((n, w) => n + w, 0);
  const target = Math.max(0, Math.min(1, (p - .1) / .8)) * total;
  let sum = 0, travel = 1;
  for (let i = 0; i < weights.length; i++) {
    if (sum + weights[i] >= target) { travel = (i + (target - sum) / weights[i]) / weights.length; break; }
    sum += weights[i];
  }
  if (p >= .9) travel = 1;
  if (p <= .1) travel = 0;
  const youValue = travel === 1 ? plan.youAfter : travel === 0 ? plan.youBefore : plan.youBefore + (plan.youAfter - plan.youBefore) * travel;
  const values: Record<string, number> = { [plan.youId]: youValue };
  for (const r of Object.values(plan.rivals)) values[r.id] = passedBy && travel < 1 ? r.startValue + (r.endValue - r.startValue) * travel : r.endValue;
  const passed = peers.filter(r => passedBy ? values[r.id] > youValue : youValue > r.endValue);
  const nearest = peers.slice().sort((a, b) => Math.abs(values[a.id] - youValue) - Math.abs(values[b.id] - youValue))[0];
  // Blend all crossings, so changing the nearest rival cannot reset the zoom.
  // A broad envelope holds the close view between consecutive overtakes.
  const focus = crossings.reduce((strongest, at) => Math.max(strongest, Math.exp(-Math.pow((travel - at) / .16, 2))), 0);
  const rank = 1 + Object.values(plan.rivals).filter(r => values[r.id] > youValue).length;
  const passEffects = plan.hasOvertake && p < .9 ? passed.flatMap(r => {
    const elapsed = travel - crossingTravel(r.id);
    return elapsed > 0 && elapsed < .08 ? [{ id: r.id, strength: 1 - elapsed / .08 }] : [];
  }) : [];
  return { passEffects, progress: p, travel, youValue, values, count: p >= 1 ? peers.length : passed.length, rank: p >= 1 ? plan.rankAfter : rank, focus, nearestId: nearest?.id, done: p >= 1 };
}

/** Geographic map replay slice shared by moment and floating-core overtakes. */
export function competitionMomentMapReplay(
  moment: CompetitionMoment,
  progress: number,
  overrides: {
    slowdownWeight?: number;
    zoomBoost?: number;
    passEffects?: CourseReplayFrame["passEffects"];
  } = {},
): CourseReplayFrame {
  const frame = photoFinishFrame(moment, progress, overrides.slowdownWeight ?? 18);
  const alongMetres = raceEffortMetres(frame.youValue, moment.unit) ?? undefined;
  const passLaterals = coursePassLaterals(
    moment.lanes.map((lane) => lane.id),
    coursePassEventsFromMoment(moment.plan, moment.unit),
    { travel: frame.travel, alongMetres },
  );
  return {
    focus: frame.focus,
    nearestId: frame.nearestId,
    passLaterals,
    zoomBoost: overrides.zoomBoost ?? 0,
    passEffects: overrides.passEffects ?? frame.passEffects,
  };
}

/** Replay the complete captured field using the production lane geometry. */
export function competitionMomentScene(moment: CompetitionMoment, progress: number, tuning: CompetitionReplayTuning = {}) {
  const frame = photoFinishFrame(moment, progress, tuning.slowdownWeight);
  const lanes = moment.lanes.map(lane => ({ ...lane, value: frame.values[lane.id] ?? lane.value }));
  const standings = [...lanes].sort((a, b) => b.value - a.value).map(lane => ({
    ...lane, place: 1 + lanes.filter(peer => peer.value > lane.value).length,
  }));
  const ownIndex = standings.findIndex(lane => lane.you);
  const start = Math.max(0, Math.min(ownIndex - 1, standings.length - 3));
  const rival = frame.nearestId ? frame.values[frame.nearestId] : frame.youValue;
  const replayFocusIds = [moment.plan.youId, ...(frame.nearestId ? [frame.nearestId] : [])];
  const alongMetres = raceEffortMetres(frame.youValue, moment.unit) ?? undefined;
  const passLaterals = coursePassLaterals(
    lanes.map((lane) => lane.id),
    coursePassEventsFromMoment(moment.plan, moment.unit),
    { travel: frame.travel, alongMetres },
  );
  return { ...frame, zoomBoost: tuning.zoomBoost ?? 0, lanes, replayFocusIds, passLaterals, ranked: standings, standings: standings.slice(start, start + 3), view: {
    center: (frame.youValue+rival)/2,
    span: Math.max(fieldDefaultSpan(moment.unit) * (1 - frame.focus * .18) / 2 ** ((tuning.zoomBoost ?? 0) * frame.focus),Math.abs(frame.youValue-rival)*3),
  } };
}

export interface CompetitionMomentSummary {
  sportLabel: string;
  headline: string;
  tone: "gain" | "steady" | "passed";
  overtakeCount: number;
  overtakeLabel: string | null;
}

/** Concise single-row progress summary for the top replay chip, updating live as crossings occur. */
export function competitionMomentProgressSummary(
  moment: CompetitionMoment,
  frame: ReturnType<typeof photoFinishFrame>,
): CompetitionMomentSummary {
  const sportName = sportById(moment.sport).name;
  const sportLabel = `${sportName} · Replay`;
  const decimals = arenaValueDecimals(moment.unit);
  const delta = Math.max(0, moment.plan.youAfter - moment.plan.youBefore);
  const deltaText = `+${delta.toFixed(decimals)} ${moment.unit} added`;
  const passedBy = !moment.plan.hasOvertake && Boolean(moment.plan.passedByIds?.length);

  if (moment.plan.hasOvertake) {
    const overtakeCount = moment.plan.overtakenIds.length > 0 ? frame.count : 0;
    const overtakeLabel = moment.plan.overtakenIds.length > 0
      ? `${overtakeCount} ${overtakeCount === 1 ? "overtake" : "overtakes"}`
      : null;
    return {
      sportLabel,
      headline: delta > 0 ? deltaText : `Moved into ${ordinalPlace(frame.rank)}`,
      tone: "gain",
      overtakeCount,
      overtakeLabel,
    };
  }

  if (passedBy) {
    return {
      sportLabel,
      headline: frame.count > 0 || frame.done ? `Moved to ${ordinalPlace(frame.rank)}` : `In ${ordinalPlace(moment.plan.rankBefore)}`,
      tone: "passed",
      overtakeCount: 0,
      overtakeLabel: null,
    };
  }

  return {
    sportLabel,
    headline: delta > 0 ? deltaText : `${sportName} update`,
    tone: "steady",
    overtakeCount: 0,
    overtakeLabel: null,
  };
}

/** Feed rows representing this moment when the full field activity ledger is unavailable (local preview). */
export function competitionMomentFeedEntries(
  moment: CompetitionMoment,
  youName: string,
  youAvatarUrl: string | null = null,
  fallbackAt: string = new Date().toISOString(),
  revealCount?: number,
) {
  const decimals = arenaValueDecimals(moment.unit);
  const delta = Math.max(0, moment.plan.youAfter - moment.plan.youBefore).toLocaleString("en-US", { maximumFractionDigits: decimals });
  const laneById = new Map(moment.lanes.map(lane => [lane.id, lane]));
  const youLane = laneById.get(moment.plan.youId);
  const at = youLane?.lastUpdated ?? fallbackAt;
  const passedBy = !moment.plan.hasOvertake && Boolean(moment.plan.passedByIds?.length);
  if (passedBy) {
    if (revealCount === 0) return [];
    const rivalId = moment.plan.passedByIds![0]!;
    const rivalLane = laneById.get(rivalId);
    const names = moment.plan.passedByNames?.length ? moment.plan.passedByNames : [rivalLane?.name ?? "A rival"];
    return [{
      id: `moment:${moment.id}`,
      at: rivalLane?.lastUpdated ?? fallbackAt,
      simulated: true,
      actorId: rivalId,
      actorName: rivalLane?.name ?? names[0]!,
      avatarUrl: rivalLane?.avatarUrl ?? null,
      title: `${names.join(" and ")} overtook ${youName}!`,
      detail: `Place ${moment.plan.rankBefore} → ${moment.plan.rankAfter}`,
      movement: true,
    }];
  }

  const baseEntry = {
    id: `moment:${moment.id}`,
    at,
    simulated: true,
    actorId: moment.plan.youId,
    actorName: youName,
    avatarUrl: youAvatarUrl,
    title: `${youName} logged +${delta} ${moment.unit}`,
    detail: `Place ${moment.plan.rankBefore}`,
    movement: false,
  };

  if (!moment.plan.hasOvertake || !moment.plan.overtakenIds.length) {
    return [baseEntry];
  }

  // Reveal overtaken cards in the order your marker crosses each rival.
  const orderedIds = [...moment.plan.overtakenIds].sort(
    (a, b) => (moment.plan.rivals[a]?.endValue ?? 0) - (moment.plan.rivals[b]?.endValue ?? 0),
  );
  const visible = revealCount === undefined ? orderedIds.length : Math.max(0, Math.min(orderedIds.length, revealCount));
  const passEntries = orderedIds.slice(0, visible).flatMap((rivalId, index) => {
    const rivalName = laneById.get(rivalId)?.name ?? "a rival";
    const fromRank = Math.max(moment.plan.rankAfter, moment.plan.rankBefore - index);
    const toRank = Math.max(moment.plan.rankAfter, fromRank - 1);
    return [{
      id: `moment:${moment.id}:pass:${rivalId}`,
      at,
      simulated: true,
      actorId: moment.plan.youId,
      actorName: youName,
      avatarUrl: youAvatarUrl,
      title: `${youName} overtook ${rivalName}!`,
      detail: `Place ${fromRank} → ${toRank}`,
      movement: true,
    }];
  }).reverse();

  return [...passEntries, baseEntry];
}

/** Receipt computation always uses metric baselines; presentation honors units. */
export function overtakeMomentForUnits(moment: CompetitionMoment, units: CompeteState["units"]): CompetitionMoment {
  const unit = units === "us" ? "mi" : "km";
  if (!isGeographicArenaUnit(moment.unit) || moment.unit === unit) return moment;
  const scale = unit === "mi" ? 1 / 1.609344 : 1.609344;
  return { ...moment, unit, lanes: moment.lanes.map(lane => ({ ...lane, value: lane.value * scale })), plan: {
    ...moment.plan, youBefore: moment.plan.youBefore * scale, youAfter: moment.plan.youAfter * scale,
    rivals: Object.fromEntries(Object.entries(moment.plan.rivals).map(([id, rival]) => [id, { ...rival, startValue: rival.startValue * scale, endValue: rival.endValue * scale }])),
  } };
}
