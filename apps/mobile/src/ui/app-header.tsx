import { createThemedStyles, useThemedStyles, useThemeColors } from "../theme";
import { UserAvatar } from "./user-avatar";
import { textStyle } from "./section";
import { useBootImage } from "./boot-readiness";
import { EffortRail } from "../features/effort-rail";

import { usePathname, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Platform, PlatformColor, Pressable, StyleSheet, Text, View } from "react-native";
import Reanimated, { interpolateColor, useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated";
import { useSafeInsets } from "./safe-insets";
import { AppIcon } from "./app-icon";
import { SHELL_SPACING, canAccessDebugMenu, MEDAL_GOLD, weeklyActivityStreak, competeNow, buildDebugSpecialEventCeremony, DEBUG_EVENT_OPTIONS, DEBUG_SPECIAL_EVENT_PREVIEWS, type DebugEventId, type DebugSpecialEventPreviewId } from "@fitness-battle/shared";
import { SpecialEventCeremony } from "../features/special-event-ceremony";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { isAthleteSettingsPath } from "../lib/navigation";


const streakGold = Platform.OS === "ios" && typeof PlatformColor === "function"
  ? PlatformColor(MEDAL_GOLD.iosColorName, { fallback: MEDAL_GOLD.srgb })
  : MEDAL_GOLD.srgb;

export function AppHeader({ onStudio = false, studioMerge }: { onStudio?: boolean; studioMerge?: SharedValue<number> }) {
const c=useThemeColors();
const s=useThemedStyles(sThemes);
const insets = useSafeInsets();

  const { user } = useAuth();
  const { state, debugActive, triggerDebugEvent, resetDebugState } = useCompeteStore();
  const showDebugMenu = canAccessDebugMenu(__DEV__, user);
  const imageSettled = useBootImage(state?.avatarUrl?.trim() || null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [specialPreview, setSpecialPreview] = useState<DebugSpecialEventPreviewId | null>(null);
  const router = useRouter();
  const path = usePathname();
  const [clock, setClock] = useState(0);
  useEffect(() => { const timer = setInterval(() => setClock(value => value + 1), 60_000); return () => clearInterval(timer); }, []);
  const studioBlend = useDerivedValue(() => (studioMerge ? studioMerge.value : onStudio ? 0 : 1), [studioMerge, onStudio]);
  const studioAvatarLight = useAnimatedStyle(() => ({ opacity: 1 - studioBlend.value }));
  const studioAvatarDark = useAnimatedStyle(() => ({ opacity: studioBlend.value }));
  const studioStreakStyle = useAnimatedStyle(() => ({
    color: interpolateColor(studioBlend.value, [0, 1], ["#ffffff", c.ink]),
  }));
  const studioOverlay = onStudio && !studioMerge;
  const streak = useMemo(() => state ? weeklyActivityStreak(state.activities, competeNow(state)) : null, [state, clock]);
  const onAthlete = isAthleteSettingsPath(path);

  function handleSelectDebug(eventId: DebugEventId) {
    setDebugOpen(false);
    const result = triggerDebugEvent?.(eventId);
    if (!result) return;
    if (eventId === "week-closing" || eventId === "deregister-sport" || eventId.endsWith("-replay")) router.push(result.targetRoute);
  }

  return (
    <View style={[s.safe, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <View style={s.identity} testID="athlete-header-group">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open athlete settings"
            accessibilityState={{ selected: onAthlete }}
            hitSlop={6}
            onPress={() => router.navigate("/athlete")}
            style={({ pressed }) => [s.profile, onAthlete && s.selected, pressed && { opacity: 0.78 }]}
          >
            {studioMerge ? (
              <View style={s.avatarSlot}>
                <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, studioAvatarLight, s.avatarFallback]}>
                  <AppIcon name="person" size={18} color="#fff" />
                </Reanimated.View>
                <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, studioAvatarDark, s.avatarFallback]}>
                  <AppIcon name="person" size={18} color={c.muted} />
                </Reanimated.View>
                <UserAvatar
                  src={state?.avatarUrl}
                  name={state?.name ?? "Athlete"}
                  size={36}
                  highlight="gold"
                  onLoadEnd={imageSettled}
                />
              </View>
            ) : (
              <UserAvatar
                src={state?.avatarUrl}
                name={state?.name ?? "Athlete"}
                size={36}
                highlight="gold"
                fallback={<AppIcon name="person" size={18} color={studioOverlay ? "#fff" : c.muted} />}
                onLoadEnd={imageSettled}
              />
            )}
          </Pressable>
          <View style={s.effort}>
            <EffortRail compact onStudio={studioOverlay} studioMerge={studioMerge ?? undefined} />
          </View>
          {streak && <View accessibilityLabel={`${streak.count} week activity streak${streak.active ? "" : ", inactive this week"}`} style={s.streak}>
            <View style={{ opacity: streak.active ? 1 : .4 }}><AppIcon name={streak.active ? "flameFilled" : "flame"} size={20} color={c.podiumGold} /></View>
            {studioMerge ? (
              <Reanimated.Text style={[s.streakText, studioStreakStyle]}>{streak.count}</Reanimated.Text>
            ) : (
              <Text style={[s.streakText, studioOverlay && { color: "#fff" }]}>{streak.count}</Text>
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
    </View>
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
  avatarSlot: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  selected: {
    opacity: 0.9,
  },
  photo: { width: "100%", height: "100%" },
};});
