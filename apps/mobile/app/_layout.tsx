import { configureMapboxLogging } from "../src/lib/mapbox-logging";
import { markLaunch } from "../src/lib/launch-timing";

configureMapboxLogging();
import { Sentry } from "../src/lib/sentry";
import {
  flushOtaCrashReport,
  installOtaCrashHandler,
  setOtaCrashRoute,
} from "../src/lib/ota-crash";

installOtaCrashHandler();
markLaunch("root-module-initialized");
import { MedalGoldStyles } from "../src/ui/medal-gold-styles";
import { NavigationAppearance } from "../src/ui/navigation-appearance";
import { AppearanceSync } from "../src/ui/appearance-sync";
import { useThemeColors } from "../src/theme";
import { AppThemeProvider, useAppTheme } from "../src/appearance";
import { RoundTakeover } from "../src/features/round-takeover";
import { useOnboardingRequired } from "../src/lib/onboarding-navigation";
import { ToastProvider } from "../src/ui/toast";
import { AppText, textStyle } from "../src/ui/section";
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_700Bold,
  useFonts as useDmSans,
} from "@expo-google-fonts/dm-sans";
import {
  Urbanist_500Medium, Urbanist_600SemiBold,
  Urbanist_700Bold, Urbanist_800ExtraBold, useFonts as useUrbanist,
} from "@expo-google-fonts/urbanist";
import {
  NunitoSans_900Black,
  useFonts as useNunito,
} from "@expo-google-fonts/nunito-sans";
import * as Notifications from "expo-notifications";
import {
  ErrorBoundary as ExpoErrorBoundary,
  router,
  Stack,
  usePathname,
  type ErrorBoundaryProps,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { HeroUINativeProvider } from "heroui-native/provider";
import { useEffect, useState, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "../global.css";
// Registers the foreground notification handler and background health sync task.
import "../src/lib/expo-push-register";
import { reconcileWaveStartReminders } from "../src/lib/wave-start-reminder";
import { registerBackgroundHealthSync } from "../src/lib/background-health-sync";
import { AthleteBlocksProvider, useAthleteBlocks } from "../src/lib/athlete-blocks";
import { AuthProvider, useAuth } from "../src/lib/auth";
import { signOutToLanding } from "../src/lib/sign-out-landing";
import {
  MobilePostHogProvider,
  MobileScreenTracker,
} from "../src/lib/analytics";
import {
  CompeteProvider,
  CompeteSyncOverlay,
  useCompeteFieldRefresh,
  useCompeteStore,
} from "../src/lib/compete-store";
import { shellTabFromPath } from "@fitness-battle/shared";

import { useBootOpened } from "../src/ui/boot-readiness";
import { LaunchGate } from "../src/ui/launch-gate";
import { AuthIntentProvider } from "../src/session/auth-intent";
import { SessionNavigation } from "../src/session/session-navigation";
import { useReducedMotion } from "../src/ui/use-reduced-motion";
import { NavigationWarmup } from "../src/lib/navigation-warmup";
import { OfflineNotice } from "../src/ui/offline-notice";
import { AppUpdatePrompts } from "../src/ui/app-update-prompts";
import { ImmersiveExperienceProvider } from "../src/ui/immersive-experience";

function WeeklyRecapNavigation() {
  const path = usePathname();
  const { pending, required } = useOnboardingRequired();
  const { state, canWrite, dispatch, accountKey } = useCompeteStore();
  if (!state || pending || required || path === "/" || path === "/welcome" || path === "/onboarding" || path.startsWith("/auth")) return null;
  return <RoundTakeover key={accountKey} state={state} ready={canWrite} dispatch={dispatch} />;
}

function BlockPrivacyGate({ children }: { children: ReactNode }) {
const SHELL_COLORS=useThemeColors();

  const { ready, error, reload } = useAthleteBlocks();
  const { user, signOut } = useAuth();
  if (!user || ready) return children;
  if (!error) return <View style={{ flex: 1, backgroundColor: SHELL_COLORS.paper }} />;
  return <View style={{ flex: 1, padding: 24, justifyContent: "center", gap: 16 }}>
    <AppText role="body">{error}</AppText>
    {error ? <><Text accessibilityRole="button" onPress={() => void reload()} style={{ ...textStyle("label"), color: SHELL_COLORS.ink }}>Retry</Text><Text accessibilityRole="button" onPress={() => void signOutToLanding(signOut)} style={{ ...textStyle("label"), color: SHELL_COLORS.ink }}>Sign out</Text></> : null}
  </View>;
}

function LiveFieldRefresh() {
  const pathname = usePathname();
  const bootOpened = useBootOpened();
  useEffect(() => {
    setOtaCrashRoute(pathname);
  }, [pathname]);
  const tab = shellTabFromPath(pathname);
  const onFieldTab = tab?.id === "today" || tab?.id === "arena" || tab?.id === "field";
  useCompeteFieldRefresh(bootOpened && onFieldTab);
  return null;
}

function BackgroundHealthSync() {
  const { user, offlineMode } = useAuth();
  const { state } = useCompeteStore();
  useEffect(() => {
    if (!user || offlineMode || !state?.onboardingCompleted) return;
    void registerBackgroundHealthSync();
  }, [user?.id, offlineMode, state?.onboardingCompleted]);
  return null;
}

function AppShell({
  screensMounted,
  reduced,
  shellColors,
}: {
  screensMounted: boolean;
  reduced: boolean;
  shellColors: ReturnType<typeof useThemeColors>;
}) {
  const bootOpened = useBootOpened();
  const { mode } = useAppTheme();
  return (
    <>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <MobileScreenTracker />
      <AthleteBlocksProvider>
        <ToastProvider>
          <ImmersiveExperienceProvider>
            <CompeteProvider navigationReady={bootOpened && screensMounted} externalOverlay>
              {screensMounted ? (
                <>
                  <NotificationNavigation />
                  <BlockPrivacyGate>
                    <LiveFieldRefresh />
                    <BackgroundHealthSync />
                    <NavigationWarmup />
                    <SessionNavigation />
                    <OfflineNotice />
                    <AppUpdatePrompts />
                    <Stack
                      screenOptions={{
                        headerShown: false,
                        contentStyle: { backgroundColor: shellColors.paper },
                        animation:
                          reduced || !bootOpened
                            ? "none"
                            : Platform.OS === "ios"
                              ? "default"
                              : "slide_from_right",
                      }}
                    />
                    <WeeklyRecapNavigation />
                    <CompeteSyncOverlay />
                  </BlockPrivacyGate>
                </>
              ) : null}
            </CompeteProvider>
          </ImmersiveExperienceProvider>
        </ToastProvider>
      </AthleteBlocksProvider>
    </>
  );
}

// Closes an in-app auth session when the OAuth deep link returns (web + native).
WebBrowser.maybeCompleteAuthSession();

function pathFromNotificationResponse(
  response: Notifications.NotificationResponse,
): string | null {
  const data = response.notification.request.content.data as {
    path?: unknown;
  };
  if (typeof data.path !== "string" || !data.path.startsWith("/")) return null;
  const [pathname] = data.path.split("#");
  return pathname || null;
}

function NotificationNavigation() {
  const { refresh, state, accountKey, loadStatus, debugActive } = useCompeteStore();
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  const enrollments = state?.enrollments;
  useEffect(() => {
    if (loading || debugActive) return;
    if (userId && (accountKey !== userId || !enrollments || (loadStatus !== "ready" && loadStatus !== "local"))) return;
    void reconcileWaveStartReminders(userId, enrollments ?? []).catch(() => {});
  }, [userId, loading, debugActive, accountKey, loadStatus, enrollments]);

  useEffect(() => {
    // Browser study previews do not have a native notification response API.
    if (Platform.OS === "web") return;
    let alive = true;
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!alive || !response) return;
      const path = pathFromNotificationResponse(response);
      if (path) router.push(path as "/settings");
    });
    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const path = pathFromNotificationResponse(response);
        if (path) router.push(path as "/settings");
      },
    );
    const receivedSub = Notifications.addNotificationReceivedListener(() => {
      void refresh();
    });
    return () => {
      alive = false;
      responseSub.remove();
      receivedSub.remove();
    };
  }, [refresh]);
  return null;
}

function RootLayout() {
  return <AppThemeProvider><SafeAreaProvider initialMetrics={initialWindowMetrics}><MedalGoldStyles /><AppearanceSync /><NavigationAppearance><RootContent /></NavigationAppearance></SafeAreaProvider></AppThemeProvider>;
}

function RootContent() {
  const { mode } = useAppTheme();
const SHELL_COLORS=useThemeColors();

  const reduced = useReducedMotion();
  const [dmLoaded, dmError] = useDmSans({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
  });
  const [nunitoLoaded, nunitoError] = useNunito({ NunitoSans_900Black });
  const [urbanistLoaded, urbanistError] = useUrbanist({ Urbanist_500Medium, Urbanist_600SemiBold, Urbanist_700Bold, Urbanist_800ExtraBold });
  const fontsLoaded = urbanistLoaded && dmLoaded && nunitoLoaded;
  const [fontLoadTimedOut, setFontLoadTimedOut] = useState(false);
  const [screensMounted, setScreensMounted] = useState(false);
  const fontError = urbanistError ?? dmError ?? nunitoError;

  useEffect(() => {
    markLaunch("root-mounted");
    void flushOtaCrashReport();
  }, []);

  useEffect(() => {
    if (!fontsLoaded) return;
    markLaunch("fonts-ready");
    // Let the font fallback commit before mounting the navigation stack.
    const frame = requestAnimationFrame(() => setScreensMounted(true));
    return () => cancelAnimationFrame(frame);
  }, [fontsLoaded]);

  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timer = setTimeout(() => setFontLoadTimedOut(true), 15000);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (fontError) console.error("Overtaek startup: font loading failed", fontError);
    else if (fontLoadTimedOut && !fontsLoaded)
      console.warn("Overtaek startup: still waiting for bundled fonts", {
        dmLoaded,
        nunitoLoaded,
      });
  }, [fontError, fontLoadTimedOut, fontsLoaded, dmLoaded, nunitoLoaded]);

  let fontFallback: ReactNode = null;
  if (!fontsLoaded) {
    fontFallback = (
      <View
        style={{
          flex: 1,
          backgroundColor: SHELL_COLORS.paper,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {fontError || fontLoadTimedOut ? (
          <View style={{ paddingHorizontal: 28, gap: 12, maxWidth: 420 }}>
            <Text style={{ ...textStyle("label"), textAlign: "center", color: SHELL_COLORS.ink }}>
              Fonts couldn’t load
            </Text>
            <Text style={{ ...textStyle("body"), textAlign: "center", color: SHELL_COLORS.ink }}>
              Reload the app in Expo Go. If this continues, check the Expo server logs for the font-loading error.
            </Text>
            {__DEV__ && fontError ? (
              <Text selectable style={{ ...textStyle("caption"), color: SHELL_COLORS.ink }}>
                {fontError.message}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: SHELL_COLORS.paper }}
    >
      <View style={{ flex: 1, maxWidth: 880, width: "100%", alignSelf: "center" }}>
        <HeroUINativeProvider>
          <MobilePostHogProvider>
            <AuthProvider>
              <AuthIntentProvider>
                <LaunchGate
                  fontsReady={fontsLoaded || Boolean(fontError) || fontLoadTimedOut}
                  splashReady={fontsLoaded || (!fontError && !fontLoadTimedOut)}
                  fallback={fontFallback}
                >
                  <AppShell screensMounted={screensMounted} reduced={Boolean(reduced)} shellColors={SHELL_COLORS} />
                </LaunchGate>
              </AuthIntentProvider>
            </AuthProvider>
          </MobilePostHogProvider>
        </HeroUINativeProvider>
      </View>
    </GestureHandlerRootView>
  );
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  useEffect(() => {
    Sentry.captureException(props.error);
  }, [props.error]);
  return <ExpoErrorBoundary {...props} />;
}
export default Sentry.wrap(RootLayout);
