import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DEMO_RACE_COURSE,
  DIRECT_SHOTS_SPEC,
  FLOATING_CORE_PACING,
  FLOATING_CORE_PITCH,
  TESLA_ZAP_SPEC,
  competitionTrack,
  competePeriodWindow,
  computeFloatingCoreDurationMs,
  evaluateHoldRampMultiplier,
  floatingCoreChargeTotal,
  floatingCoreDistancePill,
  floatingCoreOrbSize,
  floatingCoreReceiptText,
  floatingCoreRemainingCharge,
  floatingCoreScene,
  formatArenaValue,
  generateTeslaArcGeometry,
  isPointInViewport,
  nextCompetitionReplaySpeed,
  ordinalPlace,
  raceCourseRacerPosition,
  raceEffortMetres,
  resolveEnergyTransferTier,
  weeklyBoard,
  type CompetitionMoment as Moment,
  type DirectShotProjectile,
  type DirectShotRipple,
  type RaceCourse,
} from "@fitness-battle/shared";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useCompeteStore } from "../lib/compete-store";
import { playCue, playPattern } from "../lib/haptics";
import { useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { MaterialClose } from "../ui/material-back";
import { useCompetitionSheetHeight } from "../ui/competition-sheet-height";
import type { CourseAthleteProjection, CourseCameraPadding } from "../ui/course-map";
import { FieldFollowChip } from "../ui/field-follow-chip";
import {
  FloatingCoreArrivalPulse,
  FloatingCoreLightning,
  type FloatingCoreVfxSnapshot,
} from "../ui/floating-core-lightning";
import { FloatingCoreOrb } from "../ui/floating-core-orb";
import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { textStyle } from "../ui/section";
import { useCourseFollow } from "../ui/use-course-follow";
import { useReducedMotion } from "../ui/use-reduced-motion";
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
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();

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
  const { setMinimum: setSheetMinimum } = useCompetitionSheetHeight();
  const { state } = useCompeteStore();
  const { blocks } = useAthleteBlocks();
  const hiddenIds = useMemo(() => blocks.map((block) => block.id), [blocks]);
  const reduced = useReducedMotion();
  const period = state ? competePeriodWindow(state, undefined, moment.sport) : null;
  const assigned = useCompetitionCourse(
    moment.sport,
    moment.periodStart ?? period?.startsAt.toISOString() ?? "",
    moment.periodEnd ?? period?.endsAt.toISOString() ?? "",
    debug,
    !course,
  );
  const activeCourse = course ?? assigned.course ?? (debug ? DEMO_RACE_COURSE : null);

  const [layoutSize, setLayoutSize] = useState({
    width: windowDims.width || 390,
    height: windowDims.height || 844,
  });
  const orbSize = floatingCoreOrbSize(layoutSize.width);
  const orbBottomOffset = Math.max(insets.bottom + 14, 24);
  const [orbCenterYFromBottom, setOrbCenterYFromBottom] = useState(
    () => orbBottomOffset + 44 + 12 + orbSize / 2,
  );

  const { following, setFollowing, focusRequest, focus, toggleFollow } = useCourseFollow();
  const [fitRequest, setFitRequest] = useState(0);
  // Follow the device/app local light preset until the user explicitly toggles style.
  const [styleOverride, setStyleOverride] = useState<"day" | "night" | undefined>(undefined);
  const [profileAthlete, setProfileAthlete] = useState<AthleteProfileSelection | null>(null);
  const [standingsOpen, setStandingsOpen] = useState(false);

  const [progress, setProgress] = useState(() => (reduced && active ? 1 : 0));
  const [playing, setPlaying] = useState(false);
  const [holding, setHolding] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pulseTrigger, setPulseTrigger] = useState(0);
  const [vfx, setVfx] = useState<FloatingCoreVfxSnapshot | null>(null);
  const [pulseAnchor, setPulseAnchor] = useState<{ x: number; y: number; radius: number } | null>(null);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const playingRef = useRef(false);
  const holdingRef = useRef(false);
  const speedRef = useRef(speed);
  speedRef.current = speed;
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
  const mountedRef = useRef(true);
  const activeCourseRef = useRef(activeCourse);
  activeCourseRef.current = activeCourse;
  const orbCenterRef = useRef(orbCenterYFromBottom);
  orbCenterRef.current = orbCenterYFromBottom;
  const layoutSizeRef = useRef(layoutSize);
  layoutSizeRef.current = layoutSize;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  // VFX simulation refs (mutated inside the RAF loop without extra timers)
  const lastTeslaRegenRef = useRef(0);
  const lastTeslaHapticRef = useRef(0);
  const shotSpawnAccumRef = useRef(0);
  const shotIdRef = useRef(0);
  const impactCountRef = useRef(0);
  const projectilesRef = useRef<DirectShotProjectile[]>([]);
  const ripplesRef = useRef<DirectShotRipple[]>([]);
  const cachedTeslaArcRef = useRef<FloatingCoreVfxSnapshot["teslaArc"]>(null);

  const scene = useMemo(() => floatingCoreScene(moment, progress), [moment, progress]);
  const totalCharge = useMemo(
    () =>
      floatingCoreChargeTotal({
        sport: moment.sport,
        deltaValue: scene.delta,
        unit: moment.unit,
        earnedXp,
      }),
    [moment.sport, scene.delta, moment.unit, earnedXp],
  );
  const tier = useMemo(
    () =>
      resolveEnergyTransferTier({
        sport: moment.sport,
        deltaValue: scene.delta,
        unit: moment.unit,
        totalCharge,
      }),
    [moment.sport, scene.delta, moment.unit, totalCharge],
  );
  const durationMs = useMemo(() => computeFloatingCoreDurationMs(totalCharge), [totalCharge]);
  const remainingCharge = floatingCoreRemainingCharge(totalCharge, progress);
  const pill = floatingCoreDistancePill(moment, scene);
  const done = scene.done;
  const receiptText = useMemo(() => floatingCoreReceiptText(moment, totalCharge), [moment, totalCharge]);

  const cameraPadding = useMemo<CourseCameraPadding>(
    () => ({
      paddingTop: insets.top + 72,
      paddingBottom: Math.round(Math.max(180, layoutSize.height * 0.3)),
      paddingLeft: 0,
      paddingRight: 0,
    }),
    [insets.top, layoutSize.height],
  );

  const scores = useMemo(
    () => (state ? weeklyBoard(state, moment.sport, competitionTrack(moment.sport)) : []),
    [state, moment.sport],
  );

  const clearVfxBuffers = useCallback(() => {
    projectilesRef.current = [];
    ripplesRef.current = [];
    cachedTeslaArcRef.current = null;
    shotSpawnAccumRef.current = 0;
    lastTeslaRegenRef.current = 0;
    lastTeslaHapticRef.current = 0;
    setVfx(null);
  }, []);

  const refreshVfxFrame = useCallback(
    (now: number, dtSec: number, p: number) => {
      const projected = lastProjectionRef.current;
      const { width, height } = layoutSizeRef.current;
      if (
        !projected ||
        !playingRef.current ||
        reducedRef.current ||
        p >= 1 ||
        !isPointInViewport(projected.x, projected.y, width, height)
      ) {
        if (cachedTeslaArcRef.current || projectilesRef.current.length || ripplesRef.current.length) {
          clearVfxBuffers();
        }
        return;
      }

      const coreX = width / 2;
      const coreY = height - orbCenterRef.current;

      if (tier === "tesla_zap") {
        // Regenerate procedural midpoint-displacement arcs at ~26Hz for crisp crackle without 60Hz blur.
        if (
          !cachedTeslaArcRef.current ||
          now - lastTeslaRegenRef.current >= TESLA_ZAP_SPEC.regenIntervalMs
        ) {
          lastTeslaRegenRef.current = now;
          cachedTeslaArcRef.current = generateTeslaArcGeometry({
            coreX,
            coreY,
            athleteX: projected.x,
            athleteY: projected.y,
            viewportWidth: width,
            viewportHeight: height,
            progress: p,
          });
        }
        if (now - lastTeslaHapticRef.current >= TESLA_ZAP_SPEC.hapticIntervalMs) {
          lastTeslaHapticRef.current = now;
          void playCue("light");
        }
        setVfx({
          teslaArc: cachedTeslaArcRef.current,
          projectiles: [],
          ripples: [],
        });
        return;
      }

      // Direct Shots tier: bounded pool of quadratic Bezier bolts + impact ripples.
      const rate = DIRECT_SHOTS_SPEC.baseShotsPerSec;
      shotSpawnAccumRef.current += dtSec * rate;
      while (
        shotSpawnAccumRef.current >= 1 &&
        projectilesRef.current.length < DIRECT_SHOTS_SPEC.maxConcurrent
      ) {
        shotSpawnAccumRef.current -= 1;
        const spread = (Math.random() * 2 - 1) * DIRECT_SHOTS_SPEC.launchSpreadPx;
        const startX = coreX + spread;
        const startY = coreY - orbSize * 0.25;
        projectilesRef.current.push({
          id: ++shotIdRef.current,
          startX,
          startY,
          targetX: projected.x,
          targetY: projected.y,
          controlX: (startX + projected.x) / 2 + spread * 1.4,
          controlY: (startY + projected.y) / 2,
          t: 0,
          duration: DIRECT_SHOTS_SPEC.flightDurationSec,
          size: DIRECT_SHOTS_SPEC.boltHeadSizePx,
        });
      }

      const surviving: DirectShotProjectile[] = [];
      for (const shot of projectilesRef.current) {
        const nextT = shot.t + dtSec / shot.duration;
        if (nextT >= 1) {
          impactCountRef.current += 1;
          if (impactCountRef.current % DIRECT_SHOTS_SPEC.hapticEveryN === 0) {
            void playCue("light");
          }
          ripplesRef.current.push({
            id: ++shotIdRef.current,
            x: projected.x,
            y: projected.y,
            t: 0,
            maxRadius: DIRECT_SHOTS_SPEC.impactRippleMaxRadiusPx,
          });
        } else {
          surviving.push({ ...shot, t: nextT, targetX: projected.x, targetY: projected.y });
        }
      }
      projectilesRef.current = surviving;

      const nextRipples: DirectShotRipple[] = [];
      for (const ripple of ripplesRef.current) {
        const nextT = ripple.t + dtSec / 0.26;
        if (nextT < 1) {
          nextRipples.push({ ...ripple, t: nextT, x: projected.x, y: projected.y });
        }
      }
      ripplesRef.current = nextRipples;

      setVfx({
        teslaArc: null,
        projectiles: [...surviving],
        ripples: [...nextRipples],
      });
    },
    [tier, orbSize, clearVfxBuffers],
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
        if (!forArrival) clearVfxBuffers();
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
            if (!forArrival) clearVfxBuffers();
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
            if (!forArrival) clearVfxBuffers();
          }
        })
        .finally(() => {
          projectionInFlightRef.current = false;
        });
    },
    [moment.plan.youBefore, moment.plan.youAfter, moment.unit, clearVfxBuffers, refreshVfxFrame],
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
      setHolding(false);
      clearVfxBuffers();
      if (announcePause && wasPlaying && progressRef.current > 0 && progressRef.current < 1) {
        const pausedScene = floatingCoreScene(moment, progressRef.current);
        const pausedPill = floatingCoreDistancePill(moment, pausedScene);
        const left = floatingCoreRemainingCharge(totalCharge, progressRef.current);
        AccessibilityInfo.announceForAccessibility?.(
          `Paused at ${pausedPill.text}, ${left} charge remaining`,
        );
      }
    },
    [moment, totalCharge, clearVfxBuffers],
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
      const doneScene = floatingCoreScene(moment, 1);
      const donePill = floatingCoreDistancePill(moment, doneScene);
      const suffix = donePill.overtakeLabel ? `, ${donePill.overtakeLabel}` : "";
      AccessibilityInfo.announceForAccessibility?.(
        `Complete. ${donePill.text}${suffix}. ${Math.round(totalCharge)} Training XP earned.`,
      );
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
      setHolding(fromHold);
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

        // Smooth ease-in acceleration ramp + transient 250ms overtake slow-mo dip.
        const ramp = evaluateHoldRampMultiplier(holdElapsedSecRef.current);
        let timeScale = 1;
        if (slowMoRemainingMsRef.current > 0) {
          slowMoRemainingMsRef.current = Math.max(0, slowMoRemainingMsRef.current - elapsedMs);
          timeScale = FLOATING_CORE_PACING.overtakeSlowMoScale;
        }

        const next = Math.min(
          1,
          progressRef.current + (speedRef.current * ramp * timeScale * elapsedMs) / durationMs,
        );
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
        projectAthleteNow(next);
        refreshVfxFrame(now, dtSec, next);
        frameRef.current = requestAnimationFrame(tick);
      };

      projectAthleteNow(progressRef.current);
      frameRef.current = requestAnimationFrame(tick);
    },
    [moment, durationMs, completeTransfer, projectAthleteNow, refreshVfxFrame],
  );

  // Pause and preserve progress when app leaves the foreground; clear sheet height on unmount.
  useEffect(() => {
    mountedRef.current = true;
    const subscription = AppState.addEventListener("change", (status) => {
      if (status !== "active" && playingRef.current) {
        stopLoop(true);
      }
    });
    return () => {
      mountedRef.current = false;
      subscription.remove();
      setSheetMinimum(0);
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      playingRef.current = false;
      holdingRef.current = false;
    };
  }, [stopLoop, setSheetMinimum]);

  // Reset Mapbox attribution offset whenever the results sheet is hidden.
  useEffect(() => {
    if (!done) setSheetMinimum(0);
  }, [done, setSheetMinimum]);

  // Respect reduced motion immediately without flashing or camera flight.
  useEffect(() => {
    if (active && reduced && progressRef.current < 1) {
      completeTransfer();
    }
  }, [active, reduced, completeTransfer]);

  // Reset visual playback cleanly if the moment identity changes.
  useEffect(() => {
    stopLoop(false);
    announcedDoneRef.current = false;
    previousOvertakeRef.current = 0;
    setStandingsOpen(false);
    setPulseTrigger(0);
    setPulseAnchor(null);
    const initial = reduced && active ? 1 : 0;
    progressRef.current = initial;
    setProgress(initial);
    if (initial === 1) announcedDoneRef.current = true;
  }, [moment.id, stopLoop]);

  // Slide up the results sheet on arrival (hidden throughout ready, moving, paused).
  const sheetAnim = useRef(new Animated.Value(done ? 1 : 0)).current;
  useEffect(() => {
    if (!done) {
      sheetAnim.setValue(0);
      return;
    }
    if (reduced) {
      sheetAnim.setValue(1);
      return;
    }
    const anim = Animated.timing(sheetAnim, {
      toValue: 1,
      duration: 350,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [done, reduced, sheetAnim]);

  const handleOrbPressIn = () => {
    if (done || progressRef.current >= 1) return;
    startPlayback(true);
  };

  const handleOrbPressOut = () => {
    // Guard against restarting or pausing if playback already completed or was started by tap.
    if (!holdingRef.current) return;
    stopLoop(true);
  };

  const handleTogglePlay = () => {
    if (playingRef.current) {
      stopLoop(true);
      return;
    }
    if (progressRef.current >= 1) {
      handleReplay();
      return;
    }
    startPlayback(false);
  };

  const handleReplay = () => {
    stopLoop(false);
    setStandingsOpen(false);
    setPulseTrigger(0);
    setPulseAnchor(null);
    previousOvertakeRef.current = 0;
    progressRef.current = 0;
    setProgress(0);
    focus();
    startPlayback(false);
  };

  const handleConfirm = () => {
    if (confirmedRef.current) return;
    confirmedRef.current = true;
    stopLoop(false);
    onConfirm();
  };

  const handleFit = () => {
    setFollowing(false);
    setFitRequest((n) => n + 1);
  };

  const handleCycleStyle = () => {
    void playCue("selection");
    setStyleOverride((prev) => (prev === "night" ? "day" : "night"));
  };

  const handleCameraTick = useCallback(() => {
    if (playingRef.current) {
      projectAthleteNow(progressRef.current);
    }
  }, [projectAthleteNow]);

  const followAthleteName = scene.lanes.find((lane) => lane.id === moment.plan.youId)?.name ?? "You";
  const continueLabel = remaining > 1 ? `Continue (${remaining - 1} more)` : "Done";
  const sheetTranslateY = sheetAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [340, 0],
  });

  return (
    <View
      style={styles.root}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) setLayoutSize({ width, height });
      }}
    >
      {/* Single full-screen map stays mounted across ready, moving, paused, and complete. */}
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

      {/* Dual-tier VFX overlay sits above map and behind core orb; passes all touches through. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 12 }]}>
        <FloatingCoreLightning
          vfx={vfx}
          width={layoutSize.width}
          height={layoutSize.height}
          active={playing && !done}
          reduced={reduced}
        />
        {pulseAnchor ? (
          <FloatingCoreArrivalPulse
            x={pulseAnchor.x}
            y={pulseAnchor.y}
            radius={pulseAnchor.radius}
            trigger={pulseTrigger}
            reduced={reduced}
          />
        ) : null}
      </View>

      {/* Top-left close control — skips this visual recap since data is already saved */}
      <View style={[styles.backWrap, { top: insets.top + 8 }]}>
        <MaterialClose onPress={handleConfirm} label="Close route progress" />
      </View>

      {/* Single top-center distance pill (dual-theme tokens — readable in Light and Dark mode) */}
      <View
        pointerEvents="none"
        accessibilityRole="text"
        accessibilityLabel={pill.overtakeLabel ? `${pill.text}, ${pill.overtakeLabel}` : pill.text}
        style={[styles.pillWrap, { top: insets.top + 8 }]}
      >
        <View style={[styles.scorePill, { backgroundColor: c.card, borderColor: c.tennis }]}>
          <Text numberOfLines={1} style={[textStyle("label"), styles.scoreText, { color: c.ink }]}>
            {pill.text}
          </Text>
          {pill.overtakeLabel ? (
            <View style={[styles.overtakeBadge, { backgroundColor: c.actionSoft }]}>
              <Text style={[textStyle("caption"), { color: c.ink, fontWeight: "700" }]}>
                {pill.overtakeLabel}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Right-side map controls: Fit route, Change map style, Follow avatar */}
      <View pointerEvents="box-none" style={[styles.rightTools, { top: insets.top + 112 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fit route"
          hitSlop={8}
          onPress={handleFit}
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
          onPress={handleCycleStyle}
          style={({ pressed }) => [styles.toolButton, hud.chrome, pressed && { opacity: 0.75 }]}
        >
          <MapHudBackdrop radius={22} />
          <AppIcon name="layers" size={20} color={hud.ink} />
        </Pressable>
        <FieldFollowChip
          following={following}
          athleteName={followAthleteName}
          onPress={() => toggleFollow()}
        />
      </View>

      {/* Floating circular charge orb — hidden at completion */}
      {!done ? (
        <FloatingCoreOrb
          size={orbSize}
          progress={progress}
          remainingCharge={remainingCharge}
          tier={tier}
          active={playing}
          holding={holding}
          bottomOffset={orbBottomOffset}
          onPressIn={handleOrbPressIn}
          onPressOut={handleOrbPressOut}
          onTogglePlay={handleTogglePlay}
          onSkip={completeTransfer}
          onOrbCenterLayout={setOrbCenterYFromBottom}
        />
      ) : null}

      {/* Results sheet — hidden throughout ready, moving, and paused; keeps Mapbox attribution clear */}
      {done ? (
        <Animated.View
          onLayout={(event) => setSheetMinimum(Math.ceil(event.nativeEvent.layout.height))}
          style={[
            styles.sheet,
            {
              backgroundColor: c.card,
              borderColor: c.line,
              paddingBottom: Math.max(insets.bottom, 12),
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: c.line }]} />
          <Text accessibilityRole="text" style={[textStyle("heading"), styles.receiptText, { color: c.ink }]}>
            {receiptText}
          </Text>

          <View style={styles.actionRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Playback speed ${speed} times`}
              hitSlop={6}
              onPress={() => setSpeed(nextCompetitionReplaySpeed)}
              style={({ pressed }) => [
                styles.speedButton,
                { backgroundColor: c.soft, borderColor: c.line, opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <Text style={[textStyle("label"), { color: c.ink, fontVariant: ["tabular-nums"] }]}>
                {speed}×
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Replay transfer"
              onPress={handleReplay}
              style={({ pressed }) => [
                styles.replayButton,
                { backgroundColor: c.tennis, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <AppIcon name="replay" size={18} color={c.textOnAction} />
              <Text style={[textStyle("label"), { color: c.textOnAction }]}>Replay</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={continueLabel}
              onPress={handleConfirm}
              style={({ pressed }) => [
                styles.doneButton,
                { backgroundColor: c.surfaceInverse, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={[textStyle("label"), { color: c.textOnInverse }]}>{continueLabel}</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={standingsOpen ? "Collapse standings" : "Expand standings"}
            accessibilityState={{ expanded: standingsOpen }}
            onPress={() => setStandingsOpen((open) => !open)}
            style={({ pressed }) => [styles.standingsToggle, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={[textStyle("label"), { color: c.ink }]}>Standings</Text>
            <Text style={[textStyle("caption"), { color: c.muted, fontVariant: ["tabular-nums"] }]}>
              {ordinalPlace(scene.rank)} place {standingsOpen ? "⌄" : "⌃"}
            </Text>
          </Pressable>

          {standingsOpen ? (
            <ScrollView
              style={styles.standingsScroll}
              contentContainerStyle={{ paddingBottom: 8 }}
              showsVerticalScrollIndicator={false}
            >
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
            </ScrollView>
          ) : null}
        </Animated.View>
      ) : null}

      <AthleteProfileSheet athlete={profileAthlete} onClose={() => setProfileAthlete(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: "relative",
  },
  backWrap: {
    position: "absolute",
    left: 14,
    zIndex: 24,
  },
  pillWrap: {
    position: "absolute",
    left: 66,
    right: 66,
    alignItems: "center",
    zIndex: 22,
  },
  scorePill: {
    minHeight: 42,
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    ...Platform.select({
      ios: {
        shadowColor: "#142b3b",
        shadowOpacity: 0.14,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
      },
      android: { elevation: 4 },
      default: {},
    }),
  },
  scoreText: {
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    flexShrink: 1,
  },
  overtakeBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0,
  },
  rightTools: {
    position: "absolute",
    right: 14,
    gap: 10,
    alignItems: "center",
    zIndex: 22,
  },
  toolButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    zIndex: 30,
    maxHeight: "62%",
    ...Platform.select({
      ios: {
        shadowColor: "#142b3b",
        shadowOpacity: 0.16,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: -4 },
      },
      android: { elevation: 12 },
      default: {},
    }),
  },
  grabber: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 10,
  },
  receiptText: {
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    textAlign: "center",
    marginBottom: 12,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  speedButton: {
    minWidth: 52,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  replayButton: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 16,
  },
  doneButton: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  standingsToggle: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    paddingHorizontal: 4,
  },
  standingsScroll: {
    maxHeight: 240,
  },
});
