import {
  clubDuration, formatAccountDateTime, homeHealthGauge, homeHealthMetrics,
  SHELL_SPACING, sportById, type Activity, type CompeteState,
} from "@fitness-battle/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewProps } from "react-native";
import { useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { StatusBar } from "expo-status-bar";
import anchors from "../../../studio-host/anchors.json";
import { useAuth } from "../../lib/auth";
import { useThemeColors } from "../../theme";
import { CompactActivityRow } from "../../ui/activity-list-row";
import { AppHeader } from "../../ui/app-header";
import { AppText, TextAction } from "../../ui/section";
import { useReducedMotion } from "../../ui/use-reduced-motion";
import { DailyHealth } from "../daily-health";
import { HomeActivityActions } from "../home-activity-actions";
import { useSpecialEvents } from "../use-special-events";
import { DailyRhythm } from "./daily-rhythm";
import { StudioScene } from "./studio-scene";
import { studioEquipment, studioPanels, studioTraining } from "./studio-state";
import { WeeklyTraining } from "./weekly-training";

const pins = [anchors.clock, anchors.primary, anchors.recovery, anchors.secondary, anchors.window];

export function PersonalStudio({ state, scrollOffset, onOpen }: {
  state: CompeteState; scrollOffset: SharedValue<number>; onOpen: (activity: Activity) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 520);
  const sceneHeight = width * 1.25;
  const c = useThemeColors();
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
  const [index, setIndex] = useState(0);
  const deck = useRef<ComponentRef<typeof ScrollView>>(null);
  const pending = useRef<number | null>(null);
  const scrollEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseStart = useRef<number | undefined>(undefined);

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
    () => scrollOffset.value < sceneHeight,
    (next, previous) => { if (next !== previous) scheduleOnRN(setVisible, next); },
    [sceneHeight],
  );

  function select(next: number) {
    if (next < 0 || next >= studioPanels.length || next === index) return;
    pending.current = next;
    if (scrollEnd.current !== null) clearTimeout(scrollEnd.current);
    setIndex(next);
    deck.current?.scrollTo({ x: next * width, animated: !reduced });
  }

  function settle(offset: number) {
    pending.current = null;
    const next = Math.max(0, Math.min(studioPanels.length - 1, Math.round(offset / width)));
    setIndex(next);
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
      if (event.nativeEvent.pointerType === "mouse") mouseStart.current = event.nativeEvent.clientX;
    },
    onPointerUp: event => {
      if (mouseStart.current === undefined) return;
      const distance = event.nativeEvent.clientX - mouseStart.current;
      mouseStart.current = undefined;
      if (Math.abs(distance) > 44) select(index - Math.sign(distance));
    },
    onPointerLeave: () => { mouseStart.current = undefined; },
  } : {};

  return <View style={{ width, alignSelf: "center" }}>
    {focused && <StatusBar style="light" />}
    <View style={{ height: sceneHeight }}>
      <StudioScene visual={{ primary, secondary, active: foreground && focused && visible, reduced }} />
      <AppHeader onStudio />
      {pins.map(([x, y], page) => (
        <Pressable key={page} testID={`studio-hotspot-${page}`} accessibilityRole="button" accessibilityLabel={studioPanels[page]}
          accessibilityState={{ selected: page === index }} onPress={() => select(page)}
          style={[styles.pin, { left: x! / 100 * width - 22, top: y! / 100 * sceneHeight - 22 }, page === 0 && styles.clockPin]}>
          <View style={[styles.pinMark, { backgroundColor: page === index ? c.tennis : "#fffaf0" }, page === 0 && styles.clockMark]}>
            <Text style={styles.plus}>{page === index ? "•" : "+"}</Text>
          </View>
        </Pressable>
      ))}
    </View>
    <View style={styles.pagination} {...webControls}>
      {studioPanels.map((name, page) => (
        <Pressable key={name} testID={`studio-page-${page}`} accessibilityRole="tab" accessibilityLabel={name}
          aria-selected={index === page} accessibilityState={{ selected: index === page }} onPress={() => select(page)} style={styles.dotTarget}>
          <View style={{ width: index === page ? 17 : 5, height: 5, borderRadius: 4, backgroundColor: index === page ? c.ink : c.muted }} />
        </Pressable>
      ))}
    </View>
    <View {...webControls}>
      <ScrollView ref={deck} horizontal pagingEnabled directionalLockEnabled showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => { pending.current = null; }} scrollEventThrottle={32}
        onScroll={event => {
          if (Platform.OS !== "web") return;
          const x = event.nativeEvent.contentOffset.x;
          if (scrollEnd.current !== null) clearTimeout(scrollEnd.current);
          scrollEnd.current = setTimeout(() => {
            if (pending.current === null || Math.abs(x - pending.current * width) < 2) settle(x);
          }, 100);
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
    </View>
  </View>;
}

const styles = StyleSheet.create({
  pin: { width: 44, height: 44, position: "absolute", alignItems: "center", justifyContent: "center", zIndex: 5 },
  pinMark: { borderRadius: 15, width: 25, height: 25, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#463e303f" },
  clockPin: { alignItems: "flex-end", justifyContent: "flex-end" },
  clockMark: { width: 18, height: 18 },
  plus: { color: "#252c27", fontSize: 15, fontWeight: "700", lineHeight: 17 },
  pagination: { flexDirection: "row", justifyContent: "center", marginTop: -21 },
  dotTarget: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  panel: { minHeight: 326, gap: 8, paddingHorizontal: SHELL_SPACING.page, paddingBottom: 10 },
  panelTitle: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 32 },
  stack: { gap: 8 },
});
