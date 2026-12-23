import { WaveCountdown } from "../ui/wave-countdown";
import { CarouselPageIndicator } from "../ui/carousel-page-indicator";
import { REGISTERED_EVENT_CARD_ASPECT, pageCarouselStyles, registeredEventCardWidth, useSyncedCarousel } from "../ui/carousel-styles";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { mobileEnv } from "../lib/env";
import { nativeCourseMapAvailable } from "./deferred-course-map";
import { useCoursePreviewReady } from "./course-preview-ready";
import { prefetchCompetitionCourse, useCompetitionCourse } from "./use-competition-course";
import { GeographicCourse } from "./geographic-course";
import { useCompeteStore } from "../lib/compete-store";
import { Animated, type GestureResponderEvent, Image, Linking, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { buildArenaModel, competeCarouselSnapOffsets, formatActivityAge, competitionCourseWindow, coursePreviewLanes, initialsFromName, isGeographicCourseMapUnit, SHELL_SPACING, type ArenaSceneLane, competitionQueue, competitionTrack, competeNow, isGeographicCompete, isMetricCompete, SPORTS, type CompeteEvent, type CompeteState, type SportId } from "@fitness-battle/shared";
import { AppText, textStyle } from "../ui/section";
import { cardElevationStyle, useAppTheme, useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { useLocalLightPreset } from "../ui/use-local-light-preset";
import { useEventActivity } from "./use-event-activity";
import { EventArt, EventTint, RegisteredCoverFooter } from "./compete-home-sections";
import { CompeteTimeSeriesChart } from "../ui/compete-time-series-chart";

const TAP_SLOP = 10;
const PREVIEW_SETTLE_TIMEOUT_MS = 10_000;
const COURSE_RETRY_DELAYS_MS = [1200, 2400, 3600] as const;
const EVENT_CARD_ASPECT = REGISTERED_EVENT_CARD_ASPECT;
const snapshotCache = new Map<string, string>();

/** Read-only event previews; entering is an explicit presentation action. */
export function EventHome({
  state,
  accountKey,
  onEnter,
  onRecovery,
  active,
  selectedEventKey = null,
  cityByEvent,
  scrollRequest,
  onFocusEvent,
}: {
  active: boolean;
  state: CompeteState;
  accountKey: string;
  onEnter(account: string, sport: SportId): void;
  onRecovery(): void;
  selectedEventKey?: CompeteEvent | null;
  cityByEvent?: Partial<Record<CompeteEvent, string>>;
  scrollRequest?: { index: number; seq: number } | null;
  onFocusEvent?: (event: CompeteEvent) => void;
}) {
  const c = useThemeColors();
  const { width } = useWindowDimensions();
  const touch = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const startTap = ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
    touch.current = { x: pageX, y: pageY, moved: false };
  };
  const checkTap = ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
    const start = touch.current;
    if (start && Math.hypot(pageX - start.x, pageY - start.y) > TAP_SLOP) start.moved = true;
  };
  const [availableWidth, setAvailableWidth] = useState(width - 40);
  const clearTap = () => {
    const ended = touch.current;
    requestAnimationFrame(() => { if (touch.current === ended) touch.current = null; });
  };
  const activeSports = state.ratings.filter(r => r.optedIn);
  const hasSleep = state.healthRatings.some(r => r.optedIn);
  const orderedKeys: CompeteEvent[] = [
    ...activeSports.map(r => r.sport),
    ...(hasSleep ? (["sleep"] as const) : []),
  ];
  const count = orderedKeys.length;
  const cardWidth = registeredEventCardWidth(availableWidth);
  const snapOffsets = competeCarouselSnapOffsets(
    Array.from({ length: count }, () => cardWidth),
    12,
    SHELL_SPACING.page,
    availableWidth + SHELL_SPACING.page * 2,
  );
  const carousel = useSyncedCarousel({
    snapOffsets,
    scrollRequest,
    onSettleIndex: (idx) => {
      const ev = orderedKeys[idx];
      if (ev) onFocusEvent?.(ev);
    },
  });
  return <View onTouchStart={startTap} onTouchMove={checkTap} onTouchEnd={clearTap} onTouchCancel={clearTap} onLayout={event => setAvailableWidth(event.nativeEvent.layout.width)} style={{ gap: 6 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}><AppText role="heading" accessibilityRole="header">Your events</AppText><AppText role="caption" secondary>{count} registered</AppText></View>
    <EventCarousel
      count={count}
      snapOffsets={snapOffsets}
      carouselRef={carousel.ref}
      onScroll={carousel.onScroll}
      onScrollEndDrag={carousel.onScrollEndDrag}
      onMomentumScrollEnd={carousel.onMomentumScrollEnd}
    >
    {activeSports.map(rating => (
      <RegisteredEventCard
        key={rating.sport}
        state={state}
        sport={rating.sport}
        highlighted={selectedEventKey === rating.sport}
        active={active}
        cardWidth={cardWidth}
        onEnter={() => { if (!touch.current?.moved) onEnter(accountKey, rating.sport); }}
      />
    ))}
    {hasSleep ? (
      <View
        style={{
          width: cardWidth,
          borderRadius: 18,
          borderWidth: selectedEventKey === "sleep" ? 2 : 1,
          borderColor: selectedEventKey === "sleep" ? c.podiumGold : c.line,
          backgroundColor: c.accentSecondarySoft,
          alignSelf: "flex-start",
          ...cardElevationStyle(c),
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open Recovery"
          onPress={() => { if (!touch.current?.moved) onRecovery(); }}
          style={({ pressed }) => ({
            width: "100%",
            aspectRatio: EVENT_CARD_ASPECT,
            borderRadius: 17,
            backgroundColor: c.accentSecondarySoft,
            overflow: "hidden",
            opacity: pressed ? 0.92 : 1,
          })}
        >
          <EventArt event="sleep" feature />
          <RegisteredCoverFooter
            sport="sleep"
            title="Recovery"
            subtitle={cityByEvent?.sleep ? `${cityByEvent.sleep} · Sleep competition` : "Sleep competition"}
          />
        </Pressable>
      </View>
    ) : null}
    </EventCarousel>
    <CarouselPageIndicator
      count={count}
      page={carousel.page}
      scrollX={carousel.scrollX}
      offsets={snapOffsets}
      accessibilityLabel={`Event ${Math.min(carousel.page + 1, count)} of ${count}`}
    />
    {!count ? <AppText role="body" secondary>Explore an event below to join your first field.</AppText> : null}
  </View>;
}

function EventCarousel({
  count,
  snapOffsets,
  carouselRef,
  onScroll,
  onScrollEndDrag,
  onMomentumScrollEnd,
  children,
}: {
  count: number;
  snapOffsets: readonly number[];
  carouselRef: React.RefObject<ComponentRef<typeof ScrollView> | null>;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onScrollEndDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onMomentumScrollEnd: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  children: React.ReactNode;
}) {
  if (count <= 1) return count === 1 ? <View style={{ alignItems: "flex-start", paddingTop: 4, paddingBottom: 16 }}>{children}</View> : null;
  return (
    <Animated.ScrollView
      ref={carouselRef}
      style={pageCarouselStyles.viewport}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToOffsets={snapOffsets as number[]}
      decelerationRate="fast"
      scrollEventThrottle={16}
      onScroll={onScroll}
      onScrollEndDrag={onScrollEndDrag}
      onMomentumScrollEnd={onMomentumScrollEnd}
      contentContainerStyle={[pageCarouselStyles.content, { gap: 12, paddingTop: 4, paddingBottom: 22 }]}
    >
      {children}
    </Animated.ScrollView>
  );
}

function RegisteredEventCard({
  state,
  sport,
  highlighted = false,
  active,
  cardWidth,
  onEnter,
}: {
  state: CompeteState;
  sport: SportId;
  highlighted?: boolean;
  active: boolean;
  cardWidth: number;
  onEnter(): void;
}) {
  const c = useThemeColors();

  const now = competeNow(state);
  const queue = competitionQueue(state, sport, now);
  const sportName = SPORTS.find(item => item.id === sport)?.name ?? sport;

  const queued = queue?.queued || queue?.awaitingField;

  const { rows, loading, error } = useEventActivity(state, sport, active && !queued);
  const update = formatActivityAge(rows[0]?.at, competeNow(state));
  const liveUpdateText = queued ? "Upcoming wave" : update !== "—" ? update : !loading && !error ? "No updates yet" : null;
  const cachedUpdate = useRef<string | null>(null);
  if (liveUpdateText) cachedUpdate.current = liveUpdateText;
  const updateText = liveUpdateText ?? cachedUpdate.current;
  const showLiveIndicator = !queued && Boolean(cachedUpdate.current);

  return (
    <View
      style={{
        width: cardWidth,
        borderRadius: 18,
        borderWidth: highlighted ? 2 : 1,
        borderColor: highlighted ? c.podiumGold : c.line,
        backgroundColor: c.card,
        ...cardElevationStyle(c),
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Enter ${sportName} field`}
        accessibilityState={{ selected: highlighted }}
        onPress={onEnter}
        style={({ pressed }) => ({
          width: "100%",
          borderRadius: 16,
          backgroundColor: c.card,
          overflow: "hidden",
          opacity: pressed ? 0.92 : 1,
        })}
      >
        <CoursePreview state={state} sport={sport} queued={Boolean(queued)} immersiveCover />
        <RegisteredCoverFooter
          sport={sport}
          title={sportName}
          live={showLiveIndicator}
          subtitle={
            updateText
              ? queue?.queued
                ? <WaveCountdown start={queue.start} now={now} inline />
                : updateText
              : null
          }
        />
      </Pressable>
    </View>
  );
}

function coursePreviewParams(
  state: CompeteState,
  sport: SportId,
  queued: boolean,
  blockedIds: readonly string[],
  accountKey: string,
  course: ReturnType<typeof useCompetitionCourse>["course"],
) {
  const model = buildArenaModel(state, undefined, competitionTrack(sport), sport);
  const me = model?.lanes.find(lane => lane.you);
  const previewLanes: ArenaSceneLane[] = queued
    ? [
        { id: me?.id ?? "you", name: me?.name ?? state.name, initials: "", avatarUrl: me?.avatarUrl ?? state.avatarUrl, you: true, value: 0 },
        ...Array.from({ length: model?.lanes.filter(l => l.mystery).length ?? 0 }, (_, i) => ({
          id: `mystery-${i}`,
          name: `Athlete #${i + 1}`,
          initials: "?",
          mystery: true,
          value: 0,
        })),
      ]
    : coursePreviewLanes(
        (model?.lanes ?? [])
          .filter(lane => !blockedIds.includes(lane.id))
          .map(lane => ({
            id: lane.id,
            name: lane.name,
            initials: lane.mystery ? "?" : initialsFromName(lane.name),
            avatarUrl: lane.avatarUrl,
            you: lane.you,
            ghost: lane.ghost,
            mystery: lane.mystery,
            value: lane.values[2],
          })),
        model?.unit ?? "",
      );
  const unit = model?.unit ?? "";
  const cacheKey = `race-card-local-v14:${JSON.stringify(previewLanes)}:${queued}:${accountKey}:${sport}:${course?.name}:${course?.length}:${me?.values[2]}:${state.units}`;
  return { previewLanes, unit, cacheKey };
}

function useRetriedCompetitionCourse(
  sport: SportId,
  periodStart: string,
  periodEnd: string,
  debug: boolean,
  enabled: boolean,
  optedIn = true,
) {
  const { offlineMode } = useAuth();
  const result = useCompetitionCourse(sport, periodStart, periodEnd, debug, enabled);
  const [retries, setRetries] = useState(0);
  const retryRef = useRef(result.retry);
  retryRef.current = result.retry;
  useEffect(() => {
    setRetries(0);
  }, [sport, periodStart, periodEnd, debug, optedIn]);
  useEffect(() => {
    if (result.course) {
      setRetries(0);
      return;
    }
    if (!enabled || offlineMode || !result.error || retries >= COURSE_RETRY_DELAYS_MS.length) {
      return;
    }
    const timer = setTimeout(() => {
      setRetries((count) => count + 1);
      retryRef.current();
    }, COURSE_RETRY_DELAYS_MS[retries]!);
    return () => clearTimeout(timer);
  }, [result.course, result.error, enabled, offlineMode, retries]);
  const retrying = !result.course && Boolean(result.error) && !offlineMode && retries < COURSE_RETRY_DELAYS_MS.length;
  return { ...result, error: retrying ? "" : result.error };
}

export function CoursePreview({
  state,
  sport,
  queued,
  immersiveCover = false,
  aspectRatio = EVENT_CARD_ASPECT,
  blockingReady = true,
  discovery = false,
  fallback,
  periodStart,
  periodEnd,
}: {
  state: CompeteState;
  sport: SportId;
  queued: boolean;
  immersiveCover?: boolean;
  aspectRatio?: number;
  blockingReady?: boolean;
  discovery?: boolean;
  fallback?: React.ReactNode;
  periodStart?: string;
  periodEnd?: string;
}) {
  const { blocks } = useAthleteBlocks();
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const lightPreset = useLocalLightPreset();
  const period = periodStart && periodEnd
    ? { startsAt: new Date(periodStart), endsAt: new Date(periodEnd) }
    : competitionCourseWindow(state, competeNow(state), sport);
  const { debugActive, accountKey } = useCompeteStore();
  const optedIn = Boolean(
    state.ratings.some(r => r.sport === sport && r.optedIn) ||
    state.enrollments?.some(e => e.sport === sport),
  );
  const { course, error: courseError } = useRetriedCompetitionCourse(sport, period.startsAt.toISOString(), period.endsAt.toISOString(), Boolean(debugActive), true, optedIn);

  if (isMetricCompete(sport)) {
    if (queued) {
      return (
        <View
          style={{
            width: "100%",
            aspectRatio,
            borderRadius: immersiveCover ? 0 : 18,
            overflow: "hidden",
            backgroundColor: c.soft,
          }}
        >
          <EventTint event={sport} />
          <EventArt event={sport} feature />
        </View>
      );
    }
    return (
      <View
        style={{
          width: "100%",
          aspectRatio,
          borderRadius: immersiveCover ? 0 : 18,
          overflow: "hidden",
          backgroundColor: c.paper,
          borderWidth: immersiveCover ? 0 : 1,
          borderColor: c.line,
          paddingBottom: immersiveCover ? 68 : 0,
          justifyContent: "space-between",
        }}
      >
        <CompeteTimeSeriesChart state={state} sport={sport} track={competitionTrack(sport)} compact />
      </View>
    );
  }

  const blockedIds = blocks.map(block => block.id);
  const { previewLanes, unit, cacheKey } = coursePreviewParams(state, sport, queued, blockedIds, accountKey, course);
  const snapKey = `overview:${cacheKey}:${lightPreset}`;
  return <View style={{ position: "relative", borderRadius: immersiveCover ? 0 : 12, overflow: "hidden" }}><SnapshotPreview key={`${accountKey}:${sport}:${state.units}:${lightPreset}`} cacheKey={discovery ? `${snapKey}:discovery:gold2` : snapKey} course={course} courseError={courseError} lanes={discovery ? [] : previewLanes} highlightCourse={discovery} collapseOnFailure={discovery} unit={unit} immersiveCover={immersiveCover} aspectRatio={aspectRatio} blockingReady={blockingReady} fallback={fallback} />
    {course ? (
      <View
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          backgroundColor: mode === "dark" ? "rgba(21,23,29,0.58)" : "rgba(255,255,255,0.68)",
          borderRadius: 4,
          paddingHorizontal: 4,
          paddingVertical: 1.5,
        }}
      >
        {[
          { label: "© Mapbox", url: "https://www.mapbox.com/about/maps" },
          { label: "© OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
          { label: "ⓘ", url: "https://apps.mapbox.com/feedback/" },
        ].map(link => (
          <Pressable
            key={link.label}
            accessibilityRole="link"
            accessibilityLabel={link.label === "ⓘ" ? "Improve this map" : link.label}
            hitSlop={8}
            onPress={event => { event.stopPropagation(); void Linking.openURL(link.url); }}
          >
            <Text style={[textStyle("nav"), { color: c.muted }]}>
              {link.label}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : null}
  </View>;
}
function SnapshotPreview({ cacheKey, course, courseError = "", lanes, highlightCourse = false, collapseOnFailure = false, unit, immersiveCover = false, aspectRatio = EVENT_CARD_ASPECT, blockingReady = true, fallback }: { cacheKey: string; course: ReturnType<typeof useCompetitionCourse>["course"]; courseError?: string; lanes: ArenaSceneLane[]; highlightCourse?: boolean; collapseOnFailure?: boolean; unit: string; immersiveCover?: boolean; aspectRatio?: number; blockingReady?: boolean; fallback?: React.ReactNode }) {
  const c = useThemeColors();
  const { offlineMode } = useAuth();
  const [shown, setShown] = useState<{ key: string; uri: string } | null>(() => {
    const initial = snapshotCache.get(cacheKey);
    return initial ? { key: cacheKey, uri: initial } : null;
  });
  const [timedOut, setTimedOut] = useState(false);
  const cached = snapshotCache.get(cacheKey);
  const uri = cached ?? (shown?.key === cacheKey ? shown.uri : "");
  const canMapCapture = nativeCourseMapAvailable && Boolean(mobileEnv.mapboxAccessToken) && !offlineMode && !courseError && isGeographicCourseMapUnit(unit);
  const capturing = !uri && canMapCapture && !timedOut && Boolean(course);
  const ready = Boolean(uri) || !canMapCapture || timedOut;
  useCoursePreviewReady(blockingReady ? ready : true);
  useEffect(() => {
    if (uri || !canMapCapture || !course) {
      setTimedOut(false);
      return;
    }
    setTimedOut(false);
    const timer = setTimeout(() => setTimedOut(true), PREVIEW_SETTLE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [cacheKey, uri, canMapCapture, course]);
  const capture = (value: string) => {
    if (snapshotCache.size >= 32) snapshotCache.delete(snapshotCache.keys().next().value!);
    snapshotCache.set(cacheKey, value);
    setShown({ key: cacheKey, uri: value });
  };
  // The live map only renders hidden beneath the frozen image while a new snapshot is captured.
  if (collapseOnFailure && !uri && (!canMapCapture || timedOut)) {
    return null;
  }
  return <View pointerEvents="none" style={{ width: "100%", aspectRatio, borderRadius: immersiveCover ? 0 : 18, overflow: "hidden", backgroundColor: c.paper }}>
    {capturing && course ? <GeographicCourse key={cacheKey} course={course} lanes={lanes} highlightCourse={highlightCourse} unit={unit} selectedId="" focusRequest={0} onSelect={() => {}} onSnapshot={capture} optionsTop={0} /> : null}
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: collapseOnFailure ? c.soft : c.paper }}>
      {uri ? <Image source={{ uri }} resizeMode="cover" accessibilityLabel="Course overview" style={{ width: "100%", height: "100%" }} /> : capturing || collapseOnFailure ? null : fallback ?? <AppText role="caption" secondary>{unit === "hrs" || unit === "steps" ? "Chart preview" : canMapCapture ? "Loading course…" : "Preview unavailable"}</AppText>}
    </View>
  </View>;
}

function CoursePreviewWarmup({ state, sport, accountKey, debugActive, blockedIds, discovery = false }: {
  state: CompeteState;
  sport: SportId;
  accountKey: string;
  debugActive: boolean;
  blockedIds: readonly string[];
  /** Match `CoursePreview` / ticket discovery snapshots so prefetch hits the on-screen cache key. */
  discovery?: boolean;
}) {
  const lightPreset = useLocalLightPreset();
  const now = competeNow(state);
  const queue = competitionQueue(state, sport, now);
  const queued = Boolean(queue?.queued || queue?.awaitingField);
  const period = competitionCourseWindow(state, now, sport);
  const { course, error } = useRetriedCompetitionCourse(sport, period.startsAt.toISOString(), period.endsAt.toISOString(), debugActive, true);
  const { previewLanes, unit, cacheKey } = coursePreviewParams(state, sport, queued, blockedIds, accountKey, course);
  const snapKey = discovery ? `overview:${cacheKey}:${lightPreset}:discovery:gold2` : `overview:${cacheKey}:${lightPreset}`;
  if (snapshotCache.get(snapKey)) {
    return null;
  }
  return (
    <SnapshotPreview
      key={`${accountKey}:${sport}:${state.units}:${lightPreset}:${discovery ? "discovery" : "lanes"}`}
      cacheKey={snapKey}
      course={course}
      courseError={error}
      lanes={discovery ? [] : previewLanes}
      highlightCourse={discovery}
      collapseOnFailure={discovery}
      unit={unit}
      immersiveCover
      aspectRatio={EVENT_CARD_ASPECT}
      blockingReady={false}
    />
  );
}

/** Warm Mapbox course snapshots during post-auth onboarding before the wave ticket step. */
export function OnboardingTicketMapPrefetch({
  state,
  sports,
  accountKey,
  debugActive,
  blockedIds,
  accessToken,
}: {
  state: CompeteState;
  sports: readonly SportId[];
  accountKey: string;
  debugActive: boolean;
  blockedIds: readonly string[];
  accessToken?: string;
}) {
  const { offlineMode } = useAuth();
  const now = competeNow(state);
  const coursePrefetchKey = sports
    .filter(isGeographicCompete)
    .map((sport) => {
      const period = competitionCourseWindow(state, now, sport);
      return `${sport}:${period.startsAt.toISOString()}:${period.endsAt.toISOString()}`;
    })
    .join("|");

  useEffect(() => {
    if (!accessToken || offlineMode || debugActive || !coursePrefetchKey) return;
    for (const sport of sports) {
      if (!isGeographicCompete(sport)) continue;
      const period = competitionCourseWindow(state, now, sport);
      void prefetchCompetitionCourse(
        sport,
        period.startsAt.toISOString(),
        period.endsAt.toISOString(),
        accessToken,
      );
    }
  }, [accessToken, offlineMode, debugActive, coursePrefetchKey, now, sports, state]);

  if (!nativeCourseMapAvailable || !mobileEnv.mapboxAccessToken) return null;
  const previewWidth = registeredEventCardWidth(320);
  const previewHeight = Math.round(previewWidth / EVENT_CARD_ASPECT);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", top: 0, left: 0, width: previewWidth, height: previewHeight, opacity: 0 }}
    >
      {sports.filter(isGeographicCompete).map((sport) => (
        <View key={`onboarding:${accountKey}:${sport}`} style={{ position: "absolute", inset: 0 }}>
          <CoursePreviewWarmup
            state={state}
            sport={sport}
            accountKey={accountKey}
            debugActive={debugActive}
            blockedIds={blockedIds}
            discovery
          />
        </View>
      ))}
    </View>
  );
}

/** Offscreen warmup so Compete Mapbox previews are pre-fetched before entering the tab. */
export function CoursePreviewPrefetch() {
  const { state, accountKey, debugActive } = useCompeteStore();
  const { blocks } = useAthleteBlocks();
  const { offlineMode } = useAuth();
  const { width } = useWindowDimensions();
  const blockedIds = blocks.map(block => block.id);
  const sports = (state?.ratings ?? [])
    .filter(r => r.optedIn && isGeographicCompete(r.sport))
    .map(r => r.sport);

  if (!state || !nativeCourseMapAvailable || !mobileEnv.mapboxAccessToken || offlineMode || !sports.length) return null;
  const previewWidth = registeredEventCardWidth(width - 40);
  const previewHeight = Math.round(previewWidth / EVENT_CARD_ASPECT);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", top: 0, left: 0, width: previewWidth, height: previewHeight, zIndex: -1 }}
    >
      {sports.map(sport => (
        <View key={`${accountKey}:${sport}`} style={{ position: "absolute", top: 0, left: 0, width: previewWidth, height: previewHeight }}>
          <CoursePreviewWarmup
            state={state}
            sport={sport}
            accountKey={accountKey}
            debugActive={Boolean(debugActive)}
            blockedIds={blockedIds}
          />
        </View>
      ))}
    </View>
  );
}
