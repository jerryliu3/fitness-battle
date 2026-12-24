import {
  HOME_RHYTHM_CATCHUP_MS,
  HOME_RHYTHM_SYNC_UI_DELAY_MS,
  accountTimeZone,
  homeRhythmCatchupEase,
  homeRhythmSyncAnchorMinute,
  shouldShowHomeRhythmSyncGap,
  type CompeteState,
} from "@fitness-battle/shared";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
  catchupActive: boolean;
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
  const [catchupActive, setCatchupActive] = useState(false);
  const catchupFrame = useRef(0);
  const catchupStarted = useRef(false);

  const runCatchup = useCallback(() => {
    if (catchupStarted.current || anchorMinute == null) return;
    catchupStarted.current = true;
    if (reduced) {
      setCatchup(1);
      setCatchupActive(false);
      commitDialAnchor();
      return;
    }
    setCatchupActive(true);
    setCatchup(0);
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / HOME_RHYTHM_CATCHUP_MS);
      setCatchup(homeRhythmCatchupEase(t));
      if (t < 1) catchupFrame.current = requestAnimationFrame(tick);
      else {
        setCatchupActive(false);
        commitDialAnchor();
      }
    };
    catchupFrame.current = requestAnimationFrame(tick);
  }, [anchorMinute, reduced, commitDialAnchor]);

  useEffect(
    () => () => {
      if (catchupFrame.current) cancelAnimationFrame(catchupFrame.current);
    },
    [],
  );

  useEffect(() => {
    catchupStarted.current = false;
    setCatchup(0);
    setCatchupActive(false);
  }, [dialAnchorAt]);

  useEffect(() => {
    if (!syncing) {
      setShowChrome(false);
      return;
    }
    const timer = setTimeout(() => setShowChrome(true), HOME_RHYTHM_SYNC_UI_DELAY_MS);
    return () => clearTimeout(timer);
  }, [syncing]);

  useEffect(() => {
    if (anchorMinute == null) return;
    const gapEligible = shouldShowHomeRhythmSyncGap(anchorMinute, nowMinute);
    if (!gapEligible) {
      if (!syncing) commitDialAnchor();
      return;
    }
    if (syncing) {
      catchupStarted.current = false;
      setCatchupActive(false);
      setCatchup(0);
    }
  }, [syncing, anchorMinute, nowMinute, commitDialAnchor]);

  useLayoutEffect(() => {
    if (anchorMinute == null || syncing) return;
    if (!shouldShowHomeRhythmSyncGap(anchorMinute, nowMinute)) return;
    runCatchup();
  }, [syncing, anchorMinute, nowMinute, runCatchup]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", next => {
      if (next === "background") commitDialAnchor();
    });
    return () => subscription.remove();
  }, [commitDialAnchor]);

  if (anchorMinute == null) return null;

  const targetMinute = nowMinute;
  const gapEligible = shouldShowHomeRhythmSyncGap(anchorMinute, targetMinute);
  const gapVisible = showChrome && syncing && gapEligible;
  const syncFailed = loadStatus === "failed" && !syncing && gapEligible;
  const inCatchup = catchupActive || (catchup > 0 && catchup < 1);
  const pendingCatchup =
    gapEligible && !syncing && !inCatchup && !catchupStarted.current;

  const displayMinute =
    inCatchup
      ? anchorMinute + (targetMinute - anchorMinute) * catchup
      : syncing || pendingCatchup
        ? Math.min(targetMinute, anchorMinute)
        : targetMinute;

  return {
    anchorMinute,
    targetMinute,
    displayMinute,
    showAuroraSweep: gapVisible,
    showSyncFailedGap: syncFailed,
    showSpinner: syncing,
    catchupActive: inCatchup,
    syncFailed,
  };
}