import { useExperiments } from "../lib/use-experiments";
import { useCourseFollow } from "../ui/use-course-follow";
import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { useCompetitionTimeline } from "./competition-timeline-context";
import { CoursePositionRail } from "../ui/course-position-rail";
import { CourseMinimapHud } from "../ui/course-minimap-hud";
import { MaterialBack } from "../ui/material-back";
import { UserAvatar } from "../ui/user-avatar";
import { useFocusStyles } from "../ui/focus";
import { useThemeColors } from "../theme";
import { AthleteProfileSheet, type AthleteProfileSelection } from "./athlete-profile-sheet";
import { QueuedField } from "./queued-field";
import { FieldViewSwitcher } from "../ui/field-view-switcher";
import { FieldArenaChromeStack } from "../ui/field-arena-chrome-stack";
import type { FieldMapChromeSlot } from "@fitness-battle/shared";
import { FieldGroundSwitcher } from "../ui/field-ground-switcher";
import { CompeteTimeSeriesChart } from "../ui/compete-time-series-chart";
import { Arena3D } from "../ui/arena-3d";
import { GeographicCourse } from "./geographic-course";
import { useCompetitionCourse } from "./use-competition-course";
import { useFieldTimeline } from "./use-field-timeline";
import { useSetReplayFocusAthleteId } from "./replay-focus-context";
import { FieldTimeline } from "./field-timeline";
import { CompeteReplayPassChip } from "./compete-replay-pass-chip";
import { StandingsList } from "./standings-list";
import { textStyle } from "../ui/section";
import { useFieldFlight } from "../ui/use-field-flight";
import { FieldOverlayView } from "../ui/field-overlay-motion";
import { GraphOptions } from "../ui/course-options";
import {
  SPORTS,
  accountTimeZone,
  mapboxLightPresetForDate,
  buildImmersiveHeaderSummary,
  buildSleepTimeSeriesModel,
  buildSleepVenueRanked,
  buildSleepView,
  resolveImmersiveFocusId,
  competitionQueue,
  createFieldOverlayHold,
  arenaFieldHigh,
  clampCourseCenter,
  competeNow,
  competePeriodWindow,
  competitionCourseWindow,
  defaultCompeteFieldView,
  evaluateCompeteTimeSeriesModel,
  prepareCompeteTimeSeriesBase,
  fieldDefaultSpan,
  athleteLatestReplayContribution,
  competitionCourseReplayFrame,
  competitionReplayExtent,
  buildArenaModel,
  initialsFromName,
  isGeographicCompete,
  normalizeCompeteFieldView,
  usesGeographicCourseMap,
  arenaValueDecimals,
  formatArenaVolume,
  shellTabFromPath,
  weeklyBoard,
  weeklyFieldFinishEntryElos,
  weeklyFieldFinishRouteMetres,
  resolveWeeklyGoal,
  formatWeeklyGoalValue,
  weeklyGoalDisplayValue,
  weeklyGoalRouteMetres,
  sportById,
  type CompeteArenaEvent,
  type CompeteTimeSeriesView,
  type CourseDistanceTarget,
  type FieldViewDimension,
  type ArenaSceneLane,
  type ScoreTrack,
  type SportId,
} from "@fitness-battle/shared";
import { usePathname } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Modal, Pressable, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconButton } from "../ui/icon-button";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useCompeteStore } from "../lib/compete-store";
import { playCue } from "../lib/haptics";


import { LaneTrack, type LaneAnchor } from "../ui/lane-track";
import { FieldOverview, useFieldAppearance } from "../ui/field-course";
import { useReducedMotion } from "../ui/use-reduced-motion";

const rememberedFieldViews = new Map<string, FieldViewDimension>();
export function forgetFieldViews() { rememberedFieldViews.clear(); }

export function CompetitionField({
  sport,
  track,
  persistent = false,
  backgroundMode = false,
  standingsOnly = false,
  onExit,
  onDetails,
  presentationActive,
  periodOverride,
  focusedOverride,
  externalAthleteFocus,
  externalProfileRequest,
  onAthleteSelected,
  standingsSelectedId,
  onFocusAthlete,
  externalCourseTarget,
  onOptionsChange,
  competeEvent,
  chartView,
  onChartViewChange,
  timelineFraction,
  onTimelineChange,
}: {
  sport: SportId;
  track: ScoreTrack;
  competeEvent?: CompeteArenaEvent;
  persistent?: boolean;
  backgroundMode?: boolean;
  standingsOnly?: boolean;
  onExit?: () => void;
  onDetails?: () => void;
  presentationActive?: boolean;
  periodOverride?: { startsAt: Date; endsAt: Date };
  focusedOverride?: boolean;
  onOptionsChange?: (options: ReactNode | null) => void;
  onAthleteSelected?: (id: string | null) => void;
  standingsSelectedId?: string | null;
  externalAthleteFocus?: { id: string; request: number } | null;
  externalProfileRequest?: { id: string; request: number } | null;
  onFocusAthlete?: (id: string) => void;
  externalCourseTarget?: CourseDistanceTarget | null;
  chartView?: CompeteTimeSeriesView;
  onChartViewChange?: (view: CompeteTimeSeriesView) => void;
  timelineFraction?: number | null;
  onTimelineChange?: (value: number | null) => void;
}) {
const hud = useMapHud();

const c=useThemeColors();
const f=useFocusStyles();

  const presentationEvent: CompeteArenaEvent = competeEvent ?? sport;
  const geographic = isGeographicCompete(presentationEvent);
  const chartSleepMode = presentationEvent === "sleep";

  const { state, accountKey, debugActive, dispatch } = useCompeteStore();
  const { blocks } = useAthleteBlocks();
  const hiddenIds = useMemo(() => blocks.map(block => block.id), [blocks]);
  const now = useMemo(() => (state ? competeNow(state) : new Date()), [state]);
  const queue = !periodOverride && state ? competitionQueue(state, sport, now) : null;
  const queued = Boolean(queue && (queue.queued || queue.awaitingField));
  const queueOverlay = queued && state && !backgroundMode ? <QueuedField overlay state={state} event={sport} now={now} onCancel={() => dispatch({ type: "opt-out", sport })} /> : null;
  const pathname = usePathname();
  const [appearance, setAppearance] = useFieldAppearance(accountKey, sport);
  const isFocused = focusedOverride ?? ((presentationActive ?? true) && shellTabFromPath(pathname)?.id === "arena");
  const viewSessionKey = `${accountKey}:${presentationEvent}`;
  const { mapbox3dAvatars: hybridAvailable } = useExperiments();
  const [sceneDimension, setSceneDimension] = useState<FieldViewDimension>(() =>
    normalizeCompeteFieldView(presentationEvent, (persistent ? rememberedFieldViews.get(viewSessionKey) : undefined) ?? defaultCompeteFieldView(presentationEvent), hybridAvailable));
  const showingCourseMap = usesGeographicCourseMap(presentationEvent, sceneDimension);
  const showingHybrid4d = sceneDimension === "5d" && hybridAvailable;
  const [metricSurface, setMetricSurface] = useState<"venue" | "graph">("venue");
  const [courseTarget, setCourseTarget] = useState<CourseDistanceTarget | null>(null);

  useEffect(() => {
    setSceneDimension(normalizeCompeteFieldView(presentationEvent, (persistent ? rememberedFieldViews.get(viewSessionKey) : undefined) ?? defaultCompeteFieldView(presentationEvent), hybridAvailable));
    setMetricSurface("venue");
  }, [presentationEvent, sport, track, accountKey, viewSessionKey]);

  useEffect(() => {
    setSceneDimension(prev => normalizeCompeteFieldView(presentationEvent, prev, hybridAvailable));
  }, [presentationEvent, hybridAvailable]);

  const strengthVenue = presentationEvent === "strength";
  const showingVenue = backgroundMode && strengthVenue && sceneDimension === "graph" && metricSurface === "venue";

  const chooseView = (value: FieldViewDimension) => {
    flight.cancel();
    const next = normalizeCompeteFieldView(presentationEvent, value, hybridAvailable);
    if (persistent) rememberedFieldViews.set(viewSessionKey, next);
    if (next === "graph" && backgroundMode && !geographic) setMetricSurface("graph");
    setSceneDimension(next);
  };
  const chooseViewRef = useRef(chooseView); chooseViewRef.current = chooseView;
  const [overlaysHidden, setOverlaysHidden] = useState(false);
  const mapChromeRef = useRef<Partial<Record<FieldMapChromeSlot, ReactNode>>>({});
  const [courseFlat, setCourseFlat] = useState(false);
  const [minimapCollapsed, setMinimapCollapsed] = useState(false);
  const toggleMinimap = useCallback(() => setMinimapCollapsed(previous => !previous), []);
  const [expanded, setExpanded] = useState(persistent);
  const hold = useRef<ReturnType<typeof createFieldOverlayHold> | null>(null);
  if (!hold.current) hold.current = createFieldOverlayHold(setOverlaysHidden);
  useEffect(() => {
    if (backgroundMode) hold.current?.reset();
  }, [backgroundMode]);
  useEffect(() => {
    hold.current?.reset();
    if (!expanded || !isFocused) return;
    const subscription = AppState.addEventListener("change", status => {
      if (status !== "active") hold.current?.reset();
    });
    return () => { subscription.remove(); hold.current?.reset(); };
  }, [expanded, isFocused, sceneDimension]);
  const dimensions = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const safeTop = Math.max(insets.top, 56);
  const safeBottom = Math.max(insets.bottom, 28);
  const inlineHeight = sceneDimension === "2d"
    ? Math.max(300, Math.min(420, dimensions.height * .46))
    : Math.max(360, Math.min(480, dimensions.height * .56));
  const sceneHeight = Math.round(expanded
    ? Math.max(460, dimensions.height)
    : inlineHeight);
  const laneAnchor = useRef<LaneAnchor | null>(null);
  const expandField = () => { if (!expanded) { void playCue("light"); setExpanded(true); } };
  const [center, setCenter] = useState<number | null>(null);
  useEffect(() => { if (externalCourseTarget) { setCourseTarget(externalCourseTarget); setCenter(externalCourseTarget.value); } }, [externalCourseTarget]);
  const [span, setSpan] = useState<number | null>(null);
  const ghost = true;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const setReplayFocusAthleteId = useSetReplayFocusAthleteId();
  useEffect(() => {
    if (!standingsOnly) setReplayFocusAthleteId(selectedId);
  }, [standingsOnly, selectedId, setReplayFocusAthleteId]);
  useEffect(() => { onAthleteSelected?.(selectedId); }, [onAthleteSelected, selectedId]);
  const [profileAthlete, setProfileAthlete] = useState<AthleteProfileSelection | null>(null);
  useEffect(() => { if (selectedId && hiddenIds.includes(selectedId)) setSelectedId(null); }, [hiddenIds, selectedId]);
  const { following, setFollowing, focusRequest, focus, toggleFollow } = useCourseFollow();

  const reduceMotion = useReducedMotion();

  const liveArena = useMemo(
    () => (state ? buildArenaModel(state, undefined, track, sport) : null),
    [state, track, sport],
  );
  const period = periodOverride ?? (state ? competePeriodWindow(state, competeNow(state), sport) : null);
  const coursePeriod = periodOverride ?? (state ? competitionCourseWindow(state, competeNow(state), sport) : null);
  const { course, error: courseError, retry: retryCourse } = useCompetitionCourse(sport, coursePeriod?.startsAt.toISOString() ?? "", coursePeriod?.endsAt.toISOString() ?? "", debugActive, !standingsOnly && showingCourseMap && (persistent || isFocused));
  useEffect(() => setCourseTarget(null), [accountKey, sport, period?.startsAt.getTime(), liveArena?.unit]);
  const sharedTimeline = useCompetitionTimeline();
  const localTimeline = useFieldTimeline(!backgroundMode && !standingsOnly ? state ?? undefined : undefined, {
    sport, track, periodStart: period?.startsAt.toISOString() ?? "", periodEnd: period?.endsAt.toISOString() ?? "",
  }, !backgroundMode && !standingsOnly && !queued && isFocused && Boolean(period));
  const timeline = sharedTimeline ?? localTimeline;
  const toggleSkipDeadspots = useCallback(
    () => timeline.setSkipDeadspots(previous => !previous),
    [timeline.setSkipDeadspots],
  );
  const replayLightPreset =
    !standingsOnly && showingCourseMap && timeline.frame && Number.isFinite(timeline.timeMs)
      ? mapboxLightPresetForDate(new Date(timeline.timeMs), state ? accountTimeZone(state) : undefined)
      : undefined;
  const publishArenaOptions = useCallback(() => {
    if (!onOptionsChange) return;
    onOptionsChange(
      <FieldArenaChromeStack
        hidden={overlaysHidden}
        slots={{
          view: backgroundMode && strengthVenue ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showingVenue ? "Show time series chart" : "Show 3D venue"}
              onPress={() => {
                void playCue("selection");
                if (sceneDimension !== "graph") setSceneDimension("graph");
                setMetricSurface((prev) => (prev === "venue" ? "graph" : "venue"));
              }}
              style={{
                minHeight: 38,
                paddingHorizontal: 12,
                borderRadius: 19,
                overflow: "hidden",
                backgroundColor: "transparent",
                justifyContent: "center",
                ...hud.chrome,
              }}
            >
              <MapHudBackdrop radius={19} />
              <Text style={{ ...textStyle("caption"), color: hud.ink }}>
                {showingVenue ? "Timeline" : "Stadium"}
              </Text>
            </Pressable>
          ) : (
            <FieldViewSwitcher value={sceneDimension} event={presentationEvent} includeHybrid4d={hybridAvailable} onChange={value => chooseViewRef.current(value)} />
          ),
          options: sceneDimension === "graph" && !showingVenue && onChartViewChange
            ? <GraphOptions eventView={(chartView ?? "event") === "event"} onToggleEventView={() => onChartViewChange((chartView ?? "event") === "event" ? "trajectory" : "event")} />
            : showingCourseMap ? mapChromeRef.current.options
              : null,
          ground: sceneDimension === "2d"
            ? (
              <FieldGroundSwitcher
                appearance={appearance}
                onChangeAppearance={setAppearance}
                skipDeadspots={timeline.skipDeadspots}
                onToggleSkipDeadspots={toggleSkipDeadspots}
              />
            )
            : null,
          follow: showingCourseMap ? mapChromeRef.current.follow : null,
        }}
      />,
    );
  }, [onOptionsChange, overlaysHidden, sceneDimension, showingCourseMap, hybridAvailable, presentationEvent, chartView, onChartViewChange, appearance, setAppearance, backgroundMode, geographic, showingVenue, strengthVenue, hud.chrome, hud.ink, timeline.skipDeadspots, toggleSkipDeadspots]);
  useEffect(() => {
    if (!onOptionsChange) return;
    publishArenaOptions();
    return () => onOptionsChange(null);
  }, [onOptionsChange, publishArenaOptions]);
  const handleMapChromeChange = useCallback(
    (slots: Partial<Record<FieldMapChromeSlot, ReactNode>> | null) => {
      mapChromeRef.current = slots ?? {};
      publishArenaOptions();
    },
    [publishArenaOptions],
  );
  const metricBase = useMemo(() => !geographic && !chartSleepMode && state
    ? prepareCompeteTimeSeriesBase(state, sport, track, now, { view: chartView }) : null,
    [state, sport, track, now, geographic, chartSleepMode, chartView]);
  const metricFrame = useMemo(() => metricBase && timelineFraction != null
    ? evaluateCompeteTimeSeriesModel(metricBase, { scrubFraction: timelineFraction }) : null,
    [metricBase, timelineFraction]);
  const arenaBase = useMemo(() => metricFrame && liveArena ? {
    ...liveArena, lanes: liveArena.lanes.map(lane => {
      const value = metricFrame.athletes.find(athlete => athlete.id === lane.id)?.valueAtCursor ?? lane.values[2];
      return { ...lane, values: [value, value, value] as [number, number, number] };
    }),
  } : !timeline.frame || !liveArena ? liveArena : {
    ...liveArena,
    lanes: timeline.frame.rows.map(row => ({
      ...row,
      initials: initialsFromName(row.name),
      ghost: false,
      mystery: false,
      values: [row.value, row.value, row.value] as [number, number, number],
    })),
  }, [liveArena, timeline.frame, metricFrame]);
  const arena = useMemo(() => {
    const replayIndex = timeline.index;
    if (!arenaBase || !replayIndex || !state) return arenaBase;
    const cursor = timeline.frame?.position ?? timeline.count;
    return {
      ...arenaBase,
      lanes: arenaBase.lanes.map((lane) => {
        const touch = athleteLatestReplayContribution(
          replayIndex,
          lane.id,
          cursor,
          state.units,
          timeline.frame ? timeline.timeMs : undefined,
        );
        return touch
          ? { ...lane, lastUpdated: touch.at, lastActivityVolume: touch.volume }
          : lane;
      }),
    };
  }, [arenaBase, timeline.index, timeline.frame, timeline.count, state?.units]);
  const defaultSpan = fieldDefaultSpan(arena?.unit ?? "km");
  const viewSpan = span ?? defaultSpan;
  useEffect(() => { if (!isFocused && !persistent) setExpanded(false); }, [isFocused, persistent]);
  const me = arena?.lanes.find((l) => l.you);
  const total = me?.values[2] ?? 0;

  const fieldLanes = useMemo<ArenaSceneLane[]>(
    () =>
      (arena?.lanes ?? [])
        .filter((l) => !l.ghost)
        .map((l) => ({
          id: l.id,
          name: l.name,
          avatarUrl: l.avatarUrl,
          initials: l.mystery ? "?" : initialsFromName(l.name),
          mystery: l.mystery,
          value: l.values[2],
          you: l.you,
          ghost: false,
          lastUpdated: "lastUpdated" in l ? l.lastUpdated : undefined,
          lastActivityVolume: "lastActivityVolume" in l ? l.lastActivityVolume : undefined,
        })),
    [arena?.lanes],
  );

  const visibleLanes = useMemo(() => fieldLanes.filter(lane => !hiddenIds.includes(lane.id)), [fieldLanes, hiddenIds]);
  const earnedDistance = visibleLanes.reduce((maximum, lane) => Math.max(maximum, lane.value), 0);
  const positionRailMarkers = useMemo(
    () => (timeline.frame
      ? timeline.frame.rows.map((row) => ({ id: row.id, value: row.value, you: row.you }))
      : visibleLanes.map((lane) => ({ id: lane.id, value: lane.value, you: lane.you }))),
    [timeline.frame, visibleLanes],
  );
  const positionRailMaximum = useMemo(() => {
    if (timeline.index && timeline.frame) return competitionReplayExtent(timeline.index);
    return Math.max(0.0001, earnedDistance);
  }, [timeline.index, timeline.frame, earnedDistance]);
  const personalWeeklyGoal = useMemo(
    () => (state ? resolveWeeklyGoal(state, sport, competeNow(state)) : null),
    [state, sport],
  );
  const personalGoalDisplayValue = useMemo(
    () => (personalWeeklyGoal && arena ? weeklyGoalDisplayValue(sport, personalWeeklyGoal.targetVolume, arena.unit) : 0),
    [personalWeeklyGoal, sport, arena],
  );
  const personalGoalFormatted = useMemo(
    () => (personalWeeklyGoal && state ? formatWeeklyGoalValue(sport, personalWeeklyGoal.targetVolume, state.units) : null),
    [personalWeeklyGoal, state, sport],
  );
  const personalGoalReached = personalGoalDisplayValue > 0 && total >= personalGoalDisplayValue - 1e-9;
  const finishRouteMetres = useMemo(() => {
    if (!course || !state || !geographic) return null;
    if (personalWeeklyGoal) {
      return weeklyGoalRouteMetres(personalWeeklyGoal.targetVolume, course.length);
    }
    const board = weeklyBoard(state, sport, track, competeNow(state));
    const elos = weeklyFieldFinishEntryElos(board, fieldLanes);
    return weeklyFieldFinishRouteMetres(sport, elos, course);
  }, [course, state, geographic, personalWeeklyGoal, sport, track, fieldLanes]);
  const railTop = Math.max(insets.top, 0) + 66;

  const replayFocusAthleteId = selectedId ?? timeline.index?.replay.athletes.find((athlete) => athlete.you)?.id ?? "";
  const courseReplay = useMemo(() => {
    if (!timeline.index) return undefined;
    const frame = competitionCourseReplayFrame(timeline.index, timeline.eventCursor, replayFocusAthleteId, hiddenIds, timeline.timeMs);
    if (!timeline.frame) {
      return {
        focus: 0,
        passEffects: [],
        passLaterals: frame.passLaterals,
        historical: false,
      };
    }
    return { ...frame, passEffects: timeline.replayPassEffects ?? [], historical: true };
  }, [timeline.frame, timeline.index, timeline.eventCursor, timeline.timeMs, timeline.replayPassEffects, replayFocusAthleteId, hiddenIds]);

  const view = {
    center: timeline.frame ? Math.min(earnedDistance, Math.max(0, center ?? total)) : clampCourseCenter(center ?? total, viewSpan, arenaFieldHigh(fieldLanes), arena?.unit ?? "km", appearance.ground),
    span: viewSpan,
  };
  const flight = useFieldFlight(view, next => { setCenter(next.center); setSpan(next.span); }, reduceMotion);
  const applyView = (next: typeof view) => { flight.cancel(); setCenter(next.center); setSpan(next.span); };
  const panTo = (value: number) => applyView({ ...view, center: value });
  const directZoom = (value: number) => applyView({ ...view, span: value });
  const zoomTo = (value: number) => flight.fly({ ...view, span: value });
  if (!state || !arena || !period) return null;
  const selectAthlete = (id: string) => {
    const lane = arena.lanes.find((item) => item.id === id);
    const inSleep = chartSleepMode && sleepRanked.some((item) => item.id === id);
    if ((!lane && !inSleep) || lane?.mystery || hiddenIds.includes(id)) return;
    void playCue("selection");
    setCourseTarget(null);
    setSelectedId(id);
    focus();
    if (lane && !showingCourseMap && sceneDimension !== "graph") flight.fly({ ...view, center: clampCourseCenter(lane.values[2], view.span, arenaFieldHigh(fieldLanes), arena.unit, appearance.ground) });
  };

  const ranked = arena.lanes
    .filter((lane) => !lane.ghost)
    .sort((a, b) => b.values[2] - a.values[2]);
  const place = (value: number) =>
    1 + ranked.filter((lane) => lane.values[2] > value).length;
  const scores = weeklyBoard(state, sport, track);
  const volumeDecimals = arenaValueDecimals(arena.unit);
  const openProfile = (lane: (typeof ranked)[number]) => {
    const row = scores.find((entry) => entry.id === lane.id);
    setProfileAthlete({
      id: lane.id, name: lane.name, avatarUrl: lane.avatarUrl, you: lane.you,
      score: row?.elo,
      contextLabel: "This week",
      contextValue: row
        ? formatArenaVolume(sport, row, state.units)
        : `${lane.values[2].toFixed(volumeDecimals)} ${arena.unit}`,
      contextDetail: `Place ${place(lane.values[2])} · ${sport}`,
    });
  };
  const sleepRating = state?.healthRatings.find((item) => item.metric === "sleep");
  const sleepView = useMemo(
    () =>
      chartSleepMode && state && sleepRating
        ? buildSleepView({
            name: state.name,
            nights: state.sleepNights,
            rating: sleepRating,
            results: state.healthResults,
            now,
          })
        : null,
    [chartSleepMode, state, sleepRating, now],
  );
  const sleepFrame = useMemo(
    () =>
      chartSleepMode && state && timelineFraction != null
        ? buildSleepTimeSeriesModel(state, now, { scrubFraction: timelineFraction })
        : null,
    [chartSleepMode, state, timelineFraction, now],
  );
  const sleepRanked = useMemo(
    () => buildSleepVenueRanked(sleepView, sleepFrame, timelineFraction, initialsFromName),
    [sleepView, sleepFrame, timelineFraction],
  );
  const appliedAthleteFocus = useRef<typeof externalAthleteFocus>(null);
  useEffect(() => {
    if (!externalAthleteFocus || hiddenIds.includes(externalAthleteFocus.id)) return;
    if (appliedAthleteFocus.current?.id === externalAthleteFocus.id &&
        appliedAthleteFocus.current.request === externalAthleteFocus.request) return;
    const lane = chartSleepMode
      ? sleepRanked.find(item => item.id === externalAthleteFocus.id)
      : arena?.lanes.find(item => item.id === externalAthleteFocus.id && !item.mystery);
    if (!lane) return;
    appliedAthleteFocus.current = externalAthleteFocus;
    setSelectedId(lane.id);
    if (!chartSleepMode && "values" in lane) {
      setCenter(lane.values[2]);
    }
    setCourseTarget(null);
    focus();
  }, [externalAthleteFocus, hiddenIds, arena, chartSleepMode, sleepRanked]);

  const appliedProfileRequest = useRef<typeof externalProfileRequest>(null);
  useEffect(() => {
    if (!externalProfileRequest || hiddenIds.includes(externalProfileRequest.id)) return;
    if (appliedProfileRequest.current?.id === externalProfileRequest.id &&
        appliedProfileRequest.current.request === externalProfileRequest.request) return;
    const lane = arena?.lanes.find(item => item.id === externalProfileRequest.id && !item.mystery);
    if (!lane) return;
    appliedProfileRequest.current = externalProfileRequest;
    openProfile(lane);
  }, [externalProfileRequest, hiddenIds, arena]);
  const activeSelectedId = chartSleepMode
    ? resolveImmersiveFocusId(
        sleepRanked.filter((row) => !hiddenIds.includes(row.id)),
        selectedId,
      )
    : resolveImmersiveFocusId(
        ranked
          .filter((lane) => !hiddenIds.includes(lane.id))
          .map((lane) => ({
            id: lane.id,
            value: lane.values[2],
            you: lane.you,
            ghost: lane.ghost,
            mystery: lane.mystery,
          })),
        selectedId,
      );
  const focusedSleep = chartSleepMode ? sleepRanked.find((row) => row.id === activeSelectedId) ?? sleepRanked[0] : null;
  const focusedLane =
    ranked.find((lane) => lane.id === activeSelectedId) ??
    me ??
    ranked[0];
  const eventTitle =
    presentationEvent === "sleep"
      ? "Recovery"
      : SPORTS.find((item) => item.id === presentationEvent)?.name ??
        `${sport.charAt(0).toUpperCase()}${sport.slice(1)}`;
  const strengthReferenceMax = Math.max(0, ...(liveArena?.lanes ?? [])
    .filter(lane => !lane.ghost && !lane.mystery && !hiddenIds.includes(lane.id))
    .map(lane => lane.values[2]));
  // The bridge accepts a bounded roster. Larger fields retain the timeline.
  const canEmbedStadium = visibleLanes.length > 0 && visibleLanes.length <= 32;
  const headerSummary = buildImmersiveHeaderSummary({
    eventTitle,
    isReplay: chartSleepMode ? timelineFraction != null : Boolean(timeline.frame || timelineFraction != null),
    isQueued: queued,
    selectedLane: chartSleepMode
      ? focusedSleep
        ? { id: focusedSleep.id, name: focusedSleep.name, you: focusedSleep.you, value: focusedSleep.nullableValue ?? Number.NaN }
        : null
      : focusedLane
        ? { id: focusedLane.id, name: focusedLane.name, you: focusedLane.you, value: focusedLane.values[2] }
        : null,
    ranked: chartSleepMode
      ? sleepRanked.map((row) => ({ id: row.id, value: row.value }))
      : ranked.map((lane) => ({ id: lane.id, value: lane.values[2] })),
    unit: chartSleepMode ? "pts" : arena.unit,
  });
  const fieldContent = (
    <View
      onTouchStart={event => {
        if (!expanded) return;
        const { pageX, pageY, touches } = event.nativeEvent;
        hold.current?.start(pageX, pageY, touches.length);
      }}
      onTouchMove={event => {
        const { pageX, pageY, touches } = event.nativeEvent;
        hold.current?.move(pageX, pageY, touches.length);
      }}
      onTouchEnd={() => hold.current?.end()}
      onTouchCancel={() => hold.current?.end()}
    >
      {showingVenue && canEmbedStadium ? (
        <View style={{ height: sceneHeight }}>
          <Arena3D
            model={{
              type: "arena-view",
              lanes: visibleLanes,
              view: { center: 0, span: viewSpan },
              unit: "hrs",
              selected: activeSelectedId ?? "",
              strength: { roundSeed: `strength:${period.startsAt.toISOString()}`, referenceMax: strengthReferenceMax, controlsBottom: safeBottom + 144 },
            }}
            onSelect={selectAthlete}
            onPan={() => {}}
            onUnavailable={() => setMetricSurface("graph")}
          />
        </View>
      ) : sceneDimension === "graph" ? (
        <CompeteTimeSeriesChart
          state={state}
          sport={chartSleepMode ? undefined : sport}
          mode={chartSleepMode ? "sleep" : "sport"}
          track={track}
          selectedId={selectedId}
          onSelectAthlete={(id) => {
            if (!hold.current?.suppressSelection()) selectAthlete(id);
          }}
          hiddenIds={hiddenIds}
          reserveTopControls={!expanded && !backgroundMode}
          immersive={backgroundMode && expanded}
          topInset={insets.top}
          bottomInset={insets.bottom}
          view={chartView}
          onViewChange={onChartViewChange}
          timelineFraction={timelineFraction}
          onTimelineChange={onTimelineChange}
        />
      ) : null}
      {showingCourseMap ? <View style={{ height: sceneHeight }}>
        <View pointerEvents={expanded ? "auto" : "none"} style={{ flex: 1 }}>
          <GeographicCourse stylizedHybrid={showingHybrid4d} setPlaybackBlocked={timeline.setPlaybackBlocked} presentationActive={isFocused} trackBootLoading={!backgroundMode || isFocused} cardSessionKey={expanded} initialFlat={courseFlat} onFlatChange={setCourseFlat} onFollowChange={setFollowing} mapFollowing={following} followAthleteName={focusedLane?.name ?? me?.name ?? "your athlete"} onFollowChipPress={expanded && !queued ? () => toggleFollow(() => setCourseTarget(null)) : undefined} hiddenIds={hiddenIds} lanes={fieldLanes} unit={arena.unit} selectedId={expanded ? (selectedId ?? "") : ""} focusRequest={expanded ? focusRequest : 0} onSelect={id => { if (!hold.current?.suppressSelection()) selectAthlete(id); }} course={course} error={courseError} onRetry={retryCourse} distanceTarget={courseTarget} finishRouteMetres={finishRouteMetres} goalLabel={personalGoalFormatted ? `Goal · ${personalGoalFormatted}` : null} goalReached={personalGoalReached} replay={courseReplay} replayPlaying={timeline.playing} scrubbing={timeline.scrubbing} skipDeadspots={timeline.skipDeadspots} onToggleSkipDeadspots={toggleSkipDeadspots} minimapVisible={!minimapCollapsed} onToggleMinimap={toggleMinimap} lightPresetOverride={replayLightPreset} onMapChromeChange={onOptionsChange ? handleMapChromeChange : undefined} optionsTop={expanded && !queued ? Math.max(insets.top, 0) + 6 : null} controlsBottom={expanded ? safeBottom + 136 + (backgroundMode ? 0 : 128) : 8} overlaysHidden={overlaysHidden} />
        </View>
        {!expanded ? <Pressable accessibilityRole="button" accessibilityLabel="Open 3D course in full screen" onPress={expandField} style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "flex-end", paddingBottom: 10 }}>
          <View pointerEvents="none" style={{ overflow: "hidden", backgroundColor: "transparent", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, ...hud.chrome }}><MapHudBackdrop radius={999} /><Text style={{ ...textStyle("caption"), color: hud.ink }}>Tap to open full screen</Text></View>
        </Pressable> : null}
      </View> : null}
      {sceneDimension === "2d" ? (
        <>
          <View style={{ position: "relative" }}>
            <LaneTrack
              clampView={!timeline.frame}
              hiddenIds={hiddenIds}
              appearance={appearance}
              onChangeAppearance={setAppearance}
              height={sceneHeight}
              fullscreen={expanded}
              overlaysHidden={overlaysHidden}
              onExpand={expandField}
              onZoom={directZoom}
              anchor={laneAnchor}
              active={isFocused && sceneDimension === "2d"}
              focusRequest={focusRequest}
              animateSelection={!reduceMotion}
              onGestureStart={flight.cancel}
              onViewChange={applyView}
              selectedId={selectedId ?? undefined}
              lanes={arena.lanes}
              unit={arena.unit}
              showGhost={ghost}
              index={2}
              onSelect={lane => { if (!hold.current?.suppressSelection()) selectAthlete(lane.id); }}
              view={view}
              onPan={panTo}
            />
          </View>
          {!expanded ? (
            <View style={{ marginTop: 8, borderRadius: 12, overflow: "hidden" }}>
              <FieldOverview
                hiddenIds={hiddenIds}
                lanes={fieldLanes}
                view={view}
                unit={arena.unit}
                onNavigate={(value) => {
                  setCenter(value);
                  if (appearance.ground === "oval")
                    setSpan(Math.min(view.span, fieldDefaultSpan(arena.unit) / 2));
                }}
              />
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );

  const viewControls = <FieldArenaChromeStack slots={{
    view: <FieldViewSwitcher value={sceneDimension} event={presentationEvent} includeHybrid4d={hybridAvailable} onChange={chooseView} />,
    ground: sceneDimension === "2d" ? <FieldGroundSwitcher appearance={appearance} onChangeAppearance={setAppearance} skipDeadspots={timeline.skipDeadspots} onToggleSkipDeadspots={toggleSkipDeadspots} /> : null,
  }} />;

  return (
    <View style={persistent ? { flex: 1 } : { gap: 14, position: "relative" }}>
      {!expanded && !standingsOnly ? (
        <View
          style={{
            position: "absolute",
            left: 12,
            top: 12,
            zIndex: 10,
          }}
        >
          {viewControls}
        </View>
      ) : null}
      {standingsOnly ? null : expanded ? (
        <FullscreenHost
          persistent={persistent}
          visible
          animationType={reduceMotion ? "none" : "fade"}
          presentationStyle="fullScreen"
          onRequestClose={() => persistent ? onExit?.() : setExpanded(false)}
        >
          <View onTouchStartCapture={() => hold.current?.reset()} style={[f.safe, { flex: sceneDimension === "graph" && backgroundMode ? 1 : undefined, backgroundColor: sceneDimension === "graph" && backgroundMode ? c.paper : "#0b242c", position: "relative" }]}>
            {fieldContent}
            {queueOverlay}
            {/* Top Bar HUD — long press hides back button/rails/menus while keeping header & athletes visible */}
            <View
              pointerEvents="box-none"
              style={{
                position: "absolute",
                top: Math.max(insets.top, 0) + 6,
                left: 12,
                right: 12,
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                zIndex: 30,
              }}
            >
              {backgroundMode ? (
                <FieldOverlayView hidden={overlaysHidden}>
                  <MaterialBack onPress={() => onExit?.()} />
                </FieldOverlayView>
              ) : null}
              {backgroundMode ? (() => {
                const selectedName = chartSleepMode ? focusedSleep?.name : focusedLane?.name;
                const selectedAvatarUrl = chartSleepMode ? undefined : focusedLane?.avatarUrl;
                return (
                  <View
                    pointerEvents="box-none"
                    style={{ position: "absolute", left: 52, right: 52, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}
                  >
                    <Pressable
                      accessibilityRole="header"
                      accessibilityLabel={selectedName ? `Open ${selectedName}'s profile` : eventTitle}
                      disabled={!focusedLane || chartSleepMode}
                      onPress={() => { if (!chartSleepMode && focusedLane) openProfile(focusedLane); }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        maxWidth: "100%",
                        minHeight: 40,
                        paddingVertical: 5,
                        paddingHorizontal: 12,
                        borderRadius: 24,
                        overflow: "hidden",
                        ...hud.chrome,
                      }}
                    >
                      <MapHudBackdrop radius={24} />
                      {selectedName ? (
                        <UserAvatar src={selectedAvatarUrl} name={selectedName} size={28} highlight={headerSummary.isSelectedYou ? "gold" : false} />
                      ) : null}
                      <View style={{ minWidth: 0, flexShrink: 1 }}>
                        <Text numberOfLines={1} style={{ ...textStyle("label"), color: hud.ink }}>
                          {selectedName || eventTitle}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            ...textStyle("caption"),
                            color: hud.muted,
                            fontVariant: queued ? undefined : ["tabular-nums"],
                          }}
                        >
                          {queued ? headerSummary.subtitle : headerSummary.valueText}
                        </Text>
                      </View>
                      {!queued ? (
                        <>
                          <View style={{ width: 1, alignSelf: "stretch", minHeight: 28, backgroundColor: c.mapHudBorder }} />
                          <Text
                            style={{
                              ...textStyle("heading"),
                              color: hud.ink,
                              fontVariant: ["tabular-nums"],
                              flexShrink: 0,
                            }}
                          >
                            {headerSummary.rankText}
                          </Text>
                        </>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })() : (
                <FieldOverlayView
                  hidden={overlaysHidden}
                  pointerEvents="box-none"
                  style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 }}
                >
                  <IconButton
                    glass
                    icon="back"
                    label="Close full screen field"
                    onPress={() => persistent ? onExit?.() : setExpanded(false)}
                  />
                  {onDetails ? <Pressable accessibilityRole="button" accessibilityLabel="Events & standings" onPress={onDetails} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, overflow: "hidden", backgroundColor: "transparent", ...hud.chrome }}><MapHudBackdrop radius={999} /><Text style={{ ...textStyle("caption"), color: hud.ink }}>Events & standings</Text></Pressable> : null}
                  {!onOptionsChange && viewControls}
                </FieldOverlayView>
              )}
            </View>

            {!queued && sceneDimension !== "graph" && (!showingCourseMap || course) ? (
              backgroundMode ? (
                <FieldOverlayView
                  hidden={overlaysHidden}
                  style={{ position: "absolute", left: 12, top: railTop }}
                >
                  {showingCourseMap && course ? (
                    <CourseMinimapHud
                      course={course}
                      lanes={visibleLanes}
                      unit={arena.unit}
                      value={courseTarget?.value ?? focusedLane?.values[2] ?? total}
                      selectedId={activeSelectedId}
                      finishRouteMetres={finishRouteMetres}
                      collapsed={minimapCollapsed}
                      onCollapsedChange={setMinimapCollapsed}
                      onChange={value => {
                        setFollowing(false);
                        setCourseTarget(previous => ({ value, request: (previous?.request ?? 0) + 1 }));
                      }}
                    />
                  ) : (
                    <CoursePositionRail
                      markers={positionRailMarkers}
                      selectedId={activeSelectedId}
                      height={Math.max(72, Math.min(180, dimensions.height * 0.42 - railTop))}
                      value={showingCourseMap ? courseTarget?.value ?? focusedLane?.values[2] ?? total : view.center}
                      maximum={positionRailMaximum}
                      unit={arena.unit}
                      onChange={value => {
                        if (!showingCourseMap) {
                          panTo(value);
                          return;
                        }
                        setFollowing(false);
                        setCourseTarget(previous => ({ value, request: (previous?.request ?? 0) + 1 }));
                      }}
                    />
                  )}
                </FieldOverlayView>
              ) : null
            ) : null}
          {!backgroundMode && !queued && timeline.passChip ? (
            <CompeteReplayPassChip
              sportLabel={`${sportById(arena.sportId).name} · Replay`}
              headline={timeline.passChip.headline}
              tone={timeline.passChip.tone}
              overtakeLabel={timeline.passChip.overtakeLabel}
            />
          ) : null}
          {!backgroundMode && !queued && <FieldOverlayView hidden={overlaysHidden} style={{ position: "absolute", left: 12, right: 12, bottom: safeBottom + 8 }}><FieldTimeline timeline={timeline} floating /></FieldOverlayView>}
          <AthleteProfileSheet athlete={profileAthlete} onClose={() => setProfileAthlete(null)} />
          </View>
        </FullscreenHost>
      ) : (
        <View style={{ position: "relative" }}>{fieldContent}{queueOverlay}</View>
      )}

      {!standingsOnly && !expanded && !queued && <FieldTimeline timeline={timeline} />}
      {!expanded ? <AthleteProfileSheet athlete={profileAthlete} onClose={() => setProfileAthlete(null)} /> : null}
      {!queued && !persistent && <View style={[f.section, { paddingTop: 16 }]}>
        <StandingsList
          ranked={ranked.map((lane) => ({
            ...lane,
            value: lane.values[2],
          }))}
          hiddenIds={hiddenIds}
          unit={arena.unit}
          scores={scores}
          selectedId={standingsOnly ? standingsSelectedId : selectedId}
          weeklyGoal={
            !chartSleepMode && personalGoalFormatted && personalGoalDisplayValue > 0
              ? {
                  value: personalGoalDisplayValue,
                  label: `Weekly goal · ${personalGoalFormatted}`,
                  reached: personalGoalReached,
                }
              : null
          }
          onSelectAthlete={(lane) => onFocusAthlete ? onFocusAthlete(lane.id) : selectAthlete(lane.id)}
        />
      </View>}
    </View>
  );
}

function FullscreenHost({ persistent, children, ...props }: React.ComponentProps<typeof Modal> & { persistent: boolean }) {
  return persistent ? <View style={{ position: "absolute", inset: 0 }}>{children}</View> : <Modal {...props}>{children}</Modal>;
}
