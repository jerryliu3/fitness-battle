import { describe, expect, it } from "vitest";
import { athleteProfileSummary } from "./athlete-profile";
import { freshState } from "./engine";

describe("athleteProfileSummary", () => {
  it("returns zeroed profile and empty bentos when no activity is logged", () => {
    const now = new Date("2026-12-10T15:00:00Z");
    const base = freshState(now);
    const empty = {
      ...base,
      activities: [],
      dailyHealth: [],
      sleepNights: [],
      periodResults: [],
      healthResults: [],
    };
    const summary = athleteProfileSummary(empty, now);
    expect(summary.activeDays28).toBe(0);
    expect(summary.axes.every((a) => a.score === 0)).toBe(true);
    expect(summary.consistencyCells).toHaveLength(28);
    expect(summary.effortRhythmBars).toHaveLength(14);
    expect(summary.effortRhythmBars.every((b) => b.xp === 0)).toBe(true);
  });

  it("derives non-zero axis scores, active days, and 14d rhythm bars from logged workouts and results", () => {
    const now = new Date("2026-12-10T15:00:00Z");
    const base = freshState(now);
    const state = {
      ...base,
      activities: [
        {
          id: "run-1",
          sport: "running" as const,
          source: "strava" as const,
          distanceM: 10000,
          movingSec: 2700,
          avgHr: null,
          verified: true,
          startedAt: "2026-12-08T12:00:00Z",
          endedAt: "2026-12-08T12:45:00Z",
        },
        {
          id: "run-2",
          sport: "running" as const,
          source: "strava" as const,
          distanceM: 8000,
          movingSec: 2200,
          avgHr: null,
          verified: true,
          startedAt: "2026-12-10T12:00:00Z",
          endedAt: "2026-12-10T12:36:40Z",
        },
      ],
      periodResults: [
        {
          id: "res-1",
          periodStart: "2026-11-30T05:00:00Z",
          periodEnd: "2026-12-07T05:00:00Z",
          sport: "running" as const,
          place: 1,
          fieldSize: 8,
          eloBefore: 1000,
          eloAfter: 1050,
          effort: 80,
          distanceM: 18000,
          movingSec: 4900,
          frozen: true,
          settledAt: "2026-12-07T05:00:00Z",
          track: "open" as const,
        },
      ],
    };
    const summary = athleteProfileSummary(state, now);
    expect(summary.activeDays28).toBe(2);
    expect(summary.axes.find((a) => a.id === "consistency")?.score).toBeGreaterThan(0);
    expect(summary.axes.find((a) => a.id === "volume")?.score).toBeGreaterThan(0);
    expect(summary.axes.find((a) => a.id === "intensity")?.score).toBeGreaterThan(0);
    expect(summary.axes.find((a) => a.id === "compete")?.score).toBe(100);
    expect(summary.effortRhythmBars.filter((b) => b.xp > 0).length).toBe(2);
  });
});
