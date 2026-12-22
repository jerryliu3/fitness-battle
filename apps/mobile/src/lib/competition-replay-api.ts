import type { CompetitionReplay, CompetitionReplaySelection } from "@fitness-battle/shared";
import { requestApi } from "./api";
import { mobileEnv } from "./env";

export function fetchCompetitionReplay(token: string | null, selection: CompetitionReplaySelection, cacheMs?: number) {
  const query = new URLSearchParams({
    sport: selection.sport,
    track: selection.track,
    start: selection.periodStart,
    end: selection.periodEnd,
  });
  const closed = Date.parse(selection.periodEnd) <= Date.now();
  return requestApi<CompetitionReplay>(mobileEnv.apiUrl, token, `/api/compete/replay?${query}`, closed ? { cacheMs } : undefined);
}
