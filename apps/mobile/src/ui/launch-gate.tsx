import { buildAppLaunchCompletedProps } from "@fitness-battle/shared";
import { finishLaunchTiming, markLaunch } from "../lib/launch-timing";
import { useTrackMobileEvent } from "../lib/analytics";
import { createContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { useAuth } from "../lib/auth";
import { useThemeColors } from "../theme";
import { BootOpenedContext } from "./boot-readiness";
import { SplitRevealSplash } from "./split-reveal-splash";

export const LaunchReadyContext = createContext<{
  opened: boolean;
  destinationReady: boolean;
  prepare: (ready: boolean) => void;
} | null>(null);

/** Plays once per app launch. Later account changes use a lightweight wait. */
export function LaunchGate({
  children,
  destinationReady = true,
  splashReady = true,
  fallback = null,
}: {
  children: ReactNode;
  destinationReady?: boolean;
  splashReady?: boolean;
  fallback?: ReactNode;
}) {
  const { user, loading } = useAuth();
  const track = useTrackMobileEvent();
  const launchReported = useRef(false);
  const colors = useThemeColors();
  const accountKey = user?.id ?? "guest";
  const [preparedAccount, setPreparedAccount] = useState<string | null>(null);
  const [openedAccount, setOpenedAccount] = useState<string | null>(null);
  const [launchFinished, setLaunchFinished] = useState(false);
  const prepare = useCallback((ready: boolean) => {
    const nextPrepared = ready ? accountKey : null;
    setPreparedAccount((previous) => (previous === nextPrepared ? previous : nextPrepared));
    if (ready && launchFinished) {
      setOpenedAccount((previous) => (previous === accountKey ? previous : accountKey));
    }
  }, [accountKey, launchFinished]);
  useEffect(() => {
    if (!loading && !user) {
      setPreparedAccount((prev) => (prev === "guest" ? prev : null));
      setOpenedAccount((prev) => (prev === "guest" ? prev : null));
    }
  }, [user, loading]);

  // Auth can resolve after the splash animation; reopen the current account without replaying splash.
  useEffect(() => {
    if (!launchFinished || loading) return;
    if (openedAccount === accountKey) return;
    if (preparedAccount === accountKey) setOpenedAccount(accountKey);
  }, [launchFinished, loading, accountKey, openedAccount, preparedAccount]);

  const ready = !loading && destinationReady && preparedAccount === accountKey;
  const opened = launchFinished && openedAccount === accountKey;
  useEffect(() => {
    if (!loading) markLaunch("auth-ready");
  }, [loading]);
  useEffect(() => {
    if (!opened || launchReported.current) return;
    launchReported.current = true;
    const marks = finishLaunchTiming();
    if (!marks) return;
    track("app_launch_completed", {
      ...buildAppLaunchCompletedProps(marks),
      platform: Platform.OS === "ios" ? "ios" : "android",
    });
  }, [opened, track]);
  const launch = useMemo(() => ({ opened, destinationReady, prepare }), [opened, destinationReady, prepare]);
  return <BootOpenedContext.Provider value={opened}>
    <LaunchReadyContext.Provider value={launch}>
      <View style={{ flex: 1 }}>
        {children}
        {!splashReady ? <View style={StyleSheet.absoluteFill}>{fallback}</View> :
          !launchFinished ? <SplitRevealSplash ready={ready} onComplete={() => {
            setOpenedAccount(accountKey);
            setLaunchFinished(true);
          }} /> :
          !opened && destinationReady ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.paper, alignItems: "center", justifyContent: "center" }]}>
              <ActivityIndicator accessibilityLabel="Loading your account" color={colors.ink} />
            </View>
          ) : null}
      </View>
    </LaunchReadyContext.Provider>
  </BootOpenedContext.Provider>;
}
