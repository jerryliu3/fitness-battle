import {
  clubDuration, competitionQueue, formatAccountDateTime, formatCompeteCountdown,
  SHELL_SPACING, sortSpecialEvents,
  specialEventFormatLabel, specialEventStatusBadge, sportById, weeklyPeriodBounds,
  type Activity, type CompeteState,
} from "@fitness-battle/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AppState, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ViewProps } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "../../lib/auth";
import { cardElevationStyle, useAppTheme } from "../../theme";
import { CompactActivityRow } from "../../ui/activity-list-row";
import { AppHeader } from "../../ui/app-header";
import { useSafeInsets } from "../../ui/safe-insets";
import { AppText, TextAction } from "../../ui/section";
import { SportIcon } from "../../ui/sport-icon";
import { useReducedMotion } from "../../ui/use-reduced-motion";
import { LatestActivity } from "../club-latest-activity";
import { DailyHealth } from "../daily-health";
import { HomeActivityActions } from "../home-activity-actions";
import { useCrewActivities } from "../use-crew-activities";
import { useSpecialEvents } from "../use-special-events";
import { WeekChart } from "../week-chart";
import { DailyRhythm } from "./daily-rhythm";
import { StudioDeckBacking, StudioTint, useStudioCover } from "./studio-backdrop";
import type { FloorColor, StudioFrame } from "./studio-frame";
import { StudioHero, StudioHotspots } from "./studio-hero";
import {
  PAGE_TO_ANCHOR,
  studioEquipment,
  studioHeaderMerge,
  studioMetrics,
  studioPanels,
  studioParallaxDrift,
  studioSceneObscured,
  studioTitleHandoff,
  studioTraining,
} from "./studio-state";

export function PersonalStudio({ state, scrollOffset, viewportHeight, deckGesture, onOpen }: {
  state: CompeteState; scrollOffset: SharedValue<number>; viewportHeight: number;
  deckGesture: ReturnType<typeof Gesture.Native>; onOpen: (activity: Activity) => void;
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
  const { user, accessToken } = useAuth();
  const [inspectedMinute, setInspectedMinute] = useState<number | null>(null);
  const [titleAlpha, setTitleAlpha] = useState(1);
  const [visible, setVisible] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const [now, setNow] = useState(() => new Date());
  const [selection, setSelection] = useState<{ index: number; focus: number | null }>({ index: 0, focus: null });
  const { index } = selection;
  const activeAnchor = frame?.anchors[PAGE_TO_ANCHOR[index]];
  const pillVisible = selection.focus !== null && Boolean(activeAnchor && activeAnchor[0] >= 3 && activeAnchor[0] <= 97 && activeAnchor[1] >= 3 && activeAnchor[1] <= 81);
  const titleHandoff = useDerivedValue(
    () => studioTitleHandoff(scrollOffset.value, deckRest, headerHeight + 48, obscured.value, drift.value),
    [deckRest, headerHeight],
  );
  const deck = useRef<ComponentRef<typeof ScrollView>>(null);
  const pending = useRef<number | null>(null);
  const scrollEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseStart = useRef<{ x: number; y: number } | undefined>(undefined);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", value => setForeground(value === "active"));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!focused || !foreground) return;
    setNow(new Date());
    const interval = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(interval);
  }, [focused, foreground]);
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

  const headingStyle = useAnimatedStyle(() => ({ opacity: titleHandoff.value }));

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

  function select(next: number) {
    if (next < 0 || next >= studioPanels.length) return;
    if (next === index) {
      if (selection.focus !== next) setSelection({ index: next, focus: next });
      return;
    }
    pending.current = next;
    if (scrollEnd.current !== null) clearTimeout(scrollEnd.current);
    setSelection({ index: next, focus: next });
    deck.current?.scrollTo({ x: next * width, animated: !reduced });
  }

  function toggleHotspot(page: number) {
    if (selection.focus === page) {
      setSelection({ index: page, focus: null });
      return;
    }
    select(page);
  }

  const verticalScroll = useMemo(() => Gesture.Native(), []);
  const sceneSwipeGesture = useMemo(() => Gesture.Pan()
    .activeOffsetX([-20, 20])
    .failOffsetY([-12, 12])
    .simultaneousWithExternalGesture(verticalScroll)
    .onEnd(event => {
      if (Math.abs(event.translationX) > 36) {
        scheduleOnRN(select, index + (event.translationX < 0 ? 1 : -1));
      }
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [index, width, reduced, verticalScroll]);

  function settle(offset: number) {
    const next = Math.max(0, Math.min(studioPanels.length - 1, Math.round(offset / width)));
    if (pending.current !== null && next !== pending.current) return;
    pending.current = null;
    setSelection(current => current.index === next ? current : { index: next, focus: next });
  }

  const sessions = studioTraining(state, now);
  const latest = sessions[0];
  const activeEditions = sortSpecialEvents(specialEvents.editions.filter(event => Date.parse(event.endsAt) > now.getTime()));
  const edition = activeEditions.find(event => event.entry?.status === "registered" || event.entry?.status === "active");
  const { primary, secondary } = studioEquipment(state, sessions, edition?.sport);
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
        onInspectMinute={setInspectedMinute}
        onOpenActivity={onOpen}
        onOpenCrew={() => router.navigate("/(tabs)/field")}
        onOpenCompete={openCompete}
        onOpenRecovery={progress}
      />
      <LatestActivity state={state} onOpen={onOpen} limit={3} />
    </View>,
    <WeekChart state={state} hideTitle />,
    <View style={styles.stack}>
      {latest ? (
        <CompactActivityRow title={sportById(latest.sport).name}
          metadata={`${formatAccountDateTime(state, latest.startedAt)} · ${clubDuration(latest.movingSec)}`}
          activity={latest} routeActivity={latest} history={state.activities} prefetchActivity={latest}
          accessToken={accessToken ?? null} surface="card" onPress={() => onOpen(latest)} />
      ) : <AppText secondary>No completed sessions yet.</AppText>}
    </View>,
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
                <SportIcon sport={rating.sport} size={22} color={c.ink} />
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
              <SportIcon sport={item.sport} size={22} color={c.podiumGold} />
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
              <SportIcon sport={row.sport} size={20} color={c.muted} />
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
    onKeyDown: event => {
      const { key } = event.nativeEvent as { key?: string };
      if (key === "ArrowLeft" || key === "ArrowRight") {
        event.preventDefault();
        select(index + (key === "ArrowLeft" ? -1 : 1));
      }
    },
    onPointerDown: event => {
      if (event.nativeEvent.pointerType === "mouse") mouseStart.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY };
    },
    onPointerUp: event => {
      if (mouseStart.current === undefined) return;
      const distance = event.nativeEvent.clientX - mouseStart.current.x;
      const vertical = event.nativeEvent.clientY - mouseStart.current.y;
      mouseStart.current = undefined;
      if (Math.abs(distance) > 44 && Math.abs(distance) > 1.3 * Math.abs(vertical)) select(index - Math.sign(distance));
    },
    onPointerLeave: () => { mouseStart.current = undefined; },
  } : {};

  const pager = (
    <ScrollView ref={deck} horizontal pagingEnabled directionalLockEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false}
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
          <Animated.View style={[styles.panelTitle, headingStyle]}>
            <AppText role="display" accessibilityRole="header">{studioPanels[page]}</AppText>
            {page === 2 && page === index && <HomeActivityActions compact />}
          </Animated.View>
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
        <GestureDetector gesture={sceneSwipeGesture}>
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
              onPress={() => select(page)}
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
      <StudioHotspots width={width} renderHeight={renderHeight} frame={frame} index={index} onSelect={toggleHotspot} />
    </Animated.View>
  );

  return <View style={{ flex: 1 }}>
    {focused && <StatusBar style={headerInView || mode === "dark" ? "light" : "dark"} />}

    <Animated.View pointerEvents="none" style={[styles.pinnedStage, { width }, stageStyle]}>
      <StudioTint cover={cover} floor={floor} base={c.paper} dark={mode === "dark"} height={heroHeight} />
      <StudioHero width={width} renderHeight={renderHeight} heroHeight={heroHeight} onFrame={setFrame} onFloor={onFloor}
        visual={{
          primary,
          secondary,
          active: foreground && focused && visible,
          reduced,
          focus: selection.focus === null ? null : PAGE_TO_ANCHOR[selection.focus],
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
  panelTitle: { position: "absolute", top: 0, left: SHELL_SPACING.page, right: SHELL_SPACING.page, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 12, minHeight: 44, zIndex: 2 },
  stack: { gap: 8 },
  competeCard: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
});
