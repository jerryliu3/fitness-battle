import { describe, expect, it } from "vitest";
import { sameWorkout } from "../compete/ledger";
import type { Activity } from "../compete/sports";
import { activityFromSample } from "../fitness/samples";
import {
  activitySyncedNotificationDedupeKey,
  filterActivitiesForSyncNotification,
  workoutSessionKey,
  type SyncedActivityNotifyInput,
} from "./activity-sync-dedupe";

const base: SyncedActivityNotifyInput = {
  provider: "garmin",
  externalId: "123",
  sport: "cycling",
  startedAt: "2026-11-28T17:00:00.000Z",
  distanceM: 25_000,
  movingSec: 3_600,
};

function boardRide(provider: string, externalId: string): Activity {
  return {
    id: `${provider}-${externalId}`,
    sport: "cycling",
    startedAt: "2026-11-28T17:00:00.000Z",
    distanceM: 25_000,
    movingSec: 3_600,
    verified: true,
    source: provider as Activity["source"],
    provenance: "recorded",
    disposition: "counted",
    avgHr: null,
  };
}

describe("filterActivitiesForSyncNotification", () => {
  it("drops a provider twin already on the board", () => {
    const filtered = filterActivitiesForSyncNotification(
      [base],
      [boardRide("strava", "99")],
    );
    expect(filtered).toEqual([]);
  });

  it("keeps unrelated new workouts and collapses cross-provider twins in one batch", () => {
    const stravaTwin: SyncedActivityNotifyInput = {
      ...base,
      provider: "strava",
      externalId: "456",
      startedAt: "2026-11-28T17:00:10.000Z",
    };
    const otherRide: SyncedActivityNotifyInput = {
      ...base,
      externalId: "789",
      startedAt: "2026-11-28T20:00:00.000Z",
      distanceM: 10_000,
    };
    const filtered = filterActivitiesForSyncNotification(
      [base, stravaTwin, otherRide],
      [],
    );
    expect(filtered).toHaveLength(2);
    expect(filtered.some((row) => row.externalId === "123")).toBe(true);
    expect(filtered.some((row) => row.externalId === "789")).toBe(true);
    const keptActs = filtered.map((row) =>
      activityFromSample({
        id: `${row.provider}-${row.externalId}`,
        provider: row.provider as "garmin",
        externalId: row.externalId,
        categorySlug: "cycling",
        startedAt: row.startedAt,
        metricValue: row.distanceM,
        movingSec: row.movingSec,
        rawName: "ride",
      }),
    );
    expect(sameWorkout(keptActs[0]!, keptActs[1]!)).toBe(false);
  });
});

describe("activitySyncedNotificationDedupeKey", () => {
  it("uses a stable workout bucket for one activity", () => {
    const activity = activityFromSample({
      id: "garmin-123",
      provider: "garmin",
      externalId: "123",
      categorySlug: "cycling",
      startedAt: base.startedAt,
      metricValue: base.distanceM,
      movingSec: base.movingSec,
      rawName: "ride",
    })!;
    const key = activitySyncedNotificationDedupeKey("user-1", [base]);
    expect(key).toBe(
      `activity_synced:user-1:workout:${workoutSessionKey(activity)}`,
    );
  });

  it("combines sorted session keys for batch syncs", () => {
    const second: SyncedActivityNotifyInput = {
      ...base,
      externalId: "456",
      startedAt: "2026-11-28T21:00:00.000Z",
      distanceM: 15_000,
    };
    const key = activitySyncedNotificationDedupeKey("user-1", [base, second]);
    expect(key).toContain("activity_synced:user-1:workouts:");
    expect(key).toContain("|");
  });
});