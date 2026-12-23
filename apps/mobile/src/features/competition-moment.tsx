import { useCourseFollow } from "../ui/use-course-follow";
import { FieldGroundSwitcher } from "../ui/field-ground-switcher";
import { FieldArenaChromeStack } from "../ui/field-arena-chrome-stack";
import { createThemedStyles, useThemedStyles, useThemeColors } from "../theme";
import { startActivePlayback } from "../ui/active-playback";
import { useCompetitionCourse } from "./use-competition-course";
import { GeographicCourse } from "./geographic-course";
import { CompetitionPanel } from "./competition-panel";
import { RaceUpdates } from "./race-updates";
import { StandingsList } from "./standings-list";
import { AthleteProfileSheet, type AthleteProfileSelection } from "./athlete-profile-sheet";
import { CompeteSheet } from "../ui/compete-sheet";
import { useCompetitionSheetHeight } from "../ui/competition-sheet-height";
import { IconButton } from "../ui/icon-button";
import { FieldViewSwitcher } from "../ui/field-view-switcher";
import { CompeteTimeSeriesChart } from "../ui/compete-time-series-chart";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DEMO_RACE_COURSE,
  competitionMomentProgressSummary,
  competitionMomentScene,
  competitionTrack,
  competePeriodWindow,
  defaultCompeteFieldView,
  normalizeCompeteFieldView,
  formatArenaValue,
  onboardingSampleWorkoutCopy,
  type FieldMapChromeSlot,
  type FieldViewDimension,
  nextCompetitionReplaySpeed,
  weeklyBoard,
  type ArenaLane,
  type RaceCourse,
  type CoursePassEffectStyle,
  type CompetitionReplayTuning,
  type CompetitionMoment as Moment,
  type SportId,
} from "@fitness-battle/shared";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useCompeteStore } from "../lib/compete-store";
import { useFieldAppearance } from "../ui/field-course";
import { LaneTrack } from "../ui/lane-track";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { AppText, textStyle } from "../ui/section";
import { AppIcon } from "../ui/app-icon";
import { FocusButton, useFocusStyles } from "../ui/focus";
import { playCue, playPattern } from "../lib/haptics";
import { NotificationOptInStrip } from "./notification-opt-in";
import { FloatingCoreMoment } from "./floating-core-moment";

const ignore = () => {};
const zoomInBeats = [0.55, 0.83, 0.95, 0.985] as const;

const MAP_REVEAL_PROGRESS_LIMIT = 0.1;

export function CompetitionMoment({
  moment,
  remaining,
  onConfirm,
  nextSport,
  debug = false,
  embedded = false,
  practice = false,
  onOvertakeCountChange,
  onBack,
  dimension = defaultCompeteFieldView(moment.sport),
  course = null,
  autoStart = true,
  active = true,
  localMapFallback = false,
  interactiveHold = false,
  initialCompleted = false,
  floatingCore = false,
  passEffectStyle,
  earnedXp,
  replayTuning,
}: {
  moment: Moment;
  remaining: number;
  onConfirm: () => void;
  nextSport?: string;
  debug?: boolean;
  embedded?: boolean;
  practice?: boolean;
  onOvertakeCountChange?: (count: number) => void;
  onBack?: () => void;
  dimension?: FieldViewDimension;
  course?: RaceCourse | null;
  autoStart?: boolean;
  active?: boolean;
  localMapFallback?: boolean;
  interactiveHold?: boolean;
  initialCompleted?: boolean;
  floatingCore?: boolean;
  passEffectStyle?: CoursePassEffectStyle;
  earnedXp?: number;
  replayTuning?: CompetitionReplayTuning;
}) {
  if (floatingCore) {
    return (
      <FloatingCoreMoment
        moment={moment}
        remaining={remaining}
        onConfirm={onConfirm}
        nextSport={nextSport}
        passEffectStyle={passEffectStyle}
        earnedXp={earnedXp}
        debug={debug}
        course={course}
        active={active}
        localMapFallback={localMapFallback}
      />
    );
  }
  const c = useThemeColors();
  const f = useFocusStyles();
  const styles = useThemedStyles(stylesThemes);
  const { accountKey, state } = useCompeteStore();
  const period = state ? competePeriodWindow(state, undefined, moment.sport) : null;
  const { blocks } = useAthleteBlocks();
  const hiddenIds = useMemo(() => blocks.map((block) => block.id), [blocks]);
  const [appearance, setAppearance] = useFieldAppearance(accountKey, moment.sport);
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const reduced = useReducedMotion();
  const [rawViewDimension, setRawViewDimension] = useState<FieldViewDimension>(() =>
    interactiveHold ? "4d" : normalizeCompeteFieldView(moment.sport, dimension),
  );
  useEffect(() => {
    setRawViewDimension(interactiveHold ? "4d" : normalizeCompeteFieldView(moment.sport, dimension));
  }, [dimension, interactiveHold, moment.sport]);
  const viewDimension: FieldViewDimension = interactiveHold ? "4d" : rawViewDimension;
  const chooseView = (next: FieldViewDimension) => {
    if (interactiveHold) return;
    setRawViewDimension(normalizeCompeteFieldView(moment.sport, next));
  };
  const [mapChrome, setMapChrome] = useState<Partial<Record<FieldMapChromeSlot, ReactNode>> | null>(null);
  const { following, setFollowing, focusRequest, focus, toggleFollow } = useCourseFollow();
  const [mapSelection, setMapSelection] = useState(moment.plan.youId);
  const selectedMapAthlete = hiddenIds.includes(mapSelection) ? moment.plan.youId : mapSelection;
  const focusMapAthlete = (id: string) => {
    setMapSelection(id);
    focus();
  };
  const [profileAthlete, setProfileAthlete] = useState<AthleteProfileSelection | null>(null);
  const assigned = useCompetitionCourse(
    moment.sport,
    moment.periodStart ?? period?.startsAt.toISOString() ?? "",
    moment.periodEnd ?? period?.endsAt.toISOString() ?? "",
    debug,
    !course && viewDimension === "4d",
  );
  const [sceneReady, setSceneReady] = useState(false);
  useEffect(() => setSceneReady(false), [viewDimension]);

  const [progress, setProgress] = useState(
    interactiveHold ? (initialCompleted ? 1 : 0) : reduced && active ? 1 : 0,
  );
  const [playing, setPlaying] = useState(interactiveHold ? false : autoStart);
  const [holding, setHolding] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [replayGeneration, setReplayGeneration] = useState(0);
  const previousCount = useRef(initialCompleted ? 1 : 0);
  const previousFocus = useRef(0);
  const confirmed = useRef(false);
  useEffect(() => {
    if (!active) confirmed.current = false;
  }, [active]);
  useEffect(() => {
    confirmed.current = false;
  }, [moment.id]);
  const progressRef = useRef(progress);
  const lastReduced = useRef(reduced);
  const waitingForMap = viewDimension === "4d" && !sceneReady && (!localMapFallback || interactiveHold);
  progressRef.current = progress;
  const passedBy = !moment.plan.hasOvertake && Boolean(moment.plan.passedByIds?.length);
  const count = passedBy ? moment.plan.passedByIds?.length ?? 0 : moment.plan.overtakenIds.length;
  useEffect(() => {
    if (!active) return;
    if (lastReduced.current !== reduced) {
      lastReduced.current = reduced;
      if (!interactiveHold) {
        progressRef.current = 0;
        setProgress(0);
      }
    }
    if (reduced && !interactiveHold) {
      setProgress(1);
      return;
    }
    if (!playing || progressRef.current >= 1 || waitingForMap) return;
    const from = progressRef.current;
    const baseDuration = interactiveHold
      ? 2200
      : replayTuning?.durationMs ?? (6500 + count * 2200) * (embedded ? 1.5 : 1);
    const duration = baseDuration / speed;
    return startActivePlayback(duration * (1 - from), (next) => setProgress(from + (1 - from) * next));
  }, [moment.id, active, reduced, count, playing, speed, embedded, waitingForMap, replayGeneration, replayTuning?.durationMs, interactiveHold]);

  const stopHaptics = useRef<() => void>(() => {});
  useEffect(() => () => stopHaptics.current(), [moment.id]);
  const frame = competitionMomentScene(moment, progress, replayTuning);
  const summary = competitionMomentProgressSummary(moment, frame);
  useEffect(() => { onOvertakeCountChange?.(frame.count); }, [frame.count, onOvertakeCountChange]);
  useEffect(() => {
    const crossed = frame.count > previousCount.current;
    const focusBefore = previousFocus.current;
    previousCount.current = frame.count;
    previousFocus.current = frame.focus;
    if (!moment.plan.hasOvertake) return;
    if (reduced) {
      if (crossed) stopHaptics.current = playPattern("confirm");
      return;
    }
    if (!playing || frame.done) return;

    // Follow the camera envelope. Closer thresholds pack the taps near the pass.
    // A crossing takes priority if a frame advances through multiple beats.
    if (crossed) {
      void playCue("medium");
    } else if (zoomInBeats.some(beat => focusBefore < beat && frame.focus >= beat)) {
      void playCue(frame.focus >= 0.95 ? "light" : "soft");
    }
  }, [frame.count, frame.done, frame.focus, moment.plan.hasOvertake, playing, reduced]);

  const lanes: ArenaLane[] = frame.lanes.map((lane) => ({
    ...lane,
    you: Boolean(lane.you),
    ghost: false,
    values: [lane.value, lane.value, lane.value],
  }));
  const scores = useMemo(
    () => (state ? weeklyBoard(state, moment.sport, competitionTrack(moment.sport)) : []),
    [state, moment.sport],
  );
  const continueLabel = remaining > 1 ? `Continue (${remaining - 1} more)` : "Continue";
  const confirm = () => {
    if (!confirmed.current) {
      confirmed.current = true;
      onConfirm();
    }
  };
  const ended = progress >= 1;
  const { minimum: sheetMinimum } = useCompetitionSheetHeight();
  const optInFade = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (!ended) {
      optInFade.setValue(0);
      return;
    }
    if (reduced) {
      optInFade.setValue(1);
      return;
    }
    const anim = Animated.timing(optInFade, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [ended, reduced, optInFade]);
  const playbackIcon = ended ? "replay" : playing ? "pause" : "play";
  const playbackLabel = ended ? "Replay" : playing ? "Pause replay" : "Play replay";
  const togglePlayback = () => {
    if (ended) {
      previousCount.current = 0;
      previousFocus.current = 0;
      progressRef.current = 0;
      stopHaptics.current();
      setProgress(0);
      setPlaying(true);
      setReplayGeneration((value) => value + 1);
      return;
    }
    if (playing) stopHaptics.current();
    setPlaying((value) => !value);
  };

  const progressChip = practice && frame.count === 0 ? null : (
    <View
      pointerEvents="none"
      style={[
        styles.progressChip,
        summary.tone === "gain" && { borderColor: c.actionPrimary },
      ]}
    >
      <Text numberOfLines={1} style={{ ...textStyle("label"), color: c.ink, flexShrink: 1 }}>
        {practice ? "You passed Alex!" : summary.headline}
      </Text>
      {!practice && summary.overtakeLabel ? (
        <View style={[styles.overtakeBadge, { backgroundColor: c.actionSoft }]}>
          <Text style={{ ...textStyle("caption"), color: c.ink }}>{summary.overtakeLabel}</Text>
        </View>
      ) : null}
    </View>
  );

  const sampleCopy = useMemo(
    () => onboardingSampleWorkoutCopy(moment.sport as SportId),
    [moment.sport],
  );

  const startInteractiveSurge = () => {
    if (ended) return;
    setHolding(true);
    if (reduced) {
      setProgress(1);
      setPlaying(false);
      stopHaptics.current = playPattern("confirm");
      return;
    }
    setSpeed(1.35);
    setPlaying(true);
    void playCue("light");
  };

  const endInteractiveSurge = () => {
    setHolding(false);
    setSpeed(1);
    if (!reduced && progressRef.current < 1) {
      setPlaying(false);
    }
  };

  const replayInteractive = () => {
    previousCount.current = 0;
    previousFocus.current = 0;
    progressRef.current = 0;
    stopHaptics.current();
    setHolding(false);
    setPlaying(false);
    setSpeed(1);
    setProgress(0);
    setReplayGeneration((value) => value + 1);
    confirmed.current = false;
    onOvertakeCountChange?.(0);
  };

  const actionRow = interactiveHold ? (
    <View style={{ gap: 8 }}>
      <View
        style={{
          alignSelf: "center",
          backgroundColor: c.card,
          borderWidth: 1,
          borderColor: ended ? c.statusSuccess : c.actionPrimary,
          borderRadius: 16,
          paddingHorizontal: 14,
          paddingVertical: 9,
          gap: 3,
          width: "100%",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: ended ? c.statusSuccess : c.actionPrimary,
            }}
          />
          <AppText role="label" numberOfLines={1}>
            {ended ? sampleCopy.resultHeadline : `2nd place · ${sampleCopy.activity}`}
          </AppText>
        </View>
        <AppText role="caption" secondary numberOfLines={1}>
          {ended ? sampleCopy.resultDetail : "Hold below to move forward — release to pause."}
        </AppText>
      </View>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        {onBack && <IconButton icon="back" label="Back" onPress={onBack} />}
        {ended && <IconButton icon="replay" label="Replay" onPress={replayInteractive} />}
        <View style={{ flex: 1 }}>
          {ended ? (
            <FocusButton
              key="continue"
              label="Continue"
              onPress={confirm}
            />
          ) : (
            <FocusButton
              key="surge"
              label={holding || playing ? "Moving forward…" : "Hold to pass Alex"}
              onPressIn={startInteractiveSurge}
              onPressOut={endInteractiveSurge}
              onPress={() => {}}
            />
          )}
        </View>
      </View>
    </View>
  ) : (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
      {onBack && <IconButton icon="back" label="Back" onPress={onBack} />}
      <IconButton icon={playbackIcon} label={playbackLabel} onPress={togglePlayback} haptic={false} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Playback speed ${speed} times`}
        onPress={() => setSpeed(nextCompetitionReplaySpeed)}
        style={({ pressed }) => [
          f.button,
          f.secondary,
          styles.speedButton,
          pressed && { opacity: 0.78 },
        ]}
      >
        <Text style={{ ...textStyle("label"), color: c.ink, fontVariant: ["tabular-nums"] }}>
          {speed}×
        </Text>
      </Pressable>
      <View style={{ flex: 1 }}>
        <FocusButton label={practice ? "Continue" : continueLabel} onPress={confirm} />
      </View>
    </View>
  );

  const showLocalTrack = !interactiveHold && localMapFallback && viewDimension === "4d" && !sceneReady;
  const overlayControls = interactiveHold ? null : (
    <FieldArenaChromeStack slots={{
      view: <FieldViewSwitcher value={viewDimension} event={moment.sport} onChange={chooseView} />,
      ground: viewDimension === "2d" ? <FieldGroundSwitcher appearance={appearance} onChangeAppearance={setAppearance} /> : null,
      ...(viewDimension === "4d" && !showLocalTrack ? mapChrome : null),
    }} />
  );

  return (
    <View style={{ flex: 1 }}>
      <View
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        style={StyleSheet.absoluteFill}
        pointerEvents="box-none"
      >
        {!interactiveHold && viewDimension === "graph" && state ? (
          <CompeteTimeSeriesChart
            state={state}
            sport={moment.sport}
            track={competitionTrack(moment.sport)}
            selectedId={moment.plan.youId}
            momentReplay={{ moment, progress }}
            hiddenIds={hiddenIds}
            immersive
            hideHeader={practice}
            topInset={practice ? 150 : embedded ? 56 : insets.top}
            bottomInset={embedded ? 0 : insets.bottom}
            viewportHeight={height || undefined}
            active
          />
        ) : null}
        {viewDimension === "4d" && (!showLocalTrack || progress < MAP_REVEAL_PROGRESS_LIMIT) ? (
          <View style={[StyleSheet.absoluteFill, showLocalTrack && { opacity: 0 }]}
            pointerEvents={showLocalTrack ? "none" : "auto"}
            accessibilityElementsHidden={showLocalTrack}
            importantForAccessibility={showLocalTrack ? "no-hide-descendants" : "auto"}
          >
            <GeographicCourse
              presentationActive={active}
              trackBootLoading={!localMapFallback}
              allowNonGpsUnit={interactiveHold}
              cardSessionKey={replayGeneration}
              course={course ?? assigned.course ?? (debug || interactiveHold ? DEMO_RACE_COURSE : null)}
              error={assigned.error}
              onRetry={assigned.retry}
              hiddenIds={hiddenIds}
              onReady={() => { if (interactiveHold || !localMapFallback || progressRef.current < MAP_REVEAL_PROGRESS_LIMIT) setSceneReady(true); }}
              replay={frame}
              replayPlaying={playing && !frame.done}
              optionsTop={null}
              onMapChromeChange={embedded ? undefined : setMapChrome}
              mapFollowing={embedded ? undefined : following}
              onFollowChange={embedded ? undefined : setFollowing}
              followAthleteName={frame.lanes.find(lane => lane.id === selectedMapAthlete)?.name}
              onFollowChipPress={embedded ? undefined : () => toggleFollow(() => setMapSelection(selectedMapAthlete))}
              overlaysHidden={embedded && !practice}
              lanes={frame.lanes}
              unit={moment.unit}
              selectedId={embedded ? moment.plan.youId : selectedMapAthlete}
              focusRequest={focusRequest}
              onSelect={embedded ? ignore : focusMapAthlete}
            />
          </View>
        ) : null}
        {!interactiveHold && (viewDimension === "2d" || showLocalTrack) ? (
          height > 0 && (
            <LaneTrack
              replayFocusIds={frame.replayFocusIds}
              hiddenIds={hiddenIds}
              fullscreen
              focusOnMount
              followSelected
              animateSelection={false}
              appearance={appearance}
              height={height}
              lanes={lanes}
              unit={moment.unit}
              showGhost={false}
              selectedId={moment.plan.youId}
              index={2}
              onSelect={ignore}
              view={frame.view}
            />
          )
        ) : null}
      </View>

      {overlayControls ? (
        <View style={{ position: "absolute", top: practice ? 140 : embedded ? 12 : insets.top + 54, right: 16, zIndex: 20 }}>
          {overlayControls}
        </View>
      ) : null}

      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: practice ? 150 : embedded ? 12 : insets.top + 8,
          left: 16,
          right: 16,
          alignItems: "center",
          gap: 6,
          zIndex: 10,
        }}
      >
        {!embedded && (
          <View style={styles.topLabelWrap}>
            <View style={styles.sportPill}>
              <AppIcon name={moment.sport} size={14} color={c.ink} />
              <AppText role="caption">{summary.sportLabel}</AppText>
            </View>
          </View>
        )}
        {!interactiveHold ? progressChip : null}
      </View>

      {!reduced && frame.passEffects.length > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: "45%",
            alignSelf: "center",
            opacity: Math.max(...frame.passEffects.map((pass) => pass.strength)),
          }}
        >
          <Text style={{ ...textStyle("hero"), color: c.tennis }}>+1</Text>
        </View>
      )}

      {embedded ? (
        <View
          pointerEvents="box-none"
          style={{ position: "absolute", bottom: 16 + insets.bottom, left: 16, right: 16, alignItems: "center" }}
        >
          <View style={{ width: "100%", maxWidth: 420 }}>
            {actionRow}
          </View>
        </View>
      ) : (
        <>
          {!practice && ended && (
            <Animated.View
              pointerEvents="box-none"
              style={{
                position: "absolute",
                left: 16,
                right: 16,
                bottom: (sheetMinimum || insets.bottom + 120) + 12,
                zIndex: 25,
                opacity: optInFade,
              }}
            >
              <NotificationOptInStrip
                surface="competition_moment"
                hasOvertake={moment.plan.hasOvertake}
                variant="floating"
                debug={debug}
              />
            </Animated.View>
          )}
          <CompeteSheet
            active
            expandRequest={0}
            defaultIndex={0}
            overview={actionRow}
          >
          <CompetitionPanel
            active
            standings={
              <StandingsList
                selectedId={frame.ranked.find(lane => lane.you)?.id}
                ranked={frame.ranked}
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
            }
            activity={(visible) =>
              state ? <RaceUpdates state={state} sport={moment.sport} active={visible} moment={moment} revealCount={frame.done ? undefined : frame.count} /> : null
            }
          />
        </CompeteSheet>
        </>
      )}
      {!embedded && (
        <AthleteProfileSheet athlete={profileAthlete} onClose={() => setProfileAthlete(null)} />
      )}
    </View>
  );
}

const stylesThemes = createThemedStyles((themeColors) => {
  const c = themeColors;
  return {
    topLabelWrap: {
      minHeight: 34,
      paddingHorizontal: 56,
      justifyContent: "center",
      alignItems: "center",
    },
    sportPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
    },
    progressChip: {
      alignSelf: "center",
      marginHorizontal: 56,
      maxWidth: 236,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: c.card,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: c.line,
    },
    overtakeBadge: {
      flexShrink: 0,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    speedButton: {
      width: 56,
      paddingHorizontal: 0,
    },
  };
});
