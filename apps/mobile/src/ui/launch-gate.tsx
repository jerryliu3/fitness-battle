import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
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
  const colors = useThemeColors();
  const account = user?.id ?? null;
  const [preparedAccount, setPreparedAccount] = useState<string | null>(null);
  const [openedAccount, setOpenedAccount] = useState<string | null>(null);
  const [launchFinished, setLaunchFinished] = useState(false);
  const prepare = useCallback((ready: boolean) => {
    setPreparedAccount(ready ? account : null);
    if (ready && launchFinished) setOpenedAccount(account);
  }, [account, launchFinished]);
  useEffect(() => {
    if (!loading && !account) {
      setPreparedAccount(null);
      setOpenedAccount(null);
    }
  }, [account, loading]);

  const ready = !loading && destinationReady && (!account || preparedAccount === account);
  const opened = launchFinished && (!account || openedAccount === account);
  const launch = useMemo(() => ({ opened, destinationReady, prepare }), [opened, destinationReady, prepare]);
  return <BootOpenedContext.Provider value={opened}>
    <LaunchReadyContext.Provider value={launch}>
      <View style={{ flex: 1 }}>
        {children}
        {!splashReady ? <View style={StyleSheet.absoluteFill}>{fallback}</View> :
          !launchFinished ? <SplitRevealSplash ready={ready} onComplete={() => {
            setOpenedAccount(account);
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
