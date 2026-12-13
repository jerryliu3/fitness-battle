import { computeNiceAxisTicks } from "./chart-geometry";
import { competeNow } from "./compete/engine";
import { collapseNights, formatSleepDuration, type SleepNight } from "./compete/health";
import type { CompeteState } from "./compete/sports";
import { INTEGRATIONS } from "./fitness/providers";
import { accountTimeZone, dayKey, formatAccountCalendarDate, formatAppCalendarDate, shiftZonedDay, startOfZonedDay } from "./period";

export interface HomeHealthMetric {
  id: "sleep" | "steps" | "resting-hr" | "hrv";
  name: string;
  value: string;
  context: string;
  unit: string;
  detail: string;
  /** Seven calendar days, oldest first. Missing readings remain gaps. */
  history: (number | null)[];
  baselineHistory?: (number | null)[];
}

/** Compact counts without decimal steps; presentation never changes source readings. */
export function formatHealthNumber(value: number): string {
  const rounded = Math.round(value);
  return Math.abs(rounded) >= 100000
    ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 }).format(rounded).toLowerCase()
    : rounded.toLocaleString("en-US");
}

/** Display unit label for a Home health metric tile, preserving "hrs" when sleep is empty. */
export function homeHealthUnitText(metric: Pick<HomeHealthMetric, "id" | "unit" | "value">): string {
  if (metric.value === "—") return "";
  return metric.unit;
}

/** Known preview readings must not be presented as connected tracker data. */
export function isSampleSleepNight(state: CompeteState, night: SleepNight): boolean {
  return night.source === "history" || night.id === `sleep-${night.source}-${night.day}` ||
    state.links.some(link => link.provider === night.source && link.status === "stub");
}

/** Presentation only. Do not infer daily health from workout HR/cadence or sleep scores. */
export function homeHealthMetrics(state: CompeteState, now = competeNow(state)): HomeHealthMetric[] {
  const displayTz = accountTimeZone(state);
  const today = dayKey(now, displayTz);
  const nights = collapseNights(state.sleepNights.filter(night =>
    !isSampleSleepNight(state, night) &&
    night.day <= today && Number.isFinite(night.durationMin) && night.durationMin > 0,
  ));
  const night = nights.find(item => item.day === today);
  const latest = nights.at(-1);
  const source = night ? INTEGRATIONS.find(item => item.id === night.source)?.name ?? "Manual entry" : null;
  const history = Array.from({ length: 7 }, (_, index) =>
    nights.find(item => item.day === dayKey(shiftZonedDay(now, index - 6, displayTz)))?.durationMin ?? null,
  );
  return [
    {
      id: "sleep", name: "Sleep", unit: "", value: night ? formatSleepDuration(night.durationMin) : "—",
      context: night ? "Last night" : "No reading today", history,
      baselineHistory: nights.filter(n => n.day < dayKey(shiftZonedDay(now, -6, displayTz)) && n.day >= dayKey(shiftZonedDay(now, -34, displayTz))).map(n => n.durationMin),
      detail: night
        ? `${source} · wake date ${night.day}. Recorded sleep duration; not a readiness score.`
        : latest ? `No sleep reading for today. Last recorded wake date: ${latest.day}.` : "No sleep duration recorded yet. Available tracker readings appear after sync.",
    },
    ...([{ id: "steps", name: "Steps", unit: "steps", key: "steps" }, { id: "resting-hr", name: "Resting HR", unit: "bpm", key: "restingHr" }, { id: "hrv", name: "HRV", unit: "ms", key: "hrv" }] as const).map(spec => {
      const readings = (state.dailyHealth ?? []).filter((r) => {
        const val = r[spec.key];
        return r.day <= today && typeof val === "number" && Number.isFinite(val) && (spec.key === "restingHr" ? val > 0 : val >= 0);
      });
      const sortedReadings = [...readings].sort((a, b) => b.day.localeCompare(a.day));
      const preferred = sortedReadings.find((r) => r.day === today)?.provider ?? sortedReadings[0]?.provider;
      const forDay = (day: string) => sortedReadings.find((r) => r.day === day && (spec.key !== "hrv" || r.provider === preferred));
      const current = forDay(today);
      const value = current?.[spec.key];
      const providerName = current ? INTEGRATIONS.find((p) => p.id === current.provider)?.name ?? current.provider : null;
      return {
        id: spec.id,
        name: spec.name,
        unit: spec.unit,
        value: value == null ? "—" : formatHealthNumber(value),
        context: current ? "Today" : "Not available",
        detail: current
          ? `${providerName} · recorded ${today}.${spec.key === "hrv" && current.provider === "apple_health" ? " SDNN, daily sample average; not RMSSD." : ""}`
          : `No recorded ${spec.name.toLowerCase()} available for today.`,
        baselineHistory: Array.from({ length: 28 }, (_, i) => forDay(dayKey(shiftZonedDay(now, i - 34, displayTz)))?.[spec.key] ?? null),
        history: Array.from({ length: 7 }, (_, i) => forDay(dayKey(shiftZonedDay(now, i - 6, displayTz)))?.[spec.key] ?? null),
      };
    }),
  ];
}

export type RecordedHealthMetric = "hrv" | "resting-hr" | "sleep";

export type RecordedHealthPoint = { day: string; label: string; value: number | null };

/** Recorded observations on a fixed rolling account-calendar window; missing days stay gaps. */
export function recordedHealthSeries(
  state: CompeteState,
  metric: RecordedHealthMetric,
  days: number,
  now = competeNow(state),
  _createdAt?: string | null,
): RecordedHealthPoint[] {
  const displayTz = accountTimeZone(state);
  const span = Math.max(1, days);
  const today = dayKey(now, displayTz);
  const seriesStart = shiftZonedDay(startOfZonedDay(now, displayTz), -(span - 1), displayTz);
  const start = dayKey(seriesStart, displayTz);
  const label = (day: string) => formatAccountCalendarDate(state, day, { month: "short", day: "numeric" });
  const observed = new Map<string, number>();
  if (metric === "sleep") {
    for (const night of collapseNights(state.sleepNights.filter(item =>
      !isSampleSleepNight(state, item) &&
      item.day >= start && item.day <= today &&
      Number.isFinite(item.durationMin) && item.durationMin > 0,
    ))) {
      observed.set(night.day, night.durationMin);
    }
  } else {
    const key = metric === "hrv" ? "hrv" : "restingHr";
    const readings = (state.dailyHealth ?? []).filter(row => {
      const value = row[key];
      return row.day >= start && row.day <= today && typeof value === "number" && Number.isFinite(value)
        && (key === "restingHr" ? value > 0 : value >= 0);
    }).sort((a, b) => a.day.localeCompare(b.day) || a.provider.localeCompare(b.provider));
    const latestProvider = [...readings].reverse()[0]?.provider;
    for (const row of readings) {
      if (key === "hrv" && latestProvider && row.provider !== latestProvider) continue;
      if (!observed.has(row.day)) observed.set(row.day, row[key] as number);
    }
  }
  return Array.from({ length: span }, (_, index) => {
    const day = dayKey(shiftZonedDay(seriesStart, index, displayTz), displayTz);
    return { day, label: label(day), value: day <= today ? (observed.get(day) ?? null) : null };
  });
}

/** Normalize only recorded samples; keep missing calendar days disconnected. */
export function healthSparkline(history: readonly (number | null)[]) {
  const values = history.filter((value): value is number => value != null && Number.isFinite(value));
  if (!values.length) return { segments: [] as string[], dots: [] as { x: number; y: number }[] };
  const low = Math.min(...values), span = Math.max(1, Math.max(...values) - low);
  const segments: string[] = [], dots: { x: number; y: number }[] = [];
  let current: string[] = [];
  history.forEach((value, index) => {
    if (value == null || !Number.isFinite(value)) {
      if (current.length) segments.push(current.join(" "));
      current = [];
      return;
    }
    const point = { x: 4 + index / Math.max(1, history.length - 1) * 72, y: 28 - (value - low) / span * 20 };
    dots.push(point);
    current.push(`${point.x.toFixed(1)},${point.y.toFixed(1)}`);
  });
  if (current.length) segments.push(current.join(" "));
  return { segments, dots };
}

export const SLEEP_GOAL_MINUTES = 480;
export const STEPS_GOAL_COUNT = 10000;

export type HomeHealthGaugeStatus = "goal" | "corridor" | "insufficient-history" | "missing";

export interface HomeHealthGauge {
  mode: "goal" | "corridor";
  status: HomeHealthGaugeStatus;
  available: boolean;
  hasBaseline: boolean;
  fraction: number;
  goal?: number;
  track: string;
  fill: string | null;
  corridorArc: string | null;
  corridorLow?: number;
  corridorHigh?: number;
  marker: { x: number; y: number; fraction: number; inCorridor: boolean } | null;
  goalEndpoint: { x: number; y: number; reached: boolean } | null;
  ticks: { outer: { x: number; y: number }; inner: { x: number; y: number } }[];
}

function gaugeGeometry() {
  const point = (angle: number, radius = 54) => ({
    x: 72 + Math.cos(angle * Math.PI / 180) * radius,
    y: 72 + Math.sin(angle * Math.PI / 180) * radius,
  });
  const arc = (start: number, end: number) => {
    const from = point(start), to = point(end);
    return `M${from.x},${from.y} A54,54 0 ${end - start > 180 ? 1 : 0} 1 ${to.x},${to.y}`;
  };
  return {
    point,
    arc,
    track: arc(135, 405),
    ticks: [0, .25, .5, .75, 1].map(position => ({
      outer: point(135 + position * 270, 65),
      inner: point(135 + position * 270, 61),
    })),
  };
}

/** Zero-based visual magnitude; the observed seven-day maximum is not a goal. */
export function healthSignal(history: readonly (number | null)[]) {
  const reading = history.at(-1);
  const available = reading != null && Number.isFinite(reading) && reading >= 0;
  const maximum = Math.max(0, ...history.filter((value): value is number => value != null && Number.isFinite(value) && value >= 0));
  const fraction = available && maximum > 0 ? reading / maximum : 0;
  const { arc, track, ticks } = gaugeGeometry();
  return { available, maximum, fraction, track, fill: fraction > 0 ? arc(135, 135 + fraction * 270) : null, ticks };
}

/** Goal-fill gauges for volume metrics (sleep/steps) and personal-corridor gauges for vitals (RHR/HRV). */
export function homeHealthGauge(metric: HomeHealthMetric): HomeHealthGauge {
  const { point, arc, track, ticks } = gaugeGeometry();
  const reading = metric.history.at(-1);
  const available = reading != null && Number.isFinite(reading) && reading >= 0;

  if (metric.id === "sleep" || metric.id === "steps") {
    const goal = metric.id === "sleep" ? SLEEP_GOAL_MINUTES : STEPS_GOAL_COUNT;
    const fraction = available ? Math.max(0, Math.min(1, reading / goal)) : 0;
    return {
      mode: "goal",
      status: available ? "goal" : "missing",
      available,
      hasBaseline: false,
      fraction,
      goal,
      track,
      fill: fraction > 0 ? arc(135, 135 + fraction * 270) : null,
      corridorArc: null,
      marker: null,
      goalEndpoint: { ...point(405), reached: fraction >= 1 },
      ticks,
    };
  }

  const baseReadings = (metric.baselineHistory ?? []).filter((v): v is number => v != null && Number.isFinite(v) && v >= 0);
  const priorHistory = baseReadings.length >= 7
    ? metric.baselineHistory ?? []
    : [...(metric.baselineHistory ?? []), ...metric.history.slice(0, -1)];
  const corridor = getHealthMetricCorridor(metric.id, priorHistory);

  if (!corridor) {
    return {
      mode: "corridor",
      status: available ? "insufficient-history" : "missing",
      available,
      hasBaseline: false,
      fraction: 0,
      track,
      fill: null,
      corridorArc: null,
      marker: null,
      goalEndpoint: null,
      ticks,
    };
  }

  const corridorSpan = Math.max(2, corridor.high - corridor.low);
  const center = (corridor.low + corridor.high) / 2;
  // Target ~56% arc span (~1st to 3rd internal notch) while keeping stable day-to-day headroom.
  const totalSpan = Math.max(corridorSpan / 0.56, corridorSpan + 4);
  const domainMin = Math.max(0, center - totalSpan / 2);
  const domainMax = domainMin + totalSpan;
  const span = Math.max(1, domainMax - domainMin);
  const clampFrac = (v: number) => Math.max(0.03, Math.min(0.97, (v - domainMin) / span));

  let cStart = clampFrac(corridor.low);
  let cEnd = clampFrac(corridor.high);
  if (cEnd - cStart < 0.04) {
    cEnd = Math.min(0.97, cStart + 0.04);
    cStart = Math.max(0.03, cEnd - 0.04);
  }

  const readingFraction = available ? clampFrac(reading) : 0;
  const markerPos = available ? point(135 + readingFraction * 270) : null;

  return {
    mode: "corridor",
    status: available ? "corridor" : "missing",
    available,
    hasBaseline: true,
    fraction: readingFraction,
    track,
    fill: null,
    corridorArc: arc(135 + cStart * 270, 135 + cEnd * 270),
    corridorLow: corridor.low,
    corridorHigh: corridor.high,
    marker: markerPos && reading != null
      ? { ...markerPos, fraction: readingFraction, inCorridor: reading >= corridor.low && reading <= corridor.high }
      : null,
    goalEndpoint: null,
    ticks,
  };
}

function formatHealthMetricReading(id: HomeHealthMetric["id"], value: number): string {
  return id === "sleep"
    ? `${Math.floor(Math.round(value) / 60)}:${String(Math.round(value) % 60).padStart(2, "0")}`
    : formatHealthNumber(value);
}

/** Observed min/max, separate from the filled dial’s zero-based scale. */
export function healthSignalRange(metric: HomeHealthMetric): string {
  if (!healthSignal(metric.history).available) return "No reading available";
  const values = metric.history.filter((value): value is number => value != null && Number.isFinite(value) && value >= 0);
  return `${formatHealthMetricReading(metric.id, Math.min(...values))}–${formatHealthMetricReading(metric.id, Math.max(...values))} (7 day range)`;
}

/** Zero-based gauge endpoint labels matching `healthSignal`’s left and right arc ends. */
export function healthSignalBounds(metric: HomeHealthMetric): { min: string; max: string } | null {
  const signal = healthSignal(metric.history);
  if (!signal.available) return null;
  return {
    min: "0",
    max: formatHealthMetricReading(metric.id, signal.maximum),
  };
}

export interface HealthMetricCorridor {
  low: number;
  high: number;
  formattedRange: string;
  format: (value: number) => string;
}

/** Descriptive personal range from at least seven prior readings; never a clinical target. */
export function getHealthMetricCorridor(metricId: string, history: readonly (number | null)[] = []): HealthMetricCorridor | null {
  const values = history.filter((v): v is number => v !== null && Number.isFinite(v)).sort((a,b)=>a-b);
  if (values.length < 7) return null;
  const low = values[Math.floor((values.length - 1) * .1)]!;
  const high = values[Math.ceil((values.length - 1) * .9)]!;
  const format = metricId === "sleep" ? formatSleepDuration : (value: number) => `${formatHealthNumber(value)}${metricId === "steps" ? " steps" : metricId === "hrv" ? " ms" : " bpm"}`;
  return { low, high, formattedRange: `${format(low)}–${format(high)}`, format };
}

export interface Health7DayPoint {
  index: number;
  dayLabel: string;
  dateLabel: string;
  value: number | null;
  formatted: string;
  x: number;
  y: number | null;
  position: "under" | "in" | "over" | "missing" | "unavailable";
}

export interface Health7DayChartModel {
  metricId: string;
  metricName: string;
  unit: string;
  hasBaseline: boolean;
  baselineLow: number;
  baselineHigh: number;
  formattedRange: string;
  width: number;
  height: number;
  plotLeft: number;
  plotRight: number;
  plotTop: number;
  plotBottom: number;
  yTicks: Array<{ value: number; y: number; label: string }>;
  points: Health7DayPoint[];
  lineSegments: string[];
  corridorYTop: number;
  corridorYBottom: number;
  corridorAreaPath: string;
  hasUnder: boolean;
  hasAnyData: boolean;
}

export function buildHealth7DayCorridorModel(
  metric: HomeHealthMetric,
  now = new Date(),
  options?: { weekCorridorFallback?: boolean; timeZone?: string },
): Health7DayChartModel {
  const displayTz = options?.timeZone ?? accountTimeZone({});
  const personal =
    getHealthMetricCorridor(metric.id, metric.baselineHistory)
    ?? (options?.weekCorridorFallback
      ? getHealthMetricCorridor(metric.id, metric.history)
      : null);
  const corridor = personal ?? { low: 0, high: 0, formattedRange: "Unavailable · insufficient prior readings", format: (value: number) => metric.id === "sleep" ? formatSleepDuration(value) : `${value} ${metric.unit}` };
  const width = 320;
  const height = 160;
  const left = 44;
  const right = 306;
  const plotTop = 22;
  const plotBottom = 132;

  const validValues = metric.history.filter((v): v is number => v != null && Number.isFinite(v));
  const allNums = personal ? [...validValues, personal.low, personal.high] : validValues.length ? validValues : [0, 1];
  const minVal = Math.min(...allNums);
  const maxVal = Math.max(...allNums);
  const axis = computeNiceAxisTicks(minVal, maxVal, true, 0.08);
  const yMin = axis.yMin;
  const yMax = axis.yMax;
  const span = Math.max(1, yMax - yMin);

  const toY = (v: number) => Number((plotBottom - ((v - yMin) / span) * (plotBottom - plotTop)).toFixed(1));
  const yTicks = axis.ticks.map((value) => ({
    value,
    y: toY(value),
    label: formatHealthNumber(value),
  }));
  const corridorYTop = toY(corridor.high);
  const corridorYBottom = toY(corridor.low);
  const corridorAreaPath = `M ${left},${corridorYTop} L ${right},${corridorYTop} L ${right},${corridorYBottom} L ${left},${corridorYBottom} Z`;

  const points: Health7DayPoint[] = metric.history.map((val, i) => {
    const x = Number((left + (i / 6) * (right - left)).toFixed(1));
    const targetDate = shiftZonedDay(now, i - 6, displayTz);
    const dayLabel = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: displayTz }).format(targetDate) ?? "";
    const dateLabel = formatAppCalendarDate(dayKey(targetDate, displayTz), { month: "short", day: "numeric" }, displayTz);

    if (val == null || !Number.isFinite(val)) {
      return {
        index: i,
        dayLabel,
        dateLabel,
        value: null,
        formatted: "—",
        x,
        y: null,
        position: "missing" as const,
      };
    }

    const y = toY(val);
    const position = !personal ? ("unavailable" as const) : val < corridor.low ? ("under" as const) : val > corridor.high ? ("over" as const) : ("in" as const);
    return {
      index: i,
      dayLabel,
      dateLabel,
      value: val,
      formatted: metric.id === "sleep"
        ? (i === 6 ? formatSleepDuration(val) : `${Math.floor(Math.round(val) / 60)}:${String(Math.round(val) % 60).padStart(2, "0")}`)
        : `${formatHealthNumber(val)}${i === 6 && metric.unit ? ` ${metric.unit}` : ""}`,
      x,
      y,
      position,
    };
  });

  const lineSegments: string[] = [];
  let currentSegment: string[] = [];
  for (const pt of points) {
    if (pt.y != null) {
      currentSegment.push(`${pt.x},${pt.y}`);
    } else if (currentSegment.length > 0) {
      if (currentSegment.length > 1) {
        lineSegments.push(`M ${currentSegment.join(" L ")}`);
      }
      currentSegment = [];
    }
  }
  if (currentSegment.length > 1) {
    lineSegments.push(`M ${currentSegment.join(" L ")}`);
  }

  return {
    metricId: metric.id,
    metricName: metric.name,
    unit: metric.unit,
    hasBaseline: Boolean(personal),
    baselineLow: corridor.low,
    baselineHigh: corridor.high,
    formattedRange: corridor.formattedRange,
    width,
    height,
    plotLeft: left,
    plotRight: right,
    plotTop,
    plotBottom,
    yTicks,
    points,
    lineSegments,
    corridorYTop,
    corridorYBottom,
    corridorAreaPath,
    hasUnder: points.some((p) => p.position === "under"),
    hasAnyData: validValues.length > 0,
  };
}
