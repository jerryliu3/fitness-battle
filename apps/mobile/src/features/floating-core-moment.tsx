import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DEMO_RACE_COURSE,
  FLOATING_CORE_PACING,
  FLOATING_CORE_PITCH,
  competitionTrack,
  competePeriodWindow,
  computeFloatingCoreDurationMs,
  createFloatingCoreVfxState,
  evaluateHoldRampMultiplier,
  floatingCoreChargeTotal,
  floatingCoreDistancePill,
  floatingCoreOrbSize,
  floatingCoreRemainingCharge,
  floatingCoreScene,
  formatArenaValue,
  ordinalPlace,
  raceCourseRacerPosition,
  raceEffortMetres,
  resolveEnergyTransferTier,
  stepFloatingCoreVfx,
  weeklyBoard,
  type CompetitionMoment as Moment,
  type FloatingCoreVfxState,
  type RaceCourse,
} from "@fitness-battle/shared";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useCompeteStore } from "../lib/compete-store";
import { playCue, playPattern } from "../lib/haptics";
import { useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { CompeteSheet } from "../ui/compete-sheet";
import type { CourseAthleteProjection, CourseCameraPadding } from "../ui/course-map";
import { FieldFollowChip } from "../ui/field-follow-chip";
import { FloatingCoreArrivalPulse, FloatingCoreLightning, type FloatingCoreVfxSnapshot } from "../ui/floating-core-lightning";
import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { MaterialClose } from "../ui/material-back";
import { textStyle } from "../ui/section";
import { EnergyCoreOrb } from "../ui/sync-energy-core";
import { UserAvatar } from "../ui/user-avatar";
import { useCourseFollow } from "../ui/use-course-follow";
import { useReducedMotionPreference } from "../ui/use-reduced-motion";
import { AthleteProfileSheet, type AthleteProfileSelection } from "./athlete-profile-sheet";
import { GeographicCourse } from "./geographic-course";
import { StandingsList } from "./standings-list";
import { useCompetitionCourse } from "./use-competition-course";

const ignoreMapChrome = () => {};
const EMPTY_REPLAY_FRAME = {
  zoomBoost: 0,
  nearestId: undefined as string | undefined,
  focus: 0,
  passEffects: [] as { id: string; strength: number; kind?: "gain" | "loss"; seq?: number }[],
};
const nowMs = () =>
  typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();

export function FloatingCoreMoment({
  moment,
  remaining,
  onConfirm,
  earnedXp,
  debug = false,
  course = null,
  active = true,
  localMapFallback = false,
}: {
  moment: Moment;
  remaining: number;
  onConfirm: () => void;
  earnedXp?: number;
  debug?: boolean;
  course?: RaceCourse | null;
  active?: boolean;
  localMapFallback?: boolean;
}) {
  const c = useThemeColors();
  const hud = useMapHud();
  const insets = useSafeAreaInsets();
  const windowDims = useWindowDimensions();
  const { state } = useCompeteStore();
  const { blocks } = useAthleteBlocks();
  const hiddenIds = useMemo(() => blocks.map((block) => block.id), [blocks]);
  const reducedPreference = useReducedMotionPreference();
  // Wait for the OS preference before treating it as true; otherwise mount jumps straight to progress=1.
  const reduced = reducedPreference === true;
  const period = state ? competePeriodWindow(state, undefined, moment.sport) : null;
  const assigned = useCompetitionCourse(
    moment.sport,
    moment.periodStart ?? period?.startsAt.toISOString() ?? "",
    moment.periodEnd ?? period?.endsAt.toISOString() ?? "",
    debug,
    !course,
  );
  const activeCourse = course ?? assigned.course ?? (debug ? DEMO_RACE_COURSE : null);

  const [layoutSize, setLayoutSize] = useState({ width: windowDims.width || 390, height: windowDims.height || 844 });
  const orbSize = Math.round(Math.max(148, Math.min(196, floatingCoreOrbSize(layoutSize.width) * 1.95)));
  const orbBottomOffset = Math.max(insets.bottom + 8, 16);
  const [orbCenterYFromBottom, setOrbCenterYFromBottom] = useState(() => orbBottomOffset + orbSize / 2);

  const { following, setFollowing, focusRequest, focus, toggleFollow } = useCourseFollow();
  const [fitRequest, setFitRequest] = useState(0);
  const [styleOverride, setStyleOverride] = useState<"day" | "night" | undefined>(undefined);
  const [profileAthlete, setProfileAthlete] = useState<AthleteProfileSelection | null>(null);

  const [progress, setProgress] = useState(() => (reduced && active ? 1 : 0));
  const [playing, setPlaying] = useState(false);
  const [pulseTrigger, setPulseTrigger] = useState(0);
  const [vfx, setVfx] = useState<FloatingCoreVfxSnapshot | null>(null);
  const [pulseAnchor, setPulseAnchor] = useState<CourseAthleteProjection | null>(null);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const playingRef = useRef(false);
  const holdingRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  const holdElapsedSecRef = useRef(0);
  const slowMoRemainingMsRef = useRef(0);
  const confirmedRef = useRef(false);
  const announcedDoneRef = useRef(false);
  const previousOvertakeRef = useRef(0);
  const projectAthleteRef = useRef<((coord: [number, number]) => Promise<CourseAthleteProjection | null>) | null>(null);
  const projectionInFlightRef = useRef(false);
  const projectionSeqRef = useRef(0);
  const lastProjectionRef = useRef<CourseAthleteProjection | null>(null);
  const vfxStateRef = useRef<FloatingCoreVfxState>(createFloatingCoreVfxState());
  const mountedRef = useRef(true);
  const activeCourseRef = useRef(activeCourse);
  activeCourseRef.current = activeCourse;
  const orbCenterRef = useRef(orbCenterYFromBottom);
  orbCenterRef.current = orbCenterYFromBottom;
  const layoutSizeRef = useRef(layoutSize);
  layoutSizeRef.current = layoutSize;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const scene = useMemo(() => floatingCoreScene(moment, progress), [moment, progress]);
  const totalCharge = useMemo(
    () => floatingCoreChargeTotal({ sport: moment.sport, deltaValue: scene.delta, unit: moment.unit, earnedXp }),
    [moment.sport, scene.delta, moment.unit, earnedXp],
  );
  const tier = useMemo(
    () => resolveEnergyTransferTier({ sport: moment.sport, deltaValue: scene.delta, unit: moment.unit, totalCharge }),
    [moment.sport, scene.delta, moment.unit, totalCharge],
  );
  const durationMs = useMemo(() => computeFloatingCoreDurationMs(totalCharge), [totalCharge]);
  const remainingCharge = floatingCoreRemainingCharge(totalCharge, progress);
  const pill = floatingCoreDistancePill(moment, scene);
  const done = scene.done;
  const youLane = scene.lanes.find((lane) => lane.id === moment.plan.youId);
  const headerName = youLane?.name ?? "You";
  const headerDetail = pill.overtakeLabel ? `${pill.text} · ${pill.overtakeLabel}` : pill.text;
  const cameraPadding = useMemo<CourseCameraPadding>(
    () => ({ paddingTop: insets.top + 72, paddingBottom: Math.round(Math.max(240, orbBottomOffset + orbSize + 56)), paddingLeft: 0, paddingRight: 0 }),
    [insets.top, orbBottomOffset, orbSize],
  );
  const scores = useMemo(() => (state ? weeklyBoard(state, moment.sport, competitionTrack(moment.sport)) : []), [state, moment.sport]);

  const clearVfx = useCallback(() => {
    vfxStateRef.current = createFloatingCoreVfxState();
    setVfx(null);
  }, []);

  const refreshVfxFrame = useCallback(
    (now: number, dtSec: number, p: number) => {
      const projected = lastProjectionRef.current;
      const { width, height } = layoutSizeRef.current;
      if (!projected || !playingRef.current || reducedRef.current || p >= 1) {
        if (vfxStateRef.current.teslaArc || vfxStateRef.current.projectiles.length || vfxStateRef.current.ripples.length) {
          clearVfx();
        }
        return;
      }
      const { state: nextState, hapticLight } = stepFloatingCoreVfx(vfxStateRef.current, {
        tier,
        nowMs: now,
        dtSec,
        progress: p,
        coreX: width / 2,
        coreY: height - orbCenterRef.current,
        orbSize,
        athleteX: projected.x,
        athleteY: projected.y,
        viewportWidth: width,
        viewportHeight: height,
      });
      vfxStateRef.current = nextState;
      if (hapticLight) void playCue("light");
      const empty = !nextState.teslaArc && !nextState.projectiles.length && !nextState.ripples.length;
      setVfx(empty ? null : { teslaArc: nextState.teslaArc, projectiles: nextState.projectiles, ripples: nextState.ripples });
    },
    [tier, orbSize, clearVfx],
  );

  const projectAthleteNow = useCallback(
    (p: number, forArrival = false) => {
      const projector = projectAthleteRef.current;
      const targetCourse = activeCourseRef.current;
      if (!projector || !targetCourse || projectionInFlightRef.current) return;
      const youValue = moment.plan.youBefore + (moment.plan.youAfter - moment.plan.youBefore) * p;
      const metres = raceEffortMetres(youValue, moment.unit);
      if (metres === null) {
        lastProjectionRef.current = null;
        if (!forArrival) clearVfx();
        return;
      }
      const coord = raceCourseRacerPosition(targetCourse, metres, 0).coordinate;
      const seq = ++projectionSeqRef.current;
      projectionInFlightRef.current = true;
      void projector(coord)
        .then((projected) => {
          if (!mountedRef.current || seq !== projectionSeqRef.current) return;
          lastProjectionRef.current = projected;
          if (!projected) {
            if (!forArrival) clearVfx();
            return;
          }
          if (forArrival) {
            setPulseAnchor(projected);
            return;
          }
          if (playingRef.current && !reducedRef.current && p < 1) {
            refreshVfxFrame(nowMs(), 0, p);
          }
        })
        .catch(() => {
          if (mountedRef.current && seq === projectionSeqRef.current) {
            lastProjectionRef.current = null;
            if (!forArrival) clearVfx();
          }
        })
        .finally(() => {
          projectionInFlightRef.current = false;
        });
    },
    [moment.plan.youBefore, moment.plan.youAfter, moment.unit, clearVfx, refreshVfxFrame],
  );

  const stopLoop = useCallback(
    (announcePause = false) => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      const wasPlaying = playingRef.current;
      playingRef.current = false;
      holdingRef.current = false;
      holdElapsedSecRef.current = 0;
      slowMoRemainingMsRef.current = 0;
      setPlaying(false);
      clearVfx();
      if (announcePause && wasPlaying && progressRef.current > 0 && progressRef.current < 1) {
        const pausedPill = floatingCoreDistancePill(moment, floatingCoreScene(moment, progressRef.current));
        const left = floatingCoreRemainingCharge(totalCharge, progressRef.current);
        AccessibilityInfo.announceForAccessibility?.(`Paused at ${pausedPill.text}, ${left} charge remaining`);
      }
    },
    [moment, totalCharge, clearVfx],
  );

  const completeTransfer = useCallback(() => {
    stopLoop(false);
    progressRef.current = 1;
    setProgress(1);
    if (!reducedRef.current) {
      projectAthleteNow(1, true);
      setPulseTrigger((count) => count + 1);
      void playPattern("confirm");
    }
    if (!announcedDoneRef.current) {
      announcedDoneRef.current = true;
      const donePill = floatingCoreDistancePill(moment, floatingCoreScene(moment, 1));
      const suffix = donePill.overtakeLabel ? `, ${donePill.overtakeLabel}` : "";
      AccessibilityInfo.announceForAccessibility?.(`Complete. ${donePill.text}${suffix}. ${Math.round(totalCharge)} Training XP earned.`);
    }
  }, [moment, totalCharge, stopLoop, projectAthleteNow]);

  const startPlayback = useCallback(
    (fromHold: boolean) => {
      if (playingRef.current || progressRef.current >= 1) return;
      if (reducedRef.current) {
        completeTransfer();
        return;
      }
      playingRef.current = true;
      holdingRef.current = fromHold;
      holdElapsedSecRef.current = 0;
      slowMoRemainingMsRef.current = 0;
      setPlaying(true);
      lastTimeRef.current = nowMs();
      void playCue("medium");

      const tick = (now: number) => {
        if (!playingRef.current || !mountedRef.current) {
          frameRef.current = null;
          return;
        }
        const elapsedMs = Math.max(0, now - lastTimeRef.current);
        lastTimeRef.current = now;
        const dtSec = elapsedMs / 1000;
        holdElapsedSecRef.current += dtSec;

        const ramp = evaluateHoldRampMultiplier(holdElapsedSecRef.current);
        let timeScale = 1;
        if (slowMoRemainingMsRef.current > 0) {
          slowMoRemainingMsRef.current = Math.max(0, slowMoRemainingMsRef.current - elapsedMs);
          timeScale = FLOATING_CORE_PACING.overtakeSlowMoScale;
        }

        const next = Math.min(1, progressRef.current + (ramp * timeScale * elapsedMs) / durationMs);
        progressRef.current = next;
        setProgress(next);

        const nextScene = floatingCoreScene(moment, next);
        if (moment.plan.hasOvertake && nextScene.overtakeCount > previousOvertakeRef.current) {
          previousOvertakeRef.current = nextScene.overtakeCount;
          slowMoRemainingMsRef.current = FLOATING_CORE_PACING.overtakeSlowMoMs;
          void playCue("success");
          if (lastProjectionRef.current) {
            setPulseAnchor(lastProjectionRef.current);
            setPulseTrigger((n) => n + 1);
          }
        }

        if (next >= 1) {
          frameRef.current = null;
          completeTransfer();
          return;
        }
        refreshVfxFrame(now, dtSec, next);
        frameRef.current = requestAnimationFrame(tick);
      };

      frameRef.current = requestAnimationFrame(tick);
    },
    [moment, durationMs, completeTransfer, projectAthleteNow, refreshVfxFrame],
  );

  useEffect(() => {
    mountedRef.current = true;
    const subscription = AppState.addEventListener("change", (status) => {
      if (status !== "active" && playingRef.current) stopLoop(true);
    });
    return () => {
      mountedRef.current = false;
      subscription.remove();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      playingRef.current = false;
      holdingRef.current = false;
    };
  }, [stopLoop]);

  // Project only the committed progress after React updates CourseMap so the lightning,
  // gold trail tip, and MarkerView portrait all share one exact coordinate and camera frame.
  useLayoutEffect(() => {
    if (playing && !done && !reduced) {
      projectAthleteNow(progress);
    }
  }, [progress, playing, done, reduced, projectAthleteNow]);

  useEffect(() => {
    if (active && reducedPreference === true && progressRef.current < 1) completeTransfer();
  }, [active, reducedPreference, completeTransfer]);

  useEffect(() => {
    stopLoop(false);
    announcedDoneRef.current = false;
    previousOvertakeRef.current = 0;
    setPulseTrigger(0);
    setPulseAnchor(null);
    const initial = reduced && active ? 1 : 0;
    progressRef.current = initial;
    setProgress(initial);
    if (initial === 1) announcedDoneRef.current = true;
  }, [moment.id, stopLoop]);

  const handleConfirm = () => {
    if (confirmedRef.current) return;
    confirmedRef.current = true;
    stopLoop(false);
    onConfirm();
  };

  const handleReplay = () => {
    stopLoop(false);
    setPulseTrigger(0);
    setPulseAnchor(null);
    previousOvertakeRef.current = 0;
    progressRef.current = 0;
    setProgress(0);
    focus();
  };

  const handleCameraTick = useCallback(() => {
    if (playingRef.current) projectAthleteNow(progressRef.current);
  }, [projectAthleteNow]);

  const continueLabel = remaining > 1 ? `Continue (${remaining - 1} more)` : "Done";

  const sheetActions = (
    <View style={styles.actionRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Replay transfer"
        onPress={handleReplay}
        style={({ pressed }) => [styles.pillBtn, { backgroundColor: c.tennis, opacity: pressed ? 0.85 : 1 }]}
      >
        <AppIcon name="replay" size={18} color={c.textOnAction} />
        <Text style={[textStyle("label"), { color: c.textOnAction }]}>Replay</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={continueLabel}
        onPress={handleConfirm}
        style={({ pressed }) => [styles.pillBtn, { backgroundColor: c.surfaceInverse, opacity: pressed ? 0.85 : 1 }]}
      >
        <Text style={[textStyle("label"), { color: c.textOnInverse }]}>{continueLabel}</Text>
      </Pressable>
    </View>
  );

  return (
    <View
      style={styles.root}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) setLayoutSize({ width, height });
      }}
    >
      <GeographicCourse
        presentationActive={active}
        trackBootLoading={!localMapFallback}
        allowNonGpsUnit
        course={activeCourse}
        error={assigned.error}
        onRetry={assigned.retry}
        hiddenIds={hiddenIds}
        replay={EMPTY_REPLAY_FRAME}
        replayPlaying={playing && !done}
        optionsTop={null}
        onMapChromeChange={ignoreMapChrome}
        mapFollowing={following}
        onFollowChange={setFollowing}
        lanes={scene.lanes}
        unit={moment.unit}
        selectedId={moment.plan.youId}
        focusRequest={focusRequest}
        onSelect={() => focus()}
        cameraPitch={FLOATING_CORE_PITCH}
        cameraPadding={cameraPadding}
        projectAthleteRef={projectAthleteRef}
        onCameraTick={handleCameraTick}
        fitRequest={fitRequest}
        lightPresetOverride={styleOverride}
      />

      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 12 }]}>
        <FloatingCoreLightning vfx={vfx} width={layoutSize.width} height={layoutSize.height} active={playing && !done} reduced={reduced} />
        {pulseAnchor ? (
          <FloatingCoreArrivalPulse x={pulseAnchor.x} y={pulseAnchor.y} radius={pulseAnchor.radius} trigger={pulseTrigger} reduced={reduced} />
        ) : null}
      </View>

      {/* Top header matching the Compete full-page glass header */}
      <View pointerEvents="box-none" style={[styles.topHeader, { top: insets.top + 8 }]}>
        <MaterialClose onPress={handleConfirm} label="Close route progress" />
        <View pointerEvents="box-none" style={styles.headerCenter}>
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel={`${headerName}, ${headerDetail}, ${ordinalPlace(scene.rank)} place`}
            style={[styles.headerPill, hud.chrome]}
          >
            <MapHudBackdrop radius={24} />
            <View
              pointerEvents="none"
              accessible={false}
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: hud.light ? "rgba(255, 255, 255, 0.25)" : "rgba(20, 20, 19, 0.52)" },
              ]}
            />
            <UserAvatar src={youLane?.avatarUrl} name={headerName} size={28} highlight="gold" />
            <View style={{ minWidth: 0, flexShrink: 1 }}>
              <Text numberOfLines={1} style={[textStyle("label"), { color: hud.ink }]}>
                {headerName}
              </Text>
              <Text numberOfLines={1} style={[textStyle("caption"), styles.tabular, { color: hud.muted }]}>
                {headerDetail}
              </Text>
            </View>
            <View
              style={[
                styles.headerDivider,
                { backgroundColor: hud.light ? "rgba(20, 43, 59, 0.14)" : "rgba(255, 255, 255, 0.18)" },
              ]}
            />
            <Text style={[textStyle("heading"), styles.tabular, { color: hud.ink, flexShrink: 0 }]}>
              {ordinalPlace(scene.rank)}
            </Text>
          </View>
        </View>
      </View>

      <View pointerEvents="box-none" style={[styles.rightTools, { top: insets.top + 112 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fit route"
          hitSlop={8}
          onPress={() => { setFollowing(false); setFitRequest((n) => n + 1); }}
          style={({ pressed }) => [styles.toolButton, hud.chrome, pressed && { opacity: 0.75 }]}
        >
          <MapHudBackdrop radius={22} />
          <AppIcon name="expand" size={20} color={hud.ink} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change map style"
          accessibilityState={{ selected: styleOverride === "night" }}
          hitSlop={8}
          onPress={() => { void playCue("selection"); setStyleOverride((prev) => (prev === "night" ? "day" : "night")); }}
          style={({ pressed }) => [styles.toolButton, hud.chrome, pressed && { opacity: 0.75 }]}
        >
          <MapHudBackdrop radius={22} />
          <AppIcon name="layers" size={20} color={hud.ink} />
        </Pressable>
        <FieldFollowChip following={following} athleteName={headerName} onPress={() => toggleFollow()} />
      </View>

      {!done ? (
        <View
          pointerEvents="box-none"
          style={[styles.orbDock, { bottom: orbBottomOffset }]}
          onLayout={(event) => {
            setOrbCenterYFromBottom(orbBottomOffset + event.nativeEvent.layout.height / 2);
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Hold to move, ${remainingCharge} charge remaining`}
            accessibilityHint="Press and hold to advance along the course. Release to pause."
            accessibilityState={{ busy: playing }}
            onPressIn={() => { if (!done && progressRef.current < 1) startPlayback(true); }}
            onPressOut={() => { if (holdingRef.current) stopLoop(true); }}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}
          >
            <EnergyCoreOrb
              fraction={1 - progress}
              label={`${remainingCharge}`}
              caption="Charge"
              size={orbSize}
              active={playing}
              animated={false}
              accessibilityLabel={`${remainingCharge} charge remaining`}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip animation"
            hitSlop={8}
            onPress={completeTransfer}
            style={({ pressed }) => [styles.skipPill, hud.chrome, pressed && { opacity: 0.75 }]}
          >
            <MapHudBackdrop radius={999} />
            <Text style={[textStyle("label"), { color: hud.ink }]}>Skip</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View pointerEvents="box-none" style={[styles.floatingActions, { bottom: Math.max(insets.bottom, 8) + 64 }]}>
            {sheetActions}
          </View>
          <CompeteSheet active fixedDock defaultIndex={0} expandRequest={0}>
            <StandingsList
              selectedId={scene.ranked.find((lane) => lane.you)?.id}
              ranked={scene.ranked}
              hiddenIds={hiddenIds}
              unit={moment.unit}
              scores={scores}
              onOpenProfile={(lane, rank) =>
                setProfileAthlete({
                  id: lane.id,
                  name: lane.name,
                  avatarUrl: lane.avatarUrl,
                  you: lane.you,
                  score: scores.find((row) => row.id === lane.id)?.elo,
                  contextLabel: "This round",
                  contextValue: formatArenaValue(lane.value, moment.unit),
                  contextDetail: `Place ${rank} · ${moment.sport}`,
                })
              }
            />
          </CompeteSheet>
        </>
      )}

      <AthleteProfileSheet athlete={profileAthlete} onClose={() => setProfileAthlete(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, position: "relative" },
  topHeader: {
    position: "absolute",
    left: 14,
    right: 14,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    zIndex: 24,
  },
  headerCenter: {
    position: "absolute",
    left: 52,
    right: 52,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  headerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    maxWidth: "100%",
    minHeight: 40,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 24,
    overflow: "hidden",
  },
  headerDivider: { width: 1, alignSelf: "stretch", minHeight: 28 },
  tabular: { fontVariant: ["tabular-nums"] },
  rightTools: { position: "absolute", right: 14, gap: 10, alignItems: "center", zIndex: 22 },
  toolButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  orbDock: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 18,
  },
  skipPill: {
    position: "absolute",
    right: 16,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  floatingActions: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 28,
  },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  pillBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
  },
});
