import {
  clubDuration, formatAccountDateTime, homeHealthGauge, homeHealthMetrics,
  SHELL_SPACING, sportById, type Activity, type CompeteState,
} from "@fitness-battle/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AppState, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewProps } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedReaction, useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useAuth } from "../../lib/auth";
import { useAppTheme } from "../../theme";
import { CompactActivityRow } from "../../ui/activity-list-row";
import { AppText, TextAction } from "../../ui/section";
import { useReducedMotion } from "../../ui/use-reduced-motion";
import { DailyHealth } from "../daily-health";
import { HomeActivityActions } from "../home-activity-actions";
import { useSpecialEvents } from "../use-special-events";
import { DailyRhythm } from "./daily-rhythm";
import { StudioDeckBacking, StudioTint, useStudioCover } from "./studio-backdrop";
import type { FloorColor } from "./studio-frame";
import { StudioHero } from "./studio-hero";
import {
  STUDIO_OVERLAP_RATIO, STUDIO_PAGER_HEIGHT, STUDIO_RENDER_RATIO, STUDIO_VISIBLE_RATIO,
  studioDeckOverlap, studioDrift, studioHandoff, studioSceneObscured,
} from "./studio-scroll";
import { studioEquipment, studioPanels, studioTraining } from "./studio-state";
import { WeeklyTraining } from "./weekly-training";

function StudioPagination({ index, active, opacity, onSelect, webControls }: {
  index: number; active: boolean; opacity: SharedValue<number>;
  onSelect: (page: number) => void; webControls: ViewProps;
}) {
  const { colors: c } = useAppTheme();
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={[styles.pagination, style]} {...webControls} pointerEvents={active ? "auto" : "none"}
      accessibilityElementsHidden={!active} importantForAccessibility={active ? "auto" : "no-hide-descendants"}>
      {studioPanels.map((name, page) => (
        <Pressable key={name} testID={active ? `studio-page-${page}` : `studio-scene-page-${page}`}
          accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: index === page }}
          aria-selected={index === page} disabled={!active}
          onPress={() => onSelect(page)} style={styles.dotTarget}>
          <View style={{ width: index === page ? 19 : 6, height: 6, borderRadius: 4, backgroundColor: index === page ? c.ink : c.muted, opacity: index === page ? 1 : .55 }} />
        </Pressable>
      ))}
    </Animated.View>
  );
}

export function PersonalStudio({ state, scrollOffset, viewportHeight, bottomInset, headerSpacer, deckRestOut, deckGesture, onStatusBar, onOpen }: {
  state: CompeteState; scrollOffset: SharedValue<number>; viewportHeight: number; bottomInset: number;
  headerSpacer: number; deckRestOut: SharedValue<number>; onStatusBar?: (lightContent: boolean) => void;
  deckGesture: ReturnType<typeof Gesture.Native>; onOpen: (activity: Activity) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 520);
  const renderHeight = width * STUDIO_RENDER_RATIO;
  const visibleHeight = width * STUDIO_VISIBLE_RATIO;
  const [overlap, setOverlap] = useState(width * STUDIO_OVERLAP_RATIO);
  const deckRest = visibleHeight - overlap;
  const cover = useStudioCover(scrollOffset, deckRest);
  const { colors: c, mode } = useAppTheme();
  const reduced = useReducedMotion();
  const parallax = !reduced;

  useEffect(() => {
    if (!viewportHeight) return;
    setOverlap(current => {
      const next = studioDeckOverlap({ viewportHeight, visibleHeroHeight: visibleHeight, currentOverlap: current });
      return Math.abs(next - current) > 0.5 ? next : current;
    });
  }, [viewportHeight, visibleHeight, width]);

  useEffect(() => { deckRestOut.value = deckRest; }, [deckRest, deckRestOut]);

  const drift = useDerivedValue(() => studioDrift(scrollOffset.value, parallax), [parallax]);
  const handoff = useDerivedValue(() => studioHandoff(scrollOffset.value));
  const sceneDotOpacity = useDerivedValue(() => handoff.value.scene);
  const sheetDotOpacity = useDerivedValue(() => handoff.value.sheet);
  const sceneDotsActive = useDerivedValue(() => handoff.value.scene >= 0.5);
  const sheetDotsActive = useDerivedValue(() => handoff.value.sheet >= 0.5);

  const innerMotion = useAnimatedStyle(() => ({ transform: [{ translateY: -drift.value }] }));
  const scenePagerMotion = useAnimatedStyle(() => ({ transform: [{ translateY: -drift.value }] }));

  const [floor, setFloor] = useState<FloorColor>([174, 140, 103]);
  const onFloor = useCallback((next: FloorColor) => {
    setFloor(current => current.every((channel, i) => channel === next[i]) ? current : next);
  }, []);
  const [focused, setFocused] = useState(false);
  const [headerInView, setHeaderInView] = useState(true);
  const [sceneVisible, setSceneVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const router = useRouter();
  const specialEvents = useSpecialEvents(focused);
  const { accessToken } = useAuth();
  const [foreground, setForeground] = useState(AppState.currentState !== "background");
  const [now, setNow] = useState(() => new Date());
  const [selection, setSelection] = useState<{ index: number; focus: number | null }>({ index: 0, focus: null });
  const { index } = selection;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  useAnimatedReaction(
    () => {
      const deckTopY = deckRest - scrollOffset.value;
      const hidden = studioSceneObscured(deckTopY, cover.value, headerSpacer);
      return hidden || scrollOffset.value > visibleHeight * .95;
    },
    (next, previous) => { if (next !== previous) scheduleOnRN(setSceneVisible, !next); },
    [deckRest, headerSpacer, visibleHeight],
  );

  useAnimatedReaction(
    () => scrollOffset.value < Math.max(1, deckRest - headerSpacer),
    (next, previous) => { if (next !== previous) scheduleOnRN(setHeaderInView, next); },
    [deckRest, headerSpacer],
  );
  useEffect(() => {
    if (!focused) return;
    onStatusBar?.(headerInView || mode === "dark");
  }, [focused, headerInView, mode, onStatusBar]);

  const [scenePagerActive, setScenePagerActive] = useState(true);
  const [sheetPagerActive, setSheetPagerActive] = useState(false);
  useAnimatedReaction(
    () => sceneDotsActive.value,
    (next, previous) => { if (next !== previous) scheduleOnRN(setScenePagerActive, next); },
  );
  useAnimatedReaction(
    () => sheetDotsActive.value,
    (next, previous) => { if (next !== previous) scheduleOnRN(setSheetPagerActive, next); },
  );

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

  const sceneDotTop = Math.max(0, viewportHeight * 0.49 - STUDIO_PAGER_HEIGHT / 2);
  const sceneObscuredStyle = useAnimatedStyle(() => ({
    opacity: sceneVisible ? 1 : 0,
    pointerEvents: sceneVisible ? "auto" : "none",
  }));

  return <>
    <View style={{ width, alignSelf: "center", height: visibleHeight, overflow: "hidden", zIndex: 1 }} testID="studio-stage">
      <Animated.View style={[sceneObscuredStyle, innerMotion]}>
        <StudioTint cover={cover} floor={floor} base={c.paper} dark={mode === "dark"} height={renderHeight} />
        <StudioHero width={width} renderHeight={renderHeight} visibleHeight={visibleHeight} headerSpacer={headerSpacer}
          index={index} onSelect={select} onFloor={onFloor}
          visual={{ primary, secondary, active: foreground && focused && sceneVisible, reduced, focus: selection.focus }} />
      </Animated.View>
      <Animated.View pointerEvents="box-none" style={[styles.scenePager, { top: sceneDotTop }, scenePagerMotion]}>
        <StudioPagination index={index} active={scenePagerActive} opacity={sceneDotOpacity} onSelect={select} webControls={webControls} />
      </Animated.View>
    </View>
    <View pointerEvents="box-none" testID="studio-deck" style={{ width, alignSelf: "center", marginTop: -overlap, zIndex: 3, minHeight: Math.max(330, viewportHeight - bottomInset - headerSpacer) }}>
      <StudioDeckBacking cover={cover} base={c.paper} topInset={headerSpacer} />
      <StudioPagination index={index} active={sheetPagerActive} opacity={sheetDotOpacity} onSelect={select} webControls={webControls} />
      <View {...webControls}>
        {Platform.OS === "web" ? pager : <GestureDetector gesture={deckGesture}>{pager}</GestureDetector>}
      </View>
    </View>
  </>;
}

const styles = StyleSheet.create({
  scenePager: { position: "absolute", left: 0, right: 0, zIndex: 5 },
  pagination: { flexDirection: "row", justifyContent: "center", height: STUDIO_PAGER_HEIGHT },
  dotTarget: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  panel: { minHeight: 326, gap: 8, paddingHorizontal: SHELL_SPACING.page, paddingBottom: 10 },
  panelTitle: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 32 },
  stack: { gap: 8 },
});