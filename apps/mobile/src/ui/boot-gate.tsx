import { markLaunch } from "../lib/launch-timing";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { isCompeteDataReady } from "@fitness-battle/shared/boot";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { View, StyleSheet } from "react-native";
import { BootLoadingContext, BootOpenedContext, useBootRequests } from "./boot-readiness";
import { BootSplash } from "./boot-splash";
import { LaunchReadyContext } from "./launch-gate";

let bootAnimationCompleted = false;

/** Let the launch cover exit once the current account's destination is laid out. */
export function BootGate({ children }: { children: ReactNode }) {
  const launch = useContext(LaunchReadyContext);
  const { user, loading: authLoading } = useAuth();
  const { state, loadStatus, accountKey } = useCompeteStore();
  const { ready: privacyReady, error: privacyError } = useAthleteBlocks();
  const [animationDone, setLocalAnimationDone] = useState(bootAnimationCompleted);
  const competeReady = user
    ? isCompeteDataReady(loadStatus, state)
    : loadStatus !== "loading";
  const dataReady = !authLoading && (privacyReady || Boolean(privacyError)) && competeReady;
  const [opened, setOpened] = useState(false);
  const [laidOut, setLaidOut] = useState(false);
  const { pending, report } = useBootRequests();
  const prepare = launch?.prepare;
  const destinationReady = launch?.destinationReady ?? true;
  const accountMatched = !user || accountKey === user.id;
  const canPrepare = dataReady && laidOut && !pending && destinationReady &&
    (launch ? accountMatched : animationDone);
  const lastPrepared = useRef<boolean | null>(null);
  useEffect(() => {
    if (opened || launch?.opened) return;
    if (!canPrepare) {
      if (lastPrepared.current !== false) {
        lastPrepared.current = false;
        prepare?.(false);
      }
      return;
    }
    markLaunch("gate-first-ready");
    if (prepare) {
      // Native launch already waits for layout and screen requests beneath the cover.
      markLaunch("destination-prepared");
      lastPrepared.current = true;
      prepare(true);
      return;
    }
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setOpened(true));
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [opened, launch?.opened, canPrepare, prepare]);
  const contentOpened = launch ? launch.opened || !destinationReady : opened;
  // Safety net if the splash animation callback never fires (still requires dataReady).
  useEffect(() => {
    if (launch) return;
    const timer = setTimeout(() => {
      if (!bootAnimationCompleted) {
        bootAnimationCompleted = true;
        setLocalAnimationDone(true);
      }
    }, 10_000);
    return () => clearTimeout(timer);
  }, [launch]);
  return <BootLoadingContext.Provider value={report}>
    <BootOpenedContext.Provider value={launch?.opened ?? opened}>
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1 }} onLayout={() => setLaidOut(true)}
          pointerEvents={contentOpened ? "auto" : "none"}
          accessibilityElementsHidden={!contentOpened}
          importantForAccessibility={contentOpened ? "auto" : "no-hide-descendants"}>
          {children}
        </View>
        {!opened && !launch && <View style={StyleSheet.absoluteFill}>
          <BootSplash
            waiting={animationDone}
            onAnimationComplete={() => { bootAnimationCompleted = true; setLocalAnimationDone(true); }}
          />
        </View>}
      </View>
    </BootOpenedContext.Provider>
  </BootLoadingContext.Provider>;
}
