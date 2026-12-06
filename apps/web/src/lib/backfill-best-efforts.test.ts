import { describe, expect, it, vi } from "vitest";
import {
  backfillActivityBestEfforts,
  bestEffortsFromRouteReplay,
  type BackfillActivityRow,
} from "./backfill-best-efforts";

function makeDb(rows: BackfillActivityRow[]) {
  const updates: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const db = {
    from: () => ({
      select: () => {
        const query = {
          is: () => query,
          in: () => query,
          eq: () => query,
          neq: () => query,
          gte: () => query,
          gt: () => query,
          order: () => query,
          range: async (from: number, to: number) => ({
            data: rows.slice(from, to + 1),
            error: null,
          }),
        };
        return query;
      },
      update: (patch: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          updates.push({ id, patch });
          return { error: null };
        },
      }),
    }),
  };
  return { db: db as never, updates };
}

describe("bestEffortsFromRouteReplay", () => {
  it("extracts fastest sub-segment splits normalized to official distance", () => {
    const efforts = bestEffortsFromRouteReplay(
      [
        { progress: 0, elapsedSec: 0 },
        { progress: 0.2, elapsedSec: 600 },
        { progress: 0.7, elapsedSec: 1818 },
        { progress: 1, elapsedSec: 2600 },
      ],
      "running",
      10000,
    );
    expect(efforts).toMatchObject({ "1k": 244, "5k": 1218, "10k": 2600 });
  });
});

describe("backfillActivityBestEfforts", () => {
  const replayRun: BackfillActivityRow = {
    id: "act-garmin",
    user_id: "u1",
    provider: "garmin",
    external_id: "g1",
    sport: "running",
    started_at: "2026-12-02T01:21:37Z",
    distance_m: 10000,
    moving_sec: 2600,
    route_replay: [
      { progress: 0, elapsedSec: 0 },
      { progress: 0.5, elapsedSec: 1200 },
      { progress: 1, elapsedSec: 2600 },
    ],
    best_efforts: null,
  };

  const stravaRun: BackfillActivityRow = {
    id: "act-strava",
    user_id: "u1",
    provider: "strava",
    external_id: "20240547055",
    sport: "running",
    started_at: "2026-09-19T12:05:08Z",
    distance_m: 16196,
    moving_sec: 4319,
    route_replay: null,
    best_efforts: null,
  };

  const shortRide: BackfillActivityRow = {
    id: "act-short-ride",
    user_id: "u1",
    provider: "strava",
    external_id: "99",
    sport: "cycling",
    started_at: "2026-09-10T12:00:00Z",
    distance_m: 5000,
    moving_sec: 900,
    route_replay: null,
    best_efforts: null,
  };

  it("plans replay backfills and counts Strava candidates without writing or calling Strava in dry-run", async () => {
    const { db, updates } = makeDb([replayRun, stravaRun, shortRide]);
    const fetchStravaRoute = vi.fn();

    const summary = await backfillActivityBestEfforts({
      db,
      apply: false,
      includeStrava: true,
      fetchStravaRoute,
      log: () => {},
    });

    expect(summary).toEqual({
      mode: "dry-run",
      scanned: 2,
      fromReplay: 1,
      fromStrava: 0,
      stravaCandidates: 1,
      skipped: 0,
      failed: 0,
      rateLimited: false,
    });
    expect(updates).toHaveLength(0);
    expect(fetchStravaRoute).not.toHaveBeenCalled();
  });

  it("updates activities from route_replay and Strava streams when apply=true", async () => {
    const { db, updates } = makeDb([replayRun, stravaRun]);
    const fetchStravaRoute = vi.fn(async () => ({
      detailedPolyline: "poly",
      summaryPolyline: "sum",
      routeBounds: [-74, 40, -73, 41] as [number, number, number, number],
      routeReplay: [{ progress: 0, elapsedSec: 0 }],
      elevationGainM: 42,
      bestEfforts: { "5k": 1280, "10k": 2610 },
    }));

    const summary = await backfillActivityBestEfforts({
      db,
      apply: true,
      includeStrava: true,
      delayMs: 0,
      fetchStravaRoute,
      log: () => {},
    });

    expect(summary).toEqual({
      mode: "apply",
      scanned: 2,
      fromReplay: 1,
      fromStrava: 1,
      stravaCandidates: 1,
      skipped: 0,
      failed: 0,
      rateLimited: false,
    });
    expect(fetchStravaRoute).toHaveBeenCalledWith(
      "u1",
      "20240547055",
      "running",
      16196,
    );
    expect(updates).toEqual([
      {
        id: "act-garmin",
        patch: { best_efforts: { "1k": 240, "1mi": 386, "5k": 1200, "10k": 2600 } },
      },
      {
        id: "act-strava",
        patch: {
          best_efforts: { "5k": 1280, "10k": 2610 },
          detailed_polyline: "poly",
          summary_polyline: "sum",
          route_bounds: [-74, 40, -73, 41],
          route_replay: [{ progress: 0, elapsedSec: 0 }],
          elevation_gain_m: 42,
        },
      },
    ]);
  });

  it("stops Strava fetches cleanly on 429 rate limit and respects maxStrava", async () => {
    const secondStrava = { ...stravaRun, id: "act-strava-2", external_id: "2" };
    const { db } = makeDb([stravaRun, secondStrava, replayRun]);
    const fetchStravaRoute = vi.fn(async () => {
      throw new Error("strava_streams_failed:429");
    });

    const summary = await backfillActivityBestEfforts({
      db,
      apply: true,
      includeStrava: true,
      delayMs: 0,
      fetchStravaRoute,
      log: () => {},
    });

    expect(fetchStravaRoute).toHaveBeenCalledTimes(1);
    expect(summary.rateLimited).toBe(true);
    expect(summary.fromReplay).toBe(1);
    expect(summary.skipped).toBe(2);
  });
});
