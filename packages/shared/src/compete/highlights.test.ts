import { describe, expect, it, vi } from "vitest";
import type { ActivitySample } from "../types";
import { runCloudHistoryScan } from "../fitness/history-runner";
import { capHistoryWorkouts, extractHistoryHighlights, historyScanChunks, splitScanCandidates } from "./highlights";

function sample(
  id: string,
  startedAt: string,
  opts: Partial<ActivitySample> = {},
): ActivitySample {
  return {
    id: `strava-${id}`,
    provider: "strava",
    externalId: id,
    categorySlug: "running",
    startedAt,
    metricValue: 5000,
    movingSec: 1500,
    rawName: "Run",
    verified: true,
    ...opts,
  };
}

describe("history highlights extraction & split candidates", () => {
  it("splits multi-year range into newest-first 12-month chunks", () => {
    const chunks = historyScanChunks("2024-01-01T00:00:00.000Z", "2026-06-01T00:00:00.000Z", 12);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]!.until).toBe("2026-06-01T00:00:00.000Z");
    expect(chunks.at(-1)!.since).toBe("2024-01-01T00:00:00.000Z");
  });

  it("extracts progressive PBs (including splits), longest distance, and longest duration while dropping slower filler workouts", () => {
    const cutoff = "2026-09-01T00:00:00.000Z";
    const samples: ActivitySample[] = [
      // 2022 oldest 5K -> sets initial 5K PB, longest distance (5K), longest duration (30m)
      sample("old-5k", "2022-04-01T12:00:00Z", { metricValue: 5000, movingSec: 1800 }),
      // 2022 slow 4.5K (shorter & briefer than old-5k) -> filler, dropped
      sample("filler-1", "2022-05-01T12:00:00Z", { metricValue: 4500, movingSec: 1700 }),
      // 2023 faster 10K with explicit 5K split -> sets 10K PB, improves 5K PB via split, longest distance (10K), longest duration (50m)
      sample("fast-10k", "2023-06-01T12:00:00Z", {
        metricValue: 10000,
        movingSec: 3000,
        bestEfforts: { "5k": 1400, "10k": 3000 },
      }),
      // 2024 slow 8K -> not a PB, not longest distance, not longest duration -> dropped
      sample("filler-2", "2024-03-01T12:00:00Z", { metricValue: 8000, movingSec: 2900 }),
      // 2024 long slow hike -> sets longest walking distance & duration
      sample("hike-1", "2024-08-01T12:00:00Z", { categorySlug: "walking", metricValue: 16000, movingSec: 14400 }),
      // Inside 90-day baseline -> kept intact without historyHighlight flag
      sample("recent-1", "2026-10-15T12:00:00Z", { metricValue: 4000, movingSec: 1600 }),
    ];

    const res = extractHistoryHighlights(samples, cutoff, { now: new Date("2026-12-01T00:00:00Z") });
    expect(res.baseline.map((a) => a.externalId)).toEqual(["recent-1"]);
    expect(res.baseline[0]!.historyHighlight).toBe(false);
    expect(res.highlights.map((a) => a.externalId)).toEqual(["old-5k", "fast-10k", "hike-1"]);
    expect(res.highlights.every((a) => a.historyHighlight === true)).toBe(true);
    expect(res.summary.totalHighlights).toBe(3);
  });

  it("identifies fast longer workouts lacking splits as splitScanCandidates", () => {
    const samples: ActivitySample[] = [
      sample("first-5k", "2022-01-01T12:00:00Z", {
        metricValue: 5000,
        movingSec: 1500,
        bestEfforts: { "1k": 280, "1mi": 460, "5k": 1500 },
      }),
      sample("first-10k", "2022-06-01T12:00:00Z", {
        metricValue: 10000,
        movingSec: 3100,
        bestEfforts: { "10k": 3100 },
      }),
      sample("slow-15k", "2023-01-01T12:00:00Z", { metricValue: 15000, movingSec: 8000 }), // ~8:53/km (too slow)
      sample("fast-15k", "2023-06-01T12:00:00Z", { metricValue: 15000, movingSec: 4600 }), // ~5:07/km (strong split candidate)
    ];

    const candidates = splitScanCandidates(samples, {
      cutoffIso: "2026-09-01T00:00:00.000Z",
      now: new Date("2026-12-01T00:00:00Z"),
    });
    expect(candidates.map((c) => c.externalId)).toEqual(["fast-15k"]);
  });

  it("does not flood split candidates with slow jogs when shorter PB benchmarks have no standalone race", () => {
    const samples: ActivitySample[] = [
      sample("fast-half", "2022-01-01T12:00:00Z", { metricValue: 21097.5, movingSec: 5400 }), // ~4:16/km
      sample("slow-jog-1", "2022-05-01T12:00:00Z", { metricValue: 8000, movingSec: 4000 }), // ~8:20/km
      sample("slow-jog-2", "2022-06-01T12:00:00Z", { metricValue: 10000, movingSec: 5000 }), // ~8:20/km
    ];
    const candidates = splitScanCandidates(samples, {
      cutoffIso: "2026-09-01T00:00:00.000Z",
      now: new Date("2026-12-01T00:00:00Z"),
    });
    expect(candidates.map((c) => c.externalId)).toEqual(["fast-half"]);
  });

  it("orchestrates chunked cloud scans and automatic Strava split batches with live progress", async () => {
    const progressEvents: string[] = [];
    const postScanChunk = vi.fn(async ({ since }) => {
      if (Date.parse(since) < Date.parse("2025-12-01T00:00:00.000Z")) {
        return {
          activities: [sample("old-15k", "2025-05-01T12:00:00Z", { metricValue: 15000, movingSec: 4500 })],
        };
      }
      return {
        activities: [sample("recent", "2026-11-10T12:00:00Z", { metricValue: 5000, movingSec: 1500 })],
      };
    });
    const postSplitBatch = vi.fn(async () => ({
      results: { "old-15k": { bestEfforts: { "5k": 1320, "10k": 2800 } } },
      rateLimited: false,
    }));

    const outcome = await runCloudHistoryScan({
      provider: "strava",
      ticket: {
        lease: "lease-1",
        since: "2026-09-01T00:00:00.000Z",
        until: "2026-12-01T00:00:00.000Z",
        mode: "initial",
        baselineSince: "2026-09-01T00:00:00.000Z",
        highlightSince: "2025-01-01T00:00:00.000Z",
      },
      postScanChunk,
      postSplitBatch,
      onProgress: (p) => progressEvents.push(p.phase),
    });

    expect(postScanChunk).toHaveBeenCalledTimes(2);
    expect(postSplitBatch).toHaveBeenCalledTimes(1);
    expect(progressEvents).toContain("scanning");
    expect(progressEvents).toContain("analyzing_splits");
    expect(progressEvents).toContain("finalizing");
    expect(outcome.extracted.baseline.map((a) => a.externalId)).toEqual(["recent"]);
    expect(outcome.extracted.highlights[0]?.bestEfforts).toEqual({ "5k": 1320, "10k": 2800 });
  });

  it("caps full-history scan at maxWorkouts newest-first and stops scanning older chunks", async () => {
    const postScanChunk = vi.fn(async ({ since }) => {
      const year = new Date(since).getUTCFullYear();
      const month = String(new Date(since).getUTCMonth() + 1).padStart(2, "0");
      return {
        activities: [
          sample(`${year}-${month}-1`, `${year}-${month}-02T12:00:00Z`),
          sample(`${year}-${month}-2`, `${year}-${month}-15T12:00:00Z`),
        ],
      };
    });

    const outcome = await runCloudHistoryScan({
      provider: "whoop",
      maxWorkouts: 3,
      ticket: {
        lease: "lease-cap",
        since: "2026-09-01T00:00:00.000Z",
        until: "2026-12-01T00:00:00.000Z",
        mode: "initial",
        baselineSince: "2026-09-01T00:00:00.000Z",
        highlightSince: "2023-01-01T00:00:00.000Z",
      },
      postScanChunk,
    });

    expect(postScanChunk).toHaveBeenCalledTimes(2);
    expect(outcome.truncated).toBe(true);
    expect(outcome.kept.map((a) => a.externalId)).toEqual(["2026-06-2", "2026-06-1", "2025-12-2"]);
    expect(capHistoryWorkouts([sample("a", "2025-01-01T00:00:00Z")], 5)).toEqual({
      kept: [expect.objectContaining({ externalId: "a" })],
      truncated: false,
    });
  });
});
