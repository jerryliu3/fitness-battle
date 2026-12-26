import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COMPETITION_REPLAY_SPEEDS, DEFAULT_COURSE_PASS_EFFECT, accountTimeZone, formatAppDateTime,
  buildCompetitionReplayTimeMap, wallTimeMsFromScrubMs, scrubMsFromWallTimeMs, scrubFractionFromWallTimeMs,
  competitionReplayFrame, competitionReplayScrubberMarkers,
  competitionReplayMarkersCrossedByTimeMs, competitionReplayScrubberPassChip, competitionReplayScrubberSeekCursor, competitionReplayCrossingPassEffects, indexCompetitionReplay, localCompetitionReplay,
  competitionReplayTimeMs, competitionReplayCursorFromTimeMs, REPLAY_MINUTES_PER_REAL_SECOND_1X,
  type CompeteState, type CompetitionReplay, type CompetitionReplaySelection, type CourseReplayFrame,
} from "@fitness-battle/shared";
import { AppState } from "react-native";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { fetchCompetitionReplay } from "../lib/competition-replay-api";
import { useReplaySkipDeadspots } from "../lib/replay-preferences";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { useReplayFocusAthleteId } from "./replay-focus-context";

// Step progress is converted directly to course metres. Keep a day’s worth
// of movement on screen long enough to track at normal mobile map zoom.
const STEPS_REPLAY_MINUTES_PER_REAL_SECOND_1X = 50;

/** null cursor means live totals; historical frames never write competition state. */
export function useFieldTimeline(state: CompeteState | undefined, selection: CompetitionReplaySelection, active: boolean, replay = false) {
  const { user, offlineMode, accessToken } = useAuth();
  const { debugActive } = useCompeteStore();
  const replayFocusAthleteId = useReplayFocusAthleteId();
  const reduced = useReducedMotion();
  const [ledger, setLedger] = useState<{ key: string; data: CompetitionReplay } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [wallPos, setWallPos] = useState<number | "start" | null>(replay ? "start" : null);
  const [scrubbing, setScrubbing] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [skipDeadspots, setSkipDeadspots] = useReplaySkipDeadspots();
  const [blockers, setBlockers] = useState<ReadonlySet<symbol>>(() => new Set());
  const playbackBlocked = blockers.size > 0;
  const setPlaybackBlocked = useCallback((owner: symbol, blocked: boolean) => {
    setBlockers(current => {
      if (current.has(owner) === blocked) return current;
      const next = new Set(current);
      if (blocked) next.add(owner);
      else next.delete(owner);
      return next;
    });
  }, []);
  const key = `${user?.id ?? "guest"}:${offlineMode}:${debugActive}:${selection.sport}:${selection.track}:${selection.periodStart}:${selection.periodEnd}`;
  const latest = useRef(state); latest.current = state;
  const autoStarted = useRef<string | null>(null);
  const [cursorKey, setCursorKey] = useState(key);
  // Scope changes must not paint even one frame from a different account or wave.
  const position = cursorKey === key ? wallPos : replay ? "start" : null;
  useEffect(() => { autoStarted.current = null; setCursorKey(key); setWallPos(replay ? "start" : null); setScrubbing(false); setPlaying(false); setError(""); }, [key, replay]);
  useEffect(() => {
    if (!active || !latest.current) return;
    let cancelled = false;
    setError("");
    const load = async () => {
      if (!user || offlineMode || debugActive) return localCompetitionReplay(latest.current!, selection, debugActive);
      return fetchCompetitionReplay(accessToken, selection, replay ? 60_000 : undefined);
    };
    void load().then(data => { if (!cancelled) setLedger({ key, data }); }).catch(() => { if (!cancelled) setError("Replay unavailable"); });
    return () => { cancelled = true;  };
  }, [key, active, attempt, state?.activities, state?.enrollments, accessToken, replay]);
  const loadedIndex = useMemo(() => ledger?.key === key && state ? indexCompetitionReplay(ledger.data, state.units) : null, [ledger, key, state?.units]);
  const heldIndex = useRef<{ key: string; index: NonNullable<typeof loadedIndex> } | null>(null);
  const index = (playing || scrubbing) && heldIndex.current?.key === key ? heldIndex.current.index : loadedIndex;
  const count = index?.replay.events.length ?? 0;
  const timeMap = useMemo(
    () => (index ? buildCompetitionReplayTimeMap(index, skipDeadspots) : null),
    [index, skipDeadspots],
  );
  const duration = timeMap ? timeMap.totalScrubMs / 60_000 : 0;
  const scrubMs = !timeMap
    ? 0
    : position === null
      ? timeMap.totalScrubMs
      : position === "start"
        ? 0
        : scrubMsFromWallTimeMs(timeMap, position);
  const elapsedMinutes = scrubMs / 60_000;
  const timeMs = !index || !timeMap
    ? 0
    : position === null
      ? Date.parse(index.replay.through)
      : position === "start"
        ? timeMap.startWallMs
        : skipDeadspots
          ? wallTimeMsFromScrubMs(timeMap, scrubMs)
          : Math.max(timeMap.periodStart, Math.min(timeMap.through, position));
  const playbackSample = useRef<{ index: typeof index; wallPos: number | "start" | null } | null>(null);
  const elapsedRef = useRef(elapsedMinutes); elapsedRef.current = elapsedMinutes;
  useEffect(() => {
    if (!replay || !active) { autoStarted.current = null; return; }
    if (!index || playbackBlocked || autoStarted.current === key) return;
    autoStarted.current = key;
    heldIndex.current = { key, index };
    setCursorKey(key);
    setWallPos("start");
    setPlaying(count > 0);
  }, [replay, active, index, count, key, playbackBlocked]);
  const finishMinutes = !timeMap
    ? duration
    : Math.max(0, Math.min(duration, timeMap.finishScrubMs / 60_000));
  const cursor = index ? competitionReplayCursorFromTimeMs(index, timeMs) : 0;
  useEffect(() => {
    if (!playing || !active || playbackBlocked || !count || cursorKey !== key || !index || !timeMap) return;
    let raf = 0;
    const steps = index.replay.sport === "walking";
    const pace = steps ? STEPS_REPLAY_MINUTES_PER_REAL_SECOND_1X : REPLAY_MINUTES_PER_REAL_SECOND_1X;
    let next = elapsedRef.current;
    const playThroughQuietTime = !timeMap.skipDeadspots && next * 60_000 > timeMap.finishScrubMs + 1;
    const playbackEndMinutes = playThroughQuietTime ? duration : finishMinutes;
    let previous = performance.now();
    let published = previous;
    const tick = (now: number) => {
      const delta = Math.max(0, now - previous);
      previous = now;
      next += (steps ? delta : Math.min(delta, 50)) / 1000 * pace * speed;
      if (next >= playbackEndMinutes) {
        const endScrubMs = playThroughQuietTime ? timeMap.totalScrubMs : timeMap.finishScrubMs;
        const endWallPos = replay || steps ? wallTimeMsFromScrubMs(timeMap, endScrubMs) : null;
        playbackSample.current = { index, wallPos: endWallPos };
        setWallPos(endWallPos);
        setPlaying(false);
        return;
      }
      if (!steps || now - published >= 32) {
        published = now;
        const nextWallMs = wallTimeMsFromScrubMs(timeMap, next * 60_000);
        playbackSample.current = { index, wallPos: nextWallMs };
        setWallPos(nextWallMs);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, active, count, key, cursorKey, speed, index, timeMap, replay, finishMinutes, duration, playbackBlocked]);
  useEffect(() => { if (!active) setPlaying(false); }, [active]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", next => { if (next !== "active") setPlaying(false); });
    return () => subscription.remove();
  }, []);
  const seekTime = (next: number, dragging = false) => {
    const holdFinish = replay || dragging || index?.replay.sport === "walking";
    const nextWallPos = !timeMap
      ? null
      : next >= duration
        ? (holdFinish ? timeMap.endWallMs : null)
        : wallTimeMsFromScrubMs(timeMap, Math.max(0, next) * 60_000);
    if (dragging === scrubbing && !playing && cursorKey === key && nextWallPos === wallPos) return;
    if (dragging && !scrubbing && index) heldIndex.current = { key, index };
    playbackSample.current = null;
    let removedPlaybackEffect = false;
    for (const [id, effect] of activePassEffects.current) {
      if (!effect.style) continue;
      activePassEffects.current.delete(id);
      removedPlaybackEffect = true;
    }
    if (removedPlaybackEffect) flushPassEffects();
    if (scrubbing !== dragging) setScrubbing(dragging);
    if (playing) setPlaying(false);
    if (cursorKey !== key) setCursorKey(key);
    if (wallPos !== nextWallPos) setWallPos(nextWallPos);
  };
  const seekEventCursor = (eventCursor: number, fraction?: number) => {
    if (!index || !timeMap) return;
    if (fraction !== undefined && Number.isFinite(fraction)) {
      seekTime(fraction * duration, false);
      return;
    }
    const moment = competitionReplayScrubberSeekCursor(eventCursor);
    seekTime(scrubMsFromWallTimeMs(timeMap, competitionReplayTimeMs(index, moment)) / 60_000, false);
  };
  const live = () => {
    seekTime(duration);
    if (!replay) setWallPos(null);
  };
  const replayRestartFromBeginning = () => {
    if (position === null) return true;
    if (!timeMap || position === "start") return false;
    const ms = scrubMsFromWallTimeMs(timeMap, position);
    if (ms >= timeMap.totalScrubMs - 1) return true;
    if (timeMap.skipDeadspots) return ms >= timeMap.finishScrubMs - 1;
    return Math.abs(ms - timeMap.finishScrubMs) <= 1;
  };
  const toggle = () => {
    if (!count || error || !index || (playbackBlocked && !playing)) return;
    if (!playing) heldIndex.current = { key, index };
    setCursorKey(key);
    if (!playing && replayRestartFromBeginning()) {
      playbackSample.current = null;
      if (activePassEffects.current.size) {
        activePassEffects.current.clear();
        flushPassEffects();
      }
      setWallPos("start");
    }
    setPlaying(value => !value);
  };
  const framePosition = playing && reduced ? Math.floor(cursor) : cursor;
  const historical = position !== null;
  const reducedStep = Math.floor(cursor);
  const frameTimeMs = index && playing && reduced
    ? (reducedStep > 0 ? index.eventWindows[reducedStep - 1]!.end : Date.parse(index.replay.periodStart))
    : timeMs;
  const previousFrame = useRef<{ index: typeof index; value: ReturnType<typeof competitionReplayFrame> | null }>({ index: null, value: null });
  const frame = useMemo(() => {
    if (!index || !historical) return null;
    const nextFrame = competitionReplayFrame(index, framePosition, frameTimeMs);
    const prev = previousFrame.current;
    if (
      prev.index === index &&
      prev.value &&
      prev.value.rows.length === nextFrame.rows.length &&
      prev.value.rows.every((r, i) => r.id === nextFrame.rows[i]?.id && r.value === nextFrame.rows[i]?.value && r.place === nextFrame.rows[i]?.place)
    ) {
      return prev.value;
    }
    previousFrame.current = { index, value: nextFrame };
    return nextFrame;
  }, [index, historical, framePosition, frameTimeMs]);
  const scrubberAthleteId = replayFocusAthleteId === null ? undefined : replayFocusAthleteId;
  const rawScrubberMarkers = useMemo(
    () => index ? competitionReplayScrubberMarkers(index, scrubberAthleteId) : [],
    [index, scrubberAthleteId],
  );
  const scrubberMarkers = useMemo(
    () => rawScrubberMarkers.map(marker => ({
      fraction: timeMap && marker.timeMs !== undefined
        ? scrubFractionFromWallTimeMs(timeMap, marker.timeMs)
        : marker.timeFraction,
      kind: marker.kind,
      cursor: marker.cursor,
    })),
    [rawScrubberMarkers, timeMap],
  );
  const previousPlaybackTimeMs = useRef(0);
  const previousPassSkipMode = useRef(skipDeadspots);
  const wasHistoricalPlayback = useRef(false);
  const passPulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passChipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passSeq = useRef(0);
  const activePassEffects = useRef(new Map<string, CourseReplayFrame["passEffects"][number] & { expiresAt: number }>());
  const [passChip, setPassChip] = useState<ReturnType<typeof competitionReplayScrubberPassChip>>(null);
  const [replayPassEffects, setReplayPassEffects] = useState<ReturnType<typeof competitionReplayCrossingPassEffects>>([]);
  const flushPassEffects = useCallback(() => {
    if (passPulseTimer.current) {
      clearTimeout(passPulseTimer.current);
      passPulseTimer.current = null;
    }
    const now = Date.now();
    for (const [id, effect] of activePassEffects.current) {
      if (effect.expiresAt <= now) activePassEffects.current.delete(id);
    }
    const remaining = [...activePassEffects.current.values()];
    setReplayPassEffects(remaining.map(({ id, strength, kind, seq, style }) => ({ id, strength, kind, seq, style })));
    if (remaining.length) {
      const nextExpiry = Math.min(...remaining.map(effect => effect.expiresAt));
      passPulseTimer.current = setTimeout(flushPassEffects, Math.max(16, nextExpiry - now));
    }
  }, []);
  useEffect(() => () => {
    if (passPulseTimer.current) clearTimeout(passPulseTimer.current);
    if (passChipTimer.current) clearTimeout(passChipTimer.current);
  }, []);
  useEffect(() => {
    if (position === null || !index || !active || cursorKey !== key) {
      if (passPulseTimer.current) { clearTimeout(passPulseTimer.current); passPulseTimer.current = null; }
      if (passChipTimer.current) { clearTimeout(passChipTimer.current); passChipTimer.current = null; }
      activePassEffects.current.clear();
      setReplayPassEffects([]);
      setPassChip(null);
      previousPlaybackTimeMs.current = timeMs;
      previousPassSkipMode.current = skipDeadspots;
      wasHistoricalPlayback.current = false;
      return;
    }
    const enteredFromLive = !wasHistoricalPlayback.current;
    wasHistoricalPlayback.current = true;
    const skipModeFlipped = previousPassSkipMode.current !== skipDeadspots;
    previousPassSkipMode.current = skipDeadspots;
    if (skipModeFlipped) {
      previousPlaybackTimeMs.current = timeMs;
      return;
    }
    // Only the playback clock can trigger the strike. Scrubbing keeps its existing pulse.
    const playbackFrame = playbackSample.current;
    const advanced = !enteredFromLive && !scrubbing && playbackFrame !== null && playbackFrame.index === index &&
      playbackFrame.wallPos === position && timeMs > previousPlaybackTimeMs.current;
    if (!scrubbing && !advanced) {
      previousPlaybackTimeMs.current = timeMs;
      return;
    }
    const prevTimeMs = previousPlaybackTimeMs.current;
    previousPlaybackTimeMs.current = timeMs;
    // Initial jump from Live touches down without flashing every passed marker in between.
    if (enteredFromLive && scrubbing && !playing) return;
    const crossed = prevTimeMs !== timeMs
      ? competitionReplayMarkersCrossedByTimeMs(rawScrubberMarkers, prevTimeMs, timeMs)
      : [];
    if (!crossed.length) return;
    const chip = competitionReplayScrubberPassChip(crossed);
    if (chip) {
      if (passChipTimer.current) clearTimeout(passChipTimer.current);
      setPassChip(chip);
      passChipTimer.current = setTimeout(() => { passChipTimer.current = null; setPassChip(null); }, 2200);
    }
    const expiresAt = Date.now() + 1000;
    for (const effect of competitionReplayCrossingPassEffects(crossed, index)) {
      activePassEffects.current.set(effect.id, {
        ...effect,
        strength: 1,
        style: advanced && effect.kind === "gain" ? DEFAULT_COURSE_PASS_EFFECT : undefined,
        seq: ++passSeq.current,
        expiresAt,
      });
    }
    flushPassEffects();
  }, [active, cursorKey, key, elapsedMinutes, playing, scrubbing, skipDeadspots, timeMs, position, rawScrubberMarkers, index, flushPassEffects]);
  return {
    frame, index, playbackBlocked, setPlaybackBlocked, scrubberMarkers, passChip, replayPassEffects,
    eventCursor: cursor,
    cursor: framePosition, count, playing, live, toggle, error, speed,
    elapsedMinutes, duration, seekTime, seekEventCursor, timeMs, scrubbing,
    skipDeadspots, setSkipDeadspots,
    seamFractions: timeMap?.seamFractions ?? [],
    speeds: COMPETITION_REPLAY_SPEEDS,
    setSpeed,
    ready: Boolean(index) && !error, retry: () => setAttempt(value => value + 1),
    startLabel: index && state && timeMap ? formatAppDateTime(new Date(timeMap.startWallMs), { timeZone: accountTimeZone(state) }) : "",
    label: index && state ? formatAppDateTime(new Date(timeMs), { timeZone: accountTimeZone(state) }) : "Loading timeline…",
  };
}
export type FieldTimelineState = ReturnType<typeof useFieldTimeline>;
