import { describe, expect, it } from "vitest";
import { countsOnTrack, mergeActivities, normalizeSampleActivity, progressionTrends, sameWorkout } from "./ledger";
import type { Activity } from "./sports";

function run(partial: Partial<Activity> & Pick<Activity, "id" | "startedAt">): Activity {
  return {
    sport: "running",
    distanceM: 8000,
    movingSec: 2400,
    avgHr: 150,
    verified: true,
    source: "strava",
    provenance: "recorded",
    disposition: "counted",
    ...partial,
  };
}

describe("activity ledger", () => {
  it("treats a near-duplicate from another provider as the same workout", () => {
    const left = run({ id: "strava-1", startedAt: "2026-10-13T12:00:00.000Z" });
    const right = run({
      id: "garmin-1",
      source: "garmin",
      startedAt: "2026-10-13T12:00:30.000Z",
      distanceM: 8050,
    });
    expect(sameWorkout(left, right)).toBe(true);
    const merged = mergeActivities([left], [right]);
    const counted = merged.filter((item) => item.disposition !== "excluded");
    expect(counted).toHaveLength(1);
    expect(counted[0]?.id).toBe("strava-1");
    expect(merged.some((item) => item.disposition === "excluded")).toBe(true);
  });

  it("keeps a file import pending and prefers a later recorded copy", () => {
    const file = run({
      id: "file-1",
      source: "garmin",
      provenance: "imported",
      disposition: "pending",
      verified: false,
      startedAt: "2026-10-13T12:00:00.000Z",
    });
    const live = run({ id: "strava-2", startedAt: "2026-10-13T12:00:10.000Z" });
    const merged = mergeActivities([file], [live]);
    expect(merged.find((item) => item.id === "strava-2")?.disposition).toBe("counted");
    expect(merged.find((item) => item.id === "file-1")?.disposition).toBe("excluded");
  });

  it("updates a resynced activity and keeps the user's disposition", () => {
    const existing = run({
      id: "strava-1",
      startedAt: "2026-10-13T12:00:00.000Z",
      distanceM: 5000,
      disposition: "excluded",
      dispositionReason: "You left this session out of the week.",
    });
    const corrected = run({
      id: "strava-1",
      startedAt: "2026-10-13T12:00:00.000Z",
      distanceM: 8200,
      movingSec: 2500,
    });
    const merged = mergeActivities([existing], [corrected]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.distanceM).toBe(8200);
    expect(merged[0]?.movingSec).toBe(2500);
    expect(merged[0]?.disposition).toBe("excluded");
    expect(merged[0]?.dispositionReason).toBe("You left this session out of the week.");
  });

  it("allows an incoming exclusion to update a counted activity and never resurrects excluded twins", () => {
    const counted = run({
      id: "hk-1",
      source: "apple_health",
      startedAt: "2026-10-13T12:00:10.000Z",
    });
    const deselected = run({
      id: "hk-1",
      source: "apple_health",
      startedAt: "2026-10-13T12:00:10.000Z",
      disposition: "excluded",
      dispositionReason: "Deselected during sync review.",
    });
    expect(mergeActivities([counted], [deselected])[0]?.disposition).toBe("excluded");

    const excludedEarlierTwin = run({
      id: "hk-0",
      source: "apple_health",
      startedAt: "2026-10-13T12:00:00.000Z",
      disposition: "excluded",
      dispositionReason: "Already counted from recorded apple_health.",
    });
    const mergedWithTwin = mergeActivities([counted], [excludedEarlierTwin]);
    expect(mergedWithTwin.find((a) => a.id === "hk-1")?.disposition).toBe("counted");
    expect(mergedWithTwin.find((a) => a.id === "hk-0")?.disposition).toBe("excluded");
  });

  it("builds distance and pace trends from counted sessions", () => {
    const trends = progressionTrends(
      [
        run({ id: "a", startedAt: "2026-10-13T12:00:00.000Z", distanceM: 5000, movingSec: 1500 }),
        run({
          id: "b",
          startedAt: "2026-10-13T18:00:00.000Z",
          distanceM: 5000,
          movingSec: 1800,
        }),
        run({
          id: "sample",
          startedAt: "2026-10-14T12:00:00.000Z",
          provenance: "demo",
          source: "history",
        }),
        run({
          id: "pending",
          startedAt: "2026-10-15T12:00:00.000Z",
          provenance: "imported",
          disposition: "pending",
          distanceM: 9000,
        }),
      ],
      "running",
      [{ day: "2026-10-12", elo: 1000 }, { day: "2026-10-19", elo: 1012 }],
    );
    expect(trends.distance).toEqual([{ day: "2026-10-13", value: 10 }]);
    expect(trends.pace[0]?.value).toBe(5.5);
    expect(trends.elo.map((point) => point.value)).toEqual([1000, 1012]);
  });

  it("keeps unlabeled history samples off the open track", () => {
    const sample = run({
      id: "old-sample",
      startedAt: "2026-10-13T12:00:00.000Z",
      source: "history",
      distanceM: 20000,
    });
    delete sample.provenance;
    delete sample.disposition;
    expect(countsOnTrack(sample, "open")).toBe(false);
    const normalized = normalizeSampleActivity(sample);
    expect(normalized.provenance).toBe("demo");
    expect(normalized.disposition).toBe("excluded");
    expect(countsOnTrack(normalized, "open")).toBe(false);
  });

  it("deduplicates cross-bucket twins within 120s without quadratic scans", () => {
    const baseMs = Date.parse("2026-10-13T12:00:00.000Z");
    const existing: Activity[] = Array.from({ length: 1000 }, (_, i) =>
      run({
        id: `strava-${i}`,
        startedAt: new Date(baseMs + i * 3_600_000).toISOString(),
      }),
    );
    const bucketEdge = run({
      id: "strava-edge",
      startedAt: "2026-10-13T11:59:50.000Z",
    });
    const twin = run({
      id: "garmin-edge",
      source: "garmin",
      startedAt: "2026-10-13T12:00:30.000Z",
      distanceM: 8040,
    });
    const merged = mergeActivities([...existing, bucketEdge], [twin]);
    expect(merged.find((item) => item.id === "strava-edge")?.disposition).toBe("counted");
    expect(merged.find((item) => item.id === "garmin-edge")?.disposition).toBe("excluded");
  });
});
