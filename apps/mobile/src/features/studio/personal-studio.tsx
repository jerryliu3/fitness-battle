import {
  clubDuration, formatAccountDateTime, homeHealthGauge, homeHealthMetrics,
  SHELL_SPACING, sportById, type Activity, type CompeteState,
} from "@fitness-battle/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AppState, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ViewProps } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "../../lib/auth";
import { useAppTheme } from "../../theme";
import { CompactActivityRow } from "../../ui/activity-list-row";
import { useSafeInsets } from "../../ui/safe-insets";
import { AppText, TextAction } from "../../ui/section";
import { useReducedMotion } from "../../ui/use-reduced-motion";
import { DailyHealth } from "../daily-health";
import { HomeActivityActions } from "../home-activity-actions";
import { useSpecialEvents } from "../use-special-events";
import { DailyRhythm } from "./daily-rhythm";
import { StudioDeckBacking, StudioTint, useStudioCover } from "./studio-backdrop";
import type { FloorColor } from "./studio-frame";
import { StudioHero } from "./studio-hero";
import { studioEquipment, studioPanels, studioTraining } from "./studio-state";
import { WeeklyTraining } from "./weekly-training";

export function PersonalStudio({ state, scrollOffset, viewportHeight, bottomInset, deckGesture, onOpen }: {
  state: CompeteState; scrollOffset: SharedValue<number>; viewportHeight: number; bottomInset: number; deckGesture: ReturnType<typeof Gesture.Native>; onOpen: (activity: Activity) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 520);
  const sceneHeight = width * 1.6;
  const overlap = width * .3;
  const cover = useStudioCover(scrollOffset, sceneHeight - overlap);
  const { colors: c, mode } = useAppTheme();
  const { top: topInset } = useSafeInsets();
  const [headerInView, setHeaderInView] = useState(true);
  const [floor, setFloor] = useState<FloorColor>([174,140,103]);
  const onFloor = useCallback((next: FloorColor) => {
    setFloor(current => current.every((channel, i) => channel === next[i]) ? current : next);
  }, []);
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const reduced = useReducedMotion();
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
    () => scrollOffset.value < sceneHeight * .88,
    (next, previous) => { if (next !== previous) scheduleOnRN(setVisible, next); },
    [sceneHeight],
  );

  useAnimatedReaction(
    () => scrollOffset.value < Math.max(1, sceneHeight - overlap - topInset),
    (next, previous) => { if (next !== previous) scheduleOnRN(setHeaderInView, next); },
    [sceneHeight, overlap, topInset],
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

  return <View style={{ width, alignSelf: "center" }}>
    {focused && <StatusBar style={headerInView || mode === "dark" ? "light" : "dark"} />}
    <StudioTint cover={cover} floor={floor} base={c.paper} dark={mode === "dark"} height={sceneHeight} />
    <StudioHero width={width} height={sceneHeight} index={index} onSelect={select} onFloor={onFloor}
      visual={{ primary, secondary, active: foreground && focused && visible, reduced, focus: selection.focus }} />
    <View pointerEvents="box-none" testID="studio-deck"
      style={{ marginTop: -overlap, zIndex: 2, minHeight: Math.max(370, viewportHeight - bottomInset - topInset) }}>
      <StudioDeckBacking cover={cover} base={c.paper} topInset={topInset} />
      <View style={styles.pagination} {...webControls}>
        {studioPanels.map((name, page) => (
          <Pressable key={name} testID={`studio-page-${page}`} accessibilityRole="tab" accessibilityLabel={name}
            aria-selected={index === page} accessibilityState={{ selected: index === page }} onPress={() => select(page)} style={styles.dotTarget}>
            <View style={{ width: index === page ? 19 : 6, height: 6, borderRadius: 4, backgroundColor: index === page ? c.ink : c.muted, opacity: index === page ? 1 : .55 }} />
          </Pressable>
        ))}
      </View>
      <View {...webControls}>
        {Platform.OS === "web" ? pager : <GestureDetector gesture={deckGesture}>{pager}</GestureDetector>}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  pagination: { flexDirection: "row", justifyContent: "center", height: 44 },
  dotTarget: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  panel: { minHeight: 326, gap: 8, paddingHorizontal: SHELL_SPACING.page, paddingBottom: 10 },
  panelTitle: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 32 },
  stack: { gap: 8 },
});
