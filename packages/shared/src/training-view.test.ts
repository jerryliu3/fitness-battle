import { describe, expect, it } from "vitest";
import { freshState, reduceCompete } from "./compete/engine";
import { dayKey } from "./period";
import {
  clampTrainingAnchor,
  earliestDataDate,
  effortPointProgress,
  sessionStageModel,
  trainingAtlas,
  trainingBuckets,
  trainingComparison,
  trainingRangeNavigation,
  trainingYearAnchor,
  trainingSportChoicesWithData,
  isAllTrainingSports,
  toggleTrainingSports,
  normalizeTrainingSports,
} from "./training-view";
import type { Activity } from "./compete/sports";
const activity=(id:string,startedAt:string,extra:Partial<Activity>={}):Activity=>({id,startedAt,sport:"running",distanceM:1609.344,movingSec:1800,avgHr:null,source:"strava",verified:true,provenance:"recorded",disposition:"counted",...extra});
describe("training calendar presentation",()=>{
 it("uses Eastern days across the fall DST repeat, including both occurrences exactly once",()=>{
  const now=new Date("2026-11-02T04:59:00Z"), rows=[activity("a","2026-11-01T05:30:00Z"),activity("b","2026-11-01T06:30:00Z")];
  const weeks=trainingBuckets(rows,"all","week",now,now);
  expect(weeks).toHaveLength(7);expect(weeks[6]!.sessions).toBe(2);expect(Date.parse(weeks[6]!.end)-Date.parse(weeks[6]!.start)).toBe(25*3600000);
  const sunday=trainingAtlas(rows,"all",now,now).find(d=>d.day==="2026-11-01")!;
  expect(sunday.movingSec).toBe(3600);expect(sunday.activityIds).toEqual(["a","b"]);
 });
 it("clips month weeks at month boundaries and groups years into twelve real months",()=>{
  const now=new Date("2026-10-21T12:00:00Z"), rows=[activity("before","2026-10-01T03:59:59Z"),activity("inside","2026-10-01T04:00:00Z"),activity("end","2026-11-01T03:59:59Z")];
  const month=trainingBuckets(rows,"running","month",now,new Date("2026-11-03T12:00:00Z"));
  expect(month[0]!.start).toBe("2026-10-01T04:00:00.000Z");expect(month.at(-1)!.end).toBe("2026-11-01T04:00:00.000Z");expect(month.reduce((sum,b)=>sum+b.sessions,0)).toBe(2);
  const year=trainingBuckets(rows,"all","year",now,new Date("2026-11-03T12:00:00Z"));expect(year).toHaveLength(12);expect(year[9]!.sessions).toBe(2);expect(year[8]!.sessions).toBe(1);
 });
 it("detects a full sport set without treating duplicates as all sports",()=>{
  expect(isAllTrainingSports(["running","cycling","walking","strength"])).toBe(true);
  expect(isAllTrainingSports(["running","cycling","walking","walking"])).toBe(false);
  expect(toggleTrainingSports(["running","cycling"], "walking")).toEqual(["running","cycling","walking"]);
  expect(toggleTrainingSports(["running"], "running")).toEqual(["running","cycling","walking","strength"]);
  expect(toggleTrainingSports(["running","cycling","walking","strength"], "running")).toEqual(["running"]);
  expect(normalizeTrainingSports(["walking","running","running"])).toEqual(["running","walking"]);
 });
 it("filters by multi-sport selection the same as a single sport or all",()=>{
  const now=new Date("2026-10-21T12:00:00Z"), at="2026-10-20T12:00:00Z";
  const rows=[activity("run",at),activity("ride",at,{sport:"cycling"}),activity("walk",at,{sport:"walking"})];
  const week=(sport: Parameters<typeof trainingBuckets>[1])=>trainingBuckets(rows,sport,"week",now,now).reduce((sum,b)=>sum+b.sessions,0);
  expect(week("all")).toBe(3);
  expect(week(["running","cycling"])).toBe(2);
  expect(week(["strength"])).toBe(0);
 });
 it("excludes sample, future, pending and excluded rows and preserves sport and track eligibility",()=>{
  const now=new Date("2026-10-21T12:00:00Z"), at="2026-10-20T12:00:00Z";
  const rows=[activity("real",at),activity("manual",at,{source:"manual",provenance:"manual",verified:false}),activity("strength",at,{sport:"strength"}),activity("excluded",at,{disposition:"excluded"}),activity("sample",at,{provenance:"demo"}),activity("pending",at,{disposition:"pending"}),activity("future","2026-10-22T12:00:00Z")];
  const total=(sport:"running"|"all",track:"open"|"verified")=>trainingBuckets(rows,sport,"week",now,now,track).reduce((sum,b)=>sum+b.sessions,0);
  expect(total("all","open")).toBe(3);expect(total("running","open")).toBe(2);expect(total("running","verified")).toBe(1);
 });
 it("pads a Monday-first month without making future days look completed",()=>{
  const now=new Date("2026-10-21T12:00:00Z"), cells=trainingAtlas([],"all",now,now);
  expect(cells.length%7).toBe(0);expect(cells[0]!.day).toBe("2026-09-28");expect(cells.find(d=>d.day==="2026-10-22")!.future).toBe(true);expect(cells.every(d=>d.intensity===0)).toBe(true);
 });
 it("totals hours across unlike sports without summing their distance into the session hero",()=>{
  const model=sessionStageModel([activity("ride","2026-10-21T10:00:00Z",{sport:"cycling",movingSec:3600}),activity("run","2026-10-21T09:00:00Z")]);
  expect(model.movingSec).toBe(5400);expect(model.sessions).toBe(2);expect(model.rows[0]!.id).toBe("run");
 });
});
describe("next Effort Score point",()=>{
 const now=new Date("2026-10-21T12:00:00Z");
 const joined=()=>reduceCompete(freshState(now),{type:"opt-in",sport:"running",now:"2026-10-21T09:00:00Z"});
 it("shows live rank progress from native volume for both tracks",()=>{
  let state=joined();state=reduceCompete(state,{type:"apply-sync",provider:"garmin",activities:[{id:"today",sport:"running",startedAt:now.toISOString(),movingSec:3600,distanceM:7.3*1609.344,avgHr:145,source:"garmin",provenance:"imported",verified:false,disposition:"counted"}],now:now.toISOString()});
  const model=effortPointProgress(state,"running","open",now)!;
  expect(model.earned).toBeGreaterThan(0);expect(model.remaining).toBe(1250-model.score%1250);expect(model.fraction).toBeCloseTo((model.score%1250)/1250);
  expect(effortPointProgress(state,"running","verified",now)?.score).toBe(model.score);
 });
 it("recomputes the live preview when activity is excluded without changing official score",()=>{
  const state=reduceCompete(joined(),{type:"apply-sync",provider:"garmin",activities:[{id:"today",sport:"running",startedAt:now.toISOString(),movingSec:3600,distanceM:7.3*1609.344,avgHr:145,source:"garmin",provenance:"imported",verified:false,disposition:"counted"}],now:now.toISOString()});
  const removed=reduceCompete(state,{type:"set-disposition",activityId:"today",disposition:"excluded",now:now.toISOString()});
  const model=effortPointProgress(removed,"running","open",now)!;expect(model.earned).toBe(0);expect(model.score).toBe(0);expect(removed.ratings).toEqual(state.ratings);
 });
 it("does not display an earning target for inactive, future or ended rounds",()=>{
  expect(effortPointProgress(freshState(now),"running","open",now)).toBeNull();
  const state=joined();expect(effortPointProgress(state,"running","open",new Date(state.enrollments[0]!.weekEnd))).toBeNull();
  expect(effortPointProgress(state,"running","open",new Date("2026-10-18T12:00:00Z"))).toBeNull();
 });
});

it("labels partial comparisons against full prior periods and never invents a zero baseline percentage",()=>{
 const now=new Date("2026-10-22T12:00:00Z");
 expect(trainingComparison([],"all","week",now,now).percent).toBeNull();
 expect(trainingComparison([],"all","week",now,now).label).toBe("No activity in previous week");
});

it("compares actual eligible hours and keeps the selected sport and prior timeframe",()=>{
 const now=new Date("2026-10-22T12:00:00Z");
 const rows=[activity("current","2026-10-20T12:00:00Z",{movingSec:3600}),activity("prior","2026-10-18T12:00:00Z"),activity("sample","2026-10-20T12:00:00Z",{provenance:"demo"}),activity("future","2026-10-25T12:00:00Z")];
 const comparison=trainingComparison(rows,"running","week",now,now);
 expect(comparison.total).toBe(3600);expect(comparison.prior).toBe(1800);expect(comparison.percent).toBe(100);expect(comparison.label).toBe("↑ 100% vs all of previous week");
 expect(trainingComparison(rows,"cycling","week",now,now).percent).toBeNull();
});

it("anchors the annual atlas on the Eastern calendar year, not UTC midnight", () => {
  const now = new Date("2026-01-01T04:30:00Z"); // Dec 31, 2025 in Eastern
  const utcMidnight = new Date(Date.UTC(2026, 0, 1));
  const rows = [activity("prior-year", "2025-06-15T16:00:00Z"), activity("this-year", "2026-06-15T16:00:00Z")];
  const through = new Date("2026-11-10T17:00:00Z");
  expect(dayKey(utcMidnight)).toBe("2025-12-31");
  expect(dayKey(trainingYearAnchor(now))).toBe("2025-01-01");
  expect(dayKey(trainingYearAnchor(through))).toBe("2026-01-01");
  const year2026 = trainingBuckets(rows, "all", "year", trainingYearAnchor(through), through);
  expect(year2026[5]!.sessions).toBe(1);
  expect(trainingRangeNavigation(trainingYearAnchor(through), earliestDataDate({ ...freshState(through), activities: rows }, through), through, "year").nextAllowed).toBe(false);
  const year2025 = trainingBuckets(rows, "all", "year", utcMidnight, through);
  expect(year2025[5]!.sessions).toBe(1);
  expect(year2025[5]!.start.startsWith("2025-")).toBe(true);
});

describe("training date boundaries & navigation limiting", () => {
  const now = new Date("2026-10-23T16:00:00Z");

  it("defaults earliestDataDate to null when no activities exist", () => {
    const state = freshState(now);
    expect(earliestDataDate(state, now)).toBeNull();
  });

  it("identifies earliestDataDate from activities, settled weeks, or record attempts without account creation date", () => {
    const state = freshState(now);
    state.activities = [
      activity("recent", "2026-10-20T12:00:00Z"),
      activity("old", "2025-06-14T08:00:00Z"),
      activity("uncounted", "2024-01-01T00:00:00Z", { disposition: "excluded" }),
    ];
    expect(earliestDataDate(state, now)?.toISOString()).toBe("2025-06-14T08:00:00.000Z");

    // Settled period result older than activities
    state.periodResults = [{
      id: "old-week",
      periodStart: "2025-01-06T05:00:00Z",
      periodEnd: "2025-01-13T05:00:00Z",
      sport: "running",
      track: "open",
      place: 1,
      fieldSize: 5,
      effort: 10,
      distanceM: 5000,
      movingSec: 1800,
      eloBefore: 1000,
      eloAfter: 1020,
      frozen: false,
      settledAt: "2025-01-13T05:00:00Z",
    }];
    expect(earliestDataDate(state, now)?.toISOString()).toBe("2025-01-06T05:00:00.000Z");
  });

  it("limits navigation arrows at the boundaries of earliest data and now", () => {
    const earliest = new Date("2026-08-10T12:00:00Z"); // August 10, 2026

    // Year range: both anchor and earliest are 2026 -> prev not allowed, next not allowed
    const yearNav = trainingRangeNavigation(now, earliest, now, "year");
    expect(yearNav.prevAllowed).toBe(false);
    expect(yearNav.nextAllowed).toBe(false);

    // Month range: October 2026 vs August 2026
    const monthNavAtNow = trainingRangeNavigation(now, earliest, now, "month");
    expect(monthNavAtNow.prevAllowed).toBe(true);
    expect(monthNavAtNow.nextAllowed).toBe(false);

    const monthNavAtEarliest = trainingRangeNavigation(earliest, earliest, now, "month");
    expect(monthNavAtEarliest.prevAllowed).toBe(false);
    expect(monthNavAtEarliest.nextAllowed).toBe(true);

    // Week range: week of Oct 19 vs week of Aug 10
    const weekNavAtNow = trainingRangeNavigation(now, earliest, now, "week");
    expect(weekNavAtNow.prevAllowed).toBe(true);
    expect(weekNavAtNow.nextAllowed).toBe(false);

    const weekNavAtEarliest = trainingRangeNavigation(earliest, earliest, now, "week");
    expect(weekNavAtEarliest.prevAllowed).toBe(false);
    expect(weekNavAtEarliest.nextAllowed).toBe(true);
  });

  it("clamps anchors into the valid [earliest, now] range", () => {
    const earliest = new Date("2026-08-10T12:00:00Z");
    const wayPast = new Date("2024-01-01T00:00:00Z");
    const wayFuture = new Date("2028-01-01T00:00:00Z");

    expect(clampTrainingAnchor(wayPast, earliest, now, "month")).toBe(earliest);
    expect(clampTrainingAnchor(wayFuture, earliest, now, "month")).toBe(now);
    expect(clampTrainingAnchor(wayPast, earliest, now, "year")).toBe(earliest);
    expect(clampTrainingAnchor(wayPast, earliest, now, "week")).toBe(earliest);
  });

  it("anchors account history at signup or up to ninety days of imported data", () => {
    const state = freshState(now);
    state.activities = [activity("old", "2025-06-14T08:00:00Z")];
    expect(earliestDataDate(state, now, "2026-10-01T12:00:00Z")?.toISOString()).toBe("2026-07-03T04:00:00.000Z");

    state.activities = [activity("imported", "2026-09-20T12:00:00Z")];
    expect(earliestDataDate(state, now, "2026-10-01T12:00:00Z")?.toISOString()).toBe("2026-09-20T04:00:00.000Z");

    const empty = freshState(now);
    empty.effortScoreEvents = [{ id: "e1", sport: "running", track: "open", occurredAt: "2026-09-10T12:00:00Z", scoreBefore: 1000, scoreAfter: 1010 }];
    expect(earliestDataDate(empty, now)?.toISOString()).toBe("2026-09-10T12:00:00.000Z");
    expect(earliestDataDate(empty, now, "2026-10-01T12:00:00Z")?.toISOString()).toBe("2026-09-10T04:00:00.000Z");
  });
});

describe("trainingSportChoicesWithData", () => {
  it("lists only sports with moving time and adds All sports when multiple qualify", () => {
    const rows = [
      activity("run", "2026-10-01T12:00:00Z", { sport: "running" }),
      activity("ride", "2026-10-02T12:00:00Z", { sport: "cycling" }),
    ];
    expect(trainingSportChoicesWithData(rows).map((choice) => choice.value)).toEqual(["all", "running", "cycling"]);
    expect(trainingSportChoicesWithData([rows[0]!]).map((choice) => choice.value)).toEqual(["running"]);
    expect(trainingSportChoicesWithData([])).toEqual([]);
  });
});
