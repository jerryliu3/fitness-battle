import { freshState, type Activity, type SleepNight } from "@fitness-battle/shared";
import { describe, expect, it } from "vitest";
import {
  buildDailyRhythmModel,
  computeDialVisibility,
  rhythmRangeColor,
  formatRhythmTime,
  RHYTHM_LAYOUT,
  rhythmDialPoint,
  solarPhaseColor,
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
  it("centers the dial points on the same circle as the housing", () => {
    const { cx, cy, radius } = RHYTHM_LAYOUT;
    const cardinals = [[cx, cy - radius], [cx + radius, cy], [cx, cy + radius], [cx - radius, cy]] as const;
    cardinals.forEach(([expectedX, expectedY], index) => {
      const [x, y] = rhythmDialPoint(index * 90);
      expect(x).toBeCloseTo(expectedX);
      expect(y).toBeCloseTo(expectedY);
    });
  });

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
    expect(model.events.find(e => e.kind === "sleep")).toMatchObject({ start: 0, end: 465, anchor: 465 });
    expect(model.events.find(e => e.kind === "run")).toMatchObject({ start: 485, end: 512, anchor: 512 });
    // No fabricated HR when routeReplay has no HR samples
    expect(model.hrAt(764)).toBeNull();
    expect(model.hrSeriesEndingAt(764).every(v => v === null)).toBe(true);
  });

  it("keeps a short workout’s real range and blends it from the surrounding dial", () => {
    const state = {
      ...freshState(now),
      activities: [makeSession({ startedAt: "2026-12-14T13:06:30Z", movingSec: 120 })],
    };
    const model = buildDailyRhythmModel({ state, now, crewActivities: [], editions: [] });
    const run = model.events.find(e => e.kind === "run")!;
    expect(run).toMatchObject({ start: 486.5, end: 488.5, anchor: 488.5 });
    expect(rhythmRangeColor(run.start, false, run)).toBe(solarPhaseColor(run.start, false));
    expect(rhythmRangeColor(run.end, false, run)).toBe(solarPhaseColor(run.end, false));
    expect(rhythmRangeColor(487.5, false, run)).not.toBe(solarPhaseColor(487.5, false));
  });

  it("averages device heart rate within five-minute windows and leaves gaps", () => {
    const state = {
      ...freshState(now),
      dailyHealth: [{ provider: "apple_health" as const, day: "2026-12-13", restingHr: 60 }],
    };
    const model = buildDailyRhythmModel({
      state, now, crewActivities: [], editions: [],
      deviceHeartRate: [
        { at: "2026-12-14T15:01:00Z", bpm: 70 },
        { at: "2026-12-14T15:04:59Z", bpm: 90 },
        { at: "2026-12-14T15:05:00Z", bpm: 115 },
        { at: "2026-12-14T15:11:00Z", bpm: 500 },
        { at: "2026-12-14T04:59:59Z", bpm: 100 },
        { at: "2026-12-14T17:44:01Z", bpm: 100 },
      ],
    });
    expect(model.deviceHrAt(0)).toBeNull();
    expect(model.hrAt(600)).toBe(80);
    expect(model.deviceHrAt(604.9)).toBe(80);
    expect(model.deviceHrAt(605)).toBe(115);
    expect(model.hrAt(610)).toBeNull();
    expect(model.hrAt(764)).toBeNull();
    expect(model.heartRateBaseline).toBe(60);
    expect(rhythmRangeColor(600, false, undefined, 80, 60)).not.toBe(rhythmRangeColor(600, false, undefined, 115, 60));
    expect(rhythmRangeColor(600, true, undefined, 140, 60)).toBe(rhythmRangeColor(600, true, undefined, 190, 60));
  });

  it("computes subtle adaptive dial contrast capped at 12% and never darkens light mode into dark-mode colors", () => {
    const m0015 = computeDialVisibility({ theme: "light", nowMinute: 15, coverage: 0 });
    expect(m0015.amount).toBeGreaterThan(0);
    expect(m0015.amount).toBeLessThanOrEqual(0.12);
    expect(m0015.ratio).toBeGreaterThanOrEqual(m0015.baseRatio);
    // Pale light-mode track stays well above mid-gray (> 180 in all channels)
    expect(m0015.track[0]).toBeGreaterThan(180);

    const m0319 = computeDialVisibility({ theme: "light", nowMinute: 199, coverage: 0 });
    expect(m0319.amount).toBeLessThan(m0015.amount);

    const m1244Full = computeDialVisibility({ theme: "light", nowMinute: 764, coverage: 1 });
    expect(m1244Full.amount).toBe(0);

    const dark = computeDialVisibility({ theme: "dark", nowMinute: 199, coverage: 0 });
    expect(dark.amount).toBeLessThanOrEqual(0.12);
    expect(dark.ratio).toBeGreaterThanOrEqual(dark.baseRatio);
  });
});
