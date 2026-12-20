import { calculateLiveEffortScore } from "./compete/effort-score";
import { mergeActivities } from "./compete/ledger";
import { activityBaseTrainingXp, activityTrainingXp } from "./compete/training-xp";
import { readAccountEffort } from './compete/effort-account';
import { liveEffortFromActivities } from "./compete/effort-volume";
import { countsForTraining } from "./compete/journal";
import { competeNow } from "./compete/engine";
import type { CompeteState, SportId } from "./compete/sports";
import { SPORT_IDS } from "./compete/sports";
import { APP_TIMEZONE, accountTimeZone, dayKey, shiftAppDay, shiftZonedDay, startOfZonedDay, weeklyPeriodBounds } from "./period";
import type { ChartDatum } from "./chart-scrubber";
import { earliestDataDate, type TrainingBucket } from "./training-view";
import { computeNiceAxisTicks } from "./chart-geometry";

export type OpenLineRange = "week" | "fourWeeks" | "year";
export type EffortHistoryRange = OpenLineRange | "twelveWeeks" | "twentyFourWeeks";
export type EffortScoreSportFilter = SportId | "all";
export const OPEN_LINE_RANGES: readonly { value: OpenLineRange; label: string; ariaLabel: string }[] = [
  { value: "week", label: "1W", ariaLabel: "One week" },
  { value: "fourWeeks", label: "1M", ariaLabel: "One month" },
  { value: "year", label: "1Y", ariaLabel: "One year" },
];

/** Inclusive Eastern lookback excluding today: 7 / 28 / 84 / 168 / 365 calendar days. */
export function effortScoreLookbackDays(range: EffortHistoryRange): number {
  return range === "week" ? 6
    : range === "fourWeeks" ? 27
    : range === "twelveWeeks" ? 83
    : range === "twentyFourWeeks" ? 167
    : 364;
}

export interface OpenLineModel {
  width: number; height: number; top: number; bottom: number;
  segments: string[];
  bridges?: string[];
  trendLine: string;
  line: string; points: ChartDatum[];
  value: string; date: string;
  left: number; right: number;
  xTicks: { x: number; label: string; anchor?: "start" | "middle" | "end" }[];
  yTicks: { y: number; label: string }[];
}

/** Equal-width calendar days in `timeZone`, including 23/25-hour DST days. */
function calendarPosition(at: Date, timeZone: string = APP_TIMEZONE) {
  const start = startOfZonedDay(at, timeZone);
  const end = shiftZonedDay(start, 1, timeZone);
  return Date.parse(`${dayKey(at, timeZone)}T00:00:00Z`) / 86400000
    + (at.getTime() - start.getTime()) / (end.getTime() - start.getTime());
}

export interface OpenLineTimeline {
  start: Date;
  end: Date;
  showTime?: boolean;
  step?: boolean;
  zeroMin?: boolean;
  clampYToZero?: boolean;
  timeZone?: string;
  /** Round Y-axis bounds and tick labels to readable steps (effort score charts). */
  niceYAxis?: boolean;
}

/** Presentation only: no smoothing, interpolation of observations, or scoring writes. */
export function openLineModel(
  rows: readonly { id: string; date: string; value: number; breakBefore?: boolean; inspectable?: boolean }[],
  format: (value: number) => string,
  slots = rows.length,
  timeline?: OpenLineTimeline,
  zeroMin = false,
): OpenLineModel {
  const width = 340, height = 172, top = 28, bottom = 146, left = 44, right = 326;
  const visibleValue = (value: number) => timeline?.clampYToZero ? Math.max(0, value) : value;
  const values = rows.map(row => visibleValue(row.value));
  const low = values.length ? Math.min(...values) : 0, high = values.length ? Math.max(...values) : 1;
  const padding = Math.max(1, (high - low) * .12);
  // Score histories use a local domain; cumulative hour charts retain a zero floor.
  const floorZero = Boolean(zeroMin || timeline?.zeroMin);
  const clampY = Boolean(timeline?.clampYToZero);
  let min: number;
  let max: number;
  let yTickValues: number[];
  if (timeline?.niceYAxis && values.length) {
    const axis = computeNiceAxisTicks(low, high, clampY || floorZero);
    min = clampY ? Math.max(0, axis.yMin) : axis.yMin;
    max = axis.yMax;
    yTickValues = axis.ticks;
  } else {
    const paddedMin = Math.floor(floorZero ? Math.min(0, low) : low - padding);
    min = clampY ? Math.max(0, paddedMin) : paddedMin;
    max = Math.ceil(high + padding);
    yTickValues = [min, Math.min(max, min + Math.ceil((max - min) / 2)), max].filter(
      (value, index, ticks) => ticks.indexOf(value) === index,
    );
  }
  const y = (value: number) => bottom - (value - min) / (max - min || 1) * (bottom - top);
  const x = (i: number) => left + i / Math.max(1, slots - 1) * (right - left);
  const displayTz = timeline?.timeZone ?? APP_TIMEZONE;
  const pos = (at: Date) => calendarPosition(at, displayTz);
  const origin = timeline ? pos(timeline.start) : 0;
  const timeSpan = timeline ? Math.max(.001, pos(timeline.end) - origin) : 1;
  const timeX = (at: string) => left + (pos(new Date(at)) - origin) / timeSpan * (right - left);
  const crossesYear = rows.length > 0 && dayKey(new Date(rows[0]!.date), displayTz).slice(0, 4) !== dayKey(new Date(rows[rows.length - 1]!.date), displayTz).slice(0, 4);
  const dateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", ...(crossesYear ? { year: "numeric" } : {}), timeZone: displayTz });
  const timeFormatter = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: displayTz });
  const date = (value: string) => dateFormatter.format(new Date(value));
  const points = rows.map((row, i) => ({ id: row.id, x: timeline ? timeX(row.date) : x(i), y: y(visibleValue(row.value)), label: timeline?.showTime ? `${date(row.date)}, ${timeFormatter.format(new Date(row.date))}` : date(row.date), value: format(visibleValue(row.value)) }));
  const trace = (pts: readonly { x: number; y: number }[]) => pts.flatMap((point, i) => [
    ...(timeline?.step && i ? [`${point.x.toFixed(1)},${pts[i - 1]!.y.toFixed(1)}`] : []),
    `${point.x.toFixed(1)},${point.y.toFixed(1)}`,
  ]).join(" ");
  const line = trace(points.filter((_, i) => rows[i]?.inspectable !== false));
  const segments: string[] = [];
  let segment: { x: number; y: number }[] = [];
  points.forEach((point, i) => {
    if (rows[i]?.breakBefore && segment.length) {
      segments.push(trace(segment));
      segment = [];
    }
    if (rows[i]?.inspectable === false) return;
    segment.push(point);
  });
  if (segment.length) segments.push(trace(segment));
  const tickDates = timeline
    ? [timeline.start, shiftZonedDay(timeline.start, Math.floor((pos(timeline.end) - pos(timeline.start)) / 2), displayTz), new Date(timeline.end.getTime() - 1)]
    : [rows[0], rows[Math.floor((rows.length - 1) / 2)], rows.at(-1)].map(row => row ? new Date(row.date) : undefined);
  const xTicks = tickDates.flatMap((at, i) => at ? [{ x: timeline ? timeX(at.toISOString()) : x([0, Math.floor((rows.length - 1) / 2), rows.length - 1][i]!), label: date(at.toISOString()) }] : [])
    .filter((tick, i, ticks) => ticks.findIndex(other => other.x === tick.x && other.label === tick.label) === i);

  // Rolling 30-day average trendline across observed rows (excluding synthetic step-before points).
  const trendPts: string[] = [];
  const trendRows = rows
    .map((row, idx) => ({ row, x: points[idx]!.x }))
    .filter(({ row }) => !row.id.startsWith("before:") && !row.id.startsWith("hold:"));
  if (trendRows.length >= 2) {
    const windowMs = 30 * 86400000;
    for (let i = 0; i < trendRows.length; i++) {
      const rowMs = Date.parse(trendRows[i]!.row.date);
      let sum = 0;
      let count = 0;
      for (let j = i; j >= 0; j--) {
        const jMs = Date.parse(trendRows[j]!.row.date);
        const inWindow = Number.isFinite(rowMs) && Number.isFinite(jMs)
          ? rowMs - jMs <= windowMs
          : i - j < 30;
        if (!inWindow) break;
        sum += trendRows[j]!.row.value;
        count += 1;
      }
      const avg = count > 0 ? sum / count : trendRows[i]!.row.value;
      trendPts.push(`${trendRows[i]!.x.toFixed(1)},${y(avg).toFixed(1)}`);
    }
  }
  const trendLine = trendPts.join(" ");

  return { width, height, top, bottom, left, right, points: points.filter((_, i) => rows[i]?.inspectable !== false), line, trendLine, segments, xTicks,
    yTicks: values.length ? yTickValues.map(value => ({ y: y(value), label: String(Math.round(value)) })) : [],
    value: rows.length ? format(rows[rows.length - 1]!.value) : format(0),
    date: rows.length ? `${date(rows[0]!.date)} – ${date(rows[rows.length - 1]!.date)}` : "No data",
  };
}

/** Current account-calendar training week (Monday–Monday), optionally preceded by three complete weeks. */
export function homeTrainingLine(state: CompeteState, range: "week" | "fourWeeks" = "week", now = competeNow(state), createdAt?: string | null) {
  const displayTz = accountTimeZone(state);
  const period = weeklyPeriodBounds(now, displayTz), days = range === "week" ? 7 : 28;
  const start = shiftZonedDay(period.startsAt, -(days - 7), displayTz);
  const eligible = state.activities.filter(activity => countsForTraining(activity) && Date.parse(activity.startedAt) <= now.getTime());
  if (range === "week") {
    const end = shiftZonedDay(start, 7, displayTz);
    const events = (from: Date, until: Date) => {
      const fromMs = from.getTime();
      const untilMs = Math.min(until.getTime(), end.getTime());
      const sorted = eligible
        .filter(a => {
          const ms = Date.parse(a.startedAt);
          return ms >= fromMs && ms <= untilMs && ms < end.getTime() && a.movingSec > 0;
        })
        .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.id.localeCompare(b.id));
      const activityTimes = new Set(sorted.map(a => Date.parse(a.startedAt)));
      const checkpoints: { id: string; atMs: number; atIso: string }[] = [];
      for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
        const dayMidnight = shiftZonedDay(from, dayOffset, displayTz);
        const nextMidnight = shiftZonedDay(from, dayOffset + 1, displayTz);
        const dayNoon = new Date(Math.round((dayMidnight.getTime() + nextMidnight.getTime()) / 2));
        for (const tick of [dayMidnight, dayNoon]) {
          const tickMs = tick.getTime();
          if (tickMs > fromMs && tickMs < untilMs && !activityTimes.has(tickMs)) {
            const iso = tick.toISOString();
            checkpoints.push({ id: `hold:${iso}`, atMs: tickMs, atIso: iso });
          }
        }
      }
      const rows = [{ id: `start:${from.toISOString()}`, date: from.toISOString(), value: 0 }];
      let hours = 0, aIdx = 0, cIdx = 0;
      while (aIdx < sorted.length || cIdx < checkpoints.length) {
        const nextA = sorted[aIdx];
        const nextC = checkpoints[cIdx];
        if (nextA && (!nextC || Date.parse(nextA.startedAt) <= nextC.atMs)) {
          hours += nextA.movingSec / 3600;
          rows.push({ id: nextA.id, date: nextA.startedAt, value: hours });
          aIdx++;
        } else if (nextC) {
          rows.push({ id: nextC.id, date: nextC.atIso, value: hours });
          cIdx++;
        }
      }
      if (untilMs >= fromMs) {
        rows.push({ id: `end:${until.toISOString()}`, date: until.toISOString(), value: hours });
      }
      return rows;
    };
    const chart = openLineModel(
      now < start ? [] : events(start, new Date(Math.min(now.getTime(), end.getTime()))),
      value => value.toFixed(1),
      7,
      { start, end, showTime: true, zeroMin: true, timeZone: displayTz },
    );
    return { ...chart, xTicks: Array.from({ length: 7 }, (_, i) => ({
      x: chart.left + (i + 0.5) / 7 * (chart.right - chart.left),
      label: shiftZonedDay(start, i, displayTz).toLocaleDateString("en-US", { weekday: "short", timeZone: displayTz }),
      anchor: "middle" as const,
    })) };
  }
  const available = earliestDataDate(state, now, createdAt) ?? now;
  const clampedStart = new Date(Math.max(start.getTime(), startOfZonedDay(available, displayTz).getTime()));
  const byDay = new Map<string, number>();
  for (const activity of eligible) {
    const key = dayKey(new Date(activity.startedAt), displayTz);
    byDay.set(key, (byDay.get(key) ?? 0) + Math.max(0, activity.movingSec));
  }
  const cumulative = (from: Date, count: number) => {
    let hours = 0;
    return Array.from({ length: count }, (_, i) => {
      const at = shiftZonedDay(from, i, displayTz), id = dayKey(at, displayTz);
      hours += (byDay.get(id) ?? 0) / 3600;
      return { id, date: at.toISOString(), value: hours };
    });
  };
  const activeDays = Array.from({ length: days }, (_, i) => shiftZonedDay(start, i, displayTz))
    .filter(at => dayKey(at, displayTz) >= dayKey(clampedStart, displayTz) && dayKey(at, displayTz) <= dayKey(now, displayTz));
  const elapsed = activeDays.length;
  const cumRows: { id: string; date: string; value: number; inspectable?: boolean }[] = cumulative(clampedStart, elapsed);
  if (cumRows.length === 1) {
    cumRows.unshift({ id: `start:${clampedStart.toISOString()}`, date: clampedStart.toISOString(), value: 0, inspectable: false });
  }
  return openLineModel(cumRows, value => value.toFixed(1), days, {
    start: clampedStart, end: shiftZonedDay(clampedStart, days, displayTz),
    zeroMin: true, timeZone: displayTz,
  }, true);
}

/** Shared zero-based bars and average, excluding future buckets on both platforms. */
export function benchmarkBars(
  buckets: readonly TrainingBucket[],
  now: Date,
  timeZone: string = APP_TIMEZONE,
  visibleFrom?: Date | null,
) {
  const width = 340, height = 200, top = 28, bottom = 154, left = 32, right = 332;
  const floorMs = visibleFrom ? startOfZonedDay(visibleFrom, timeZone).getTime() : null;
  const scoped = floorMs == null
    ? buckets
    : buckets.filter(bucket => Date.parse(bucket.start) >= floorMs);
  const recorded = scoped.filter(bucket => Date.parse(bucket.start) <= now.getTime());
  const average = recorded.length ? recorded.reduce((sum, bucket) => sum + bucket.movingSec, 0) / recorded.length : 0;
  const maxSec = Math.max(3600, ...scoped.map(bucket => bucket.movingSec));
  const topHour = Math.max(1, Math.ceil(maxSec / 3600 * 1.05));
  const max = topHour * 3600;
  const y = (seconds: number) => bottom - seconds / max * (bottom - top);
  const slot = (right - left) / Math.max(1, scoped.length);
  const bars = scoped.map((bucket, i) => ({ ...bucket, x: left + (i + .5) * slot, y: y(bucket.movingSec), future: Date.parse(bucket.start) > now.getTime() }));
  const points = bars.filter(bar => !bar.future).map(bar => ({ id: bar.start, x: bar.x, y: bar.y,
    label: new Date(bar.start).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone }), value: (bar.movingSec / 3600).toFixed(1) }));
  const tickHours = [0, topHour / 2, topHour];
  const formatHour = (h: number) => Number.isInteger(h) ? String(h) : h.toFixed(1);
  return { width, height, top, bottom, left, right, bars, points, barWidth: slot * .62, average, averageY: y(average),
    ticks: tickHours.map(h => ({ label: formatHour(h), y: y(h * 3600) })),
  };
}

function effortScoreAt(
  events: readonly { occurredAt: string; scoreBefore: number; scoreAfter: number }[],
  at: Date,
  fallback: number,
) {
  const prior = events.filter(event => Date.parse(event.occurredAt) < at.getTime()).at(-1);
  if (prior) return prior.scoreAfter;
  const next = events.find(event => Date.parse(event.occurredAt) >= at.getTime());
  return next ? next.scoreBefore : fallback;
}

function liveEffortScore(
  state: CompeteState,
  sport: SportId,
  track: "open" | "verified",
  at: Date,
) {
  const rating = state.ratings.find((r) => r.sport === sport);
  return (
    readAccountEffort(state, sport, at)?.liveScore ??
    (track === "verified" ? rating?.verifiedElo : rating?.openElo) ??
    0
  );
}

/** Current score versus the score at the start of the selected account-calendar window. */
export function effortScoreComparison(
  state: CompeteState,
  track: "open" | "verified",
  range: EffortHistoryRange,
  now = competeNow(state),
  sport: EffortScoreSportFilter = state.primary,
): { current: number; prior: number; pct: number } | null {
  const displayTz = accountTimeZone(state);
  const start = shiftZonedDay(now, -effortScoreLookbackDays(range), displayTz);
  if (sport === "all") {
    let current = 0;
    let prior = 0;
    let any = false;
    for (const id of SPORT_IDS) {
      const next = effortScoreComparison(state, track, range, now, id);
      if (!next) continue;
      any = true;
      current = Math.max(current, next.current);
      prior = Math.max(prior, next.prior);
    }
    if (!any || !Number.isFinite(prior) || prior === 0) return null;
    return { current, prior, pct: ((current - prior) / prior) * 100 };
  }
  const chartEvents = effortScoreEvents(state, sport, track, now);
  if (!chartEvents.length) return null;
  const inWindow = chartEvents.some(event => Date.parse(event.occurredAt) >= start.getTime());
  if (!inWindow) return null;
  const current = liveEffortScore(state, sport, track, now);
  const prior = effortScoreAt(chartEvents, start, current);
  if (!Number.isFinite(prior) || prior === 0) return null;
  return { current, prior, pct: ((current - prior) / prior) * 100 };
}

function effortScoreEvents(state: CompeteState, sport: SportId, track: "open" | "verified", now: Date) {
  const recorded = (state.effortScoreEvents ?? []).filter(event => event.sport === sport && event.track === track
    && Number.isFinite(Date.parse(event.occurredAt)) && Date.parse(event.occurredAt) <= now.getTime()
    && Number.isFinite(event.scoreBefore) && Number.isFinite(event.scoreAfter))
    .slice().sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt) || a.id.localeCompare(b.id, "en", { numeric: true }));
  const anchor = state.effortAccounts?.[sport]?.historyAnchor;
  if (anchor && Date.parse(anchor.occurredAt) <= now.getTime()) {
    return [
      { id: "effort-start", occurredAt: anchor.displayAt ?? anchor.occurredAt, scoreBefore: 0, scoreAfter: anchor.score },
      ...recorded.filter(event => Date.parse(event.occurredAt) > Date.parse(anchor.occurredAt)),
    ];
  }
  const firstRecordedAt = recorded[0] ? Date.parse(recorded[0].occurredAt) : Infinity;
  const legacy = state.periodResults.filter(result => result.sport === sport && result.track === track
    && Number.isFinite(Date.parse(result.periodEnd)) && Date.parse(result.periodEnd) < firstRecordedAt
    && Date.parse(result.periodEnd) <= now.getTime() && result.eloBefore !== result.eloAfter)
    .map(result => ({ id: `settlement:${result.id}`, occurredAt: result.periodEnd, scoreBefore: result.eloBefore, scoreAfter: result.eloAfter }));
  return [...legacy, ...recorded].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt) || a.id.localeCompare(b.id, "en", { numeric: true }));
}

/** Reconstruct the open week's provisional changes from workout timestamps. */
function liveWorkoutScoreRows(state: CompeteState, sport: SportId, now: Date) {
  const account = state.effortAccounts?.[sport];
  const start = weeklyPeriodBounds(now).startsAt;
  if (!account || sport === "walking" || account.nextWeek !== dayKey(start)) return [];

  const history = mergeActivities([], state.activities);
  const historyStart = account.historyAnchor ? Date.parse(account.historyAnchor.occurredAt) : -Infinity;
  const workouts = history
    .filter(activity => activity.sport === sport && Date.parse(activity.startedAt) >= Math.max(start.getTime(), historyStart)
      && Date.parse(activity.startedAt) <= now.getTime() && activityBaseTrainingXp(activity) > 0)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.id.localeCompare(b.id));
  let day = "", trainingXpBeforeToday = 0, trainingXpToday = 0;
  return workouts.map(activity => {
    const at = new Date(activity.startedAt);
    if (account.starter) {
      const { liveScore } = liveEffortFromActivities(state, sport, account.state, at, account.starter, account.trainingStartsAt);
      return { id: `workout:${activity.id}`, date: at.toISOString(), value: liveScore };
    }
    const workoutDay = dayKey(at);
    if (workoutDay !== day) {
      trainingXpBeforeToday += trainingXpToday;
      trainingXpToday = 0;
      day = workoutDay;
    }
    trainingXpToday += activityTrainingXp(activity, history);
    const { liveScore } = calculateLiveEffortScore(sport, account.state, { now: at, trainingXpBeforeToday, trainingXpToday });
    return { id: `workout:${activity.id}`, date: at.toISOString(), value: liveScore };
  });
}

/** The rollout week can be replayed after its opening state has settled. */
function backfillProjectionRows(state: CompeteState, sport: SportId, now: Date, beginning: Date) {
  const anchor = state.effortAccounts?.[sport]?.historyAnchor;
  if (!anchor?.replay) return [];
  const { state: opening, starter } = anchor.replay;
  const start = Date.parse(starter.startsAt);
  const displayAt = Date.parse(anchor.displayAt ?? anchor.occurredAt);
  const appliedAt = Date.parse(anchor.occurredAt);
  const week = weeklyPeriodBounds(new Date(start));
  const last = Math.min(now.getTime(), week.endsAt.getTime() - 1);
  const lower = Math.max(start, displayAt, beginning.getTime());
  const dates = Array.from({ length: 7 }, (_, index) => +shiftAppDay(week.startsAt, index + 1) - 1)
    .filter(at => at >= lower && at <= last && at < now.getTime());
  if (appliedAt >= lower && appliedAt < last && !dates.includes(appliedAt)) dates.push(appliedAt);
  return dates.map(at => {
    const date = new Date(at);
    const { liveScore } = liveEffortFromActivities(state, sport, opening, date, starter, starter.startsAt);
    return { id: `backfill-projection:${at}`, date: date.toISOString(), value: liveScore };
  });
}

type EffortTimelineRow = {
  id: string;
  date: string;
  value: number;
  breakBefore?: boolean;
  inspectable?: boolean;
};

/** Peak score per account-calendar day across sports (never merge by exact timestamp). */
function mergeEffortTimelineRowsMax(
  rowSets: EffortTimelineRow[][],
  displayTz: string,
): EffortTimelineRow[] {
  const merged = new Map<string, EffortTimelineRow>();
  for (const rows of rowSets) {
    for (const row of rows) {
      if (row.id.startsWith("before:") || (row.inspectable === false && row.id !== "baseline")) continue;
      if (row.id === "current") continue;
      const key = dayKey(new Date(row.date), displayTz);
      const existing = merged.get(key);
      if (
        !existing
        || row.value > existing.value
        || (row.value === existing.value && Date.parse(row.date) > Date.parse(existing.date))
      ) {
        merged.set(key, { ...row, id: `day:${key}` });
      }
    }
  }
  const collapsed = [...merged.values()].sort(
    (a, b) => Date.parse(a.date) - Date.parse(b.date),
  );
  const currents = rowSets.flatMap((rows) => rows.filter((row) => row.id === "current"));
  if (currents.length) {
    const current = currents.reduce((peak, row) => (row.value > peak.value ? row : peak));
    const tail = collapsed.at(-1);
    const currentDay = dayKey(new Date(current.date), displayTz);
    if (tail && dayKey(new Date(tail.date), displayTz) === currentDay && tail.value === current.value) {
      collapsed[collapsed.length - 1] = current;
    } else {
      collapsed.push(current);
    }
  }
  const baselines = rowSets
    .map((rows) => rows.find((row) => row.id === "baseline"))
    .filter((row): row is EffortTimelineRow => Boolean(row));
  if (baselines.length && collapsed.length) {
    const earliest = baselines.reduce((a, b) =>
      Date.parse(a.date) <= Date.parse(b.date) ? a : b,
    );
    if (!collapsed.some((row) => row.id === "baseline")) {
      collapsed.unshift(earliest);
    }
  }
  return collapsed;
}

/** One point per calendar day using the last reading that day (drops intraday zigzags). */
function collapseEffortTimelineToDaily(
  rows: EffortTimelineRow[],
  displayTz: string,
): EffortTimelineRow[] {
  const byDay = new Map<string, EffortTimelineRow[]>();
  let baseline: EffortTimelineRow | undefined;
  let current: EffortTimelineRow | undefined;
  for (const row of rows) {
    if (row.id === "baseline") {
      baseline = row;
      continue;
    }
    if (row.id === "current") {
      current = row;
      continue;
    }
    if (row.id.startsWith("before:") || row.inspectable === false) continue;
    const key = dayKey(new Date(row.date), displayTz);
    const bucket = byDay.get(key) ?? [];
    bucket.push(row);
    byDay.set(key, bucket);
  }
  const collapsed: EffortTimelineRow[] = [];
  if (baseline) collapsed.push(baseline);
  for (const key of [...byDay.keys()].sort()) {
    const last = byDay.get(key)!.sort((a, b) => Date.parse(a.date) - Date.parse(b.date)).at(-1)!;
    collapsed.push({ id: `day:${key}`, date: last.date, value: last.value });
  }
  if (!current) return collapsed;
  const currentDay = dayKey(new Date(current.date), displayTz);
  const tail = collapsed.at(-1);
  if (tail && dayKey(new Date(tail.date), displayTz) === currentDay) {
    collapsed[collapsed.length - 1] = {
      ...current,
      id: "current",
      value: current.value,
    };
  } else {
    collapsed.push(current);
  }
  return collapsed;
}

function effortScoreTimelineRows(
  state: CompeteState,
  sport: SportId,
  track: "open" | "verified",
  range: EffortHistoryRange,
  now: Date,
  createdAt?: string | null,
): { rows: EffortTimelineRow[]; effectiveStart: Date; timelineStart: Date; timelineEnd: Date } {
  const displayTz = accountTimeZone(state);
  const start = shiftZonedDay(now, -effortScoreLookbackDays(range), displayTz);
  const anchor = state.effortAccounts?.[sport]?.historyAnchor;
  const available = earliestDataDate(state, now, createdAt) ?? now;
  const anchorDate = anchor && Date.parse(anchor.displayAt ?? anchor.occurredAt);
  const firstDate = anchorDate !== undefined && Number.isFinite(anchorDate) ? new Date(Math.min(available.getTime(), anchorDate)) : available;
  const effectiveStart = new Date(Math.max(start.getTime(), startOfZonedDay(firstDate, displayTz).getTime()));
  const timelineStart = effectiveStart;
  const timelineEnd = shiftZonedDay(timelineStart, effortScoreLookbackDays(range) + 1, displayTz);
  const events = effortScoreEvents(state, sport, track, now);
  const rows: EffortTimelineRow[] = [];
  const current = liveEffortScore(state, sport, track, now);
  const scoreAt = (at: Date) => {
    if (anchor && at.getTime() < Date.parse(anchor.occurredAt)) {
      return at.getTime() < Date.parse(anchor.displayAt ?? anchor.occurredAt) ? 0 : anchor.score;
    }
    return readAccountEffort(state, sport, at)?.liveScore ?? effortScoreAt(events, at, current);
  };
  const eventsInWindow = events.filter(event => Date.parse(event.occurredAt) >= effectiveStart.getTime());
  const workouts = liveWorkoutScoreRows(state, sport, now).filter(row => Date.parse(row.date) >= effectiveStart.getTime());
  const replay = backfillProjectionRows(state, sport, now, effectiveStart);
  const eventDays = new Set([
    ...eventsInWindow.map(event => dayKey(new Date(event.occurredAt), displayTz)),
    ...workouts.map(row => dayKey(new Date(row.date), displayTz)),
    ...replay.map(row => dayKey(new Date(row.date), displayTz)),
  ]);
  const todayKey = dayKey(now, displayTz);
  const startDay = startOfZonedDay(effectiveStart, displayTz);
  const todayStart = startOfZonedDay(now, displayTz);
  type TimelineRow = { id: string; date: string; value: number; breakBefore?: boolean; inspectable?: boolean };
  const dailyRows: TimelineRow[] = [];
  for (let d = 0; ; d += 1) {
    const day = shiftZonedDay(startDay, d, displayTz);
    if (day.getTime() >= todayStart.getTime()) break;
    const key = dayKey(day, displayTz);
    if (key === todayKey || eventDays.has(key)) continue;
    const at = day.getTime() < effectiveStart.getTime() ? effectiveStart : day;
    dailyRows.push({
      id: `day:${key}`,
      date: at.toISOString(),
      value: scoreAt(at),
    });
  }
  const timeline = [
    ...dailyRows.map(row => ({ ...row, kind: "day" as const })),
    ...eventsInWindow.map(event => ({
      id: event.id,
      date: event.occurredAt,
      value: event.scoreAfter,
      scoreBefore: event.scoreBefore,
      kind: "event" as const,
    })),
    ...workouts.map(row => ({ ...row, kind: "day" as const })),
    ...replay.map(row => ({ ...row, kind: "day" as const })),
  ].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  if (!timeline.length || Date.parse(timeline[0]!.date) > effectiveStart.getTime()) {
    rows.push({
      id: "baseline",
      date: effectiveStart.toISOString(),
      value: scoreAt(effectiveStart),
      inspectable: false,
    });
  }
  for (const item of timeline) {
    if (item.kind === "event") {
      if (!rows.length || rows.at(-1)!.value !== item.scoreBefore) {
        rows.push({
          id: `before:${item.id}`,
          date: new Date(Math.max(effectiveStart.getTime(), Date.parse(item.date) - 1)).toISOString(),
          value: item.scoreBefore,
          breakBefore: true,
          inspectable: false,
        });
      }
      rows.push({ id: item.id, date: item.date, value: item.value });
    } else {
      rows.push({ id: item.id, date: item.date, value: item.value });
    }
  }
  rows.push({ id: "current", date: now.toISOString(), value: current, breakBefore: !!rows.length && rows.at(-1)!.value !== current });
  const presentedRows = range === "week" ? rows : collapseEffortTimelineToDaily(rows, displayTz);
  return { rows: presentedRows, effectiveStart, timelineStart, timelineEnd };
}

/** Committed score changes plus the provisional trajectory in the open week. */
export function effortScoreLine(
  state: CompeteState,
  track: "open" | "verified",
  range: EffortHistoryRange,
  now = competeNow(state),
  createdAt?: string | null,
  sport: EffortScoreSportFilter = state.primary,
) {
  const displayTz = accountTimeZone(state);
  const sports = sport === "all" ? [...SPORT_IDS] : [sport];
  const built = sports.map((id) =>
    effortScoreTimelineRows(state, id, track, range, now, createdAt),
  );
  const timelineStart = built.reduce(
    (min, item) => (item.timelineStart.getTime() < min.getTime() ? item.timelineStart : min),
    built[0]!.timelineStart,
  );
  const timelineEnd = built[0]!.timelineEnd;
  const rows = sport === "all"
    ? mergeEffortTimelineRowsMax(built.map((item) => item.rows), displayTz)
    : built[0]!.rows;
  const chart = openLineModel(rows, value => String(Math.round(value)), 7, {
    start: timelineStart,
    end: timelineEnd,
    showTime: range === "week",
    step: false,
    clampYToZero: true,
    timeZone: displayTz,
    niceYAxis: true,
  });
  const startDayPosition = calendarPosition(timelineStart, displayTz);
  const totalDays = calendarPosition(timelineEnd, displayTz) - startDayPosition;
  const bucketDays = Math.max(1, Math.ceil(totalDays / 28));
  const hoursByBucket = new Map<number, number>();
  for (const activity of state.activities) {
    const at = new Date(activity.startedAt);
    if (at < timelineStart || at > now || !countsForTraining(activity)) continue;
    if (sport !== "all" && activity.sport !== sport) continue;
    const day = calendarPosition(at, displayTz) - startDayPosition;
    const bucket = Math.floor(day / bucketDays) * bucketDays;
    hoursByBucket.set(bucket, (hoursByBucket.get(bucket) ?? 0) + activity.movingSec / 3600);
  }
  const volume = [...hoursByBucket].map(([day, hours]) => ({
    x: chart.left + day / totalDays * (chart.right - chart.left),
    width: Math.min(bucketDays, totalDays - day) / totalDays * (chart.right - chart.left),
    hours,
  }));
  // Unknown award times remain gaps in the data. Dashed bridges connect the
  // known readings visually without asserting an award time in that interval.
  return {
    ...chart,
    volume,
    bridges: chart.segments.slice(1).map((line, index) =>
      `${chart.segments[index]!.split(" ").at(-1)} ${line.split(" ")[0]}`),
  };
}

export type BenchmarkBarsModel = ReturnType<typeof benchmarkBars>;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function parsePolyline(raw: string): { x: number; y: number }[] {
  if (!raw.trim()) return [];
  const points: { x: number; y: number }[] = [];
  for (const token of raw.trim().split(/\s+/)) {
    const [xs, ys] = token.split(",");
    const x = Number(xs);
    const y = Number(ys);
    if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
  }
  return points;
}

function sampleXY(pts: readonly { x: number; y: number }[], u: number): { x: number; y: number } {
  if (pts.length === 1) return pts[0]!;
  const pos = Math.max(0, Math.min(1, u)) * (pts.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(pts.length - 1, Math.ceil(pos));
  const frac = pos - lo;
  return { x: lerp(pts[lo]!.x, pts[hi]!.x, frac), y: lerp(pts[lo]!.y, pts[hi]!.y, frac) };
}

function morphPolyline(fromRaw: string, toRaw: string, t: number): string {
  const fromPts = parsePolyline(fromRaw);
  const toPts = parsePolyline(toRaw);
  if (!fromPts.length && !toPts.length) return "";
  if (!fromPts.length || !toPts.length) return t >= 0.5 ? toRaw : fromRaw;
  const count = fromPts.length === 2 && toPts.length === 2 ? 2 : Math.max(24, fromPts.length, toPts.length);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0 : i / (count - 1);
    const a = sampleXY(fromPts, u);
    const b = sampleXY(toPts, u);
    out.push(`${lerp(a.x, b.x, t).toFixed(1)},${lerp(a.y, b.y, t).toFixed(1)}`);
  }
  return out.join(" ");
}

function morphFormattedNumber(fromVal: string, toVal: string, t: number): string {
  const a = Number(fromVal.replace(/,/g, ""));
  const b = Number(toVal.replace(/,/g, ""));
  if (!Number.isFinite(a) || !Number.isFinite(b) || !fromVal.trim() || !toVal.trim()) {
    return t >= 0.5 ? toVal : fromVal;
  }
  const decimals = toVal.includes(".") ? toVal.split(".")[1]!.length : 0;
  const val = lerp(a, b, t);
  if (toVal.includes(",")) {
    return val.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  return decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
}

/** Smoothly morph line-chart geometry and headline reading when switching ranges. */
export function interpolateOpenLineModel(
  from: OpenLineModel,
  to: OpenLineModel,
  t: number,
): OpenLineModel {
  const u = Math.max(0, Math.min(1, t));
  if (u <= 0) return from;
  if (u >= 1) return to;
  const fromFallback = from.segments.at(-1) ?? from.line;
  const segments = to.segments.map((seg, i) =>
    morphPolyline(from.segments[i] ?? fromFallback, seg, u),
  );
  const bridges = to.bridges?.map((bridge, i) =>
    morphPolyline(from.bridges?.[i] ?? from.bridges?.at(-1) ?? bridge, bridge, u),
  );
  const fromEnd = from.points.at(-1);
  const toEnd = to.points.at(-1);
  const points =
    fromEnd && toEnd && to.points.length > 0
      ? [
          ...to.points.slice(0, -1),
          { ...toEnd, x: lerp(fromEnd.x, toEnd.x, u), y: lerp(fromEnd.y, toEnd.y, u) },
        ]
      : to.points;
  return {
    ...to,
    segments,
    ...(bridges ? { bridges } : {}),
    line: morphPolyline(from.line, to.line, u),
    trendLine: morphPolyline(from.trendLine, to.trendLine, u),
    value: morphFormattedNumber(from.value, to.value, u),
    points,
    xTicks: u < 0.35 ? from.xTicks : to.xTicks,
    yTicks: to.yTicks.map((tick, i) => ({
      ...tick,
      y: lerp(from.yTicks[i]?.y ?? tick.y, tick.y, u),
    })),
  };
}

/** Smoothly morph benchmark bar heights, widths, average line, and axis ticks between ranges. */
export function interpolateBenchmarkBars(
  from: BenchmarkBarsModel,
  to: BenchmarkBarsModel,
  t: number,
): BenchmarkBarsModel {
  const u = Math.max(0, Math.min(1, t));
  if (u <= 0) return from;
  if (u >= 1) return to;
  const bars = to.bars.map((bar, i) => {
    if (!from.bars.length) return bar;
    const norm = to.bars.length > 1 ? i / (to.bars.length - 1) : 0.5;
    const sampled = sampleXY(from.bars, norm);
    return {
      ...bar,
      x: lerp(sampled.x, bar.x, u),
      y: lerp(sampled.y, bar.y, u),
    };
  });
  return {
    ...to,
    bars,
    barWidth: lerp(from.barWidth, to.barWidth, u),
    average: lerp(from.average, to.average, u),
    averageY: lerp(from.averageY, to.averageY, u),
    ticks: to.ticks.map((tick, i) => ({
      ...tick,
      y: lerp(from.ticks[i]?.y ?? tick.y, tick.y, u),
    })),
  };
}
