import { WaveCountdown } from "../ui/wave-countdown";
import { pageCarouselStyles } from "../ui/carousel-styles";
import { useEffect, useId, useRef, useState } from "react";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { mobileEnv } from "../lib/env";
import { nativeCourseMapAvailable } from "./deferred-course-map";
import { useCoursePreviewReady } from "./course-preview-ready";
import { useCompetitionCourse } from "./use-competition-course";
import { GeographicCourse } from "./geographic-course";
import { useCompeteStore } from "../lib/compete-store";
import { type GestureResponderEvent, Image, Linking, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { buildArenaModel, competeEventCarouselPageIndex, formatActivityAge, competitionCourseWindow, coursePreviewLanes, initialsFromName, isGeographicCourseMapUnit, type ArenaSceneLane, competitionQueue, competitionTrack, competeNow, isGeographicCompete, isMetricCompete, SPORTS, type CompeteState, type SportId } from "@fitness-battle/shared";
import { AppText, textStyle } from "../ui/section";
import { useAppTheme, useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { useEventActivity } from "./use-event-activity";
import { CompeteIcon, CompeteSportBadge, EventArt } from "./compete-home-sections";
import { CompeteTimeSeriesChart } from "../ui/compete-time-series-chart";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

const TAP_SLOP = 10;
const PREVIEW_SETTLE_TIMEOUT_MS = 6000;
const snapshotCache = new Map<string, string>();

/** Read-only event previews; entering is an explicit presentation action. */
export function EventHome({ state, accountKey, onEnter, onRecovery, active }: { active: boolean; state: CompeteState; accountKey: string; onEnter(account: string, sport: SportId): void; onRecovery(): void }) {
  const c = useThemeColors();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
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
  const cardWidth = count === 1 ? availableWidth : Math.min(360, availableWidth - 24);
  return <View onTouchStart={startTap} onTouchMove={checkTap} onTouchEnd={clearTap} onTouchCancel={clearTap} onLayout={event => setAvailableWidth(event.nativeEvent.layout.width)} style={{ gap: 14 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><AppText role="heading" accessibilityRole="header">Your events</AppText><AppText role="caption" secondary>{count} registered</AppText></View>
    <EventCarousel count={count} cardWidth={cardWidth} onPageChange={setPage}>
    {state.ratings.filter(r => r.optedIn).map(rating => <RegisteredEventCard key={rating.sport} state={state} sport={rating.sport} active={active} cardWidth={cardWidth} onEnter={() => { if (!touch.current?.moved) onEnter(accountKey, rating.sport); }} />)}
    {state.healthRatings.some(r => r.optedIn) ? <Pressable accessibilityRole="button" accessibilityLabel="Open Recovery" onPress={() => { if (!touch.current?.moved) onRecovery(); }} style={{ width: cardWidth, padding: 20, gap: 12, backgroundColor: c.accentSecondarySoft, borderRadius: 20, borderWidth: 1, borderColor: c.line, overflow: "hidden" }}><EventArt event="sleep" feature /><CompeteIcon name="sleep" /><AppText role="heading">Recovery</AppText><AppText role="body" secondary>Sleep competition</AppText><View style={{ flex: 1, minHeight: 120 }} /><AppText role="label">View event →</AppText></Pressable> : null}
    </EventCarousel>
    {count > 1 && <View accessibilityLabel={`Event ${Math.min(page + 1, count)} of ${count}`} style={{ flexDirection: "row", justifyContent: "center", gap: 6 }}>{Array.from({ length: count }, (_, index) => <View key={index} style={{ width: 14, height: 5, borderRadius: 2.5, backgroundColor: index === Math.min(page, count - 1) ? c.podiumGold : c.line }} />)}</View>}
    {!count ? <AppText role="body" secondary>Explore an event below to join your first field.</AppText> : null}
  </View>;
}

function EventCarousel({ count, cardWidth, onPageChange, children }: { count: number; cardWidth: number; onPageChange(page: number): void; children: React.ReactNode }) {
  if (count <= 1) return count === 1 ? <View>{children}</View> : null;
  return <ScrollView style={pageCarouselStyles.viewport} horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + 12} decelerationRate="fast" onScroll={event => onPageChange(competeEventCarouselPageIndex(event.nativeEvent.contentOffset.x, cardWidth + 12, count))} scrollEventThrottle={100} contentContainerStyle={[pageCarouselStyles.content, { gap: 12 }]}>
    {children}
  </ScrollView>;
}

function RegisteredEventCard({ state, sport, active, cardWidth, onEnter }: { state: CompeteState; sport: SportId; active: boolean; cardWidth: number; onEnter(): void }) {
  const c = useThemeColors();
  const scrimId = useId();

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
        <Svg
          accessible={false}
          width="100%"
          height="100%"
          preserveAspectRatio="none"
          style={{ position: "absolute", right: 0, bottom: 0, left: 0, height: 110 }}
        >
          <Defs>
            <LinearGradient id={scrimId} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#0e1217" stopOpacity={0} />
              <Stop offset="48%" stopColor="#0e1217" stopOpacity={0.74} />
              <Stop offset="100%" stopColor="#0e1217" stopOpacity={0.92} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${scrimId})`} />
        </Svg>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          paddingTop: 42,
          paddingHorizontal: 14,
          paddingBottom: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <CompeteSportBadge name={sport} size={22} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText role="row" style={{ color: c.white }} numberOfLines={1}>
            {sportName}
          </AppText>
          {updateText ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {showLiveIndicator ? <LiveIndicator /> : null}
              <AppText role="support" style={{ color: "rgba(255, 255, 255, 0.78)", flexShrink: 1 }} numberOfLines={1}>
                {queue?.queued ? <WaveCountdown start={queue.start} now={now} inline /> : updateText}
              </AppText>
            </View>
          ) : null}
        </View>
        <View
          accessible={false}
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            backgroundColor: "rgba(255, 255, 255, 0.16)",
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.24)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <AppIcon name="chevron" size={18} color={c.white} />
        </View>
      </View>
    </Pressable>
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
  aspectRatio = 1.07,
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
  const period = competitionCourseWindow(state, competeNow(state), sport);
  const { debugActive, accountKey } = useCompeteStore();
  const { course, error: courseError } = useCompetitionCourse(sport, period.startsAt.toISOString(), period.endsAt.toISOString(), debugActive, true);

  if (!queued && isMetricCompete(sport)) {
    return (
      <View
        style={{
          width: "100%",
          aspectRatio: 1.07,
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
  const snapKey = `overview:${cacheKey}:${mode}`;
  return <View style={{ position: "relative", borderRadius: immersiveCover ? 0 : 12, overflow: "hidden" }}><SnapshotPreview key={`${accountKey}:${sport}:${state.units}:${mode}`} cacheKey={discovery ? `${snapKey}:discovery` : snapKey} course={course} courseError={courseError} lanes={discovery ? [] : previewLanes} unit={unit} immersiveCover={immersiveCover} aspectRatio={aspectRatio} blockingReady={blockingReady} fallback={fallback} />
    {course ? <View style={{ position: "absolute", top: immersiveCover ? 8 : 4, right: immersiveCover ? 8 : 6, maxWidth: "95%", flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 6, backgroundColor: c.card, borderRadius: 4, paddingHorizontal: 4 }}>
      {[{ label: "© Mapbox", url: "https://www.mapbox.com/about/maps" }, { label: "© OpenStreetMap", url: "https://www.openstreetmap.org/copyright" }, { label: "ⓘ", url: "https://apps.mapbox.com/feedback/" }].map(link => <Pressable key={link.label} accessibilityRole="link" accessibilityLabel={link.label === "ⓘ" ? "Improve this map" : link.label} hitSlop={8} onPress={event => { event.stopPropagation(); void Linking.openURL(link.url); }}><Text style={{ ...textStyle("nav"), color: c.muted }}>{link.label}</Text></Pressable>)}
    </View> : null}
  </View>;
}
function SnapshotPreview({ cacheKey, course, courseError = "", lanes, unit, immersiveCover = false, aspectRatio = 1.07, blockingReady = true, fallback, onSettled }: { cacheKey: string; course: ReturnType<typeof useCompetitionCourse>["course"]; courseError?: string; lanes: ArenaSceneLane[]; unit: string; immersiveCover?: boolean; aspectRatio?: number; blockingReady?: boolean; fallback?: React.ReactNode; onSettled?: (ready: boolean) => void }) {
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
  const { mode } = useAppTheme();
  const now = competeNow(state);
  const queue = competitionQueue(state, sport, now);
  const queued = Boolean(queue?.queued || queue?.awaitingField);
  const period = competitionCourseWindow(state, now, sport);
  const { course, error } = useCompetitionCourse(sport, period.startsAt.toISOString(), period.endsAt.toISOString(), debugActive, true);
  const { previewLanes, unit, cacheKey } = coursePreviewParams(state, sport, queued, blockedIds, accountKey, course);
  const snapKey = `overview:${cacheKey}:${mode}`;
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
      key={`${accountKey}:${sport}:${state.units}:${mode}`}
      cacheKey={snapKey}
      course={course}
      courseError={error}
      lanes={previewLanes}
      unit={unit}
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
  const previewSize = Math.max(240, Math.min(360, width - 40));

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", top: 0, left: 0, width: previewSize, height: previewSize, zIndex: -1 }}
    >
      {sports.map(sport => (
        <View key={`${accountKey}:${sport}`} style={{ position: "absolute", top: 0, left: 0, width: previewSize, height: previewSize }}>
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

function LiveIndicator() {
  const c = useThemeColors();
  return <View accessible={false} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.statusSuccess }} />;
}
