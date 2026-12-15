import { freshState, type Activity, type SleepNight } from "@fitness-battle/shared";
import { describe, expect, it } from "vitest";
import {
  buildDailyRhythmModel,
  formatRhythmTime,
  snapMinute,
  unwrapAngleDelta,
  type RhythmEvent,
} from "./daily-rhythm-model";

const now = new Date("2026-12-14T17:44:00Z"); // 12:44 America/New_York

function makeSession(fields: Partial<Activity> = {}): Activity {
  return {
    id: "run-1",
    sport: "running",
    startedAt: "2026-12-14T13:05:00Z", // 08:05 EST
    distanceM: 2000,
    movingSec: 1620, // 27m
    avgHr: 142,
    verified: true,
    source: "strava",
    ...fields,
  };
}

describe("Daily Rhythm model and gesture math", () => {
  it("formats 24h minutes and unwraps midnight seam angles", () => {
    expect(formatRhythmTime(0)).toBe("00:00");
    expect(formatRhythmTime(764)).toBe("12:44");
    expect(unwrapAngleDelta(355, 5)).toBe(10);
    expect(unwrapAngleDelta(5, 355)).toBe(-10);
  });

  it("applies magnetic event detents without allowing future selection", () => {
    const events: RhythmEvent[] = [
      { id: "run:1", kind: "run", label: "Running", subtitle: "27m", color: "#F4B942", start: 485, end: 512, anchor: 499 },
    ];
    expect(snapMinute(495, events, 764, null, "move")).toEqual({ minute: 499, eventId: "run:1" });
    expect(snapMinute(515, events, 764, "run:1", "move")).toEqual({ minute: 499, eventId: "run:1" });
    expect(snapMinute(525, events, 764, "run:1", "move")).toEqual({ minute: 525, eventId: null });
    expect(snapMinute(900, events, 764, null, "release")).toEqual({ minute: 764, eventId: null });
  });

  it("builds events from real sleep, training, and missing HR gaps without fabrication", () => {
    const sleep: SleepNight = {
      id: "s1",
      metric: "sleep",
      day: "2026-12-14",
      score: 84,
      durationMin: 465,
      efficiency: 92,
      deepMin: 90,
      remMin: 110,
      lightMin: 245,
      awakeMin: 20,
      source: "apple_health",
      verified: true,
    };
    const state = {
      ...freshState(now),
      activities: [makeSession()],
      sleepNights: [sleep],
    };
    const model = buildDailyRhythmModel({ state, now, crewActivities: [], editions: [] });
    expect(model.nowMinute).toBe(764);
    expect(model.events.some(e => e.kind === "sleep")).toBe(true);
    expect(model.events.some(e => e.kind === "run")).toBe(true);
    // No fabricated HR when routeReplay has no HR samples
    expect(model.hrAt(764)).toBeNull();
    expect(model.hrSeriesEndingAt(764).every(v => v === null)).toBe(true);
  });
});
