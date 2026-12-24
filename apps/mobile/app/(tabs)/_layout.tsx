import { useReducedMotion } from "../../src/ui/use-reduced-motion";
import { CompeteExperienceProvider } from "../../src/features/compete-experience";
import { CrewVenuePrefetch } from "../../src/features/crew-venue-prefetch";
import { CoursePreviewPrefetch } from "../../src/features/event-home";
import type { CompeteEvent } from "@fitness-battle/shared";
import { ArenaScreen } from "./arena";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "expo-router";
import { useAppTheme } from "../../src/appearance";
import { useThemeColors } from "../../src/theme";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { Animated, Easing, Platform, View, useWindowDimensions } from "react-native";
import { useOnboardingRequired } from "../../src/lib/onboarding-navigation";
import { useAuth } from "../../src/lib/auth";
import { useCompeteStore } from "../../src/lib/compete-store";
import { useBootLoading, useBootOpened } from "../../src/ui/boot-readiness";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router";
import { PhoneTabBar } from "../../src/ui/phone-tab-bar";
export default function TabLayout() {
  const { mode } = useAppTheme();
  const SHELL_COLORS = useThemeColors();
  const pathname = usePathname();
  const compete = pathname.endsWith("/arena");
  const [event, setEvent] = useState<{ account: string; sport: CompeteEvent } | null>(null);
  const [immersive, setImmersive] = useState(false);
  useEffect(() => { if (!compete) setImmersive(false); }, [compete]);
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const slide = useRef(new Animated.Value(width)).current;
  useEffect(() => { Animated.timing(slide, { toValue: immersive && compete ? 0 : width, duration: reduced ? 0 : 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); return () => slide.stopAnimation(); }, [immersive, compete, width, reduced, slide]);
  const closeEvent = useCallback(() => Animated.timing(slide, { toValue: width, duration: reduced ? 0 : 280, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
    if (!finished) return;
    setImmersive(false);
  }), [slide, width, reduced]);
  const enterEvent = useCallback((account: string, sport: CompeteEvent) => {
    setEvent({ account, sport });
    setImmersive(true);
  }, []);
  const immersiveActive = immersive && compete;
  const experience = useMemo(
    () => ({ event, immersive: immersiveActive, enter: enterEvent, close: closeEvent }),
    [event, immersiveActive, enterEvent, closeEvent],
  );
  const host = event && <Animated.View pointerEvents={experience.immersive ? "auto" : "none"} accessibilityElementsHidden={!experience.immersive} importantForAccessibility={experience.immersive ? "auto" : "no-hide-descendants"} style={{ position: "absolute", inset: 0, transform: [{ translateX: slide }], zIndex: 100 }}><ArenaScreen persistent /></Animated.View>;
  const { pending, required } = useOnboardingRequired();
  const { user } = useAuth();
  const { state, accountKey } = useCompeteStore();
  // Mount tabs immediately when cached state already completed onboarding so Home loads during splash.
  const cachedCompleted = Boolean(state && state.onboardingCompleted && (!user || accountKey === user.id));
  const bootOpened = useBootOpened();
  const waitingForOnboardingCheck = pending && !cachedCompleted;
  useBootLoading(waitingForOnboardingCheck, "tab-onboarding-check");
  if (waitingForOnboardingCheck) return <View style={{ flex: 1, backgroundColor: SHELL_COLORS.paper }} />;
  if (required) return <Redirect href="/onboarding" />;
  // Mapbox course cards + crew venue scene warm in the background while Home is visible.
  const prefetch = bootOpened ? <><CoursePreviewPrefetch /><CrewVenuePrefetch /></> : null;
  if (Platform.OS === "ios") return <CompeteExperienceProvider value={experience}><View style={{ flex: 1 }}>{prefetch}<View style={{ flex: 1, backgroundColor: SHELL_COLORS.paper }} accessibilityElementsHidden={experience.immersive} importantForAccessibility={experience.immersive ? "no-hide-descendants" : "auto"}>
    <NativeTabs tintColor={SHELL_COLORS.ink} blurEffect={mode === "dark" ? "systemUltraThinMaterialDark" : "systemUltraThinMaterialLight"} backgroundColor={SHELL_COLORS.surfaceNavigation} disableTransparentOnScrollEdge>
      <NativeTabs.Trigger name="today" accessibilityLabel="Home"><NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} /><NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="arena" accessibilityLabel="Compete"><NativeTabs.Trigger.Icon sf={{ default: "flag", selected: "flag.fill" }} /><NativeTabs.Trigger.Label>Compete</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="you" accessibilityLabel="Progress"><NativeTabs.Trigger.Icon sf={{ default: "chart.xyaxis.line", selected: "chart.xyaxis.line" }} /><NativeTabs.Trigger.Label>Progress</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="field" accessibilityLabel="Crew"><NativeTabs.Trigger.Icon sf={{ default: "person.2", selected: "person.2.fill" }} /><NativeTabs.Trigger.Label>Crew</NativeTabs.Trigger.Label></NativeTabs.Trigger>
    </NativeTabs></View>{host}
  </View></CompeteExperienceProvider>;
  return (
    <CompeteExperienceProvider value={experience}><View style={{ flex: 1 }}>{prefetch}<View style={{ flex: 1, backgroundColor: SHELL_COLORS.paper }} accessibilityElementsHidden={experience.immersive} importantForAccessibility={experience.immersive ? "no-hide-descendants" : "auto"}><Tabs
      tabBar={(props) => <PhoneTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        freezeOnBlur: true,
        tabBarShowLabel: true,
        sceneStyle: { backgroundColor: SHELL_COLORS.paper },
      }}
    >
      <Tabs.Screen name="today" options={{ title: "Home" }} />
      <Tabs.Screen name="arena" options={{ title: "Compete" }} />
      <Tabs.Screen name="you" options={{ title: "Progress" }} />
      <Tabs.Screen name="field" options={{ title: "Crew" }} />
    </Tabs></View>{host}</View></CompeteExperienceProvider>
  );
}
