import { expect, it } from "vitest";
import { encodePolyline, freshState, type Activity, type CompetitionReplay, type PeriodResult, type SportId } from "@fitness-battle/shared";
import { coverPaths, irisPairs, linePosition, postEdition, postField, postSleep, postTraining } from "./overtaek-post-data";

const window = { periodStart: "2026-10-26T04:00:00Z", periodEnd: "2026-11-02T05:00:00Z" };
const periodResult = (sport: SportId, overrides?: Partial<PeriodResult>): PeriodResult => ({
  ...window, sport, id: sport, track: sport === "running" ? "verified" : "open", place: 1, fieldSize: 3, effort: 1,
  distanceM: 5000, movingSec: 1200, eloBefore: 1000, eloAfter: 1000, frozen: false, settledAt: window.periodEnd,
  ...overrides,
});
const workout = (id: string, startedAt: string, changes?: Partial<Activity>): Activity => ({
  id, sport: "running", startedAt, distanceM: 5000, movingSec: 1200, avgHr: null, source: "strava", verified: true, ...changes,
});

it("builds one chapter per settled or enrolled event, including the fifth sleep chapter", () => {
  const state = { ...freshState(), primary: "cycling" as const, healthResults: [
    { ...window, id: "sleep", metric: "sleep" as const, place: 1, fieldSize: 1, score: 82.3, eloBefore: 1000, eloAfter: 1000, settledAt: window.periodEnd },
  ], enrollments: [
    { sport: "strength" as const, waveStart: window.periodStart, weekEnd: window.periodEnd, peerIds: [], syntheticIds: [], capacity: 8, autoEnrollNext: false },
  ] };
  const results = (["running", "cycling", "walking"] as const).map(sport => periodResult(sport));
  for (let count = 0; count <= 3; count++) {
    const edition = postEdition(state, results.slice(0, count), window);
    expect(edition.events).toHaveLength(count + 2);
  }
  const edition = postEdition(state, results, window);
  expect(edition.events.map(event => event.sport)).toEqual(["cycling", "running", "walking", "strength", "sleep"]);
  const sleep = edition.events.find(event => event.sport === "sleep")!;
  expect(postSleep(state, sleep)).toMatchObject({ score: 82.3, fieldSize: 1, place: 1 });
  expect(postEdition(freshState(), [], window).events).toEqual([]);
});

it("unions overlapping moving time across sports, deduplicates devices, and splits at midnight through DST", () => {
  const state = { ...freshState(), activities: [
    workout("run", "2026-11-01T03:50:00Z"),
    workout("watch", "2026-11-01T03:50:25Z", { source: "apple_health" }),
    workout("strength", "2026-11-01T04:00:00Z", { sport: "strength", distanceM: 0, movingSec: 1800 }),
    workout("outside", window.periodEnd),
    workout("excluded", "2026-11-01T12:00:00Z", { disposition: "excluded" }),
  ] };
  const data = postTraining(state, window);
  expect(data.days.map(day => day.minutes)).toEqual([0, 0, 0, 0, 0, 10, 30]);
  expect(data).toMatchObject({ minutes: 40, sessionCount: 2, longest: 30, activeDays: 2 });
  const westOfDateLine = postTraining({ ...state, timezone: "Pacific/Kiritimati" }, window);
  expect(westOfDateLine.days).toHaveLength(8);
  expect(westOfDateLine.minutes).toBe(40);
  expect(new Set(westOfDateLine.days.map(day => day.date)).size).toBe(8);
});

it("creates bounded mixed artwork from recorded input and keeps open GPS endpoints", () => {
  const state = { ...freshState(), activities: [
    workout("gps", "2026-10-28T12:00:00Z", { summaryPolyline: encodePolyline([[-73.9, 40.7], [-73.94, 40.75], [-73.98, 40.73]]) }),
    workout("strength", "2026-10-29T12:00:00Z", { sport: "strength", distanceM: 0 }),
  ] };
  const data = postTraining(state, window);
  const paths = coverPaths(data, window.periodStart);
  expect(paths.map(path => path.gps)).toEqual([true, false]);
  expect(paths[0]?.points[0]).toEqual([150, 150]);
  expect(coverPaths(data, window.periodStart)).toEqual(paths);
  for (const path of paths) {
    expect(path.points.every(([x, y]) => Math.hypot(x - 150, y - 150) <= 148.01)).toBe(true);
    expect(linePosition(path.points, path.distances, 0).position).toEqual(path.points[0]);
    const endpoint = linePosition(path.points, path.distances, 1).position;
    expect(endpoint[0]).toBeCloseTo(path.points.at(-1)![0]);
    expect(endpoint[1]).toBeCloseTo(path.points.at(-1)![1]);
    expect(endpoint).not.toEqual(path.points[0]);
  }
  expect(coverPaths(postTraining(freshState(), window), window.periodStart)).toEqual([]);
});

it("keeps each populated day represented when aggregating long weeks", () => {
  expect(irisPairs([0, 2, 35, 0, 4])).toEqual([0, 2, 35, 0, 4]);
  const pairs = irisPairs([0, 1, 5000, 3, 0, 20, 1]);
  expect(pairs.reduce((sum, value) => sum + value, 0)).toBe(240);
  expect(pairs.map(Boolean)).toEqual([false, true, true, true, false, true, true]);
});

const result = periodResult("running");
const ledger: CompetitionReplay = {
  ...result, through: window.periodEnd, scope: "field",
  athletes: [{ id: "me", name: "Me", you: true }, { id: "two", name: "Sam", you: false }, { id: "three", name: "Jo", you: false }],
  events: [
    { id: "1", athleteId: "me", at: "2026-10-26T10:00:00Z", distanceM: 5000, movingSec: 1200, effort: 1 },
    { id: "2", athleteId: "two", at: "2026-10-27T10:00:00Z", distanceM: 5000, movingSec: 1200, effort: 1 },
    { id: "3", athleteId: "three", at: "2026-10-28T10:00:00Z", distanceM: 3200, movingSec: 1200, effort: 1 },
  ],
};

it("preserves tied positions, active field totals, and archive authority", () => {
  const state = { ...freshState(), units: "metric" as const };
  const chapter = { ...result, result };
  const field = postField(state, chapter, ledger, [], false);
  expect(field.defaultStory).toBe("Podium");
  expect(field.podium.map(row => row.place)).toEqual([1, 1, 3]);
  expect(field.format(field.fieldTotal)).toBe("13.2 km");
  const mismatched = postField(state, { ...chapter, result: { ...result, distanceM: 7000 } }, ledger, [], false);
  expect(mismatched.stories).toEqual(["Together"]);
  expect(mismatched.personalValue).toBe(7);
  const blocked = postField(state, chapter, ledger, ["three"], false);
  expect(blocked.fieldTotal).toBe(10);
});

it("centers the cooperative story for missing or bottom results and omits incomplete history", () => {
  const state = { ...freshState(), units: "metric" as const };
  const absent = { ...result, distanceM: 0, movingSec: 0, effort: 0, place: 3 };
  const field = postField(state, { ...absent, result: absent }, { ...ledger, events: ledger.events.slice(1) }, [], false);
  expect(field.personalValue).toBeNull();
  expect(field.place).toBeNull();
  expect(field.fieldTotal).toBe(8.2);
  expect(field.defaultStory).toBe("Together");
  const bottom = { ...result, distanceM: 100, place: 3 };
  const last = postField(state, { ...bottom, result: bottom }, { ...ledger, events: [{ ...ledger.events[0]!, distanceM: 100 }, ...ledger.events.slice(1)] }, [], false);
  expect(last.defaultStory).toBe("Together");
  const offline = postField(state, { ...result, result }, null, [], false);
  expect(offline.stories).toEqual(["Together"]);
  expect(offline.replayAvailable).toBe(false);
  expect(offline.fieldAvailable).toBe(false);
});

it("chooses a recorded comeback and keeps exact large step scores", () => {
  const steps = periodResult("walking", { distanceM: 0, movingSec: 0, effort: 1023400, place: 2 });
  const state = freshState();
  const entry = (id: string, athleteId: string, day: number, effort: number) =>
    ({ id, athleteId, at: `2026-10-${day}T13:00:00Z`, distanceM: 0, movingSec: 0, effort });
  const field = postField(state, { ...steps, result: steps }, {
    ...ledger, ...steps, events: [
      entry("a", "me", 26, 100000), entry("b", "two", 26, 1100000), entry("c", "three", 26, 300000),
      entry("d", "me", 30, 923400),
    ],
  }, [], false);
  expect(field.defaultStory).toBe("Field Chronicle");
  expect(field.gain).toBe(1);
  expect(field.format(field.personalValue!)).toBe("1,023,400 steps");
});

it("uses daily step records for cover art without turning them into sessions or minutes", () => {
  const state = { ...freshState(), dailyHealth: [{ day: "2026-10-27", steps: 4200, provider: "apple_health" as const }] };
  const training = postTraining(state, window);
  expect(coverPaths(training, window.periodStart).map(route => route.gps)).toEqual([false]);
  expect(training).toMatchObject({ sessionCount: 0, activeDays: 0, minutes: 0 });
});

it("keeps one stable chapter per sport across alternate tracks, timestamp encodings, and late settlement", () => {
  const running = periodResult("running");
  const otherWeek = periodResult("cycling", { id: "older", periodEnd: "2026-10-26T04:00:00Z" });
  const open = { ...running, id: "open", track: "open" as const, periodEnd: "2026-11-02T00:00:00-05:00" };
  const state = { ...freshState(), periodResults: [otherWeek], enrollments: [
    { sport: "running" as const, waveStart: running.periodStart, weekEnd: running.periodEnd, peerIds: [], syntheticIds: [], capacity: 8, autoEnrollNext: false },
  ] };
  const pending = postEdition(state, [], window).events[0];
  expect(pending?.result).toBeUndefined();
  const edition = postEdition(state, [open, running, otherWeek], window);
  expect(edition.events).toHaveLength(1);
  expect(edition.events[0]).toMatchObject({ id: pending?.id, track: "verified", result: running });
});

it("ranks raw totals before unit conversions and rejects a replay from a different wave", () => {
  const state = { ...freshState(), units: "metric" as const };
  const archived = { ...result, distanceM: 300 };
  const chapter = { ...archived, result: archived };
  const first = { ...ledger.events[0]!, distanceM: 100 };
  const replay = { ...ledger, events: [first,
    { ...first, id: "self-second", distanceM: 200 },
    { ...ledger.events[1]!, distanceM: 300 },
  ] };
  const field = postField(state, chapter, replay, [], false);
  expect(field.podium.map(row => row.place)).toEqual([1, 1]);
  expect(field.fieldTotal).toBe(0.6);
  const stale = postField(state, chapter, { ...replay, track: "open" }, [], false);
  expect(stale.fieldAvailable).toBe(false);
  expect(stale.replayAvailable).toBe(false);
});

it("distinguishes a validated zero result from missing activity without offering an empty replay", () => {
  const state = { ...freshState(), units: "metric" as const };
  const zero = { ...result, distanceM: 0, effort: 0, movingSec: 0 };
  const chapter = { ...zero, result: zero };
  const entry = { ...ledger.events[0]!, distanceM: 0, effort: 0, movingSec: 0 };
  expect(postField(state, chapter, { ...ledger, events: [entry] }, [], false)).toMatchObject({
    personalValue: 0, place: null, replayAvailable: false,
  });
  expect(postField(state, chapter, { ...ledger, events: [{ ...entry, effort: -1 }] }, [], false).personalValue).toBeNull();
});
