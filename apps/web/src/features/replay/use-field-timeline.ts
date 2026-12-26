"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  accountTimeZone,
  buildCompetitionReplayTimeMap,
  competitionReplayCrossingPassEffects,
  competitionReplayCursorFromTimeMs,
  competitionReplayDateForState,
  competitionReplayFrame,
  competitionReplayMarkersCrossedByTimeMs,
  competitionReplayScrubberMarkers,
  competitionReplayScrubberPassChip,
  competitionReplayScrubberSeekCursor,
  competitionReplayTimeMs,
  formatAppDateTime,
  indexCompetitionReplay,
  localCompetitionReplay,
  nextCompetitionReplaySpeed,
  REPLAY_MINUTES_PER_REAL_SECOND_1X,
  scrubFractionFromWallTimeMs,
  scrubMsFromWallTimeMs,
  wallTimeMsFromScrubMs,
  type CompeteState,
  type CompetitionReplay,
  type CompetitionReplaySelection,
} from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { useReplayFocusAthleteId } from "@/features/replay/replay-focus-context";
import { useReplaySkipDeadspots } from "@/features/replay/use-replay-skip-deadspots";
import { useReducedMotion } from "motion/react";

const STEPS_REPLAY_MINUTES_PER_REAL_SECOND_1X = 50;

/** null cursor means live totals; historical frames never write competition state. */
export function useFieldTimeline(state: CompeteState | undefined, selection: CompetitionReplaySelection, active: boolean, replay = false) {
  const { user, offlineMode } = useAuth();
  const { debugActive } = useCompete();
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
  const key = `${user?.id ?? "guest"}:${offlineMode}:${debugActive}:${selection.sport}:${selection.track}:${selection.periodStart}:${selection.periodEnd}`;
  const latest = useRef(state); latest.current = state;
  const autoStarted = useRef<string | null>(null);
  const [cursorKey, setCursorKey] = useState(key);
  // Scope changes must not paint even one frame from a different account or wave.
  const position = cursorKey === key ? wallPos : replay ? "start" : null;
  useEffect(() => {
    autoStarted.current = null;
    setCursorKey(key);
    setWallPos(replay ? "start" : null);
    setScrubbing(false);
    setPlaying(false);
    setError("");
  }, [key, replay]);
  useEffect(() => {
    if (!active || !latest.current) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    let cancelled = false;
    setError("");
    const load = async () => {
      if (!user || offlineMode || debugActive) return localCompetitionReplay(latest.current!, selection);
      const query = new URLSearchParams({ sport: selection.sport, track: selection.track, start: selection.periodStart, end: selection.periodEnd });
      const response = await fetch(`/api/compete/replay?${query}`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("Timeline unavailable");
      return response.json() as Promise<CompetitionReplay>;
    };
    void load().then(data => { if (!cancelled) setLedger({ key, data }); }).finally(() => clearTimeout(timeout)).catch(() => { if (!cancelled) setError("Timeline unavailable. Try again."); });
    return () => { cancelled = true; clearTimeout(timeout); controller.abort(); };
  }, [key, active, attempt, state?.activities, state?.enrollments]);
  const index = useMemo(() => ledger?.key === key && state ? indexCompetitionReplay(ledger.data, state.units) : null, [ledger, key, state?.units]);
  const count = index?.replay.events.length ?? 0;
  const timeMap = useMemo(
    () => (index ? buildCompetitionReplayTimeMap(index, skipDeadspots) : null),
    [index, skipDeadspots],
  );
  const duration = timeMap ? timeMap.totalScrubMs / 60_000 : 0;
  const finishMinutes = timeMap ? Math.max(0, Math.min(duration, timeMap.finishScrubMs / 60_000)) : duration;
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
  const elapsedRef = useRef(elapsedMinutes); elapsedRef.current = elapsedMinutes;
  useEffect(() => {
    if (!replay || !active) { autoStarted.current = null; return; }
    if (!index || autoStarted.current === key) return;
    autoStarted.current = key;
    setCursorKey(key);
    setWallPos("start");
    setPlaying(count > 0);
  }, [replay, active, index, count, key]);
  const cursor = index ? competitionReplayCursorFromTimeMs(index, timeMs) : 0;
  useEffect(() => {
    if (!playing || !active || !count || cursorKey !== key || !index || !timeMap) return;
    let raf = 0;
    const steps = index.replay.sport === "walking";
    const pace = steps ? STEPS_REPLAY_MINUTES_PER_REAL_SECOND_1X : REPLAY_MINUTES_PER_REAL_SECOND_1X;
    let next = elapsedRef.current;
    const playThroughQuietTime = !timeMap.skipDeadspots && next * 60_000 > timeMap.finishScrubMs + 1;
    const playbackEndMinutes = playThroughQuietTime ? duration : finishMinutes;
    let previous = Date.now();
    const tick = () => {
      const now = Date.now();
      const delta = Math.max(0, now - previous);
      previous = now;
      next += ((steps ? delta : Math.min(delta, 100)) / 1000) * pace * speed;
      if (next >= playbackEndMinutes) {
        const endScrubMs = playThroughQuietTime ? timeMap.totalScrubMs : timeMap.finishScrubMs;
        setWallPos(replay || steps ? wallTimeMsFromScrubMs(timeMap, endScrubMs) : null);
        setPlaying(false);
        return;
      }
      setWallPos(wallTimeMsFromScrubMs(timeMap, next * 60_000));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, active, count, key, cursorKey, speed, index, timeMap, replay, finishMinutes, duration]);
  useEffect(() => { if (!active) setPlaying(false); }, [active]);
  useEffect(() => {
    const pause = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, []);
  const seekTime = (next: number, dragging = false) => {
    setScrubbing(dragging);
    setPlaying(false);
    setCursorKey(key);
    if (!timeMap) {
      setWallPos(null);
      return;
    }
    const holdFinish = replay || dragging || index?.replay.sport === "walking";
    setWallPos(
      next >= duration
        ? (holdFinish ? timeMap.endWallMs : null)
        : wallTimeMsFromScrubMs(timeMap, Math.max(0, next) * 60_000),
    );
  };
  const seek = (nextCursor: number) => {
    if (!index || !timeMap) {
      setPlaying(false);
      setCursorKey(key);
      setWallPos(nextCursor >= count ? null : "start");
      return;
    }
    if (nextCursor >= count) {
      seekTime(duration, false);
      return;
    }
    const targetWallMs = competitionReplayTimeMs(index, Math.max(0, nextCursor));
    seekTime(scrubMsFromWallTimeMs(timeMap, targetWallMs) / 60_000, false);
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
    setScrubbing(false);
    setPlaying(false);
    setCursorKey(key);
    setWallPos(replay && timeMap ? timeMap.endWallMs : null);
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
    if (!count || error || !index) return;
    setCursorKey(key);
    if (!playing && replayRestartFromBeginning()) setWallPos("start");
    setPlaying(value => !value);
  };
  const framePosition = playing && reduced ? Math.floor(cursor) : cursor;
  const reducedStep = Math.floor(cursor);
  const frameTimeMs = index && playing && reduced
    ? (reducedStep > 0 ? index.eventWindows[reducedStep - 1]!.end : Date.parse(index.replay.periodStart))
    : timeMs;
  const frame = useMemo(
    () => (index && position !== null ? competitionReplayFrame(index, framePosition, frameTimeMs) : null),
    [index, position, framePosition, frameTimeMs],
  );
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
  const passPulseTimer = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);
  const passChipTimer = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);
  const passSeq = useRef(0);
  const activePassEffects = useRef<Map<string, { id: string; strength: number; kind?: "gain" | "loss"; seq: number; expiresAt: number }>>(new Map());
  const [passChip, setPassChip] = useState<ReturnType<typeof competitionReplayScrubberPassChip>>(null);
  const [replayPassEffects, setReplayPassEffects] = useState<ReturnType<typeof competitionReplayCrossingPassEffects>>([]);
  const flushPassEffects = useCallback(() => {
    if (passPulseTimer.current) {
      globalThis.clearTimeout(passPulseTimer.current);
      passPulseTimer.current = null;
    }
    const now = Date.now();
    for (const [id, effect] of activePassEffects.current) {
      if (effect.expiresAt <= now) activePassEffects.current.delete(id);
    }
    const remaining = [...activePassEffects.current.values()];
    setReplayPassEffects(remaining.map(({ id, strength, kind, seq }) => ({ id, strength, kind, seq })));
    if (remaining.length) {
      const nextExpiry = Math.min(...remaining.map(effect => effect.expiresAt));
      passPulseTimer.current = globalThis.setTimeout(flushPassEffects, Math.max(16, nextExpiry - now));
    }
  }, []);
  useEffect(() => () => {
    if (passPulseTimer.current) globalThis.clearTimeout(passPulseTimer.current);
    if (passChipTimer.current) globalThis.clearTimeout(passChipTimer.current);
  }, []);
  useEffect(() => {
    if (position === null || !index) {
      if (passPulseTimer.current) { globalThis.clearTimeout(passPulseTimer.current); passPulseTimer.current = null; }
      if (passChipTimer.current) { globalThis.clearTimeout(passChipTimer.current); passChipTimer.current = null; }
      activePassEffects.current.clear();
      setReplayPassEffects([]);
      setPassChip(null);
      previousPlaybackTimeMs.current = timeMs;
      previousPassSkipMode.current = skipDeadspots;
      return;
    }
    if (!playing || previousPassSkipMode.current !== skipDeadspots) {
      previousPassSkipMode.current = skipDeadspots;
      previousPlaybackTimeMs.current = timeMs;
      return;
    }
    const prev = previousPlaybackTimeMs.current;
    const crossed = prev !== timeMs
      ? competitionReplayMarkersCrossedByTimeMs(rawScrubberMarkers, prev, timeMs)
      : [];
    previousPlaybackTimeMs.current = timeMs;
    if (!crossed.length) return;
    const chip = competitionReplayScrubberPassChip(crossed);
    if (chip) {
      if (passChipTimer.current) globalThis.clearTimeout(passChipTimer.current);
      setPassChip(chip);
      passChipTimer.current = globalThis.setTimeout(() => { passChipTimer.current = null; setPassChip(null); }, 2200);
    }
    const expiresAt = Date.now() + 1000;
    for (const effect of competitionReplayCrossingPassEffects(crossed, index)) {
      activePassEffects.current.set(effect.id, {
        ...effect,
        strength: 1,
        seq: ++passSeq.current,
        expiresAt,
      });
    }
    flushPassEffects();
  }, [playing, skipDeadspots, timeMs, position, rawScrubberMarkers, index, flushPassEffects]);
  return {
    frame, index, scrubberMarkers, passChip, replayPassEffects,
    eventCursor: cursor,
    cursor: framePosition, count, playing, seek, seekTime, seekEventCursor, live, toggle, error, speed,
    elapsedMinutes, duration, timeMs, scrubbing,
    skipDeadspots, setSkipDeadspots,
    seamFractions: timeMap?.seamFractions ?? [],
    setSpeed,
    changeSpeed: () => setSpeed(nextCompetitionReplaySpeed(speed)),
    ready: Boolean(index) && !error, retry: () => setAttempt(value => value + 1),
    startLabel: index && state && timeMap ? formatAppDateTime(new Date(timeMap.startWallMs), { timeZone: accountTimeZone(state) }) : "",
    latestLabel: index && state ? competitionReplayDateForState(state, index, count, true) : "",
    label: index && state ? formatAppDateTime(new Date(timeMs), { timeZone: accountTimeZone(state) }) : "Loading timeline…",
    preview: index?.replay.scope === "local", simulated: index?.replay.athletes.some(athlete => athlete.synthetic),
  };
}
export type FieldTimelineState = ReturnType<typeof useFieldTimeline>;
