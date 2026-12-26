import {
  HOME_RHYTHM_CATCHUP_MS,
  HOME_RHYTHM_SYNC_UI_DELAY_MS,
  accountTimeZone,
  homeRhythmCatchupEase,
  homeRhythmSyncAnchorMinute,
  shouldShowHomeRhythmSyncGap,
  type CompeteState,
} from "@fitness-battle/shared";
import { useEffect, useLayoutEffect, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "../../lib/auth";
import { useCompeteStore } from "../../lib/compete-store";
import { useReducedMotion } from "../../ui/use-reduced-motion";

export interface LivingDialSync {
  anchorMinute: number;
  targetMinute: number;
  displayMinute: number;
  showAuroraSweep: boolean;
  showSyncFailedGap: boolean;
  showSpinner: boolean;
  syncFailed: boolean;
}

export function useHomeRhythmSync(state: CompeteState, now: Date, nowMinute: number): LivingDialSync | null {
  const reduced = useReducedMotion();
  const { offlineMode } = useAuth();
  const { dialAnchorAt, commitDialAnchor, homeBackgroundSyncing, loadStatus } = useCompeteStore();
  const tz = accountTimeZone(state);
  const anchorMinute = homeRhythmSyncAnchorMinute(dialAnchorAt, now.getTime(), tz);
  const syncing = homeBackgroundSyncing && !offlineMode;
  const [showChrome, setShowChrome] = useState(false);
  const [catchup, setCatchup] = useState(0);
  const gapEligible = anchorMinute != null && shouldShowHomeRhythmSyncGap(anchorMinute, nowMinute);

  useEffect(() => {
    if (!syncing) {
      setShowChrome(false);
      return;
    }
    const timer = setTimeout(() => setShowChrome(true), HOME_RHYTHM_SYNC_UI_DELAY_MS);
    return () => clearTimeout(timer);
  }, [syncing]);

  useEffect(() => {
    if (!syncing && anchorMinute != null && !shouldShowHomeRhythmSyncGap(anchorMinute, nowMinute)) {
      commitDialAnchor();
    }
  }, [syncing, anchorMinute, nowMinute, commitDialAnchor]);

  useLayoutEffect(() => {
    setCatchup(0);
    if (syncing || !gapEligible) return;
    if (reduced) {
      commitDialAnchor();
      return;
    }

    const start = performance.now();
    let frame = 0;
    const tick = () => {
      const progress = Math.min(1, (performance.now() - start) / HOME_RHYTHM_CATCHUP_MS);
      setCatchup(homeRhythmCatchupEase(progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else commitDialAnchor();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [syncing, gapEligible, anchorMinute, reduced, commitDialAnchor]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", next => {
      if (next === "background") commitDialAnchor();
    });
    return () => subscription.remove();
  }, [commitDialAnchor]);

  if (anchorMinute == null) return null;

  const targetMinute = nowMinute;
  const gapVisible = showChrome && syncing && gapEligible;
  const syncFailed = loadStatus === "failed" && !syncing && gapEligible;
  const displayMinute =
    gapEligible && (syncing || !reduced)
      ? anchorMinute + (targetMinute - anchorMinute) * (syncing ? 0 : catchup)
      : targetMinute;

  return {
    anchorMinute,
    targetMinute,
    displayMinute,
    showAuroraSweep: gapVisible,
    showSyncFailedGap: syncFailed,
    showSpinner: syncing,
    syncFailed,
  };
}
