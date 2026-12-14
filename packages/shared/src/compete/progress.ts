import { APP_TIMEZONE, shiftAppDay, weeklyPeriodBounds } from "../period";
import { formatDistanceM } from "./engine";
import { formatClockTime } from "./pace";
import {
  countsOnTrack,
  dispositionOf,
  isSampleActivity,
  isVerifiedActivity,
  provenanceOf,
} from "./ledger";
import {
  sportById,
  type Activity,
  type CompeteState,
  type SportId,
  type UnitSystem,
} from "./sports";
export const RECORD_DISTANCES = {
  running: [
    { id: "1k", label: "1K", meters: 1000 },
    { id: "1mi", label: "1 Mile", meters: 1609.344 },
    { id: "5k", label: "5K", meters: 5000 },
    { id: "10k", label: "10K", meters: 10000 },
    { id: "half", label: "Half marathon", meters: 21097.5 },
    { id: "marathon", label: "Marathon", meters: 42195 },
    { id: "50k", label: "50K", meters: 50000 },
    { id: "100k", label: "100K", meters: 100000 },
  ],
  cycling: [
    { id: "10k", label: "10K", meters: 10000 },
    { id: "50k", label: "50K", meters: 50000 },
    { id: "100k", label: "100K", meters: 100000 },
    { id: "150k", label: "150K", meters: 150000 },
    { id: "180k", label: "180K", meters: 180000 },
  ],
} as const;
export const LONGEST_DISTANCE_ID = "longest_distance";
export const LONGEST_DURATION_ID = "longest_duration";
export const RECORD_SCALE_MAX_RATIO = 1.05;

export type RecordKind = "time" | "distance" | "duration";

export interface RecordSpec {
  id: string;
  label: string;
  sport: SportId;
  kind: RecordKind;
  meters?: number;
}

export function recordKind(distanceId: string): RecordKind {
  if (distanceId === LONGEST_DISTANCE_ID) return "distance";
  if (distanceId === LONGEST_DURATION_ID) return "duration";
  return "time";
}

export function isIncreasingRecord(distanceId: string): boolean {
  const kind = recordKind(distanceId);
  return kind === "distance" || kind === "duration";
}

export function recordSpecsForSport(sport: SportId): RecordSpec[] {
  const specs: RecordSpec[] = [];
  if (sport === "running" || sport === "cycling") {
    for (const d of RECORD_DISTANCES[sport]) {
      specs.push({ id: d.id, label: d.label, sport, kind: "time", meters: d.meters });
    }
  }
  if (sport !== "strength") {
    specs.push({ id: LONGEST_DISTANCE_ID, label: "Longest distance", sport, kind: "distance" });
  }
  specs.push({ id: LONGEST_DURATION_ID, label: "Longest duration", sport, kind: "duration" });
  return specs;
}

export function recordSpecFor(sport: SportId, distanceId: string): RecordSpec | undefined {
  return recordSpecsForSport(sport).find((s) => s.id === distanceId);
}

export function recordChipLabel(sport: SportId, label: string): string {
  const prefix = sport === "cycling" ? "Ride" : sport === "running" ? "Run" : sportById(sport).name;
  return `${prefix} · ${label}`;
}

export function formatRecordValue(
  value: number,
  distanceId: string,
  units: UnitSystem = "us",
): string {
  if (recordKind(distanceId) === "distance") {
    return `${formatDistanceM(value, units)} ${units === "metric" ? "km" : "mi"}`;
  }
  return formatClockTime(Math.round(value));
}

export function recordAttemptValue(attempt: Pick<RecordAttempt, "seconds" | "value">): number {
  return attempt.value != null && Number.isFinite(attempt.value) && attempt.value > 0
    ? attempt.value
    : attempt.seconds;
}

export function normalizeBestEfforts(
  value: unknown,
  sport?: SportId,
): Record<string, number> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const allowed =
    sport === "running" || sport === "cycling"
      ? new Set<string>(RECORD_DISTANCES[sport].map((d) => d.id))
      : new Set<string>([
          ...RECORD_DISTANCES.running.map((d) => d.id),
          ...RECORD_DISTANCES.cycling.map((d) => d.id),
        ]);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const n = Number(v);
    if (allowed.has(k) && Number.isFinite(n) && n > 0) {
      out[k] = Math.round(n * 10) / 10;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

export interface RecordAttempt {
  activityId: string;
  sport: SportId;
  distanceId: string;
  startedAt: string;
  seconds: number;
  /** Meters for longest_distance, seconds for time/duration records. */
  value?: number;
  source: string;
  verified: boolean;
}
/**
 * Prefer explicit telemetry/provider best-effort splits when available; otherwise
 * fall back to average-pace scaling only within a tight [+0%, +5%] band above target distance.
 * Also emits longest distance (GPS sports) and longest duration (all sports).
 */
export function recordAttemptsForActivity(
  a: Activity,
  now = new Date(),
): RecordAttempt[] {
  if (
    isSampleActivity(a) ||
    dispositionOf(a) !== "counted" ||
    a.journalOnly ||
    (provenanceOf(a) === "manual" && a.sport !== "strength") ||
    Date.parse(a.startedAt) > now.getTime() ||
    !Number.isFinite(Date.parse(a.startedAt)) ||
    !Number.isFinite(a.movingSec) ||
    a.movingSec <= 0
  ) {
    return [];
  }
  const source = provenanceOf(a) === "recorded" ? a.source : provenanceOf(a);
  const verified = isVerifiedActivity(a);
  const attempts: RecordAttempt[] = [];
  if (a.sport === "running" || a.sport === "cycling") {
    const bestEfforts = normalizeBestEfforts(a.bestEfforts, a.sport);
    for (const d of RECORD_DISTANCES[a.sport]) {
      const splitSec = bestEfforts?.[d.id];
      const seconds =
        splitSec != null && a.distanceM >= d.meters * 0.99
          ? splitSec
          : a.distanceM >= d.meters && a.distanceM <= d.meters * RECORD_SCALE_MAX_RATIO
            ? Math.round(a.movingSec * (d.meters / a.distanceM))
            : null;
      if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) continue;
      attempts.push({
        activityId: a.id,
        sport: a.sport,
        distanceId: d.id,
        startedAt: a.startedAt,
        seconds,
        value: seconds,
        source,
        verified,
      });
    }
  }
  if (a.sport !== "strength" && Number.isFinite(a.distanceM) && a.distanceM > 0) {
    attempts.push({
      activityId: a.id,
      sport: a.sport,
      distanceId: LONGEST_DISTANCE_ID,
      startedAt: a.startedAt,
      seconds: Math.round(a.movingSec),
      value: Math.round(a.distanceM),
      source,
      verified,
    });
  }
  attempts.push({
    activityId: a.id,
    sport: a.sport,
    distanceId: LONGEST_DURATION_ID,
    startedAt: a.startedAt,
    seconds: Math.round(a.movingSec),
    value: Math.round(a.movingSec),
    source,
    verified,
  });
  return attempts;
}
export function personalRecordHistory(
  state: CompeteState,
  now = new Date(),
): RecordAttempt[] {
  const local = new Set(state.activities.map((a) => a.id));
  const attempts = [
    ...(state.recordAttempts ?? []).filter((a) => !local.has(a.activityId)),
    ...state.activities.flatMap((a) => recordAttemptsForActivity(a, now)),
  ];
  const best = new Map<string, number>();
  return attempts
    .filter((a) => Date.parse(a.startedAt) <= now.getTime())
    .sort(
      (a, b) =>
        a.startedAt.localeCompare(b.startedAt) ||
        (isIncreasingRecord(a.distanceId)
          ? recordAttemptValue(b) - recordAttemptValue(a)
          : a.seconds - b.seconds) ||
        a.activityId.localeCompare(b.activityId),
    )
    .filter((a) => {
      const key = `${a.sport}:${a.distanceId}`;
      const val = recordAttemptValue(a);
      if (isIncreasingRecord(a.distanceId)) {
        if (val <= (best.get(key) ?? 0)) return false;
      } else {
        if (val >= (best.get(key) ?? Infinity)) return false;
      }
      best.set(key, val);
      return true;
    });
}
export interface TrainingWeek {
  start: string;
  end: string;
  distanceM: number;
  movingSec: number;
  sessions: number;
  partial: boolean;
}
export function weeklyTraining(
  activities: Activity[],
  sport: SportId,
  now = new Date(),
  count = 12,
): TrainingWeek[] {
  return Array.from({ length: count }, (_, i) => {
    const bounds = weeklyPeriodBounds(shiftAppDay(now, -7 * (count - 1 - i)));
    const rows = activities.filter(
      (a) =>
        a.sport === sport &&
        countsOnTrack(a, "open") &&
        Date.parse(a.startedAt) >= bounds.startsAt.getTime() &&
        Date.parse(a.startedAt) < bounds.endsAt.getTime() &&
        Date.parse(a.startedAt) <= now.getTime(),
    );
    return {
      start: bounds.startsAt.toISOString(),
      end: bounds.endsAt.toISOString(),
      distanceM: rows.reduce((t, a) => t + a.distanceM, 0),
      movingSec: rows.reduce((t, a) => t + a.movingSec, 0),
      sessions: rows.length,
      partial: now < bounds.endsAt,
    };
  });
}
/** Staircase preserves the standing record between actual improvement dates. */
export function recordStepPath(
  rows: RecordAttempt[],
  width = 300,
  height = 100,
): string {
  if (!rows.length) return "";
  const values = rows.map(recordAttemptValue);
  const low = Math.min(...values),
    high = Math.max(...values);
  const start = Date.parse(rows[0]!.startedAt),
    span = Math.max(1, Date.parse(rows.at(-1)!.startedAt) - start);
  const x = (r: RecordAttempt) =>
    8 + ((Date.parse(r.startedAt) - start) / span) * (width - 16);
  const y = (r: RecordAttempt) =>
    8 + ((recordAttemptValue(r) - low) / Math.max(1, high - low)) * (height - 16);
  return rows
    .map((r, i) => (i === 0 ? `M ${x(r)} ${y(r)}` : `H ${x(r)} V ${y(r)}`))
    .join(" ");
}

/** Fritsch–Carlson monotone cubic Hermite spline path so intermediate segments never overshoot. */
export function monotoneCubicPath(points: readonly { x: number; y: number }[]): string {
  const n = points.length;
  if (n <= 1) return "";
  if (n === 2) {
    const p0 = points[0]!;
    const p1 = points[1]!;
    const cp1x = p0.x + (p1.x - p0.x) / 3;
    const cp2x = p0.x + ((p1.x - p0.x) * 2) / 3;
    const cp1y = p0.y + (p1.y - p0.y) / 3;
    const cp2y = p0.y + ((p1.y - p0.y) * 2) / 3;
    return `M ${p0.x} ${p0.y} C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${p1.x} ${p1.y}`;
  }
  const dx: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const h = points[i + 1]!.x - points[i]!.x;
    dx.push(h);
    slopes.push(h > 0 ? (points[i + 1]!.y - points[i]!.y) / h : 0);
  }
  const tangents = new Array<number>(n).fill(0);
  tangents[0] = slopes[0]!;
  tangents[n - 1] = slopes[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    const mPrev = slopes[i - 1]!;
    const mCurr = slopes[i]!;
    if (mPrev * mCurr <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i]! + dx[i - 1]!;
      const w2 = dx[i]! + 2 * dx[i - 1]!;
      tangents[i] = (w1 + w2) / (w1 / mPrev + w2 / mCurr);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const m = slopes[i]!;
    if (m === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const alpha = tangents[i]! / m;
      const beta = tangents[i + 1]! / m;
      const magSq = alpha * alpha + beta * beta;
      if (magSq > 9) {
        const tau = 3 / Math.sqrt(magSq);
        tangents[i] = tau * alpha * m;
        tangents[i + 1] = tau * beta * m;
      }
    }
  }
  const commands = [`M ${points[0]!.x} ${points[0]!.y}`];
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    const h = dx[i]!;
    const cp1x = p0.x + h / 3;
    const cp1y = p0.y + (tangents[i]! * h) / 3;
    const cp2x = p1.x - h / 3;
    const cp2y = p1.y - (tangents[i + 1]! * h) / 3;
    commands.push(`C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${p1.x} ${p1.y}`);
  }
  return commands.join(" ");
}

/** Hold each best record until the next achievement; no extension to today. */
export function personalRecordChart(
  rows: readonly RecordAttempt[],
  now: Date,
  width = 340,
  height = 170,
  units: UnitSystem = "us",
) {
  const distanceId = rows[0]?.distanceId ?? "";
  const increasing = isIncreasingRecord(distanceId);
  let best = increasing ? 0 : Infinity;
  rows = [...rows]
    .filter((r) => {
      const val = recordAttemptValue(r);
      return Number.isFinite(val) && val > 0 && Number.isFinite(Date.parse(r.startedAt)) && Date.parse(r.startedAt) <= now.getTime();
    })
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
    .filter((r) => {
      const val = recordAttemptValue(r);
      if (increasing ? val <= best : val >= best) return false;
      best = val;
      return true;
    });
  if (!rows.length) return null;
  const left = 14,
    right = width - 54,
    top = 18,
    bottom = height - 34;
  const values = rows.map(recordAttemptValue);
  const low = Math.min(...values),
    high = Math.max(...values),
    minPad = recordKind(distanceId) === "distance" ? Math.max(100, low * 0.08) : 15,
    padding = Math.max(minPad, (high - low) * 0.15);
  const min = Math.max(0, low - padding),
    max = high + padding;
  const start = Date.parse(rows[0]!.startedAt);
  const end = Date.parse(rows.at(-1)!.startedAt);
  const x = (at: string) =>
    end === start ? (left + right) / 2 : left + ((Date.parse(at) - start) / (end - start)) * (right - left);
  // Lower values sit lower on the chart (faster time is lower; longer distance/duration rises higher).
  const y = (val: number) =>
    top + ((max - val) / Math.max(1, max - min)) * (bottom - top);
  const points = rows.map((row) => ({
    ...row,
    x: x(row.startedAt),
    y: y(recordAttemptValue(row)),
  }));
  const path = monotoneCubicPath(points);
  const areaPath =
    points.length <= 1
      ? ""
      : `${path} L ${points.at(-1)!.x} ${bottom} L ${points[0]!.x} ${bottom} Z`;
  const ticks = [max, (min + max) / 2, min].map((val) => ({
    seconds: Math.round(val),
    value: Math.round(val),
    y: y(val),
    label: formatRecordValue(val, distanceId, units),
  }));
  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: APP_TIMEZONE,
  });
  const xTicks =
    points.length === 1
      ? [{ x: points[0]!.x, label: dateFormatter.format(new Date(rows[0]!.startedAt)) }]
      : [
          { x: points[0]!.x, label: dateFormatter.format(new Date(rows[0]!.startedAt)) },
          { x: points.at(-1)!.x, label: dateFormatter.format(new Date(rows.at(-1)!.startedAt)) },
        ];
  return {
    left,
    right,
    top,
    bottom,
    width,
    height,
    increasing,
    kind: recordKind(distanceId),
    path,
    areaPath,
    points,
    ticks,
    xTicks,
    start: rows[0]!.startedAt,
    end: new Date(end).toISOString(),
    gain: high - low,
  };
}
