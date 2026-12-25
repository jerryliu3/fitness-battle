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
  easeMotionProgress,
  floatingCoreChargeTotal,
  floatingCoreDistancePill,
  floatingCoreRemainingCharge,
  floatingCoreOrbSize,
  floatingCoreScene,
  FLOATING_CORE_PLAYBACK_SPEEDS,
  floatingCorePlaybackRate,
  COURSE_PASS_METRE_APPROACH_M,
  COURSE_PASS_METRE_RECOVERY_M,
  coursePassEventsFromMoment,
  coursePassLaterals,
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
import { ReplaySpeedControl } from "./replay-speed-control";
import { GeographicCourse } from "./geographic-course";
import { StandingsList } from "./standings-list";
import { useCompetitionCourse } from "./use-competition-course";

const OVERTAKE_PITCH_DEGREES = 75;
const PASS_PEAK_LEAD_METRES = 24;
const PLAYBACK_STEP_MS = 1000 / 120;
const EMPTY_HIDDEN_IDS: string[] = [];
const EMPTY_SCORES: ReturnType<typeof weeklyBoard> = [];
const ignoreMapChrome = () => {};
const REST = {
  progress: 0, power: 0, flowPhase: 0, overtakePulse: 0, zoomBoost: 0,
  passEffects: [] as (CourseReplayFrame["passEffects"][number] & { cueId: number })[],
  cueId: 0,
  sampleAt: 0,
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
  const playbackEpoch = useRef(0);
  const cueSequence = useRef(0);
  const pendingCues = useRef(new Map<number, () => void>());
  const passPresentedAt = useRef(new Map<number, number>());
  const nativePresentation = useRef(false);
  const [presentedCue, setPresentedCue] = useState(0);
  const presentCue = useCallback((id: number) => {
    for (const [key, fire] of pendingCues.current) {
      if (key > id) break;
      pendingCues.current.delete(key);
      fire();
    }
    setPresentedCue(previous => Math.max(previous, id));
  }, []);
  const setPresentationMode = useCallback((enabled: boolean) => {
    nativePresentation.current = enabled;
    if (!enabled && pendingCues.current.size) presentCue(cueSequence.current);
  }, [presentCue]);
  const queueCue = (fire: (id: number) => void) => {
    const id = ++cueSequence.current;
    if (nativePresentation.current) pendingCues.current.set(id, () => fire(id));
    else {
      fire(id);
      setPresentedCue(id);
    }
    return id;
  };
  const wasActive = useRef(active);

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
      passEffects: frame.passEffects.filter(pass => pass.cueId <= presentedCue),
      historical: false,
    }),
    [mapPassLaterals, frame.zoomBoost, frame.passEffects, presentedCue],
  );
  const totalCharge = floatingCoreChargeTotal({ sport: moment.sport, deltaValue: scene.delta, unit: moment.unit, earnedXp });
  const remainingCharge = floatingCoreRemainingCharge(totalCharge, frame.progress);
  const pill = floatingCoreDistancePill(moment, scene);
  const done = scene.done && frame.cueId <= presentedCue;
  useEffect(() => {
    if (active && scene.overtakeCount > 0) onOvertakeCountChange?.(scene.overtakeCount);
  }, [active, scene.overtakeCount, onOvertakeCountChange]);

  const update = (next: Omit<typeof REST, "sampleAt">) => {
    const sample = { ...next, sampleAt: performance.now() };
    frameState.current = sample;
    setFrame(sample);
  };
  const cancel = useCallback(() => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    holding.current = false;
  }, []);
  const pause = useCallback((immediate = false) => {
    cancel();
    setPlaying(false);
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

  const complete = (finalFrame: Omit<typeof REST, "sampleAt"> = frameState.current) => {
    if (!active || frameState.current.progress >= 1) return;
    const skipped = finalFrame === frameState.current;
    if (skipped) {
      playbackEpoch.current++;
      pendingCues.current.clear();
      passPresentedAt.current.clear();
    }
    cancel();
    setPlaying(false);
    const cueId = queueCue(() => {
      void playCue(HAPTIC_CUES[HAPTIC_PRESETS.arrivalSuccess]);
      const result = floatingCoreDistancePill(moment, floatingCoreScene(moment, 1));
      AccessibilityInfo.announceForAccessibility?.(
        `${result.text}${result.overtakeLabel ? `, ${result.overtakeLabel}` : ""}. +${Math.round(totalCharge)} Energy.`,
      );
    });
    update({ ...finalFrame, progress: 1, power: 0, overtakePulse: 0, zoomBoost: 0,
      cueId, passEffects: skipped ? [] : finalFrame.passEffects });
  };

  const start = () => {
    if (!active || holding.current || frameState.current.progress >= 1) return;
    if (reduced) {
      complete();
      return;
    }
    cancel();
    holding.current = true;
    setPlaying(true);
    void playCue(HAPTIC_CUES[HAPTIC_PRESETS.holdStart]);
    const from = frameState.current;
    let clock = invertMotionProgress(from.progress);
    const metres = raceEffortMetres(scene.delta, moment.unit) ?? 0;
    const metresPerUnit = raceEffortMetres(1, moment.unit) ?? 0;
    const passPeaks = moment.plan.overtakenIds.flatMap(id => {
      const rival = moment.plan.rivals[id];
      return rival && metresPerUnit > 0
        ? [(rival.endValue - moment.plan.youBefore) * metresPerUnit - PASS_PEAK_LEAD_METRES]
        : [];
    });
    const focusAt = (progress: number) => passPeaks.reduce((focus, peak) => {
      const offset = progress * metres - peak;
      const width = offset < 0 ? COURSE_PASS_METRE_APPROACH_M : COURSE_PASS_METRE_RECOVERY_M;
      return Math.max(focus, Math.exp(-((offset / width) ** 2)));
    }, 0);
    const duration = Math.max(1500, 1000 * metres / playback.metresPerSecond);
    let started: number | null = null;
    let last = 0;
    let lastHaptic = 0;
    let previous = floatingCoreScene(moment, from.progress);
    const tick = (now: number) => {
      started ??= now;
      const elapsed = now - started;
      // Sample the distance-based beat between frames so a dropped frame cannot jump past it.
      let remaining = elapsed - last;
      while (remaining > 0 && clock < 1) {
        const step = Math.min(remaining, PLAYBACK_STEP_MS);
        const rate = 1 / (1 + playback.slowdownWeight * focusAt(easeMotionProgress(clock)));
        clock = Math.min(1, clock + (step * rate * floatingCorePlaybackRate(playbackSpeedRef.current)) / duration);
        remaining -= step;
      }
      const progress = easeMotionProgress(clock);
      const power = progress > 0 ? computeActivePower({ elapsedSinceHoldStartMs: elapsed, fromPower: from.power, clock }) : 0;
      const next = floatingCoreScene(moment, progress);
      const crossed = moment.plan.overtakenIds.filter(id =>
        next.values[id] < next.youValue && previous.values[id] >= previous.youValue,
      );
      const overtook = crossed.length > 0;
      const mile = Math.floor((raceEffortMetres(next.youValue, moment.unit) ?? 0) / MILE_METRES);
      const previousMile = Math.floor((raceEffortMetres(previous.youValue, moment.unit) ?? 0) / MILE_METRES);
      const cueId = overtook
        ? queueCue(id => {
            passPresentedAt.current.set(id, performance.now());
            void playCue(HAPTIC_CUES[HAPTIC_PRESETS.overtakeThump]);
          })
        : frameState.current.cueId;
      if (overtook || mile > previousMile || (power > 0.2 && elapsed - lastHaptic >= 140)) {
        if (!overtook) void playCue(HAPTIC_CUES[HAPTIC_PRESETS.mileMilestoneTick]);
        lastHaptic = elapsed;
      }
      const overtakePulse = overtook ? 1 : Math.max(0, frameState.current.overtakePulse -
        (elapsed - last) / 1000 * LIQUID_SURGE_CONFIG.overtakePulseDecayPerSec);
      const flowPhase = from.flowPhase + elapsed / 1000;
      const focus = focusAt(progress);
      const zoomBoost = focus > 0.001 ? playback.zoomBoost * focus : 0;
      const passEffects = [
        ...frameState.current.passEffects.filter(pass => {
          const presentedAt = passPresentedAt.current.get(pass.cueId);
          return presentedAt === undefined || now - presentedAt < 950;
        }),
        ...crossed.map(id => ({ id, strength: 1, seq: flowPhase * 1000, style: passEffectStyle, cueId })),
      ];
      const nextFrame = { progress, power, overtakePulse, flowPhase, zoomBoost, passEffects, cueId };
      if (clock >= 1 || progress >= 1) {
        complete(nextFrame);
        return;
      }
      update(nextFrame);
      last = elapsed;
      previous = next;
      animation.current = requestAnimationFrame(tick);
    };
    animation.current = requestAnimationFrame(tick);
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
    }
    wasActive.current = active;
  }, [active, initialCompleted]);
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
        liquidSurge={{ ...frame, epoch: playbackEpoch.current, power: reduced ? 0 : frame.power, arrived: scene.done,
          onPresented: presentCue, onPresentationMode: setPresentationMode }}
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
              onPress={() => { playbackEpoch.current++; pendingCues.current.clear(); passPresentedAt.current.clear(); pause(true); update(REST); focus(); }}>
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
