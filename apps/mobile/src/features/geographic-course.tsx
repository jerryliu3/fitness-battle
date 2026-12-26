import { Component, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { useThemeColors } from "../theme";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { isGeographicCourseMapUnit, type CourseReplayFrame, type CourseDistanceTarget, type FieldMapChromeSlot, type RaceCourse, type ArenaSceneLane } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { AppText, textStyle } from "../ui/section";
import { useCompetitionTimeline } from "./competition-timeline-context";
import { DeferredCourseMap as CourseMap, nativeCourseMapAvailable } from "./deferred-course-map";
import type { CourseAthleteProjection, CourseCameraPadding } from "../ui/course-map";
import type { CourseLiquidSurgeFrame } from "../ui/course-liquid-surge";

class MapBoundary extends Component<{ children: ReactNode; onError?: () => void }, { failed: boolean; missingNative: boolean }> {
  state = { failed: false, missingNative: false };
  static getDerivedStateFromError(error: Error) { return { failed: true, missingNative: /(?:RNMBX|RNMapbox).*(?:not found|not registered|not available)|native module.*(?:null|not found)|TurboModuleRegistry.*(?:RNMBX|RNMapbox)/i.test(error.message) }; }
  componentDidCatch() { this.props.onError?.(); }
  render() { return this.state.failed ? <AppText role="body">{this.state.missingNative ? "This app build is missing native map support. Install the latest build." : "This course could not open. Return to Compete and try again."}</AppText> : this.props.children; }
}

/** Presentation-only scene. The field/replay host owns the weekly course. */
export function GeographicCourse({ presentationActive = true, trackBootLoading = true, allowNonGpsUnit = false, cardSessionKey, initialFlat, onFlatChange, onFollowChange, mapFollowing, onFollowChipPress, followAthleteName, onReady, onSnapshot, replay, replayPlaying, scrubbing, skipDeadspots, onToggleSkipDeadspots, minimapVisible, onToggleMinimap, lanes, highlightCourse = false, hiddenIds = [], unit, selectedId, focusRequest, onSelect, course, error = "", onRetry, controlsBottom = 8, overlaysHidden = false, optionsTop, onMapChromeChange, distanceTarget, finishRouteMetres = null, goalLabel = null, goalReached = false, setPlaybackBlocked, cameraPitch, cameraPadding, projectAthleteRef, onCameraTick, fitRequest, lightPresetOverride, liquidSurge, stylizedHybrid }: {
  presentationActive?: boolean;
  trackBootLoading?: boolean;
  allowNonGpsUnit?: boolean;
  onReady?: () => void; onSnapshot?: (uri: string) => void; replay?: CourseReplayFrame; replayPlaying?: boolean; scrubbing?: boolean; skipDeadspots?: boolean; onToggleSkipDeadspots?: () => void; minimapVisible?: boolean; onToggleMinimap?: () => void; hiddenIds?: readonly string[]; lanes: ArenaSceneLane[]; highlightCourse?: boolean; unit: string; selectedId: string; focusRequest: number; onSelect(id: string): void;
  cardSessionKey?: string | number | boolean;
  initialFlat?: boolean; onFlatChange?: (flat: boolean) => void; onFollowChange?: (following: boolean) => void;
  mapFollowing?: boolean; onFollowChipPress?: () => void; followAthleteName?: string;
  distanceTarget?: CourseDistanceTarget | null;
  finishRouteMetres?: number | null;
  goalLabel?: string | null;
  goalReached?: boolean;
  setPlaybackBlocked?: (owner: symbol, blocked: boolean) => void;
  course: RaceCourse | null; error?: string; onRetry?: () => void; controlsBottom?: number; overlaysHidden?: boolean; optionsTop?: number | null;
  onMapChromeChange?: (slots: Partial<Record<FieldMapChromeSlot, ReactNode>> | null) => void;
  liquidSurge?: CourseLiquidSurgeFrame;
  cameraPitch?: number;
  cameraPadding?: CourseCameraPadding;
  projectAthleteRef?: MutableRefObject<((coord: [number, number]) => Promise<CourseAthleteProjection | null>) | null>;
  onCameraTick?: () => void;
  fitRequest?: number;
  lightPresetOverride?: "dawn" | "day" | "dusk" | "night";
  stylizedHybrid?: boolean;
}) {
  const c = useThemeColors();
  const timeline = useCompetitionTimeline();
  const blockPlayback = setPlaybackBlocked ?? timeline?.setPlaybackBlocked;
  const owner = useRef(Symbol("course map"));
  const [settledCourse, setSettledCourse] = useState<RaceCourse | null>(null);
  const settled = Boolean(course && course === settledCourse);
  const waitsForMap = unit === "steps" && presentationActive && !onSnapshot &&
    nativeCourseMapAvailable && Boolean(mobileEnv.mapboxAccessToken) && !error && !settled;
  useLayoutEffect(() => {
    const id = owner.current;
    if (!waitsForMap || !blockPlayback) return;
    blockPlayback(id, true);
    return () => blockPlayback(id, false);
  }, [waitsForMap, blockPlayback]);
  const prepared = () => { setSettledCourse(course); onReady?.(); };

  if (!allowNonGpsUnit && !isGeographicCourseMapUnit(unit)) return null;
  return <View style={{ flex: 1, minHeight: 0 }}>
    {!mobileEnv.mapboxAccessToken ? (
      <View style={{ flex: 1, minHeight: 0, justifyContent: "center", alignItems: "center", padding: 24 }}>
        <Text style={[textStyle("body"), { color: c.ink, textAlign: "center" }]}>
          Mapbox access is not configured for this build.
        </Text>
      </View>
    ) : !course ?
      <View style={{ flex: 1, minHeight: 0, justifyContent: "center", alignItems: "center", padding: 16, gap: 12, backgroundColor: "#0b242c" }}>
        {!error && <ActivityIndicator size="large" color={c.tennis} />}
        <Text style={[textStyle("body"), { color: c.white }]}>
          {error || "Loading this competition’s course…"}
        </Text>
        {error && onRetry && <Pressable accessibilityRole="button" onPress={onRetry} hitSlop={8}><Text style={[textStyle("label"), { color: c.tennis }]}>Retry course</Text></Pressable>}
      </View> :
      <MapBoundary onError={prepared}><CourseMap stylizedHybrid={stylizedHybrid} presentationActive={presentationActive} cardSessionKey={cardSessionKey} initialFlat={initialFlat} onFlatChange={onFlatChange} onFollowChange={onFollowChange} mapFollowing={mapFollowing} onFollowChipPress={onFollowChipPress} followAthleteName={followAthleteName} key={course.name + course.length} course={course} replay={replay} replayPlaying={replayPlaying} scrubbing={scrubbing} skipDeadspots={skipDeadspots} onToggleSkipDeadspots={onToggleSkipDeadspots} minimapVisible={minimapVisible} onToggleMinimap={onToggleMinimap} onReady={prepared} onSnapshot={onSnapshot} lanes={lanes} highlightCourse={highlightCourse} hiddenIds={hiddenIds} unit={unit} selectedId={selectedId} focusRequest={focusRequest} onSelect={onSelect} distanceTarget={distanceTarget} finishRouteMetres={finishRouteMetres} goalLabel={goalLabel} goalReached={goalReached} controlsBottom={controlsBottom} overlaysHidden={overlaysHidden} optionsTop={optionsTop} onMapChromeChange={onMapChromeChange} cameraPitch={cameraPitch} cameraPadding={cameraPadding} projectAthleteRef={projectAthleteRef} onCameraTick={onCameraTick} fitRequest={fitRequest} lightPresetOverride={lightPresetOverride} liquidSurge={liquidSurge} /></MapBoundary>}

  </View>;
}
