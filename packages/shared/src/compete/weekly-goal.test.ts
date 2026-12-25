import { describe, expect, it } from "vitest";
import { METRES_PER_MILE, createEmptyEffortState } from "./effort-score";
import {
  activeWeeklyGoalSports,
  computeWeeklyGoalVolume,
  formatWeeklyGoalValue,
  resolveWeeklyGoal,
  weeklyGoalDisplayValue,
  weeklyGoalProgress,
  weeklyGoalStandingsIndex,
  weeklyGoalSyncContributions,
} from "./weekly-goal";

describe("weekly-goal", () => {
  it("uses starter floors when baseline is missing or zero", () => {
    expect(computeWeeklyGoalVolume("running", null, "metric")).toBe(5_000);
    expect(computeWeeklyGoalVolume("running", 0, "us")).toBeCloseTo(3 * METRES_PER_MILE);
    expect(computeWeeklyGoalVolume("cycling", null, "metric")).toBe(25_000);
    expect(computeWeeklyGoalVolume("cycling", null, "us")).toBeCloseTo(15 * METRES_PER_MILE);
    expect(computeWeeklyGoalVolume("walking", null, "metric")).toBe(14_000);
    expect(computeWeeklyGoalVolume("strength", null, "metric")).toBe(3_600);
  });

  it("ceils to clean whole units per sport without bumping exact whole baselines", () => {
    expect(computeWeeklyGoalVolume("running", 10_000, "metric")).toBe(10_000);
    expect(computeWeeklyGoalVolume("running", 10_100, "metric")).toBe(11_000);
    expect(computeWeeklyGoalVolume("running", 6 * METRES_PER_MILE, "us")).toBeCloseTo(6 * METRES_PER_MILE);
    expect(computeWeeklyGoalVolume("running", 6.2 * METRES_PER_MILE, "us")).toBeCloseTo(7 * METRES_PER_MILE);

    expect(computeWeeklyGoalVolume("cycling", 40_000, "metric")).toBe(40_000);
    expect(computeWeeklyGoalVolume("cycling", 41_000, "metric")).toBe(45_000);
    expect(computeWeeklyGoalVolume("cycling", 22 * METRES_PER_MILE, "us")).toBeCloseTo(25 * METRES_PER_MILE);

    expect(computeWeeklyGoalVolume("walking", 42_000, "metric")).toBe(42_000);
    expect(computeWeeklyGoalVolume("walking", 42_150, "metric")).toBe(43_000);

    expect(computeWeeklyGoalVolume("strength", 120 * 60, "metric")).toBe(120 * 60);
    expect(computeWeeklyGoalVolume("strength", 121 * 60, "metric")).toBe(130 * 60);
  });

  it("prefers locked snapshot for the current week and derives otherwise", () => {
    const now = new Date("2026-12-23T15:00:00Z"); // Wed of 2026-12-21 Eastern week
    const locked = resolveWeeklyGoal(
      {
        units: "metric",
        effortAccounts: {
          running: { state: { ...createEmptyEffortState(), baselineWeeklyVolume: 18_500 }, nextWeek: "2026-12-21" },
        },
        weeklyGoals: {
          running: { weekId: "2026-12-21", targetVolume: 15_000, baselineVolume: 14_200, isPublic: false },
        },
      },
      "running",
      now,
    );
    expect(locked.targetVolume).toBe(15_000);

    const derived = resolveWeeklyGoal(
      {
        units: "metric",
        effortAccounts: {
          running: { state: { ...createEmptyEffortState(), baselineWeeklyVolume: 18_500 }, nextWeek: "2026-12-21" },
        },
        weeklyGoals: {
          running: { weekId: "2026-12-14", targetVolume: 15_000, baselineVolume: 14_200, isPublic: false },
        },
      },
      "running",
      now,
    );
    expect(derived.weekId).toBe("2026-12-21");
    expect(derived.targetVolume).toBe(19_000);
  });

  it("formats labels and computes standings insertion index", () => {
    expect(formatWeeklyGoalValue("running", 20_000, "metric")).toBe("20 km");
    expect(formatWeeklyGoalValue("cycling", 25 * METRES_PER_MILE, "us")).toBe("25 mi");
    expect(formatWeeklyGoalValue("walking", 43_000, "metric")).toBe("43,000 steps");
    expect(formatWeeklyGoalValue("strength", 150 * 60, "metric")).toBe("150 min");
    expect(weeklyGoalDisplayValue("running", 20_000, "km")).toBe(20);

    const ranked = [{ value: 28 }, { value: 20 }, { value: 14 }, { value: 8 }];
    expect(weeklyGoalStandingsIndex(ranked, 20)).toBe(2);
    expect(weeklyGoalStandingsIndex(ranked, 35)).toBe(0);
    expect(weeklyGoalStandingsIndex(ranked, 5)).toBe(4);
  });

  it("computes Home weekly goal progress and active sports", () => {
    const now = new Date("2026-12-23T15:00:00Z"); // Wed of 2026-12-21 Eastern week
    const state = {
      primary: "running" as const,
      units: "metric" as const,
      effortAccounts: {
        running: { state: { ...createEmptyEffortState(), baselineWeeklyVolume: 19_200 }, nextWeek: "2026-12-21" },
      },
      weeklyGoals: {
        running: { weekId: "2026-12-21", targetVolume: 20_000, baselineVolume: 19_200, isPublic: false },
      },
      activities: [
        {
          id: "a1",
          sport: "running" as const,
          title: "Morning run",
          startedAt: "2026-12-22T12:00:00Z",
          distanceM: 12_000,
          movingSec: 3600,
          effort: 120,
          avgHr: null,
          verified: true,
          source: "strava" as const,
        },
      ],
      dailyHealth: [],
      enrollments: [],
    };
    const progress = weeklyGoalProgress(state, "running", now);
    expect(progress.targetVolume).toBe(20_000);
    expect(progress.currentVolume).toBeCloseTo(12_000);
    expect(progress.progressPct).toBe(60);
    expect(progress.reached).toBe(false);
    expect(progress.currentLabel).toBe("12 km");
    expect(progress.targetLabel).toBe("20 km");
    expect(progress.paceHint).toBe("On pace · 8 km to go");
    expect(activeWeeklyGoalSports(state, now)).toEqual(["running"]);

    const syncedRun = {
      id: "a2",
      sport: "running" as const,
      title: "Evening run",
      startedAt: "2026-12-23T14:00:00Z",
      distanceM: 9_000,
      movingSec: 2700,
      effort: 90,
      avgHr: null,
      verified: true,
      source: "strava" as const,
    };
    const contributions = weeklyGoalSyncContributions(state, [syncedRun], now);
    expect(contributions).toHaveLength(1);
    expect(contributions[0]!.beforePercent).toBe(60);
    expect(contributions[0]!.afterPercent).toBe(100);
    expect(contributions[0]!.newlyCleared).toBe(true);
    expect(contributions[0]!.summaryLabel).toBe("+9 km · Weekly goal cleared");
  });
});
