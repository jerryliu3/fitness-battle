import { APP_TIMEZONE, shiftAppDay, weeklyPeriodBounds } from "../period";
import { formatClockTime } from "./pace";
import { countsOnTrack, isVerifiedActivity, provenanceOf } from "./ledger";
import { type Activity, type CompeteState, type SportId } from "./sports";
export const RECORD_DISTANCES = {
  running: [
    { id: "1k", label: "1K", meters: 1000 },
    { id: "5k", label: "5K", meters: 5000 },
    { id: "10k", label: "10K", meters: 10000 },
    { id: "half", label: "Half marathon", meters: 21097.5 },
    { id: "marathon", label: "Marathon", meters: 42195 },
  ],
  cycling: [
    { id: "10k", label: "10K", meters: 10000 },
    { id: "50k", label: "50K", meters: 50000 },
    { id: "100k", label: "100K", meters: 100000 },
    { id: "150k", label: "150K", meters: 150000 },
    { id: "180k", label: "180K", meters: 180000 },
  ],
} as const;
export const RECORD_SCALE_MAX_RATIO = 1.05;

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
  sport: "running" | "cycling";
  distanceId: string;
  startedAt: string;
  seconds: number;
  source: string;
  verified: boolean;
}
/**
 * Prefer explicit telemetry/provider best-effort splits when available; otherwise
 * fall back to average-pace scaling only within a tight [+0%, +5%] band above target distance.
 */
export function recordAttemptsForActivity(
  a: Activity,
  now = new Date(),
): RecordAttempt[] {
  if (
    (a.sport !== "running" && a.sport !== "cycling") ||
    !countsOnTrack(a, "open") ||
    Date.parse(a.startedAt) > now.getTime() ||
    !Number.isFinite(Date.parse(a.startedAt)) ||
    !Number.isFinite(a.movingSec) ||
    a.movingSec <= 0
  )
    return [];
  const bestEfforts = normalizeBestEfforts(a.bestEfforts, a.sport);
  const source = provenanceOf(a) === "recorded" ? a.source : provenanceOf(a);
  const verified = isVerifiedActivity(a);
  return RECORD_DISTANCES[a.sport].flatMap((d) => {
    const splitSec = bestEfforts?.[d.id];
    const seconds =
      splitSec != null && a.distanceM >= d.meters * 0.99
        ? splitSec
        : a.distanceM >= d.meters && a.distanceM <= d.meters * RECORD_SCALE_MAX_RATIO
          ? Math.round(a.movingSec * (d.meters / a.distanceM))
          : null;
    if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return [];
    return [
      {
        activityId: a.id,
        sport: a.sport as "running" | "cycling",
        distanceId: d.id,
        startedAt: a.startedAt,
        seconds,
        source,
        verified,
      },
    ];
  });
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
        a.seconds - b.seconds ||
        a.activityId.localeCompare(b.activityId),
    )
    .filter((a) => {
      const key = `${a.sport}:${a.distanceId}`;
      if (a.seconds >= (best.get(key) ?? Infinity)) return false;
      best.set(key, a.seconds);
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
  const low = Math.min(...rows.map((r) => r.seconds)),
    high = Math.max(...rows.map((r) => r.seconds));
  const start = Date.parse(rows[0]!.startedAt),
    span = Math.max(1, Date.parse(rows.at(-1)!.startedAt) - start);
  const x = (r: RecordAttempt) =>
    8 + ((Date.parse(r.startedAt) - start) / span) * (width - 16);
  const y = (r: RecordAttempt) =>
    8 + ((r.seconds - low) / Math.max(1, high - low)) * (height - 16);
  return rows
    .map((r, i) => (i === 0 ? `M ${x(r)} ${y(r)}` : `H ${x(r)} V ${y(r)}`))
    .join(" ");
}

/** Hold each best time until the next achievement; no extension to today. */
export function personalRecordChart(
  rows: readonly RecordAttempt[],
  now: Date,
  width = 340,
  height = 170,
) {
  let best=Infinity;
  rows=[...rows].filter(r=>Number.isFinite(r.seconds)&&r.seconds>0&&Number.isFinite(Date.parse(r.startedAt))&&Date.parse(r.startedAt)<=now.getTime()).sort((a,b)=>Date.parse(a.startedAt)-Date.parse(b.startedAt)).filter(r=>{if(r.seconds>=best)return false;best=r.seconds;return true;});
  if (!rows.length) return null;
  const left = 54,
    right = width - 14,
    top = 16,
    bottom = height - 34;
  const values = rows.map((row) => row.seconds);
  const low = Math.min(...values),
    high = Math.max(...values),
    padding = Math.max(15, (high - low) * 0.15);
  const min = Math.max(0, low - padding),
    max = high + padding;
  const start = Date.parse(rows[0]!.startedAt);
  const end = Date.parse(rows.at(-1)!.startedAt);
  const x = (at:string)=>end===start?(left+right)/2:left+(Date.parse(at)-start)/(end-start)*(right-left);
  // Lower elapsed time is lower on the chart, as in the reviewed prototype.
  const y = (seconds: number) =>
    top + ((max - seconds) / (max - min)) * (bottom - top);
  const points = rows.map((row) => ({
    ...row,
    x: x(row.startedAt),
    y: y(row.seconds),
  }));
  const path = points.length <= 1
    ? ""
    : points.map((p, i) => (i ? `L ${p.x} ${p.y}` : `M ${p.x} ${p.y}`)).join(" ");
  const ticks = [max, (min + max) / 2, min].map((seconds) => ({
    seconds: Math.round(seconds),
    y: y(seconds),
    label: formatClockTime(Math.round(seconds)),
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
    path,
    points,
    ticks,
    xTicks,
    start: rows[0]!.startedAt,
    end: new Date(end).toISOString(),
    gain: high - low,
  };
}
