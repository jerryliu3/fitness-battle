import { activityFromSample } from "../fitness/samples";
import { sameWorkout } from "../compete/ledger";
import type { Activity } from "../compete/sports";
import type { CategorySlug, FitnessProviderId } from "../types";

const SPORTS = new Set<CategorySlug>(["running", "cycling", "walking", "strength"]);

/** Payload shape for deciding whether a sync should ping the athlete. */
export interface SyncedActivityNotifyInput {
  provider: string;
  externalId: string;
  sport: string;
  startedAt: string;
  journalOnly?: boolean;
  distanceM: number;
  movingSec: number;
}

function toActivity(input: SyncedActivityNotifyInput): Activity | null {
  if (input.journalOnly) return null;
  if (!SPORTS.has(input.sport as CategorySlug)) return null;
  return activityFromSample({
    id: `${input.provider}-${input.externalId}`,
    provider: input.provider as FitnessProviderId,
    externalId: input.externalId,
    categorySlug: input.sport as CategorySlug,
    startedAt: input.startedAt,
    metricValue: input.sport === "strength" ? input.movingSec : input.distanceM,
    movingSec: input.movingSec,
    rawName: input.sport,
  });
}

/** Buckets a workout for notification dedupe; aligned with `sameWorkout` start tolerance. */
export function workoutSessionKey(activity: Activity): string {
  const startMs = Date.parse(activity.startedAt);
  const startBucket = Math.floor(startMs / 120_000);
  if (activity.sport === "strength" || activity.sport === "walking") {
    const minBucket = Math.round(activity.movingSec / 60);
    return `${activity.sport}:${startBucket}:${minBucket}`;
  }
  const distBucket = Math.round(activity.distanceM / 200);
  return `${activity.sport}:${startBucket}:${distBucket}`;
}

export function activitySyncedNotificationDedupeKey(
  userId: string,
  items: readonly SyncedActivityNotifyInput[],
): string | null {
  const activities = items
    .map((item) => toActivity(item))
    .filter((item): item is Activity => item != null);
  if (activities.length === 0) return null;
  if (activities.length === 1) {
    return `activity_synced:${userId}:workout:${workoutSessionKey(activities[0]!)}`;
  }
  const sessionKeys = [...new Set(activities.map((a) => workoutSessionKey(a)))].sort();
  return `activity_synced:${userId}:workouts:${sessionKeys.join("|")}`;
}

/**
 * Drop synced rows that duplicate an activity already on the board or another
 * incoming row in the same persist batch (cross-provider twins).
 */
export function filterActivitiesForSyncNotification(
  incoming: readonly SyncedActivityNotifyInput[],
  existingBoard: readonly Activity[],
): SyncedActivityNotifyInput[] {
  const kept: SyncedActivityNotifyInput[] = [];
  for (const item of incoming) {
    if (item.journalOnly) continue;
    const activity = toActivity(item);
    if (!activity) continue;
    const duplicatesBoard = existingBoard.some((row) => sameWorkout(row, activity));
    if (duplicatesBoard) continue;
    const duplicatesIncoming = kept.some((other) => {
      const otherActivity = toActivity(other);
      return otherActivity != null && sameWorkout(otherActivity, activity);
    });
    if (duplicatesIncoming) continue;
    kept.push(item);
  }
  return kept;
}