import { buildAppLaunchCompletedProps } from "@fitness-battle/shared";
import {
  armLaunchTelemetryFlush,
  disarmLaunchTelemetryFlush,
  finishLaunchTiming,
  markLaunch,
  sealLaunchTiming,
} from "../lib/launch-timing";
import { useTrackMobileEvent } from "../lib/analytics";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useAuth } from "../lib/auth";
import { BootOpenedContext } from "./boot-readiness";
import { SplitRevealSplash } from "./split-reveal-splash";

export const MAX_SPLASH_MS = 2500;
/** Wait for SessionNavigation async route resolve before sealing launch telemetry. */
const LAUNCH_TELEMETRY_FLUSH_MS = 800;

/** Launch shell: one `opened` flag per process; never blocks on compete or screen boot hooks. */
export function LaunchGate({
  children,
  fontsReady,
  splashReady = true,
  fallback = null,
}: {
  children: ReactNode;
  fontsReady: boolean;
  splashReady?: boolean;
  fallback?: ReactNode;
}) {
  const { loading: authLoading } = useAuth();
  const track = useTrackMobileEvent();
  const launchReported = useRef(false);
  const ceilingForced = useRef(false);
  const strikeDone = useRef(false);
  const [splashAnimDone, setSplashAnimDone] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      ceilingForced.current = true;
      markLaunch("splash-ceiling");
      setSplashAnimDone(true);
    }, MAX_SPLASH_MS);
    return () => clearTimeout(timer);
  }, []);

  const handleSplashComplete = () => {
    strikeDone.current = true;
    setSplashAnimDone(true);
  };

  useEffect(() => {
    if (opened) return;
    if (fontsReady && !authLoading && splashAnimDone) {
      markLaunch(ceilingForced.current && !strikeDone.current ? "shell-exit-timeout" : "shell-exit-normal");
      markLaunch("cover-opened");
      setOpened(true);
    }
  }, [opened, fontsReady, authLoading, splashAnimDone]);

  useEffect(() => {
    if (!authLoading) markLaunch("auth-ready");
  }, [authLoading]);

  useEffect(() => {
    if (!opened || launchReported.current) return;
    let cancelled = false;
    const report = () => {
      if (cancelled || launchReported.current) return;
      launchReported.current = true;
      disarmLaunchTelemetryFlush();
      const timing = finishLaunchTiming();
      if (!timing) return;
      track("app_launch_completed", {
        ...buildAppLaunchCompletedProps(timing.marks, {
          route_policy_target: timing.route_policy_target,
        }),
        platform: Platform.OS === "ios" ? "ios" : "android",
      });
      sealLaunchTiming();
    };
    armLaunchTelemetryFlush(report);
    const timer = setTimeout(report, LAUNCH_TELEMETRY_FLUSH_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      disarmLaunchTelemetryFlush();
    };
  }, [opened, track]);

  const showFontFallback = !splashReady;
  const showSplash = splashReady && !opened;
  const fadeSplash = fontsReady && !authLoading;

  return (
    <BootOpenedContext.Provider value={opened}>
      <View style={{ flex: 1 }}>
        <View
          style={{ flex: 1 }}
          pointerEvents={opened ? "auto" : "none"}
          accessibilityElementsHidden={!opened}
          importantForAccessibility={opened ? "auto" : "no-hide-descendants"}
        >
          {children}
        </View>
        {showFontFallback ? <View style={StyleSheet.absoluteFill}>{fallback}</View> : null}
        {showSplash ? (
          <View
            style={StyleSheet.absoluteFill}
            pointerEvents="auto"
            onStartShouldSetResponder={() => true}
            accessibilityViewIsModal
          >
            <SplitRevealSplash
              fadeOut={fadeSplash}
              onComplete={handleSplashComplete}
            />
          </View>
        ) : null}
      </View>
    </BootOpenedContext.Provider>
  );
}