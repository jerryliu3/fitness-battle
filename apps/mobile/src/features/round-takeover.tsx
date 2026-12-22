import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useGlobalSearchParams } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isPeriodResultPending, latestClubRecap, nonRaceWeekBreakdownTarget, settledWeekBreakdownTarget,
  type Action, type CompeteState, type CompetitionReplaySelection,
} from "@fitness-battle/shared";
import { fetchCompetitionReplay } from "../lib/competition-replay-api";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { useBootLoading } from "../ui/boot-readiness";
import { useImmersiveExperienceHold } from "../ui/immersive-experience";
import { WeekRecap } from "./week-recap";
import { latestSleepEdition, previousPostWindow } from "./overtaek-post-data";

const DISMISSED_BREAKDOWN_KEY = "@overtaek/dismissed_week_breakdown";

export function RoundTakeover({
  state,
  ready,
  dispatch,
}: {
  state: CompeteState;
  ready: boolean;
  dispatch: (action: Action) => void;
}) {
  const { user, accessToken, offlineMode } = useAuth();
  const { debugActive, resetDebugState } = useCompeteStore();
  const { blocks } = useAthleteBlocks();
  const hiddenIds = useMemo(() => blocks.map((block) => block.id), [blocks]);
  const [dismissedResult, setDismissedResult] = useState<string | null>(null);
  const [dismissedBreakdown, setDismissedBreakdown] = useState<string | null>();
  const breakdownKey = `${DISMISSED_BREAKDOWN_KEY}:${user?.id ?? "guest"}`;
  const path = usePathname();
  const router = useRouter();
  const params = useGlobalSearchParams();
  const onArena = path === "/arena";
  const replay = onArena && params.results === "latest";
  const breakdownRequested = onArena && !replay && params.breakdown === "latest";

  useEffect(() => { setDismissedResult(null); }, [replay, breakdownRequested, user?.id]);
  useEffect(() => {
    let active = true;
    setDismissedBreakdown(undefined);
    void AsyncStorage.getItem(breakdownKey).catch(() => null).then((value) => {
      if (active) setDismissedBreakdown(value);
    });
    return () => { active = false; };
  }, [breakdownKey]);

  const canLoadReplay = Boolean(user && accessToken) && !offlineMode && !debugActive;
  const loadReplay = useCallback((selection: CompetitionReplaySelection) =>
    fetchCompetitionReplay(accessToken, selection, 60_000), [accessToken]);

  const latest = replay ? latestClubRecap(state) : undefined;
  const quietEdition = previousPostWindow(state);
  const latestWeek = latest?.periodEnd ?? quietEdition.periodEnd;
  const results = state.periodResults.filter(row => Date.parse(row.periodEnd) === Date.parse(latestWeek));
  const pendingIds = results.filter(isPeriodResultPending).map(row => row.id);
  const receipt = replay ? latest?.periodEnd : pendingIds.length ? JSON.stringify(pendingIds.sort()) : null;
  const showResults = !breakdownRequested && Boolean(receipt && receipt !== dismissedResult);
  const sleepEdition = latestSleepEdition(state);
  const manualBreakdown = breakdownRequested ? settledWeekBreakdownTarget(state) ?? quietEdition : null;
  const autoBreakdown = !replay && dismissedBreakdown !== undefined
    ? nonRaceWeekBreakdownTarget(state, debugActive || offlineMode ? undefined : user?.createdAt ?? "")
      ?? (sleepEdition && results.length === 0 ? quietEdition : null)
    : null;
  const breakdownTarget = manualBreakdown ?? (autoBreakdown && autoBreakdown.periodStart !== dismissedBreakdown ? autoBreakdown : null);

  useBootLoading(dismissedBreakdown === undefined, "weekly-recap-dismissal");
  const recapVisible = ready && (showResults || Boolean(breakdownTarget));
  useImmersiveExperienceHold(recapVisible);
  if (!recapVisible) return null;

  return (
    <WeekRecap
      key={`${user?.id ?? "guest"}:${showResults ? latestWeek : breakdownTarget!.periodEnd}`}
      state={state}
      results={showResults ? results : []}
      nonRaceWeek={showResults ? null : breakdownTarget}
      debug={debugActive}
      hiddenIds={hiddenIds}
      loadReplay={canLoadReplay ? loadReplay : undefined}
      onClose={() => {
        if (debugActive) {
          resetDebugState?.();
        } else if (showResults) {
          setDismissedResult(receipt ?? null);
          if (pendingIds.length) dispatch({ type: "acknowledge-reveal", revealIds: pendingIds });
        } else if (breakdownTarget) {
          setDismissedBreakdown(breakdownTarget.periodStart);
          void AsyncStorage.setItem(breakdownKey, breakdownTarget.periodStart).catch(() => {});
        }
        if (replay || breakdownRequested) router.replace("/arena");
      }}
    />
  );
}
