import { createEmptyEffortState } from "./compete/effort-score";
import { initializeEffortAccounts } from "./compete/effort-account";
import { expect, it } from "vitest";
import { freshState } from "./compete/engine";
import { benchmarkBars, homeTrainingLine, openLineModel, effortScoreLine, effortScoreComparison, interpolateBenchmarkBars, interpolateOpenLineModel } from "./chart-presentation";
import { weeklyHoursComparison } from "./week-chart";
import { effortHistory } from "./effort-history";
import { trainingBuckets } from "./training-view";

it("preserves this week's counted totals and stops the line at today", () => {
  const now = new Date("2026-10-22T16:00:00Z"), state = freshState(now);
  state.activities = [
    { id: "previous", startedAt: "2026-10-15T12:00:00Z", movingSec: 7200 },
    { id: "current", startedAt: "2026-10-22T12:00:00Z", movingSec: 3600 },
    { id: "sample", startedAt: "2026-10-22T12:00:00Z", movingSec: 36000, provenance: "demo" },
    { id: "future", startedAt: "2026-10-23T12:00:00Z", movingSec: 36000 },
  ].map(row => ({ sport: "running", source: "strava", provenance: "recorded", disposition: "counted", verified: true, distanceM: 1000, avgHr: null, ...row })) as typeof state.activities;
  const model = homeTrainingLine(state, "week", now);
  expect(model.value).toBe(weeklyHoursComparison(state, now).currTotalHours.toFixed(1));
  expect(model.points.filter(point => !point.id.startsWith("hold:")).map(point => point.id)).toEqual([expect.stringContaining("start:"), "current", expect.stringContaining("end:")]);
  expect(model.points.filter(point => point.id.startsWith("hold:"))).toHaveLength(6);
  expect(model.points.at(-1)?.label).toContain("Oct 22");
  expect(model.yTicks[0]?.label).toBe("0");
  expect(model.trendLine).not.toBe("");
  expect(model.points.at(-1)!.x).toBeLessThan(336);
  expect(model.line).not.toMatch(/NaN|Infinity/);
});

it("uses 28 Eastern calendar days across DST without a previous comparison line", () => {
  const now = new Date("2026-11-05T17:00:00Z"), state = freshState(now);
  state.activities = [
    { id: "prior-end", startedAt: "2026-10-12T03:59:59Z", movingSec: 7200 },
    { id: "current-start", startedAt: "2026-10-12T04:00:00Z", movingSec: 3600 },
    { id: "dst", startedAt: "2026-11-01T06:30:00Z", movingSec: 3600 },
  ].map(row => ({ sport: "running", source: "strava", provenance: "recorded", disposition: "counted", verified: true, distanceM: 1000, avgHr: null, ...row })) as typeof state.activities;
  const model = homeTrainingLine(state, "fourWeeks", now);
  expect(model.points[0]?.id).toBe("2026-10-12");
  expect(model.points).toHaveLength(25);
  expect(new Set(model.points.map(point => point.id)).size).toBe(25);
  expect(model.value).toBe("2.0");
  expect(model.yTicks[0]?.label).toBe("0");
  expect(model.trendLine).not.toBe("");
  expect(model.points.at(-1)?.id).toBe("2026-11-05");
});

it("keeps score histories readable and provides a real four-week effort range", () => {
  const history = effortHistory(freshState(), "open", null, null, "fourWeeks");
  expect(history.dailyValues).toHaveLength(28);
  const flat = openLineModel(history.pts.map((point, i) => ({ id: point.date, date: point.date, value: history.dailyValues[i]! })), String);
  expect(flat.line).not.toMatch(/NaN|Infinity/);
  expect(flat.points[0]!.y).toBe((flat.top + flat.bottom) / 2);
  expect(openLineModel([], String).points).toEqual([]);
  const hiddenAnchor = openLineModel([
    { id: "baseline", date: "2026-01-01T12:00:00Z", value: 10, inspectable: false },
    { id: "visible", date: "2026-01-02T12:00:00Z", value: 12 },
  ], String);
  expect(hiddenAnchor.points.map((point) => point.id)).toEqual(["visible"]);
  expect(hiddenAnchor.segments).toHaveLength(1);
  expect(hiddenAnchor.line).not.toContain("NaN");
  expect(hiddenAnchor.segments[0]).toBe(hiddenAnchor.line);
  const year = openLineModel([{ id: "old", date: "2025-11-06T12:00:00Z", value: 1000 }, { id: "now", date: "2026-10-29T12:00:00Z", value: 1100 }], String);
  expect(year.points[0]!.label).toBe("Nov 6, 2025");
  expect(year.points[1]!.label).toBe("Oct 29, 2026");
});

it("includes recorded zero buckets in the benchmark average and excludes future days", () => {
  const now = new Date("2026-10-20T16:00:00Z");
  const buckets = trainingBuckets([], "all", "week", now, now);
  buckets[0]!.movingSec = 3600;
  const chart = benchmarkBars(buckets, now);
  expect(chart.average).toBe(1800);
  expect(chart.points).toHaveLength(2);
  expect(chart.points[1]?.value).toBe("0.0");
  expect(chart.points[1]?.y).toBe(chart.bottom);
  expect(chart.bars.filter(bar => bar.future)).toHaveLength(5);
  expect(chart.averageY).toBeLessThan(chart.bottom);
});

it("plots each same-day Home activity at its Eastern timestamp, with flat gaps", () => {
  const now = new Date("2026-10-22T22:00:00Z"), state = freshState(now);
  state.activities = [
    { id: "late", startedAt: "2026-10-22T20:00:00Z", movingSec: 1800 },
    { id: "early", startedAt: "2026-10-22T12:00:00Z", movingSec: 3600 },
    { id: "excluded", startedAt: "2026-10-22T14:00:00Z", movingSec: 7200, disposition: "excluded" },
    { id: "zero", startedAt: "2026-10-22T15:00:00Z", movingSec: 0 },
  ].map(row => ({ sport: "running", source: "strava", provenance: "recorded", disposition: "counted", verified: true, distanceM: 1000, avgHr: null, ...row })) as typeof state.activities;
  const chart = homeTrainingLine(state, "week", now);
  const early = chart.points.find(point => point.id === "early")!, late = chart.points.find(point => point.id === "late")!;
  expect(chart.points.filter(point => !point.id.startsWith("hold:")).map(point => point.id)).toEqual([expect.stringContaining("start:"), "early", "late", expect.stringContaining("end:")]);
  expect(early.value).toBe("1.0");
  expect(late.value).toBe("1.5");
  expect(late.x - early.x).toBeCloseTo((chart.right - chart.left) / 7 / 3);
  expect(early.label).toContain("8:00 AM");
  expect(late.label).toContain("4:00 PM");
  expect(chart.points.find(point => point.id === "hold:2026-10-22T16:00:00.000Z")?.value).toBe("1.0");
  const earlyIdx = chart.points.indexOf(early);
  expect(chart.points[earlyIdx + 1]?.y).toBe(early.y); // carry early's value across the 12h hold until late's timestamp
});

it("keeps equal day spacing through DST and distinct repeated-hour events", () => {
  const start = new Date("2026-10-31T04:00:00Z"), end = new Date("2026-11-03T05:00:00Z");
  const chart = openLineModel([
    { id: "sat", date: "2026-10-31T04:00:00Z", value: 0 },
    { id: "sun", date: "2026-11-01T04:00:00Z", value: 1 },
    { id: "first-1am", date: "2026-11-01T05:30:00Z", value: 2 },
    { id: "second-1am", date: "2026-11-01T06:30:00Z", value: 3 },
    { id: "mon", date: "2026-11-02T05:00:00Z", value: 4 },
  ], String, 3, { start, end, showTime: true });
  expect(chart.points[1]!.x - chart.points[0]!.x).toBeCloseTo(chart.points[4]!.x - chart.points[1]!.x);
  expect(chart.points[2]!.x).toBeLessThan(chart.points[3]!.x);
  expect(chart.points[2]!.label).toBe("Nov 1, 1:30 AM");
  expect(chart.points[3]!.label).toBe("Nov 1, 1:30 AM");
});

it("uses 84 and 168 Eastern days for 12-week and 24-week effort histories", () => {
  const now = new Date("2026-11-10T17:00:00Z"), state = freshState(now);
  state.ratings[0]!.openElo = 1100;
  state.effortScoreEvents = [
    { id: "near", sport: "running", track: "open", occurredAt: "2026-10-01T12:00:00Z", scoreBefore: 1000, scoreAfter: 1080 },
    { id: "far", sport: "running", track: "open", occurredAt: "2026-07-01T12:00:00Z", scoreBefore: 900, scoreAfter: 950 },
  ];
  const twelveWeek = effortScoreLine(state, "open", "twelveWeeks", now);
  const twentyFourWeek = effortScoreLine(state, "open", "twentyFourWeeks", now);
  expect(twelveWeek.points.some(p => p.value === "1080")).toBe(true);
  expect(twelveWeek.date).not.toMatch(/Jul/);
  expect(twentyFourWeek.points.some(p => p.value === "950")).toBe(true);
  expect(twentyFourWeek.date).toMatch(/Jul/);
  expect(effortScoreLine(state, "open", "year", now).date).not.toBe(effortScoreLine(state, "open", "twelveWeeks", now).date);
});

it("compares the current score to the recorded score at the start of the window", () => {
  const now = new Date("2026-11-10T17:00:00Z"), state = freshState(now);
  expect(effortScoreComparison(state, "open", "fourWeeks", now)).toBeNull();
  state.ratings[0]!.openElo = 1100;
  state.effortScoreEvents = [
    { id: "start", sport: "running", track: "open", occurredAt: "2026-10-01T12:00:00Z", scoreBefore: 1000, scoreAfter: 1000 },
    { id: "now", sport: "running", track: "open", occurredAt: "2026-11-09T12:00:00Z", scoreBefore: 1000, scoreAfter: 1100 },
  ];
  const comparison = effortScoreComparison(state, "open", "fourWeeks", now);
  expect(comparison?.prior).toBe(1000);
  expect(comparison?.current).toBe(1100);
  expect(comparison?.pct).toBe(10);
});

it("shows every recorded score change, filters sport/track/future, makes every date selectable, and never reconstructs milestone dates", () => {
  const now = new Date("2026-10-22T22:00:00Z"), state = freshState(now);
  state.ratings[0]!.openElo = 1002;
  state.effortMilestones = [{ sport: "running", track: "open", periodStart: "2026-10-19T04:00:00Z", periodEnd: "2026-10-26T04:00:00Z", step: 1609.344, earned: 2 }];
  const baselineOnly = effortScoreLine(state, "open", "week", now, "2026-10-16T04:00:00Z");
  expect(baselineOnly.points.map(p => p.id)).toEqual([
    "day:2026-10-16",
    "day:2026-10-17",
    "day:2026-10-18",
    "day:2026-10-19",
    "day:2026-10-20",
    "day:2026-10-21",
    "current",
  ]);
  expect(baselineOnly.points.every(p => p.value === "1002")).toBe(true);
  state.effortScoreEvents = [
    { id: "1", sport: "running", track: "open", occurredAt: "2026-10-22T12:00:00Z", scoreBefore: 1000, scoreAfter: 1001 },
    { id: "2", sport: "running", track: "open", occurredAt: "2026-10-22T20:00:00Z", scoreBefore: 1001, scoreAfter: 1002 },
    { id: "3", sport: "running", track: "verified", occurredAt: "2026-10-22T21:00:00Z", scoreBefore: 1000, scoreAfter: 1005 },
    { id: "4", sport: "cycling", track: "open", occurredAt: "2026-10-22T21:00:00Z", scoreBefore: 1000, scoreAfter: 1005 },
    { id: "5", sport: "running", track: "open", occurredAt: "2026-10-23T12:00:00Z", scoreBefore: 1002, scoreAfter: 1003 },
  ];
  const chart = effortScoreLine(state, "open", "week", now, "2026-10-16T04:00:00Z");
  expect(chart.points.map(p => p.id)).toEqual([
    "day:2026-10-16",
    "day:2026-10-17",
    "day:2026-10-18",
    "day:2026-10-19",
    "day:2026-10-20",
    "day:2026-10-21",
    "1",
    "2",
    "current",
  ]);
  expect(chart.points.map(p => p.value)).toEqual([
    "1000", "1000", "1000", "1000", "1000", "1000",
    "1001", "1002", "1002",
  ]);
  expect(chart.points[0]!.x).toBeLessThan(chart.points[1]!.x);
  const withEarlierAccount = effortScoreLine(state, "open", "week", now, "2026-10-18T12:00:00Z");
  expect(withEarlierAccount.points.map(p => p.id)).toEqual([
    "day:2026-10-18",
    "day:2026-10-19",
    "day:2026-10-20",
    "day:2026-10-21",
    "1",
    "2",
    "current",
  ]);
});

it("does not double count settlements already represented in durable score events", () => {
  const now = new Date("2026-10-22T22:00:00Z"), state = freshState(now);
  state.periodResults = [{ id: "settled", sport: "running", track: "open", periodEnd: "2026-10-19T04:00:00Z", eloBefore: 1000, eloAfter: 1030 }] as typeof state.periodResults;
  state.effortScoreEvents = [{ id: "recorded-settlement", sport: "running", track: "open", occurredAt: "2026-10-19T04:00:00Z", scoreBefore: 1000, scoreAfter: 1030 }];
  expect(effortScoreLine(state, "open", "week", now).points.map(p => p.id)).not.toContain("settlement:settled");
});

it("leaves gaps where old milestone award times are unknown", () => {
 const now = new Date("2026-10-22T22:00:00Z"), state = freshState(now);
 state.periodResults = [
   { id: "first", sport: "running", track: "open", periodEnd: "2026-10-19T04:00:00Z", eloBefore: 1000, eloAfter: 1030 },
   { id: "second", sport: "running", track: "open", periodEnd: "2026-10-20T04:00:00Z", eloBefore: 1035, eloAfter: 1060 },
 ] as typeof state.periodResults;
 state.ratings[0]!.openElo = 1062;
 const chart = effortScoreLine(state, "open", "week", now, "2026-10-16T04:00:00Z");
 expect(chart.segments).toHaveLength(3); // two known settlement changes and a standalone current reading
 expect(chart.points.map(p => p.value)).toEqual(["1000", "1000", "1000", "1030", "1060", "1060", "1062"]);
});

it("grounds the Home week chart on Monday and includes non-competing activities despite mid-week enrollment", () => {
  const now = new Date("2026-10-24T14:00:00Z"); // Saturday
  const state = freshState(now);
  // Mid-week enrollment starting Thursday (daily wave)
  state.enrollments = [
    {
      sport: "running",
      waveStart: "2026-10-22T10:00:00.000Z", // Thursday 06:00 ET
      weekEnd: "2026-10-26T04:00:00.000Z", // Monday 00:00 ET
      capacity: 8,
      peerIds: [],
      syntheticIds: [],
      autoEnrollNext: true,
      crewId: null,
    },
  ];
  // Tuesday walk (non-competing sport before enrollment) and Friday run
  state.activities = [
    {
      id: "tuesday-walk",
      sport: "walking",
      startedAt: "2026-10-20T14:00:00.000Z", // Tuesday
      movingSec: 3600,
      source: "strava",
      provenance: "recorded",
      disposition: "counted",
      verified: true,
      distanceM: 5000,
      avgHr: null,
    },
    {
      id: "friday-run",
      sport: "running",
      startedAt: "2026-10-23T14:00:00.000Z", // Friday
      movingSec: 3600,
      source: "strava",
      provenance: "recorded",
      disposition: "counted",
      verified: true,
      distanceM: 5000,
      avgHr: null,
    },
  ] as typeof state.activities;

  const model = homeTrainingLine(state, "week", now, "2026-10-19T04:00:00Z");
  // Must start on Monday (Oct 19)
  expect(model.points[0]?.label).toContain("Oct 19");
  // Must include 12-hour flat-hold points as well as Tuesday's non-competing walk and Friday's run
  const ids = model.points.map(p => p.id);
  expect(ids[0]).toContain("start:");
  expect(ids).toContain("tuesday-walk");
  expect(ids).toContain("friday-run");
  expect(ids.at(-1)).toContain("end:");
  expect(ids.filter(id => id.startsWith("hold:")).length).toBeGreaterThanOrEqual(8);
  const tuesdayHoldBefore = model.points.find(p => p.id.startsWith("hold:") && model.points.indexOf(p) < ids.indexOf("tuesday-walk"));
  expect(tuesdayHoldBefore?.value).toBe("0.0");
  const wednesdayHold = model.points.find(p => p.id.startsWith("hold:") && model.points.indexOf(p) > ids.indexOf("tuesday-walk") && model.points.indexOf(p) < ids.indexOf("friday-run"));
  expect(wednesdayHold?.value).toBe("1.0");
  expect(model.value).toBe("2.0");
});

it("labels the Home week by weekday with whole-number, distinct hour references", () => {
  const now = new Date("2026-11-09T15:00:00Z");
  const chart = homeTrainingLine(freshState(now), "week", now);
  expect(chart.xTicks.map(tick => tick.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  expect(chart.yTicks.every(tick => /^\d+$/.test(tick.label))).toBe(true);
  expect(new Set(chart.yTicks.map(tick => tick.label)).size).toBe(chart.yTicks.length);
});

it("always spans Monday through Sunday on the Home week even when created mid-week with no data", () => {
  const now = new Date("2026-12-12T18:00:00Z"); // Saturday ET
  const createdAt = "2026-12-12T15:00:00Z";
  const state = freshState(now);
  state.activities = [];
  const chart = homeTrainingLine(state, "week", now, createdAt);
  expect(chart.xTicks.map(tick => tick.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  expect(chart.points[0]?.label).toContain("Dec 7");
  expect(chart.points.filter(point => point.id.startsWith("hold:"))).toHaveLength(11);
  expect(chart.points.every(point => point.value === "0.0")).toBe(true);
  expect(chart.value).toBe("0.0");
});

it("aligns account creation date at the left of effortScoreLine and extends into future dates", () => {
  const now = new Date("2026-11-09T15:00:00Z");
  const createdAt = "2026-11-05T15:00:00Z";
  const state = freshState(now);
  state.activities = [];
  state.periodResults = [];
  state.effortScoreEvents = [];
  const chart = effortScoreLine(state, "open", "fourWeeks", now, createdAt);
  expect(chart.xTicks[0]?.label).toBe("Nov 5");
  expect(chart.xTicks.at(-1)?.label).toMatch(/^Dec [23]$/);
});

it("starts the Home fourWeeks line at account creation when the account is new", () => {
  const now = new Date("2026-11-09T15:00:00Z");
  const createdAt = "2026-11-06T15:00:00Z";
  const state = freshState(now);
  state.activities = [];
  const chart = homeTrainingLine(state, "fourWeeks", now, createdAt);
  expect(chart.points[0]?.label).toBe("Nov 6");
  expect(chart.value).toBe("0.0");
});

it("interpolates line and benchmark bar models smoothly between ranges", () => {
  const now = new Date("2026-11-05T17:00:00Z"), state = freshState(now);
  state.activities = [
    { id: "a1", startedAt: "2026-10-20T12:00:00Z", movingSec: 7200 },
    { id: "a2", startedAt: "2026-11-05T12:00:00Z", movingSec: 3600 },
  ].map(row => ({ sport: "running", source: "strava", provenance: "recorded", disposition: "counted", verified: true, distanceM: 1000, avgHr: null, ...row })) as typeof state.activities;
  const weekLine = homeTrainingLine(state, "week", now);
  const monthLine = homeTrainingLine(state, "fourWeeks", now);
  const midLine = interpolateOpenLineModel(weekLine, monthLine, 0.5);
  expect(Number(midLine.value)).toBeCloseTo(2.0, 1);
  expect(midLine.segments[0]).not.toMatch(/NaN|Infinity/);
  expect(interpolateOpenLineModel(weekLine, monthLine, 1)).toBe(monthLine);

  const weekBars = benchmarkBars(trainingBuckets(state.activities, ["running"], "week", now, now), now);
  const monthBars = benchmarkBars(trainingBuckets(state.activities, ["running"], "month", now, now), now);
  const midBars = interpolateBenchmarkBars(weekBars, monthBars, 0.5);
  expect(midBars.bars).toHaveLength(monthBars.bars.length);
  expect(midBars.barWidth).toBeCloseTo((weekBars.barWidth + monthBars.barWidth) / 2, 4);
  expect(interpolateBenchmarkBars(weekBars, monthBars, 1)).toBe(monthBars);
});

it("plots workouts from a bulk sync at their own start times in the open effort week", () => {
  const now = new Date("2026-11-18T18:00:00Z");
  const state = initializeEffortAccounts(freshState(now), now);
  state.primary = "running";
  const workout = { sport: "running", source: "strava", provenance: "recorded", disposition: "counted",
    verified: true, distanceM: 10000, movingSec: 3600, avgHr: null } as const;
  state.activities = [
    { ...workout, id: "wednesday", startedAt: "2026-11-18T14:00:00Z" },
    { ...workout, id: "last-week", startedAt: "2026-11-15T14:00:00Z" },
    { ...workout, id: "monday", startedAt: "2026-11-16T14:00:00Z" },
  ];

  const chart = effortScoreLine(state, "open", "week", now);
  const points = chart.points.filter(point => point.id.startsWith("workout:"));
  expect(points.map(point => point.id)).toEqual(["workout:monday", "workout:wednesday"]);
  expect(points[0]!.x).toBeLessThan(points[1]!.x);
  expect(Number(points[0]!.value)).toBeLessThan(Number(points[1]!.value));
  expect(points[1]!.value).toBe(chart.value);
  const withoutLateWorkout = { ...state, activities: state.activities.filter(activity => activity.id !== "last-week") };
  expect(chart.value).toBe(effortScoreLine(withoutLateWorkout, "open", "week", now).value);
});

it("starts the backfilled score at the award and suppresses older score events", () => {
  const now = new Date("2026-11-27T17:00:00Z");
  const state = freshState(now);
  state.effortAccounts = {
    running: {
      state: createEmptyEffortState(),
      nextWeek: "2026-11-30",
      historyAnchor: { occurredAt: "2026-11-26T19:49:00Z", score: 395 },
    },
  };
  state.ratings[0]!.openElo = 420;
  state.effortScoreEvents = [
    { id: "old", sport: "running", track: "open", occurredAt: "2026-11-24T17:00:00Z", scoreBefore: 900, scoreAfter: 4000 },
    { id: "reset", sport: "running", track: "open", occurredAt: "2026-11-26T19:49:00Z", scoreBefore: 4000, scoreAfter: 395 },
    { id: "new", sport: "running", track: "open", occurredAt: "2026-11-27T14:00:00Z", scoreBefore: 395, scoreAfter: 420 },
  ];

  const chart = effortScoreLine(state, "open", "week", now);
  expect(chart.points.find(point => point.id === "effort-start")).toMatchObject({ value: "395", label: "Nov 26, 2:49 PM" });
  expect(chart.points.find(point => point.id === "new")?.value).toBe("420");
  expect(chart.points.some(point => ["900", "4000"].includes(point.value))).toBe(false);
  expect(chart.points[0]?.value).toBe("0");
  expect(chart.yTicks[0]?.label).toBe("0");
});

it("keeps the Effort axis nonnegative at low scores", () => {
  const now = new Date("2026-11-27T17:00:00Z");
  const state = freshState(now);
  const chart = effortScoreLine(state, "open", "week", now);
  expect(chart.yTicks[0]?.label).toBe("0");
  expect(chart.yTicks.every(tick => Number(tick.label) >= 0)).toBe(true);
});

it("shows starting credit at import while hiding score changes through the actual backfill", () => {
  const now = new Date("2026-11-29T17:00:00Z");
  const state = freshState(now);
  state.ratings[0]!.openElo = 395;
  state.effortAccounts = {
    running: {
      state: createEmptyEffortState(),
      nextWeek: "2026-11-30",
      historyAnchor: { displayAt: "2026-11-23T14:00:00Z", occurredAt: "2026-11-26T19:49:00Z", score: 458 },
    },
  };
  state.effortScoreEvents = [
    { id: "legacy", sport: "running", track: "open", occurredAt: "2026-11-24T17:00:00Z", scoreBefore: 900, scoreAfter: 4000 },
    { id: "reset", sport: "running", track: "open", occurredAt: "2026-11-26T19:49:00Z", scoreBefore: 4000, scoreAfter: 458 },
  ];

  const chart = effortScoreLine(state, "open", "week", now);
  expect(chart.points.find(point => point.id === "effort-start")).toMatchObject({ value: "458", label: "Nov 23, 9:00 AM" });
  expect(chart.points.find(point => point.id === "day:2026-11-24")?.value).toBe("458");
  expect(chart.points.some(point => ["legacy", "reset"].includes(point.id))).toBe(false);
  expect(chart.points.at(-1)?.value).toBe("395");
});

it("replays the rollout week from dated workouts and the frozen opening score after settlement", () => {
  const now = new Date("2026-12-01T17:00:00Z");
  const state = freshState(now);
  const opening = { ...createEmptyEffortState(), baselineWeeklyVolume: 7 * 1609.344, starterProgress: 1.6, calibrationSamples: 1 };
  const starter = { startsAt: "2026-11-23T05:00:00Z", boostEndsAt: "2026-12-23T05:00:00Z", multiplier: 3 };
  state.effortAccounts = {
    running: {
      state: { ...opening, starterProgress: 5, lastSettledWeekId: "2026-11-23" },
      nextWeek: "2026-11-30",
      starter,
      historyAnchor: {
        displayAt: "2026-11-20T14:00:00Z",
        occurredAt: "2026-11-26T19:49:00Z",
        score: 250,
        replay: { state: opening, starter },
      },
    },
  };
  state.activities = [{
    id: "tuesday-run", sport: "running", startedAt: "2026-11-24T13:00:00Z", movingSec: 3600,
    distanceM: 7 * 1609.344, source: "strava", verified: true, avgHr: null,
  }];
  const chart = effortScoreLine(state, "open", "fourWeeks", now);
  const mondayPoint = chart.points.find(point => point.label === "Nov 23");
  const tuesdayPoint = chart.points.find(point => point.label === "Nov 24");
  expect(mondayPoint).toMatchObject({ value: "250" });
  expect(tuesdayPoint?.label).toBe("Nov 24");
  expect(Number(tuesdayPoint?.value)).toBeGreaterThan(Number(mondayPoint?.value));
  expect(chart.points.some(point => point.label === "Nov 29")).toBe(true);
  expect(chart.points.filter((point) => point.id !== "current").every((point) => !point.label.startsWith("Dec"))).toBe(true);
});

it("uses the peak score across sports when the effort filter is all sports", () => {
  const now = new Date("2026-11-10T17:00:00Z");
  const state = freshState(now);
  state.ratings.find((r) => r.sport === "running")!.openElo = 900;
  state.ratings.find((r) => r.sport === "cycling")!.openElo = 1200;
  const all = effortScoreLine(state, "open", "fourWeeks", now, null, "all");
  const running = effortScoreLine(state, "open", "fourWeeks", now, null, "running");
  const cycling = effortScoreLine(state, "open", "fourWeeks", now, null, "cycling");
  expect(Number(all.value)).toBeGreaterThanOrEqual(Number(running.value));
  expect(Number(all.value)).toBeGreaterThanOrEqual(Number(cycling.value));
  expect(Number(all.value)).toBe(Math.max(Number(running.value), Number(cycling.value)));
});

it("does not zigzag to zero on the all-sports effort chart from mismatched timestamps", () => {
  const now = new Date("2026-12-19T17:00:00Z");
  const state = freshState(now);
  state.ratings.find((r) => r.sport === "running")!.openElo = 2800;
  state.ratings.find((r) => r.sport === "cycling")!.openElo = 400;
  state.ratings.find((r) => r.sport === "walking")!.openElo = 0;
  state.effortScoreEvents = [
    { id: "run", sport: "running", track: "open", occurredAt: "2026-12-10T20:00:00Z", scoreBefore: 2400, scoreAfter: 2800 },
    { id: "cycle", sport: "cycling", track: "open", occurredAt: "2026-12-12T05:00:00Z", scoreBefore: 350, scoreAfter: 400 },
  ];
  const chart = effortScoreLine(state, "open", "fourWeeks", now, null, "all");
  const values = chart.points.map((point) => Number(point.value));
  expect(values.every((value) => value >= 0)).toBe(true);
  expect(values.filter((value) => value === 0).length).toBeLessThanOrEqual(1);
  for (let i = 1; i < values.length; i++) {
    const jump = Math.abs(values[i]! - values[i - 1]!);
    expect(jump).toBeLessThan(1500);
  }
});

it("collapses month effort history to at most one inspectable point per calendar day", () => {
  const now = new Date("2026-10-22T22:00:00Z");
  const state = freshState(now);
  state.ratings[0]!.openElo = 1002;
  state.effortScoreEvents = [
    { id: "1", sport: "running", track: "open", occurredAt: "2026-10-22T12:00:00Z", scoreBefore: 1000, scoreAfter: 1001 },
    { id: "2", sport: "running", track: "open", occurredAt: "2026-10-22T20:00:00Z", scoreBefore: 1001, scoreAfter: 1002 },
  ];
  const chart = effortScoreLine(state, "open", "fourWeeks", now, "2026-10-16T04:00:00Z");
  const dayCounts = new Map<string, number>();
  for (const point of chart.points) {
    if (point.id === "baseline" || point.id === "current") continue;
    const day = point.label;
    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  }
  expect([...dayCounts.values()].every((count) => count <= 1)).toBe(true);
});
