import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useGlobalSearchParams } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  nonRaceWeekBreakdownTarget, roundReveal, settledWeekBreakdownTarget,
  type Action, type CompeteState, type CompetitionReplay, type PeriodResult,
} from "@fitness-battle/shared";
import { requestApi } from "../lib/api";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { mobileEnv } from "../lib/env";
import { useBootLoading } from "../ui/boot-readiness";
import { useImmersiveExperienceHold } from "../ui/immersive-experience";
import { WeekRecap } from "./week-recap";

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

  const canLoadReplay = Boolean(user) && !offlineMode && !debugActive;
  const loadReplay = useCallback(async (result: PeriodResult): Promise<CompetitionReplay | null> => {
    if (!canLoadReplay) return null;
    const query = `sport=${result.sport}&track=${result.track}&start=${encodeURIComponent(result.periodStart)}&end=${encodeURIComponent(result.periodEnd)}`;
    return requestApi<CompetitionReplay>(mobileEnv.apiUrl, accessToken, `/api/compete/replay?${query}`);
  }, [canLoadReplay, accessToken]);

  const reveal = roundReveal(
    replay
      ? {
          ...state,
          periodResults: state.periodResults.map((row) => ({
            ...row,
            acknowledgedAt: null,
          })),
        }
      : state,
    !replay,
  );
  const autoBreakdown = !replay && dismissedBreakdown !== undefined ? nonRaceWeekBreakdownTarget(state, debugActive || offlineMode ? undefined : user?.createdAt ?? "") : null;
  const manualBreakdown = breakdownRequested ? settledWeekBreakdownTarget(state) : null;
  const breakdownTarget = manualBreakdown ?? (autoBreakdown && autoBreakdown.periodStart !== dismissedBreakdown ? autoBreakdown : null);

  useBootLoading(dismissedBreakdown === undefined, "weekly-recap-dismissal");
  const recapVisible =
    ready &&
    ((!breakdownRequested && Boolean(reveal && reveal.key !== dismissedResult)) ||
      Boolean(breakdownTarget));
  useImmersiveExperienceHold(recapVisible);
  if (!ready) return null;
  if (!breakdownRequested && reveal && reveal.key !== dismissedResult) {
    return (
      <WeekRecap
        key={`${user?.id ?? "guest"}:${reveal.key}`}
        state={state}
        results={reveal.results}
        debug={debugActive}
        dispatch={dispatch}
        hiddenIds={hiddenIds}
        loadReplay={canLoadReplay ? loadReplay : undefined}
        onClose={() => {
          setDismissedResult(reveal.key);
          dispatch({ type: "acknowledge-reveal", revealIds: reveal.ids });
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
      results={[]}
      nonRaceWeek={breakdownTarget}
      debug={debugActive}
      dispatch={dispatch}
      hiddenIds={hiddenIds}
      onClose={() => {
        setDismissedBreakdown(breakdownTarget.periodStart);
        void AsyncStorage.setItem(breakdownKey, breakdownTarget.periodStart).catch(() => {});
        if (breakdownRequested) router.replace("/arena");
      }}
    />
  );
}
