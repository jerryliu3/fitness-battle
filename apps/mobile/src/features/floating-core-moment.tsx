import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import {
  DEMO_RACE_COURSE,
  HAPTIC_PRESETS,
  LEAD_THE_TURN_CAMERA,
  LIQUID_SURGE_CONFIG,
  competitionTrack,
  competePeriodWindow,
  computeActivePower,
  computeDrainDurationSec,
  computeSettlePower,
  easeMotionProgress,
  floatingCoreChargeTotal,
  floatingCoreDistancePill,
  floatingCoreRemainingCharge,
  floatingCoreScene,
  formatArenaValue,
  invertMotionProgress,
  ordinalPlace,
  raceEffortMetres,
  raceCourseProgress,
  weeklyBoard,
  type CompetitionMoment as Moment,
  type RaceCourse,
} from "@fitness-battle/shared";
import { ScopedThemeProvider } from "../appearance";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useCompeteStore } from "../lib/compete-store";
import { playCue } from "../lib/haptics";
import { AppIcon } from "../ui/app-icon";
import { textStyle } from "../ui/section";
import { useCourseFollow } from "../ui/use-course-follow";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { AthleteProfileSheet, type AthleteProfileSelection } from "./athlete-profile-sheet";
import { GeographicCourse } from "./geographic-course";
import { StandingsList } from "./standings-list";
import { useCompetitionCourse } from "./use-competition-course";

const INK = "#172D3D";
const GOLD = "#FFBC13";
const WHITE = "#FFFFFF";
const REPLAY = { zoomBoost: 0, focus: 0, passEffects: [] };
const ignoreMapChrome = () => {};
const REST = { progress: 0, power: 0, flowPhase: 0, overtakePulse: 0 };
const MILE_METRES = 1609.344;
const HAPTIC_CUES = {
  impact_medium: "medium", impact_light: "light", impact_heavy: "heavy", notification_success: "success",
} as const;

export function FloatingCoreMoment({
  moment,
  remaining,
  onConfirm,
  onBack,
  nextSport,
  earnedXp,
  debug = false,
  course = null,
  active = true,
  localMapFallback = false,
}: {
  moment: Moment;
  remaining: number;
  onConfirm: () => void;
  onBack?: () => void;
  nextSport?: string;
  earnedXp?: number;
  debug?: boolean;
  course?: RaceCourse | null;
  active?: boolean;
  localMapFallback?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const orbSize = width * 0.24;
  const reduced = useReducedMotion();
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
  const activeCourse = course ?? assigned.course ?? (debug ? DEMO_RACE_COURSE : null);
  const finishMetres = raceEffortMetres(moment.plan.youAfter, moment.unit);
  const finishRouteMetres = activeCourse && finishMetres !== null
    ? raceCourseProgress(activeCourse, finishMetres).routeMetres
    : null;
  const { following, setFollowing, focusRequest, focus } = useCourseFollow();
  const [fitRequest, setFitRequest] = useState(0);
  const [night, setNight] = useState(false);
  const [profileAthlete, setProfileAthlete] = useState<AthleteProfileSelection | null>(null);
  const [frame, setFrame] = useState(REST);
  const frameState = useRef(REST);
  const [playing, setPlaying] = useState(false);
  const playback = useRef<"hold" | "play" | null>(null);
  const animation = useRef<number | null>(null);
  const confirmed = useRef(false);
  const rise = useRef(new Animated.Value(0)).current;

  const scene = useMemo(() => floatingCoreScene(moment, frame.progress), [moment, frame.progress]);
  const totalCharge = floatingCoreChargeTotal({ sport: moment.sport, deltaValue: scene.delta, unit: moment.unit, earnedXp });
  const remainingCharge = floatingCoreRemainingCharge(totalCharge, frame.progress);
  const pill = floatingCoreDistancePill(moment, scene);
  const done = scene.done;
  const scores = useMemo(() => state ? weeklyBoard(state, moment.sport, competitionTrack(moment.sport)) : [], [state, moment.sport]);

  const update = (next: typeof REST) => {
    frameState.current = next;
    setFrame(next);
  };
  const cancel = useCallback(() => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    playback.current = null;
  }, []);
  const pause = useCallback((immediate = false) => {
    cancel();
    setPlaying(false);
    const from = frameState.current;
    if (immediate || !from.power) {
      update({ ...from, power: 0, overtakePulse: 0 });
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
        flowPhase: from.flowPhase + elapsed / 1000,
        overtakePulse: Math.max(0, from.overtakePulse - elapsed / 1000 * LIQUID_SURGE_CONFIG.overtakePulseDecayPerSec),
      });
      animation.current = power ? requestAnimationFrame(settle) : null;
    };
    animation.current = requestAnimationFrame(settle);
  }, [cancel]);

  const complete = () => {
    if (frameState.current.progress >= 1) return;
    pause();
    update({ ...frameState.current, progress: 1 });
    void playCue(HAPTIC_CUES[HAPTIC_PRESETS.arrivalSuccess]);
    const result = floatingCoreDistancePill(moment, floatingCoreScene(moment, 1));
    AccessibilityInfo.announceForAccessibility?.(
      `${result.text}${result.overtakeLabel ? `, ${result.overtakeLabel}` : ""}. +${Math.round(totalCharge)} Energy.`,
    );
  };

  const start = (mode: "hold" | "play") => {
    if (!active || playback.current || frameState.current.progress >= 1) return;
    if (reduced) {
      complete();
      return;
    }
    cancel();
    playback.current = mode;
    setPlaying(true);
    void playCue(HAPTIC_CUES[HAPTIC_PRESETS.holdStart]);
    const from = frameState.current;
    const fromClock = invertMotionProgress(from.progress);
    const duration = computeDrainDurationSec(totalCharge) * 1000;
    let started: number | null = null;
    let last = 0;
    let lastHaptic = 0;
    let previous = floatingCoreScene(moment, from.progress);
    const tick = (now: number) => {
      started ??= now;
      const elapsed = now - started;
      const clock = Math.min(1, fromClock + elapsed / duration);
      const progress = easeMotionProgress(clock);
      if (clock >= 1 || progress >= 1) {
        complete();
        return;
      }
      const power = progress > 0 ? computeActivePower({ elapsedSinceHoldStartMs: elapsed, fromPower: from.power, clock }) : 0;
      const next = floatingCoreScene(moment, progress);
      const overtook = next.overtakeCount > previous.overtakeCount;
      const mile = Math.floor((raceEffortMetres(next.youValue, moment.unit) ?? 0) / MILE_METRES);
      const previousMile = Math.floor((raceEffortMetres(previous.youValue, moment.unit) ?? 0) / MILE_METRES);
      if (overtook || mile > previousMile || (power > 0.2 && elapsed - lastHaptic >= 140)) {
        const cue = overtook ? HAPTIC_PRESETS.overtakeThump : HAPTIC_PRESETS.mileMilestoneTick;
        void playCue(HAPTIC_CUES[cue]);
        lastHaptic = elapsed;
      }
      const overtakePulse = overtook ? 1 : Math.max(0, frameState.current.overtakePulse -
        (elapsed - last) / 1000 * LIQUID_SURGE_CONFIG.overtakePulseDecayPerSec);
      update({ progress, power, overtakePulse, flowPhase: from.flowPhase + elapsed / 1000 });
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
  useEffect(() => {
    if (!done || reduced) return;
    rise.setValue(0);
    const slide = Animated.timing(rise, { toValue: 1, duration: 350, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    slide.start();
    return () => slide.stop();
  }, [done, reduced, rise]);

  const continueLabel = nextSport ? `Next: ${nextSport} →` : remaining > 1 ? "Continue" : "Done";

  return (
    <View style={styles.root} onLayout={({ nativeEvent }) => { if (nativeEvent.layout.width > 0) setWidth(nativeEvent.layout.width); }}>
      <GeographicCourse
        presentationActive={active}
        trackBootLoading={!localMapFallback}
        allowNonGpsUnit
        course={activeCourse}
        finishRouteMetres={finishRouteMetres}
        error={assigned.error}
        onRetry={assigned.retry}
        hiddenIds={hiddenIds}
        replay={REPLAY}
        optionsTop={null}
        onMapChromeChange={ignoreMapChrome}
        mapFollowing={following}
        onFollowChange={setFollowing}
        lanes={scene.lanes}
        unit={moment.unit}
        selectedId={moment.plan.youId}
        focusRequest={focusRequest}
        onSelect={focus}
        cameraPitch={LEAD_THE_TURN_CAMERA.restPitchDeg}
        liquidSurge={{ ...frame, power: reduced ? 0 : frame.power, arrived: done }}
        fitRequest={fitRequest}
        lightPresetOverride={night ? "night" : "day"}
      />
      <View pointerEvents="box-none" style={[styles.header, { top: insets.top + 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={onBack ? "Back to activities" : "Close route"} style={styles.tool}
          onPress={() => { pause(true); (onBack ?? onConfirm)(); }}>
          <Text style={styles.back}>{onBack ? "‹" : "×"}</Text>
        </Pressable>
        <View style={styles.score}>
          <Text style={[textStyle("label"), styles.ink]}>{pill.text}</Text>
          {pill.overtakeLabel ? <Text style={[textStyle("caption"), styles.overtake]}>{pill.overtakeLabel}</Text> : null}
        </View>
        <View style={styles.toolSpacer} />
      </View>
      <View pointerEvents="box-none" style={[styles.tools, { top: insets.top + width * 0.32 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fit route" style={styles.tool}
          onPress={() => { setFollowing(false); setFitRequest(n => n + 1); }}>
          <AppIcon name="expand" size={20} color={INK} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={night ? "Light map" : "Dark map"} style={styles.tool}
          onPress={() => setNight(!night)}>
          <AppIcon name="layers" size={20} color={INK} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Follow avatar" accessibilityState={{ selected: following }}
          style={[styles.tool, following && styles.dark]} onPress={focus}>
          <AppIcon name="navigationArrow" size={20} color={following ? WHITE : INK} />
        </Pressable>
      </View>

      {!done ? (
        <View pointerEvents="box-none" style={[styles.dock, { bottom: Math.max(insets.bottom, width * 0.07), gap: width * 0.045 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Hold to move, ${remainingCharge} charge remaining`}
            accessibilityHint="Press and hold to advance. Release to pause."
            onPressIn={() => start("hold")}
            onPressOut={() => {
              if (playback.current !== "hold") return;
              pause();
              const paused = floatingCoreDistancePill(moment, floatingCoreScene(moment, frameState.current.progress));
              AccessibilityInfo.announceForAccessibility?.(`Paused. ${paused.text}.`);
            }}
            style={({ pressed }) => [styles.orb, { width: orbSize, height: orbSize },
              pressed && !reduced && { transform: [{ scale: 0.94 }], shadowColor: GOLD, shadowOpacity: 0.52 }]}>
            <ChargeOrb size={orbSize} fraction={1 - frame.progress} remaining={remainingCharge} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? "Pause" : "Play automatically"}
            style={[styles.quick, styles.dark]}
            onPress={() => { if (playback.current) pause(); else start("play"); }}>
            <Text style={[textStyle("label"), { color: WHITE }]}>
              {playing ? (playback.current === "hold" ? "Release to pause" : "Ⅱ Pause") : frame.progress > 0 ? "Hold to resume · ▶" : "Hold to move · ▶"}
            </Text>
          </Pressable>
        </View>
      ) : (
        <ScopedThemeProvider mode="light">
          <Animated.View style={[styles.receipt, {
            paddingBottom: insets.bottom + 12,
            transform: [{ translateY: reduced ? 0 : rise.interpolate({ inputRange: [0, 1], outputRange: [window.height, 0] }) }],
          }]}>
            <Text style={[textStyle("heading"), styles.ink]}>{pill.text} · +{Math.round(totalCharge)} Energy</Text>
            <View style={styles.receiptActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Replay" style={styles.quick} onPress={() => { pause(true); rise.setValue(0); update(REST); focus(); }}>
                <Text style={[textStyle("label"), styles.ink]}>Replay</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={continueLabel} style={[styles.quick, styles.continue]} onPress={() => {
                if (confirmed.current) return;
                confirmed.current = true;
                onConfirm();
              }}>
                <Text style={[textStyle("label"), styles.ink]}>{continueLabel}</Text>
              </Pressable>
            </View>
            <Text style={[textStyle("label"), styles.ink]}>Standings · {ordinalPlace(scene.rank)}</Text>
            <ScrollView style={{ maxHeight: window.height * 0.22 }}>
              <StandingsList selectedId={moment.plan.youId} ranked={scene.ranked} hiddenIds={hiddenIds}
                unit={moment.unit} scores={scores} onOpenProfile={(lane, rank) => setProfileAthlete({
                  id: lane.id, name: lane.name, avatarUrl: lane.avatarUrl, you: lane.you,
                  score: scores.find(row => row.id === lane.id)?.elo,
                  contextLabel: "This round", contextValue: formatArenaValue(lane.value, moment.unit),
                  contextDetail: `Place ${rank} · ${moment.sport}`,
                })} />
            </ScrollView>
          </Animated.View>
        </ScopedThemeProvider>
      )}
      <AthleteProfileSheet athlete={profileAthlete} onClose={() => setProfileAthlete(null)} />
    </View>
  );
}

function ChargeOrb({ size, fraction, remaining }: { size: number; fraction: number; remaining: number }) {
  const circumference = 2 * Math.PI * 46;
  return (
    <View pointerEvents="none" style={styles.orbFace}>
      <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="charge" cx="50%" cy="12%" rx="72%" ry="85%">
            <Stop offset="0" stopColor="#FFDD65" />
            <Stop offset="1" stopColor="#FFF8DF" />
          </RadialGradient>
        </Defs>
        <Circle cx={50} cy={50} r={50} fill={WHITE} />
        <Circle cx={50} cy={50} r={46} stroke="#F0EFE9" strokeWidth={5} fill="none" />
        <Circle cx={50} cy={50} r={46} stroke={GOLD} strokeWidth={5} fill="none"
          strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - fraction)}
          rotation={-90} origin="50,50" />
        <Circle cx={50} cy={50} r={40} fill="url(#charge)" />
      </Svg>
      <Text style={{ color: INK, fontSize: size * 0.22, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{remaining}</Text>
      <Text style={{ color: INK, fontSize: size * 0.125 }}>Charge</Text>
    </View>
  );
}

const floating = { backgroundColor: WHITE, shadowColor: INK, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.13, shadowRadius: 8, elevation: 4 };
const styles = StyleSheet.create({
  root: { flex: 1 },
  ink: { color: INK },
  dark: { backgroundColor: INK },
  header: { position: "absolute", left: 14, right: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", zIndex: 3 },
  back: { color: INK, fontSize: 31, lineHeight: 36 },
  score: { ...floating, flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderColor: GOLD, borderRadius: 40, paddingHorizontal: 13, minHeight: 40 },
  overtake: { backgroundColor: "#FFF2C7", color: "#7A4700", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 },
  tools: { position: "absolute", right: 14, gap: 10 },
  tool: { ...floating, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  toolSpacer: { width: 44 },
  dock: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  orb: { ...floating, borderRadius: 999, shadowOpacity: 0.33, shadowRadius: 10 },
  orbFace: { flex: 1, alignItems: "center", justifyContent: "center" },
  quick: { ...floating, minHeight: 44, borderRadius: 99, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  receipt: { ...floating, position: "absolute", left: 0, right: 0, bottom: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, gap: 8 },
  receiptActions: { flexDirection: "row", gap: 8 },
  continue: { flex: 1, backgroundColor: GOLD },
});
