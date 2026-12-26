"use client";
import { useCompetitionTimeline } from "@/features/arena/competition-timeline-context";
import { Sheet } from "@/ui/sheet";
import { FieldViewSwitcher } from "./field-view-switcher";
import { FieldArenaChromeStack } from "./field-arena-chrome-stack";
import { FieldOptionsMenu } from "./field-options-menu";
import { StandingsList } from "./standings-list";
import { CoursePositionRail } from "./course-position-rail";
import { CourseMinimapHud } from "./course-minimap-hud";
import { CompeteTimeSeriesChart } from "./compete-time-series-chart";
import { StrengthStadium } from "@fitness-battle/pursuit";
import { GeographicCourse } from "@/features/course/geographic-course";
import { useCompetitionCourse } from "@/features/course/use-competition-course";
import { PolishedRacer } from "@/features/brand/polished-racer";
import { RankAvatar } from "@/ui/rank-symbol";
import { UserAvatar } from "@/ui/user-avatar";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { playCue } from "@/lib/haptics";
import { usePathname } from "next/navigation";
import {
  SPORTS,
  accountTimeZone,
  buildImmersiveHeaderSummary,
  buildSleepTimeSeriesModel,
  buildSleepVenueRanked,
  buildSleepView,
  competeNow,
  competitionCourseReplayFrame,
  competitionReplayExtent,
  resolveImmersiveFocusId,
  fieldFlightDuration, fieldFlightEase,
  arenaFieldHigh,
  type CourseDistanceTarget,
  type CompeteState,
  rankSymbolForScore,
  fieldDefaultSpan,
  clampCourseCenter,
  initialsFromName,
  ordinalPlace,
  shellTabFromPath,
  resolveArenaSelectedId,
  type ArenaSceneLane,
  type ArenaViewWindow,
  type BoardRow,
  defaultCompeteFieldView,
  buildCompeteTimeSeriesModel,
  fieldZoomLimits,
  arenaStandingsQuantityLabel,
  isGeographicCompete,
  normalizeCompeteFieldView,
  type CompeteArenaEvent,
  type FieldViewDimension,
  weeklyFieldFinishEntryElos,
  weeklyFieldFinishRouteMetres,
  resolveWeeklyGoal,
  formatWeeklyGoalValue,
  weeklyGoalDisplayValue,
  weeklyGoalRouteMetres,
  sportById,
} from "@fitness-battle/shared";
import { CompeteReplayPassChip } from "@/features/replay/compete-replay-pass-chip";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { useExperiments } from "@/lib/use-experiments";
import { ExpandingField } from "./expanding-field";
import { ArenaLanes } from "@/features/focus/arena-lanes";
import {
  useFieldAppearance,
  FieldOverview,
} from "./field-course";
import { placeAt, valueAt, type SceneRunner } from "../geometry";
import { coursePositionLeaders } from "@fitness-battle/shared";
import { useFieldTimeline } from "@/features/replay/use-field-timeline";
import { useReplayLightPreset } from "@/features/replay/use-replay-light-preset";
import { useSetReplayFocusAthleteId } from "@/features/replay/replay-focus-context";
import { FieldTimeline } from "@/features/replay/field-timeline";
import type { FieldModel } from "../model";

export function FieldStage({
  model,
  persistent = false,
  backgroundMode = false,
  externalAthleteFocus,
  onFocusAthlete,
  onSelectChange,
  externalCourseTarget,
  onOptionsChange,
  presentationVisible = true,
  onDetails,
  standingsOnly = false,
  onExit,
  boardRows,
  sportTitle,
  tabActive = true,
  replayState,
  queueOverlay,
  competeEvent,
  timelineFraction,
  onTimelineChange,
}: {
  queueOverlay?: import("react").ReactNode;
  model: FieldModel;
  persistent?: boolean;
  backgroundMode?: boolean;
  onOptionsChange?: (options: ReactNode | null) => void;
  externalAthleteFocus?: { id: string; request: number } | null;
  onFocusAthlete?: (id: string) => void;
  onSelectChange?: (id: string) => void;
  externalCourseTarget?: CourseDistanceTarget | null;
  presentationVisible?: boolean;
  onDetails?: () => void;
  standingsOnly?: boolean;
  onExit?: () => void;
  boardRows?: BoardRow[];
  sportTitle?: string;
  tabActive?: boolean;
  replayState?: CompeteState;
  competeEvent?: CompeteArenaEvent;
  timelineFraction?: number | null;
  onTimelineChange?: (value: number | null) => void;
}) {
  const presentationEvent: CompeteArenaEvent = competeEvent ?? model.sport;
  const geographic = isGeographicCompete(presentationEvent);
  const chartSleepMode = presentationEvent === "sleep";
  const { user } = useAuth();
  const { state, debugActive } = useCompete();
  const pathname = usePathname();
  const accountKey = user?.id ?? "guest";
  const [appearance] = useFieldAppearance(
    accountKey,
    model.sport,
  );
  const unit = model.unit;
  const zoomLimits = fieldZoomLimits(unit);
  const sharedTimeline = useCompetitionTimeline();
  const localTimeline = useFieldTimeline(!sharedTimeline && !backgroundMode && !standingsOnly ? replayState : undefined, { sport: model.sport, track: model.track, periodStart: model.periodStart, periodEnd: model.periodEnd }, !backgroundMode && !standingsOnly && tabActive && presentationVisible && Boolean(replayState) && !queueOverlay);
  const timeline = sharedTimeline ?? localTimeline;
  const toggleSkipDeadspots = useCallback(
    () => timeline.setSkipDeadspots(previous => !previous),
    [timeline.setSkipDeadspots],
  );
  const [viewDimension, setViewDimension] = useState<FieldViewDimension>(() => defaultCompeteFieldView(presentationEvent));
  const [metricSurface, setMetricSurface] = useState<"venue" | "graph">("venue");
  const isCourseView = viewDimension === "4d" || viewDimension === "5d";
  const replayLightPreset = useReplayLightPreset({
    active: !standingsOnly && isCourseView && Boolean(timeline.frame),
    timeMs: timeline.timeMs,
    timeZone: (replayState ?? state) ? accountTimeZone((replayState ?? state)!) : undefined,
    scrubbing: timeline.scrubbing,
    playing: timeline.playing,
  });
  const metricFrame = useMemo(() => !geographic && !chartSleepMode && replayState && timelineFraction != null
    ? buildCompeteTimeSeriesModel(replayState, model.sport, model.track, undefined, { scrubFraction: timelineFraction }) : null,
    [replayState, model.sport, model.track, geographic, chartSleepMode, timelineFraction]);
  const runners = useMemo<SceneRunner[]>(
    () =>
      timeline.frame ? timeline.frame.rows.map(r => ({
        id: r.id, name: r.name, avatarUrl: r.avatarUrl,
        initials: model.runners.find(lane => lane.id === r.id)?.initials ?? r.name.slice(0, 1),
        series: [r.value], you: r.you,
      })) : model.runners.map((r) => ({
        id: r.id,
        name: r.name,
        avatarUrl: r.avatarUrl,
        initials: r.initials,
        series: metricFrame ? [metricFrame.athletes.find(athlete => athlete.id === r.id)?.valueAtCursor ?? r.km[2]] : [0, ...r.km],
        you: r.you,
        mystery: r.mystery,
      })),
    [model.runners, timeline.frame, metricFrame],
  );
  const time = Math.max(
    0,
    (runners.find((r) => r.you)?.series.length ?? 1) - 1,
  );
  const you = runners.find((r) => r.you);
  const total = you ? valueAt(you, time) : 0;
  const ghost: SceneRunner | null = !timeline.frame && !metricFrame && model.ghost
    ? {
        id: model.ghost.id,
        name: model.ghost.name,
        initials: model.ghost.initials,
        series: [0, ...model.ghost.km],
        ghost: true,
      }
    : null;

  const { mapbox3dAvatars: hybridAvailable } = useExperiments();
  useEffect(() => {
    setViewDimension(defaultCompeteFieldView(presentationEvent));
    setMetricSurface("venue");
  }, [presentationEvent, model.sport, accountKey]);
  useEffect(() => {
    setViewDimension(prev => normalizeCompeteFieldView(presentationEvent, prev, hybridAvailable));
  }, [presentationEvent, hybridAvailable]);
  const strengthVenue = presentationEvent === "strength";
  const showingVenue = backgroundMode && strengthVenue && viewDimension === "graph" && metricSurface === "venue";
  const { course, error: courseError, retry: retryCourse } = useCompetitionCourse(model.sport, model.periodStart, model.periodEnd, debugActive, !standingsOnly && isCourseView && (persistent || tabActive));
  const [courseFlat, setCourseFlat] = useState(false);
  const [courseTarget, setCourseTarget] = useState<CourseDistanceTarget | null>(null);
  const [minimapCollapsed, setMinimapCollapsed] = useState(false);
  const toggleMinimap = useCallback(() => setMinimapCollapsed(previous => !previous), []);
  useEffect(() => setCourseTarget(null), [accountKey, model.sport, model.periodStart, model.unit]);
  const chooseView = (value: FieldViewDimension) => {
    void playCue("selection");
    cancelCenterTween();
    setStandingsOpen(false);
    const next = normalizeCompeteFieldView(presentationEvent, value, hybridAvailable);
    if (next === "graph" && backgroundMode && !geographic) setMetricSurface("graph");
    setViewDimension(next);
  };
  const [standingsOpen, setStandingsOpen] = useState(standingsOnly);
  const [lanesImmersive, setLanesImmersive] = useState(persistent);
  const [intervalsCollapsed, setIntervalsCollapsed] = useState(false);
  const [spotlightCollapsed, setSpotlightCollapsed] = useState(false);


  useEffect(() => {
    if (persistent) { if (tabActive) setLanesImmersive(true); return; }
    if (tabActive && shellTabFromPath(pathname)?.id === "arena") return;
    setLanesImmersive(false);
  }, [pathname, tabActive, persistent]);
  const [span, setSpan] = useState(fieldDefaultSpan(unit));
  const [center, setCenter] = useState<number | null>(null);
  useEffect(() => { if (externalCourseTarget) { setCourseTarget(externalCourseTarget); setCenter(externalCourseTarget.value); } }, [externalCourseTarget]);
  const [centerTween, setCenterTween] = useState<number | null>(null);
  const centerTweenRef = useRef<{
    from: number;
    to: number;
    start: number;
    raf: number;
    fromSpan: number;
    toSpan: number;
  } | null>(null);
  const liveCenterRef = useRef(0);
  const showGhost = true;
  const [selected, setSelected] = useState<string | null>(null);
  const setReplayFocusAthleteId = useSetReplayFocusAthleteId();
  useEffect(() => {
    setReplayFocusAthleteId(selected ?? externalAthleteFocus?.id ?? null);
    return () => setReplayFocusAthleteId(null);
  }, [selected, externalAthleteFocus?.id, setReplayFocusAthleteId]);
  const [profileLane, setProfileLane] = useState<ArenaSceneLane | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (externalAthleteFocus) {
      setSelected(externalAthleteFocus.id);
      const runner = runners.find(item => item.id === externalAthleteFocus.id);
      if (runner) setCenter(valueAt(runner, time));
      setCourseTarget(null);
      setFocusRequest(value => value + 1);
    }
  }, [externalAthleteFocus?.id, externalAthleteFocus?.request]);
  const sleepRating = replayState?.healthRatings.find((item) => item.metric === "sleep");
  const sleepNow = useMemo(() => (replayState ? competeNow(replayState) : new Date()), [replayState]);
  const sleepView = useMemo(
    () =>
      chartSleepMode && replayState && sleepRating
        ? buildSleepView({
            name: replayState.name,
            nights: replayState.sleepNights,
            rating: sleepRating,
            results: replayState.healthResults,
            now: sleepNow,
          })
        : null,
    [chartSleepMode, replayState, sleepRating, sleepNow],
  );
  const sleepFrame = useMemo(
    () =>
      chartSleepMode && replayState && timelineFraction != null
        ? buildSleepTimeSeriesModel(replayState, undefined, { scrubFraction: timelineFraction })
        : null,
    [chartSleepMode, replayState, timelineFraction],
  );
  const sleepRanked = useMemo(
    () => buildSleepVenueRanked(sleepView, sleepFrame, timelineFraction, initialsFromName),
    [sleepView, sleepFrame, timelineFraction],
  );
  const toggleSelect = (id: string) => {
    const runner =
      runners.find((item) => item.id === id) ??
      (ghost?.id === id ? ghost : null);
    const inSleep = chartSleepMode && sleepRanked.some((item) => item.id === id);
    if ((!runner && !inSleep) || runner?.mystery) return;
    setCourseTarget(null);
    setStandingsOpen(false);
    setSelected(id);
    onSelectChange?.(id);
    setFocusRequest(value => value + 1);
    if (runner && !isCourseView && viewDimension !== "graph") tweenCenterTo(valueAt(runner, time));
  };

  const fieldLanes: ArenaSceneLane[] = useMemo(
    () =>
      runners.map((r) => ({
        id: r.id,
        name: r.name,
        initials: r.initials,
        value: valueAt(r, time),
        avatarUrl: r.avatarUrl,
        lastUpdated: timeline.frame ? undefined : model.runners.find((runner) => runner.id === r.id)
          ?.lastUpdated,
        you: r.you,
        mystery: r.mystery,
      })),
    [runners, time, model.runners, timeline.frame],
  );
  const positionRailMarkers = useMemo(
    () => (timeline.frame
      ? timeline.frame.rows.map((row) => ({ id: row.id, value: row.value, you: row.you }))
      : fieldLanes.filter((lane) => !lane.ghost).map((lane) => ({ id: lane.id, value: lane.value, you: lane.you }))),
    [timeline.frame, fieldLanes],
  );
  const positionRailMaximum = useMemo(() => {
    if (timeline.index && timeline.frame) return competitionReplayExtent(timeline.index);
    const liveMax = fieldLanes.filter((lane) => !lane.ghost).reduce((max, lane) => Math.max(max, lane.value), 0);
    return Math.max(0.0001, liveMax);
  }, [timeline.index, timeline.frame, fieldLanes]);
  const fieldHigh = useMemo(() => arenaFieldHigh(fieldLanes), [fieldLanes]);
  const personalWeeklyGoal = useMemo(
    () => (state ? resolveWeeklyGoal(state, model.sport, competeNow(state)) : null),
    [state, model.sport],
  );
  const personalGoalDisplayValue = useMemo(
    () => (personalWeeklyGoal ? weeklyGoalDisplayValue(model.sport, personalWeeklyGoal.targetVolume, unit) : 0),
    [personalWeeklyGoal, model.sport, unit],
  );
  const personalGoalFormatted = useMemo(
    () => (personalWeeklyGoal && state ? formatWeeklyGoalValue(model.sport, personalWeeklyGoal.targetVolume, state.units) : null),
    [personalWeeklyGoal, state, model.sport],
  );
  const personalGoalReached = personalGoalDisplayValue > 0 && total >= personalGoalDisplayValue - 1e-9;
  const finishRouteMetres = useMemo(() => {
    if (!course || !geographic) return null;
    if (personalWeeklyGoal) {
      return weeklyGoalRouteMetres(personalWeeklyGoal.targetVolume, course.length);
    }
    const elos = weeklyFieldFinishEntryElos(boardRows ?? [], fieldLanes);
    return weeklyFieldFinishRouteMetres(model.sport, elos, course);
  }, [course, geographic, personalWeeklyGoal, boardRows, fieldLanes, model.sport]);
  const clampViewCenter = useCallback(
    (value: number, viewSpan: number) =>
      timeline.frame ? value : clampCourseCenter(value, viewSpan, fieldHigh, unit, appearance.ground),
    [fieldHigh, unit, appearance.ground, Boolean(timeline.frame)],
  );

  const sceneLanes: ArenaSceneLane[] = useMemo(
    () =>
      showGhost && ghost
        ? [
            ...fieldLanes,
            {
              id: ghost.id,
              name: ghost.name,
              initials: ghost.initials,
              value: valueAt(ghost, time),
              ghost: true,
            },
          ]
        : fieldLanes,
    [fieldLanes, ghost, showGhost, time],
  );

  const displayPlace = you ? placeAt(runners, you.id, time, 0) : 0;
  const followCenter = total;
  const resolvedCenter = clampViewCenter(center ?? followCenter, span);
  const displaySpan =
    centerTween !== null && centerTweenRef.current
      ? centerTweenRef.current.fromSpan +
        (centerTweenRef.current.toSpan - centerTweenRef.current.fromSpan) *
          centerTween
      : span;
  const displayCenter =
    centerTween !== null && centerTweenRef.current
      ? clampViewCenter(
          centerTweenRef.current.from +
            (centerTweenRef.current.to - centerTweenRef.current.from) *
              centerTween,
          displaySpan,
        )
      : resolvedCenter;
  liveCenterRef.current = displayCenter;

  const view: ArenaViewWindow = {
    center: displayCenter,
    span: displaySpan,
  };

  const cancelCenterTween = () => {
    if (centerTweenRef.current?.raf) {
      cancelAnimationFrame(centerTweenRef.current.raf);
    }
    if (centerTweenRef.current) { setCenter(liveCenterRef.current); setSpan(displaySpan); }
    centerTweenRef.current = null;
    setCenterTween(null);
  };

  const tweenCenterTo = (
    target: number,
    nextSpan = view.span,
    follow = false,
  ) => {
    const clamped = clampViewCenter(target, nextSpan);
    const fromSpan = view.span;
    const from = liveCenterRef.current;
    if (
      Math.abs(from - clamped) < 1e-6 &&
      Math.abs(fromSpan - nextSpan) < 1e-6
    ) {
      cancelCenterTween();
      setCenter(follow ? null : clamped);
      setSpan(nextSpan);
      return;
    }
    cancelCenterTween();
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setCenter(follow ? null : clamped);
      setSpan(nextSpan);
      return;
    }
    const start = performance.now();
    const duration = fieldFlightDuration({ center: from, span: fromSpan }, { center: clamped, span: nextSpan });
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = fieldFlightEase(t);
      setCenterTween(eased);
      if (t < 1) {
        const raf = requestAnimationFrame(tick);
        if (centerTweenRef.current) centerTweenRef.current.raf = raf;
      } else {
        centerTweenRef.current = null;
        setCenterTween(null);
        setCenter(follow ? null : clamped);
        setSpan(nextSpan);
      }
    };
    centerTweenRef.current = {
      from,
      to: clamped,
      start,
      raf: 0,
      fromSpan,
      toSpan: nextSpan,
    };
    setCenterTween(0);
    centerTweenRef.current.raf = requestAnimationFrame(tick);
  };

  useEffect(
    () => () => {
      if (centerTweenRef.current)
        cancelAnimationFrame(centerTweenRef.current.raf);
    },
    [],
  );

  const trackSelected = resolveArenaSelectedId(
    selected,
    [...runners, ...(ghost ? [ghost] : [])],
    showGhost,
  );
  const tappedId = selected === trackSelected ? trackSelected : "";

  const ranked = useMemo(
    () => [...fieldLanes].sort((a, b) => b.value - a.value),
    [fieldLanes],
  );
  const placeOf = (value: number) =>
    1 + ranked.filter((lane) => lane.value > value).length;
  const scoreMap = useMemo(
    () => Object.fromEntries((boardRows ?? []).map((row) => [row.id, row.elo])),
    [boardRows],
  );
  const leader = ranked[0];
  const leadersTied = leader ? ranked.filter(lane => lane.value === leader.value).length > 1 : false;
  const leaderValue = Math.max(leader?.value ?? 0, 0.0001);
  const myRankIndex = ranked.findIndex((lane) => lane.you);
  const aheadPeer = myRankIndex > 0 ? ranked[myRankIndex - 1] : null;
  const behindPeer =
    myRankIndex >= 0 && myRankIndex < ranked.length - 1
      ? ranked[myRankIndex + 1]
      : null;
  const activeSelectedId = chartSleepMode
    ? resolveImmersiveFocusId(sleepRanked, selected ?? externalAthleteFocus?.id)
    : resolveImmersiveFocusId(ranked, selected ?? externalAthleteFocus?.id);
  const standingsSelectedId = standingsOnly ? activeSelectedId : (backgroundMode ? activeSelectedId : tappedId || null);
  const focusedSleep = chartSleepMode
    ? sleepRanked.find((lane) => lane.id === activeSelectedId) ?? sleepRanked[0]
    : null;
  const focusedLane =
    ranked.find((lane) => lane.id === (backgroundMode ? activeSelectedId : (trackSelected || you?.id))) ??
    ranked.find((lane) => lane.you) ??
    ranked[0];
  const courseReplay = useMemo(() => {
    if (!timeline.index) return undefined;
    const focusId =
      activeSelectedId ??
      tappedId ??
      (timeline.frame?.rows.find((row) => row.you)?.id ??
        timeline.index.replay.athletes.find((athlete) => athlete.you)?.id ??
        "");
    const frame = competitionCourseReplayFrame(
      timeline.index,
      timeline.eventCursor,
      focusId,
      [],
      timeline.timeMs,
    );
    if (!timeline.frame) {
      return {
        focus: 0,
        passEffects: [],
        passLaterals: frame.passLaterals,
        historical: false,
      };
    }
    return { ...frame, passEffects: timeline.replayPassEffects ?? [], historical: true };
  }, [
    timeline.frame,
    timeline.index,
    timeline.eventCursor,
    timeline.timeMs,
    timeline.replayPassEffects,
    activeSelectedId,
    tappedId,
  ]);
  const resolvedTitle =
    sportTitle ??
    (presentationEvent === "sleep"
      ? "Recovery"
      : SPORTS.find((item) => item.id === presentationEvent)?.name ??
        `${model.sport.charAt(0).toUpperCase()}${model.sport.slice(1)}`);
  const strengthReferenceMax = Math.max(0, ...model.runners.filter(runner => !runner.mystery).map(runner => runner.km[2]));
  const headerSummary = buildImmersiveHeaderSummary({
    eventTitle: resolvedTitle,
    isReplay: Boolean(timeline.frame || timelineFraction != null),
    isQueued: Boolean(queueOverlay),
    selectedLane: chartSleepMode
      ? focusedSleep
        ? { id: focusedSleep.id, name: focusedSleep.name, you: focusedSleep.you, value: focusedSleep.nullableValue ?? Number.NaN }
        : null
      : focusedLane
        ? { id: focusedLane.id, name: focusedLane.name, you: focusedLane.you, value: focusedLane.value }
        : null,
    ranked: chartSleepMode ? sleepRanked : ranked,
    unit: chartSleepMode ? "pts" : unit,
  });
  const focusedRank = focusedLane ? placeOf(focusedLane.value) : 1;
  const focusedElo = focusedLane ? scoreMap[focusedLane.id] : undefined;
  const focusedDeltaToYou = focusedLane ? focusedLane.value - total : 0;
  const focusedDeltaToLeader =
    focusedLane && leader ? focusedLane.value - leader.value : 0;

  const chooseViewRef = useRef(chooseView); chooseViewRef.current = chooseView;
  useEffect(() => {
    if (!onOptionsChange) return;
    onOptionsChange(
      <FieldArenaChromeStack
        slots={{
          view: backgroundMode && strengthVenue ? (
            <button
              type="button"
              className="map-hud-control"
              aria-label={showingVenue ? "Show time series chart" : "Show 3D venue"}
              onClick={() => {
                void playCue("selection");
                if (viewDimension !== "graph") setViewDimension("graph");
                setMetricSurface((prev) => (prev === "venue" ? "graph" : "venue"));
              }}
              style={{
                minHeight: 38,
                padding: "0 14px",
                borderRadius: 999,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {showingVenue ? "Timeline" : "Stadium"}
            </button>
          ) : (
            <FieldViewSwitcher value={viewDimension} event={presentationEvent} includeHybrid4d={hybridAvailable} onChange={value => chooseViewRef.current(value)} />
          ),
          options: (viewDimension === "4d" || viewDimension === "2d") && !queueOverlay
            ? (
              <FieldOptionsMenu
                skipDeadspots={timeline.skipDeadspots}
                onToggleSkipDeadspots={toggleSkipDeadspots}
                minimapVisible={viewDimension === "4d" && course ? !minimapCollapsed : undefined}
                onToggleMinimap={viewDimension === "4d" && course ? toggleMinimap : undefined}
              />
            )
            : null,
        }}
      />,
    );
    return () => onOptionsChange(null);
  }, [onOptionsChange, viewDimension, presentationEvent, hybridAvailable, backgroundMode, strengthVenue, showingVenue, queueOverlay, timeline.skipDeadspots, toggleSkipDeadspots, course, minimapCollapsed, toggleMinimap]);

  if (!you) return <p className="fb-copy">Join a field to see your lanes.</p>;

  const broadcastHud = lanesImmersive ? (
    <div className={`focus-broadcast-hud${backgroundMode ? " compete-immersive-hud" : ""}${replayState && !queueOverlay && !backgroundMode ? " has-timeline" : ""}`} aria-label="Broadcast race controls">
      <div className="focus-broadcast-top">
        <button
          type="button"
          className={backgroundMode ? "focus-broadcast-back is-circle" : "focus-broadcast-back"}
          aria-label={backgroundMode ? "Back to events" : "Close full screen field"}
          onClick={() => persistent ? onExit?.() : setLanesImmersive(false)}
        >
          {backgroundMode ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          ) : "← Back"}
        </button>
        {backgroundMode ? (
          <div className="focus-broadcast-following-wrap">
            <div className="focus-broadcast-following-header" role="region" aria-label="Selected athlete summary">
              {focusedLane ? (
                <UserAvatar
                  src={focusedLane.avatarUrl}
                  name={focusedLane.name}
                  size={28}
                  highlight={!!headerSummary.isSelectedYou}
                />
              ) : null}
              <div className="focus-broadcast-following-identity">
                <strong className="focus-broadcast-following-title">
                  {focusedLane?.name ?? headerSummary.title}
                </strong>
                {queueOverlay ? (
                  <span className="focus-broadcast-following-sub">{headerSummary.subtitle}</span>
                ) : (
                  <span className="focus-broadcast-following-value">{headerSummary.valueText}</span>
                )}
              </div>
              {!queueOverlay ? (
                <>
                  <span className="focus-broadcast-following-divider" aria-hidden="true" />
                  <strong className="focus-broadcast-following-rank">{headerSummary.rankText}</strong>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
        {!backgroundMode && <button type="button" className="fb-btn-line" onClick={() => backgroundMode ? onDetails?.() : setLanesImmersive(false)}>Standings</button>}
        {!backgroundMode && <div className="focus-broadcast-title" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {resolvedTitle}{queueOverlay ? " · Upcoming wave" : ` · ${displayPlace} / ${runners.length}`}
        </div>}
        {!onOptionsChange && (
          <FieldViewSwitcher value={viewDimension} event={presentationEvent} includeHybrid4d={hybridAvailable} onChange={chooseView}
            onStandings={queueOverlay ? undefined : () => { if (backgroundMode) onDetails?.(); else { setLanesImmersive(false); setStandingsOpen(true); } }}
          />
        )}
      </div>

      {!backgroundMode && !queueOverlay && replayState && <div className="field-timeline-fullscreen"><FieldTimeline timeline={timeline} /></div>}
      {!queueOverlay && (!isCourseView || course) ? (
        backgroundMode ? (
          viewDimension !== "graph" ? (
            <div className="focus-broadcast-position-rail" aria-label={viewDimension === "4d" && course ? "Course map" : "Course position rail"}>
              {viewDimension === "4d" && course ? (
                <CourseMinimapHud
                  course={course}
                  lanes={fieldLanes}
                  unit={unit}
                  value={courseTarget?.value ?? focusedLane?.value ?? total}
                  selectedId={activeSelectedId}
                  finishRouteMetres={finishRouteMetres}
                  collapsed={minimapCollapsed}
                  onCollapsedChange={setMinimapCollapsed}
                  onChange={value => {
                    setCourseTarget(previous => ({ value, request: (previous?.request ?? 0) + 1 }));
                  }}
                />
              ) : (
                <CoursePositionRail
                  markers={positionRailMarkers}
                  selectedId={activeSelectedId}
                  value={isCourseView ? courseTarget?.value ?? focusedLane?.value ?? total : view.center}
                  maximum={positionRailMaximum}
                  unit={unit}
                  onChange={value => {
                    if (isCourseView) {
                      setCourseTarget(previous => ({ value, request: (previous?.request ?? 0) + 1 }));
                    } else {
                      cancelCenterTween();
                      setCenter(clampViewCenter(value, view.span));
                    }
                  }}
                />
              )}
            </div>
          ) : null
        ) : (
      <>
      <div className={`focus-broadcast-tower${intervalsCollapsed ? " is-collapsed" : ""}`} aria-label="Live standings">
        {intervalsCollapsed ? (
          <button type="button" className="focus-panel-toggle" aria-label="Expand live standings" aria-expanded={false} onClick={() => setIntervalsCollapsed(false)}><span className="focus-panel-grip" aria-hidden="true" /></button>
        ) : null}
        <div className="focus-panel-content" inert={intervalsCollapsed} aria-hidden={intervalsCollapsed}>
          <div className="focus-broadcast-tower-head">
            <span className="focus-broadcast-tower-kicker">Live standings</span>
            <button type="button" className="focus-broadcast-tower-dismiss" aria-label="Collapse live standings" onClick={() => setIntervalsCollapsed(true)}>×</button>
          </div>
          {coursePositionLeaders(ranked).map((peer) => {
            const delta = peer.value - leaderValue;
            const isSelected = tappedId === peer.id;
            const leads = placeOf(peer.value) === 1;
            return (
              <button
                key={peer.id}
                type="button"
                className={
                  isSelected
                    ? "focus-broadcast-tower-row is-selected"
                    : leads
                      ? "focus-broadcast-tower-row is-leader"
                      : "focus-broadcast-tower-row"
                }
                onClick={() => {
                  void playCue("selection");
                  toggleSelect(peer.id);
                }}
              >
                <span className="focus-broadcast-tower-rank">{placeOf(peer.value)}</span>
                <span className="focus-broadcast-tower-name">
                  {peer.name.split(" ")[0]}
                </span>
                <span className="focus-broadcast-tower-val">
                  {leads ? "Leader" : delta.toFixed(1)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="focus-broadcast-rail" aria-label="Quick jump rivals">

        {aheadPeer ? (
          <button
            type="button"
            className="focus-broadcast-rail-btn"
            onClick={() => {
              void playCue("selection");
              toggleSelect(aheadPeer.id);
            }}
          >
            ↑ Ahead
          </button>
        ) : null}
        {you ? <button
          type="button"
          className="focus-broadcast-rail-btn is-you"
          onClick={() => {
            void playCue("selection");
            toggleSelect(you.id);
          }}
        >
          {you.initials && you.initials.toUpperCase() !== "YOU" && you.initials.length >= 2 ? you.initials.toUpperCase() : initialsFromName(you.name)}
        </button> : null}
        {behindPeer ? (
          <button
            type="button"
            className="focus-broadcast-rail-btn"
            onClick={() => {
              void playCue("selection");
              toggleSelect(behindPeer.id);
            }}
          >
            ↓ Behind
          </button>
        ) : null}
      </div>

      {focusedLane && !backgroundMode ? (
        <div
          className={`focus-broadcast-spotlight${spotlightCollapsed ? " is-collapsed" : ""}`}
          aria-label="Focused athlete spotlight"
        >
          <button type="button" className="focus-panel-toggle" aria-label={spotlightCollapsed ? "Expand athlete panel" : "Collapse athlete panel"} aria-expanded={!spotlightCollapsed} onClick={() => setSpotlightCollapsed(value => !value)}><span className="focus-panel-grip" aria-hidden="true" /></button>
          <div className="focus-panel-content" inert={spotlightCollapsed} aria-hidden={spotlightCollapsed}>
            <div className="focus-broadcast-spotlight-head">
              <div className="focus-broadcast-spotlight-meta">
                <span className="focus-broadcast-spotlight-kicker">
                  {ordinalPlace(focusedRank).toUpperCase()} PLACE
                  {focusedElo ? ` · ${focusedElo} ELO` : ""}
                </span>
                <strong className="focus-broadcast-spotlight-name">
                  {focusedLane.name}
                </strong>
              </div>
              <div className="focus-broadcast-spotlight-stat">
                <strong>
                  {focusedLane.value.toFixed(1)} {unit}
                </strong>
                <span>
                  {focusedLane.you
                    ? focusedRank === 1
                      ? "Leading the field"
                      : `${Math.abs(focusedDeltaToLeader).toFixed(1)} ${unit} to 1st`
                    : `${focusedDeltaToYou > 0 ? "+" : ""}${focusedDeltaToYou.toFixed(1)} ${unit} vs you`}
                </span>
              </div>
            </div>

            <div
              className="focus-broadcast-chips"
              role="group"
              aria-label="Field athletes"
            >
              {ranked.map((peer) => {
                const activeChip = focusedLane.id === peer.id;
                return (
                  <button
                    key={peer.id}
                    type="button"
                    className={
                      activeChip
                        ? "focus-broadcast-chip is-active"
                        : placeOf(peer.value) === 1
                          ? "focus-broadcast-chip is-leader"
                          : "focus-broadcast-chip"
                    }
                    onClick={() => {
                      void playCue("selection");
                      toggleSelect(peer.id);
                    }}
                  >
                    <span>#{placeOf(peer.value)}</span>
                    <b>{peer.name.split(" ")[0]}</b>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
      <div className="focus-broadcast-overview" aria-label="Race overview" hidden={backgroundMode}>
        <FieldOverview lanes={fieldLanes} view={isCourseView ? { ...view, center: courseTarget?.value ?? focusedLane?.value ?? total } : view}
          unit={unit} positionOnly={isCourseView}
          onNavigate={value => {
            if (isCourseView) setCourseTarget(previous => ({ value, request: (previous?.request ?? 0) + 1 }));
            else { cancelCenterTween(); setCenter(clampViewCenter(value, view.span)); }
          }} />
      </div>
    </>
        )
      ) : null}
    </div>
  ) : null;

  return (
    <section
      className="focus-arena-stage"
      style={{ position: "relative" }}
      hidden={!persistent && !tabActive}
      aria-hidden={!persistent && !tabActive}
    >
      <Sheet open={Boolean(profileLane)} title={profileLane?.name ?? "Athlete"} body="" onClose={() => setProfileLane(null)}>{profileLane ? <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "16px 0" }}><RankAvatar rank={rankSymbolForScore(scoreMap[profileLane.id])} src={profileLane.avatarUrl} name={profileLane.name} size={112} /><p>{profileLane.value.toFixed(2)} {unit} this event</p><p>{scoreMap[profileLane.id] ?? "—"} effort score</p></div> : null}</Sheet>
      {!standingsOnly && !lanesImmersive ? <div style={{ position: "absolute", left: 12, top: 12, zIndex: 10 }}>
        <FieldViewSwitcher value={viewDimension} event={presentationEvent} includeHybrid4d={hybridAvailable} onChange={chooseView}
          standings={standingsOpen} onStandings={queueOverlay ? undefined : () => { cancelCenterTween(); setStandingsOpen(true); }} />
      </div> : null}
      {!standingsOnly && <div style={{ display: standingsOpen ? "none" : "flow-root" }}>
        <ExpandingField
          persistent={persistent}
          open={lanesImmersive && tabActive && presentationVisible}
          tabActive={tabActive}
          onClose={() => { if (backgroundMode) onExit?.(); else setLanesImmersive(false); }}
          hud={presentationVisible ? broadcastHud : undefined}
        >
          {showingVenue && (persistent || tabActive) ? (
            <div style={{ position: "relative", height: persistent || lanesImmersive ? "100%" : 460 }}>
              <StrengthStadium
                lanes={fieldLanes}
                referenceMax={strengthReferenceMax}
                roundSeed={`strength:${model.periodStart}`}
                selectedId={activeSelectedId}
                onSelect={toggleSelect}
                onUnavailable={() => setMetricSurface("graph")}
                controlsBottom={lanesImmersive && backgroundMode ? 140 : 16}
              />
            </div>
          ) : viewDimension === "graph" && (persistent || tabActive) ? (
            <CompeteTimeSeriesChart
              state={replayState}
              sport={chartSleepMode ? undefined : model.sport}
              mode={chartSleepMode ? "sleep" : "sport"}
              track={model.track}
              selectedId={tappedId}
              onSelectAthlete={toggleSelect}
              reserveTopControls={!lanesImmersive}
              immersive={backgroundMode && lanesImmersive}
              timelineFraction={timelineFraction}
              onTimelineChange={onTimelineChange}
            />
          ) : null}
          {isCourseView && (persistent || tabActive) ? <div className="focus-geographic-host" style={{ position: "relative", height: persistent || lanesImmersive ? "100%" : 460 }}>
            <GeographicCourse stylizedHybrid={viewDimension === "5d"} cardSessionKey={lanesImmersive} initialFlat={courseFlat} onFlatChange={setCourseFlat} lanes={fieldLanes} unit={unit} selectedId={lanesImmersive ? (backgroundMode ? activeSelectedId ?? "" : tappedId) : ""} focusRequest={lanesImmersive ? focusRequest : 0} onSelect={toggleSelect} course={course} error={courseError} onRetry={retryCourse} distanceTarget={lanesImmersive ? courseTarget : null} finishRouteMetres={finishRouteMetres} goalLabel={personalGoalFormatted ? `Goal · ${personalGoalFormatted}` : null} goalReached={personalGoalReached} lightPresetOverride={replayLightPreset} skipDeadspots={timeline.skipDeadspots} onToggleSkipDeadspots={toggleSkipDeadspots} onResumeFollow={() => setCourseTarget(null)} replay={courseReplay} controlsBottom={lanesImmersive ? (backgroundMode ? 0 : spotlightCollapsed ? 136 : 236) + (replayState && !backgroundMode ? 128 : 0) : 8} />
            {lanesImmersive && backgroundMode && replayState && timeline.passChip ? (
              <CompeteReplayPassChip
                sportLabel={`${sportById(model.sport).name} · Replay`}
                headline={timeline.passChip.headline}
                tone={timeline.passChip.tone}
                overtakeLabel={timeline.passChip.overtakeLabel}
              />
            ) : null}
            {!lanesImmersive ? <button type="button" className="focus-portal-pill is-accent" style={{ position: "absolute", top: 12, right: 12 }} aria-label="Expand 3D course to full screen" onClick={() => setLanesImmersive(true)}>Full Arena ⤢</button> : null}
          </div> : null}
          {viewDimension === "2d" ? (
          <div>
            <div className="focus-track-frame focus-portal-frame">
              {!lanesImmersive ? (
                <div className="focus-portal-actions">
                  <button
                    type="button"
                    className="focus-portal-pill is-accent"
                    aria-label="Expand 2D map to full screen"
                    onClick={() => {
                      void playCue("light");
                      setLanesImmersive(true);
                    }}
                  >
                    Full Arena ⤢
                  </button>
                </div>
              ) : null}

              <ArenaLanes
                clampView={!timeline.frame}
                playback={Boolean(timeline.frame)}
                appearance={appearance}
                presentation="lanes"
                scores={scoreMap}
                immersive={lanesImmersive}
                lanes={sceneLanes}
                view={view}
                unit={unit}
                focusRequest={focusRequest}
                onGestureStart={cancelCenterTween}
                onViewChange={next => { cancelCenterTween(); setSpan(next.span); setCenter(clampViewCenter(next.center, next.span)); }}
                selected={tappedId}
                onSelect={toggleSelect}
                onBackgroundTap={() => {
                  void playCue("light");
                  setLanesImmersive(true);
                }}
                onPan={(v) => {
                  cancelCenterTween();
                  setSpan(view.span);
                  setCenter(clampViewCenter(v, view.span));
                }}
              />

              {!lanesImmersive ? <div className="focus-portal-zoom-pill">
                <button
                  type="button"
                  aria-label="Zoom out"
                  disabled={view.span >= zoomLimits.max}
                  onClick={() => {
                    cancelCenterTween();
                    setSpan(Math.min(zoomLimits.max, view.span * 1.5));
                  }}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="Zoom in"
                  disabled={view.span <= zoomLimits.min}
                  onClick={() => {
                    cancelCenterTween();
                    setSpan(Math.max(zoomLimits.min, view.span / 1.5));
                  }}
                >
                  ＋
                </button>
              </div> : null}
            </div>
          </div>
          ) : null}
          {queueOverlay}
        </ExpandingField>
      </div>}

      {!standingsOnly && !lanesImmersive && !queueOverlay && replayState && <FieldTimeline timeline={timeline} />}
      <div className="focus-standings-collapsible" hidden={!standingsOpen} style={{ paddingTop: standingsOnly ? 0 : 64 }}>
        {standingsOpen ? (
          <div className="focus-standings-body">
            {leader && !standingsOnly ? (
              <button
                type="button"
                className="focus-leader-stage"
                onClick={() => toggleSelect(leader.id)}
              >
                <div className="focus-leader-stage-top">
                  <span className="focus-leader-crown">
                    {leadersTied ? "TIED FOR 1ST · FIELD LEADER" : "1ST PLACE · FIELD LEADER"}
                  </span>
                  <span className="focus-leader-elo">
                    {scoreMap[leader.id] ?? "—"} ELO
                  </span>
                </div>
                <div className="focus-leader-stage-main">
                  <RankAvatar
                    rank={rankSymbolForScore(scoreMap[leader.id])}
                    src={leader.avatarUrl}
                    name={leader.name}
                    size={64}
                    fallback={
                      <svg
                        width="32"
                        height="42"
                        viewBox="-40 -50 80 100"
                        aria-hidden="true"
                      >
                        <PolishedRacer
                          x={0}
                          y={0}
                          you={Boolean(leader.you)}
                          gold
                          showWake={false}
                        />
                      </svg>
                    }
                  />
                  <div className="focus-leader-stage-copy">
                    <strong>
                      {leader.name}
                    </strong>
                    <span>
                      {leadersTied
                        ? "Tied for the lead"
                        : leader.you
                        ? "You hold the crown this week"
                        : `${(leader.value - total).toFixed(1)} ${unit} ahead of you`}
                    </span>
                  </div>
                  <strong className="focus-leader-stage-val">
                    {leader.value.toFixed(1)} {unit}
                  </strong>
                </div>
              </button>
            ) : null}

            {!standingsOnly ? <p className="fb-note">Places use exact {arenaStandingsQuantityLabel(unit)} totals; displayed values are rounded.</p> : null}
            <StandingsList
              ranked={ranked}
              unit={unit}
              scores={scoreMap}
              selectedId={standingsSelectedId}
              weeklyGoal={
                !chartSleepMode && personalGoalFormatted && personalGoalDisplayValue > 0
                  ? {
                      value: personalGoalDisplayValue,
                      label: `Weekly goal · ${personalGoalFormatted}`,
                      reached: personalGoalReached,
                    }
                  : null
              }
              onSelectAthlete={(lane) =>
                onFocusAthlete ? onFocusAthlete(lane.id) : toggleSelect(lane.id)
              }
              onOpenProfile={(lane) => setProfileLane(lane)}
              footer={
                ghost ? (
                  <div className="club-past-self">
                    <span>Past you · unranked</span>
                    <strong>
                      {valueAt(ghost, time).toFixed(1)} {unit}
                    </strong>
                  </div>
                ) : null
              }
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
