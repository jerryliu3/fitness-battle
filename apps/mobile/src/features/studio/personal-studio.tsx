import {
  competitionQueue, formatCompeteCountdown,
  SHELL_SPACING, sortSpecialEvents,
  specialEventFormatLabel, specialEventStatusBadge, sportById, weeklyPeriodBounds,
  type Activity, type CompeteState,
} from "@fitness-battle/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AppState, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type NativeSyntheticEvent, type ViewProps } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "../../lib/auth";
import { useCompeteStore } from "../../lib/compete-store";
import { cardElevationStyle, useAppTheme } from "../../theme";
import { AppHeader } from "../../ui/app-header";
import { useSafeInsets } from "../../ui/safe-insets";
import { AppText } from "../../ui/section";
import { ActivityIcon } from "../../ui/activity-icon";
import { useReducedMotion } from "../../ui/use-reduced-motion";
import { LatestActivity } from "../club-latest-activity";
import { WeeklyGoalCard } from "../weekly-goal-card";
import { DailyHealth } from "../daily-health";
import { useCrewActivities } from "../use-crew-activities";
import { useSpecialEvents } from "../use-special-events";
import { WeekChart } from "../week-chart";
import { DailyRhythm } from "./daily-rhythm";
import { StudioDeckBacking, StudioTint, useStudioCover } from "./studio-backdrop";
import type { FloorColor, StudioFrame } from "./studio-frame";
import { StudioHero, StudioHotspots } from "./studio-hero";
import {
  studioAnchorForPage,
  studioEquipment,
  studioHeaderMerge,
  studioMetrics,
  studioPanels,
  studioParallaxDrift,
  studioSceneObscured,
  studioTitleHandoff,
  studioTraining,
} from "./studio-state";
import { useStudioRoomGestures } from "./use-studio-room-gestures";

export function PersonalStudio({ state, scrollOffset, viewportHeight, deckGesture, onOpen, onStudioReady }: {
  state: CompeteState; scrollOffset: SharedValue<number>; viewportHeight: number;
  deckGesture: ReturnType<typeof Gesture.Native>; onOpen: (activity: Activity) => void;
  onStudioReady?: (ready: boolean) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 520);
  const { colors: c, mode } = useAppTheme();
  const { top: topInset } = useSafeInsets();
  const [headerHeight, setHeaderHeight] = useState(topInset + 62);
  const { renderHeight, heroHeight, deckRest, minDeckHeight } = studioMetrics(width, viewportHeight, headerHeight);
  const dotButtonWidth = width <= 350 ? 37 : 39;
  const reduced = useReducedMotion();
  const cover = useStudioCover(scrollOffset, deckRest);
  const drift = useDerivedValue(() => studioParallaxDrift(scrollOffset.value, reduced), [reduced]);
  const merge = useDerivedValue(() => studioHeaderMerge(scrollOffset.value, deckRest, headerHeight), [deckRest, headerHeight]);
  const obscured = useDerivedValue(() => studioSceneObscured(scrollOffset.value, deckRest, headerHeight, cover.value), [deckRest, headerHeight]);

  const [headerInView, setHeaderInView] = useState(true);
  const [frame, setFrame] = useState<StudioFrame>();
  const [floor, setFloor] = useState<FloorColor>([174,140,103]);
  const onFrame = useCallback((next: StudioFrame) => {
    setFrame(next);
    onStudioReady?.(next.mode !== "loading");
  }, [onStudioReady]);
  const onFloor = useCallback((next: FloorColor) => {
    setFloor(current => current.every((channel, i) => channel === next[i]) ? current : next);
  }, []);
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const router = useRouter();
  const specialEvents = useSpecialEvents(focused);
  const crew = useCrewActivities();
  const { user } = useAuth();
  const { homeBackgroundSyncing, debugActive } = useCompeteStore();
  const [inspectedMinute, setInspectedMinute] = useState<number | null>(null);
  const [titleAlpha, setTitleAlpha] = useState(1);
  const [visible, setVisible] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const [now, setNow] = useState(() => new Date());
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [deckScrollLocked, setDeckScrollLocked] = useState(false);
  const zoomedRef = useRef(zoomed);
  zoomedRef.current = zoomed;
  const titleHandoff = useDerivedValue(
    () => studioTitleHandoff(scrollOffset.value, deckRest, headerHeight + 48, obscured.value, drift.value),
    [deckRest, headerHeight],
  );
  const deck = useRef<ComponentRef<typeof ScrollView>>(null);
  const pending = useRef<number | null>(null);
  const scrollEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseStart = useRef<{ x: number; y: number } | undefined>(undefined);
  const pageIndexRef = useRef(index);
  pageIndexRef.current = index;

  useEffect(() => {
    const subscription = AppState.addEventListener("change", value => setForeground(value === "active"));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!focused || !foreground) return;
    setNow(new Date());
    const tickMs = homeBackgroundSyncing ? 1000 : 15_000;
    const interval = setInterval(() => setNow(new Date()), tickMs);
    return () => clearInterval(interval);
  }, [focused, foreground, homeBackgroundSyncing]);
  useEffect(() => () => { if (scrollEnd.current !== null) clearTimeout(scrollEnd.current); }, []);
  useEffect(() => {
    deck.current?.scrollTo({ x: index * width, animated: false });
    // Preserve the selected panel when the viewport changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  const onVerticalScroll = useAnimatedScrollHandler(event => {
    scrollOffset.value = Math.max(0, event.contentOffset.y);
  });

  useAnimatedReaction(
    () => !obscured.value,
    (next, previous) => { if (next !== previous) scheduleOnRN(setVisible, next); },
    [obscured],
  );

  useAnimatedReaction(
    () => merge.value < 0.48,
    (next, previous) => { if (next !== previous) scheduleOnRN(setHeaderInView, next); },
    [merge],
  );

  useAnimatedReaction(
    () => Math.round((1 - titleHandoff.value) * 20) / 20,
    (next, previous) => { if (next !== previous) scheduleOnRN(setTitleAlpha, next); },
    [titleHandoff],
  );

  const stageStyle = useAnimatedStyle(() => ({
    opacity: obscured.value ? 0 : 1,
    transform: [{ translateY: -drift.value }],
  }));

  const hotspotClipStyle = useAnimatedStyle(() => {
    const s = Math.max(0, scrollOffset.value);
    const clip = Math.max(0, Math.min(heroHeight, deckRest - s + drift.value));
    return {
      opacity: obscured.value ? 0 : 1,
      height: clip,
      transform: [{ translateY: -drift.value }],
    };
  }, [deckRest, heroHeight]);

  const zoomOut = useCallback(() => {
    if (zoomedRef.current) setZoomed(false);
  }, []);

  const goToPage = useCallback((next: number, zoom = true) => {
    if (next < 0 || next >= studioPanels.length) return;
    pending.current = next;
    if (scrollEnd.current !== null) clearTimeout(scrollEnd.current);
    setIndex(next);
    setZoomed(zoom);
    deck.current?.scrollTo({ x: next * width, animated: !reduced });
  }, [reduced, width]);

  const verticalScroll = useMemo(() => Gesture.Native(), []);
  const { roomZoomOutTap, sceneGestures, zoomOutTapMaxDistance } = useStudioRoomGestures({
    pageIndexRef,
    zoomedRef,
    goToPage,
    zoomOut,
    verticalScroll,
  });

  function settle(offset: number) {
    const next = Math.max(0, Math.min(studioPanels.length - 1, Math.round(offset / width)));
    if (pending.current !== null && next !== pending.current) return;
    pending.current = null;
    setIndex(next);
  }

  const sessions = studioTraining(state, now);
  const activeEditions = sortSpecialEvents(specialEvents.editions.filter(event => Date.parse(event.endsAt) > now.getTime()));
  const edition = activeEditions.find(event => event.entry?.status === "registered" || event.entry?.status === "active");
  const { primary, secondary } = studioEquipment(state, sessions, edition?.sport);
  const roomAnchor = studioAnchorForPage(index);
  const optedInSports = state.ratings.filter(rating => rating.optedIn);
  const weekBounds = weeklyPeriodBounds(now);
  const weekCountdown = formatCompeteCountdown(weekBounds.endsAt.getTime() - now.getTime());
  const openCompete = (sport?: string) =>
    router.navigate(sport ? { pathname: "/(tabs)/arena", params: { sport } } : "/(tabs)/arena");
  const progress = () => router.navigate("/(tabs)/you");
  const pages: ReactNode[] = [
    <View style={{ gap: 14 }}>
      <DailyRhythm
        state={state}
        now={now}
        crewActivities={crew.activities}
        editions={specialEvents.editions}
        userId={user?.id}
        readDeviceHeartRate={
          focused && foreground && index === 0 && !debugActive && Boolean(user) &&
          state.links.some(link => link.status === "connected" &&
            link.provider === (Platform.OS === "ios" ? "apple_health" : "google_health"))
        }
        onInspectMinute={setInspectedMinute}
        onOpenActivity={onOpen}
        onOpenCrew={() => router.navigate("/(tabs)/field")}
        onOpenCompete={openCompete}
        onOpenRecovery={progress}
      />
      <WeeklyGoalCard state={state} />
      <LatestActivity state={state} onOpen={onOpen} limit={3} />
    </View>,
    <WeekChart state={state} hideTitle onDeckScrollLock={setDeckScrollLocked} />,
    <LatestActivity state={state} onOpen={onOpen} />,
    <View style={styles.stack}>
      {optedInSports.length > 0 && (
        <View style={{ gap: 8 }}>
          <AppText role="caption" secondary>Weekly fields · {weekCountdown.label}</AppText>
          {optedInSports.slice(0, 2).map(rating => {
            const queue = competitionQueue(state, rating.sport, now);
            const statusText = queue?.queued ? "Queued for next week" : queue?.awaitingField ? "Awaiting field" : "In the field";
            return (
              <Pressable key={rating.sport} accessibilityRole="button" onPress={() => openCompete(rating.sport)}
                style={({ pressed }) => [styles.competeCard, cardElevationStyle(c), { backgroundColor: c.card, borderColor: c.line }, pressed && { opacity: 0.78 }]}>
                <ActivityIcon activity={rating.sport} variant="badge" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText role="row">{sportById(rating.sport).name}</AppText>
                  <AppText role="caption" secondary>{statusText}</AppText>
                </View>
                <AppText role="caption" secondary>›</AppText>
              </Pressable>
            );
          })}
        </View>
      )}
      {activeEditions.length > 0 && (
        <View style={{ gap: 8 }}>
          <AppText role="caption" secondary>Special events</AppText>
          {activeEditions.slice(0, 1).map(item => (
            <Pressable key={item.id} accessibilityRole="button" onPress={() => openCompete(item.sport)}
              style={({ pressed }) => [styles.competeCard, cardElevationStyle(c), { backgroundColor: c.card, borderColor: c.line }, pressed && { opacity: 0.78 }]}>
              <ActivityIcon activity={item.sport} variant="badge" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText role="row" numberOfLines={1}>{item.title}</AppText>
                <AppText role="caption" secondary>{specialEventFormatLabel(item.config)} · {specialEventStatusBadge(item, now)}</AppText>
              </View>
              <AppText role="caption" secondary>›</AppText>
            </Pressable>
          ))}
        </View>
      )}
      {state.periodResults.length > 0 && (
        <View style={{ gap: 6 }}>
          <AppText role="caption" secondary>Recent results</AppText>
          {state.periodResults.slice(0, 1).map((row, idx) => (
            <View key={`${row.sport}-${idx}`} style={[styles.competeCard, cardElevationStyle(c), { backgroundColor: c.card, borderColor: c.line }]}>
              <ActivityIcon activity={row.sport} variant="badge" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText role="row">{sportById(row.sport).name}</AppText>
                <AppText role="caption" secondary>Place {row.place} of {row.fieldSize}</AppText>
              </View>
            </View>
          ))}
        </View>
      )}
      {optedInSports.length === 0 && activeEditions.length === 0 && state.periodResults.length === 0 && (
        <AppText secondary>{specialEvents.busy
          ? "Loading competition updates…" : specialEvents.error ? "Competition updates are unavailable." : "No active competitions."}</AppText>
      )}
    </View>,
    <View style={styles.stack}>
      <DailyHealth state={state} />
    </View>,
  ];

  const webControls: ViewProps = Platform.OS === "web" ? {
    onKeyDown: (event: NativeSyntheticEvent<{ key?: string }> & { preventDefault(): void }) => {
      const { key } = event.nativeEvent;
      if (key === "ArrowLeft" || key === "ArrowRight") {
        event.preventDefault();
        goToPage(pageIndexRef.current + (key === "ArrowLeft" ? -1 : 1), zoomedRef.current);
      }
    },
    onPointerDown: (event: NativeSyntheticEvent<{ pointerType?: string; clientX: number; clientY: number }>) => {
      if (event.nativeEvent.pointerType === "mouse") mouseStart.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY };
    },
    onPointerUp: (event: NativeSyntheticEvent<{ clientX: number; clientY: number }>) => {
      if (mouseStart.current === undefined) return;
      const distance = event.nativeEvent.clientX - mouseStart.current.x;
      const vertical = event.nativeEvent.clientY - mouseStart.current.y;
      mouseStart.current = undefined;
      if (Math.abs(distance) > 44 && Math.abs(distance) > 1.3 * Math.abs(vertical)) {
        goToPage(pageIndexRef.current - Math.sign(distance), zoomedRef.current);
        return;
      }
      if (zoomed && Math.abs(distance) < zoomOutTapMaxDistance && Math.abs(vertical) < zoomOutTapMaxDistance) {
        zoomOut();
      }
    },
    onPointerLeave: () => { mouseStart.current = undefined; },
  } : {};

  const pager = (
    <ScrollView ref={deck} horizontal pagingEnabled directionalLockEnabled nestedScrollEnabled scrollEnabled={!deckScrollLocked} showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => { pending.current = null; }} scrollEventThrottle={32}
      onScroll={event => {
        if (Platform.OS !== "web") return;
        const x = event.nativeEvent.contentOffset.x;
        if (scrollEnd.current !== null) clearTimeout(scrollEnd.current);
        scrollEnd.current = setTimeout(() => {
          if (pending.current === null || Math.abs(x - pending.current * width) < 2) settle(x);
        }, 100);
      }}
      onScrollEndDrag={event => {
        if (Platform.OS === "web") return;
        const { contentOffset, targetContentOffset, velocity } = event.nativeEvent;
        if (targetContentOffset ? Math.abs(targetContentOffset.x - contentOffset.x) < 2 : !velocity?.x) settle(contentOffset.x);
      }}
      onMomentumScrollEnd={event => settle(event.nativeEvent.contentOffset.x)}>
      {pages.map((content, page) => (
        <View key={studioPanels[page]}
          ref={Platform.OS === "web" ? node => {
            (node as unknown as HTMLElement | null)?.toggleAttribute("inert", page !== index);
          } : undefined}
          aria-hidden={page !== index} accessibilityElementsHidden={Platform.OS === "web" ? undefined : page !== index}
          importantForAccessibility={page === index ? "auto" : "no-hide-descendants"}
          pointerEvents={page === index ? "auto" : "none"}
          style={[styles.panel, { width }]}>
          {content}
        </View>
      ))}
    </ScrollView>
  );

  const deckContent = (
    <>
      {Platform.OS === "web" ? (
        <View style={{ height: deckRest }} {...webControls} />
      ) : (
        <GestureDetector gesture={sceneGestures}>
          <View style={{ height: deckRest }} />
        </GestureDetector>
      )}
      <View pointerEvents="box-none" testID="studio-deck"
        style={{ width, alignSelf: "center", zIndex: 3, height: minDeckHeight, overflow: "hidden" }}>
        <StudioDeckBacking cover={cover} base={c.paper} />
        <View
          accessibilityRole="tablist"
          accessibilityLabel="Information selection"
          style={styles.pagination}
          {...webControls}
        >
          {studioPanels.map((name, page) => (
            <Pressable
              key={name}
              testID={`studio-page-${page}`}
              accessibilityRole="tab"
              accessibilityLabel={name}
              aria-selected={index === page}
              accessibilityState={{ selected: index === page }}
              onPress={() => goToPage(page, zoomedRef.current)}
              style={[styles.dotTarget, { width: dotButtonWidth }]}
            >
              <View style={{
                width: index === page ? 19 : 6,
                height: 6,
                borderRadius: 4,
                backgroundColor: index === page ? c.podiumGold : (mode === "dark" ? "#ffffff" : c.muted),
                opacity: index === page ? 1 : (mode === "dark" ? 0.45 : 0.55),
              }} />
            </Pressable>
          ))}
        </View>
        <View {...webControls}>
          {Platform.OS === "web" ? pager : <GestureDetector gesture={deckGesture}>{pager}</GestureDetector>}
        </View>
      </View>
    </>
  );

  const hotspotOverlay = (
    <Animated.View pointerEvents={visible ? "box-none" : "none"} style={[styles.hotspotLayer, { width }, hotspotClipStyle]}>
      {zoomed ? (
        <GestureDetector gesture={roomZoomOutTap}>
          <View
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel="Show full room"
          />
        </GestureDetector>
      ) : null}
      <StudioHotspots width={width} renderHeight={renderHeight} frame={frame} index={index} onSelect={page => goToPage(page, true)} />
    </Animated.View>
  );

  return <View style={{ flex: 1 }}>
    {focused && <StatusBar style={headerInView || mode === "dark" ? "light" : "dark"} />}

    <Animated.View pointerEvents="none" style={[styles.pinnedStage, { width }, stageStyle]}>
      <StudioTint cover={cover} floor={floor} base={c.paper} dark={mode === "dark"} height={heroHeight} />
      <StudioHero width={width} renderHeight={renderHeight} heroHeight={heroHeight} onFrame={onFrame} onFloor={onFloor}
        visual={{
          primary,
          secondary,
          active: foreground && focused && visible,
          reduced,
          selected: roomAnchor,
          focus: zoomed ? roomAnchor : null,
          minutes: index === 0 ? inspectedMinute : null,
          titleAlpha,
        }} />
    </Animated.View>

    <View style={styles.scrollerLayer}>
      {Platform.OS === "web" ? (
        <ScrollView
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          onScroll={event => { scrollOffset.value = Math.max(0, event.nativeEvent.contentOffset.y); }}
        >
          {deckContent}
        </ScrollView>
      ) : (
        <GestureDetector gesture={verticalScroll}>
          <Animated.ScrollView
            onScroll={onVerticalScroll}
            scrollEventThrottle={16}
            directionalLockEnabled
            bounces={false}
            overScrollMode="never"
            contentInsetAdjustmentBehavior="never"
            showsVerticalScrollIndicator={false}
          >
            {deckContent}
          </Animated.ScrollView>
        </GestureDetector>
      )}
    </View>

    {hotspotOverlay}

    <View pointerEvents="box-none" style={styles.chromeLayer}>
      <AppHeader onStudio studioMerge={merge} onHeaderLayout={next => {
        setHeaderHeight(current => Math.abs(current - next) > 0.5 ? next : current);
      }} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  pinnedStage: { position: "absolute", top: 0, alignSelf: "center", zIndex: 1 },
  scrollerLayer: { flex: 1, zIndex: 2 },
  hotspotLayer: { position: "absolute", top: 0, alignSelf: "center", zIndex: 4, overflow: "hidden" },
  chromeLayer: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 7 },
  pagination: { flexDirection: "row", justifyContent: "center", height: 44 },
  dotTarget: { height: 44, alignItems: "center", justifyContent: "center" },
  panel: { minHeight: 326, gap: 8, paddingHorizontal: SHELL_SPACING.page, paddingBottom: 10 },
  stack: { gap: 8 },
  competeCard: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
});
