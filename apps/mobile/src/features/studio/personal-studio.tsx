import {
  clubDuration, formatAccountDateTime, homeHealthGauge, homeHealthMetrics,
  SHELL_SPACING, sportById, type Activity, type CompeteState,
} from "@fitness-battle/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AppState, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ViewProps } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "../../lib/auth";
import { useAppTheme } from "../../theme";
import { CompactActivityRow } from "../../ui/activity-list-row";
import { AppHeader } from "../../ui/app-header";
import { EmberRefreshScroll } from "../../ui/ember-refresh-scroll";
import { useSafeInsets } from "../../ui/safe-insets";
import { AppText, TextAction } from "../../ui/section";
import { useReducedMotion } from "../../ui/use-reduced-motion";
import { DailyHealth } from "../daily-health";
import { HomeActivityActions } from "../home-activity-actions";
import { useSpecialEvents } from "../use-special-events";
import { DailyRhythm } from "./daily-rhythm";
import { StudioDeckBacking, StudioTint, useStudioCover } from "./studio-backdrop";
import type { FloorColor, StudioFrame } from "./studio-frame";
import { StudioHero, StudioHotspots } from "./studio-hero";
import {
  studioDotsHandoff,
  studioEquipment,
  studioHeaderMerge,
  studioMetrics,
  studioPanels,
  studioParallaxDrift,
  studioSceneObscured,
  studioTraining,
} from "./studio-state";
import { WeeklyTraining } from "./weekly-training";

export function PersonalStudio({ state, scrollOffset, viewportHeight, bottomInset, deckGesture, onRefresh, onOpen, footer }: {
  state: CompeteState; scrollOffset: SharedValue<number>; viewportHeight: number; bottomInset: number;
  deckGesture: ReturnType<typeof Gesture.Native>; onRefresh: () => Promise<unknown>; onOpen: (activity: Activity) => void; footer?: ReactNode;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 520);
  const { colors: c, mode } = useAppTheme();
  const { top: topInset } = useSafeInsets();
  const [headerHeight, setHeaderHeight] = useState(topInset + 62);
  const { renderHeight, heroHeight, deckRest, restDots, minDeckHeight } = studioMetrics(width, viewportHeight, headerHeight, bottomInset);
  const dotButtonWidth = width <= 350 ? 37 : 39;
  const reduced = useReducedMotion();
  const pullOffset = useSharedValue(0);
  const cover = useStudioCover(scrollOffset, deckRest);
  const drift = useDerivedValue(() => studioParallaxDrift(scrollOffset.value, reduced), [reduced]);
  const handoff = useDerivedValue(() => studioDotsHandoff(scrollOffset.value), []);
  const merge = useDerivedValue(() => studioHeaderMerge(scrollOffset.value, deckRest, headerHeight), [deckRest, headerHeight]);
  const obscured = useDerivedValue(() => studioSceneObscured(scrollOffset.value, deckRest, headerHeight, cover.value), [deckRest, headerHeight]);

  const [headerInView, setHeaderInView] = useState(true);
  const [sheetOwnsDots, setSheetOwnsDots] = useState(false);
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
  const { accessToken } = useAuth();
  const [visible, setVisible] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const [now, setNow] = useState(() => new Date());
  const [selection, setSelection] = useState<{ index: number; focus: number | null }>({ index: 0, focus: null });
  const { index } = selection;
  const deck = useRef<ComponentRef<typeof ScrollView>>(null);
  const pending = useRef<number | null>(null);
  const scrollEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseStart = useRef<{ x: number; y: number } | undefined>(undefined);
  const sceneDotsRef = useRef<ComponentRef<typeof View>>(null);
  const sheetDotsRef = useRef<ComponentRef<typeof View>>(null);
  const sceneDotRefs = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const sheetDotRefs = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const mountedRef = useRef(false);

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
    () => handoff.value >= 0.5,
    (next, previous) => { if (next !== previous) scheduleOnRN(setSheetOwnsDots, next); },
    [handoff],
  );

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const active = document.activeElement;
    if (!active) return;
    const sceneEl = sceneDotsRef.current as unknown as HTMLElement | null;
    const sheetEl = sheetDotsRef.current as unknown as HTMLElement | null;
    if (sheetOwnsDots && sceneEl?.contains(active)) {
      (sheetDotRefs.current[index] as unknown as HTMLElement | null)?.focus?.();
    } else if (!sheetOwnsDots && sheetEl?.contains(active)) {
      (sceneDotRefs.current[index] as unknown as HTMLElement | null)?.focus?.();
    }
  }, [sheetOwnsDots, index]);

  const stageStyle = useAnimatedStyle(() => ({
    opacity: obscured.value ? 0 : 1,
    transform: [{ translateY: pullOffset.value - drift.value }],
  }));

  const hotspotClipStyle = useAnimatedStyle(() => {
    const s = Math.max(0, scrollOffset.value);
    const clip = Math.max(0, Math.min(heroHeight, deckRest - s + drift.value));
    return {
      opacity: obscured.value ? 0 : 1,
      height: clip,
      transform: [{ translateY: pullOffset.value - drift.value }],
    };
  }, [deckRest, heroHeight]);

  const sceneDotsStyle = useAnimatedStyle(() => ({
    opacity: 1 - handoff.value,
    transform: [{ translateY: pullOffset.value - drift.value }],
  }));

  const sheetDotsStyle = useAnimatedStyle(() => ({
    opacity: handoff.value,
  }));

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

  function settle(offset: number) {
    const next = Math.max(0, Math.min(studioPanels.length - 1, Math.round(offset / width)));
    if (pending.current !== null && next !== pending.current) return;
    pending.current = null;
    setSelection(current => current.index === next ? current : { index: next, focus: next });
  }

  const sessions = studioTraining(state, now);
  const latest = sessions[0];
  const edition = specialEvents.editions.find(event =>
    (event.entry?.status === "registered" || event.entry?.status === "active") && Date.parse(event.endsAt) > now.getTime(),
  );
  const { primary, secondary, featured } = studioEquipment(state, sessions, edition?.sport);
  const result = state.periodResults.find(row => row.sport === featured?.sport) ?? (featured ? undefined : state.periodResults[0]);
  const progress = () => router.navigate("/(tabs)/you");
  const hrv = homeHealthMetrics(state, now).find(metric => metric.id === "hrv")!;
  const gauge = homeHealthGauge(hrv);
  const readings = hrv.history.filter((value): value is number => value !== null);
  const low = gauge.corridorLow;
  const high = gauge.corridorHigh;
  const inRange = low != null && high != null && readings.length
    ? readings.filter(value => value >= low && value <= high).length : null;
  const pages: ReactNode[] = [
    <DailyRhythm now={now} sessions={sessions} onOpen={onOpen} />,
    <WeeklyTraining state={state} now={now} sessions={sessions} onProgress={progress} />,
    <View style={styles.stack}>
      <DailyHealth state={state} />
      {inRange !== null && <AppText role="caption" secondary>HRV in your usual range on {inRange} of {readings.length} recorded days this week.</AppText>}
      <TextAction label="View progress" accessibilityLabel="View recovery in Progress" onPress={progress} />
    </View>,
    <View style={styles.stack}>
      {latest ? <>
        <CompactActivityRow title={sportById(latest.sport).name}
          metadata={`${formatAccountDateTime(state, latest.startedAt)} · ${clubDuration(latest.movingSec)}`}
          activity={latest} routeActivity={latest} history={state.activities} prefetchActivity={latest}
          accessToken={accessToken ?? null} surface="card" onPress={() => onOpen(latest)} />
        <TextAction label="View activity" accessibilityLabel="View latest activity report" onPress={() => onOpen(latest)} />
      </> : <AppText secondary>No completed sessions yet.</AppText>}
      <TextAction label="Activity history" accessibilityLabel="View activity history" onPress={() => router.push("/progress-history?tab=activities")} />
    </View>,
    <View style={styles.stack}>
      {edition ? <AppText role="row">{edition.title} · Registered</AppText> :
        featured ? <AppText role="row">{sportById(featured.sport).name} · Registered</AppText> : null}
      {result && <AppText secondary>Latest result · {sportById(result.sport).name} · Place {result.place} of {result.fieldSize}</AppText>}
      {!edition && !featured && !result && <AppText secondary>{specialEvents.busy
        ? "Loading competition updates…" : specialEvents.error ? "Competition updates are unavailable." : "Your competition updates will appear here."}</AppText>}
      <TextAction label="Open Compete" accessibilityLabel="Open Compete" onPress={() => router.navigate("/(tabs)/arena")} />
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
          <View style={styles.panelTitle}>
            <AppText role="heading" accessibilityRole="header">{studioPanels[page]}</AppText>
            {page === 3 && page === index && <HomeActivityActions compact />}
          </View>
          {content}
        </View>
      ))}
    </ScrollView>
  );

  function renderPagination(owner: "scene" | "sheet", active: boolean) {
    const containerRef = owner === "scene" ? sceneDotsRef : sheetDotsRef;
    const buttonRefs = owner === "scene" ? sceneDotRefs : sheetDotRefs;
    return (
      <View
        ref={Platform.OS === "web" ? node => {
          containerRef.current = node;
          (node as unknown as HTMLElement | null)?.toggleAttribute("inert", !active);
        } : containerRef}
        pointerEvents={active ? "box-none" : "none"}
        aria-hidden={!active}
        accessibilityElementsHidden={Platform.OS === "web" ? undefined : !active}
        importantForAccessibility={active ? "auto" : "no-hide-descendants"}
        accessibilityRole="tablist"
        accessibilityLabel={owner === "scene" ? "Scene information selection" : "Information selection"}
        style={styles.pagination}
        {...webControls}
      >
        {studioPanels.map((name, page) => (
          <Pressable
            key={name}
            ref={node => { buttonRefs.current[page] = node as unknown as ComponentRef<typeof View> | null; }}
            testID={owner === "scene" ? `studio-scene-page-${page}` : `studio-page-${page}`}
            disabled={!active}
            accessibilityRole="tab"
            accessibilityLabel={name}
            aria-selected={index === page}
            accessibilityState={{ selected: index === page }}
            onPress={() => select(page)}
            style={[styles.dotTarget, { width: dotButtonWidth }]}
          >
            <View style={{ width: index === page ? 19 : 6, height: 6, borderRadius: 4, backgroundColor: index === page ? c.ink : c.muted, opacity: index === page ? 1 : .55 }} />
          </Pressable>
        ))}
      </View>
    );
  }

  return <View style={{ flex: 1 }}>
    {focused && <StatusBar style={headerInView || mode === "dark" ? "light" : "dark"} />}

    <Animated.View pointerEvents="none" style={[styles.pinnedStage, { width }, stageStyle]}>
      <StudioTint cover={cover} floor={floor} base={c.paper} dark={mode === "dark"} height={heroHeight} />
      <StudioHero width={width} renderHeight={renderHeight} heroHeight={heroHeight} onFrame={setFrame} onFloor={onFloor}
        visual={{ primary, secondary, active: foreground && focused && visible, reduced, focus: selection.focus }} />
    </Animated.View>

    <View style={styles.scrollerLayer}>
      <EmberRefreshScroll screen="home" scrollOffset={scrollOffset} pullOffset={pullOffset} nestedScrollGesture={deckGesture}
        onRefresh={onRefresh} contentContainerStyle={{ paddingBottom: bottomInset }} showsVerticalScrollIndicator={false}>
        <View pointerEvents="none" style={{ height: deckRest }} />
        <View pointerEvents="box-none" testID="studio-deck"
          style={{ width, alignSelf: "center", zIndex: 3, minHeight: minDeckHeight }}>
          <StudioDeckBacking cover={cover} base={c.paper} />
          <Animated.View style={sheetDotsStyle}>
            {renderPagination("sheet", sheetOwnsDots)}
          </Animated.View>
          <View {...webControls}>
            {Platform.OS === "web" ? pager : <GestureDetector gesture={deckGesture}>{pager}</GestureDetector>}
          </View>
        </View>
        {footer && <View style={{ width, alignSelf: "center" }}>{footer}</View>}
      </EmberRefreshScroll>
    </View>

    <Animated.View pointerEvents={visible ? "box-none" : "none"} style={[styles.hotspotLayer, { width }, hotspotClipStyle]}>
      <StudioHotspots width={width} renderHeight={renderHeight} frame={frame} index={index} onSelect={select} />
    </Animated.View>

    <Animated.View pointerEvents={sheetOwnsDots ? "none" : "box-none"}
      style={[styles.scenePagination, { width, top: restDots - 22 }, sceneDotsStyle]}>
      {renderPagination("scene", !sheetOwnsDots)}
    </Animated.View>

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
  scenePagination: { position: "absolute", alignSelf: "center", height: 44, zIndex: 5 },
  chromeLayer: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 7 },
  pagination: { flexDirection: "row", justifyContent: "center", height: 44 },
  dotTarget: { height: 44, alignItems: "center", justifyContent: "center" },
  panel: { minHeight: 326, gap: 8, paddingHorizontal: SHELL_SPACING.page, paddingBottom: 10 },
  panelTitle: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 32 },
  stack: { gap: 8 },
});
