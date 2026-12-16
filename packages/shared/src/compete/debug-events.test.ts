import { localCompetitionReplay } from "../competition-replay";
import { describe, expect, it } from "vitest";
import {
  arenaBaselineStorageKey,
  formatArenaOvertakeStatus,
  readArenaBaseline,
  reconcileArenaOvertake,
  stepArenaOvertake,
  type ArenaSceneLane,
} from "../arena-view";
import { buildArenaModel, competePeriodWindow } from "../phone-views";
import { applyDebugEvent, canAccessDebugMenu, DEBUG_EVENT_OPTIONS } from "./debug-events";
import { competeNow, freshState } from "./engine";
import { competitionTrack, type CompeteState } from "./sports";
import { roundReveal } from "./round-reveal";
import { initialsFromName } from "./track";

function pinnedState(iso: string): CompeteState {
  return { ...freshState(new Date(iso)), demoNow: iso };
}

function sceneLanesFromState(state: ReturnType<typeof freshState>) {
  const now = competeNow(state);
  const arena = buildArenaModel(state, now, competitionTrack(state.primary), state.primary);
  const periodStart = competePeriodWindow(state, now, state.primary).startsAt.toISOString();
  const lanes: ArenaSceneLane[] = arena.lanes.filter((l) => !l.ghost).map((l) => ({
    id: l.id,
    name: l.name,
    initials: initialsFromName(l.name),
    value: l.values[2],
    you: l.you,
  }));
  return { lanes, periodStart, unit: arena.unit };
}

describe("applyDebugEvent", () => {
  it("deregisters the selected sport without changing recorded activities", () => {
    const input = applyDebugEvent(pinnedState("2026-10-21T15:00:00.000Z"), "sync-activity").state;
    const result = applyDebugEvent(input, "deregister-sport");
    expect(result.state.ratings.find(r => r.sport === input.primary)?.optedIn).toBe(false);
    expect(result.state.activities).toEqual(input.activities);
    expect(input.ratings.find(r => r.sport === input.primary)?.optedIn).toBe(true);
  });
  it("exposes all four primary UI event mechanisms", () => {
    expect(DEBUG_EVENT_OPTIONS.map((o) => o.id)).toEqual(["deregister-sport", "sync-activity", "sync-combo", "overtake", "overtake-combo", "overtaken", "week-closing", "running-replay", "cycling-replay"]);
  });

  it("simulates a new synced activity with forward Arena movement and Today reveal", () => {
    const result = applyDebugEvent(pinnedState("2026-10-21T15:00:00.000Z"), "sync-activity", "guest", 1);
    expect(result.targetRoute).toBe("/today");
    expect(result.revealStopKey).toMatch(/^today:/);
    expect(result.state.activities[0]?.verified).toBe(true);
    const { lanes, periodStart, unit } = sceneLanesFromState(result.state);
    const prev = readArenaBaseline(result.baselines[arenaBaselineStorageKey("guest", result.state.primary, competitionTrack(result.state.primary))] ?? null, periodStart, unit);
    const plan = reconcileArenaOvertake(lanes, prev);
    expect(plan?.hasOvertake).toBe(false);
    expect(plan!.youAfter).toBeGreaterThan(plan!.youBefore);
  });

  it("simulates overtaking and getting overtaken on consecutive triggers", () => {
    let current = pinnedState("2026-10-21T15:00:00.000Z");
    for (let step = 1; step <= 4; step += 1) {
      const result = applyDebugEvent(current, "overtake", "guest", step);
      const { lanes, periodStart, unit } = sceneLanesFromState(result.state);
      const prev = readArenaBaseline(result.baselines[arenaBaselineStorageKey("guest", result.state.primary, competitionTrack(result.state.primary))] ?? null, periodStart, unit);
      const plan = reconcileArenaOvertake(lanes, prev);
      expect(plan?.hasOvertake).toBe(true);
      expect(plan!.rankAfter).toBeLessThan(plan!.rankBefore);
      current = result.state;
    }

    for (let step = 1; step <= 4; step += 1) {
      const result = applyDebugEvent(current, "overtaken", "guest", step);
      const { lanes, periodStart, unit } = sceneLanesFromState(result.state);
      const prev = readArenaBaseline(result.baselines[arenaBaselineStorageKey("guest", result.state.primary, competitionTrack(result.state.primary))] ?? null, periodStart, unit);
      const plan = reconcileArenaOvertake(lanes, prev);
      expect(plan?.passedByIds?.length).toBeGreaterThanOrEqual(1);
      expect(plan!.rankAfter).toBeGreaterThan(plan!.rankBefore);
      expect(formatArenaOvertakeStatus(plan!, stepArenaOvertake(plan!, 0.5, 6), unit).headline).toMatch(/making a move/);
      expect(formatArenaOvertakeStatus(plan!, null, unit).detail).toMatch(/passed/);
      current = result.state;
    }
  });

  it("simulates week closing with a settled period result ready for RoundTakeover", () => {
    const result = applyDebugEvent(pinnedState("2026-10-21T15:00:00.000Z"), "week-closing", "guest", 1);
    expect(result.targetRoute).toBe("/arena?results=latest");
    const reveal = roundReveal(result.state);
    expect(reveal?.results[0]?.distanceM).toBeGreaterThan(0);
  });
});

it("provides a multi-pass sync fixture with two inspectable GPS routes", () => {
  const result = applyDebugEvent(pinnedState("2026-10-24T18:00:00Z"), "sync-combo", "guest", 2);
  expect(result.state.activities).toHaveLength(2);
  expect(result.state.activities.every(a => a.summaryPolyline && a.detailedPolyline)).toBe(true);
  expect(result.state.activities[0].summaryPolyline).not.toBe(result.state.activities[1].summaryPolyline);
  const { lanes, periodStart, unit } = sceneLanesFromState(result.state);
  const previous = readArenaBaseline(result.baselines[arenaBaselineStorageKey("guest", result.state.primary, competitionTrack(result.state.primary))], periodStart, unit);
  expect(reconcileArenaOvertake(lanes, previous)?.overtakenIds.length).toBeGreaterThanOrEqual(2);
});

it("still passes several rivals when the live week has only just started", () => {
  const result = applyDebugEvent(pinnedState("2026-11-16T05:35:00.000Z"), "sync-combo", "guest", 2);
  const { lanes, periodStart, unit } = sceneLanesFromState(result.state);
  const previous = readArenaBaseline(result.baselines[arenaBaselineStorageKey("guest", result.state.primary, competitionTrack(result.state.primary))], periodStart, unit);
  expect(reconcileArenaOvertake(lanes, previous)?.overtakenIds.length).toBeGreaterThanOrEqual(2);
});

describe("canAccessDebugMenu", () => {
  it("allows everyone in dev builds", () => {
    expect(canAccessDebugMenu(true, null)).toBe(true);
    expect(canAccessDebugMenu(true, { email: "athlete@gmail.com", mode: "supabase" })).toBe(true);
  });

  it("allows alice@example.com, seeded demo accounts, and demo mode in production", () => {
    for (const email of [
      "alice@example.com",
      "ALICE@EXAMPLE.COM",
      " bob@example.com ",
      "carla@example.com",
      "dana@example.com",
      "elena@example.com",
      "marcus@example.com",
      "priya@example.com",
      "test@test.com",
    ]) {
      expect(canAccessDebugMenu(false, { email, mode: "supabase" })).toBe(true);
    }
    expect(canAccessDebugMenu(false, { email: "reviewer@local.test", mode: "demo" })).toBe(true);
  });

  it("blocks signed-out and non-demo production accounts", () => {
    expect(canAccessDebugMenu(false, null)).toBe(false);
    expect(canAccessDebugMenu(false, undefined)).toBe(false);
    expect(canAccessDebugMenu(false, { email: "athlete@gmail.com", mode: "supabase" })).toBe(false);
    expect(canAccessDebugMenu(false, { email: "other@example.com", mode: "supabase" })).toBe(false);
  });
});

it.each(["running", "cycling"] as const)("gives the isolated %s replay fixture timed workouts for everyone", sport => {
  const { state } = applyDebugEvent(pinnedState("2026-10-21T15:00:00Z"), `${sport}-replay`);
  const now = competeNow(state);
  const period = competePeriodWindow(state, now, sport);
  const selection = { sport, track: "verified" as const, periodStart: period.startsAt.toISOString(), periodEnd: period.endsAt.toISOString() };
  const replay = localCompetitionReplay(state, selection, true);
  expect(replay.athletes).toHaveLength(5);
  for (const athlete of replay.athletes) {
    const sessions = replay.events.filter(event => event.athleteId === athlete.id);
    expect(sessions).toHaveLength(6);
    expect(sessions.every(event => event.distanceM > 0 && event.at >= selection.periodStart && event.at < replay.through)).toBe(true);
  }
  expect(localCompetitionReplay(state, selection).events.every(event => event.athleteId === "you")).toBe(true);
});
