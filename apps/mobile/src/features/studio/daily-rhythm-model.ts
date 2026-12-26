import {
  accountTimeZone,
  clubDuration,
  collapseNights,
  dayKey,
  formatSleepDuration,
  formatVolume,
  homeHealthMetrics,
  homeRecentActivities,
  sportById,
  startOfZonedDay,
  type Activity,
  type CompeteState,
  type CrewActivity,
  type SleepNight,
  type SpecialEventEdition,
} from "@fitness-battle/shared";
import type { DeviceHeartRateSample } from "../../lib/device-heart-rate";
import { studioTraining } from "./studio-state";

/** Central tunable layout constants for Daily Rhythm. */
export const RHYTHM_LAYOUT = {
  dialWidth: 270,
  viewBoxWidth: 300,
  viewBoxHeight: 280,
  cx: 150,
  cy: 140,
  radius: 100,
  strokeWidth: 31,
  cardinalRadius: 66,
  cardinalFontSize: 11.5,
  hitRadiusMin: 66,
  hitRadiusMax: 134,
  defaultSurface: "bare" as "bare" | "open",
} as const;

/** UI-thread gestures must not read `RHYTHM_LAYOUT` in the worklet body (native crash). */
export function rhythmDialPoint(angleDeg: number, radius: number = 100): [number, number] {
  "worklet";
  const angle = angleDeg * Math.PI / 180;
  return [
    150 + radius * Math.sin(angle),
    140 - radius * Math.cos(angle),
  ];
}

export const RHYTHM_COLORS = {
  sleep: "#8996C2",
  daytime: "#84A99F",
  training: "#F4B942",
  crew: "#4E9B83",
  competition: "#A38ABB",
  health: "#7199BB",
} as const;

export type RhythmEventKind = "sleep" | "run" | "crew" | "race" | "recovery";

export interface RhythmEvent {
  id: string;
  kind: RhythmEventKind;
  label: string;
  subtitle: string;
  color: string;
  start: number;
  end: number;
  anchor: number;
  activity?: Activity;
  crewActivity?: CrewActivity;
  sleep?: SleepNight;
  hrvValues?: (number | null)[];
  latestHrv?: string;
  place?: number;
  fieldSize?: number;
}

export interface DailyRhythmModel {
  nowMinute: number;
  events: RhythmEvent[];
  deviceHrAt: (minute: number) => number | null;
  heartRateBaseline: number | null;
  hrAt: (minute: number) => number | null;
  hrSeriesEndingAt: (minute: number) => (number | null)[];
}

export function formatRhythmTime(minute: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(minute)));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

export function minuteInZone(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find(p => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find(p => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

export function unwrapAngleDelta(prevAngle: number, nextAngle: number): number {
  return ((nextAngle - prevAngle + 540) % 360) - 180;
}

export function snapMinute(
  rawMinute: number,
  events: readonly RhythmEvent[],
  nowMinute: number,
  lockedId: string | null,
  phase: "move" | "release",
): { minute: number; eventId: string | null } {
  const clamped = Math.max(0, Math.min(nowMinute, Math.round(rawMinute / 5) * 5));
  if (clamped >= nowMinute - 4 || events.length === 0) {
    return { minute: rawMinute >= nowMinute - 1 ? nowMinute : clamped, eventId: null };
  }
  if (phase === "move" && lockedId) {
    const locked = events.find(e => e.id === lockedId);
    if (locked && Math.abs(locked.anchor - clamped) <= 20) {
      return { minute: locked.anchor, eventId: locked.id };
    }
  }
  const nearest = events
    .map(e => ({ e, d: Math.abs(e.anchor - clamped) }))
    .sort((a, b) => a.d - b.d)[0];
  const threshold = phase === "release" ? 18 : 9;
  if (nearest && nearest.d <= threshold) {
    return { minute: nearest.e.anchor, eventId: nearest.e.id };
  }
  return { minute: clamped, eventId: null };
}

export function buildDailyRhythmModel({
  state,
  now,
  crewActivities,
  editions,
  userId,
  deviceHeartRate = [],
}: {
  state: CompeteState;
  now: Date;
  crewActivities: readonly CrewActivity[];
  editions: readonly SpecialEventEdition[];
  userId?: string;
  deviceHeartRate?: readonly DeviceHeartRateSample[];
}): DailyRhythmModel {
  const zone = accountTimeZone(state);
  const today = dayKey(now, zone);
  const nowMinute = minuteInZone(now, zone) + now.getSeconds() / 60;
  const midnight = startOfZonedDay(now, zone).getTime();
  const events: RhythmEvent[] = [];

  // 1. Sleep for today
  const nights = collapseNights(state.sleepNights.filter(n => n.day === today));
  const sleep = nights[0];
  if (sleep && sleep.durationMin > 0) {
    const end = Math.min(nowMinute, sleep.durationMin);
    events.push({
      id: `sleep:${sleep.id}`,
      kind: "sleep",
      label: "Last night’s sleep",
      subtitle: `${formatSleepDuration(sleep.durationMin)} · Overnight sleep`,
      color: RHYTHM_COLORS.sleep,
      start: 0,
      end,
      anchor: end,
      sleep,
    });
  }

  // 2. Recorded training sessions today
  const sessions = studioTraining(state, now);
  const hrSamples: { minute: number; bpm: number }[] = [];
  for (const activity of sessions) {
    const startMs = Date.parse(activity.startedAt);
    const endMs = startMs + activity.movingSec * 1000;
    if (endMs <= midnight) continue;
    const startDate = new Date(Math.max(midnight, startMs));
    const endDate = new Date(endMs);
    const start = minuteInZone(startDate, zone) + startDate.getSeconds() / 60;
    const end = Math.min(nowMinute, Math.max(start, minuteInZone(endDate, zone) + endDate.getSeconds() / 60));
    if (start <= nowMinute) {
      const sportName = sportById(activity.sport).name;
      const volume = activity.distanceM > 0
        ? ` · ${formatVolume(activity.sport, activity.distanceM, activity.movingSec, state.units)}`
        : "";
      events.push({
        id: `run:${activity.id}`,
        kind: "run",
        label: sportName,
        subtitle: `${clubDuration(activity.movingSec)}${volume}`,
        color: RHYTHM_COLORS.training,
        start,
        end,
        anchor: end,
        activity,
      });
    }
    if (activity.routeReplay?.length) {
      for (const sample of activity.routeReplay) {
        if (sample.heartRate == null || !Number.isFinite(sample.heartRate) || sample.heartRate < 20 || sample.heartRate > 260) continue;
        const at = new Date(startMs + sample.elapsedSec * 1000);
        if (dayKey(at, zone) !== today || at > now) continue;
        hrSamples.push({ minute: minuteInZone(at, zone) + at.getSeconds() / 60, bpm: Math.round(sample.heartRate) });
      }
    }
  }
  hrSamples.sort((a, b) => a.minute - b.minute);

  // 3. Today's crewmate activities
  const crewRows = homeRecentActivities(state, userId, crewActivities).filter(
    row => !row.ownActivity && dayKey(new Date(row.startedAt), zone) === today,
  );
  for (const row of crewRows.slice(0, 2)) {
    const startDate = new Date(row.startedAt);
    const start = minuteInZone(startDate, zone) + startDate.getSeconds() / 60;
    const endDate = new Date(Math.min(now.getTime(), startDate.getTime() + Math.max(0, row.movingSec) * 1000));
    const end = Math.max(start, minuteInZone(endDate, zone) + endDate.getSeconds() / 60);
    if (start <= nowMinute) {
      events.push({
        id: `crew:${row.userId}:${row.id}`,
        kind: "crew",
        label: `${row.name} · ${sportById(row.sport).name}`,
        subtitle: `${clubDuration(row.movingSec)} · Crew activity`,
        color: RHYTHM_COLORS.crew,
        start,
        end,
        anchor: end,
        crewActivity: row,
      });
    }
  }

  // 4. Active competition update
  const latestResult = state.periodResults[0];
  const activeEdition = editions.find(e => e.entry?.status === "registered" || e.entry?.status === "active");
  if ((latestResult || activeEdition) && nowMinute >= 60) {
    const compAnchor = Math.min(nowMinute, Math.max(60, Math.round(nowMinute * 0.85)));
    events.push({
      id: "race:current",
      kind: "race",
      label: activeEdition ? activeEdition.title : `${sportById(latestResult!.sport).name} update`,
      subtitle: latestResult ? `Place ${latestResult.place} of ${latestResult.fieldSize}` : "Active competition",
      color: RHYTHM_COLORS.competition,
      start: compAnchor,
      end: compAnchor,
      anchor: compAnchor,
      place: latestResult?.place,
      fieldSize: latestResult?.fieldSize,
    });
  }

  // 5. Recovery / HRV check-in
  const healthMetrics = homeHealthMetrics(state, now);
  const hrv = healthMetrics.find(m => m.id === "hrv");
  if (hrv && hrv.history.some(v => v !== null) && nowMinute >= 30) {
    const recAnchor = Math.min(nowMinute, Math.max(30, Math.round(nowMinute * 0.92)));
    events.push({
      id: "recovery:hrv",
      kind: "recovery",
      label: "Recovery check-in",
      subtitle: `${hrv.value} ${hrv.unit} · HRV`.trim(),
      color: RHYTHM_COLORS.health,
      start: recAnchor,
      end: recAnchor,
      anchor: recAnchor,
      hrvValues: hrv.history,
      latestHrv: hrv.value,
    });
  }

  const deviceBuckets = new Map<number, { total: number; count: number }>();
  if (deviceHeartRate.length) {
    const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    for (const { at, bpm } of deviceHeartRate) {
      const time = Date.parse(at);
      if (!Number.isFinite(time) || time < midnight || time > now.getTime() || !Number.isFinite(bpm) || bpm < 20 || bpm > 260) continue;
      const [hour, minute] = clock.format(time).split(":").map(Number);
      const bucket = Math.floor((hour! * 60 + minute!) / 5);
      const previous = deviceBuckets.get(bucket);
      deviceBuckets.set(bucket, { total: (previous?.total ?? 0) + bpm, count: (previous?.count ?? 0) + 1 });
    }
  }
  const deviceHrAt = (minute: number) => {
    const bucket = deviceBuckets.get(Math.floor(minute / 5));
    return bucket ? Math.round(bucket.total / bucket.count) : null;
  };
  const resting = healthMetrics.find(metric => metric.id === "resting-hr");
  const baselineReadings = [...(resting?.baselineHistory ?? []), ...(resting?.history ?? [])]
    .filter((bpm): bpm is number => bpm != null);
  const baseline = (baselineReadings.length ? baselineReadings : Array.from(deviceBuckets.values(), b => b.total / b.count))
    .sort((a, b) => a - b);
  const middle = Math.floor(baseline.length / 2);
  const heartRateBaseline = baseline.length ? (baseline[middle]! + baseline[Math.floor((baseline.length - 1) / 2)]!) / 2 : null;

  const hrAt = (minute: number): number | null => {
    const deviceHr = deviceHrAt(minute);
    if (deviceHr != null) return deviceHr;
    let best: { d: number; bpm: number } | undefined;
    for (const sample of hrSamples) {
      const d = Math.abs(sample.minute - minute);
      if (d <= 2.5 && (!best || d < best.d)) best = { d, bpm: sample.bpm };
    }
    return best?.bpm ?? null;
  };

  const hrSeriesEndingAt = (minute: number): (number | null)[] =>
    Array.from({ length: 12 }, (_, i) => hrAt(Math.max(0, minute - (11 - i) * 5)));

  return { nowMinute, events, deviceHrAt, heartRateBaseline, hrAt, hrSeriesEndingAt };
}

export type RgbTuple = [number, number, number];

const DIAL_VISIBILITY_TOKENS = {
  light: {
    track: [229, 232, 228] as RgbTuple,
    gap: [207, 213, 207] as RgbTuple,
    base: [248, 249, 246] as RgbTuple,
    darken: [115, 132, 124] as RgbTuple,
    lighten: [255, 255, 255] as RgbTuple,
  },
  dark: {
    track: [35, 41, 46] as RgbTuple,
    gap: [52, 59, 66] as RgbTuple,
    base: [16, 20, 24] as RgbTuple,
    darken: [0, 0, 0] as RgbTuple,
    lighten: [160, 178, 173] as RgbTuple,
  },
} as const;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth01 = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
const mixRgb = (a: RgbTuple, b: RgbTuple, t: number): RgbTuple => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
const srgbLuminance = (rgb: RgbTuple): number => {
  const [r, g, b] = rgb.map(v => {
    const n = v / 255;
    return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  });
  return r! * 0.2126 + g! * 0.7152 + b! * 0.0722;
};
const contrastRatio = (a: RgbTuple, b: RgbTuple): number => {
  const x = srgbLuminance(a);
  const y = srgbLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

export function parseHexRgb(hex: string): RgbTuple | undefined {
  const m = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return undefined;
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}

export function computeRhythmCoverage(
  nowMinute: number,
  events: readonly RhythmEvent[],
  hrAt: (minute: number) => number | null,
): number {
  if (nowMinute <= 0) return 0;
  let covered = 0;
  for (let m = 0; m < nowMinute; m += 15) {
    const b = Math.min(m + 15, nowMinute);
    const mid = (m + b) / 2;
    if (events.some(e => e.end > e.start && mid >= e.start && mid < e.end) || hrAt(mid) != null) {
      covered += b - m;
    }
  }
  return clamp01(covered / nowMinute);
}

export function computeDialVisibility({
  theme,
  background,
  nowMinute,
  coverage,
}: {
  theme: "light" | "dark";
  background?: RgbTuple;
  nowMinute: number;
  coverage: number;
}) {
  const t = DIAL_VISIBILITY_TOKENS[theme];
  const bg = background ?? t.base;
  const baseRatio = contrastRatio(t.track, bg);
  const early = 1 - smooth01(nowMinute / 144);
  const weight = early + (1 - early) * 0.25 * (1 - clamp01(coverage));
  const need = clamp01((1.3 - baseRatio) / 0.18);
  const target = srgbLuminance(bg) >= srgbLuminance(t.track) ? t.darken : t.lighten;
  let amount = 0.12 * weight * need;
  let track = mixRgb(t.track, target, amount);
  if (contrastRatio(track, bg) < baseRatio) {
    amount = 0;
    track = [...t.track];
  }
  const gapTarget = srgbLuminance(bg) >= srgbLuminance(t.gap) ? t.darken : t.lighten;
  let gap = mixRgb(t.gap, gapTarget, amount * 0.7);
  if (contrastRatio(gap, bg) < contrastRatio(t.gap, bg)) {
    gap = [...t.gap];
  }
  return {
    track,
    gap,
    trackCss: `rgb(${track[0]}, ${track[1]}, ${track[2]})`,
    gapCss: `rgb(${gap[0]}, ${gap[1]}, ${gap[2]})`,
    amount,
    baseRatio,
    ratio: contrastRatio(track, bg),
  };
}

// Refined Cobalt Sunrise Display P3 -> OKLab -> sRGB gamut-mapped color pipeline
type Vec3 = [number, number, number];
type Mat3 = [Vec3, Vec3, Vec3];
const decodeLinear = (x: number) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
const encodeLinear = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
const mulMat3 = (m: Mat3, v: Vec3): Vec3 => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];
const P3_TO_X: Mat3 = [[0.4865709486, 0.2656676932, 0.1982172852], [0.2289745641, 0.6917385218, 0.0792869141], [0, 0.0451133819, 1.0439443689]];
const X_TO_SRGB: Mat3 = [[3.2409699419, -1.5373831776, -0.4986107603], [-0.9692436363, 1.8759675015, 0.0415550574], [0.0556300797, -0.2039769589, 1.0569715142]];
const X_TO_LMS: Mat3 = [[0.8190224432, 0.3619062563, -0.1288737826], [0.0329836672, 0.9292868469, 0.0361446682], [0.0481771996, 0.2642395249, 0.6335478258]];
const LMS_TO_X: Mat3 = [[1.2268798734, -0.5578149966, 0.2813910502], [-0.0405757626, 1.1122868294, -0.0717110667], [-0.0763729497, -0.4214933240, 1.5869240244]];
const LMS_TO_LAB: Mat3 = [[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]];
const LAB_TO_LMS: Mat3 = [[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728], [1, -0.0894841775, -1.2914855480]];

const p3ToLab = (p: Vec3): Vec3 => {
  const lms = mulMat3(X_TO_LMS, mulMat3(P3_TO_X, [decodeLinear(p[0]), decodeLinear(p[1]), decodeLinear(p[2])]));
  return mulMat3(LMS_TO_LAB, [Math.cbrt(lms[0]), Math.cbrt(lms[1]), Math.cbrt(lms[2])]);
};
const labToSrgb = (l: Vec3): Vec3 => {
  const lms = mulMat3(LAB_TO_LMS, l);
  return mulMat3(X_TO_SRGB, mulMat3(LMS_TO_X, [lms[0] ** 3, lms[1] ** 3, lms[2] ** 3]));
};
const labPaintCache = new Map<string, string>();
function paintLab(l: Vec3): string {
  const key = `${l[0].toFixed(4)},${l[1].toFixed(4)},${l[2].toFixed(4)}`;
  const hit = labPaintCache.get(key);
  if (hit) return hit;
  let rgb = labToSrgb(l);
  const inside = (a: Vec3) => a.every(x => x >= -0.00001 && x <= 1.00001);
  if (!inside(rgb)) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 15; i++) {
      const mid = (lo + hi) / 2;
      if (inside(labToSrgb([l[0], l[1] * mid, l[2] * mid]))) lo = mid;
      else hi = mid;
    }
    rgb = labToSrgb([l[0], l[1] * lo, l[2] * lo]);
  }
  const css = `rgb(${rgb.map(x => Math.round(clamp01(encodeLinear(clamp01(x))) * 255)).join(",")})`;
  labPaintCache.set(key, css);
  return css;
}

const COBALT_LAB = {
  light: [p3ToLab([0.16, 0.19, 0.69]), p3ToLab([0.70, 0.66, 0.90]), p3ToLab([0.98, 0.72, 0.30])] as const,
  dark: [p3ToLab([0.23, 0.26, 0.79]), p3ToLab([0.73, 0.70, 0.94]), p3ToLab([0.99, 0.75, 0.35])] as const,
  subLight: p3ToLab([0.855, 0.875, 0.871]),
  subDark: p3ToLab([0.18, 0.216, 0.259]),
};
const mixVec3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function solarPhaseLab(minute: number, dark: boolean): Vec3 {
  const m = ((minute % 1440) + 1440) % 1440;
  const [night, bridge, day] = COBALT_LAB[dark ? "dark" : "light"];
  const t = m < 240 || m >= 1248 ? 0 : m < 528 ? (m - 240) / 288 : m < 960 ? 1 : 1 - (m - 960) / 288;
  return t <= 0.5 ? mixVec3(night, bridge, smooth01(t * 2)) : mixVec3(bridge, day, smooth01((t - 0.5) * 2));
}

export function solarPhaseColor(minute: number, dark: boolean): string {
  return paintLab(solarPhaseLab(minute, dark));
}

export function mutedAtmosphereColor(minute: number, dark: boolean): string {
  return paintLab(mixVec3(dark ? COBALT_LAB.subDark : COBALT_LAB.subLight, solarPhaseLab(minute, dark), dark ? 0.48 : 0.43));
}

const P3_EVENT_COLORS: Record<RhythmEventKind | "hr", Vec3> = {
  run: [1, 0.73, 0.065],
  sleep: [0.48, 0.39, 0.83],
  crew: [0.14, 0.65, 0.48],
  race: [0.68, 0.40, 0.80],
  recovery: [0.26, 0.56, 0.87],
  hr: [0.31, 0.65, 0.59],
};

function eventLab(kind: RhythmEventKind | "hr", dark: boolean): Vec3 {
  const l = p3ToLab(P3_EVENT_COLORS[kind]);
  return dark ? [Math.min(0.88, l[0] + 0.035), l[1], l[2]] : l;
}

export function cobaltEventColor(kind: RhythmEventKind | "hr", dark: boolean): string {
  return paintLab(eventLab(kind, dark));
}

/** Blend recorded ranges into the time-of-day palette, easing in and out near their edges. */
export function rhythmRangeColor(
  minute: number,
  dark: boolean,
  event?: Pick<RhythmEvent, "kind" | "start" | "end">,
  bpm?: number | null,
  baseline?: number | null,
  workoutHeartRate = false,
): string {
  let color = solarPhaseLab(minute, dark);
  if (event) {
    const edge = Math.min(minute - event.start, event.end - minute);
    const feather = Math.min(10, (event.end - event.start) / 2);
    const blend = (event.kind === "crew" ? 0.45 : 0.74) * smooth01(edge / feather);
    color = mixVec3(color, eventLab(event.kind, dark), blend);
  } else if (bpm == null && workoutHeartRate) {
    color = mixVec3(color, eventLab("hr", dark), 0.55);
  }
  if (bpm == null || baseline == null) return paintLab(color);
  const [lightness, a, b] = color;
  const intensity = clamp01((bpm - baseline) / 80);
  const shift = 0.022 + intensity * 0.068;
  return paintLab([clamp01(lightness + (dark ? shift : -shift)), a, b]);
}
