"use client";
import { PointsTimeline } from "./points-timeline";
import { CompetitionTimelineProvider, CompetitionTimelineControls } from "./competition-timeline-context";
import { ReplayFocusProvider } from "@/features/replay/replay-focus-context";
import { CompetitionPanel } from "./competition-panel";
import { EventRegistration } from "./event-registration";
import { SpecialEventFullscreen } from "./special-event-fullscreen";
import { SpecialEventRegistrationSheet } from "./special-event-sheet";
import { useSpecialEvents } from "./use-special-events";
import { RaceUpdates } from "./race-updates";
import { CompeteIcon, EventArt, EventHome, CrewEvents, ExploreEvents, CompeteResults } from "./event-home";
import { SportingWorld } from "./sporting-world";
import { useCompetitionCourse } from "@/features/course/use-competition-course";
import { CompeteSheet } from "./compete-sheet";
import { AppParagraph, AppText, AppHeading } from "@/ui/section";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { playCue } from "@/lib/haptics";

import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { AuthPrompt } from "@/components/auth-gate";
import { FieldStage } from "@/features/field/components/field-stage";
import { buildFieldModel } from "@/features/field/model";
import { buildSplitBoard } from "@/features/split/model";
import { SleepPanel } from "@/features/health/sleep-panel";
import { QueuedField } from "./queued-field";
import "./queued-field.css";
import { Sheet } from "@/ui/sheet";
import { APP_TIMEZONE, buildSportingWorldModel, COMPETE_CATEGORIES, competitionCourseWindow, competitionQueue, competitionTrack, competeNow, competePeriodWindow, formatCompeteCountdown, isMetricCompete, primaryFreezePeriodStart, resolveSportingWorldTarget, sleepRenewal, sortSpecialEvents, SPORTS, weeklyCompetitionLastDay, weeklyEventOptedIn, weeklyPeriodBounds, eventRegistration, isWeeklyTeamEdition, weeklyTeamEntries, specialEventFormatLabel, specialEventStatusBadge, type CompeteCategory, type CompeteCountdown, type CompeteState, type CrewBoardPin, type CompeteEvent, type SportId, type SportingWorldPin } from "@fitness-battle/shared";

function CompeteHeaderCountdown({ countdown }: { countdown: CompeteCountdown }) {
  return (
    <AppText
      role="heading"
      className="compete-countdown-text"
      aria-label={countdown.mode === "clock" ? `Ends in ${countdown.label}` : undefined}
    >
      {countdown.mode === "clock" ? `${countdown.label} left` : countdown.label}
    </AppText>
  );
}

function FormatCard({ sport, title, description, format, team, entered, action, onClick }: {
  sport: CompeteEvent;
  title: string;
  description: string;
  format?: string;
  team?: boolean;
  entered: boolean;
  action?: string;
  onClick(): void;
}) {
  return <button type="button" className="compete-format-card" data-team={team} onClick={onClick}>
    <EventArt event={sport} gold={team} />
    <AppText role="label">{title}</AppText>
    <AppText role="caption" secondary>{description}</AppText>
    {format && <AppText role="caption" secondary>{format}</AppText>}
    <AppText role="caption" className="compete-format-action" data-entered={entered}>{entered ? "View race" : action ?? "View details"}</AppText>
  </button>;
}

function formatCompetitionDateRange(startsAt: Date, endsAt: Date): string {
  const lastDay = weeklyCompetitionLastDay(endsAt);
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    timeZone: APP_TIMEZONE,
  };
  return `${startsAt.toLocaleDateString("en-US", opts)} – ${lastDay.toLocaleDateString("en-US", opts)}`;
}

export function ArenaScreen({ tabActive = true, onExit }: { tabActive?: boolean; onExit?: () => void }) {
  const { state, dispatch, refresh, saveError, debugActive } = useCompete();
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedEvent = searchParams.get("event"), requestedCrew = searchParams.get("crewId");
  const [registrationCrew, setRegistrationCrew] = useState<string | null>(null);
  const [immersiveAccount, setImmersiveAccount] = useState<string | null>(null);
  const [athleteFocus, setAthleteFocus] = useState<{ id: string; request: number } | null>(null);
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  const standingsExternalFocus = useMemo(
    () => (selectedAthleteId ? { id: selectedAthleteId, request: 0 } : athleteFocus),
    [selectedAthleteId, athleteFocus],
  );
  const [courseOptions, setCourseOptions] = useState<ReactNode>(null);
  const [expandRequest, setExpandRequest] = useState(0);
  const immersive = immersiveAccount === (user?.id ?? "guest") && tabActive;
  const dismissImmersive = () => setImmersiveAccount(null);
  useEffect(() => { if (!tabActive) setImmersiveAccount(null); }, [tabActive]);
  const [authOpen, setAuthOpen] = useState(false);
  const [registrationBackground, setRegistrationBackground] = useState<{ account: string; state: CompeteState } | null>(null);
  const [register, setRegister] = useState(false);
  const [selection, setSelection] = useState<{account:string; sport:SportId|"sleep"}|null>(null);
  useEffect(()=>{if(tabActive&&requestedEvent&&(requestedEvent==="sleep"||SPORTS.some(s=>s.id===requestedEvent)))setSelection({account:user?.id??"guest",sport:requestedEvent as SportId|"sleep"});},[requestedEvent,user?.id,tabActive]);
  const [pointsFraction, setPointsFraction] = useState<number | null>(null);
  useEffect(() => { setPointsFraction(null); setAthleteFocus(null); setSelectedAthleteId(null); }, [selection?.sport, user?.id]);
  const [individualDetails, setIndividualDetails] = useState(false);
  const [sport, setSport] = useState<SportId | "sleep" | null>(null);
  const account = user?.id ?? "guest";
  const [joinBusy, setJoinBusy] = useState(false), [joinError, setJoinError] = useState("");
  const specialEvents = useSpecialEvents(tabActive && !immersive);
  const [specialView, setSpecialView] = useState<{ id: string; mode: "register" | "fullscreen" } | null>(null);
  const pendingTeamView = useRef<typeof specialView>(null);
  const [specialBusy, setSpecialBusy] = useState(false);
  const [specialError, setSpecialError] = useState("");
  const selectedSpecial = specialView
    ? specialEvents.editions.find((item) => item.id === specialView.id) ?? null
    : null;
  const joinFlight = useRef<object | null>(null), currentAccount = useRef(account);
  const pendingEntry = useRef<CompeteEvent | null>(null);
  currentAccount.current = account;
  const latestState = useRef(state);
  latestState.current = state;
  useEffect(() => { setRegister(false); setRegistrationBackground(null); setSport(null); setIndividualDetails(false); setRegistrationCrew(null); setJoinError(""); setJoinBusy(false); setSpecialView(null); setSpecialBusy(false); setSpecialError(""); joinFlight.current = null; pendingEntry.current = null; pendingTeamView.current = null; }, [account]);
  const [selectedPinState, setSelectedPinState] = useState<{ account: string; pinId: string; targetKey: string | null }>({ account: "", pinId: "", targetKey: null });
  const [enrolledScrollReq, setEnrolledScrollReq] = useState<{ index: number; seq: number } | null>(null);
  const [specialScrollReq, setSpecialScrollReq] = useState<{ index: number; seq: number } | null>(null);
  const [categoryScrollReq, setCategoryScrollReq] = useState<{ categoryId: CompeteCategory; index: number; seq: number } | null>(null);
  const scrollSeqRef = useRef(0);
  const eventsInnerRef = useRef<HTMLDivElement>(null);
  const enrolledSectionRef = useRef<HTMLDivElement>(null);
  const specialSectionRef = useRef<HTMLDivElement>(null);
  const categoryElementRefs = useRef<Partial<Record<CompeteCategory, HTMLDivElement | null>>>({});
  const [eventsBrowseOffset, setEventsBrowseOffset] = useState(0);
  const [eventsFullHeight, setEventsFullHeight] = useState(0);
  useEffect(() => {
    const inner = eventsInnerRef.current;
    if (!inner || typeof ResizeObserver === "undefined") return;
    const syncHeight = () => setEventsFullHeight(inner.offsetHeight);
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [immersive]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    let scrolledPast = false;
    const onScroll = () => {
      if (window.scrollY > 48) {
        scrolledPast = true;
      } else if (scrolledPast && window.scrollY <= 2) {
        scrolledPast = false;
        setEventsBrowseOffset(0);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const preNow = state ? competeNow(state) : new Date();
  const runCourseWindow = state ? competitionCourseWindow(state, preNow, "running") : null;
  const cycleCourseWindow = state ? competitionCourseWindow(state, preNow, "cycling") : null;
  const walkCourseWindow = state ? competitionCourseWindow(state, preNow, "walking") : null;
  const strengthCourseWindow = state ? competitionCourseWindow(state, preNow, "strength") : null;
  const sleepCourseWindow = state ? weeklyPeriodBounds(preNow) : null;
  const weekCoursesEnabled = tabActive && !immersive && Boolean(state);
  const runCourse = useCompetitionCourse("running", runCourseWindow?.startsAt.toISOString() ?? "", runCourseWindow?.endsAt.toISOString() ?? "", Boolean(debugActive), weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "running")));
  const cycleCourse = useCompetitionCourse("cycling", cycleCourseWindow?.startsAt.toISOString() ?? "", cycleCourseWindow?.endsAt.toISOString() ?? "", Boolean(debugActive), weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "cycling")));
  const walkCourse = useCompetitionCourse("walking", walkCourseWindow?.startsAt.toISOString() ?? "", walkCourseWindow?.endsAt.toISOString() ?? "", Boolean(debugActive), weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "walking")));
  const strengthCourse = useCompetitionCourse("strength", strengthCourseWindow?.startsAt.toISOString() ?? "", strengthCourseWindow?.endsAt.toISOString() ?? "", Boolean(debugActive), weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "strength")));
  const sleepCourse = useCompetitionCourse("sleep", sleepCourseWindow?.startsAt.toISOString() ?? "", sleepCourseWindow?.endsAt.toISOString() ?? "", Boolean(debugActive), weekCoursesEnabled && Boolean(state && weeklyEventOptedIn(state, "sleep")));
  const requestedPreCheck = selection?.account === account ? selection.sport : null;
  const headerPrePeriod = state
    ? requestedPreCheck && requestedPreCheck !== "sleep"
      ? competePeriodWindow(state, preNow, requestedPreCheck)
      : weeklyPeriodBounds(preNow)
    : null;
  const preMsLeft = headerPrePeriod ? Math.max(0, headerPrePeriod.endsAt.getTime() - preNow.getTime()) : 0;
  const underDayClock = !immersive && preMsLeft > 0 && preMsLeft < 86_400_000;

  useEffect(() => {
    if (!tabActive || !state || !requestedCrew || !requestedEvent || !SPORTS.some(s => s.id === requestedEvent)) return;
    if (!state.ratings.some(r => r.sport === requestedEvent && r.optedIn)) {
      setRegistrationBackground({ account: account, state });
      setRegistrationCrew(requestedCrew); setSport(requestedEvent as SportId); setRegister(true); setJoinError("");
    }
    router.replace(`/arena?event=${requestedEvent}`, { scroll: false });
  }, [tabActive, state, requestedCrew, requestedEvent, router]);

  useEffect(() => {
    if (!state || selection?.account !== account) return;
    const enrolled = selection.sport === "sleep" ? state.healthRatings.some(r => r.metric === "sleep" && r.optedIn) : state.ratings.some(r => r.sport === selection.sport && r.optedIn);
    if (!enrolled) setImmersiveAccount(null);
  }, [account, selection, state]);
  const [, updateClock] = useState(0);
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
  if (!state) return <AppParagraph typographyRole="body" className="fb-copy">Loading your lanes…</AppParagraph>;

  const now = competeNow(state);
  const teamEntries = weeklyTeamEntries(specialEvents.editions, now);
  const teamOptions = teamEntries.filter(edition => edition.sport === sport);
  const hasFormatChoice = teamOptions.length > 0 && !registrationCrew;
  const showFormatChoice = hasFormatChoice && !individualDetails;
  const teamSports = new Set(teamEntries.map(edition => edition.sport));
  const featuredEditions = specialEvents.editions.filter(edition => !isWeeklyTeamEdition(edition) || edition.entry || edition.partnerInvitePending);

  const frozen = state.frozenPeriods.includes(primaryFreezePeriodStart(state));
  const active = state.ratings.filter((r) => r.optedIn);
  const sleepRating = state.healthRatings.find((item) => item.metric === "sleep");
  const sleepOptedIn = Boolean(sleepRating?.optedIn);
  const individualRegistered = sport === "sleep" ? sleepOptedIn : state?.ratings.some(rating => rating.sport === sport && rating.optedIn) ?? false;

  const requested = selection?.account === account ? selection.sport : null;
  const selectedSport = requested && (requested === "sleep" ? sleepOptedIn : active.some(r=>r.sport===requested))
    ? requested : active.find(r=>r.sport===state.primary)?.sport ?? active[0]?.sport ?? (sleepOptedIn ? "sleep" : null);
  const track = competitionTrack(selectedSport && selectedSport !== "sleep" ? selectedSport : state.primary);
  const headerSport = selectedSport === "sleep" ? undefined : selectedSport;
  const period = headerSport
    ? competePeriodWindow(state, now, headerSport)
    : weeklyPeriodBounds(now);
  if (selectedSport === "sleep" && sleepRating?.optedIn && Date.parse(sleepRating.lockPeriod) <= now.getTime()) period.startsAt = new Date(sleepRating.lockPeriod);
  const queue = selectedSport ? competitionQueue(state, selectedSport, now) : null;
  if (selectedSport === "sleep" && queue && !queue.queued) period.endsAt = new Date(queue.end);
  const queued = Boolean(queue?.queued || queue?.awaitingField);
  const metricImmersive = selectedSport ? isMetricCompete(selectedSport) : false;
  const arenaSport = selectedSport && selectedSport !== "sleep" ? selectedSport : state.primary;
  const msLeft = Math.max(0, period.endsAt.getTime() - now.getTime());
  const countdown = formatCompeteCountdown(msLeft);
  const dateRangeLabel = formatCompetitionDateRange(period.startsAt, period.endsAt);
  const globeSourceState = registrationBackground?.account === account ? registrationBackground.state : state;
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
    selectedPinState.account === account && worldModel.pins.some(pin => pin.id === selectedPinState.pinId)
      ? selectedPinState.pinId
      : worldModel.defaultSelectedId;
  const preferredTargetKey = selectedPinState.account === account ? selectedPinState.targetKey : null;
  const selectedTarget = resolveSportingWorldTarget(worldModel.pins, activePinId, preferredTargetKey);
  const cityByEvent = Object.fromEntries(worldModel.events.map(item => [item.id, item.shortLabel])) as Partial<Record<CompeteEvent, string>>;
  const cityByEdition = Object.fromEntries(worldModel.specialPins.map(item => [item.editionId, item.shortLabel])) as Record<string, string>;
  const orderedEnrolledKeys: CompeteEvent[] = [
    ...globeSourceState.ratings.filter(r => r.optedIn).map(r => r.sport),
    ...(globeSourceState.healthRatings.some(r => r.optedIn) ? (["sleep"] as const) : []),
  ];
  const orderedSpecials = sortSpecialEvents(featuredEditions);
  const scrollEventsContainerTo = (element: HTMLDivElement | null) => {
    if (!element) return;
    const inner = eventsInnerRef.current;
    const fullHeight = inner?.offsetHeight ?? eventsFullHeight;
    const minPaneHeight = Math.min(fullHeight || 360, 340);
    const maxBrowse = Math.max(0, fullHeight - minPaneHeight);
    let offset = 0;
    let cursor: HTMLElement | null = element;
    while (cursor && cursor !== inner) {
      offset += cursor.offsetTop;
      cursor = cursor.offsetParent as HTMLElement | null;
    }
    setEventsBrowseOffset(Math.max(0, Math.min(offset, maxBrowse)));
  };
  const handleSelectPin = (pin: SportingWorldPin, source: "tap" | "auto") => {
    const nextTarget = resolveSportingWorldTarget(worldModel.pins, pin.id, source === "tap" ? pin.targetKey : preferredTargetKey) ?? {
      pinId: pin.id,
      section: pin.targetSection,
      targetKey: pin.targetKey,
      categoryId: pin.categoryId,
    };
    setSelectedPinState({ account, pinId: pin.id, targetKey: nextTarget.targetKey });
    if (nextTarget.section === "enrolled") {
      const idx = orderedEnrolledKeys.indexOf(nextTarget.targetKey as CompeteEvent);
      if (idx >= 0) {
        scrollSeqRef.current += 1;
        setEnrolledScrollReq({ index: idx, seq: scrollSeqRef.current });
      }
      scrollEventsContainerTo(enrolledSectionRef.current);
      return;
    }
    if (nextTarget.section === "special") {
      const idx = orderedSpecials.findIndex(edition => edition.id === nextTarget.targetKey);
      if (idx >= 0) {
        scrollSeqRef.current += 1;
        setSpecialScrollReq({ index: idx, seq: scrollSeqRef.current });
      }
      scrollEventsContainerTo(specialSectionRef.current);
      return;
    }
    if (nextTarget.categoryId) {
      const category = COMPETE_CATEGORIES.find(cat => cat.id === nextTarget.categoryId);
      const idx = category ? (category.events as readonly CompeteEvent[]).indexOf(nextTarget.targetKey as CompeteEvent) : -1;
      if (idx >= 0) {
        scrollSeqRef.current += 1;
        setCategoryScrollReq({ categoryId: nextTarget.categoryId, index: idx, seq: scrollSeqRef.current });
      }
      scrollEventsContainerTo(categoryElementRefs.current[nextTarget.categoryId] ?? null);
    }
  };

  function enterEvent(event: CompeteEvent) {
    setSelection({ account, sport: event });
    setImmersiveAccount(account);
  }
  function openRegistration(event: CompeteEvent | null = null) {
    if (!state) return;
    if (joinBusy) return;
    joinFlight.current = null;
    setIndividualDetails(false);
    setRegistrationBackground({ account: account, state });
    setRegistrationCrew(null); setSport(event); setJoinError(""); setRegister(true);
  }
  async function claimEntry() {
    if (!sport || joinFlight.current || (sport === "sleep" ? sleepOptedIn : active.some(r => r.sport === sport))) return;
    if (!user) { setRegister(false); setAuthOpen(true); return; }
    if (!state!.onboardingCompleted) { setRegister(false); router.push("/onboarding"); return; }
    const joiningAccount = account, event = sport;
    const flight = {};
    joinFlight.current = flight; setJoinBusy(true); setJoinError("");
    let committed = false;
    try {
      if (currentAccount.current !== joiningAccount || joinFlight.current !== flight) return;
      if (event === "sleep") dispatch({ type: "opt-in-health", metric: "sleep", accountId: joiningAccount });
      else {
        let crewBoard: CrewBoardPin | null = null;
        if (registrationCrew) {
          const response = await fetch("/api/crews/field", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ crewId: registrationCrew }), signal: AbortSignal.timeout(15000) });
          const result = await response.json();
          if (!response.ok || !result.pin || result.pin.sport !== event) throw Error("Could not join this crew event.");
          crewBoard = result.pin;
        }
        if (currentAccount.current !== joiningAccount || joinFlight.current !== flight) return;
        if (latestState.current?.ratings.some(r => r.sport === event && r.optedIn)) throw Error("You already have an entry for this sport.");
        dispatch({ type: "set-primary", sport: event, accountId: joiningAccount });
        dispatch({ type: "opt-in", sport: event, crewBoard, accountId: joiningAccount });
      }
      committed = true;
      void playCue("success");
    } catch (error) {
      if (currentAccount.current === joiningAccount && joinFlight.current === flight) setJoinError(error instanceof Error ? error.message : "Could not claim your entry pass.");
    } finally {
      if (currentAccount.current === joiningAccount && joinFlight.current === flight) { if (!committed) joinFlight.current = null; setJoinBusy(false); }
    }
  }

  const sleep = sleepRenewal(state);
  return (
    <ReplayFocusProvider>
    <CompetitionTimelineProvider state={state} selection={{ sport: selectedSport && selectedSport !== "sleep" ? selectedSport : state.primary, track, periodStart: period.startsAt.toISOString(), periodEnd: period.endsAt.toISOString() }} active={immersive && !metricImmersive}>
    <div className="focus-arena">
      {selectedSport ? (
        <FieldStage
          externalAthleteFocus={athleteFocus}
          onSelectChange={setSelectedAthleteId}
          key={`${account}:${selectedSport}:${state.units}`}
          competeEvent={selectedSport}
          onOptionsChange={setCourseOptions}
          persistent
          backgroundMode
          queueOverlay={queued ? <></> : undefined}
          presentationVisible={immersive}
          onExit={() => setImmersiveAccount(null)}
          tabActive={tabActive}
          replayState={state}
          sportTitle={selectedSport === "sleep" ? "Recovery" : SPORTS.find(s => s.id === selectedSport)?.name}
          model={buildFieldModel(state, arenaSport, track, now)}
          boardRows={buildSplitBoard(state, arenaSport, track, now).rows}
          timelineFraction={metricImmersive ? pointsFraction : undefined}
          onTimelineChange={metricImmersive ? setPointsFraction : undefined}
        />
      ) : null}
      {immersive && <div className="compete-field-options">{courseOptions}</div>}

      <div className="compete-event-home" hidden={immersive} inert={immersive} style={{ display: immersive ? "none" : undefined }}>
        <header className="compete-home-header">
          <div className="compete-section-heading">
            <div className="compete-home-title"><CompeteIcon name="wreath" size={32} /><AppHeading role="display" level={1}>Compete</AppHeading></div>
            <CompeteHeaderCountdown countdown={countdown} />
          </div>
          <div className="compete-home-date"><AppText secondary>{dateRangeLabel}</AppText></div>
        </header>
        <SportingWorld
          model={worldModel}
          selectedPinId={activePinId}
          onSelectPin={handleSelectPin}
        />
        <div
          className="compete-events-window"
          style={eventsFullHeight > 0 ? { height: Math.max(Math.min(eventsFullHeight, 340), eventsFullHeight - eventsBrowseOffset) } : undefined}
        >
          <div
            ref={eventsInnerRef}
            className="compete-events-window-inner"
            style={eventsBrowseOffset > 0 ? { transform: `translateY(-${eventsBrowseOffset}px)` } : undefined}
          >
            <div ref={enrolledSectionRef}>
              <EventHome
                active={tabActive && !immersive}
                state={globeSourceState}
                selectedEventKey={selectedTarget?.section === "enrolled" ? (selectedTarget.targetKey as CompeteEvent) : null}
                cityByEvent={cityByEvent}
                scrollRequest={enrolledScrollReq}
                onEnter={enterEvent}
                onRecovery={() => enterEvent("sleep")}
                onRegister={() => openRegistration(null)}
              />
            </div>
            <div ref={specialSectionRef}>
              <CrewEvents
                state={state}
                editions={featuredEditions}
                now={now}
                selectedEditionId={selectedTarget?.section === "special" ? selectedTarget.targetKey : null}
                cityByEdition={cityByEdition}
                scrollRequest={specialScrollReq}
                onChoose={() => router.push("/field")}
                onSelectEdition={(edition) => { setSpecialError(""); setSpecialView({ id: edition.id, mode: edition.entry ? "fullscreen" : "register" }); }}
              />
            </div>
            <ExploreEvents
              teamSports={teamSports}
              now={now}
              state={globeSourceState}
              selectedEventKey={selectedTarget?.section === "registration" ? (selectedTarget.targetKey as CompeteEvent) : null}
              cityByEvent={cityByEvent}
              categoryScrollRequest={categoryScrollReq}
              registerCategoryElement={(catId, el) => { categoryElementRefs.current[catId] = el; }}
              onChoose={event => {
                if (event !== "sleep" && teamSports.has(event)) openRegistration(event);
                else if (event === "sleep" ? sleepOptedIn : active.some(r => r.sport === event)) enterEvent(event);
                else openRegistration(event);
              }}
            />
          </div>
        </div>
        <CompeteResults state={state} />
      </div>
      <CompeteSheet glass={queued} scrollable={!queued} overview={!queue?.queued && !queue?.awaitingField ? metricImmersive && selectedSport ? <PointsTimeline state={state} event={selectedSport} fraction={pointsFraction} onChange={setPointsFraction} /> : <CompetitionTimelineControls /> : undefined} active={immersive} expandRequest={expandRequest}>



      {frozen && (
        <div className="fb-pill" style={{ marginBottom: "16px" }}>
          <b>❄ Week frozen</b>
          <span>Your effort score is protected through next Monday.</span>
        </div>
      )}

      {selectedSport && selectedSport !== "sleep" ? queue?.queued || queue?.awaitingField ? <QueuedField state={state} event={selectedSport} now={now} onCancel={() => { dispatch({ type: "opt-out", sport: selectedSport }); setImmersiveAccount(null); }} /> : <CompetitionPanel key={`${account}:${selectedSport}:${period.startsAt.toISOString()}`} active={immersive} standings={<FieldStage timelineFraction={metricImmersive ? pointsFraction : undefined} competeEvent={selectedSport} externalAthleteFocus={standingsExternalFocus} onFocusAthlete={id => { setSelectedAthleteId(id); setAthleteFocus(previous => ({ id, request: (previous?.request ?? 0) + 1 })); }} standingsOnly key={`${account}:${selectedSport}:${state.units}`} tabActive={immersive} replayState={state} sportTitle={SPORTS.find(s=>s.id===selectedSport)?.name} model={buildFieldModel(state,selectedSport,track,now)} boardRows={buildSplitBoard(state,selectedSport,track,now).rows} queueOverlay={queue && (queue.queued || queue.awaitingField) ? <QueuedField state={state} event={selectedSport} now={now} onCancel={() => dispatch({ type: "opt-out", sport: selectedSport })} /> : undefined} />} activity={visible => <RaceUpdates state={state} sport={selectedSport} active={visible} />} /> : null}
      {selectedSport === "sleep" && (queue && (queue.queued || queue.awaitingField) ? <QueuedField state={state} event="sleep" now={now} onCancel={() => dispatch({type:"opt-out-health",metric:"sleep"})} /> : <SleepPanel hideChart={immersive} state={state} now={now} onJoin={() => openRegistration("sleep")} onLeave={()=>dispatch({type:sleep.renews?"schedule-leave":"resume-renewal",metric:"sleep"})} leaveLabel={sleep.renews?"Stop after this week":"Keep playing next week"} />)}
      </CompeteSheet>
      <Sheet open={register} hideTitle={Boolean(sport)} minimal={Boolean(sport)} title={registrationCrew ? "Crew Derby" : sport ? `${eventRegistration(state, sport, now).name} Registration` : "Choose an event"} body={sport ? "" : "Pick your next start line."} onClose={() => { if (!joinBusy) setRegister(false); }} scrollResetKey={showFormatChoice ? "formats" : sport ?? "choose"} onClosed={() => {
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
        if (event) enterEvent(event);
      }}>
        {showFormatChoice && sport ? <div className="focus-sport-options">
          <AppHeading level={2}>{eventRegistration(state, sport, now).name}</AppHeading>
          <AppText secondary>Enter either format or both.</AppText>
          <div className="compete-format-grid">
            <div>
              <FormatCard sport={sport} title="Individual" description="Compete on your own" entered={individualRegistered} onClick={() => {
                if (individualRegistered) { pendingEntry.current = sport; setRegister(false); }
                else setIndividualDetails(true);
              }} />
            </div>
            <div>
              {teamOptions.map(edition => <FormatCard
                key={edition.id}
                sport={sport}
                title="Team"
                description={edition.title}
                format={specialEventFormatLabel(edition.config)}
                team
                entered={edition.entry?.status === "registered" || edition.entry?.status === "active"}
                action={edition.entry || edition.partnerInvitePending ? specialEventStatusBadge(edition, now) : undefined}
                onClick={() => {
                  pendingTeamView.current = { id: edition.id, mode: edition.entry ? "fullscreen" : "register" };
                  setRegister(false);
                }}
              />)}
            </div>
          </div>
        </div> : sport ? <EventRegistration key={`${account}:${sport}`} state={state} event={sport} crew={Boolean(registrationCrew)} registered={individualRegistered} busy={joinBusy} error={joinError || saveError || ""} onBack={hasFormatChoice ? () => setIndividualDetails(false) : undefined} onClaim={() => void claimEntry()} onView={() => { pendingEntry.current = sport; setRegister(false); }} /> : <div className="focus-sport-options" aria-label="Sport or category">
          {[...SPORTS.map(item => ({ id: item.id, name: item.name })), { id: "sleep" as const, name: "Sleep & recovery" }].filter(item => item.id === "sleep" ? !sleepOptedIn : !active.some(r => r.sport === item.id)).map(item => {
            const registered = item.id === "sleep" ? sleepOptedIn : active.some(r => r.sport === item.id);
            return <button key={item.id} type="button" disabled={registered} className="focus-sport-option" onClick={() => setSport(item.id)}><AppText role="label">{item.name}</AppText><AppText role="caption" secondary>{registered ? "Already registered" : "View event details →"}</AppText></button>;
          })}
        </div>}
      </Sheet>

      <Sheet
        open={Boolean(selectedSpecial && specialView?.mode === "register")}
        hideTitle
        minimal
        title={selectedSpecial?.title ?? "Special event"}
        body=""
        onClose={() => { if (!specialBusy) setSpecialView(null); }}
      >
        {selectedSpecial && specialView?.mode === "register" ? (
          <SpecialEventRegistrationSheet
            onPartnerChanged={specialEvents.reload}
            state={state}
            edition={selectedSpecial}
            busy={specialBusy}
            error={specialError}
            onRegister={async (options) => {
              if (!user) { setSpecialView(null); setAuthOpen(true); return; }
              if (!state.onboardingCompleted) { setSpecialView(null); router.push("/onboarding"); return; }
              setSpecialBusy(true);
              setSpecialError("");
              try {
                await specialEvents.register(selectedSpecial.id, options);
                void playCue("success");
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
        ) : null}
      </Sheet>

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

      <AuthPrompt
        open={authOpen}
        reason="Sign in to join your weekly field."
        onClose={() => setAuthOpen(false)}
      />
    </div>
    </CompetitionTimelineProvider>
    </ReplayFocusProvider>
  );
}
