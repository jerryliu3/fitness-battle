"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { useBootOpened } from "@/shell/boot-readiness";
import {
  nonRaceWeekBreakdownTarget, roundReveal, settledWeekBreakdownTarget, stripWebProductPrefix,
  type CompeteState, type CompetitionReplay, type PeriodResult,
} from "@fitness-battle/shared";
import { WeekRecap } from "./week-recap";

const DISMISSED_BREAKDOWN_KEY = "overtaek:dismissed_week_breakdown";

export function WeekReveal({
  state,
  ready,
  preview = false,
  onDismiss,
}: {
  state: CompeteState;
  ready: boolean;
  preview?: boolean;
  onDismiss: (revealIds: string[]) => void;
}) {
  const { user, offlineMode } = useAuth();
  const bootOpened = useBootOpened();
  const { dispatch, debugActive, lastDebugEvent, resetDebugState } = useCompete();
  const [dismissedResult, setDismissedResult] = useState<string | null>(null);
  const breakdownKey = `${DISMISSED_BREAKDOWN_KEY}:${user?.id ?? "guest"}`;
  const [dismissedBreakdown, setDismissedBreakdown] = useState<string | null>(() => {
    try { return typeof window !== "undefined" ? window.localStorage.getItem(breakdownKey) : null; }
    catch { return null; }
  });
  const path = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const openingDebug = debugActive && lastDebugEvent?.id === "week-closing";
  const debugNonce = openingDebug ? lastDebugEvent?.nonce : null;
  const onArena = stripWebProductPrefix(path) === "/arena";
  const replay = onArena && searchParams.get("results") === "latest" && !preview;
  const breakdownRequested = onArena && !replay && searchParams.get("breakdown") === "latest" && !preview;
  const live = Boolean(user) && !offlineMode && !debugActive && !preview;
  const loadReplay = useCallback(async (result: PeriodResult): Promise<CompetitionReplay | null> => {
    if (!live) return null;
    const query = new URLSearchParams({
      sport: result.sport,
      track: result.track,
      start: result.periodStart,
      end: result.periodEnd,
    });
    const response = await fetch(`/api/compete/replay?${query}`, { cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json()) as CompetitionReplay;
  }, [live]);
  useEffect(() => { setDismissedResult(null); }, [replay, breakdownRequested, user?.id, debugNonce]);

  const reveal = roundReveal(
    (replay || openingDebug)
      ? {
          ...state,
          periodResults: state.periodResults.map((row) => ({
            ...row,
            acknowledgedAt: null,
          })),
        }
      : state,
    !preview && !replay && !openingDebug,
  );
  const autoBreakdown = !preview && !replay && !openingDebug ? nonRaceWeekBreakdownTarget(state, debugActive || offlineMode ? undefined : user?.createdAt ?? "") : null;
  const manualBreakdown = breakdownRequested ? settledWeekBreakdownTarget(state) : null;
  const breakdownTarget = manualBreakdown ?? (autoBreakdown && autoBreakdown.periodStart !== dismissedBreakdown ? autoBreakdown : null);

  if (!ready || !bootOpened) return null;
  if (!breakdownRequested && reveal && reveal.key !== dismissedResult) {
    return (
      <WeekRecap
        key={`${user?.id ?? "guest"}:${reveal.key}:${openingDebug ? lastDebugEvent?.nonce : "saved"}`}
        state={state}
        social={live}
        dispatch={dispatch}
        results={reveal.results}
        loadReplay={loadReplay}
        onDismiss={() => {
          setDismissedResult(reveal.key);
          onDismiss(reveal.ids);
          if (debugActive) resetDebugState?.();
          if (replay) router.replace("/arena");
        }}
      />
    );
  }
  if (!breakdownTarget) return null;
  return (
    <WeekRecap
      key={`${user?.id ?? "guest"}:breakdown:${breakdownTarget.periodStart}`}
      state={state}
      social={false}
      dispatch={dispatch}
      results={[]}
      nonRaceWeek={breakdownTarget}
      onDismiss={() => {
        setDismissedBreakdown(breakdownTarget.periodStart);
        try { window.localStorage.setItem(breakdownKey, breakdownTarget.periodStart); }
        catch { /* Dismissal is still held for this session. */ }
        if (breakdownRequested) router.replace("/arena");
      }}
    />
  );
}
