import { createThemedStyles, useThemedStyles, useThemeColors } from "../theme";
import { UserAvatar } from "./user-avatar";
import { textStyle } from "./section";
import { EffortRail } from "../features/effort-rail";

import { usePathname, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Platform, PlatformColor, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useSafeInsets } from "./safe-insets";
import { setActivityIconShape, useActivityIconShape } from "./activity-icon";
import { AppIcon } from "./app-icon";
import { SHELL_SPACING, canAccessDebugMenu, MEDAL_GOLD, weeklyActivityStreak, competeNow, buildDebugSpecialEventCeremony, DEBUG_EVENT_OPTIONS, DEBUG_SPECIAL_EVENT_PREVIEWS, type DebugEventId, type DebugSpecialEventPreviewId } from "@fitness-battle/shared";
import { SpecialEventCeremony } from "../features/special-event-ceremony";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { isAthleteSettingsPath } from "../lib/navigation";


const streakGold = Platform.OS === "ios" && typeof PlatformColor === "function"
  ? PlatformColor(MEDAL_GOLD.iosColorName, { fallback: MEDAL_GOLD.srgb })
  : MEDAL_GOLD.srgb;

export function AppHeader({ onStudio = false, studioMerge, onHeaderLayout }: {
  onStudio?: boolean;
  studioMerge?: SharedValue<number>;
  onHeaderLayout?: (height: number) => void;
}) {
const c=useThemeColors();
const s=useThemedStyles(sThemes);
const insets = useSafeInsets();

  const { user } = useAuth();
  const { state, debugActive, triggerDebugEvent, resetDebugState } = useCompeteStore();
  const showDebugMenu = canAccessDebugMenu(__DEV__, user);
  const iconShape = useActivityIconShape();
  const [debugOpen, setDebugOpen] = useState(false);
  const [specialPreview, setSpecialPreview] = useState<DebugSpecialEventPreviewId | null>(null);
  const { height: windowHeight } = useWindowDimensions();
  const debugMenuMaxHeight = Math.min(windowHeight * 0.55, 520);
  const router = useRouter();
  const path = usePathname();
  const [clock, setClock] = useState(0);
  useEffect(() => { const timer = setInterval(() => setClock(value => value + 1), 60_000); return () => clearInterval(timer); }, []);
  const streak = useMemo(() => state ? weeklyActivityStreak(state.activities, competeNow(state)) : null, [state, clock]);
  const onAthlete = isAthleteSettingsPath(path);

  function handleSelectDebug(eventId: DebugEventId) {
    setDebugOpen(false);
    const result = triggerDebugEvent?.(eventId);
    if (!result) return;
    if (eventId === "week-closing" || eventId === "deregister-sport" || eventId.endsWith("-replay")) router.push(result.targetRoute);
  }

  const headerChrome = useAnimatedStyle(() => studioMerge ? {
    backgroundColor: interpolateColor(studioMerge.value, [0, 1], ["rgba(0,0,0,0)", c.paper]),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: interpolateColor(studioMerge.value, [0, 1], ["rgba(0,0,0,0)", c.line]),
  } : {}, [c.paper, c.line]);
  const overlayOpacity = useAnimatedStyle(() => ({ opacity: studioMerge ? 1 - studioMerge.value : 1 }));
  const chromeOpacity = useAnimatedStyle(() => ({ opacity: studioMerge ? studioMerge.value : 0 }));
  const streakJoinColor = useAnimatedStyle(() => studioMerge
    ? { color: interpolateColor(studioMerge.value, [0, 1], ["#ffffff", c.ink]) }
    : { color: "#ffffff" }, [c.ink]);

  return (
    <Animated.View
      onLayout={onHeaderLayout ? event => onHeaderLayout(event.nativeEvent.layout.height) : undefined}
      style={[s.safe, { paddingTop: insets.top }, onStudio && headerChrome]}
    >
      <View style={s.header}>
        <View style={s.identity} testID="athlete-header-group">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open athlete settings"
            accessibilityState={{ selected: onAthlete }}
            hitSlop={6}
            onPress={() =>
              router.navigate({
                pathname: "/athlete",
                params: { intent: undefined, presentation: undefined },
              })
            }
            style={({ pressed }) => [s.profile, onAthlete && s.selected, pressed && { opacity: 0.78 }]}
          >
            <UserAvatar
              src={state?.avatarUrl}
              name={state?.name ?? "Athlete"}
              size={36}
              highlight="gold"
              fallback={onStudio ? (
                <View style={s.fallbackStack}>
                  <Animated.View style={[s.fallbackIcon, overlayOpacity]}>
                    <AppIcon name="person" size={18} color="#fff" />
                  </Animated.View>
                  <Animated.View style={[s.fallbackIcon, chromeOpacity]}>
                    <AppIcon name="person" size={18} color={c.muted} />
                  </Animated.View>
                </View>
              ) : <AppIcon name="person" size={18} color={c.muted} />}
            />
          </Pressable>
          <View style={s.effort}>
            <EffortRail compact onStudio={onStudio} studioMerge={studioMerge} />
          </View>
          {streak && <View accessibilityLabel={`${streak.count} week activity streak${streak.active ? "" : ", inactive this week"}`} style={s.streak}>
            <View style={{ opacity: streak.active ? 1 : .4 }}><AppIcon name={streak.active ? "flameFilled" : "flame"} size={20} color={c.podiumGold} /></View>
            {onStudio ? (
              <Animated.Text style={[s.streakText, streakJoinColor]}>{streak.count}</Animated.Text>
            ) : (
              <Text style={s.streakText}>{streak.count}</Text>
            )}
          </View>}
        </View>
        {showDebugMenu && <Pressable
          accessibilityRole="button"
          accessibilityLabel="Debug event triggers"
          accessibilityState={{ expanded: debugOpen }}
          onPress={() => setDebugOpen((open) => !open)}
          style={[s.debugBtn, debugActive && s.debugBtnActive]}
        >
          <Text style={s.debugBtnText}>Debug {debugOpen ? "▴" : "▾"}</Text>
        </Pressable>}
      </View>
      {showDebugMenu && debugOpen ? (
        <View style={s.debugMenu} accessibilityLabel="Trigger UI events">
          <Text style={s.debugKicker}>TEST UI EVENTS</Text>
          <ScrollView
            style={{ maxHeight: debugMenuMaxHeight }}
            nestedScrollEnabled
            showsVerticalScrollIndicator
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.debugMenuScroll}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Toggle activity icon shape, currently ${iconShape}`}
              onPress={() => setActivityIconShape(iconShape === "squircle" ? "circle" : "squircle")}
              style={s.debugItem}
            >
              <Text style={s.debugItemTitle}>Activity icon shape · {iconShape}</Text>
              <Text style={s.debugItemDetail}>Tap to switch between squircle and circle badges</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Preview onboarding" onPress={() => { setDebugOpen(false); router.push("/onboarding?preview=1"); }} style={s.debugItem}><Text style={s.debugItemTitle}>Onboarding · full setup</Text><Text style={s.debugItemDetail}>Replay every step without saving preferences</Text></Pressable>
            {DEBUG_EVENT_OPTIONS.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label} onPress={() => handleSelectDebug(item.id)} style={s.debugItem}>
                <Text style={s.debugItemTitle}>{item.label}</Text>
                <Text style={s.debugItemDetail}>{item.detail}</Text>
              </Pressable>
            ))}
            {DEBUG_SPECIAL_EVENT_PREVIEWS.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label} onPress={() => { setDebugOpen(false); setSpecialPreview(item.id); }} style={s.debugItem}>
                <Text style={s.debugItemTitle}>{item.label}</Text>
                <Text style={s.debugItemDetail}>{item.detail}</Text>
              </Pressable>
            ))}
            {debugActive ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Reset debug preview" onPress={() => { setDebugOpen(false); resetDebugState?.(); }} style={s.debugReset}>
                <Text style={s.debugResetText}>Reset debug preview</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      ) : null}
      {showDebugMenu && specialPreview ? (
        <SpecialEventCeremony
          ceremony={buildDebugSpecialEventCeremony(specialPreview, state?.primary ?? "running")}
          sport={state?.primary ?? "running"}
          units={state?.units ?? "us"}
          onDone={() => setSpecialPreview(null)}
        />
      ) : null}
    </Animated.View>
  );
}

const sThemes = createThemedStyles(themeColors=>{const c=themeColors;return {
  safe: { backgroundColor: "transparent", zIndex: 30 },
  header: {
    paddingHorizontal: SHELL_SPACING.page,
    paddingTop: 10,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  effort: { flex: 1, minWidth: 0, maxWidth: 210 },
  streak: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0, marginLeft: "auto" },
  streakText: { ...textStyle("label"), color: c.ink, fontVariant: ["tabular-nums"] },
  debugBtn: { flexShrink: 0, minHeight: 44, justifyContent: "center", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  debugBtnActive: { borderColor: c.tennis, backgroundColor: themeColors.actionSoft },
  debugBtnText: { ...textStyle("caption"), color: c.ink },
  debugMenu: { marginHorizontal: 22, marginBottom: 10, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, gap: 6 },
  debugMenuScroll: { gap: 6 },
  debugKicker: { ...textStyle("label"), color: c.muted, marginHorizontal: 4, marginBottom: 2 },
  debugItem: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: c.paper, gap: 2 },
  debugItemTitle: { ...textStyle("heading"), color: c.ink },
  debugItemDetail: { ...textStyle("caption"), color: c.muted },
  debugReset: { paddingVertical: 8, alignItems: "center", borderRadius: 10, borderWidth: 1, borderColor: c.line },
  debugResetText: { ...textStyle("caption"), color: c.muted },
  profile: {
    width: 44,
    height: 44,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  selected: {
    opacity: 0.9,
  },
  photo: { width: "100%", height: "100%" },
  fallbackStack: { width: 18, height: 18, alignItems: "center", justifyContent: "center" },
  fallbackIcon: { position: "absolute" },
};});
