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
  type Activity,
  type CompeteState,
  type CrewActivity,
  type SleepNight,
  type SpecialEventEdition,
} from "@fitness-battle/shared";
import { studioTraining } from "./studio-state";

/** Central tunable layout constants for Daily Rhythm. */
export const RHYTHM_LAYOUT = {
  dialWidth: 270,
  viewBoxWidth: 300,
  viewBoxHeight: 278,
  cx: 150,
  cy: 142,
  radius: 105,
  strokeWidth: 33.1,
  cardinalRadius: 136,
  cardinalFontSize: 13,
  hitRadiusMin: 71,
  hitRadiusMax: 139,
  chartHeight: 66,
  summaryHeight: 44,
  contextGap: 4,
  defaultSurface: "bare" as "bare" | "open",
} as const;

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
}: {
  state: CompeteState;
  now: Date;
  crewActivities: readonly CrewActivity[];
  editions: readonly SpecialEventEdition[];
  userId?: string;
}): DailyRhythmModel {
  const zone = accountTimeZone(state);
  const today = dayKey(now, zone);
  const nowMinute = minuteInZone(now, zone);
  const events: RhythmEvent[] = [];

  // 1. Sleep for today
  const nights = collapseNights(state.sleepNights.filter(n => n.day === today));
  const sleep = nights[0];
  if (sleep && sleep.durationMin > 0) {
    const end = Math.min(nowMinute, Math.max(30, Math.min(480, sleep.durationMin)));
    const anchor = Math.round(end / 2);
    events.push({
      id: `sleep:${sleep.id}`,
      kind: "sleep",
      label: "Last night’s sleep",
      subtitle: `${formatSleepDuration(sleep.durationMin)} · Overnight sleep`,
      color: RHYTHM_COLORS.sleep,
      start: 0,
      end,
      anchor,
      sleep,
    });
  }

  // 2. Recorded training sessions today
  const sessions = studioTraining(state, now).filter(
    a => dayKey(new Date(a.startedAt), zone) === today,
  );
  const hrSamples: { minute: number; bpm: number }[] = [];
  for (const activity of sessions) {
    const startDate = new Date(activity.startedAt);
    const start = minuteInZone(startDate, zone);
    const durationMin = Math.max(5, Math.round(activity.movingSec / 60));
    const end = Math.min(nowMinute, start + durationMin);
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
        anchor: Math.round((start + end) / 2),
        activity,
      });
    }
    if (activity.routeReplay?.length) {
      const startMs = Date.parse(activity.startedAt);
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
    const start = minuteInZone(new Date(row.startedAt), zone);
    if (start <= nowMinute) {
      events.push({
        id: `crew:${row.userId}:${row.id}`,
        kind: "crew",
        label: `${row.name} · ${sportById(row.sport).name}`,
        subtitle: `${clubDuration(row.movingSec)} · Crew activity`,
        color: RHYTHM_COLORS.crew,
        start,
        end: start,
        anchor: start,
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
  const hrv = homeHealthMetrics(state, now).find(m => m.id === "hrv");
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

  const hrAt = (minute: number): number | null => {
    if (!hrSamples.length) return null;
    let best: { d: number; bpm: number } | undefined;
    for (const sample of hrSamples) {
      const d = Math.abs(sample.minute - minute);
      if (d <= 2.5 && (!best || d < best.d)) best = { d, bpm: sample.bpm };
    }
    return best?.bpm ?? null;
  };

  const hrSeriesEndingAt = (minute: number): (number | null)[] =>
    Array.from({ length: 12 }, (_, i) => hrAt(Math.max(0, minute - (11 - i) * 5)));

  return { nowMinute, events, hrAt, hrSeriesEndingAt };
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
