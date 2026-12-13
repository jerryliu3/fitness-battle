import { describe, expect, it } from "vitest";
import { freshState } from "./compete/engine";
import type { SleepNight } from "./compete/health";
import { buildHealth7DayCorridorModel, getHealthMetricCorridor, healthSignal, healthSignalBounds, healthSignalRange, healthSparkline, homeHealthGauge, homeHealthMetrics, isSampleSleepNight, recordedHealthSeries } from "./home-health";
const now = new Date("2026-10-25T03:30:00Z"); // Oct 24 Eastern
const night = (overrides: Partial<SleepNight> = {}): SleepNight => ({ id: "sleep", metric: "sleep", day: "2026-10-24", durationMin: 462, score: 80, efficiency: null, deepMin: null, remMin: null, lightMin: null, awakeMin: null, source: "oura", verified: true, ...overrides });
describe("Home daily health", () => {
  it("uses the Eastern wake date and recorded duration; no workout substitutes", () => {
    const state = freshState(now);
    state.sleepNights = [night(), night({ id: "future", day: "2026-10-25", durationMin: 600 })];
    const metrics = homeHealthMetrics(state, now);
    expect(metrics[0].value).toBe("7h 42m");
    expect(metrics[0].detail).toContain("Oura");
    expect(metrics[0].history.at(-1)).toBe(462);
    expect(metrics.slice(1).map(metric => metric.value)).toEqual(["—", "—", "—"]);
  });
  it("keeps stale nights, history fixtures and invalid durations out of today's value", () => {
    const state = freshState(now);
    state.sleepNights = [night({ day: "2026-10-23" }), night({ source: "history" }), night({ durationMin: NaN }), night({ durationMin: 0 })];
    const sleep = homeHealthMetrics(state, now)[0];
    expect(sleep.value).toBe("—");
    expect(sleep.detail).toContain("2026-10-23");
    expect(sleep.history.at(-1)).toBeNull();
    expect(sleep.history.at(-2)).toBe(462);
  });
  it("prefers an actual verified night over manual data and resets with the supplied account", () => {
    const state = freshState(now);
    state.sleepNights = [night({ source: "manual", verified: false, durationMin: 300 }), night()];
    expect(homeHealthMetrics(state, now)[0].value).toBe("7h 42m");
    expect(homeHealthMetrics(freshState(now), now)[0].value).toBe("—");
  });
  it("does not draw across missing days or invent a zero trend", () => {
    const spark = healthSparkline([null, 400, 430, null, 450, null, 420]);
    expect(spark.segments).toHaveLength(3);
    expect(spark.dots).toHaveLength(4);
    expect(healthSparkline([null, null]).dots).toEqual([]);
    expect(healthSparkline([420]).dots[0].y).toBeGreaterThan(0);
  });
  it("never presents known sample nights or stub tracker data as daily health", () => {
    const state = freshState(now);
    state.sleepNights = [night({ id: "sleep-oura-2026-10-24" })];
    expect(homeHealthMetrics(state, now)[0].value).toBe("—");
    state.sleepNights = [night()];
    state.links = [{ provider: "oura", linked: true, status: "stub" }];
    expect(homeHealthMetrics(state, now)[0].value).toBe("—");
  });
  it("omits generated vitals and sample nights from recorded health series", () => {
    const state = freshState(now);
    expect(recordedHealthSeries(state, "hrv", 30, now).every(row => row.value == null)).toBe(true);
    expect(recordedHealthSeries(state, "sleep", 30, now).every(row => row.value == null)).toBe(true);
    state.sleepNights = [night(), night({ id: "sleep-oura-2026-10-20", day: "2026-10-20" })];
    state.dailyHealth = [{ provider: "oura", day: "2026-10-24", hrv: 64, restingHr: 52 }];
    expect(recordedHealthSeries(state, "sleep", 30, now).map(row => row.value).filter(value => value != null)).toEqual([462]);
    expect(recordedHealthSeries(state, "hrv", 30, now).find(row => row.value != null)).toEqual(
      { day: "2026-10-24", label: "Oct 24", value: 64 },
    );
  });
  it("uses a rolling seven-day window and leaves missing/future days as gaps", () => {
    const state = freshState(now);
    state.dailyHealth = [
      { provider: "oura", day: "2026-10-20", hrv: 58, restingHr: 51 },
      { provider: "oura", day: "2026-10-24", hrv: 64, restingHr: 52 },
    ];
    const series = recordedHealthSeries(state, "hrv", 7, now);
    expect(series.map(row => row.day)).toEqual([
      "2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24",
    ]);
    expect(series.map(row => row.value)).toEqual([null, null, 58, null, null, null, 64]);
  });
});

it("fills health signals from zero against the seven-day maximum without treating gaps as zero", () => {
  const signal = healthSignal([400, null, 500, 450]);
  expect(signal.available).toBe(true);
  expect(signal.maximum).toBe(500);
  expect(signal.fraction).toBe(.9);
  expect(signal.fill).not.toContain("NaN");
  expect(healthSignal([400, null]).fill).toBeNull();
  expect(healthSignal([400, null]).available).toBe(false);
  expect(healthSignal([NaN, -1]).available).toBe(false);
  expect(healthSignal([0]).available).toBe(true);
  expect(healthSignal([0]).fill).toBeNull();
  expect(healthSignal([]).track).not.toContain("NaN");
});

it("labels the observed range with sleep units and ignores missing days", () => {
  const metric = homeHealthMetrics(freshState(now), now)[0];
  expect(healthSignalRange({ ...metric, history: [414, null, 480, 462] })).toBe("6:54–8:00 (7 day range)");
  expect(healthSignalRange({ ...metric, id: "resting-hr", history: [49, null, 54, 52] })).toBe("49–54 (7 day range)");
  expect(healthSignalRange({ ...metric, history: [414, null] })).toBe("No reading available");
  expect(healthSignalBounds({ ...metric, history: [414, null, 480, 462] })).toEqual({ min: "0", max: "8:00" });
  expect(healthSignalBounds({ ...metric, id: "steps", history: [9500, 12485] })).toEqual({ min: "0", max: "12,485" });
  expect(healthSignalBounds({ ...metric, id: "resting-hr", history: [49, null, 54, 52] })).toEqual({ min: "0", max: "54" });
  expect(healthSignalBounds({ ...metric, history: [414, null] })).toBeNull();
});

 it("recognizes sample and stub sleep readings consistently", () => {
  const state = freshState(now);
  expect(isSampleSleepNight(state, night({ id: "sleep-oura-2026-10-24" }))).toBe(true);
  expect(isSampleSleepNight(state, night())).toBe(false);
  state.links = [{ provider: "oura", linked: true, status: "stub" }];
  expect(isSampleSleepNight(state, night())).toBe(true);
});

it("shows actual daily measurements and leaves absent or future measurements as gaps",()=>{
 const state=freshState(now); state.dailyHealth=[{provider:"garmin",day:"2026-10-24",steps:5432,restingHr:52,hrv:48},{provider:"oura",day:"2026-10-25",steps:99999}];
 const metrics=homeHealthMetrics(state,now);
 expect(metrics.slice(1).map(r=>r.value)).toEqual(["5,432","52","48"]);
 expect(metrics[1].history.at(-1)).toBe(5432);
 expect(metrics[1].detail).toContain("Garmin");
});

it("builds 7-day health corridor chart model identifying points under, in, or over corridor", () => {
  const hrvMetric = {
    id: "hrv" as const,
    name: "HRV",
    value: "54",
    unit: "ms",
    context: "Today",
    detail: "Garmin · recorded 2026-10-24",
    history: [72, 70, 58, null, 65, 85, 54],
    baselineHistory: [62, 65, 68, 72, 75, 80, 82],
  };
  const chart = buildHealth7DayCorridorModel(hrvMetric, now);
  expect(chart.points).toHaveLength(7);
  expect(chart.baselineLow).toBe(62);
  expect(chart.baselineHigh).toBe(82);
  expect(chart.formattedRange).toBe("62 ms–82 ms");
  expect(chart.points[6].dayLabel).toBe("Sat");
  expect(chart.points[6].position).toBe("under"); // 54 < 62
  expect(chart.points[2].position).toBe("under"); // 58 < 62
  expect(chart.points[0].position).toBe("in"); // 72 is in 62..82
  expect(chart.points[5].position).toBe("over"); // 85 > 82
  expect(chart.points[3].position).toBe("missing"); // null
  expect(chart.hasUnder).toBe(true);
  expect(chart.corridorAreaPath).toContain("M 44,");
  expect(chart.yTicks.length).toBeGreaterThanOrEqual(3);
  expect(chart.yTicks[0]!.value).toBeLessThanOrEqual(54);
  expect(chart.yTicks.at(-1)!.value).toBeGreaterThanOrEqual(85);
  expect(chart.lineSegments.length).toBeGreaterThan(0);
});

it("withholds the baseline without seven prior readings", () => {
  const metric = homeHealthMetrics(freshState(now), now)[3]!;
  const chart = buildHealth7DayCorridorModel({...metric,history:[40,41,42,43,44,45,46]},now);
  expect(chart.hasBaseline).toBe(false);
  expect(chart.points.every(p=>p.position === "unavailable")).toBe(true);
  expect(chart.hasUnder).toBe(false);
  const withWeek = buildHealth7DayCorridorModel({...metric,history:[40,41,42,43,44,45,46]},now,{weekCorridorFallback:true});
  expect(withWeek.hasBaseline).toBe(true);
  expect(withWeek.points.some(p=>p.position==="in")).toBe(true);
  expect(getHealthMetricCorridor("hrv",[10,20,30])).toBeNull();
  expect(getHealthMetricCorridor("hrv",[20,21,22,23,24,25,26])?.high).toBe(26);
});

it("places identical edge markers on sleep and steps arcs and corridor markers on RHR and HRV", () => {
  const base = homeHealthMetrics(freshState(now), now);
  const sleepGauge = homeHealthGauge({ ...base[0]!, history: [360, 420, 480, 420, 390, 450, 240] });
  expect(sleepGauge.mode).toBe("goal");
  expect(sleepGauge.status).toBe("goal");
  expect(sleepGauge.fraction).toBe(0.5); // 240 / 480
  expect(sleepGauge.fill).toBeTruthy();
  expect(sleepGauge.corridorArc).toBeNull();
  expect(sleepGauge.marker).toMatchObject({ fraction: 0.5, inCorridor: true });
  expect(sleepGauge.marker!.x).toBeCloseTo(72, 1);
  expect(sleepGauge.marker!.y).toBeLessThan(30);

  const stepsGauge = homeHealthGauge({ ...base[1]!, history: [5000, 12000] });
  expect(stepsGauge.mode).toBe("goal");
  expect(stepsGauge.fraction).toBe(1); // capped at 10,000 goal
  expect(stepsGauge.marker).toMatchObject({ fraction: 1, inCorridor: true });
  expect(stepsGauge.marker!.x).toBeGreaterThan(72);

  const missingSleepGauge = homeHealthGauge({ ...base[0]!, history: [] });
  expect(missingSleepGauge.marker).toBeNull();

  const rhrWithHistory = homeHealthGauge({
    ...base[2]!,
    baselineHistory: [48, 49, 50, 51, 52, 53, 54],
    history: [50, 51, 52, 51, 50, 49, 51],
  });
  expect(rhrWithHistory.mode).toBe("corridor");
  expect(rhrWithHistory.status).toBe("corridor");
  expect(rhrWithHistory.hasBaseline).toBe(true);
  expect(rhrWithHistory.corridorArc).toBeTruthy();
  expect(rhrWithHistory.fill).toBeNull();
  expect(rhrWithHistory.marker?.inCorridor).toBe(true);

  const rhrAtLow = homeHealthGauge({
    ...base[2]!,
    baselineHistory: [48, 49, 50, 51, 52, 53, 54],
    history: [48],
  });
  const rhrAtHigh = homeHealthGauge({
    ...base[2]!,
    baselineHistory: [48, 49, 50, 51, 52, 53, 54],
    history: [54],
  });
  const spanFraction = rhrAtHigh.marker!.fraction - rhrAtLow.marker!.fraction;
  expect(spanFraction).toBeGreaterThanOrEqual(0.45);
  expect(spanFraction).toBeLessThanOrEqual(0.65);

  const outlierStable = homeHealthGauge({
    ...base[2]!,
    baselineHistory: [48, 49, 50, 51, 52, 53, 54],
    history: [38, 51, 52, 51, 50, 49, 62],
  });
  expect(outlierStable.corridorArc).toBe(rhrWithHistory.corridorArc);
  expect(outlierStable.marker?.inCorridor).toBe(false);

  const insufficient = homeHealthGauge({ ...base[3]!, baselineHistory: [60, 62], history: [64, 65] });
  expect(insufficient.status).toBe("insufficient-history");
  expect(insufficient.hasBaseline).toBe(false);
  expect(insufficient.corridorArc).toBeNull();
  expect(insufficient.marker).toBeNull();

  const missing = homeHealthGauge({ ...base[3]!, baselineHistory: [48, 49, 50, 51, 52, 53, 54], history: [50, null] });
  expect(missing.status).toBe("missing");
  expect(missing.corridorArc).toBeTruthy();
  expect(missing.marker).toBeNull();
});
