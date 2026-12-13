import { WaveCountdown } from "../ui/wave-countdown";
import { REGISTERED_EVENT_CARD_ASPECT, pageCarouselStyles, registeredEventCardWidth } from "../ui/carousel-styles";
import { useEffect, useId, useRef, useState } from "react";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { mobileEnv } from "../lib/env";
import { nativeCourseMapAvailable } from "./deferred-course-map";
import { useCoursePreviewReady } from "./course-preview-ready";
import { useCompetitionCourse } from "./use-competition-course";
import { GeographicCourse } from "./geographic-course";
import { useCompeteStore } from "../lib/compete-store";
import { Animated, type GestureResponderEvent, Image, Linking, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, Text, View, useWindowDimensions } from "react-native";
import { buildArenaModel, competeEventCarouselPageIndex, formatActivityAge, competitionCourseWindow, coursePreviewLanes, HOME_DECK_INDICATOR, initialsFromName, isGeographicCourseMapUnit, type ArenaSceneLane, competitionQueue, competitionTrack, competeNow, isGeographicCompete, isMetricCompete, SPORTS, type CompeteState, type SportId } from "@fitness-battle/shared";
import { AppText, textStyle } from "../ui/section";
import { cardElevationStyle, useAppTheme, useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { useLocalLightPreset } from "../ui/use-local-light-preset";
import { useEventActivity } from "./use-event-activity";
import { EventArt, RegisteredCoverFooter } from "./compete-home-sections";
import { CompeteTimeSeriesChart } from "../ui/compete-time-series-chart";

const TAP_SLOP = 10;
const PREVIEW_SETTLE_TIMEOUT_MS = 6000;
const EVENT_CARD_ASPECT = REGISTERED_EVENT_CARD_ASPECT;
const snapshotCache = new Map<string, string>();

/** Read-only event previews; entering is an explicit presentation action. */
export function EventHome({ state, accountKey, onEnter, onRecovery, active }: { active: boolean; state: CompeteState; accountKey: string; onEnter(account: string, sport: SportId): void; onRecovery(): void }) {
  const c = useThemeColors();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const scrollX = useRef(new Animated.Value(0)).current;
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
  const count = state.ratings.filter(r => r.optedIn).length + Number(state.healthRatings.some(r => r.optedIn));
  const cardWidth = registeredEventCardWidth(availableWidth);
  const maxScrollX = Math.max(1, count * cardWidth + Math.max(0, count - 1) * 12 - availableWidth);
  return <View onTouchStart={startTap} onTouchMove={checkTap} onTouchEnd={clearTap} onTouchCancel={clearTap} onLayout={event => setAvailableWidth(event.nativeEvent.layout.width)} style={{ gap: 6 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}><AppText role="heading" accessibilityRole="header">Your events</AppText><AppText role="caption" secondary>{count} registered</AppText></View>
    <EventCarousel count={count} cardWidth={cardWidth} scrollX={scrollX} onPageChange={setPage}>
    {state.ratings.filter(r => r.optedIn).map(rating => <RegisteredEventCard key={rating.sport} state={state} sport={rating.sport} active={active} cardWidth={cardWidth} onEnter={() => { if (!touch.current?.moved) onEnter(accountKey, rating.sport); }} />)}
    {state.healthRatings.some(r => r.optedIn) ? (
      <View style={{ borderRadius: 18, backgroundColor: c.accentSecondarySoft, alignSelf: "flex-start", ...cardElevationStyle(c) }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open Recovery"
          onPress={() => { if (!touch.current?.moved) onRecovery(); }}
          style={({ pressed }) => ({
            width: cardWidth,
            aspectRatio: EVENT_CARD_ASPECT,
            borderRadius: 18,
            backgroundColor: c.accentSecondarySoft,
            overflow: "hidden",
            opacity: pressed ? 0.92 : 1,
          })}
        >
          <EventArt event="sleep" feature />
          <RegisteredCoverFooter sport="sleep" title="Recovery" subtitle="Sleep competition" />
        </Pressable>
      </View>
    ) : null}
    </EventCarousel>
    {count > 1 && (
      <View
        accessibilityLabel={`Event ${Math.min(page + 1, count)} of ${count}`}
        style={{ justifyContent: "center", alignItems: "center", height: 18 }}
      >
        <View
          style={{
            position: "relative",
            height: HOME_DECK_INDICATOR.dotSize,
            width: HOME_DECK_INDICATOR.pillWidth + (count - 1) * HOME_DECK_INDICATOR.step,
          }}
        >
          {Array.from({ length: count }, (_, index) => (
            <View
              key={index}
              style={{
                position: "absolute",
                top: 0,
                left: (HOME_DECK_INDICATOR.pillWidth - HOME_DECK_INDICATOR.dotSize) / 2 + index * HOME_DECK_INDICATOR.step,
                width: HOME_DECK_INDICATOR.dotSize,
                height: HOME_DECK_INDICATOR.dotSize,
                borderRadius: HOME_DECK_INDICATOR.dotSize / 2,
                backgroundColor: c.brandSilver,
                opacity: 0.65,
              }}
            />
          ))}
          <Animated.View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: HOME_DECK_INDICATOR.pillWidth,
              height: HOME_DECK_INDICATOR.dotSize,
              borderRadius: HOME_DECK_INDICATOR.dotSize / 2,
              backgroundColor: c.gold,
              transform: [
                {
                  translateX: scrollX.interpolate({
                    inputRange: [0, maxScrollX],
                    outputRange: [0, Math.max(0, count - 1) * HOME_DECK_INDICATOR.step],
                    extrapolate: "clamp",
                  }),
                },
              ],
            }}
          />
        </View>
      </View>
    )}
    {!count ? <AppText role="body" secondary>Explore an event below to join your first field.</AppText> : null}
  </View>;
}

function EventCarousel({ count, cardWidth, scrollX, onPageChange, children }: { count: number; cardWidth: number; scrollX: Animated.Value; onPageChange(page: number): void; children: React.ReactNode }) {
  if (count <= 1) return count === 1 ? <View style={{ alignItems: "flex-start", paddingTop: 4, paddingBottom: 16 }}>{children}</View> : null;
  return (
    <Animated.ScrollView
      style={pageCarouselStyles.viewport}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardWidth + 12}
      decelerationRate="fast"
      scrollEventThrottle={16}
      onScroll={Animated.event(
        [{ nativeEvent: { contentOffset: { x: scrollX } } }],
        {
          useNativeDriver: true,
          listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
            onPageChange(competeEventCarouselPageIndex(event.nativeEvent.contentOffset.x, cardWidth + 12, count));
          },
        },
      )}
      contentContainerStyle={[pageCarouselStyles.content, { gap: 12, paddingTop: 4, paddingBottom: 22 }]}
    >
      {children}
    </Animated.ScrollView>
  );
}

function RegisteredEventCard({ state, sport, active, cardWidth, onEnter }: { state: CompeteState; sport: SportId; active: boolean; cardWidth: number; onEnter(): void }) {
  const c = useThemeColors();

  const now = competeNow(state);
  const queue = competitionQueue(state, sport, now);
  const sportName = SPORTS.find(item => item.id === sport)?.name ?? sport;

  const queued = queue?.queued || queue?.awaitingField;

  const { rows, loading, error } = useEventActivity(state, sport, active && !queued);
  const update = formatActivityAge(rows[0]?.at, competeNow(state));
  const liveUpdateText = queued ? "Upcoming wave" : update !== "—" ? `Last update: ${update}` : !loading && !error ? "No updates yet" : null;
  const cachedUpdate = useRef<string | null>(null);
  if (liveUpdateText) cachedUpdate.current = liveUpdateText;
  const updateText = liveUpdateText ?? cachedUpdate.current;
  const showLiveIndicator = !queued && Boolean(cachedUpdate.current);

  return (
    <View style={{ borderRadius: 18, backgroundColor: c.card, ...cardElevationStyle(c) }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Enter ${sportName} field`}
        onPress={onEnter}
        style={({ pressed }) => ({
          width: cardWidth,
          borderRadius: 18,
          backgroundColor: c.card,
          borderWidth: 0,
          overflow: "hidden",
          opacity: pressed ? 0.92 : 1,
        })}
      >
        <CoursePreview state={state} sport={sport} queued={Boolean(queued)} immersiveCover />
        <RegisteredCoverFooter
          sport={sport}
          title={sportName}
          live={showLiveIndicator}
          subtitle={updateText ? (queue?.queued ? <WaveCountdown start={queue.start} now={now} inline /> : updateText) : undefined}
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

export function CoursePreview({
  state,
  sport,
  queued,
  immersiveCover = false,
  aspectRatio = EVENT_CARD_ASPECT,
  blockingReady = true,
  discovery = false,
  fallback,
}: {
  state: CompeteState;
  sport: SportId;
  queued: boolean;
  immersiveCover?: boolean;
  aspectRatio?: number;
  blockingReady?: boolean;
  discovery?: boolean;
  fallback?: React.ReactNode;
}) {
  const { blocks } = useAthleteBlocks();
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const lightPreset = useLocalLightPreset();
  const period = competitionCourseWindow(state, competeNow(state), sport);
  const { debugActive, accountKey } = useCompeteStore();
  const { course, error: courseError } = useCompetitionCourse(sport, period.startsAt.toISOString(), period.endsAt.toISOString(), debugActive, true);

  if (!queued && isMetricCompete(sport)) {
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
  return <View style={{ position: "relative", borderRadius: immersiveCover ? 0 : 12, overflow: "hidden" }}><SnapshotPreview key={`${accountKey}:${sport}:${state.units}:${lightPreset}`} cacheKey={discovery ? `${snapKey}:discovery` : snapKey} course={course} courseError={courseError} lanes={discovery ? [] : previewLanes} unit={unit} immersiveCover={immersiveCover} aspectRatio={aspectRatio} blockingReady={blockingReady} fallback={fallback} />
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
            <Text style={{ ...textStyle("nav"), fontSize: 9, lineHeight: 11, fontWeight: "500", color: c.muted }}>
              {link.label}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : null}
  </View>;
}
function SnapshotPreview({ cacheKey, course, courseError = "", lanes, unit, immersiveCover = false, aspectRatio = EVENT_CARD_ASPECT, blockingReady = true, fallback, onSettled }: { cacheKey: string; course: ReturnType<typeof useCompetitionCourse>["course"]; courseError?: string; lanes: ArenaSceneLane[]; unit: string; immersiveCover?: boolean; aspectRatio?: number; blockingReady?: boolean; fallback?: React.ReactNode; onSettled?: (ready: boolean) => void }) {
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
  const reportSettled = useRef(onSettled);
  reportSettled.current = onSettled;
  useEffect(() => {
    reportSettled.current?.(ready);
  }, [ready]);
  useEffect(() => {
    if (uri || !canMapCapture) {
      setTimedOut(false);
      return;
    }
    setTimedOut(false);
    const timer = setTimeout(() => setTimedOut(true), PREVIEW_SETTLE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [cacheKey, uri, canMapCapture]);
  const capture = (value: string) => {
    if (snapshotCache.size >= 32) snapshotCache.delete(snapshotCache.keys().next().value!);
    snapshotCache.set(cacheKey, value);
    setShown({ key: cacheKey, uri: value });
  };
  // The live map only renders hidden beneath the frozen image while a new snapshot is captured.
  return <View pointerEvents="none" style={{ width: "100%", aspectRatio, borderRadius: immersiveCover ? 0 : 18, overflow: "hidden", backgroundColor: c.paper }}>
    {capturing && course ? <GeographicCourse key={cacheKey} course={course} lanes={lanes} unit={unit} selectedId="" focusRequest={0} onSelect={() => {}} onSnapshot={capture} optionsTop={0} /> : null}
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: c.paper }}>
      {uri ? <Image source={{ uri }} resizeMode="cover" accessibilityLabel="Course overview" style={{ width: "100%", height: "100%" }} /> : capturing ? null : fallback ?? <AppText role="caption" secondary>{unit === "hrs" || unit === "steps" ? "Chart preview" : canMapCapture ? "Loading course…" : "Preview unavailable"}</AppText>}
    </View>
  </View>;
}

function CoursePreviewWarmup({ state, sport, accountKey, debugActive, blockedIds, onStatus }: {
  state: CompeteState;
  sport: SportId;
  accountKey: string;
  debugActive: boolean;
  blockedIds: readonly string[];
  onStatus: (sport: SportId, ready: boolean) => void;
}) {
  const lightPreset = useLocalLightPreset();
  const now = competeNow(state);
  const queue = competitionQueue(state, sport, now);
  const queued = Boolean(queue?.queued || queue?.awaitingField);
  const period = competitionCourseWindow(state, now, sport);
  const { course, error } = useCompetitionCourse(sport, period.startsAt.toISOString(), period.endsAt.toISOString(), debugActive, true);
  const { previewLanes, unit, cacheKey } = coursePreviewParams(state, sport, queued, blockedIds, accountKey, course);
  const snapKey = `overview:${cacheKey}:${lightPreset}`;
  const instanceId = useId();
  const alreadyCached = Boolean(snapshotCache.get(snapKey));
  const handleSettled = (ready: boolean) => onStatus(sport, ready);
  useEffect(() => {
    if (alreadyCached) onStatus(sport, true);
  }, [alreadyCached, onStatus, sport]);
  useEffect(() => () => onStatus(sport, true), [onStatus, sport, instanceId]);
  if (alreadyCached) {
    return null;
  }
  return (
    <SnapshotPreview
      key={`${accountKey}:${sport}:${state.units}:${lightPreset}`}
      cacheKey={snapKey}
      course={course}
      courseError={error}
      lanes={previewLanes}
      unit={unit}
      immersiveCover
      aspectRatio={EVENT_CARD_ASPECT}
      blockingReady={false}
      onSettled={handleSettled}
    />
  );
}

/** Offscreen warmup so Compete Mapbox previews are pre-fetched before entering the tab. */
export function CoursePreviewPrefetch() {
  const { state, accountKey, debugActive } = useCompeteStore();
  const { blocks } = useAthleteBlocks();
  const { offlineMode } = useAuth();
  const { width } = useWindowDimensions();
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const blockedIds = blocks.map(block => block.id);
  const sports = (state?.ratings ?? [])
    .filter(r => r.optedIn && isGeographicCompete(r.sport))
    .map(r => r.sport);

  const onStatus = useRef((sport: SportId, ready: boolean) => {
    setPending(prev => (Boolean(prev[sport]) === !ready ? prev : { ...prev, [sport]: !ready }));
  }).current;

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
            onStatus={onStatus}
          />
        </View>
      ))}
    </View>
  );
}

