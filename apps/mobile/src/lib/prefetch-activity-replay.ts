import { requestApi } from "./api";
import { mobileEnv } from "./env";
import type { Activity } from "@fitness-battle/shared";

/** Share the authenticated request between the row press and replay mount. */
export function readActivityReplay(activityId: string, accessToken: string) {
  return requestApi<{ routeReplay?: unknown; detailedPolyline?: string }>(
    mobileEnv.apiUrl,
    accessToken,
    `/api/fitness/replay?activityId=${encodeURIComponent(activityId)}`,
    { cacheMs: 5_000 },
  );
}

export function prefetchActivityReplay(
  activity: Activity | undefined,
  accessToken: string | null | undefined,
): void {
  if (!activity || activity.routeReplay?.length || !accessToken) return;
  void readActivityReplay(activity.id, accessToken).catch(() => {
    // A failed prefetch can be retried when replay opens.
  });
}
