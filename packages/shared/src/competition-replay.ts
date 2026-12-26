import { rankCompetitionRows } from "./competition-place";
import { accountTimeZone, formatAppDateTime } from "./period";
import { activityCompetitionVolume } from "./compete/effort";
import { countsOnTrack } from "./compete/ledger";
import { competeNow, fieldBoardForEnrollment } from "./compete/engine";
import { sportById, type CompeteState, type ScoreTrack, type SportId, type UnitSystem } from "./compete/sports";
import { findSynthetic, syntheticVolumeInWindow } from "./matching/synthetic-bank";
import { normalizeCompeteFieldView } from "./compete-field-view";
import { fieldDefaultSpan } from "./field-course";
import { raceEffortMetres, type CourseReplayFrame } from "./race-course";
import { coursePassEventsFromScrubberMarkers, coursePassLaterals } from "./course-pass-lateral";
import { competeVolumeFromTotals } from "./compete-field-view";
import { competeArenaUnit, type ArenaDistanceUnit } from "./phone-views";
import { maxStepsOnDay } from "./compete/journal";
import { dayKey, endOfZonedDay, shiftAppDay } from "./period";

export interface CompetitionReplaySelection {
  sport: SportId;
  track: ScoreTrack;
  periodStart: string;
  periodEnd: string;
}
export interface CompetitionReplayAthlete {
  avatarUrl?: string | null;
  id: string;
  name: string;
  you: boolean;
  synthetic?: boolean;
}
/** Minimal presentation ledger. No routes, sensor samples, provider IDs or credentials. */
export interface CompetitionReplayEvent {
  id: string;
  athleteId: string;
  at: string;
  distanceM: number;
  movingSec: number;
  effort: number;
  simulated?: boolean;
}
export interface CompetitionReplay extends CompetitionReplaySelection {
  through: string;
  athletes: CompetitionReplayAthlete[];
  events: CompetitionReplayEvent[];
  scope: "field" | "local";
}

/** Use the same deterministic daily volume model as the live simulated field. */
export function addSimulatedReplay(replay: CompetitionReplay, ids: readonly string[]): CompetitionReplay {
  const athletes = [...replay.athletes], events = [...replay.events];
  const start = new Date(replay.periodStart), end = new Date(replay.periodEnd);
  const through = Math.min(Date.parse(replay.through), end.getTime());
  for (const id of new Set(ids)) {
    if (athletes.some(a => a.id === id)) continue;
    const rival = findSynthetic(replay.sport, id);
    if (!rival) continue;
    athletes.push({ id, name: rival.name, you: false, synthetic: true });
    let previous = { distanceM: 0, movingSec: 0, effort: 0 };
    for (let at = start.getTime(); at < through; at += 86_400_000) {
      const volume = syntheticVolumeInWindow(rival, replay.sport, start, end, replay.track, new Date(Math.min(through, at + 1)), sportById(replay.sport).gps);
      const event = { id: `simulated:${id}:${at}`, athleteId: id, at: new Date(at).toISOString(), distanceM: volume.distanceM - previous.distanceM, movingSec: volume.movingSec - previous.movingSec, effort: volume.effort - previous.effort, simulated: true };
      if (event.distanceM > 0 || event.movingSec > 0 || event.effort > 0) events.push(event);
      previous = volume;
    }
  }
  return { ...replay, athletes, events };
}

function localWalkingStepEvents(
  state: CompeteState,
  selection: CompetitionReplaySelection,
  through: string,
): CompetitionReplayEvent[] {
  const periodStart = new Date(selection.periodStart);
  const periodEnd = new Date(selection.periodEnd);
  const cap = Math.min(Date.parse(through), periodEnd.getTime());
  const events: CompetitionReplayEvent[] = [];
  for (let cursor = periodStart; cursor.getTime() < cap; cursor = shiftAppDay(cursor, 1)) {
    const steps = maxStepsOnDay(state.dailyHealth, dayKey(cursor));
    if (steps <= 0) continue;
    events.push({
      id: `walking:${dayKey(cursor)}`,
      athleteId: "you",
      at: cursor.toISOString(),
      distanceM: 0,
      movingSec: 0,
      effort: steps,
    });
  }
  return events;
}

/** Offline preview only. Never infer real opponents' workout histories from totals. */
export function localCompetitionReplay(state: CompeteState, selection: CompetitionReplaySelection, debug = false): CompetitionReplay {
  const through = new Date(Math.min(competeNow(state).getTime(), Date.parse(selection.periodEnd))).toISOString();
  const events: CompetitionReplayEvent[] =
    selection.sport === "walking" && selection.track === "open"
      ? localWalkingStepEvents(state, selection, through)
      : state.activities
          .filter(
            (a) =>
              a.sport === selection.sport &&
              countsOnTrack(a, selection.track) &&
              Date.parse(a.startedAt) >= Date.parse(selection.periodStart) &&
              Date.parse(a.startedAt) < Math.min(Date.parse(selection.periodEnd), Date.parse(through)),
          )
          .map((a) => ({
            id: a.id,
            athleteId: "you",
            at: a.startedAt,
            distanceM: a.distanceM,
            movingSec: a.movingSec,
            effort: activityCompetitionVolume(a),
          }));
  const enrollment = state.enrollments.find(item =>
    item.sport === selection.sport && Date.parse(item.weekEnd) === Date.parse(selection.periodEnd),
  );
  const fieldBoard = enrollment ? fieldBoardForEnrollment(state, enrollment) : null;
  const syntheticSet = new Set(enrollment?.syntheticIds ?? []);
  const peerSet = new Set(enrollment?.peerIds ?? []);
  const seatedPeers: CompetitionReplayAthlete[] =
    fieldBoard && Date.parse(fieldBoard.waveStart) <= Date.parse(through)
      ? fieldBoard.members
          .filter(member => member.id !== "you" && !syntheticSet.has(member.id) && peerSet.has(member.id))
          .map(member => ({ id: member.id, name: member.name, avatarUrl: member.avatarUrl ?? null, you: false }))
      : [];
  if (debug && events.some(event => event.id.startsWith("debug-replay-"))) {
    const start = Date.parse(selection.periodStart);
    const span = Date.parse(through) - start;
    for (const [peerIndex, peer] of seatedPeers.entries()) {
      const member = fieldBoard?.members.find(row => row.id === peer.id);
      if (!member || !peer.id.startsWith("preview-")) continue;
      const totalDistance = member.distanceM ?? 0;
      const totalDuration = member.movingSec ?? 0;
      const totalEffort = member.effort ?? 0;
      const chunks = events.some((event) => event.id.includes("-replay-")) ? 6 : 3;
      for (let i = 0; i < chunks; i++) {
        const portion = (total: number) => Math.round(total * (i + 1) / chunks) - Math.round(total * i / chunks);
        events.push({
          id: `debug-replay-${peer.id}-${i}`, athleteId: peer.id,
          at: new Date(start + span * (.08 + i * (.84 / chunks) + peerIndex * .028)).toISOString(),
          distanceM: portion(totalDistance), movingSec: portion(totalDuration),
          effort: portion(totalEffort), simulated: true,
        });
      }
    }
  }
  return { ...selection, through, athletes: [{ id: "you", name: state.name, avatarUrl: state.avatarUrl, you: true }, ...seatedPeers], events, scope: "local" };
}

export interface CompetitionReplayWindow { start: number; end: number }
interface ActivityWindow extends CompetitionReplayWindow { value: number; effort: number }
interface AthleteSeries { steps: number[]; values: number[]; efforts: number[]; windows: ActivityWindow[] }
export interface CompetitionReplayIndex {
  replay: CompetitionReplay;
  unit: ArenaDistanceUnit;
  series: Map<string, AthleteSeries>;
  eventWindows: readonly CompetitionReplayWindow[];
  walkingEventEnds: readonly number[];
  finishTimeMs: number;
}
/** Validate and order the ledger once for playback or editorial summaries. */
export function orderedCompetitionReplayEvents(input: CompetitionReplay) {
  const allowed = new Set(input.athletes.map(a => a.id));
  const seen = new Set<string>();
  const periodStart = Date.parse(input.periodStart), periodEnd = Date.parse(input.periodEnd), through = Date.parse(input.through);
  if (!Number.isFinite(periodStart) || !Number.isFinite(periodEnd) || !Number.isFinite(through) || periodEnd <= periodStart) return [];
  return input.events.filter(e => {
    const key = `${e.athleteId}:${e.id}`;
    const at = Date.parse(e.at);
    if (!allowed.has(e.athleteId) || seen.has(key) || !Number.isFinite(at) || at < periodStart || at >= periodEnd || at > through ||
        ![e.distanceM, e.movingSec, e.effort].every(v => Number.isFinite(v) && v >= 0)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.athleteId.localeCompare(b.athleteId) || a.id.localeCompare(b.id));
}
/** O(events + athletes) memory; no full leaderboard snapshot for every event. */
export function indexCompetitionReplay(input: CompetitionReplay, units: UnitSystem): CompetitionReplayIndex {
  const events = orderedCompetitionReplayEvents(input).filter(event => event.distanceM > 0 || event.movingSec > 0 || event.effort > 0);
  const periodStart = Date.parse(input.periodStart), through = Date.parse(input.through);
  const series = new Map<string, AthleteSeries>(input.athletes.map(a => [a.id, { steps: [0], values: [0], efforts: [0], windows: [] }]));
  const eventWindows: CompetitionReplayWindow[] = [];
  const walkingEventEnds: number[] = [];
  let finishTimeMs = periodStart;
  events.forEach((event, i) => {
    const s = series.get(event.athleteId)!;
    const delta = competeVolumeFromTotals(input.sport, event, units);
    s.steps.push(i + 1);
    s.values.push(s.values[s.values.length - 1]! + delta);
    s.efforts.push(s.efforts[s.efforts.length - 1]! + event.effort);
    const start = Date.parse(event.at);
    if (input.sport === "walking") {
      const end = Math.min(endOfZonedDay(new Date(start)).getTime(), through);
      s.windows.push({ start, end, value: delta, effort: delta });
      eventWindows.push({ start, end });
      walkingEventEnds.push(end);
      if (end > finishTimeMs) finishTimeMs = end;
    } else {
      const end = Math.max(start, Math.min(through, start + (event.movingSec > 0 ? event.movingSec * 1000 : 0)));
      s.windows.push({ start, end, value: delta, effort: event.effort });
      eventWindows.push({ start, end });
      if (end > finishTimeMs) finishTimeMs = end;
    }
  });
  return {
    replay: { ...input, events },
    series,
    eventWindows,
    walkingEventEnds,
    finishTimeMs,
    unit: competeArenaUnit(input.sport, units),
  };
}

function atStep(series: AthleteSeries, step: number) {
  let low = 0, high = series.steps.length;
  while (low < high) { const mid = (low + high) >>> 1; if (series.steps[mid]! <= step) low = mid + 1; else high = mid; }
  const i = Math.max(0, low - 1);
  return { value: series.values[i]!, effort: series.efforts[i]! };
}
/** End-of-period field maximum for scaling immersive position rails during replay scrub. */
export function competitionReplayExtent(index: CompetitionReplayIndex): number {
  const frame = competitionReplayFrame(index, index.replay.events.length);
  return Math.max(0.0001, ...frame.rows.map((row) => row.value));
}

function evaluateWindows(windows: readonly ActivityWindow[], timeMs: number, exclusiveEnd = false) {
  let value = 0, effort = 0;
  for (const w of windows) {
    const progress = w.end > w.start
      ? (timeMs >= w.end ? 1 : timeMs <= w.start ? 0 : (timeMs - w.start) / (w.end - w.start))
      : (exclusiveEnd ? (w.start < timeMs ? 1 : 0) : (timeMs >= w.start ? 1 : 0));
    value += w.value * progress;
    effort += w.effort * progress;
  }
  return { value, effort };
}

export function competitionReplayFrame(index: CompetitionReplayIndex, cursor: number, timeMs?: number) {
  const position = Math.max(0, Math.min(index.replay.events.length, Number.isFinite(cursor) ? cursor : 0));
  const step = Math.floor(position), fraction = position - step;
  const afterStep = Math.min(step + 1, index.replay.events.length);
  const rows = index.replay.athletes.map(athlete => {
    const s = index.series.get(athlete.id)!;
    if (timeMs !== undefined) {
      const evaluated = evaluateWindows(s.windows, timeMs);
      return { ...athlete, value: evaluated.value, effort: evaluated.effort };
    }
    const before = atStep(s, step);
    const after = atStep(s, afterStep);
    return { ...athlete, value: before.value + (after.value - before.value) * fraction, effort: before.effort + (after.effort - before.effort) * fraction };
  });
  return { position, step, rows: rankCompetitionRows(rows), event: index.replay.events[Math.ceil(position) - 1] ?? null };
}

export function competitionReplayCaption(index: CompetitionReplayIndex, cursor: number): string {
  const frame = competitionReplayFrame(index, cursor);
  const event = frame.event;
  if (!event) return "The starting line";
  const athlete = index.replay.athletes.find(a => a.id === event.athleteId)!;
  const before = competitionReplayFrame(index, Math.ceil(frame.position) - 1).rows.find(a => a.id === event.athleteId)!;
  const after = competitionReplayFrame(index, Math.ceil(frame.position)).rows.find(a => a.id === event.athleteId)!;
  const delta = after.value - before.value;
  return `${athlete.name} +${delta.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${index.unit} · ${before.place === after.place ? `#${after.place}` : `#${before.place} → #${after.place}`}`;
}
export function competitionReplayDateForState(
  state: CompeteState,
  index: CompetitionReplayIndex,
  cursor: number,
  live = false,
): string {
  return competitionReplayDate(index, cursor, live, accountTimeZone(state));
}

export function competitionReplayDate(
  index: CompetitionReplayIndex,
  cursor: number,
  live = false,
  timeZone?: string,
): string {
  const position = Math.max(0, Math.min(index.replay.events.length, Number.isFinite(cursor) ? cursor : 0));
  const step = Math.floor(position), fraction = position - step;
  const before = Date.parse(step ? index.replay.events[step - 1]!.at : index.replay.periodStart);
  const after = Date.parse(index.replay.events[step]?.at ?? index.replay.through);
  return formatAppDateTime(new Date(live ? Date.parse(index.replay.through) : before + (after - before) * fraction), { timeZone });
}

export function competitionReplayTimeMs(index: CompetitionReplayIndex, cursor: number): number {
  const count = index.replay.events.length;
  if (!count) return Date.parse(index.replay.periodStart);
  const position = Math.max(0, Math.min(count, Number.isFinite(cursor) ? cursor : 0));
  const step = Math.floor(position), fraction = position - step;
  const before = Date.parse(step ? index.replay.events[step - 1]!.at : index.replay.periodStart);
  const after = Date.parse(index.replay.events[step]?.at ?? index.replay.through);
  return before + (after - before) * fraction;
}

export function formatCompetitionFeedTimestampForState(
  state: CompeteState,
  at: string,
  referenceMs: number,
): string {
  return formatCompetitionFeedTimestamp(at, referenceMs, accountTimeZone(state));
}

/** Timestamp label for feed rows relative to the timeline scrubber; falls back to absolute after 24h. */
export function formatCompetitionFeedTimestamp(at: string, referenceMs: number, timeZone?: string): string {
  const eventMs = Date.parse(at);
  const diffMs = referenceMs - eventMs;
  if (!Number.isFinite(diffMs) || diffMs < 0 || diffMs >= 86_400_000) {
    return formatAppDateTime(at, { timeZone });
  }
  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 60) return `${Math.max(totalMinutes, 0)}m ago`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes && hours < 10 ? `${hours}h ${minutes}m ago` : `${hours}h ago`;
}

export function competitionReplayCursorFromTimeMs(index: CompetitionReplayIndex, targetTimeMs: number): number {
  const events = index.replay.events;
  const count = events.length;
  if (!count) return 0;
  const startMs = Date.parse(index.replay.periodStart);
  if (targetTimeMs <= startMs) return 0;
  const endMs = Date.parse(events[count - 1]!.at);
  if (targetTimeMs >= endMs) return count;

  let prevMs = startMs;
  for (let i = 0; i < count; i++) {
    const curMs = Date.parse(events[i]!.at);
    if (targetTimeMs <= curMs) {
      const span = curMs - prevMs;
      const fraction = span > 0 ? (targetTimeMs - prevMs) / span : 0;
      return i + fraction;
    }
    prevMs = curMs;
  }
  return count;
}

/** Geographic replay camera pose while scrubbing; `excludeIds` skips hidden athletes for course snaps. */
export function competitionCourseReplayFrame(
  index: CompetitionReplayIndex,
  cursor: number,
  athleteId: string,
  excludeIds: readonly string[] = [],
  timeMs?: number,
): CourseReplayFrame {
  const frame = competitionReplayFrame(index, cursor, timeMs);
  const focus =
    frame.rows.find((row) => row.id === athleteId) ?? frame.rows.find((row) => row.you);
  const focusValue = focus?.value ?? 0;
  const nearest = frame.rows
    .filter((row) => row.id !== focus?.id && !excludeIds.includes(row.id))
    .sort(
      (a, b) =>
        Math.abs(a.value - focusValue) - Math.abs(b.value - focusValue),
    )[0];
  const gap = nearest ? Math.abs(nearest.value - focusValue) : 0;
  const span = Math.max(fieldDefaultSpan(index.unit) * 0.35, gap + 0.001);
  const resolvedTimeMs = timeMs ?? competitionReplayTimeMs(index, cursor);
  const markers = competitionReplayScrubberMarkers(index, athleteId);
  const passEvents = coursePassEventsFromScrubberMarkers(markers, athleteId);
  const alongMetres = raceEffortMetres(focusValue, index.unit) ?? undefined;
  const passLaterals = coursePassLaterals(
    frame.rows.map((row) => row.id),
    passEvents,
    { timeMs: resolvedTimeMs, alongMetres },
  );
  return {
    nearestId: nearest?.id,
    focus: Math.max(0, Math.min(1, 1 - gap / span)),
    passEffects: [],
    passLaterals,
  };
}

export function competitionReplayDimension(sport: SportId, requested: "2d" | "3d" | "4d" | "5d" | "graph" = "4d"): "2d" | "3d" | "4d" | "5d" | "graph" {
  return normalizeCompeteFieldView(sport, requested);
}
export const COMPETITION_REPLAY_SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

export function nextCompetitionReplaySpeed(speed: number) {
  const speeds = COMPETITION_REPLAY_SPEEDS;
  return speeds[(speeds.indexOf(speed as (typeof speeds)[number]) + 1) % speeds.length]!;
}

/** Last fully-counted replay event for one athlete at the scrub cursor. */
export interface CompetitionReplayScrubberMarker {
  id: string;
  /** Event cursor near the crossing (0..events.length). */
  cursor: number;
  /** Exact wall-clock timestamp (ms) when the crossing occurs. */
  timeMs?: number;
  /** Share of replay wall time from period start through `through`. */
  timeFraction: number;
  kind: "gain" | "loss";
  athleteId: string;
  places: number;
  peerIds?: readonly string[];
}

const COMPARE_EPSILON = 1e-9;

/** Solve exact activity-window overtake crossings in wall-clock time for the focused athlete. */
export function competitionReplayScrubberMarkers(
  index: CompetitionReplayIndex,
  athleteId?: string,
): CompetitionReplayScrubberMarker[] {
  const focus =
    athleteId ?? index.replay.athletes.find((athlete) => athlete.you)?.id ?? index.replay.athletes[0]?.id;
  if (!focus) return [];
  const focusSeries = index.series.get(focus);
  if (!focusSeries || !index.replay.events.length) return [];
  const periodStart = Date.parse(index.replay.periodStart);
  const through = Date.parse(index.replay.through);
  const span = through - periodStart;
  const boundaries = new Set<number>([periodStart, through]);
  for (const s of index.series.values()) {
    for (const w of s.windows) {
      if (w.start >= periodStart && w.start <= through) boundaries.add(w.start);
      if (w.end >= periodStart && w.end <= through) boundaries.add(w.end);
    }
  }
  const times = [...boundaries].sort((a, b) => a - b);
  const sideFor = (diff: number): "ahead" | "behind" | undefined =>
    diff > COMPARE_EPSILON ? "ahead" : diff < -COMPARE_EPSILON ? "behind" : undefined;
  const lastSide = new Map<string, "ahead" | "behind">();
  const focusInit = evaluateWindows(focusSeries.windows, times[0]!).value;
  const peers = index.replay.athletes.filter((athlete) => athlete.id !== focus);
  for (const peer of peers) {
    const side = sideFor(focusInit - evaluateWindows(index.series.get(peer.id)!.windows, times[0]!).value);
    if (side) lastSide.set(peer.id, side);
  }

  const crossings: { timeMs: number; kind: "gain" | "loss"; peerId: string }[] = [];
  const recordSide = (peerId: string, timeMs: number, next: "ahead" | "behind" | undefined) => {
    if (!next) return;
    const prev = lastSide.get(peerId);
    if (prev && prev !== next) crossings.push({ timeMs, kind: next === "ahead" ? "gain" : "loss", peerId });
    lastSide.set(peerId, next);
  };
  for (let i = 1; i < times.length; i++) {
    const t0 = times[i - 1]!, t1 = times[i]!;
    if (t1 <= t0) continue;
    const f0 = evaluateWindows(focusSeries.windows, t0).value;
    const f1Minus = evaluateWindows(focusSeries.windows, t1, true).value;
    for (const peer of peers) {
      const peerWindows = index.series.get(peer.id)!.windows;
      const d0 = f0 - evaluateWindows(peerWindows, t0).value;
      const d1 = f1Minus - evaluateWindows(peerWindows, t1, true).value;
      if ((d0 > COMPARE_EPSILON && d1 < -COMPARE_EPSILON) || (d0 < -COMPARE_EPSILON && d1 > COMPARE_EPSILON)) {
        const frac = -d0 / (d1 - d0);
        recordSide(peer.id, t0 + (t1 - t0) * frac, sideFor(d1));
      } else {
        recordSide(peer.id, t0, sideFor(d1));
      }
    }
    const fAt = evaluateWindows(focusSeries.windows, t1).value;
    for (const peer of peers) {
      const pAt = evaluateWindows(index.series.get(peer.id)!.windows, t1).value;
      recordSide(peer.id, t1, sideFor(fAt - pAt));
    }
  }

  crossings.sort((a, b) => a.timeMs - b.timeMs || a.kind.localeCompare(b.kind) || a.peerId.localeCompare(b.peerId));
  const markers: CompetitionReplayScrubberMarker[] = [];
  for (const cross of crossings) {
    const prevMarker = markers[markers.length - 1];
    if (prevMarker && prevMarker.kind === cross.kind && Math.abs((prevMarker.timeMs ?? 0) - cross.timeMs) <= 1000) {
      const nextPeers = [...(prevMarker.peerIds ?? []), cross.peerId];
      prevMarker.peerIds = nextPeers;
      prevMarker.places = nextPeers.length;
      continue;
    }
    markers.push({
      id: `${focus}:${Math.round(cross.timeMs)}:${cross.kind}:${markers.length}`,
      cursor: competitionReplayCursorFromTimeMs(index, cross.timeMs),
      timeMs: cross.timeMs,
      timeFraction: span > 0 ? Math.max(0, Math.min(1, (cross.timeMs - periodStart) / span)) : 0,
      kind: cross.kind,
      athleteId: focus,
      places: 1,
      peerIds: [cross.peerId],
    });
  }
  return markers;
}

export function competitionReplayMarkersCrossedByTimeMs(
  markers: readonly CompetitionReplayScrubberMarker[],
  previousTimeMs: number,
  nextTimeMs: number,
): CompetitionReplayScrubberMarker[] {
  if (nextTimeMs === previousTimeMs) return [];
  const low = Math.min(previousTimeMs, nextTimeMs);
  const high = Math.max(previousTimeMs, nextTimeMs);
  return markers.filter((marker) => marker.timeMs !== undefined && marker.timeMs > low && marker.timeMs <= high);
}

/** Scrub to the instant before a rank-change tick so rivals still read as tied on the map. */
export function competitionReplayScrubberSeekCursor(eventCursor: number): number {
  if (!Number.isFinite(eventCursor) || eventCursor <= 0) return 0;
  return Math.max(0, eventCursor - 0.5);
}

/** Markers whose event cursor was crossed between two replay positions (playback scrub). */
export function competitionReplayMarkersCrossed(
  markers: readonly CompetitionReplayScrubberMarker[],
  previousCursor: number,
  nextCursor: number,
): CompetitionReplayScrubberMarker[] {
  if (nextCursor <= previousCursor) return [];
  return markers.filter((marker) => marker.cursor > previousCursor && marker.cursor <= nextCursor);
}

/** Markers whose cursor fell between two scrub positions (forward or backward). */
export function competitionReplayMarkersCrossedBidirectional(
  markers: readonly CompetitionReplayScrubberMarker[],
  previousCursor: number,
  nextCursor: number,
): CompetitionReplayScrubberMarker[] {
  if (nextCursor === previousCursor) return [];
  const low = Math.min(previousCursor, nextCursor);
  const high = Math.max(previousCursor, nextCursor);
  return markers.filter((marker) => marker.cursor > low && marker.cursor <= high);
}

/** Top HUD chip while replay crosses rank-change ticks (mirrors moment-replay gain chip). */
/** Map rival to pulse when replay scrub crosses a rank-change marker. */
export function competitionReplayMarkerPulseTarget(
  index: CompetitionReplayIndex,
  marker: CompetitionReplayScrubberMarker,
): string | null {
  if (marker.peerIds?.length) return marker.peerIds[0]!;
  const step = Math.max(1, Math.min(index.replay.events.length, Math.round(marker.cursor)));
  const walking = index.replay.sport === "walking";
  const timeMs = walking ? competitionReplayTimeMs(index, step) : undefined;
  const before = competitionReplayFrame(index, Math.max(0, step - 1), timeMs).rows;
  const after = competitionReplayFrame(index, step, timeMs).rows;
  const focus = marker.athleteId;
  const focusBefore = before.find((row) => row.id === focus);
  const focusAfter = after.find((row) => row.id === focus);
  if (!focusBefore || !focusAfter) return null;
  if (marker.kind === "gain") {
    return (
      before
        .filter((row) => row.id !== focus && row.value > focusBefore.value + COMPARE_EPSILON && (after.find((peer) => peer.id === row.id)?.value ?? Infinity) < focusAfter.value - COMPARE_EPSILON)
        .sort((a, b) => b.value - a.value)[0]?.id ?? null
    );
  }
  return (
    after
      .filter((row) => row.id !== focus && row.value > focusAfter.value + COMPARE_EPSILON && (before.find((peer) => peer.id === row.id)?.value ?? -Infinity) < focusBefore.value - COMPARE_EPSILON)
      .sort((a, b) => a.value - b.value)[0]?.id ?? focus
  );
}

export function competitionReplayCrossingPassEffects(
  crossed: readonly CompetitionReplayScrubberMarker[],
  index: CompetitionReplayIndex,
): CourseReplayFrame["passEffects"] {
  return crossed.flatMap((marker) => {
    if (marker.peerIds?.length) {
      return marker.peerIds.map((id) => ({ id, strength: 0.96, kind: marker.kind }));
    }
    const id = competitionReplayMarkerPulseTarget(index, marker);
    if (!id) return [];
    return [{ id, strength: 0.96, kind: marker.kind }];
  });
}

export function competitionReplayScrubberPassChip(
  crossed: readonly CompetitionReplayScrubberMarker[],
): { tone: "gain" | "passed"; headline: string; overtakeLabel: string | null } | null {
  if (!crossed.length) return null;
  const gains = crossed.filter((marker) => marker.kind === "gain");
  const losses = crossed.filter((marker) => marker.kind === "loss");
  if (gains.length) {
    const places = gains.reduce((sum, marker) => sum + marker.places, 0);
    return {
      tone: "gain",
      headline: places === 1 ? "Moved up 1 place" : `Moved up ${places} places`,
      overtakeLabel: `${places} ${places === 1 ? "overtake" : "overtakes"}`,
    };
  }
  const places = losses.reduce((sum, marker) => sum + marker.places, 0);
  return {
    tone: "passed",
    headline: places === 1 ? "Dropped 1 place" : `Dropped ${places} places`,
    overtakeLabel: null,
  };
}

export function athleteLatestReplayContribution(
  index: CompetitionReplayIndex,
  athleteId: string,
  cursor: number,
  units: UnitSystem,
  timeMs?: number,
): { at: string; volume: number } | undefined {
  let last: CompetitionReplayEvent | undefined;
  if (timeMs !== undefined) {
    for (let i = 0; i < index.replay.events.length; i++) {
      const event = index.replay.events[i]!;
      const win = index.eventWindows[i];
      if ((win?.start ?? Date.parse(event.at)) > timeMs) break;
      if (event.athleteId === athleteId) last = event;
    }
  } else {
    const position = Math.max(0, Math.min(index.replay.events.length, Number.isFinite(cursor) ? cursor : 0));
    for (let i = 0; i < index.replay.events.length; i++) {
      if (i >= position) break;
      const event = index.replay.events[i]!;
      if (event.athleteId === athleteId) last = event;
    }
  }
  if (!last) return undefined;
  const volume = competeVolumeFromTotals(index.replay.sport, last, units);
  return volume > 0 ? { at: last.at, volume } : undefined;
}

export const REPLAY_SKIP_DEADSPOTS_STORAGE_KEY = "fb-replay-skip-deadspots-v1";
export const REPLAY_SKIP_DEADSPOTS_DEFAULT = true;
export const REPLAY_SKIP_GAP_MERGE_MS = 15 * 60_000;
export const REPLAY_SKIP_SEAM_BUFFER_MS = 2.5 * 60_000;
export const REPLAY_ZERO_DURATION_WINDOW_MS = 5 * 60_000;

export function parseReplaySkipDeadspots(raw: string | null | undefined): boolean {
  if (raw === "0" || raw === "false") return false;
  if (raw === "1" || raw === "true") return true;
  return REPLAY_SKIP_DEADSPOTS_DEFAULT;
}

export interface CompetitionReplayTimeSegment {
  wallStart: number;
  wallEnd: number;
  scrubStart: number;
  scrubEnd: number;
}

export interface CompetitionReplayTimeMap {
  skipDeadspots: boolean;
  periodStart: number;
  through: number;
  startWallMs: number;
  endWallMs: number;
  totalScrubMs: number;
  finishScrubMs: number;
  segments: readonly CompetitionReplayTimeSegment[];
  seamFractions: readonly number[];
}

/** Build a piecewise-linear map between scrubber/playback duration and wall-clock time. */
export function buildCompetitionReplayTimeMap(
  index: CompetitionReplayIndex,
  skipDeadspots: boolean,
): CompetitionReplayTimeMap {
  const periodStart = Date.parse(index.replay.periodStart);
  const through = Date.parse(index.replay.through);
  const fullSpan = Number.isFinite(periodStart) && Number.isFinite(through) ? Math.max(0, through - periodStart) : 0;
  if (!skipDeadspots || !index.eventWindows.length || fullSpan <= 0) {
    const finishScrubMs = Math.max(0, Math.min(fullSpan, index.finishTimeMs - periodStart));
    return {
      skipDeadspots: false,
      periodStart,
      through,
      startWallMs: periodStart,
      endWallMs: through,
      totalScrubMs: fullSpan,
      finishScrubMs,
      segments: [{ wallStart: periodStart, wallEnd: through, scrubStart: 0, scrubEnd: fullSpan }],
      seamFractions: [],
    };
  }

  const raw = index.eventWindows
    .map((w) => {
      const start = Math.max(periodStart, Math.min(through, w.start));
      let end = Math.max(start, Math.min(through, w.end));
      if (end <= start) {
        const expanded = Math.min(through, start + REPLAY_ZERO_DURATION_WINDOW_MS);
        if (expanded > start) {
          end = expanded;
        } else {
          return { start: Math.max(periodStart, through - REPLAY_ZERO_DURATION_WINDOW_MS), end: through };
        }
      }
      return { start, end };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const clusters: { start: number; end: number }[] = [];
  for (const interval of raw) {
    const prev = clusters[clusters.length - 1];
    if (prev && interval.start <= prev.end + REPLAY_SKIP_GAP_MERGE_MS) {
      if (interval.end > prev.end) prev.end = interval.end;
    } else {
      clusters.push({ ...interval });
    }
  }

  const padded: { start: number; end: number }[] = [];
  for (const cluster of clusters) {
    const start = Math.max(periodStart, cluster.start - REPLAY_SKIP_SEAM_BUFFER_MS);
    const end = Math.min(through, cluster.end + REPLAY_SKIP_SEAM_BUFFER_MS);
    const prev = padded[padded.length - 1];
    if (prev && start <= prev.end) {
      if (end > prev.end) prev.end = end;
    } else {
      padded.push({ start, end });
    }
  }

  const segments: CompetitionReplayTimeSegment[] = [];
  let scrubCursor = 0;
  for (const range of padded) {
    const length = Math.max(0, range.end - range.start);
    segments.push({
      wallStart: range.start,
      wallEnd: range.end,
      scrubStart: scrubCursor,
      scrubEnd: scrubCursor + length,
    });
    scrubCursor += length;
  }

  const totalScrubMs = scrubCursor;
  const seamFractions = totalScrubMs > 0
    ? segments.slice(0, -1).map((seg) => seg.scrubEnd / totalScrubMs)
    : [];

  return {
    skipDeadspots: true,
    periodStart,
    through,
    startWallMs: segments[0]?.wallStart ?? periodStart,
    endWallMs: segments[segments.length - 1]?.wallEnd ?? through,
    totalScrubMs,
    finishScrubMs: totalScrubMs,
    segments,
    seamFractions,
  };
}

export function wallTimeMsFromScrubMs(map: CompetitionReplayTimeMap, scrubMs: number): number {
  const segments = map.segments;
  if (!segments.length) return map.periodStart;
  const clamped = Math.max(0, Math.min(map.totalScrubMs, Number.isFinite(scrubMs) ? scrubMs : 0));
  let low = 0;
  let high = segments.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (segments[mid]!.scrubEnd < clamped) low = mid + 1;
    else high = mid;
  }
  const seg = segments[low]!;
  return seg.wallStart + (clamped - seg.scrubStart);
}

export function scrubMsFromWallTimeMs(map: CompetitionReplayTimeMap, wallTimeMs: number): number {
  const segments = map.segments;
  if (!segments.length || !Number.isFinite(wallTimeMs)) return 0;
  if (wallTimeMs <= segments[0]!.wallStart) return 0;
  const last = segments[segments.length - 1]!;
  if (wallTimeMs >= last.wallEnd) return map.totalScrubMs;
  let low = 0;
  let high = segments.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const seg = segments[mid]!;
    if (wallTimeMs < seg.wallStart) {
      high = mid - 1;
    } else if (wallTimeMs > seg.wallEnd) {
      low = mid + 1;
    } else {
      return seg.scrubStart + (wallTimeMs - seg.wallStart);
    }
  }
  return high >= 0 ? segments[high]!.scrubEnd : 0;
}

export function scrubFractionFromWallTimeMs(map: CompetitionReplayTimeMap, wallTimeMs: number): number {
  if (map.totalScrubMs <= 0) return 0;
  return Math.max(0, Math.min(1, scrubMsFromWallTimeMs(map, wallTimeMs) / map.totalScrubMs));
}
