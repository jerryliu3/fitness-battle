import { useCompetitionSheetHeight } from "./competition-sheet-height";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MapAttribution } from "./map-attribution";
import { useLocalLightPreset } from "./use-local-light-preset";
import { useAppTheme } from "../theme";
import { useAuth } from "../lib/auth";
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from "react-native-svg";
import { AthleteNode, athleteNodeDiameter } from "./athlete-node";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type MutableRefObject, type ReactNode } from "react";
import { Animated, Easing, View, Text, Pressable, Platform, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Mapbox, { MapView, Camera, StyleImport, ShapeSource, LineLayer, FillLayer, SymbolLayer, MarkerView, CameraGestureObserver, RasterDemSource, Terrain, VectorSource, FillExtrusionLayer, Images, Image as MapImage } from "@rnmapbox/maps";
import { HYBRID_FACADE_IMAGES, HYBRID_STATIC_SPRITE_COUNTS } from "./hybrid-facade-images";
import { HybridRacersLayer } from "./hybrid-racers-layer";
import {
  COURSE_CHASE_PITCH,
  LEAD_THE_TURN_CAMERA,
  computeLeadTheTurnCamera,
  getBearingBetweenPoints,
  COURSE_MARKER_GROUND_CLEARANCE,
  COURSE_MARKER_SELECTED_SCALE,
  COURSE_MAX_ZOOM,
  courseMarkerCenterOffsetY,
  courseReplayPose,
  courseTravelFraction,
  courseForwardHeading,
  type CourseReplayFrame,
  courseAthleteDetail,
  createCourseCamera,
  raceCourseRacerPosition,
  raceCourseFinishCheckerFill,
  raceCourseFinishCoordinate,
  raceCourseFinishLabelFeature,
  raceCourseBenchmarkLabelTextSize,
  courseGoalPinLayout,
  courseStartLineOverviewZoom,
  RACE_START_LINEUP_HALF_WIDTH_METRES,
  MEDAL_GOLD,
  raceCourseSubline,
  raceCourseStartCoordinate,
  raceEffortMetres,
  raceCourseScene,
  courseInitialZoom,
  coursePortraitRadius,
  COURSE_PORTRAIT_FULL_ZOOM,
  raceCourseLineWidthExpression,
  buildHybridBuildingLayers,
  hybridBasemapConfig,
  Beat,
  type CourseDistanceTarget,
  type RaceCourse,
  type ArenaSceneLane,
  type CourseCameraPose,
} from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { CourseOptions } from "./course-options";
import { FieldFollowChip } from "./field-follow-chip";
import { FieldArenaChromeStack } from "./field-arena-chrome-stack";
import type { FieldMapChromeSlot } from "@fitness-battle/shared";
import { FieldOverlayView } from "./field-overlay-motion";
import { AppText, textStyle } from "./section";
import { useReducedMotion } from "./use-reduced-motion";
import { useCourseReplayMotion } from "./use-course-replay-motion";
import { useSceneActive } from "./use-scene-active";
import { UserAvatar } from "./user-avatar";
import { CourseGoalPin } from "./course-goal-pin";
import { CourseLiquidAvatar, CourseLiquidRoute, courseLiquidTrimDistances, courseTrimAtPosition, type CourseLiquidSurgeFrame } from "./course-liquid-surge";

function PassEffectPulse({
  loss,
  strength,
  seq,
  mutedColor,
  primaryColor,
  highlightColor,
  openRing = false,
}: {
  loss: boolean;
  strength: number;
  seq?: number;
  mutedColor: string;
  primaryColor: string;
  highlightColor: string;
  openRing?: boolean;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (seq == null) return;
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 950,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [seq, progress]);

  const accent = loss ? mutedColor : primaryColor;
  const scale = seq == null
    ? (32 + 64 * (1 - strength)) / 88
    : progress.interpolate({ inputRange: [0, 0.25, 1], outputRange: openRing ? [0.42, 0.82, 1.55] : [0.42, 0.82, 1.08] });
  const opacity = seq == null
    ? strength
    : progress.interpolate({ inputRange: [0, 0.14, 0.7, 1], outputRange: [0, 1, 0.82, 0] });
  return (
    <View pointerEvents="none" style={{ width: 108, height: 108, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ width: 88, height: 88, borderRadius: 44, borderWidth: 4, borderColor: accent, backgroundColor: openRing ? "transparent" : loss ? "rgba(98,106,116,0.28)" : highlightColor, opacity, transform: [{ scale }], alignItems: "center", justifyContent: "center" }}>
        {!openRing ? <Text style={{ ...textStyle("heading"), color: accent, marginTop: -2 }}>{loss ? "-1" : "+1"}</Text> : null}
      </Animated.View>
    </View>
  );
}

const SKY_STRIKE_PADDING = 18;
const SKY_STRIKE_PATH = "M24 -4 L15 68 L42 123 L32 180 L65 238 L54 300";
const SKY_STRIKE_BRANCH = "M42 123 L65 146 L75 181";

function PassEffectSkyStrike({ height }: { height: number }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 320,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [progress]);
  const reach = progress.interpolate({ inputRange: [0, 0.20, 1], outputRange: [0.01, 1, 1] });
  const opacity = progress.interpolate({ inputRange: [0, 0.22, 1], outputRange: [1, 1, 0] });
  const flare = progress.interpolate({ inputRange: [0, 0.16, 0.23, 0.43, 1], outputRange: [0, 0.1, 1, 0.2, 0] });
  const impact = progress.interpolate({ inputRange: [0, 0.20, 0.26, 1], outputRange: [0, 0, 0.8, 0] });
  return (
    <View collapsable={false} pointerEvents="none" style={{ width: 108, height: height + SKY_STRIKE_PADDING }}>
      <Animated.View style={{ width: 108, height, opacity, transformOrigin: "top", transform: [{ scaleY: reach }] }}>
        <Svg width={108} height={height} viewBox="0 0 108 300" preserveAspectRatio="none">
          <G fill="none" strokeLinecap="round" strokeLinejoin="round">
            <Path d={SKY_STRIKE_PATH} stroke="#FFB812" strokeWidth={17} opacity={0.25} />
            <Path d={SKY_STRIKE_PATH} stroke="#FFBC13" strokeWidth={6} />
            <Path d={SKY_STRIKE_BRANCH} stroke="#FFD84C" strokeWidth={2} />
            <Path d={SKY_STRIKE_PATH} stroke="#FFF8D0" strokeWidth={2.6} />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, opacity: flare }}>
        <Svg width={108} height={height} viewBox="0 0 108 300" preserveAspectRatio="none">
          <Path d={SKY_STRIKE_PATH} fill="none" stroke="#FFBC13" strokeWidth={15} strokeLinejoin="round" opacity={0.58} />
          <Path d={SKY_STRIKE_PATH} fill="none" stroke="#FFF8D0" strokeWidth={5} strokeLinejoin="round" />
        </Svg>
      </Animated.View>
      <Animated.View style={{ position: "absolute", left: 36, bottom: 0, opacity: impact }}>
        <Svg width={36} height={36}>
          <Defs><RadialGradient id="strike-impact"><Stop offset={0} stopColor="#FFF9CA" /><Stop offset={1} stopColor="#FFBC13" stopOpacity={0} /></RadialGradient></Defs>
          <Circle cx={18} cy={18} r={18} fill="url(#strike-impact)" />
        </Svg>
      </Animated.View>
    </View>
  );
}

export interface CourseAthleteProjection { x: number; y: number; radius: number }
export type CourseCameraPadding = { paddingTop: number; paddingBottom: number; paddingLeft: number; paddingRight: number };

const CENTERED_PADDING: CourseCameraPadding = { paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0 };

function shortestHeadingDelta(from: number, to: number) {
  return (((to - from) % 360 + 540) % 360) - 180;
}
const rememberedProgress = new Map<string, number>();
const rememberedCameras = new Map<string, CourseCameraPose>();
/** Entering an event starts from the same default camera its preview snapshot shows. */
export function forgetCourseCameras() { rememberedCameras.clear(); rememberedProgress.clear(); }
const isValidPose = (p?: CourseCameraPose | null): p is CourseCameraPose =>
  Boolean(p && p.center && Array.isArray(p.center) && (Math.abs(p.center[0]) >= 1e-6 || Math.abs(p.center[1]) >= 1e-6) && !Number.isNaN(p.center[0]) && !Number.isNaN(p.center[1]) && typeof p.zoom === "number" && p.zoom > 1);

Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);
export default function CourseMap({ presentationActive = true, cardSessionKey, initialFlat = false, onFlatChange, onFollowChange, followAthlete: autoFollowAthlete = true, mapFollowing, onFollowChipPress, followAthleteName, onReady, onSnapshot, replay, replayPlaying = false, scrubbing = false, skipDeadspots, onToggleSkipDeadspots, minimapVisible, onToggleMinimap, course, lanes, highlightCourse = false, hiddenIds = [], unit, selectedId, focusRequest, onSelect, controlsBottom = 8, optionsTop = 12, onMapChromeChange, overlaysHidden = false, distanceTarget, finishRouteMetres = null, goalLabel = null, goalReached = false, cameraPitch, cameraPadding, projectAthleteRef, onCameraTick, fitRequest = 0, lightPresetOverride, liquidSurge, stylizedHybrid = false }: {
  presentationActive?: boolean;
  cardSessionKey?: string | number | boolean;
  initialFlat?: boolean; onFlatChange?: (flat: boolean) => void; followAthlete?: boolean; onFollowChange?: (following: boolean) => void;
  mapFollowing?: boolean; onFollowChipPress?: () => void; followAthleteName?: string;
  onReady?: () => void; onSnapshot?: (uri: string) => void; replay?: CourseReplayFrame; replayPlaying?: boolean; scrubbing?: boolean; skipDeadspots?: boolean; onToggleSkipDeadspots?: () => void; minimapVisible?: boolean; onToggleMinimap?: () => void; distanceTarget?: CourseDistanceTarget | null;
  hiddenIds?: readonly string[]; course: RaceCourse; lanes: ArenaSceneLane[]; highlightCourse?: boolean; unit: string; selectedId: string; focusRequest: number; onSelect(id: string): void; controlsBottom?: number; optionsTop?: number | null;
  onMapChromeChange?: (slots: Partial<Record<FieldMapChromeSlot, ReactNode>> | null) => void;
  overlaysHidden?: boolean;
  finishRouteMetres?: number | null;
  goalLabel?: string | null;
  goalReached?: boolean;
  liquidSurge?: CourseLiquidSurgeFrame;
  cameraPitch?: number;
  cameraPadding?: CourseCameraPadding;
  projectAthleteRef?: MutableRefObject<((coord: [number, number]) => Promise<CourseAthleteProjection | null>) | null>;
  onCameraTick?: () => void;
  fitRequest?: number;
  lightPresetOverride?: "dawn" | "day" | "dusk" | "night";
  stylizedHybrid?: boolean;
}) {
  const { colors: appearanceColors } = useAppTheme();
  const detectedLightPreset = useLocalLightPreset();
  const lightPreset = lightPresetOverride ?? detectedLightPreset;
  const richBasemap = !__DEV__ && !onSnapshot;
  const isFuelingCourse = liquidSurge !== undefined;
  const surgePower = liquidSurge?.power ?? 0;
  const chasePitch = cameraPitch ?? COURSE_CHASE_PITCH;
  const effectivePadding = cameraPadding ?? CENTERED_PADDING;
  const insets = useSafeAreaInsets();
  const { minimum: sheetMinimum } = useCompetitionSheetHeight();
  const dimensions = useWindowDimensions();
  const sceneActive = useSceneActive();
  const active = sceneActive && presentationActive;
  const positionLock = mapFollowing !== undefined;
  const followAthlete = mapFollowing ?? autoFollowAthlete;
  const initialized = useRef(false);
  const snapshotTaken = useRef(false);
  const snapshotPending = useRef(false);
  const snapshotFramed = useRef(!onSnapshot);
  const mapRef = useRef<ComponentRef<typeof MapView>>(null);
  const reported = useRef(false);
  const { user } = useAuth();
  const queuedStart = !replay && lanes.some(lane => lane.mystery) && lanes.every(lane => lane.ghost || lane.value === 0);
  const cameraKey = `${user?.id ?? "guest"}:${course.name}:${course.length}:${course.coordinates[0].join(",")}:${unit}:${queuedStart}`;
  const cachedPose = replay || onSnapshot ? undefined : rememberedCameras.get(cameraKey);
  const restored = useRef(isValidPose(cachedPose) ? cachedPose : undefined);
  const prefix = useId();
  const ref = useRef<ComponentRef<typeof Camera>>(null);
  const reduced = useReducedMotion();
  const [sharedLane, setSharedLane] = useState(true);
  const targetValue = distanceTarget ? Math.max(0, distanceTarget.value) : undefined;
  const replayActive = replay != null && replay.historical !== false;
  const replayFollowLoop = replayActive || (Boolean(replay) && positionLock);
  // The fueled portrait and trail use the same committed course sample.
  const directProjection = Boolean(projectAthleteRef);
  const smoothReplay = active && replayActive && unit === "steps" && !isFuelingCourse && !scrubbing && !reduced && !directProjection;
  const [nativeFuelAvailable, setNativeFuelAvailable] = useState(false);
  const [nativeFuelFailed, setNativeFuelFailed] = useState(false);
  const fuelPlayback = liquidSurge?.nativePlayback;
  const nativeFuel = nativeFuelAvailable && !nativeFuelFailed && !reduced && !!fuelPlayback && fuelPlayback.distanceMetres > 0;
  const syncReplayMarkers = (!isFuelingCourse || nativeFuel) && positionLock && active && Boolean(replay) && !reduced && !directProjection;
  const syncReplayFollow = syncReplayMarkers && followAthlete;
  const displayLanes = useCourseReplayMotion(course, lanes, smoothReplay && !syncReplayMarkers);
  const scene = useMemo(
    () => raceCourseScene(course, displayLanes, unit, selectedId, sharedLane || isFuelingCourse, isFuelingCourse ? "ribbon" : replayActive, finishRouteMetres, sharedLane ? replay?.passLaterals : undefined),
    [course, displayLanes, unit, selectedId, sharedLane, isFuelingCourse, replayActive, finishRouteMetres, replay?.passLaterals],
  );
  const fuelImage = useRef<ComponentRef<typeof MapImage>>(null);
  const competeStaticRoute = !isFuelingCourse && sharedLane && positionLock && course.coordinates.length >= 2;
  const competeNativeTrim = competeStaticRoute && syncReplayMarkers && nativeFuelAvailable && !reduced;
  const trimDistances = useMemo(() => (isFuelingCourse || competeStaticRoute) ? courseLiquidTrimDistances(course) : [], [course, isFuelingCourse, competeStaticRoute]);
  const competeTrailShape = useMemo(() => competeStaticRoute ? {
    type: "Feature" as const,
    properties: {},
    geometry: { type: "LineString" as const, coordinates: course.coordinates },
  } : null, [competeStaticRoute, course]);
  // Always draw from Start (0) to the currently selected athlete's exact route position.
  const competeTrailTrim = competeStaticRoute && scene.selected && trimDistances.length === course.coordinates.length
    ? courseTrimAtPosition(course, trimDistances, scene.selected, false)
    : 0;
  const competeMountTrimRef = useRef<number | undefined>(undefined);
  if (!competeNativeTrim) competeMountTrimRef.current = undefined;
  else if (competeMountTrimRef.current === undefined) {
    competeMountTrimRef.current = competeTrailTrim;
  }
  const routeLineWidth = useMemo(() => raceCourseLineWidthExpression(sharedLane), [sharedLane]);
  const competeBaselineStyle = useMemo(() => ({
    lineColor: "#637985",
    lineOpacity: 0.38,
    lineEmissiveStrength: 1,
    lineWidth: routeLineWidth,
    lineCap: "round" as const,
    lineJoin: "round" as const,
  }), [routeLineWidth]);
  // PureComponent LineLayer re-sends reactStyle on every new object literal, which
  // asynchronously resets Mapbox's native line-trim-offset back to its initial value.
  // When native trim is active, keep style referentially stable; otherwise apply trim directly.
  const competeTrailStyle = useMemo(() => ({
    lineColor: MEDAL_GOLD.srgb,
    lineOpacity: 1,
    lineEmissiveStrength: 1,
    lineWidth: routeLineWidth,
    lineCap: "round" as const,
    lineJoin: "round" as const,
    lineTrimOffset: [competeNativeTrim ? (competeMountTrimRef.current ?? competeTrailTrim) : competeTrailTrim, 1] as [number, number],
  }), [routeLineWidth, competeNativeTrim, competeNativeTrim ? 0 : competeTrailTrim]);
  const fuelTimeline = fuelPlayback?.timeline;
  const fuelPasses = fuelPlayback?.passes;
  const fuelStart = fuelPlayback?.startMetres ?? 0;
  const fuelDistance = fuelPlayback?.distanceMetres ?? 0;
  const fuelPlan = useMemo(() => nativeFuel && fuelTimeline ? [
    course.coordinates.map(([longitude, latitude], index) => [longitude, latitude, course.metres[index], trimDistances[index]]),
    fuelTimeline.map(([time, progress, zoom]) => [time, fuelStart + progress * fuelDistance, zoom, progress]),
    fuelPasses ? fuelPasses.map(([crossingMetres, sideSign]) => [crossingMetres, sideSign]) : [],
  ] : undefined, [nativeFuel, course, trimDistances, fuelTimeline, fuelPasses, fuelStart, fuelDistance]);
  const gestureSettings = useMemo(() => positionLock ? {
    pinchPanEnabled: !followAthlete,
    centerGestures: followAthlete,
    syncReplayFollow, syncReplayMarkers, scrubbingReplay: scrubbing,
    ...(competeNativeTrim ? { replayTrailTrim: competeTrailTrim } : {}),
  } : undefined, [positionLock, followAthlete, syncReplayFollow, syncReplayMarkers, scrubbing, competeNativeTrim, competeTrailTrim]);
  const baselineShape = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: scene.courseBaseline.features.length
        ? [...scene.courseBaseline.features]
        : (highlightCourse || scene.trails.features.length === 0) && course.coordinates.length >= 2
          ? [
              {
                type: "Feature" as const,
                id: "highlight-course",
                properties: { role: "baseline" },
                geometry: { type: "LineString" as const, coordinates: course.coordinates },
              },
            ]
          : [],
    }),
    [scene.courseBaseline, scene.trails.features.length, highlightCourse, course.coordinates],
  );
  const routePosition = scene.selected;
  const replayProgressMetres = routePosition?.metres ?? 0;
  const replayLateralMetres = routePosition?.lateralMetres ?? 0;
  const replayFinishMetres = scene.finishRouteMetres ?? course.length;
  const replayHasRemaining = replayActive && replayProgressMetres < replayFinishMetres - 0.5;
  const replayRemainingRoute = useMemo(() => {
    if (!replayHasRemaining || isFuelingCourse) return null;
    const coordinates = raceCourseSubline(course, 0, replayFinishMetres, replayLateralMetres);
    if (coordinates.length < 2) return null;
    return {
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates },
    };
  }, [course, isFuelingCourse, replayHasRemaining, replayFinishMetres, replayLateralMetres]);
  const visibleTrails = useMemo(() => hiddenIds.length ? { ...scene.trails, features: scene.trails.features.filter(feature => !hiddenIds.includes(String(feature.id))) } : scene.trails, [scene.trails, hiddenIds]);
  const fallbackCenter = queuedStart ? course.coordinates[0] : routePosition?.coordinate ?? course.coordinates[0];
  const selectedOffset = queuedStart ? 0 : scene.selected?.lateralMetres;
  const startLine = queuedStart
    ? scene.callouts.filter(lane => !hiddenIds.includes(lane.id)).sort((a, b) => a.id.localeCompare(b.id))
    : [];
  const viewer = startLine.findIndex(lane => lane.you);
  if (viewer >= 0) {
    const [lane] = startLine.splice(viewer, 1);
    startLine.splice(Math.floor(startLine.length / 2), 0, lane);
  }
  const initialPitch = initialFlat ? 0 : chasePitch;
  const startLinePixelSpanAtFullZoom = startLine.reduce((total, lane) => {
    const selected = !lane.mystery && lane.id === selectedId;
    const nodeRadius = coursePortraitRadius(COURSE_PORTRAIT_FULL_ZOOM, selected);
    return total + athleteNodeDiameter(nodeRadius, lane.mystery, selected);
  }, 0);
  const startZoom = courseStartLineOverviewZoom(
    course.coordinates[0][1],
    RACE_START_LINEUP_HALF_WIDTH_METRES,
    startLinePixelSpanAtFullZoom,
  );
  const initialHeading = queuedStart || isFuelingCourse
    ? courseForwardHeading(course, isFuelingCourse ? scene.selected?.metres ?? 0 : 0)
    : raceCourseRacerPosition(course, scene.selected?.metres ?? 0).heading;
  const cameraReady = useRef(false);
  const pose = useRef<CourseCameraPose>(restored.current ?? {
    center: fallbackCenter,
    zoom: (queuedStart ? Math.min(COURSE_MAX_ZOOM, startZoom + (initialFlat ? 0 : .75)) : courseInitialZoom(fallbackCenter[1], dimensions.height, isFuelingCourse ? LEAD_THE_TURN_CAMERA.restPitchDeg : initialPitch)) - (onSnapshot ? 0.8 : 0),
    pitch: initialPitch,
    bearing: initialFlat ? 0 : initialHeading,
  });
  const queuedCameraDefaults = useRef({
    centerCoordinate: pose.current.center,
    zoomLevel: pose.current.zoom,
    pitch: pose.current.pitch,
    heading: pose.current.bearing,
  });
  const [cameraZoom, setCameraZoom] = useState(() => pose.current.zoom);
  const [cameraBearing, setCameraBearing] = useState(() => pose.current.bearing);
  const startMarkers = startLine.map(lane => {
    const selected = !lane.mystery && lane.id === selectedId;
    const nodeRadius = coursePortraitRadius(cameraZoom, selected);
    return {
      lane,
      selected,
      nodeRadius,
      width: athleteNodeDiameter(nodeRadius, lane.mystery, selected),
    };
  });
  const startMarkerPixelSpan = startMarkers.reduce((total, marker) => total + marker.width, 0);
  const startLineMetresPerUnit = startMarkerPixelSpan > 0
    ? (2 * RACE_START_LINEUP_HALF_WIDTH_METRES) / startMarkerPixelSpan
    : 0;
  const startHeight = Math.max(0, ...startMarkers.map(marker => marker.width)) + 2;
  let startX = -startMarkerPixelSpan / 2;
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [flat, setFlat] = useState(restored.current ? restored.current.pitch === 0 : initialFlat);
  const showRaceBenchmarks = !onSnapshot && scene.finishRouteMetres != null && scene.finishRouteMetres > 0;
  const startCheckerShape = useMemo(
    () => (showRaceBenchmarks ? raceCourseFinishCheckerFill(course, 0) : null),
    [course, showRaceBenchmarks],
  );
  const startLabelShape = useMemo(
    () => (showRaceBenchmarks ? raceCourseFinishLabelFeature(course, 0, flat, "Start") : null),
    [course, showRaceBenchmarks, flat],
  );
  const finishBenchmarkCoordinate = useMemo(
    () => (showRaceBenchmarks ? raceCourseFinishCoordinate(course, scene.finishRouteMetres!) : null),
    [course, showRaceBenchmarks, scene.finishRouteMetres],
  );
  const goalPinAnchor = useMemo(() => {
    const { anchorX, anchorY } = courseGoalPinLayout(cameraZoom);
    return { x: anchorX, y: anchorY };
  }, [cameraZoom]);
  const benchmarkLabelTextSize = useMemo(() => raceCourseBenchmarkLabelTextSize(), []);
  const flatRef = useRef(flat);
  flatRef.current = flat;
  const overviewHold = useRef(false);
  const replayZoom = useRef<number | null>(null);
  /** True while the user is touching the map — filters programmatic isUserInteraction. */
  const mapUserGesture = useRef(false);
  const mapTouching = useRef(false);
  const mapGestureTouches = useRef(0);
  const panStart = useRef<{ pageX: number; pageY: number } | null>(null);
  const oneFingerDrag = useRef(false);
  const releasedByPan = useRef(false);
  const releasePan = useRef(() => {});
  const panConfirmation = useRef<ReturnType<typeof setTimeout> | null>(null);
  const multipleTouches = useRef(false);
  const cancelPanConfirmation = useCallback(() => {
    if (panConfirmation.current !== null) clearTimeout(panConfirmation.current);
    panConfirmation.current = null;
  }, []);
  const confirmPan = useRef(() => {});
  confirmPan.current = () => {
    if (syncReplayFollow || multipleTouches.current || releasedByPan.current || panConfirmation.current !== null) return;
    // A staggered pinch often starts with a little translation of the first finger.
    panConfirmation.current = setTimeout(() => {
      panConfirmation.current = null;
      if (!multipleTouches.current) releasePan.current();
    }, 80);
  };
  const mapUserGestureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    cancelPanConfirmation();
    if (mapUserGestureTimer.current !== null) clearTimeout(mapUserGestureTimer.current);
  }, [cancelPanConfirmation]);
  const recordMapTouches = useCallback((count: number) => {
    if (count <= 1) return;
    multipleTouches.current = true;
    cancelPanConfirmation();
  }, [cancelPanConfirmation]);
  const beginMapUserGesture = (event?: { nativeEvent?: { touches?: readonly { pageX: number; pageY: number }[] } }) => {
    if (mapUserGestureTimer.current) clearTimeout(mapUserGestureTimer.current);
    const count = event?.nativeEvent?.touches?.length ?? 1;
    if (!mapTouching.current) {
      const touch = event?.nativeEvent?.touches?.[0];
      panStart.current = touch ? { pageX: touch.pageX, pageY: touch.pageY } : null;
      oneFingerDrag.current = false;
      releasedByPan.current = false;
      multipleTouches.current = false;
    }
    mapGestureTouches.current = mapTouching.current ? Math.max(mapGestureTouches.current, count) : count;
    recordMapTouches(mapGestureTouches.current);
    mapTouching.current = true;
    mapUserGesture.current = true;
  };
  const updateMapUserGesture = (event?: { nativeEvent?: { touches?: readonly { pageX: number; pageY: number }[] } }) => {
    const touches = event?.nativeEvent?.touches;
    if (!touches?.length) return;
    mapGestureTouches.current = Math.max(mapGestureTouches.current, touches.length);
    recordMapTouches(mapGestureTouches.current);
    const start = panStart.current;
    const touch = touches[0]!;
    if (mapGestureTouches.current === 1 && start && Math.hypot(touch.pageX - start.pageX, touch.pageY - start.pageY) >= 10) {
      oneFingerDrag.current = true;
      confirmPan.current();
    }
  };
  const endMapUserGesture = (event?: { nativeEvent?: { touches?: readonly unknown[] } }, cancelled = false) => {
    const remaining = cancelled ? 0 : (event?.nativeEvent?.touches?.length ?? 0);
    if (remaining > 0) return;
    mapTouching.current = false;
    mapGestureTouches.current = 0;
    oneFingerDrag.current = false;
    if (isFuelingCourse && !releasedByPan.current) updateReplayFollow.current?.();
    if (mapUserGestureTimer.current) clearTimeout(mapUserGestureTimer.current);
    mapUserGestureTimer.current = setTimeout(() => {
      mapUserGesture.current = false;
      mapUserGestureTimer.current = null;
    }, 200);
  };
  useEffect(() => {
    overviewHold.current = false;
    replayZoom.current = null;
    if (replayActive) setFlat(initialFlat);
  }, [course, cardSessionKey]);
  const routeFrame = useRef(0);
  const controller = useMemo(() => createCourseCamera({
    read: () => pose.current,
    // Native input already cancels animations. Issuing setCamera during a gesture would fight it.
    stop(userGesture) { if (routeFrame.current) cancelAnimationFrame(routeFrame.current); routeFrame.current = 0; if (userGesture) return; const p = pose.current; ref.current?.setCamera({ centerCoordinate: p.center, zoomLevel: p.zoom, pitch: p.pitch, heading: p.bearing, animationDuration: 0 }); },
    follow(next) { ref.current?.setCamera({ centerCoordinate: next.center, zoomLevel: next.zoom, pitch: next.pitch, heading: next.bearing, padding: positionLock ? CENTERED_PADDING : undefined, animationDuration: 300, animationMode: "easeTo" }); },
    trace(poseAt, duration) {
      const start = Date.now();
      const tick = () => { const elapsed = Date.now() - start; const linear = Math.min(1, elapsed / duration); const next = poseAt(courseTravelFraction(linear), elapsed); pose.current = next; ref.current?.setCamera({ centerCoordinate: next.center, zoomLevel: next.zoom, pitch: next.pitch, heading: next.bearing, animationDuration: 0 }); if (elapsed < duration + 1200) routeFrame.current = requestAnimationFrame(tick); else routeFrame.current = 0; };
      routeFrame.current = requestAnimationFrame(tick);
    },
    fit(bounds, duration) { ref.current?.setCamera({ bounds: { ...bounds, paddingTop: 48, paddingBottom: 48, paddingLeft: 48, paddingRight: 48 }, pitch: 0, heading: 0, animationDuration: duration, animationMode: "easeTo" }); },
    move(next, duration) { ref.current?.setCamera({ centerCoordinate: next.center, zoomLevel: next.zoom, pitch: next.pitch, heading: next.bearing, padding: positionLock ? CENTERED_PADDING : undefined, animationDuration: initialized.current ? duration : 0, animationMode: "easeTo" }); },
  }, Boolean(reduced), (restored.current ? restored.current.pitch === 0 : initialFlat) ? "2d" : "3d", positionLock), [positionLock]);
  useEffect(() => { if (!active) controller.stopMotion(); return () => controller.stopMotion(); }, [controller, active]);
  useEffect(() => controller.setReducedMotion(Boolean(reduced)), [controller, reduced]);
  releasePan.current = () => {
    if (!positionLock || !followAthlete || releasedByPan.current) return;
    releasedByPan.current = true;
    controller.interrupt();
    onFollowChange?.(false);
  };
  useLayoutEffect(() => {
    if (!followAthlete) return;
    releasedByPan.current = false;
    multipleTouches.current = false;
    cancelPanConfirmation();
    mapTouching.current = false;
    mapGestureTouches.current = 0;
    oneFingerDrag.current = false;
  }, [followAthlete, cancelPanConfirmation]);
  const mapPanGesture = useMemo(() => Gesture.Simultaneous(
    Gesture.Native().enabled(positionLock),
    Gesture.Pan().minDistance(10).maxPointers(1).cancelsTouchesInView(false).runOnJS(true)
      .enabled(Platform.OS === "ios" && positionLock && followAthlete)
      .onTouchesDown(event => recordMapTouches(event.numberOfTouches))
      .onStart(() => confirmPan.current()),
  ), [positionLock, followAthlete, recordMapTouches]);
  useEffect(() => {
    if (replayActive) controller.stopMotion();
  }, [controller, replayActive]);
  useEffect(() => {
    if (!followAthlete && controller.following && !(positionLock && replayActive)) controller.interrupt(false);
  }, [controller, followAthlete, reduced, positionLock, replayActive]);
  const focus = () => { if (scene.selected) { controller.focus(course, scene.selected.metres, false, selectedOffset); } };
  const lastFocus = useRef<{ course: RaceCourse; id: string; request: number; following: boolean; session?: string | number | boolean; metres?: number } | null>(null);
  useEffect(() => {
    if (onSnapshot || (!active && initialized.current) || !ready || !scene.selected || replay || (positionLock && selectedId && scene.selected.id !== selectedId)) return;
    if (restored.current) {
      const savedMetres = rememberedProgress.get(cameraKey);
      const anchorMetres = followAthlete ? scene.selected.metres : (savedMetres ?? scene.selected.metres);
      controller.anchor(course, anchorMetres, selectedOffset);
      initialized.current = true;
      lastFocus.current = { course, id: selectedId, request: focusRequest, following: followAthlete, session: cardSessionKey, metres: scene.selected.metres };
      restored.current = undefined;
      if (!followAthlete) {
        controller.interrupt(false);
        onFollowChange?.(false);
      }
      return;
    }
    const previous = lastFocus.current;
    const explicit = !previous || previous.course !== course || previous.id !== selectedId || previous.request !== focusRequest || !previous.following || previous.session !== cardSessionKey;
    lastFocus.current = { course, id: selectedId, request: focusRequest, following: followAthlete, session: cardSessionKey, metres: scene.selected.metres };
    if (!followAthlete) return;
    // Tab focus alone must never move a prepared camera.
    if (previous && !explicit && previous.metres === scene.selected.metres) return;
    controller.focus(course, scene.selected.metres, !explicit, selectedOffset);
    initialized.current = true;
  }, [active, ready, controller, course, selectedId, focusRequest, cardSessionKey, followAthlete, scene.selected?.metres, selectedOffset, replay, positionLock]);
  const replayTarget = useRef<CourseCameraPose | null>(null);
  replayTarget.current = !positionLock && replay && replay.historical !== false && scene.selected
    ? courseReplayPose(course, scene.selected, scene.callouts.find(lane => lane.id === replay.nearestId), reduced ? 0 : replay.focus, replay.zoomBoost,
        courseInitialZoom(scene.selected.coordinate[1], dimensions.height, chasePitch))
    : null;
  const replayFocus = useRef<{ athlete: typeof scene.selected | undefined; request: number }>({ athlete: undefined, request: 0 });
  replayFocus.current = {
    athlete: selectedId && routePosition?.id !== selectedId ? undefined : routePosition,
    request: focusRequest,
  };
  const metres = replayProgressMetres;
  const fuelPose = useMemo(() => {
    if (!isFuelingCourse) return null;
    const trackHeading = courseForwardHeading(course, metres);
    const before = raceCourseRacerPosition(course, Math.max(0, metres - LEAD_THE_TURN_CAMERA.lookBehindMeters)).coordinate;
    const after = raceCourseRacerPosition(course, metres + LEAD_THE_TURN_CAMERA.lookAheadMeters).coordinate;
    const camera = computeLeadTheTurnCamera({
      power: surgePower,
      upcomingTurnAngleDeg: shortestHeadingDelta(trackHeading, getBearingBetweenPoints(before, after)),
    });
    return { ...camera, heading: trackHeading + camera.bearingOffsetDeg };
  }, [course, isFuelingCourse, metres, surgePower]);
  const fuelCamera = useRef(fuelPose);
  fuelCamera.current = fuelPose;
  const fuelHeading = useRef<{ bearing: number; at: number } | null>(null);
  const canAlignHeading = active && ready && positionLock && followAthlete && !flat;
  const alignmentRequest = useRef<{ course: RaceCourse; session: typeof cardSessionKey; id: string; request: number; playing: boolean } | null>(null);
  const autoHeading = useRef(false);
  const headingFrame = useRef<number | null>(null);
  const headingTarget = useRef(0);
  const cancelHeadingFrame = useCallback(() => {
    if (headingFrame.current !== null) cancelAnimationFrame(headingFrame.current);
    headingFrame.current = null;
  }, []);
  useLayoutEffect(() => cancelHeadingFrame, [cancelHeadingFrame]);
  const followedMetres = replayActive
    ? replayFocus.current.athlete?.metres
    : (selectedId && scene.selected?.id !== selectedId ? undefined : scene.selected?.metres);
  useLayoutEffect(() => {
    if (isFuelingCourse || !canAlignHeading || followedMetres === undefined) {
      alignmentRequest.current = null;
      autoHeading.current = false;
      cancelHeadingFrame();
      return;
    }
    const previous = alignmentRequest.current;
    alignmentRequest.current = { course, session: cardSessionKey, id: selectedId, request: focusRequest, playing: replayPlaying };
    const reset = !previous || previous.course !== course || previous.session !== cardSessionKey ||
      previous.id !== selectedId || previous.request !== focusRequest || (!previous.playing && replayPlaying);
    if (reset) {
      autoHeading.current = true;
      cancelHeadingFrame();
    }
    if (scrubbing) {
      cancelHeadingFrame();
      return;
    }
    if (!autoHeading.current) return;
    const heading = courseForwardHeading(course, followedMetres);
    if (syncReplayFollow) {
      if (reset || heading !== headingTarget.current) {
        // The patched iOS camera treats a zero-duration bearing-only ease as
        // an explicit re-arm, and a linear update as a new target.
        headingTarget.current = heading;
        ref.current?.setCamera({ heading, animationMode: reset ? "easeTo" : "linearTo", animationDuration: 0 });
      }
      return;
    }
    headingTarget.current = heading;
    if (headingFrame.current !== null || mapTouching.current) return;

    // Retarget from the last commanded bearing and cross north on the shorter arc.
    let bearing = pose.current.bearing;
    let previousFrame = performance.now();
    const turn = (now: number) => {
      headingFrame.current = null;
      if (!autoHeading.current || mapTouching.current) return;
      const delta = shortestHeadingDelta(bearing, headingTarget.current);
      if (delta === 0) return;
      const elapsed = Math.min(64, Math.max(1, now - previousFrame));
      previousFrame = now;
      const settled = reduced || Math.abs(delta) < 0.25;
      bearing = settled ? headingTarget.current : bearing + delta * (1 - Math.exp(-elapsed / 140));
      pose.current = { ...pose.current, bearing };
      ref.current?.setCamera({ heading: bearing, animationMode: "none", animationDuration: 0 });
      if (!settled) headingFrame.current = requestAnimationFrame(turn);
    };
    headingFrame.current = requestAnimationFrame(turn);
  }, [canAlignHeading, isFuelingCourse, followedMetres, course, cardSessionKey, selectedId, focusRequest, replayPlaying, scrubbing, reduced, syncReplayFollow, cancelHeadingFrame]);
  const updateReplayFollow = useRef<(() => void) | null>(null);
  const wasNativeScrubbing = useRef(false);
  const glidedSelection = useRef("");
  const [followLongitude, followLatitude] = replayFocus.current.athlete?.coordinate ?? [];
  const onCameraTickRef = useRef(onCameraTick);
  onCameraTickRef.current = onCameraTick;
  useEffect(() => {
    if (!projectAthleteRef) return;
    projectAthleteRef.current = async (coord) => {
      const point = await mapRef.current?.getPointInView(coord);
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
      const radius = coursePortraitRadius(pose.current.zoom, true);
      const offsetY = courseMarkerCenterOffsetY(radius, COURSE_MARKER_SELECTED_SCALE);
      return { x: point[0], y: point[1] + offsetY, radius: radius * COURSE_MARKER_SELECTED_SCALE };
    };
    return () => { projectAthleteRef.current = null; };
  }, [projectAthleteRef]);
  const passZoom = useRef<{ base: number; interrupted: boolean } | null>(null);
  const passZoomAmount = replay?.zoomBoost ?? 0;
  const fuelPassZoom = useRef(passZoomAmount);
  fuelPassZoom.current = passZoomAmount;
  useLayoutEffect(() => {
    if (!followAthlete) {
      passZoom.current = null;
      fuelHeading.current = null;
    }
  }, [followAthlete]);
  const mapHeight = useRef(dimensions.height);
  const [mapWidth, setMapWidth] = useState(dimensions.width);
  const effectivePaddingRef = useRef(effectivePadding);
  effectivePaddingRef.current = effectivePadding;
  const setFollowCenter = useCallback((
    center: CourseCameraPose["center"], nativeFollow: boolean,
  ) => {
    const fuel = fuelCamera.current;
    if (fuel) {
      const boost = fuelPassZoom.current;
      const zoomBeat = passZoom.current ?? (boost > 0
        ? (passZoom.current = { base: pose.current.zoom, interrupted: false })
        : null);
      const zoomLevel = zoomBeat && !zoomBeat.interrupted ? Math.min(COURSE_MAX_ZOOM, zoomBeat.base + boost) : undefined;
      if (!boost) passZoom.current = null;
      const now = performance.now();
      const previous = fuelHeading.current;
      const from = previous?.bearing ?? pose.current.bearing;
      const dt = Math.min(64, Math.max(1, now - (previous?.at ?? now)));
      const heading = reduced ? fuel.heading : from + shortestHeadingDelta(from, fuel.heading) * (1 - Math.exp(-dt / 320));
      fuelHeading.current = flatRef.current ? null : { bearing: heading, at: now };
      ref.current?.setCamera({
        centerCoordinate: center, zoomLevel, heading: flatRef.current ? undefined : heading,
        padding: { ...CENTERED_PADDING, paddingTop: 2 * mapHeight.current * (fuel.anchorYRatio - 0.5) },
        animationMode: "none",
        animationDuration: 0,
      });
      return;
    }
    ref.current?.setCamera({ centerCoordinate: center, padding: effectivePaddingRef.current,
      animationMode: nativeFollow ? "linearTo" : "none", animationDuration: nativeFollow ? 64 : 0 });
    if (!nativeFollow) pose.current = { ...pose.current, center };
  }, [reduced]);
  useLayoutEffect(() => { if (scrubbing) controller.stopMotion(); }, [scrubbing, controller]);
  useLayoutEffect(() => {
    if (nativeFuel || !scrubbing || !active || !ready || !positionLock || !mapFollowing ||
        followLongitude === undefined || followLatitude === undefined) return;
    setFollowCenter([followLongitude, followLatitude], syncReplayFollow);
  }, [nativeFuel, scrubbing, active, ready, positionLock, mapFollowing, followLongitude, followLatitude, syncReplayFollow, setFollowCenter]);
  useLayoutEffect(() => {
    const resumedFromScrub = wasNativeScrubbing.current && !scrubbing;
    wasNativeScrubbing.current = syncReplayFollow && scrubbing;
    if (nativeFuel || !active || !ready || !replayFollowLoop || (positionLock && (!mapFollowing || scrubbing))) return;
    // Keep one camera loop alive across rival changes and the final hold.
    // Native camera observations can lag, so interpolate our last commanded pose.
    let raf = 0, previous = Date.now();
    let commandedFuel = fuelCamera.current;
    let commandedZoom = fuelPassZoom.current;
    let commandedCenter: CourseCameraPose["center"] | undefined;
    let current = pose.current;
    let selection = replayFocus.current;
    let routePosition: { metres: number; lateralMetres: number } | undefined;
    let glide: { started: number; from: typeof routePosition; pose: CourseCameraPose } | undefined;
    const initial = selection.athlete;
    const initialKey = initial ? `${initial.id}:${selection.request}` : "";
    if (initial && (glidedSelection.current === initialKey || (!isFuelingCourse &&
        Math.hypot(initial.coordinate[0] - current.center[0], initial.coordinate[1] - current.center[1]) < 1e-7))) {
      glidedSelection.current = initialKey;
      routePosition = initial;
    } else if (!isFuelingCourse && positionLock && initial && selection.request > 0 && !reduced && !resumedFromScrub) {
      glide = { started: previous, from: undefined, pose: current };
    }
    const beat = new Beat(true);
    const tick = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      const candidatePan = mapGestureTouches.current === 1 && oneFingerDrag.current;
      // iOS gestures own perspective around the map center. XY can keep
      // following the replay while those gestures are in progress.
      const gestureOwnsCenter = isFuelingCourse ? mapTouching.current && (multipleTouches.current || candidatePan)
        : positionLock ? (!syncReplayFollow && candidatePan) : mapUserGesture.current || candidatePan;
      if (overviewHold.current || gestureOwnsCenter || (positionLock && releasedByPan.current)) {
        commandedCenter = undefined;
        current = pose.current;
        previous = Date.now();
        beat.rest();
        if (glide) {
          glide = { started: previous, from: routePosition, pose: current };
        }
        if (!positionLock || glide) raf = requestAnimationFrame(tick);
        return;
      }
      if (positionLock) {
        const next = replayFocus.current;
        const athlete = next.athlete;
        if (athlete) {
          const now = Date.now();
          if (!isFuelingCourse && !reduced && (selection.athlete?.id !== athlete.id || selection.request !== next.request)) {
            glide = { started: now, from: routePosition, pose: pose.current };
          }
          selection = next;
          let center = athlete.coordinate;
          if (glide && now - glide.started < 750) {
            const t = courseTravelFraction((now - glide.started) / 750);
            if (glide.from) {
              routePosition = {
                metres: glide.from.metres + (athlete.metres - glide.from.metres) * t,
                lateralMetres: glide.from.lateralMetres + (athlete.lateralMetres - glide.from.lateralMetres) * t,
              };
              center = raceCourseRacerPosition(course, routePosition.metres, routePosition.lateralMetres, false).coordinate;
            } else {
              const longitudeDelta = ((center[0] - glide.pose.center[0] + 540) % 360) - 180;
              center = [glide.pose.center[0] + longitudeDelta * t, glide.pose.center[1] + (center[1] - glide.pose.center[1]) * t];
            }
          } else {
            glide = undefined;
            glidedSelection.current = `${athlete.id}:${next.request}`;
            routePosition = athlete;
          }
          if (center[0] !== commandedCenter?.[0] || center[1] !== commandedCenter?.[1] || commandedFuel !== fuelCamera.current || (isFuelingCourse && commandedZoom !== fuelPassZoom.current)) {
            commandedZoom = fuelPassZoom.current;
            commandedFuel = fuelCamera.current;
            commandedCenter = center;
            setFollowCenter(center, syncReplayFollow && !glide);
          }
        } else {
          selection = next;
          glide = undefined;
          routePosition = undefined;
        }
        if (glide) raf = requestAnimationFrame(tick);
        return;
      }
      const target = replayTarget.current;
      if (!target) { raf = requestAnimationFrame(tick); return; }
      const paced = beat.at(Date.now());
      if (paced === null) { raf = requestAnimationFrame(tick); return; }
      const blend = reduced ? 1 : 1 - Math.exp(-Math.min(64, Math.max(1, paced - previous)) / 120);
      previous = paced;
      const angle = (from: number, to: number) => from + shortestHeadingDelta(from, to) * blend;
      current = {
        center: [angle(current.center[0], target.center[0]), current.center[1] + (target.center[1] - current.center[1]) * blend],
        zoom: current.zoom + ((replayZoom.current ?? target.zoom) - current.zoom) * blend,
        pitch: current.pitch + ((flatRef.current ? 0 : target.pitch) - current.pitch) * blend,
        bearing: angle(current.bearing, target.bearing),
      };
      ref.current?.setCamera({ centerCoordinate: current.center, zoomLevel: current.zoom, pitch: current.pitch, heading: current.bearing, padding: cameraPadding ?? { paddingTop: 160, paddingBottom: 0, paddingLeft: 0, paddingRight: 0 }, animationDuration: 0 });
      pose.current = current;
      raf = requestAnimationFrame(tick);
    };
    if (positionLock) updateReplayFollow.current = tick;
    else raf = requestAnimationFrame(tick);
    return () => {
      updateReplayFollow.current = null;
      cancelAnimationFrame(raf);
    };
  }, [nativeFuel, active, ready, course, replayFollowLoop, reduced, positionLock, mapFollowing, scrubbing, syncReplayFollow, setFollowCenter, isFuelingCourse]);
  // Commit the followed center alongside the marker coordinates. Only a
  // selection glide (or the cinematic camera) needs a separate animation loop.
  useLayoutEffect(() => {
    updateReplayFollow.current?.();
  }, [followLongitude, followLatitude, selectedId, focusRequest, active, ready, course, replayFollowLoop, reduced, mapFollowing, scrubbing, syncReplayFollow, surgePower, passZoomAmount]);

  useEffect(() => {
    if (!active || !ready || !distanceTarget) return;
    const metres = raceEffortMetres(targetValue ?? 0, unit);
    if (metres === null) return;
    if (!flatRef.current) {
      flatRef.current = true;
      setFlat(true);
      onFlatChange?.(true);
      controller.dimension("2d", false);
      if (positionLock) {
        pose.current = { ...pose.current, pitch: 0, bearing: 0 };
        setCameraBearing(0);
        ref.current?.setCamera({ pitch: 0, heading: 0, animationMode: "none", animationDuration: 0 });
      }
    }
    if (followAthlete && controller.following) controller.travelAlong(course, metres, selectedOffset);
    else controller.seek(course, metres);
  }, [active, ready, course, unit, distanceTarget?.value, distanceTarget?.request, targetValue, controller, followAthlete, selectedOffset, positionLock, onFlatChange]);
  const optionsHandlers = useRef({ toggleDimension: () => {}, toggleSpacing: () => {}, toggleSkipDeadspots: () => {}, toggleMinimap: () => {}, overview: () => {} });
  optionsHandlers.current = {
    toggleDimension: () => {
      overviewHold.current = false;
      const nextFlat = !flat;
      const refocus = !positionLock && followAthlete && controller.following && scene.selected;
      controller.dimension(nextFlat ? "2d" : "3d", !refocus && !positionLock);
      if (positionLock) {
        const pitch = nextFlat ? 0 : chasePitch;
        pose.current = { ...pose.current, pitch };
        ref.current?.setCamera({ pitch, animationMode: "none", animationDuration: 0 });
      }
      setFlat(nextFlat);
      onFlatChange?.(nextFlat);
      if (refocus) focus();
    },
    toggleSpacing: () => setSharedLane(value => !value),
    toggleSkipDeadspots: () => onToggleSkipDeadspots?.(),
    toggleMinimap: () => onToggleMinimap?.(),
    overview: () => { overviewHold.current = Boolean(replay) && !positionLock; onFollowChange?.(false); controller.overview({ coordinates: isFuelingCourse ? course.coordinates : scene.overviewCoordinates }); setFlat(true); onFlatChange?.(true); },
  };
  const lastFitRequest = useRef(fitRequest);
  useEffect(() => {
    if (!ready || fitRequest === lastFitRequest.current) return;
    lastFitRequest.current = fitRequest;
    optionsHandlers.current.overview();
  }, [ready, fitRequest]);
  const lastRecenterRequest = useRef(focusRequest);
  useEffect(() => {
    if (!ready || !positionLock || focusRequest === lastRecenterRequest.current) return;
    lastRecenterRequest.current = focusRequest;
    if (flatRef.current && !initialFlat) {
      if (isFuelingCourse) { setFlat(false); return; }
      setFlat(false);
      onFlatChange?.(false);
      pose.current = { ...pose.current, pitch: chasePitch };
      ref.current?.setCamera({ pitch: chasePitch, animationMode: "easeTo", animationDuration: reduced ? 0 : 280 });
    }
  }, [ready, positionLock, focusRequest, initialFlat, chasePitch, reduced, onFlatChange, isFuelingCourse]);
  const followChipPress = useRef(onFollowChipPress);
  followChipPress.current = onFollowChipPress;
  const courseOptionsMenu = (
    <CourseOptions
      flat={flat}
      sharedLane={sharedLane}
      skipDeadspots={skipDeadspots}
      minimapVisible={minimapVisible}
      onToggleDimension={() => optionsHandlers.current.toggleDimension()}
      onToggleSpacing={() => optionsHandlers.current.toggleSpacing()}
      onToggleSkipDeadspots={onToggleSkipDeadspots ? () => optionsHandlers.current.toggleSkipDeadspots() : undefined}
      onToggleMinimap={onToggleMinimap ? () => optionsHandlers.current.toggleMinimap() : undefined}
      onOverview={() => optionsHandlers.current.overview()}
    />
  );
  const mapChromeSlots: Partial<Record<FieldMapChromeSlot, ReactNode>> = {
    options: courseOptionsMenu,
    ...(onFollowChipPress != null
      ? {
          follow: (
            <FieldFollowChip
              following={mapFollowing ?? false}
              athleteName={followAthleteName ?? "athlete"}
              bearing={cameraBearing}
              onPress={() => followChipPress.current?.()}
            />
          ),
        }
      : {}),
  };
  const publishedOptions = <FieldArenaChromeStack slots={mapChromeSlots} />;
  useEffect(() => {
    if (!onMapChromeChange) return;
    onMapChromeChange(mapChromeSlots);
    return () => onMapChromeChange(null);
  }, [onMapChromeChange, flat, sharedLane, skipDeadspots, minimapVisible, Boolean(onToggleSkipDeadspots), Boolean(onToggleMinimap), mapFollowing, followAthleteName, onFollowChipPress != null, cameraBearing]);
  const replayMarkerPriority = new Map(syncReplayMarkers
    ? [...scene.callouts].sort((a, b) => a.metres - b.metres || a.id.localeCompare(b.id))
      .map((lane, index) => [lane.id, lane.id === selectedId ? scene.callouts.length : index] as const)
    : []);
  // Fabric reorders native marker views when child order changes. Keep
  // their identity and order independent of the live standings.
  const replayCallouts = syncReplayMarkers || isFuelingCourse
    ? [...scene.callouts].sort((a, b) => a.id.localeCompare(b.id))
    : scene.callouts;
  // Replay gestures can start over a portrait on either native platform.
  const trackMarkerTouches = syncReplayMarkers;
  const stopMarkerTouch = trackMarkerTouches ? undefined : (event: { stopPropagation: () => void }) => event.stopPropagation();
  const canPressMarker = () => !trackMarkerTouches || !mapUserGesture.current || (!multipleTouches.current && !releasedByPan.current);
  const selectMarker = (id: string) => {
    if (canPressMarker()) onSelect(id);
  };
  const renderCallouts = () => !queuedStart ? replayCallouts.filter(lane =>
    !hiddenIds.includes(lane.id) && (!nativeFuel || lane.id !== selectedId),
  ).map(lane => {
    const selected = lane.id === selectedId;
    const surge = selected ? liquidSurge : undefined;
    const isSelected = syncReplayMarkers && lane.id === scene.selected?.id;
    const priority = syncReplayMarkers ? replayMarkerPriority.get(lane.id) : (surge ? undefined : selected ? 1 : 0);
    let anchor = { x: 0.5, y: 0.5 };
    let content;
    if (surge) {
      content = <CourseLiquidAvatar surge={surge} width={mapWidth} pitchDeg={pose.current.pitch}
        name={lane.name} avatarUrl={lane.avatarUrl} />;
    } else {
      const detail = courseAthleteDetail(displayLanes, lane, unit);
      const expanded = selected || (!positionLock && lane.id === replay?.nearestId);
      const nodeRadius = coursePortraitRadius(cameraZoom, selected);
      const pad = Math.max(28, Math.ceil(athleteNodeDiameter(nodeRadius, lane.mystery, selected) / 2) + 4);
      const displayScale = lane.mystery ? 0.8 : selected ? COURSE_MARKER_SELECTED_SCALE : 1;
      const topHeadroom = Math.max(pad, Math.ceil(COURSE_MARKER_GROUND_CLEARANCE + nodeRadius * displayScale * 2 + 12));
      const boxWidth = pad * 2;
      const boxHeight = topHeadroom + 14;
      const avatarCenterY = topHeadroom + courseMarkerCenterOffsetY(nodeRadius, displayScale);
      anchor = { x: pad / boxWidth, y: topHeadroom / boxHeight };
      const show3dModelHere = stylizedHybrid && !flat && cameraZoom >= 15.6;
      content = (
        <View collapsable={false} pointerEvents="box-none" style={{ width: boxWidth, height: boxHeight }}>
          {!show3dModelHere ? (
            <Svg width={boxWidth} height={boxHeight} pointerEvents="none"><G transform={`translate(${pad} ${topHeadroom})`}>
              <AthleteNode spherical={!flat} anchorMode="shadow" hideCard nodeRadius={nodeRadius} mapOverlay lane={lane} x={lane.callout.left ? -140 : 12} y={lane.callout.y} detail={detail} expanded={expanded} selected={selected} gold={selected} prefix={`${prefix}-${lane.id}`} />
            </G></Svg>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`Focus ${lane.name}, ${detail}`} hitSlop={8} onTouchStart={stopMarkerTouch} onPress={() => selectMarker(lane.id)} style={{ position: "absolute", left: 0, top: Math.max(0, avatarCenterY - pad), width: pad * 2, height: pad * 2, borderRadius: pad }} />
        </View>
      );
    }
    return (
      <MarkerView key={lane.id} coordinate={lane.coordinate} isSelected={isSelected} priority={priority}
        anchor={anchor} allowOverlap allowOverlapWithPuck allowZElevate={false}>
        {content}
      </MarkerView>
    );
  }) : null;
  const onFuelMode = fuelPlayback?.onMode;
  useLayoutEffect(() => {
    onFuelMode?.(nativeFuel && ready && active);
  }, [onFuelMode, nativeFuel, ready, active]);
  const fuelEpoch = fuelPlayback?.position.epoch;
  const fuelSeek = fuelPlayback?.position.progress;
  const fuelSpeed = fuelPlayback?.speed;
  const fuelPlaying = fuelPlayback?.playing;
  const fuelControl = useMemo(() => nativeFuel && ready && active && fuelEpoch !== undefined &&
    fuelSeek !== undefined && fuelSpeed !== undefined ? [
      fuelEpoch, fuelSeek, fuelSpeed, fuelPlaying ? 1 : 0, flat ? 1 : 0,
    ] : undefined, [nativeFuel, ready, active, fuelEpoch, fuelSeek, fuelSpeed, fuelPlaying, flat]);
  const hybridDark = lightPreset === "night";
  const styleImportConfig = useMemo(
    () =>
      stylizedHybrid
        ? {
            ...(hybridBasemapConfig(hybridDark) as Record<string, string | number | boolean>),
            lightPreset,
            show3dFacades: richBasemap,
            show3dTrees: richBasemap,
          }
        : {
            lightPreset,
            show3dObjects: richBasemap,
            show3dBuildings: richBasemap,
            show3dLandmarks: richBasemap,
            show3dFacades: richBasemap,
            show3dTrees: richBasemap,
            showHdRoads: richBasemap,
            showIndoor: richBasemap,
            showLandmarkIcons: richBasemap,
          },
    [stylizedHybrid, hybridDark, lightPreset, richBasemap],
  );
  const hybridLayers = useMemo(() => {
    if (!stylizedHybrid) return [];
    const origin = course.coordinates[0]!;
    return buildHybridBuildingLayers(origin[0], origin[1], {
      dark: hybridDark,
      nearZoom: 14.5,
      staticSprites: HYBRID_STATIC_SPRITE_COUNTS,
    });
  }, [stylizedHybrid, course, hybridDark]);
  useEffect(() => {
    if (!stylizedHybrid || flat === initialFlat) return;
    setFlat(initialFlat);
    if (ready) {
      controller.dimension(initialFlat ? "2d" : "3d", !positionLock);
      if (positionLock) {
        const pitch = initialFlat ? 0 : chasePitch;
        pose.current = { ...pose.current, pitch };
        ref.current?.setCamera({ pitch, animationDuration: reduced ? 0 : 280 });
      }
    }
  }, [stylizedHybrid, initialFlat, flat, ready, controller, positionLock, chasePitch, reduced]);
  return <View style={{ flex: 1, minHeight: 0 }} onLayout={({ nativeEvent }) => {
    mapHeight.current = nativeEvent.layout.height;
    if (isFuelingCourse && nativeEvent.layout.width > 0) {
      setMapWidth(nativeEvent.layout.width);
      updateReplayFollow.current?.();
    }
    if (queuedStart || initialized.current || restored.current || replay || mapUserGesture.current) return;
    pose.current.zoom = courseInitialZoom(pose.current.center[1], nativeEvent.layout.height, pose.current.pitch) - (onSnapshot ? 0.8 : 0);
    setCameraZoom(pose.current.zoom);
    if (ready) ref.current?.setCamera({ centerCoordinate: pose.current.center, zoomLevel: pose.current.zoom, pitch: pose.current.pitch, heading: pose.current.bearing, animationDuration: 0 });
  }}>
    <GestureDetector gesture={mapPanGesture}><View collapsable={false} style={{ flex: 1 }}><MapView ref={mapRef} accessibilityLabel="Geographic race course. Drag to explore; pinch to zoom." zoomEnabled maxPitch={85} scrollEnabled={positionLock || !replay} gestureSettings={gestureSettings} fuelPlan={fuelPlan} fuelControl={fuelControl} rotateEnabled={positionLock ? !flat : !replay} pitchEnabled={positionLock ? !flat : !replay} style={{ flex: 1 }} styleURL="mapbox://styles/mapbox/standard" logoEnabled={!onSnapshot} attributionEnabled={false}
      onTouchStart={beginMapUserGesture}
      onTouchMove={updateMapUserGesture}
      onTouchEnd={endMapUserGesture}
      onTouchCancel={event => endMapUserGesture(event, true)}
      logoPosition={{ top: -12, right: 12 }}
      attributionPosition={{ top: -12, right: 96 }}
      scaleBarEnabled={!onSnapshot && (!positionLock || sheetMinimum > 0)}
      scaleBarPosition={{ bottom: Math.max(insets.bottom, sheetMinimum) + 10 - insets.bottom, left: Math.max(16, dimensions.width - 196) }}
      onDidFinishLoadingStyle={unit === "steps" ? () => {
        cameraReady.current = true;
        setReady(true);
      } : undefined}
      onDidFinishLoadingMap={() => {
        setReady(true);
        setError("");
        const p = pose.current;
        cameraReady.current = true;
        if (replay && !onSnapshot && !reported.current) {
          reported.current = true;
          onReady?.();
        }
        if (onSnapshot) {
          if (queuedStart) {
            ref.current?.setCamera({ centerCoordinate: p.center, zoomLevel: p.zoom, pitch: p.pitch, heading: p.bearing, animationDuration: 0 });
          } else {
            controller.overview({ coordinates: course.coordinates });
          }
          snapshotFramed.current = true;
        } else if (!replay && isValidPose(p)) {
          ref.current?.setCamera({ centerCoordinate: p.center, zoomLevel: p.zoom, pitch: p.pitch, heading: p.bearing, animationDuration: 0 });
        }
      }}
      onMapLoadingError={event => {
        const message = typeof event?.error === "string" ? event.error : "";
        const rateLimited = message.includes("429") || /too many requests/i.test(message);
        if (!ready || event?.type === "style") {
          if (!rateLimited) setError("The map could not load. Check your connection and Mapbox access.");
        } else if (!rateLimited) {
          console.warn("[CourseMap] non-critical map loading error", event);
        }
        if (!reported.current) { reported.current = true; onReady?.(); }
      }}
      onMapIdle={() => { if (ready && onSnapshot && snapshotFramed.current && mapRef.current && !snapshotTaken.current && !snapshotPending.current) { snapshotPending.current = true; void mapRef.current.takeSnap(true).then(uri => { if (uri) { snapshotTaken.current = true; onSnapshot(uri); } }).catch(() => {}).finally(() => { snapshotPending.current = false; }); } if (ready && (initialized.current || replay || unit === "steps") && !reported.current) { reported.current = true; onReady?.(); } }}
    >
      <StyleImport
        id="basemap"
        existing
        config={styleImportConfig}
      />
      {stylizedHybrid ? (
        <>
          <Images images={HYBRID_FACADE_IMAGES} />
          <VectorSource id="houses" url="mapbox://mapbox.mapbox-streets-v8">
            {hybridLayers.map((layer) => (
              <FillExtrusionLayer
                key={layer.id}
                id={layer.id}
                sourceLayerID={layer["source-layer"]}
                minZoomLevel={layer.minzoom}
                maxZoomLevel={layer.maxzoom ?? 24}
                filter={layer.filter as never}
                style={{
                  fillExtrusionBase: layer.paint["fill-extrusion-base"] as never,
                  fillExtrusionHeight: layer.paint["fill-extrusion-height"] as never,
                  ...(layer.paint["fill-extrusion-color"] !== undefined
                    ? { fillExtrusionColor: layer.paint["fill-extrusion-color"] as never }
                    : {}),
                  ...(layer.paint["fill-extrusion-pattern"] !== undefined
                    ? { fillExtrusionPattern: layer.paint["fill-extrusion-pattern"] as never }
                    : {}),
                  ...(layer.paint["fill-extrusion-ambient-occlusion-intensity"] !== undefined
                    ? {
                        fillExtrusionAmbientOcclusionIntensity:
                          layer.paint["fill-extrusion-ambient-occlusion-intensity"] as never,
                      }
                    : {}),
                  ...(layer.paint["fill-extrusion-base-alignment"] !== undefined
                    ? {
                        fillExtrusionBaseAlignment:
                          layer.paint["fill-extrusion-base-alignment"] as never,
                      }
                    : {}),
                }}
              />
            ))}
          </VectorSource>
          {!flat ? (
            <HybridRacersLayer
              course={course}
              callouts={scene.callouts}
              userId={user?.id}
              active={active}
              visible={cameraZoom >= 15.6}
              closeUp={cameraZoom >= 16.3}
              reduced={Boolean(reduced)}
              replayActive={Boolean(replayActive)}
            />
          ) : null}
        </>
      ) : null}
      {isFuelingCourse ? (
        <RasterDemSource id="fuel-terrain" url="mapbox://mapbox.mapbox-terrain-dem-v1" tileSize={512}>
          <Terrain exaggeration={1} />
        </RasterDemSource>
      ) : null}
      <Camera minZoomLevel={0} maxZoomLevel={COURSE_MAX_ZOOM} ref={ref} defaultSettings={queuedStart ? queuedCameraDefaults.current : { centerCoordinate: pose.current.center, zoomLevel: pose.current.zoom, pitch: pose.current.pitch, heading: pose.current.bearing, ...(cameraPadding ? { padding: cameraPadding } : {}) }} />
      <CameraGestureObserver onCameraChanged={({ nativeEvent }) => {
        if (nativeEvent.gestures?.fuelReplayClock && !nativeFuelAvailable) setNativeFuelAvailable(true);
        if (nativeEvent.gestures?.fuelReplayFailed) setNativeFuelFailed(true);
        const progress = nativeEvent.gestures?.fuelReplayProgress;
        const epoch = nativeEvent.gestures?.fuelReplayEpoch;
        if (nativeFuel && progress !== undefined && progress >= 0 && epoch !== undefined) {
          fuelPlayback?.onProgress(progress, epoch);
        }
        if (syncReplayFollow && nativeEvent.gestures?.isReplayPan) releasePan.current();
        if (!cameraReady.current && !nativeEvent.properties?.isUserInteraction) return;
        const p = nativeEvent.properties;
        if (!p || !p.center || !Array.isArray(p.center)) return;
        if ((Math.abs(p.center[0]) < 1e-6 && Math.abs(p.center[1]) < 1e-6) || Number.isNaN(p.center[0]) || Number.isNaN(p.center[1])) return;
        if (!Number.isFinite(p.zoom) || p.zoom < 0) return;
        const changedHeading = Math.abs(shortestHeadingDelta(pose.current.bearing, p.heading)) > 2;
        const changedOrientation = Math.abs(p.pitch - pose.current.pitch) > 0.1 ||
          Math.abs(shortestHeadingDelta(pose.current.bearing, p.heading)) > 0.1;
        if (p.isUserInteraction && (Math.abs(p.zoom - pose.current.zoom) > 0.001 || changedOrientation)) {
          multipleTouches.current = true;
          cancelPanConfirmation();
          if (isFuelingCourse) fuelHeading.current = null;
          if (isFuelingCourse && passZoom.current && mapTouching.current && Math.abs(p.zoom - pose.current.zoom) > 0.001) {
            passZoom.current.interrupted = true;
          }
          if (!syncReplayFollow && changedHeading && mapUserGesture.current) {
            autoHeading.current = false;
            cancelHeadingFrame();
          }
        }
        pose.current = { center: [p.center[0], p.center[1]], zoom: p.zoom, pitch: p.pitch, bearing: p.heading };
        onCameraTickRef.current?.();
        if (p.isUserInteraction || (!nativeFuel && (!isFuelingCourse || !passZoom.current))) {
          setCameraZoom(prev => (queuedStart || Math.abs(prev - p.zoom) >= 0.05 ? p.zoom : prev));
        }
        setCameraBearing(prev => (Math.abs(shortestHeadingDelta(prev, p.heading)) >= 1 ? p.heading : prev));
        if (!replay && !onSnapshot) { rememberedCameras.set(cameraKey, pose.current); if (controller.courseMetres !== null) rememberedProgress.set(cameraKey, controller.courseMetres); else rememberedProgress.delete(cameraKey); }
        if (replay && p.isUserInteraction && mapUserGesture.current) replayZoom.current = p.zoom;
        if (!positionLock && !replay && controller.following && p.isUserInteraction && mapUserGesture.current) {
          if (mapUserGestureTimer.current) clearTimeout(mapUserGestureTimer.current);
          mapUserGesture.current = false;
          mapGestureTouches.current = 0;
          mapUserGestureTimer.current = null;
          controller.interrupt();
          onFollowChange?.(false);
        }
      }} />
      {!competeTrailShape && !isFuelingCourse && replayActive && replayRemainingRoute ? (
        <ShapeSource key="replay-remaining" id="replay-remaining" shape={replayRemainingRoute}>
          <LineLayer id="replay-remaining-line" slot="top" belowLayerID="completed-line" style={{
            lineColor: "#637985", lineOpacity: 0.42, lineWidth: routeLineWidth,
            lineEmissiveStrength: 1, lineCap: "round", lineJoin: "round",
          }} />
        </ShapeSource>
      ) : null}
      {!competeTrailShape && !isFuelingCourse && !replayActive && baselineShape.features.length ? (
        <ShapeSource id="course-baseline" shape={baselineShape}>
          <LineLayer
            id="course-baseline-line"
            slot="top"
            belowLayerID={highlightCourse ? undefined : "completed-line"}
            style={{
              lineColor: highlightCourse ? MEDAL_GOLD.srgb : appearanceColors.ink,
              lineOpacity: highlightCourse ? 0.92 : 0.28,
              lineWidth: routeLineWidth,
              lineEmissiveStrength: 1,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        </ShapeSource>
      ) : null}
      {competeTrailShape ? (
        <ShapeSource key="compete-replay-route" id="compete-replay-route" shape={competeTrailShape} lineMetrics tolerance={0}>
          <LineLayer
            key="compete-replay-baseline"
            id="compete-replay-baseline"
            slot="top"
            style={competeBaselineStyle}
          />
          <LineLayer
            key="compete-replay-painted"
            id="compete-replay-painted"
            slot="top"
            style={competeTrailStyle}
          />
        </ShapeSource>
      ) : !isFuelingCourse ? <ShapeSource key="completed" id="completed" shape={visibleTrails}>
        <LineLayer
          key="completed-line"
          id="completed-line"
          slot="top"
          style={{
            lineColor: replayActive ? MEDAL_GOLD.srgb : ["get", "color"],
            lineOpacity: 1,
            lineEmissiveStrength: 1,
            lineSortKey: ["get", "priority"],
            lineWidth: routeLineWidth,
            lineCap: "round",
            lineJoin: "round",
          }}
        />
      </ShapeSource> : null}
      {liquidSurge && routePosition ? (
        <CourseLiquidRoute course={course} position={routePosition} surge={liquidSurge} scrimColor={appearanceColors.muted}
          trimDistances={trimDistances} nativePlayback={nativeFuel} />
      ) : null}
      {!onSnapshot && queuedStart ? startMarkers.map(({ lane, selected, nodeRadius, width }) => {
        const offset = (startX + width / 2) * startLineMetresPerUnit;
        startX += width;
        const coordinate = raceCourseStartCoordinate(course, offset);
        return (
          <MarkerView key={lane.id} coordinate={coordinate} anchor={{ x: 0.5, y: 0.5 }} allowOverlap allowOverlapWithPuck allowZElevate={false} priority={-1}>
            <View collapsable={false} style={{ width, height: startHeight }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Focus ${lane.name}`} onTouchStart={event => event.stopPropagation()} onPress={() => onSelect(lane.id)} style={{ width, height: startHeight }}>
                <Svg width={width} height={startHeight} pointerEvents="none">
                  <G transform={`translate(${width / 2} ${startHeight / 2})`}>
                    <AthleteNode spherical={!flat} lane={lane} x={0} y={0} detail="" nodeRadius={nodeRadius} selected={selected} prefix={`${prefix}-${lane.id}`} />
                  </G>
                </Svg>
              </Pressable>
            </View>
          </MarkerView>
        );
      }) : null}
      {!onSnapshot && startCheckerShape ? (
        <ShapeSource id="course-start-checker" shape={startCheckerShape}>
          <FillLayer
            id="course-start-checker-fill"
            slot="top"
            style={{
              fillColor: ["get", "fill"],
              fillOpacity: 1,
              fillEmissiveStrength: 1,
            }}
          />
        </ShapeSource>
      ) : null}
      {!onSnapshot && startLabelShape ? (
        <ShapeSource id="course-start-label" shape={startLabelShape}>
          <SymbolLayer
            id="course-start-label-text"
            slot="top"
            style={{
              textField: ["get", "label"],
              textFont: ["DIN Pro Bold", "Arial Unicode MS Bold"],
              textSize: benchmarkLabelTextSize,
              textColor: appearanceColors.ink,
              textHaloColor: "#ffffff",
              textHaloWidth: 1.8,
              textEmissiveStrength: 1,
              textPitchAlignment: "map",
              textRotationAlignment: "map",
              textRotate: ["get", "bearing"],
              textAnchor: "bottom",
              textOffset: [0, -0.45],
              textAllowOverlap: true,
              textIgnorePlacement: true,
            }}
          />
        </ShapeSource>
      ) : null}
      {showRaceBenchmarks && finishBenchmarkCoordinate ? (
        <MarkerView
          key="course-finish-benchmark"
          coordinate={finishBenchmarkCoordinate}
          anchor={goalPinAnchor}
          allowOverlap
          allowOverlapWithPuck
          allowZElevate={false}
        >
          <CourseGoalPin zoom={cameraZoom} label={goalLabel ?? "Goal"} reached={goalReached} />
        </MarkerView>
      ) : null}
      {!reduced && replay ? replay.passEffects.filter(pass => !hiddenIds.includes(pass.id)).map(pass => {
        const lane = scene.callouts.find(lane => lane.id === pass.id);
        if (!lane) return null;
        const loss = pass.kind === "loss";
        const strike = !loss && pass.style === "sky-strike";
        const height = Math.max(108, dimensions.height);
        return (
          <MarkerView key={`pass-${pass.id}`} coordinate={lane.coordinate}
            anchor={{ x: .5, y: strike ? height / (height + SKY_STRIKE_PADDING) : .5 }} allowOverlap allowOverlapWithPuck>
            {strike ? <PassEffectSkyStrike key={pass.seq} height={height} /> : <PassEffectPulse
              loss={loss}
              strength={pass.strength}
              seq={pass.seq}
              mutedColor={appearanceColors.muted}
              primaryColor={appearanceColors.actionPrimary}
              highlightColor={appearanceColors.actionHighlight}
              openRing={!loss && (pass.style === "gold-pulse" || isFuelingCourse)}
            />}
          </MarkerView>
        );
      }) : null}
      {nativeFuel && routePosition ? (
        <Images>
          <MapImage ref={fuelImage} name="fuel-replay-portrait">
            <UserAvatar src={routePosition.avatarUrl} name={routePosition.name} size={Math.round(mapWidth * 0.14)}
              highlight="gold" onLoadEnd={() => fuelImage.current?.refresh()} />
          </MapImage>
        </Images>
      ) : null}
      {!onSnapshot ? renderCallouts() : null}
    </MapView></View></GestureDetector>
    {!onSnapshot ? <MapAttribution bottom={Math.max(insets.bottom, sheetMinimum) + 8} /> : null}
    {error ? <Text accessibilityRole="alert" style={{ ...textStyle("body"), color: appearanceColors.ink, position: "absolute", left: 8, right: 8, bottom: controlsBottom + 136, padding: 12, borderRadius: 12, backgroundColor: appearanceColors.surfaceCard }}>{error}</Text> : null}
    {!onMapChromeChange && optionsTop != null ? <FieldOverlayView hidden={overlaysHidden} onTouchStart={event => event.stopPropagation()} style={{ position: "absolute", top: optionsTop, right: 12 }}>
      {publishedOptions}
    </FieldOverlayView> : null}
  </View>;
}
