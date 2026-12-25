import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DEFAULT_COURSE_PASS_EFFECT,
  DEMO_RACE_COURSE,
  HAPTIC_PRESETS,
  LIQUID_SURGE_CONFIG,
  competitionTrack,
  competePeriodWindow,
  computeActivePower,
  computeSettlePower,
  floatingCoreChargeTotal,
  floatingCoreDistancePill,
  floatingCoreRemainingCharge,
  floatingCoreOrbSize,
  floatingCoreScene,
  FLOATING_CORE_PLAYBACK_SPEEDS,
  floatingCorePlaybackRate,
  coursePassEventsFromMoment,
  coursePassLaterals,
  coursePassSideSign,
  formatArenaValue,
  invertMotionProgress,
  ordinalPlace,
  raceEffortMetres,
  weeklyBoard,
  type CompetitionMoment as Moment,
  type RaceCourse,
  type CourseReplayFrame,
  type CoursePassEffectStyle,
} from "@fitness-battle/shared";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useCompeteStore } from "../lib/compete-store";
import { useThemeColors } from "../theme";
import { playCue } from "../lib/haptics";
import { AppIcon } from "../ui/app-icon";
import { CompeteSheet } from "../ui/compete-sheet";
import { FieldFollowChip } from "../ui/field-follow-chip";
import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { MaterialClose } from "../ui/material-back";
import { EnergyCoreOrb } from "../ui/sync-energy-core";
import { textStyle } from "../ui/section";
import { useCourseFollow } from "../ui/use-course-follow";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { AthleteProfileSheet, type AthleteProfileSelection } from "./athlete-profile-sheet";
import { OVERTAKE_PLAYBACK } from "./overtake-playback";
import { overtakeTimeline, sampleOvertakeTimeline } from "./overtake-timeline";
import { ReplaySpeedControl } from "./replay-speed-control";
import { GeographicCourse } from "./geographic-course";
import { StandingsList } from "./standings-list";
import { useCompetitionCourse } from "./use-competition-course";

const OVERTAKE_PITCH_DEGREES = 75;
const EMPTY_HIDDEN_IDS: string[] = [];
const EMPTY_SCORES: ReturnType<typeof weeklyBoard> = [];
const ignoreMapChrome = () => {};
const REST = {
  progress: 0, power: 0, flowPhase: 0, overtakePulse: 0, zoomBoost: 0,
  passEffects: [] as CourseReplayFrame["passEffects"],
};
const MILE_METRES = 1609.344;
const HAPTIC_CUES = {
  impact_medium: "medium", impact_light: "light", impact_heavy: "heavy", notification_success: "success",
} as const;

type ReplayProps = {
  moment: Moment;
  remaining: number;
  onConfirm: () => void | Promise<void>;
  onBack?: () => void;
  nextSport?: string;
  earnedXp?: number;
  active?: boolean;
  initialCompleted?: boolean;
  onOvertakeCountChange?: (count: number) => void;
  playback?: typeof OVERTAKE_PLAYBACK;
  passEffectStyle?: CoursePassEffectStyle;
};

export function FloatingCoreMoment({ debug = false, course = null, ...props }: ReplayProps & {
  debug?: boolean;
  course?: RaceCourse | null;
}) {
  const { moment } = props;
  const { state } = useCompeteStore();
  const { blocks } = useAthleteBlocks();
  const hiddenIds = useMemo(() => blocks.map(block => block.id), [blocks]);
  const period = state ? competePeriodWindow(state, undefined, moment.sport) : null;
  const assigned = useCompetitionCourse(
    moment.sport,
    moment.periodStart ?? period?.startsAt.toISOString() ?? "",
    moment.periodEnd ?? period?.endsAt.toISOString() ?? "",
    debug,
    !course,
  );
  const scores = useMemo(() => state ? weeklyBoard(state, moment.sport, competitionTrack(moment.sport)) : [], [state, moment.sport]);
  return <OvertakeReplay {...props} course={course ?? assigned.course ?? (debug ? DEMO_RACE_COURSE : null)}
    error={assigned.error} onRetry={assigned.retry} hiddenIds={hiddenIds} scores={scores} />;
}

export function OvertakeReplay({
  moment, remaining, onConfirm, onBack, nextSport, earnedXp, course, error, onRetry,
  hiddenIds = EMPTY_HIDDEN_IDS, scores = EMPTY_SCORES, active = true, trackBootLoading = true, initialCompleted = false,
  onOvertakeCountChange, playback = OVERTAKE_PLAYBACK, passEffectStyle = DEFAULT_COURSE_PASS_EFFECT,
}: ReplayProps & {
  course: RaceCourse | null;
  error?: string;
  onRetry?: () => void;
  hiddenIds?: string[];
  scores?: ReturnType<typeof weeklyBoard>;
  trackBootLoading?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const orbSize = Math.round(Math.max(148, Math.min(196, floatingCoreOrbSize(width) * 1.95)));
  const hud = useMapHud();
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const { following, setFollowing, focusRequest, focus, toggleFollow } = useCourseFollow();
  const [fitRequest, setFitRequest] = useState(0);
  const [profileAthlete, setProfileAthlete] = useState<AthleteProfileSelection | null>(null);
  const [frame, setFrame] = useState(() => initialCompleted ? { ...REST, progress: 1 } : REST);
  const frameState = useRef(frame);
  const [playing, setPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const playbackSpeedRef = useRef(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const holding = useRef(false);
  const animation = useRef<number | null>(null);
  const confirmed = useRef(false);
  const wasActive = useRef(active);
  const [nativeReady, setNativeReady] = useState(false);
  const nativeRunning = useRef(false);
  const [nativePosition, setNativePosition] = useState({ epoch: 0, progress: initialCompleted ? 1 : 0 });
  const seekNative = useCallback((progress: number) => {
    setNativePosition(current => ({ epoch: current.epoch + 1, progress }));
  }, []);
  const holdStart = useRef({ time: 0, power: 0, phase: 0 });
  const lastHaptic = useRef(0);

  const scene = useMemo(() => floatingCoreScene(moment, frame.progress), [moment, frame.progress]);
  const mapPassLaterals = useMemo(
    () =>
      coursePassLaterals(
        moment.lanes.map((lane) => lane.id),
        coursePassEventsFromMoment(moment.plan, moment.unit),
        {
          travel: scene.travel,
          alongMetres: raceEffortMetres(scene.youValue, moment.unit) ?? undefined,
        },
      ),
    [moment, scene.travel, scene.youValue],
  );
  const mapReplay = useMemo(
    () => ({
      focus: 0,
      passLaterals: mapPassLaterals,
      zoomBoost: frame.zoomBoost,
      passEffects: frame.passEffects ?? [],
      historical: false,
    }),
    [mapPassLaterals, frame.zoomBoost, frame.passEffects],
  );
  const metresPerUnit = raceEffortMetres(1, moment.unit) ?? 0;
  const timeline = useMemo(() => overtakeTimeline(
    (moment.plan.youAfter - moment.plan.youBefore) * metresPerUnit,
    moment.plan.overtakenIds.flatMap(id => {
      const rival = moment.plan.rivals[id];
      return rival ? [(rival.endValue - moment.plan.youBefore) * metresPerUnit] : [];
    }),
    playback,
  ), [moment.plan, metresPerUnit, playback]);
  const nativePasses = useMemo(
    () => coursePassEventsFromMoment(moment.plan, moment.unit).flatMap((event): [number, number][] =>
      event.moverId === moment.plan.youId && event.crossingMetres !== undefined
        ? [[event.crossingMetres, coursePassSideSign(event.moverId, event.otherId)]]
        : [],
    ),
    [moment.plan, moment.unit],
  );
  const totalCharge = floatingCoreChargeTotal({ sport: moment.sport, deltaValue: scene.delta, unit: moment.unit, earnedXp });
  const remainingCharge = floatingCoreRemainingCharge(totalCharge, frame.progress);
  const pill = floatingCoreDistancePill(moment, scene);
  const done = scene.done;
  useEffect(() => {
    if (active && scene.overtakeCount > 0) onOvertakeCountChange?.(scene.overtakeCount);
  }, [active, scene.overtakeCount, onOvertakeCountChange]);

  const update = (next: typeof REST) => {
    frameState.current = next;
    setFrame(next);
  };
  const cancel = useCallback(() => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    holding.current = false;
  }, []);
  const pause = useCallback((immediate = false) => {
    cancel();
    setPlaying(false);
    if (nativeRunning.current) {
      nativeRunning.current = false;
      return;
    }
    const from = frameState.current;
    if (immediate || (!from.power && !from.zoomBoost)) {
      update({ ...from, power: 0, overtakePulse: 0, zoomBoost: 0 });
      return;
    }
    let started: number | null = null;
    const settle = (now: number) => {
      started ??= now;
      const elapsed = now - started;
      const power = computeSettlePower(from.power, elapsed);
      update({
        ...from,
        progress: frameState.current.progress,
        power,
        zoomBoost: computeSettlePower(from.zoomBoost, elapsed),
        flowPhase: from.flowPhase + elapsed / 1000,
        overtakePulse: Math.max(0, from.overtakePulse - elapsed / 1000 * LIQUID_SURGE_CONFIG.overtakePulseDecayPerSec),
      });
      animation.current = power || frameState.current.zoomBoost ? requestAnimationFrame(settle) : null;
    };
    animation.current = requestAnimationFrame(settle);
  }, [cancel]);

  const complete = (finalFrame = frameState.current) => {
    if (!active || frameState.current.progress >= 1) return;
    cancel();
    setPlaying(false);
    if (finalFrame === frameState.current || !nativeRunning.current) seekNative(1);
    nativeRunning.current = false;
    update({ ...finalFrame, progress: 1, power: 0, overtakePulse: 0, zoomBoost: 0 });
    void playCue(HAPTIC_CUES[HAPTIC_PRESETS.arrivalSuccess]);
    const result = floatingCoreDistancePill(moment, floatingCoreScene(moment, 1));
    AccessibilityInfo.announceForAccessibility?.(
      `${result.text}${result.overtakeLabel ? `, ${result.overtakeLabel}` : ""}. +${Math.round(totalCharge)} Energy.`,
    );
  };

  const presentProgress = (progress: number, zoomBoost: number, elapsed: number, moving: boolean) => {
    const from = frameState.current;
    if (progress < from.progress || from.progress >= 1) return;
    const previous = floatingCoreScene(moment, from.progress);
    const next = floatingCoreScene(moment, progress);
    const crossed = moment.plan.overtakenIds.filter(id =>
      next.values[id] < next.youValue && previous.values[id] >= previous.youValue,
    );
    const mile = Math.floor((raceEffortMetres(next.youValue, moment.unit) ?? 0) / MILE_METRES);
    const previousMile = Math.floor((raceEffortMetres(previous.youValue, moment.unit) ?? 0) / MILE_METRES);
    const power = moving && progress > 0
      ? computeActivePower({ elapsedSinceHoldStartMs: elapsed, fromPower: holdStart.current.power, clock: invertMotionProgress(progress) })
      : 0;
    if (crossed.length || mile > previousMile || (moving && power > 0.2 && elapsed - lastHaptic.current >= 140)) {
      void playCue(HAPTIC_CUES[crossed.length ? HAPTIC_PRESETS.overtakeThump : HAPTIC_PRESETS.mileMilestoneTick]);
      lastHaptic.current = elapsed;
    }
    const flowPhase = Math.max(from.flowPhase, holdStart.current.phase + elapsed / 1000);
    const passEffects = [
      ...from.passEffects.filter(pass => flowPhase * 1000 - (pass.seq ?? 0) < 950),
      ...crossed.map(id => ({ id, strength: 1, seq: flowPhase * 1000, style: passEffectStyle })),
    ];
    const value = {
      progress, power, flowPhase, zoomBoost, passEffects,
      overtakePulse: crossed.length ? 1 : Math.max(0, from.overtakePulse - (flowPhase - from.flowPhase) * LIQUID_SURGE_CONFIG.overtakePulseDecayPerSec),
    };
    if (progress >= 1) complete(value);
    else update(value);
  };

  const start = () => {
    if (!active || holding.current || frameState.current.progress >= 1) return;
    if (reduced) { complete(); return; }
    cancel();
    holding.current = true;
    setPlaying(true);
    lastHaptic.current = 0;
    nativeRunning.current = nativeReady;
    void playCue(HAPTIC_CUES[HAPTIC_PRESETS.holdStart]);
    const from = frameState.current;
    holdStart.current = { time: performance.now(), power: from.power, phase: from.flowPhase };
    if (nativeRunning.current) return;

    let time = sampleOvertakeTimeline(timeline, from.progress, 1)[0];
    let previous: number | null = null;
    let began: number | null = null;
    const tick = (now: number) => {
      began ??= now;
      const delta = previous === null ? 0 : now - previous;
      previous = now;
      time += delta * floatingCorePlaybackRate(playbackSpeedRef.current);
      const [, progress, zoom] = sampleOvertakeTimeline(timeline, time);
      presentProgress(progress, zoom, now - began, true);
      if (holding.current) animation.current = requestAnimationFrame(tick);
    };
    animation.current = requestAnimationFrame(tick);
  };

  const onNativeMode = useCallback((enabled: boolean) => {
    setNativeReady(enabled);
    if (enabled) seekNative(frameState.current.progress);
    else if (nativeRunning.current) pause(true);
  }, [pause, seekNative]);

  const onNativeProgress = (progress: number, epoch: number) => {
    if (epoch !== nativePosition.epoch || !active || progress <= frameState.current.progress) return;
    presentProgress(progress, 0, performance.now() - holdStart.current.time, holding.current);
  };

  useEffect(() => {
    const subscription = AppState.addEventListener("change", status => {
      if (status !== "active") pause(true);
    });
    return () => { subscription.remove(); cancel(); };
  }, [cancel, pause]);
  useEffect(() => {
    if (!active || reduced) pause(true);
  }, [active, reduced, pause]);
  useLayoutEffect(() => {
    if (active && !wasActive.current && initialCompleted) {
      update({ ...REST, progress: 1 });
      seekNative(1);
    }
    wasActive.current = active;
  }, [active, initialCompleted, seekNative]);
  const confirm = () => {
    if (confirmed.current) return;
    confirmed.current = true;
    pause(true);
    const completion = onConfirm();
    if (completion) void completion.finally(() => { confirmed.current = false; });
  };

  const continueLabel = nextSport ? `Next: ${nextSport} →` : remaining > 1 ? "Continue" : "Done";

  return (
    <View style={styles.root} onLayout={({ nativeEvent }) => { if (nativeEvent.layout.width > 0) setWidth(nativeEvent.layout.width); }}>
      <GeographicCourse
        presentationActive={active}
        trackBootLoading={trackBootLoading && Boolean(course)}
        allowNonGpsUnit
        course={course}
        error={error}
        onRetry={onRetry}
        hiddenIds={hiddenIds}
        replay={mapReplay}
        replayPlaying={playing}
        optionsTop={null}
        onMapChromeChange={ignoreMapChrome}
        mapFollowing={following}
        onFollowChange={setFollowing}
        lanes={scene.lanes}
        unit={moment.unit}
        selectedId={moment.plan.youId}
        focusRequest={focusRequest}
        onSelect={focus}
        cameraPitch={OVERTAKE_PITCH_DEGREES}
        liquidSurge={{ ...frame, power: reduced ? 0 : frame.power, arrived: done,
          nativePlayback: metresPerUnit > 0 && (!playing || nativeRunning.current) ? {
            timeline, passes: nativePasses, startMetres: moment.plan.youBefore * metresPerUnit,
            distanceMetres: (moment.plan.youAfter - moment.plan.youBefore) * metresPerUnit,
            position: nativeReady ? nativePosition : { ...nativePosition, progress: frame.progress },
            playing, speed: floatingCorePlaybackRate(playbackSpeed),
            onMode: onNativeMode, onProgress: onNativeProgress,
          } : undefined }}
        fitRequest={fitRequest}
      />
      <View pointerEvents="box-none" style={[styles.header, { top: insets.top + 8 }]}>
        <MaterialClose onPress={onBack ? () => { if (!confirmed.current) onBack(); } : confirm} label="Close route progress" tinted />
        <View style={[styles.score, hud.chrome]}>
          <MapHudBackdrop radius={24} tinted />
          <Text style={[textStyle("label"), { color: hud.ink }]}>{pill.text}</Text>
          {pill.overtakeLabel ? <Text style={[textStyle("caption"), styles.overtakeChip, { backgroundColor: c.actionSoft, color: c.ink }]}>{pill.overtakeLabel}</Text> : null}
        </View>
        <View style={styles.toolSpacer} />
      </View>
      <View pointerEvents="box-none" style={[styles.tools, { top: insets.top + 112 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fit route" style={[styles.tool, hud.chrome]}
          onPress={() => { setFollowing(false); setFitRequest(n => n + 1); }}>
          <MapHudBackdrop radius={22} tinted />
          <AppIcon name="expand" size={20} color={hud.ink} />
        </Pressable>
        <FieldFollowChip following={following} athleteName="me" tinted onPress={() => toggleFollow()} />
      </View>

      {!done ? (
        <View pointerEvents="box-none" style={[styles.dock, { bottom: Math.max(insets.bottom + 8, 16) }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Hold to move, ${remainingCharge} charge remaining`}
            accessibilityHint="Press and hold to advance. Release to pause."
            onPressIn={start}
            onPressOut={() => {
              if (!holding.current) return;
              pause();
              const paused = floatingCoreDistancePill(moment, floatingCoreScene(moment, frameState.current.progress));
              AccessibilityInfo.announceForAccessibility?.(`Paused. ${paused.text}.`);
            }}
            style={({ pressed }) => [
              { backgroundColor: c.card, borderRadius: orbSize / 2 },
              pressed && !reduced && { transform: [{ scale: 0.94 }] },
            ]}
          >
            <EnergyCoreOrb fraction={1 - frame.progress} label={String(remainingCharge)} caption="Charge"
              size={orbSize} active={playing} animated={false} />
          </Pressable>
          <View pointerEvents="box-none" style={styles.dockSides}>
            <ReplaySpeedControl
              speed={playbackSpeed}
              onSelect={setPlaybackSpeed}
              speeds={FLOATING_CORE_PLAYBACK_SPEEDS}
              fixedWidth
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Skip animation" style={[styles.skipDock, styles.action, hud.chrome]} onPress={() => complete()}>
              <MapHudBackdrop radius={24} tinted />
              <Text style={[textStyle("label"), { color: hud.ink }]}>Skip</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <CompeteSheet active={active} fixedDock keepMaterialOnExpand defaultIndex={1} expandRequest={0} overview={
          <View style={styles.actionRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Replay"
              style={[styles.action, styles.equalAction, { backgroundColor: c.card, borderColor: c.line, borderWidth: 1 }]}
              onPress={() => { pause(true); update(REST); seekNative(0); focus(); }}>
              <AppIcon name="replay" size={18} color={c.ink} />
              <Text style={[textStyle("label"), { color: c.ink }]}>Replay</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={continueLabel}
              style={[styles.action, styles.equalAction, { backgroundColor: c.tennis }]} onPress={confirm}>
              <Text style={[textStyle("label"), { color: c.textOnAction }]}>{continueLabel}</Text>
            </Pressable>
          </View>
        }>
          <Text style={[textStyle("label"), { color: hud.ink }]}>Standings · {ordinalPlace(scene.rank)}</Text>
          <StandingsList selectedId={moment.plan.youId} ranked={scene.ranked} hiddenIds={hiddenIds}
            unit={moment.unit} scores={scores} onOpenProfile={(lane, rank) => setProfileAthlete({
              id: lane.id, name: lane.name, avatarUrl: lane.avatarUrl, you: lane.you,
              score: scores.find(row => row.id === lane.id)?.elo,
              contextLabel: "This round", contextValue: formatArenaValue(lane.value, moment.unit),
              contextDetail: `Place ${rank} · ${moment.sport}`,
            })} />
        </CompeteSheet>
      )}
      <AthleteProfileSheet athlete={profileAthlete} onClose={() => setProfileAthlete(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { position: "absolute", left: 14, right: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", zIndex: 3 },
  score: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 24, paddingHorizontal: 14, minHeight: 44 },
  tools: { position: "absolute", right: 14, gap: 10 },
  tool: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  toolSpacer: { width: 44 },
  dock: { position: "absolute", zIndex: 4, left: 0, right: 0, alignItems: "center", justifyContent: "center" },
  dockSides: { position: "absolute", left: 16, right: 16, top: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  skipDock: {},
  action: { minHeight: 48, borderRadius: 24, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  overtakeChip: { borderRadius: 12, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 3 },
  actionRow: { flexDirection: "row", gap: 8 },
  equalAction: { flex: 1 },
});
