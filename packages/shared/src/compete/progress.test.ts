import { clubLifetimeTotals } from "../club-summary";
import { describe, expect, it } from "vitest";
import { countsForTraining } from "./journal";
import { countsOnTrack } from "./ledger";
import { freshState, formatEffort } from "./engine";
import {
  LONGEST_DISTANCE_ID,
  LONGEST_DURATION_ID,
  personalRecordChart,
  personalRecordHistory,
  personalRecordStepImprovementPct,
  recordAttemptValue,
  recordAttemptsForActivity,
  weeklyTraining,
} from "./progress";
import type { Activity } from "./sports";

const now = new Date("2026-11-03T12:00:00Z");
const run = (
  id: string,
  date: string,
  seconds = 1500,
  distance = 5000,
): Activity => ({
  id,
  sport: "running",
  startedAt: date,
  distanceM: distance,
  movingSec: seconds,
  avgHr: null,
  source: "strava",
  verified: true,
  provenance: "recorded",
});

describe("progress history", () => {
  it("keeps dated improvements only, without inventing splits", () => {
    const s = {
      ...freshState(now),
      activities: [
        run("a", "2026-10-01T12:00:00Z", 1600),
        run("b", "2026-10-02T12:00:00Z", 1700),
        run("c", "2026-10-03T12:00:00Z", 1500),
        run("long", "2026-10-04T12:00:00Z", 1400, 15000),
      ],
    };
    const fiveKs = personalRecordHistory(s, now).filter((r) => r.distanceId === "5k");
    expect(fiveKs.map((r) => r.activityId)).toEqual(["a", "c"]);
    expect(personalRecordChart(fiveKs, now)?.path).toMatch(/^M .* C /);
  });

  it("retains durable old receipts beyond the loaded activity window", () => {
    const a = run("old", "2025-01-01T12:00:00Z");
    const s = {
      ...freshState(now),
      recordAttempts: recordAttemptsForActivity(a, now),
    };
    expect(personalRecordHistory(s, now).filter((r) => r.distanceId === "5k")).toHaveLength(1);
    expect(
      personalRecordHistory(
        { ...s, activities: [{ ...a, disposition: "excluded" }] },
        now,
      ),
    ).toHaveLength(0);
  });

  it("uses explicit bestEfforts splits and tight-band scaling, without inventing splits on longer sessions", () => {
    const slightlyLong = run("near5k", "2026-10-04T13:01:30Z", 1244, 5106.6);
    expect(
      recordAttemptsForActivity(slightlyLong, now).filter((r) => r.distanceId === "5k"),
    ).toEqual([expect.objectContaining({ distanceId: "5k", seconds: 1218 })]);

    const withSplit = {
      ...run("long-with-split", "2026-10-05T12:00:00Z", 3600, 15000),
      bestEfforts: { "1k": 210, "1mi": 355, "5k": 1190, "10k": 2480 },
    };
    expect(
      recordAttemptsForActivity(withSplit, now)
        .filter((r) => r.distanceId !== LONGEST_DISTANCE_ID && r.distanceId !== LONGEST_DURATION_ID)
        .map((r) => [r.distanceId, r.seconds]),
    ).toEqual([
      ["1k", 210],
      ["1mi", 355],
      ["5k", 1190],
      ["10k", 2480],
    ]);

    expect(
      recordAttemptsForActivity(run("too-long-no-split", "2026-10-06T12:00:00Z", 1500, 5300), now)
        .filter((r) => r.distanceId !== LONGEST_DISTANCE_ID && r.distanceId !== LONGEST_DURATION_ID),
    ).toEqual([]);
  });

  it("supports 1 mile, 50k, 100k running, cycling distances, and excludes samples/future sessions", () => {
    expect(
      recordAttemptsForActivity(run("mile", "2026-10-01T12:00:00Z", 360, 1609.344), now)
        .some((r) => r.distanceId === "1mi" && r.seconds === 360),
    ).toBe(true);
    for (const [id, d] of [["50k", 50000], ["100k", 100000]] as const) {
      expect(
        recordAttemptsForActivity(run(id, "2026-10-02T12:00:00Z", 18000, d), now)
          .some((r) => r.distanceId === id),
      ).toBe(true);
    }
    for (const d of [50000, 100000, 150000, 180000]) {
      expect(
        recordAttemptsForActivity(
          { ...run("ride", "2026-10-01T12:00:00Z", 7200, d), sport: "cycling" },
          now,
        ).filter((r) => r.distanceId !== LONGEST_DISTANCE_ID && r.distanceId !== LONGEST_DURATION_ID),
      ).toHaveLength(1);
    }
    expect(
      recordAttemptsForActivity(
        { ...run("sample", "2026-10-01T12:00:00Z"), provenance: "demo" },
        now,
      ),
    ).toHaveLength(0);
    expect(
      recordAttemptsForActivity(run("future", "2026-12-01T12:00:00Z"), now),
    ).toHaveLength(0);
  });

  it("tracks progressive longest distance and longest duration curves (including walking and strength)", () => {
    const walk1: Activity = { ...run("w1", "2026-10-01T10:00:00Z", 1800, 3000), sport: "walking" };
    const walk2: Activity = { ...run("w2", "2026-10-02T10:00:00Z", 2400, 2500), sport: "walking" };
    const walk3: Activity = { ...run("w3", "2026-10-03T10:00:00Z", 3600, 5000), sport: "walking" };
    const lift1: Activity = { ...run("l1", "2026-10-01T12:00:00Z", 2400, 0), sport: "strength", verified: false };
    const lift2: Activity = { ...run("l2", "2026-10-04T12:00:00Z", 3600, 0), sport: "strength", verified: false };
    const s = { ...freshState(now), activities: [walk1, walk2, walk3, lift1, lift2] };

    const history = personalRecordHistory(s, now);
    const walkDist = history.filter((r) => r.sport === "walking" && r.distanceId === LONGEST_DISTANCE_ID);
    const walkDur = history.filter((r) => r.sport === "walking" && r.distanceId === LONGEST_DURATION_ID);
    const liftDur = history.filter((r) => r.sport === "strength" && r.distanceId === LONGEST_DURATION_ID);

    expect(walkDist.map((r) => [r.activityId, recordAttemptValue(r)])).toEqual([["w1", 3000], ["w3", 5000]]);
    expect(walkDur.map((r) => [r.activityId, recordAttemptValue(r)])).toEqual([["w1", 1800], ["w2", 2400], ["w3", 3600]]);
    expect(liftDur.map((r) => [r.activityId, recordAttemptValue(r)])).toEqual([["l1", 2400], ["l2", 3600]]);

    const distChart = personalRecordChart(walkDist, now, 340, 170, "metric")!;
    expect(distChart.increasing).toBe(true);
    expect(distChart.points[1]!.y).toBeLessThan(distChart.points[0]!.y);
    expect(distChart.ticks.some((t) => t.label.endsWith("km"))).toBe(true);
  });

  it("isolates historyHighlight records from competition tracks, training XP, and lifetime totals", () => {
    const highlight: Activity = { ...run("hist-pb", "2022-05-01T12:00:00Z", 1200, 5000), historyHighlight: true };
    const recent = run("recent", "2026-11-01T12:00:00Z", 1500, 5000);
    const s = { ...freshState(now), activities: [highlight, recent] };

    expect(countsOnTrack(highlight, "open")).toBe(false);
    expect(countsForTraining(highlight)).toBe(false);
    expect(clubLifetimeTotals(s, now)).toEqual({ meters: 5000, sessions: 1, weeks: 0 });
    expect(
      personalRecordHistory(s, now).filter((r) => r.distanceId === "5k").map((r) => r.activityId),
    ).toEqual(["hist-pb"]);
  });

  it("uses Eastern half-open weeks across DST and labels partial weeks", () => {
    const weeks = weeklyTraining(
      [
        run("before", "2026-11-02T04:59:59Z"),
        run("after", "2026-11-02T05:00:00Z"),
      ],
      "running",
      now,
      2,
    );
    expect(weeks.map((w) => w.sessions)).toEqual([1, 1]);
    expect(weeks[0]!.start).toBe("2026-10-26T04:00:00.000Z");
    expect(weeks[0]!.end).toBe("2026-11-02T05:00:00.000Z");
    expect(weeks.map((w) => w.partial)).toEqual([false, true]);
  });
});

it("reports step-over-step PR improvement versus the prior best", () => {
  const a = recordAttemptsForActivity(run("first", "2026-10-01T12:00:00Z", 1600), now).find((r) => r.distanceId === "5k")!;
  const b = { ...a, activityId: "second", startedAt: "2026-10-20T12:00:00Z", seconds: 1440, value: 1440 };
  expect(personalRecordStepImprovementPct([a], a.activityId)).toBeNull();
  expect(personalRecordStepImprovementPct([a, b], b.activityId)).toBeCloseTo(10, 5);
});

it("connects consecutive personal bests linearly without extending to today", () => {
  const a = recordAttemptsForActivity(
    run("first", "2026-10-01T12:00:00Z", 1600),
    now,
  ).find((r) => r.distanceId === "5k")!;
  const single = personalRecordChart([a], now)!;
  expect(single.points).toHaveLength(1);
  expect(single.path).toBe("");
  expect(Date.parse(single.end)).toBe(Date.parse(a.startedAt));
  const b = {
    ...a,
    activityId: "second",
    startedAt: "2026-10-20T12:00:00Z",
    seconds: 1500,
    value: 1500,
  };
  const chart = personalRecordChart([a, b], now)!;
  expect(chart.points[1]!.x).toBeGreaterThan(chart.points[0]!.x);
  expect(chart.points[1]!.y).toBeGreaterThan(chart.points[0]!.y);
  expect(chart.points.map((p) => p.seconds)).toEqual([1600, 1500]);
  expect(chart.path.startsWith(`M ${chart.points[0]!.x} ${chart.points[0]!.y} C `)).toBe(true);
  expect(chart.path.endsWith(` ${chart.points[1]!.x} ${chart.points[1]!.y}`)).toBe(true);
  expect(chart.areaPath).toContain(`L ${chart.points[1]!.x} ${chart.bottom}`);
  expect(Date.parse(chart.end)).toBe(Date.parse(b.startedAt));
});

it("formats large effort scores with thousands grouping and without raw decimals", () => {
  expect(formatEffort(54000)).toBe("54,000");
  expect(formatEffort(1400.55)).toBe("1,400.6");
});

it("ignores slower attempts and future records in the milestone chart", () => {
  const a = recordAttemptsForActivity(run("a", "2026-10-01T12:00:00Z", 1600), now)
    .find((r) => r.distanceId === "5k")!;
  const b = { ...a, activityId: "b", seconds: 1700, value: 1700, startedAt: "2026-10-05T12:00:00Z" };
  const c = { ...a, activityId: "c", seconds: 1500, value: 1500, startedAt: "2026-10-20T12:00:00Z" };
  const chart = personalRecordChart([c, b, a], now)!;
  expect(chart.points.map((p) => p.activityId)).toEqual(["a", "c"]);
  expect(Date.parse(chart.end)).toBe(Date.parse(c.startedAt));
  expect(chart.path.endsWith(` ${chart.points[1]!.x} ${chart.points[1]!.y}`)).toBe(true);
});
