import {
  HOME_RHYTHM_CATCHUP_MS,
  HOME_RHYTHM_SYNC_UI_DELAY_MS,
  accountTimeZone,
  homeRhythmCatchupEase,
  homeRhythmSyncAnchorMinute,
  shouldShowHomeRhythmSyncGap,
  type CompeteState,
} from "@fitness-battle/shared";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../lib/auth";
import { useCompeteStore } from "../../lib/compete-store";
import { useReducedMotion } from "../../ui/use-reduced-motion";

export interface LivingDialSync {
  anchorMinute: number;
  targetMinute: number;
  displayMinute: number;
  showGap: boolean;
  showSpinner: boolean;
  catchupActive: boolean;
  syncFailed: boolean;
}

export function useHomeRhythmSync(state: CompeteState, now: Date, nowMinute: number): LivingDialSync | null {
  const reduced = useReducedMotion();
  const { offlineMode } = useAuth();
  const { lastSyncedAt, homeBackgroundSyncing, loadStatus } = useCompeteStore();
  const tz = accountTimeZone(state);
  const anchorMinute = homeRhythmSyncAnchorMinute(lastSyncedAt, now.getTime(), tz);
  const syncing = homeBackgroundSyncing && !offlineMode;
  const [showChrome, setShowChrome] = useState(false);
  const [catchup, setCatchup] = useState(0);
  const [catchupActive, setCatchupActive] = useState(false);
  const wasSyncing = useRef(false);

  useEffect(() => {
    if (!syncing) {
      setShowChrome(false);
      return;
    }
    const timer = setTimeout(() => setShowChrome(true), HOME_RHYTHM_SYNC_UI_DELAY_MS);
    return () => clearTimeout(timer);
  }, [syncing]);

  useEffect(() => {
    if (syncing) {
      wasSyncing.current = true;
      setCatchupActive(false);
      setCatchup(0);
      return;
    }
    if (!wasSyncing.current || anchorMinute == null) return;
    wasSyncing.current = false;
    if (reduced) {
      setCatchup(1);
      setCatchupActive(false);
      return;
    }
    setCatchupActive(true);
    setCatchup(0);
    const start = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / HOME_RHYTHM_CATCHUP_MS);
      setCatchup(homeRhythmCatchupEase(t));
      if (t < 1) frame = requestAnimationFrame(tick);
      else setCatchupActive(false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [syncing, anchorMinute, reduced]);

  if (anchorMinute == null) return null;

  const targetMinute = nowMinute;
  const gapEligible = shouldShowHomeRhythmSyncGap(anchorMinute, targetMinute);
  const gapVisible = showChrome && syncing && gapEligible;
  const syncFailed = loadStatus === "failed" && !syncing && gapEligible;

  const displayMinute =
    catchupActive || (catchup > 0 && catchup < 1)
      ? anchorMinute + (targetMinute - anchorMinute) * catchup
      : syncing
        ? Math.min(targetMinute, anchorMinute)
        : targetMinute;

  return {
    anchorMinute,
    targetMinute,
    displayMinute,
    showGap: gapVisible || syncFailed,
    showSpinner: gapVisible,
    catchupActive,
    syncFailed,
  };
}