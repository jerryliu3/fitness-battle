import { createThemedStyles, useThemedStyles, useThemeColors } from "../theme";
import { useReducedMotion } from "./use-reduced-motion";
import { AppText, textStyle } from "./section";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { MEDAL_GOLD, activityRoute, formatClockTime, normalizeRouteReplay, routeReplayAt, sportById, syncReviewMetrics, type CompeteState, type SyncReviewMetric, type RouteReplaySample, type Activity } from "@fitness-battle/shared";
import { ActivityFocusedReport, formatSpeedOrPace } from "../features/activity-focused-report";
import { LayersMenu } from "./course-options";
import { AppIcon, type AppIconName } from "./app-icon";
import { FocusButton } from "./focus";
import { MaterialBack } from "./material-back";
import { CompeteSheet } from "./compete-sheet";
import { RouteStaticPreview } from "./route-static-preview";
import { RouteTimelapse, type RoutePlaybackController, type RoutePlaybackState } from "./route-timelapse";
import { useReplayScrubber } from "./use-replay-scrubber";
import { SettingsToggleRow } from "./settings-toggle-row";

import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../lib/auth";
import { readActivityReplay } from "../lib/prefetch-activity-replay";


/** Saved activities open the same player that Sync Review embeds. */
export function ActivityRoute({ activity, state, milestone = false, units = "metric", dateLabel, history, onRemove }: {
  activity?: Activity;
  state?: CompeteState;
  milestone?: boolean;
  dateLabel?: string;
  history?: readonly Activity[];
  units?: ActivityReplayUnits;
  onRemove?: (id: string) => void;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const coordinates = activityRoute(activity);
  if (!activity || !coordinates) return null;
  return (
    <View style={{ gap: 12 }}>
      {activity.id.startsWith("local-route-") && <AppText role="caption">Local file preview · original activity date · Open only</AppText>}
      {milestone && <AppText role="caption">Full activity route · the record segment is not identified.</AppText>}
      <RouteStaticPreview coordinates={coordinates} height={220} strokeColor={MEDAL_GOLD.srgbHex} playLabel="Explore"
        onPress={() => setOpen(true)} />
      {open && <Modal visible presentationStyle="fullScreen" animationType={reduced ? "none" : "fade"} onRequestClose={() => setOpen(false)}>
        <SafeAreaProvider style={{ flex: 1 }}>
          <ActivityReplay
            key={activity.id}
            activity={activity}
            state={state}
            units={units}
            history={history}
            dateLabel={dateLabel}
            onRemove={onRemove ? (id) => { setOpen(false); onRemove(id); } : undefined}
            onClose={() => setOpen(false)}
          />
        </SafeAreaProvider>
      </Modal>}
    </View>
  );
}

type ActivityReplayUnits = "us" | "metric";
const PLAYBACK_DOCK_HEIGHT = 128;
const REPLAY_SPEEDS = [1, 2, 4] as const;

export function ActivityReplay({ activity, state: stateProp, units, open = true, onClose, backLabel = "Back to activity", dateLabel, history = [], onRemove, backAction }: {
  activity: Activity;
  state?: CompeteState;
  units: ActivityReplayUnits;
  open?: boolean;
  onClose: () => void;
  backLabel?: string;
  backAction?: MutableRefObject<(() => void) | null>;
  dateLabel?: string;
  history?: readonly Activity[];
  onRemove?: (id: string) => void;
}) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const controller = useRef<RoutePlaybackController | null>(null);
  const [state, setState] = useState<RoutePlaybackState>({
    isPlaying: false, isFinished: false, progress: 0, currentDistanceKm: 0, totalDistanceKm: activity.distanceM / 1000, isRecordingVideo: false,
  });
  const [speed, setSpeed] = useState<(typeof REPLAY_SPEEDS)[number]>(1);
  const [unavailable, setUnavailable] = useState(false);
  const [sheetIndex, setSheetIndex] = useState<0 | 1 | 2>(0);
  const [snapRequest, setSnapRequest] = useState<{ index: 0 | 1 | 2; seq: number } | null>(null);
  const [routeSamples, setRouteSamples] = useState<RouteReplaySample[]>(() => activity.routeReplay ?? []);
  const hasRoute = Boolean(activityRoute(activity));
  const canPlay = hasRoute && !unavailable;
  const dockHeight = canPlay ? PLAYBACK_DOCK_HEIGHT + insets.bottom : 0;
  const durationMs = Math.round(12000 / speed);

  useEffect(() => {
    setRouteSamples(activity.routeReplay ?? []);
  }, [activity.id, activity.routeReplay]);

  useEffect(() => {
    if (!open) controller.current?.pause();
  }, [open]);

  const snapSheet = useCallback((index: 0 | 1 | 2) => {
    setSnapRequest(prev => ({ index, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (unavailable) snapSheet(2);
  }, [unavailable, snapSheet]);

  const stepBack = useCallback(() => {
    if (unavailable || sheetIndex === 0) onClose();
    else snapSheet(sheetIndex === 2 ? 1 : 0);
  }, [unavailable, sheetIndex, onClose, snapSheet]);

  const dockGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .maxPointers(1)
      .activeOffsetY([-8, 8])
      .failOffsetX([-12, 12])
      .onEnd((event) => {
        "worklet";
        if (event.translationY < -14 || event.velocityY < -450) {
          scheduleOnRN(snapSheet, event.velocityY > -700 ? 1 : 2);
        }
      });
    const tap = Gesture.Tap()
      .maxDistance(8)
      .onEnd((_, success) => {
        "worklet";
        if (success) scheduleOnRN(snapSheet, 1);
      });
    return Gesture.Race(pan, tap);
  }, [snapSheet]);
  useEffect(() => {
    if (!backAction) return;
    backAction.current = stepBack;
    return () => { backAction.current = null; };
  }, [backAction, stepBack]);

  const header = <View style={{ gap: 4 }}>
    <AppText accessibilityRole="header" role="heading">{sportById(activity.sport).name}</AppText>
    {dateLabel && <AppText role="caption" secondary>{dateLabel}</AppText>}
  </View>;

  const liveSample = useMemo(
    () => (routeSamples.length ? routeReplayAt(routeSamples, state.progress) : null),
    [routeSamples, state.progress],
  );

  return (
    <View pointerEvents={open ? "auto" : "none"} accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
      style={[StyleSheet.absoluteFill, { backgroundColor: c.paper, opacity: open ? 1 : 0, zIndex: open ? 50 : 0 }]}>
      {hasRoute && <View pointerEvents={sheetIndex === 2 ? "none" : "auto"} accessibilityElementsHidden={sheetIndex === 2} importantForAccessibility={sheetIndex === 2 ? "no-hide-descendants" : "auto"} style={[StyleSheet.absoluteFill, sheetIndex === 2 && { opacity: 0 }]}>
        <ActivityReplayMap activity={activity} units={units} durationMs={durationMs} controllerRef={controller}
        onPlaybackState={setState} onRouteReplay={setRouteSamples} unavailable={unavailable} onUnavailable={() => setUnavailable(true)} />
      </View>}
      {sheetIndex < 2 && (
        <View style={{ position: "absolute", top: insets.top + 8, left: 16, zIndex: 100, elevation: 100 }}>
          <MaterialBack onPress={stepBack} label={backLabel} />
        </View>
      )}
      <CompeteSheet
        active={open}
        expandRequest={0}
        snapRequest={snapRequest}
        defaultIndex={0}
        bottomInset={dockHeight}
        fullPageTitle="Activity report"
        backLabel="Back"
        onFullPageBack={unavailable ? onClose : undefined}
        onIndexChange={setSheetIndex}
      >
        {!stateProp && header}
        {stateProp ? (
          <ActivityFocusedReport
            activity={activity}
            state={stateProp}
            routeReplay={routeSamples}
            replayProgress={state.progress}
            onSeekReplay={(p) => controller.current?.seek(p)}
            onRemove={onRemove ? (id) => { onClose(); onRemove(id); } : undefined}
          />
        ) : (
          <ActivitySummaryMetrics activity={activity} history={history} units={units} />
        )}
        {hasRoute && <AppText role="caption" secondary>
          Replay follows recorded GPS points. Playback speed is illustrative. Speed may be calculated from the recorded GPS interval.
        </AppText>}
        {!hasRoute && <AppText role="caption" secondary>No GPS route recorded</AppText>}
      </CompeteSheet>
      {canPlay && <View style={[styles.playbackDock, { height: dockHeight, paddingBottom: insets.bottom, backgroundColor: c.card }, sheetIndex === 2 && { borderTopLeftRadius: 0, borderTopRightRadius: 0 }]}>
        {sheetIndex === 0 ? <GestureDetector gesture={dockGesture}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel="Show activity details"
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={() => snapSheet(1)}
          >
            <View style={styles.dockHandle}>
              <View style={[styles.grip, { backgroundColor: c.muted }]} />
            </View>
            <DockTelemetryBar activity={activity} state={state} sample={liveSample} units={units} />
          </View>
        </GestureDetector> : <DockTelemetryBar activity={activity} state={state} sample={liveSample} units={units} />}
        <SheetReplayBar
          state={state}
          units={units}
          speed={speed}
          onCycleSpeed={() => {
            const idx = REPLAY_SPEEDS.indexOf(speed);
            setSpeed(REPLAY_SPEEDS[(idx + 1) % REPLAY_SPEEDS.length]!);
          }}
          controller={controller}
        />
      </View>}
    </View>
  );
}

function ActivityReplayMap({ activity, units, durationMs, onPlaybackState, onRouteReplay, controllerRef, unavailable, onUnavailable }: {
  activity: Activity;
  units: ActivityReplayUnits;
  durationMs: number;
  onPlaybackState: (state: RoutePlaybackState) => void;
  onRouteReplay?: (samples: RouteReplaySample[]) => void;
  controllerRef: MutableRefObject<RoutePlaybackController | null>;
  unavailable: boolean;
  onUnavailable: () => void;
}) {
  const s = useThemedStyles(sThemes);
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const playbackStartedFor = useRef<string | null>(null);
  const [fetched, setFetched] = useState<{ id: string; owner?: string; detailedPolyline?: string; samples: RouteReplaySample[] } | null>(null);
  const fetchedLine = fetched?.id === activity?.id && fetched?.owner === auth.user?.id ? fetched?.detailedPolyline : undefined;
  const coordinates = useMemo(
    () => activityRoute(activity ? { ...activity, detailedPolyline: fetchedLine ?? activity.detailedPolyline } : undefined),
    [activity?.summaryPolyline, activity?.detailedPolyline, fetchedLine],
  );
  const [mode, setMode] = useState<"2d-overview" | "3d-flyover">("2d-overview");
  // Prefetch detailed route samples immediately in background so replay is ready
  useEffect(() => {
    if (!activity || activity.routeReplay?.length || !auth.user || !auth.accessToken || auth.offlineMode) return;
    const id = activity.id;
    const owner = auth.user.id;
    let alive = true;
    void readActivityReplay(id, auth.accessToken)
      .then((body) => {
        if (alive) {
          setFetched({
            id,
            owner,
            // Replacing the route geometry resets the player's cursor and camera.
            detailedPolyline: playbackStartedFor.current !== id && typeof body.detailedPolyline === "string"
              ? body.detailedPolyline
              : undefined,
            samples: normalizeRouteReplay(body.routeReplay),
          });
        }
      })
      .catch(() => {
        /* Optional telemetry never prevents route playback. */
      });
    return () => {
      alive = false;
    };
  }, [activity?.id, activity?.routeReplay, auth.user?.id, auth.offlineMode, auth.accessToken]);

  const routeReplay =
    activity?.routeReplay?.length ? activity.routeReplay :
    (fetched?.id === activity?.id && fetched?.owner === auth.user?.id ? fetched?.samples : undefined);

  useEffect(() => {
    if (routeReplay?.length) onRouteReplay?.(routeReplay);
  }, [routeReplay, onRouteReplay]);

  if (!coordinates || !activity) return null;

  const switchImmersiveMode = () => {
    const next = mode === "3d-flyover" ? "2d-overview" : "3d-flyover";
    setMode(next);
    controllerRef?.current?.setMode(next);
  };

  const player = unavailable ? (
    <View style={s.unavailableBox}>
      <RouteStaticPreview coordinates={coordinates} width={window.width} height={window.height} strokeColor={MEDAL_GOLD.srgbHex} showPlayBadge={false} />
      <AppText role="caption" style={[s.unavailableCaption, { top: insets.top + 64 }]}>
        Route outline only. Interactive maps and flyovers are currently unavailable.
      </AppText>
    </View>
  ) : (
    <RouteTimelapse
      coordinates={coordinates}
      routeReplay={routeReplay ?? undefined}
      units={units}
      running={activity.sport === "running"}
      mode="2d-overview"
      durationMs={durationMs}
      hideControls
      hudInsets={{ top: insets.top + 8, bottom: PLAYBACK_DOCK_HEIGHT + insets.bottom }}
      onStateChange={state => {
        if (state.isPlaying || state.progress > 0) playbackStartedFor.current = activity.id;
        onPlaybackState(state);
      }}
      controllerRef={controllerRef}
      onUnavailable={onUnavailable}
      style={s.fullPlayer}
    />
  );

  return <View style={StyleSheet.absoluteFill}>
    {player}
    {!unavailable && (
      <View style={{ position: "absolute", top: insets.top + 8, right: 16, zIndex: 40 }}>
        <LayersMenu label="Route options" closeLabel="Close route options" estimatedHeight={56}>
          {({ close, runAfterDismiss }) => (
            <SettingsToggleRow label="Perspective view" value={mode === "3d-flyover"} onChange={() => {
              runAfterDismiss(switchImmersiveMode);
              close();
            }} />
          )}
        </LayersMenu>
      </View>
    )}
  </View>;

}

const styles = StyleSheet.create({
  playbackDock: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 31, paddingHorizontal: 16, justifyContent: "center", borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  dockHandle: { height: 28, alignItems: "center", justifyContent: "center" },
  grip: { width: 40, height: 4, borderRadius: 4 },
});

const sThemes = createThemedStyles(c => ({
  fullPlayer: { flex: 1, width: "100%", borderRadius: 0 },
  unavailableCaption: { position: "absolute", left: 16, right: 16, padding: 12, borderRadius: 12, backgroundColor: c.paper },
  unavailableBox: { flex: 1, alignItems: "center" },
}));

function DockTelemetryBar({
  activity,
  state,
  sample,
  units,
}: {
  activity: Activity;
  state: RoutePlaybackState;
  sample: RouteReplaySample | null;
  units: ActivityReplayUnits;
}) {
  const c = useThemeColors();
  const factor = units === "us" ? 1 / 1.609344 : 1;
  const distanceUnit = units === "us" ? "mi" : "km";
  const elapsedSec = sample?.elapsedSec ?? Math.round(state.progress * activity.movingSec);
  const currentDist = ((state.progress > 0 ? state.currentDistanceKm : 0) * factor).toFixed(2);
  const speedOrPaceLabel = formatSpeedOrPace(sample?.speedMps, activity.sport, units) ?? "—";
  const rateTitle = activity.sport === "cycling" ? "Speed" : "Pace";

  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4, paddingBottom: 6, gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ ...textStyle("caption"), color: c.muted }}>Elapsed</Text>
        <Text style={{ ...textStyle("label"), color: c.ink, fontVariant: ["tabular-nums"] }}>
          {formatClockTime(Math.round(elapsedSec))}
        </Text>
      </View>
      <View style={{ flex: 1, alignItems: "center" }}>
        <Text style={{ ...textStyle("caption"), color: c.muted }}>Distance</Text>
        <Text style={{ ...textStyle("label"), color: c.ink, fontVariant: ["tabular-nums"] }}>
          {`${currentDist} ${distanceUnit}`}
        </Text>
      </View>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        <Text style={{ ...textStyle("caption"), color: c.muted }}>{rateTitle}</Text>
        <Text style={{ ...textStyle("label"), color: c.ink, fontVariant: ["tabular-nums"] }}>
          {speedOrPaceLabel}
        </Text>
      </View>
    </View>
  );
}

function SheetReplayBar({ state, units, speed, onCycleSpeed, controller }: {
  state: RoutePlaybackState;
  units: ActivityReplayUnits;
  speed: number;
  onCycleSpeed: () => void;
  controller: { current: RoutePlaybackController | null };
}) {
  const c = useThemeColors();
  const resumeAfterScrub = useRef(false);
  const scrubProgress = useRef(0);
  const ready = state.totalDistanceKm > 0 && !state.isRecordingVideo;
  const factor = units === "us" ? 1 / 1.609344 : 1;
  const distanceUnit = units === "us" ? "mi" : "km";
  const seek = (progress: number) => {
    scrubProgress.current = progress;
    controller.current?.seek(progress);
  };
  const scrubber = useReplayScrubber({
    enabled: ready,
    onSeek: seek,
    onStart: () => {
      resumeAfterScrub.current = state.isPlaying;
      controller.current?.pause();
    },
    onEnd: () => {
      if (resumeAfterScrub.current && scrubProgress.current < 1) controller.current?.play();
      resumeAfterScrub.current = false;
    },
  });
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 16, backgroundColor: c.surfaceCard, borderWidth: 1, borderColor: c.line }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={state.isFinished ? "Replay timelapse" : state.isPlaying ? "Pause timelapse" : "Play timelapse"}
        disabled={!ready}
        onPress={() => {
          if (state.isFinished) controller.current?.replay();
          else if (state.isPlaying) controller.current?.pause();
          else controller.current?.play();
        }}
        style={({ pressed }) => ({
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: c.tennis,
          alignItems: "center",
          justifyContent: "center",
          opacity: state.isRecordingVideo ? 0.5 : pressed ? 0.75 : 1,
        })}
      >
        <AppIcon name={state.isFinished ? "replay" : state.isPlaying ? "pause" : "play"} size={17} color={c.textOnAction} />
      </Pressable>
      <View
        {...scrubber}
        accessibilityRole="adjustable"
        accessibilityLabel="Route timelapse scrubber"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(state.progress * 100) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={event => {
          if (!ready) return;
          const step = event.nativeEvent.actionName === "increment" ? 0.05 : -0.05;
          seek(Math.min(1, Math.max(0, state.progress + step)));
        }}
        style={{ flex: 1, height: 34, justifyContent: "center" }}
      >
        <View pointerEvents="none" style={{ height: 5, borderRadius: 999, backgroundColor: c.line }}>
          <View style={{ height: 5, borderRadius: 999, width: `${state.progress * 100}%`, backgroundColor: c.tennis }} />
        </View>
        <View pointerEvents="none" style={{ position: "absolute", left: `${state.progress * 100}%`, marginLeft: -7, width: 14, height: 14, borderRadius: 7, backgroundColor: c.tennis, borderWidth: 2, borderColor: c.surfaceCard }} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Playback speed ${speed}x`}
        onPress={onCycleSpeed}
        style={({ pressed }) => ({
          minHeight: 34,
          paddingHorizontal: 9,
          borderRadius: 10,
          backgroundColor: c.soft,
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <Text style={{ ...textStyle("field"), color: c.ink, fontVariant: ["tabular-nums"] }}>
          {`${speed}x`}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Export Video"
        disabled={!ready}
        onPress={() => controller.current?.exportVideo()}
        style={({ pressed }) => ({
          minHeight: 34,
          paddingHorizontal: 9,
          borderRadius: 10,
          backgroundColor: c.soft,
          alignItems: "center",
          justifyContent: "center",
          opacity: state.isRecordingVideo ? 0.6 : pressed ? 0.75 : 1,
        })}
      >
        <Text style={{ ...textStyle("field"), color: c.ink }}>
          {state.isRecordingVideo ? `${Math.round((state.recordingProgress ?? 0) * 100)}%` : "Export"}
        </Text>
      </Pressable>
    </View>
  );
}

const METRIC_ICONS: Record<SyncReviewMetric["id"], AppIconName> = {
  distance: "distance",
  duration: "time",
  "heart-rate": "heart",
  elevation: "progress",
};

export function ActivitySummaryMetrics({ activity, history, units }: { activity: Activity; history: readonly Activity[]; units: ActivityReplayUnits }) {
  const c = useThemeColors();
  const metrics = syncReviewMetrics(activity, history, units);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 10, paddingTop: 2 }}>
      {metrics.map((metric) => (
        <View
          key={metric.id}
          accessible
          accessibilityLabel={`${metric.label}: ${metric.valueLabel}. ${metric.comparisonLabel}`}
          style={{ width: "47%", gap: 4 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon name={METRIC_ICONS[metric.id]} size={13} color={c.muted} />
            <Text numberOfLines={1} style={{ ...textStyle("caption"), color: c.muted, flexShrink: 1 }}>
              {metric.label}
            </Text>
          </View>
          <Text style={{ ...textStyle("label"), color: c.ink, fontVariant: ["tabular-nums"] }}>
            {metric.valueLabel}
          </Text>
          {metric.fraction !== null ? (
            <View style={{ height: 5, borderRadius: 999, backgroundColor: c.line, overflow: "hidden" }}>
              <View
                style={{
                  height: 5,
                  borderRadius: 999,
                  width: `${Math.round(metric.fraction * 100)}%`,
                  backgroundColor: MEDAL_GOLD.srgb,
                }}
              />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}
