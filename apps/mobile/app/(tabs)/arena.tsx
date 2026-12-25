import { CompetitionSheetHeight } from "../../src/ui/competition-sheet-height";
import { PointsTimeline } from "../../src/features/points-timeline";
import { CompetitionPanel } from "../../src/features/competition-panel";
import { BroadcastFeedOverlay, RaceBroadcastToggles, useRaceBroadcastState } from "../../src/features/race-broadcast";
import { CompetitionTimelineProvider, CompetitionTimelineControls, useCompetitionTimeline } from "../../src/features/competition-timeline-context";
import { ReplayFocusProvider } from "../../src/features/replay-focus-context";
import { EventRegistration } from "../../src/features/event-registration";
import { SpecialEventFullscreen } from "../../src/features/special-event-fullscreen";
import { SpecialEventRegistrationSheet } from "../../src/features/special-event-sheet";
import { useSpecialEvents } from "../../src/features/use-special-events";
import { useCompeteExperience } from "../../src/features/compete-experience";
import { RaceUpdates } from "../../src/features/race-updates";
import { EventHome } from "../../src/features/event-home";
import { SportingWorld, sportingWorldStageHeight } from "../../src/features/sporting-world";
import { useCompetitionCourse } from "../../src/features/use-competition-course";
import { CompeteIcon, EventArt, CrewEvents, ExploreEvents, CompeteResults, OvertaekRankingsEntry } from "../../src/features/compete-home-sections";
import { CompeteHomeScroll } from "../../src/ui/compete-home-scroll";
import { CompeteSheet } from "../../src/ui/compete-sheet";
import { SectionStack, AppText } from "../../src/ui/section";
import { accountTimeZone, APP_TIMEZONE, buildSportingWorldModel, colorModeForLightPreset, COMPETE_CATEGORIES, competitionCourseWindow, competePeriodWindow, formatCompeteCountdown, resolveSportingWorldTarget, SHELL_SPACING, sortSpecialEvents, weeklyCompetitionLastDay, weeklyEventOptedIn, weeklyPeriodBounds, competitionQueue, competeNow, competitionTrack, eventRegistration, isWeeklyTeamEdition, weeklyTeamEntries, specialEventFormatLabel, specialEventStatusBadge, getAppColors, isMetricCompete, type CompeteCategory, type CompeteCountdown, type CompeteState, type CrewBoardPin, type CompeteEvent, type SportingWorldPin } from "@fitness-battle/shared";
import { ScopedThemeProvider, useAppTheme } from "../../src/appearance";
import { useLocalLightPreset } from "../../src/ui/use-local-light-preset";
import { useReplayLightPreset } from "../../src/ui/use-replay-light-preset";
import { useThemeColors } from "../../src/theme";
import { useFocusStyles } from "../../src/ui/focus";
import {
  SPORTS,
  type SportId,
} from "@fitness-battle/shared";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { BackHandler, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
import { CompetitionField } from "../../src/features/competition-field";
import { forgetCourseCameras } from "../../src/features/deferred-course-map";
import { QueuedField } from "../../src/features/queued-field";
import { SleepPanel } from "../../src/features/sleep-panel";
import { useAuth } from "../../src/lib/auth";
import { requestApi } from "../../src/lib/api";
import { mobileEnv } from "../../src/lib/env";
import { usePullRefresh } from "../../src/lib/use-activity-sync";
import { useCompeteStore } from "../../src/lib/compete-store";
import { trackProductEvent } from "../../src/lib/product-telemetry";
import { useBootOpened } from "../../src/ui/boot-readiness";

import { FocusSheet } from "../../src/ui/focus";
import { AmbientGoldWash } from "../../src/ui/ambient-gold-wash";
import Reanimated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

export default function ArenaRoute() { return <ArenaScreen />; }

/** Tab route stays mounted under the launch cover; full Compete UI waits until open. */
export function ArenaScreen({ persistent = false }: { persistent?: boolean }) {
  const bootOpened = useBootOpened();
  const colors = useThemeColors();
  if (!persistent && !bootOpened) {
    return <View style={{ flex: 1, backgroundColor: colors.paper }} />;
  }
  return <ArenaScreenBody persistent={persistent} />;
}

function ArenaScreenBody({ persistent = false }: { persistent?: boolean }) {
const f=useFocusStyles();
  const c = useThemeColors();
  const { width, height, fontScale } = useWindowDimensions();
  const {
    state,
    accountKey,
    dispatch,
    hasPendingSyncReview,
    refresh,
    canWrite,
    saveError,
  } = useCompeteStore();
  const { user, accessToken } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const experience = useCompeteExperience();
  const exit = experience.close;
  useEffect(() => {
    if (!persistent || !experience.immersive) return;
    const enrolled = experience.event?.sport === "sleep"
      ? state?.healthRatings.some(r => r.metric === "sleep" && r.optedIn)
      : state?.ratings.some(r => r.optedIn && r.sport === experience.event?.sport);
    if (experience.event?.account !== accountKey || state && !enrolled) experience.close();
  }, [accountKey, persistent, experience, state]);
  const focused = usePathname().endsWith("/arena");
  useEffect(() => { if (!persistent || !focused || !experience.immersive) return; const sub = BackHandler.addEventListener("hardwareBackPress", () => { exit(); return true; }); return () => sub.remove(); }, [focused, persistent, experience.immersive, exit]);
  const { event: requestedEvent, crewId: requestedCrew } = useGlobalSearchParams<{ event?: string; crewId?: string }>();
  const [registrationCrew, setRegistrationCrew] = useState<string | null>(null);
  const [joinError, setJoinError] = useState("");
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  const [athleteFocus, setAthleteFocus] = useState<{ id: string; request: number } | null>(null);
  const [courseOptions, setCourseOptions] = useState<React.ReactNode>(null);
  const [expandRequest, setExpandRequest] = useState(0);
  const [pointsFraction, setPointsFraction] = useState<number | null>(null);
  const globeScrollY = useSharedValue(0);
  const pullOffset = useSharedValue(0);
  const eventsBrowseOffset = useSharedValue(0);
  const scrolledDownForUnwind = useSharedValue(false);
  const stageHeight = sportingWorldStageHeight(width);
  const [headerHeight, setHeaderHeight] = useState(72);
  const [eventsFullHeight, setEventsFullHeight] = useState(0);
  const eventsFullHeightRef = useRef(0);
  const minPaneHeight = Math.min(eventsFullHeight || 360, Math.max(260, height - stageHeight - 210));
  const enrolledYRef = useRef(0);
  const specialYRef = useRef(0);
  const exploreYRef = useRef(0);
  const categoryYRef = useRef<Partial<Record<CompeteCategory, number>>>({});
  const scrollSeqRef = useRef(0);
  const [selectedPinState, setSelectedPinState] = useState<{ account: string; pinId: string; targetKey: string | null }>({ account: "", pinId: "", targetKey: null });
  const [globeFocusRequest, setGlobeFocusRequest] = useState(0);
  const [enrolledScrollReq, setEnrolledScrollReq] = useState<{ index: number; seq: number } | null>(null);
  const [specialScrollReq, setSpecialScrollReq] = useState<{ index: number; seq: number } | null>(null);
  const [categoryScrollReq, setCategoryScrollReq] = useState<{ categoryId: CompeteCategory; index: number; seq: number } | null>(null);
  useAnimatedReaction(
    () => ({ y: globeScrollY.value, pull: pullOffset.value }),
    ({ y, pull }) => {
      if (y > 48) {
        scrolledDownForUnwind.value = true;
      } else if (scrolledDownForUnwind.value && y <= 2) {
        scrolledDownForUnwind.value = false;
        if (eventsBrowseOffset.value > 0) eventsBrowseOffset.value = withTiming(0, { duration: 220 });
      }
      if (pull > 24 && eventsBrowseOffset.value > 0) {
        eventsBrowseOffset.value = withTiming(0, { duration: 220 });
      }
    },
  );
  const eventsOuterStyle = useAnimatedStyle(() => {
    if (eventsFullHeight <= 0) return { overflow: "hidden" as const };
    return {
      overflow: "hidden" as const,
      height: Math.max(minPaneHeight, eventsFullHeight - eventsBrowseOffset.value),
    };
  }, [eventsFullHeight, minPaneHeight]);
  const eventsInnerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -eventsBrowseOffset.value }],
  }));
  useEffect(() => { setPointsFraction(null); setAthleteFocus(null); setFeedProfileRequest(null); setSelectedAthleteId(null); }, [experience.event?.sport, accountKey]);
  const [feedProfileRequest, setFeedProfileRequest] = useState<{ id: string; request: number } | null>(null);
  // Leaving an event discards in-event view changes so re-entry matches its preview.
  const [fieldSession, setFieldSession] = useState(0);
  const wasImmersive = useRef(experience.immersive);
  useEffect(() => {
    if (wasImmersive.current && !experience.immersive) { forgetCourseCameras(); setFieldSession(value => value + 1); }
    wasImmersive.current = experience.immersive;
  }, [experience.immersive]);
  const [registrationBackground, setRegistrationBackground] = useState<{ account: string; state: CompeteState } | null>(null);
  const [register, setRegister] = useState(false);
  const [selection,setSelection]=useState<{account:string;sport:SportId|"sleep"}|null>(null);
  useEffect(()=>{if(requestedEvent&&(requestedEvent==="sleep"||SPORTS.some(s=>s.id===requestedEvent)))setSelection({account:accountKey,sport:requestedEvent as SportId|"sleep"});},[requestedEvent,accountKey]);
  const [individualDetails, setIndividualDetails] = useState(false);
  const [sport, setSport] = useState<SportId | "sleep" | null>(null);
  const specialEvents = useSpecialEvents(!persistent && focused && !experience.immersive);
  const pullRefresh = usePullRefresh();
  const refreshCompete = () => {
    if (hasPendingSyncReview) {
      void specialEvents.reload();
      return pullRefresh();
    }
    return Promise.all([pullRefresh(), specialEvents.reload()]);
  };
  const [specialView, setSpecialView] = useState<{ id: string; mode: "register" | "fullscreen" } | null>(null);
  const pendingTeamView = useRef<typeof specialView>(null);
  const [specialBusy, setSpecialBusy] = useState(false);
  const [specialError, setSpecialError] = useState("");
  const selectedSpecial = specialView
    ? specialEvents.editions.find(item => item.id === specialView.id) ?? null
    : null;
  const joinFlight = useRef<object | null>(null);
  const pendingEntry = useRef<CompeteEvent | null>(null);
  useEffect(() => { setRegister(false); setRegistrationBackground(null); setSport(null); setIndividualDetails(false); setRegistrationCrew(null); setJoinError(""); setSpecialView(null); setSpecialBusy(false); setSpecialError(""); joinFlight.current = null; pendingEntry.current = null; pendingTeamView.current = null; }, [accountKey]);
  const currentAccount = useRef(accountKey);
  currentAccount.current = accountKey;
  const latestState = useRef(state);
  latestState.current = state;
  useEffect(() => {
    if (!focused || !state || !requestedCrew || !requestedEvent || !SPORTS.some(s => s.id === requestedEvent)) return;
    if (!state.ratings.some(r => r.sport === requestedEvent && r.optedIn)) {
      setRegistrationBackground({ account: accountKey, state });
      setRegistrationCrew(requestedCrew); setSport(requestedEvent as SportId); setRegister(true); setJoinError("");
    }
    router.setParams({ crewId: undefined });
  }, [focused, state, requestedCrew, requestedEvent, router]);
  const weekCourseNow = state ? competeNow(state) : new Date();
  const weekCoursePeriod = weeklyPeriodBounds(weekCourseNow);
  const runCourseWindow = state ? competitionCourseWindow(state, weekCourseNow, "running") : null;
  const cycleCourseWindow = state ? competitionCourseWindow(state, weekCourseNow, "cycling") : null;
  const walkCourseWindow = state ? competitionCourseWindow(state, weekCourseNow, "walking") : null;
  const strengthCourseWindow = state ? competitionCourseWindow(state, weekCourseNow, "strength") : null;
  const weekCoursesEnabled = !persistent && Boolean(state);
  const runCourse = useCompetitionCourse("running", runCourseWindow?.startsAt.toISOString() ?? "", runCourseWindow?.endsAt.toISOString() ?? "", false, weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "running")));
  const cycleCourse = useCompetitionCourse("cycling", cycleCourseWindow?.startsAt.toISOString() ?? "", cycleCourseWindow?.endsAt.toISOString() ?? "", false, weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "cycling")));
  const walkCourse = useCompetitionCourse("walking", walkCourseWindow?.startsAt.toISOString() ?? "", walkCourseWindow?.endsAt.toISOString() ?? "", false, weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "walking")));
  const strengthCourse = useCompetitionCourse("strength", strengthCourseWindow?.startsAt.toISOString() ?? "", strengthCourseWindow?.endsAt.toISOString() ?? "", false, weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "strength")));
  const sleepCourse = useCompetitionCourse("sleep", weekCoursePeriod.startsAt.toISOString(), weekCoursePeriod.endsAt.toISOString(), false, weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "sleep")));
  const [, updateClock] = useState(0);
  const requestedPreCheck = persistent && experience.event?.account === accountKey ? experience.event.sport : selection?.account === accountKey ? selection.sport : null;
  const liveHeaderRemainingMs = state
    ? Math.max(
        0,
        (requestedPreCheck && requestedPreCheck !== "sleep"
          ? competePeriodWindow(state, weekCourseNow, requestedPreCheck)
          : weekCoursePeriod
        ).endsAt.getTime() - weekCourseNow.getTime(),
      )
    : 0;
  const underDayClock = !persistent && liveHeaderRemainingMs > 0 && liveHeaderRemainingMs < 86_400_000;
  useEffect(() => {
    const timer = setInterval(() => updateClock(value => value + 1), underDayClock ? 1_000 : 30_000);
    return () => clearInterval(timer);
  }, [underDayClock]);
  useEffect(() => {
    if (!state || state.demoNow) return;
    const starts = [...state.enrollments.map(e => Date.parse(e.waveStart)), ...state.healthRatings.filter(r => r.optedIn).map(r => Date.parse(r.lockPeriod))].filter(at => at > Date.now());
    if (!starts.length) return;
    const timer = setTimeout(() => { updateClock(value => value + 1); void refresh(); }, Math.min(...starts) - Date.now() + 50);
    return () => clearTimeout(timer);
  }, [state, refresh]);
  const [pointsView, setPointsView] = useState<"trajectory" | "event">("event");
  const { mode: appMode } = useAppTheme();
  const [pointsThemeOverride, setPointsThemeOverride] = useState<"light" | "dark" | null>(null);
  const active = state ? state.ratings.filter((rating) => rating.optedIn) : [];
  const sleepOptedIn = state ? state.healthRatings.some(r => r.metric === "sleep" && r.optedIn) : false;
  const individualRegistered = sport === "sleep" ? sleepOptedIn : state?.ratings.some(rating => rating.sport === sport && rating.optedIn) ?? false;
  const requested = persistent && experience.event?.account === accountKey ? experience.event.sport : selection?.account === accountKey ? selection.sport : null;
  const selectedSport = state ? (requested && (requested === "sleep" ? sleepOptedIn : active.some(r => r.sport === requested))
    ? requested : active.find(r => r.sport === state.primary)?.sport ?? active[0]?.sport ?? (sleepOptedIn ? "sleep" : null)) : null;
  const broadcast = useRaceBroadcastState(`${accountKey}:${selectedSport ?? "none"}`);
  useEffect(() => {
    if (!experience.immersive) setPointsThemeOverride(null);
  }, [experience.immersive, selectedSport]);
  if (!state) return null;
  const now = competeNow(state);
  const teamEntries = weeklyTeamEntries(specialEvents.editions, now);
  const teamOptions = teamEntries.filter(edition => edition.sport === sport);
  const hasFormatChoice = teamOptions.length > 0 && !registrationCrew;
  const showFormatChoice = hasFormatChoice && !individualDetails;
  const teamSports = new Set(teamEntries.map(edition => edition.sport));
  const featuredEditions = specialEvents.editions.filter(edition => !isWeeklyTeamEdition(edition) || edition.entry || edition.partnerInvitePending);

  const headerPeriod = selectedSport && selectedSport !== "sleep" ? competePeriodWindow(state, now, selectedSport) : weeklyPeriodBounds(now);
  const dateOptions: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone: APP_TIMEZONE };
  const dateRange = `${headerPeriod.startsAt.toLocaleDateString("en-US", dateOptions)} – ${weeklyCompetitionLastDay(headerPeriod.endsAt).toLocaleDateString("en-US", dateOptions)}`;
  const remainingMs = Math.max(0, headerPeriod.endsAt.getTime() - now.getTime());
  const countdown = formatCompeteCountdown(remainingMs);
  const globeSourceState = registrationBackground?.account === accountKey ? registrationBackground.state : state;
  const worldModel = buildSportingWorldModel(
    globeSourceState,
    now,
    {
      running: runCourse.course,
      cycling: cycleCourse.course,
      walking: walkCourse.course,
      strength: strengthCourse.course,
      sleep: sleepCourse.course,
    },
    { specialEvents: featuredEditions },
  );
  const activePinId =
    selectedPinState.account === accountKey && worldModel.pins.some(pin => pin.id === selectedPinState.pinId)
      ? selectedPinState.pinId
      : worldModel.defaultSelectedId;
  const preferredTargetKey = selectedPinState.account === accountKey ? selectedPinState.targetKey : null;
  const selectedTarget = resolveSportingWorldTarget(worldModel.pins, activePinId, preferredTargetKey);
  const cityByEvent = Object.fromEntries(worldModel.events.map(item => [item.id, item.shortLabel])) as Partial<Record<CompeteEvent, string>>;
  const cityByEdition = Object.fromEntries(worldModel.specialPins.map(item => [item.editionId, item.shortLabel])) as Record<string, string>;
  const orderedEnrolledKeys: CompeteEvent[] = [
    ...globeSourceState.ratings.filter(r => r.optedIn).map(r => r.sport),
    ...(globeSourceState.healthRatings.some(r => r.optedIn) ? (["sleep"] as const) : []),
  ];
  const orderedSpecials = sortSpecialEvents(featuredEditions);
  const scrollEventsContainerTo = (rawSectionY: number) => {
    const maxBrowse = Math.max(0, eventsFullHeightRef.current - minPaneHeight);
    const clamped = Math.max(0, Math.min(rawSectionY, maxBrowse));
    eventsBrowseOffset.value = withTiming(clamped, { duration: 280 });
  };
  const handleSelectPin = (pin: SportingWorldPin, source: "tap" | "auto") => {
    const nextTarget = resolveSportingWorldTarget(worldModel.pins, pin.id, source === "tap" ? pin.targetKey : preferredTargetKey) ?? {
      pinId: pin.id,
      section: pin.targetSection,
      targetKey: pin.targetKey,
      categoryId: pin.categoryId,
    };
    setSelectedPinState({ account: accountKey, pinId: pin.id, targetKey: nextTarget.targetKey });
    if (nextTarget.section === "enrolled") {
      const idx = orderedEnrolledKeys.indexOf(nextTarget.targetKey as CompeteEvent);
      if (idx >= 0) {
        scrollSeqRef.current += 1;
        setEnrolledScrollReq({ index: idx, seq: scrollSeqRef.current });
      }
      scrollEventsContainerTo(enrolledYRef.current);
      return;
    }
    if (nextTarget.section === "special") {
      const idx = orderedSpecials.findIndex(edition => edition.id === nextTarget.targetKey);
      if (idx >= 0) {
        scrollSeqRef.current += 1;
        setSpecialScrollReq({ index: idx, seq: scrollSeqRef.current });
      }
      scrollEventsContainerTo(specialYRef.current);
      return;
    }
    if (nextTarget.categoryId) {
      const category = COMPETE_CATEGORIES.find(cat => cat.id === nextTarget.categoryId);
      const idx = category ? (category.events as readonly CompeteEvent[]).indexOf(nextTarget.targetKey as CompeteEvent) : -1;
      if (idx >= 0) {
        scrollSeqRef.current += 1;
        setCategoryScrollReq({ categoryId: nextTarget.categoryId, index: idx, seq: scrollSeqRef.current });
      }
      scrollEventsContainerTo(exploreYRef.current + (categoryYRef.current[nextTarget.categoryId] ?? 0));
    }
  };
  const focusGlobeFromCarousel = (pin: SportingWorldPin | undefined) => {
    if (!pin) return;
    setSelectedPinState({ account: accountKey, pinId: pin.id, targetKey: pin.targetKey });
    setGlobeFocusRequest(req => req + 1);
  };
  const queue = selectedSport ? competitionQueue(state, selectedSport, now) : null;
  const queued = Boolean(queue?.queued || queue?.awaitingField);
  const metricImmersive = selectedSport ? isMetricCompete(selectedSport) : false;
  const scopedPointsTheme = persistent && metricImmersive && !queued;
  const scopedMapTheme = experience.immersive && persistent && Boolean(selectedSport) && !metricImmersive && !queued;
  const pointsMode = pointsThemeOverride ?? appMode;
  const pointsPaper = scopedPointsTheme ? getAppColors(pointsMode).paper : c.paper;
  const track = competitionTrack(selectedSport && selectedSport !== "sleep" ? selectedSport : state.primary);
  const arenaSport = selectedSport && selectedSport !== "sleep" ? selectedSport : state.primary;
  function openRegistration(event: CompeteEvent | null = null) {
    if (!state) return;
    setIndividualDetails(false);
    setRegistrationBackground({ account: accountKey, state });
    setRegistrationCrew(null); setJoinError("");
    setSport(event);
    joinFlight.current = null;
    setRegister(true);
  }
  async function claimEntry() {
    if (!sport || joinFlight.current || !canWrite || (sport === "sleep" ? sleepOptedIn : active.some(r => r.sport === sport))) return;
    if (!user || !state!.onboardingCompleted) {
      setRegister(false); router.navigate(user ? "/onboarding" : "/athlete"); return;
    }
    const flight = {};
    joinFlight.current = flight; setJoinError("");
    const joiningAccount = accountKey;
    try {
      if (sport === "sleep") {
        dispatch({ type: "opt-in-health", metric: "sleep", accountId: user.id });
        trackProductEvent("battle_joined", {
          battle_id: "sleep",
          source: registrationCrew ? "arena_crew" : "arena",
        });
      } else {
        let crewBoard: CrewBoardPin | null = null;
        if (registrationCrew) {
          const result = await requestApi<{ pin: CrewBoardPin }>(mobileEnv.apiUrl, accessToken, "/api/crews/field", { body: { crewId: registrationCrew } });
          if (!result.pin || result.pin.sport !== sport) throw Error("Could not join this crew event.");
          crewBoard = result.pin;
        }
        if (currentAccount.current !== joiningAccount || joinFlight.current !== flight) return;
        if (latestState.current?.ratings.some(r => r.sport === sport && r.optedIn)) throw Error("You already have an entry for this sport.");
        dispatch({ type: "set-primary", sport, accountId: user.id });
        dispatch({ type: "opt-in", sport, crewBoard, accountId: user.id });
        trackProductEvent("battle_joined", {
          battle_id: sport,
          source: registrationCrew ? "arena_crew" : "arena",
        });
        trackProductEvent("cta_clicked", {
          id: "arena.claim_entry",
          screen: "/arena",
          label: "Join event",
        });
      }
      setSelection({ account: accountKey, sport });
    } catch (e) {
      if (currentAccount.current === joiningAccount && joinFlight.current === flight) { joinFlight.current = null; setJoinError(e instanceof Error ? e.message : "Could not join this event."); }
    }
  }


  const content = (
    <SafeAreaView pointerEvents={persistent ? "box-none" : "auto"} style={[f.safe, persistent && { backgroundColor: "transparent" }]} edges={persistent ? [] : ["top"]}>
      {!persistent && <AmbientGoldWash scrollOffset={globeScrollY} pullOffset={pullOffset} />}
      {persistent && selectedSport ? (
        <CompetitionField
          key={`${accountKey}:${selectedSport}:${state.units}:${fieldSession}`}
          competeEvent={selectedSport}
          sport={arenaSport}
          track={track}
          persistent
          backgroundMode
          externalAthleteFocus={athleteFocus}
          externalProfileRequest={feedProfileRequest}
          onAthleteSelected={setSelectedAthleteId}
          onOptionsChange={setCourseOptions}
          presentationActive={experience.immersive}
          onExit={exit}
          chartView={pointsView}
          onChartViewChange={setPointsView}
          timelineFraction={pointsFraction}
          onTimelineChange={setPointsFraction}
        />
      ) : null}
      {persistent && experience.immersive && <View style={{ position: "absolute", top: insets.top + 54, right: 16, zIndex: 20 }}>{courseOptions}</View>}
      {persistent && experience.immersive && selectedSport && selectedSport !== "sleep" && !queued && (
        <BroadcastFeedOverlay visible={broadcast.showFeedOverlay}>
          <RaceUpdates state={state} sport={selectedSport} active variant="overlay" maxRows={4} onDismiss={broadcast.toggleFeed} onSelectActor={id => setFeedProfileRequest(prev => ({ id, request: (prev?.request ?? 0) + 1 }))} />
        </BroadcastFeedOverlay>
      )}
      {!persistent ? (
        <>
          <SportingWorld
            model={worldModel}
            selectedPinId={activePinId}
            focusRequest={globeFocusRequest}
            headerOffsetTop={SHELL_SPACING.md + headerHeight + SHELL_SPACING.section}
            scrollY={globeScrollY}
            pullOffset={pullOffset}
            onSelectPin={handleSelectPin}
          />
          <CompeteHomeScroll
            scrollOffset={globeScrollY}
            pullOffset={pullOffset}
            globeWindowHeight={stageHeight}
            onHeaderHeightChange={setHeaderHeight}
            onRefresh={refreshCompete}
            header={(
              <View pointerEvents="none" style={{ gap: 6, backgroundColor: "transparent" }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "nowrap", gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 }}>
                    <CompeteIcon name="wreath" size={32} gold />
                    <AppText role="display" accessibilityRole="header">Compete</AppText>
                  </View>
                  <CompeteHeaderCountdown countdown={countdown} />
                </View>
                <AppText role="body" secondary>{dateRange}</AppText>
              </View>
            )}
          >
            <View style={{ gap: SHELL_SPACING.section }}>
              <Reanimated.View style={[{ marginHorizontal: -SHELL_SPACING.page, paddingHorizontal: SHELL_SPACING.page, backgroundColor: c.paper }, eventsOuterStyle]}>
                <Reanimated.View style={eventsInnerStyle}>
                  <View
                    onLayout={event => {
                      const nextHeight = event.nativeEvent.layout.height;
                      eventsFullHeightRef.current = nextHeight;
                      setEventsFullHeight(prev => (Math.abs(prev - nextHeight) > 1 ? nextHeight : prev));
                    }}
                    style={{ gap: SHELL_SPACING.section }}
                  >
                    <View onLayout={event => { enrolledYRef.current = event.nativeEvent.layout.y; }}>
                      <EventHome
                        active={focused && !experience.immersive}
                        state={globeSourceState}
                        accountKey={accountKey}
                        selectedEventKey={selectedTarget?.section === "enrolled" ? (selectedTarget.targetKey as CompeteEvent) : null}
                        cityByEvent={cityByEvent}
                        scrollRequest={enrolledScrollReq}
                        onFocusEvent={event => {
                          const pin = worldModel.pins.find(item => item.targetSection === "enrolled" && item.targetKey === event)
                            ?? worldModel.pins.find(item => item.targetKey === event);
                          focusGlobeFromCarousel(pin);
                        }}
                        onEnter={experience.enter}
                        onRecovery={() => experience.enter(accountKey, "sleep")}
                      />
                    </View>
                    <View onLayout={event => { specialYRef.current = event.nativeEvent.layout.y; }}>
                      <CrewEvents
                        state={state}
                        editions={featuredEditions}
                        now={now}
                        selectedEditionId={selectedTarget?.section === "special" ? selectedTarget.targetKey : null}
                        cityByEdition={cityByEdition}
                        scrollRequest={specialScrollReq}
                        onFocusEdition={editionId => {
                          const pin = worldModel.pins.find(item => item.targetSection === "special" && item.targetKey === editionId);
                          focusGlobeFromCarousel(pin);
                        }}
                        onChoose={() => router.navigate("/field")}
                        onSelectEdition={edition => { setSpecialError(""); setSpecialView({ id: edition.id, mode: edition.entry ? "fullscreen" : "register" }); }}
                      />
                    </View>
                    <View onLayout={event => { exploreYRef.current = event.nativeEvent.layout.y; }}>
                      <ExploreEvents
                        teamSports={teamSports}
                        now={now}
                        state={globeSourceState}
                        selectedEventKey={selectedTarget?.section === "registration" ? (selectedTarget.targetKey as CompeteEvent) : null}
                        cityByEvent={cityByEvent}
                        categoryScrollRequest={categoryScrollReq}
                        onCategoryLayout={(catId, y) => { categoryYRef.current[catId] = y; }}
                        onChoose={event => {
                          if (event !== "sleep" && teamSports.has(event)) openRegistration(event);
                          else if (event === "sleep" && sleepOptedIn) experience.enter(accountKey, "sleep");
                          else if (event !== "sleep" && active.some(r => r.sport === event)) experience.enter(accountKey, event);
                          else openRegistration(event);
                        }}
                      />
                    </View>
                  </View>
                </Reanimated.View>
              </Reanimated.View>
              <CompeteResults
                state={state}
                onHistory={() => router.push("/progress-history")}
                onRankings={() => router.push("/benchmarks")}
              />
              {user?.mode === "supabase" && <OvertaekRankingsEntry onPress={() => router.push("/leaderboards")} />}
            </View>
          </CompeteHomeScroll>
        </>
      ) : (
        <CompeteSheet
          fixedDock={persistent && (queued || !metricImmersive)}
          scrollable={!queued}
          expandRequest={expandRequest}
          snapRequest={persistent && !queued && selectedSport !== "sleep" ? broadcast.snapRequest : null}
          defaultIndex={queued ? 1 : 0}
          fullPageTitle="Standings"
          onIndexChange={broadcast.onSheetIndexChange}
          active={focused && experience.immersive}
          overview={persistent && !queue?.queued && !queue?.awaitingField ? metricImmersive && selectedSport ? <PointsTimeline state={state} event={selectedSport} fraction={pointsFraction} onChange={setPointsFraction} /> : <View style={{ gap: 4 }}><RaceBroadcastToggles feedActive={broadcast.showFeedOverlay} standingsActive={broadcast.standingsOpen} onToggleFeed={broadcast.toggleFeed} onToggleStandings={broadcast.toggleStandings} /><CompetitionTimelineControls /></View> : undefined}
        >
          <SectionStack divided={false}>
            {selectedSport && selectedSport !== "sleep" ? queue?.queued || queue?.awaitingField ? <View style={{ gap: 16 }}><QueuedField state={state} event={selectedSport} now={now} onCancel={() => { dispatch({ type: "opt-out", sport: selectedSport }); }} /></View> : <CompetitionPanel key={`${accountKey}:${selectedSport}:${headerPeriod.startsAt.toISOString()}`} active={focused && experience.immersive} modeOverride="standings" hideHeader standings={<CompetitionField sport={selectedSport} track={track} timelineFraction={metricImmersive ? pointsFraction : undefined} standingsOnly standingsSelectedId={selectedAthleteId} onFocusAthlete={id => { setSelectedAthleteId(id); setAthleteFocus(previous => ({ id, request: (previous?.request ?? 0) + 1 })); }} />} activity={visible => <RaceUpdates state={state} sport={selectedSport} active={visible} />} /> : selectedSport === "sleep" ? queue?.queued || queue?.awaitingField ? <QueuedField state={state} event="sleep" now={now} onCancel={() => { dispatch({ type: "opt-out-health", metric: "sleep" }); }} /> : <SleepPanel state={state} dispatch={dispatch} hideChart /> : null}
          </SectionStack>
        </CompeteSheet>
      )}
      <FocusSheet open={register} hideTitle={Boolean(sport)} title={registrationCrew ? "Crew Derby" : sport ? `${eventRegistration(state, sport, now).name} Registration` : "Choose an event"} onClose={() => { joinFlight.current = null; setRegister(false); }} onClosed={() => {
        setRegistrationBackground(null);
        const teamView = pendingTeamView.current;
        pendingTeamView.current = null;
        if (teamView) {
          setSpecialError("");
          setSpecialView(teamView);
          return;
        }
        const event = pendingEntry.current;
        pendingEntry.current = null;
        if (event) experience.enter(accountKey, event);
      }}>
        {showFormatChoice && sport ? <View style={{ gap: 12 }}>
          <AppText role="heading" accessibilityRole="header">{eventRegistration(state, sport, now).name}</AppText>
          <AppText role="body" secondary>Enter either format or both.</AppText>
          <View style={{ flexDirection: width < 360 || fontScale > 1.2 ? "column" : "row", gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <FormatCard sport={sport} title="Individual" description="Compete on your own" entered={individualRegistered} onPress={() => {
                if (individualRegistered) { pendingEntry.current = sport; setRegister(false); }
                else setIndividualDetails(true);
              }} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
              {teamOptions.map(edition => <FormatCard
                key={edition.id}
                sport={sport}
                title="Team"
                description={edition.title}
                format={specialEventFormatLabel(edition.config)}
                team
                entered={edition.entry?.status === "registered" || edition.entry?.status === "active"}
                action={edition.entry || edition.partnerInvitePending ? specialEventStatusBadge(edition, now) : undefined}
                onPress={() => {
                  pendingTeamView.current = { id: edition.id, mode: edition.entry ? "fullscreen" : "register" };
                  setRegister(false);
                }}
              />)}
            </View>
          </View>
        </View> : sport ? <EventRegistration key={`${accountKey}:${sport}`} state={state} event={sport} crew={Boolean(registrationCrew)} registered={individualRegistered} error={joinError || saveError || undefined} onBack={hasFormatChoice ? () => setIndividualDetails(false) : undefined} onClaim={() => void claimEntry()} onView={() => { pendingEntry.current = sport; setRegister(false); }} /> : <View style={{ gap: 10 }}>
          {[...SPORTS.map(item => ({ id: item.id, name: item.name })), { id: "sleep" as const, name: "Sleep & recovery" }].filter(item => item.id === "sleep" ? !sleepOptedIn : !active.some(r => r.sport === item.id)).map(item => {
            const registered = item.id === "sleep" ? sleepOptedIn : active.some(r => r.sport === item.id);
            return <Pressable key={item.id} accessibilityRole="button" disabled={registered} accessibilityLabel={`${item.name}, ${registered ? "already registered" : "view event details"}`} onPress={() => setSport(item.id)} style={[f.chip, { opacity: registered ? 0.5 : 1 }]}><AppText role="label">{item.name}</AppText><AppText role="caption" secondary>{registered ? "Already registered" : "View event details →"}</AppText></Pressable>;
          })}
        </View>}
      </FocusSheet>
      {selectedSpecial && specialView?.mode === "register" ? (
        <FocusSheet open hideTitle title={selectedSpecial.title} onClose={() => { if (!specialBusy) setSpecialView(null); }}>
          <SpecialEventRegistrationSheet
            onPartnerChanged={specialEvents.refreshPartnerEntries}
            state={state}
            edition={selectedSpecial}
            busy={specialBusy}
            error={specialError}
            onRegister={async options => {
              if (!user || !state.onboardingCompleted) {
                setSpecialView(null);
                router.navigate(user ? "/onboarding" : "/athlete");
                return;
              }
              setSpecialBusy(true);
              setSpecialError("");
              try {
                await specialEvents.register(selectedSpecial.id, options);
                setSpecialView({ id: selectedSpecial.id, mode: "fullscreen" });
              } catch (err) {
                setSpecialError(err instanceof Error ? err.message : "Could not register.");
              } finally {
                setSpecialBusy(false);
              }
            }}
            onCancel={async () => {
              setSpecialBusy(true);
              setSpecialError("");
              try {
                await specialEvents.cancel(selectedSpecial.id);
                setSpecialView(null);
              } catch (err) {
                setSpecialError(err instanceof Error ? err.message : "Could not cancel registration.");
              } finally {
                setSpecialBusy(false);
              }
            }}
            onClose={() => { if (!specialBusy) setSpecialView(null); }}
          />
        </FocusSheet>
      ) : null}
      {selectedSpecial && specialView?.mode === "fullscreen" ? (
        <SpecialEventFullscreen
          state={state}
          edition={selectedSpecial}
          busy={specialBusy}
          error={specialError}
          onCancel={async () => {
            setSpecialBusy(true);
            setSpecialError("");
            try {
              await specialEvents.cancel(selectedSpecial.id);
              setSpecialView(null);
            } catch (err) {
              setSpecialError(err instanceof Error ? err.message : "Could not cancel registration.");
            } finally {
              setSpecialBusy(false);
            }
          }}
          onClose={() => { if (!specialBusy) setSpecialView(null); }}
        />
      ) : null}
    </SafeAreaView>
  );
  return (
    <ReplayFocusProvider><CompetitionSheetHeight><CompetitionTimelineProvider state={state} selection={{ sport: selectedSport && selectedSport !== "sleep" ? selectedSport : state.primary, track, periodStart: headerPeriod.startsAt.toISOString(), periodEnd: headerPeriod.endsAt.toISOString() }} enabled={persistent && Boolean(selectedSport) && !metricImmersive && !queued} active={focused && experience.immersive}>
      {scopedPointsTheme ? (
        <ScopedThemeProvider mode={pointsMode} onChangeMode={setPointsThemeOverride}>
          {content}
        </ScopedThemeProvider>
      ) : scopedMapTheme ? (
        <MapLightThemeScope timeZone={accountTimeZone(state)}>
          {content}
        </MapLightThemeScope>
      ) : content}
    </CompetitionTimelineProvider></CompetitionSheetHeight></ReplayFocusProvider>
  );
}

function MapLightThemeScope({ timeZone, children }: { timeZone?: string; children: React.ReactNode }) {
  const timeline = useCompetitionTimeline();
  const localLightPreset = useLocalLightPreset();
  const replayLightPreset = useReplayLightPreset({
    active: Boolean(timeline?.frame),
    timeMs: timeline?.timeMs ?? 0,
    timeZone,
    scrubbing: timeline?.scrubbing ?? false,
    playing: timeline?.playing ?? false,
  });
  return (
    <ScopedThemeProvider mode={colorModeForLightPreset(replayLightPreset ?? localLightPreset)}>
      {children}
    </ScopedThemeProvider>
  );
}

function CompeteHeaderCountdown({ countdown }: { countdown: CompeteCountdown }) {
  return (
    <AppText
      role="heading"
      numberOfLines={1}
      accessibilityLabel={countdown.mode === "clock" ? `Ends in ${countdown.label}` : undefined}
      style={{ fontVariant: ["tabular-nums"], flexShrink: 0 }}
    >
      {countdown.mode === "clock" ? `${countdown.label} left` : countdown.label}
    </AppText>
  );
}

function FormatCard({ sport, title, description, format, team, entered, action, onPress }: {
  sport: CompeteEvent;
  title: string;
  description: string;
  format?: string;
  team?: boolean;
  entered: boolean;
  action?: string;
  onPress(): void;
}) {
  const c = useThemeColors();
  const label = entered ? "View race" : action ?? "View details";
  return <Pressable accessibilityRole="button" accessibilityLabel={team || entered ? [title, team ? description : null, label].filter(Boolean).join(", ") : title} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 142, flexGrow: 1, justifyContent: "flex-end", gap: 5, padding: 12, borderRadius: 20, borderWidth: 1, borderColor: c.line, overflow: "hidden", backgroundColor: team ? c.actionSoft : c.accentSecondarySoft, opacity: pressed ? 0.7 : 1 })}>
    <EventArt event={sport} gold={team} />
    <AppText role="label">{title}</AppText>
    <AppText role="caption" secondary>{description}</AppText>
    {format && <AppText role="caption" secondary>{format}</AppText>}
    <View style={{ alignSelf: "flex-start", marginTop: 3, backgroundColor: entered ? c.card : c.actionPrimary, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5 }}>
      <AppText role="caption" style={{ color: entered ? c.ink : c.textOnAction }}>{label}</AppText>
    </View>
  </Pressable>;
}
