import { freshState, type Activity, type SportId } from "@fitness-battle/shared";
import { describe, expect, it } from "vitest";
import { studioEquipment, studioTraining } from "./studio-state";

const now = new Date("2026-12-14T17:00:00Z");
function session(sport: SportId, fields: Partial<Activity> = {}): Activity {
  return {
    id: sport, sport, startedAt: "2026-12-14T14:00:00Z",
    distanceM: 5000, movingSec: 1800, avgHr: null, verified: true, source: "strava",
    ...fields,
  };
}

describe("Personal Studio equipment", () => {
  it.each([
    ["cycling", "running", "cycling", "running"],
    ["running", "running", "running", "running"],
    ["strength", "strength", "strength", "strength"],
    ["walking", "walking", "none", "none"],
  ] as const)("%s preference with a completed %s session", (primary, sport, wall, floor) => {
    const state = { ...freshState(now), primary, onboardingCompleted: true };
    for (const event of [undefined, "cycling", "running", "strength"] as const) {
      expect(studioEquipment(state, [session(sport)], event)).toMatchObject({
        primary: event ?? wall, secondary: floor,
      });
    }
  });

  it("uses neutral equipment until the athlete has relevant preferences or sessions", () => {
    const state = freshState(now);
    expect(studioEquipment(state, [])).toMatchObject({ primary: "none", secondary: "none" });
    for (const event of ["cycling", "running", "strength"] as const) {
      expect(studioEquipment(state, [], event)).toMatchObject({ primary: event, secondary: "none" });
    }
  });

  it("uses the most recent completed training session and ignores unavailable records", () => {
    const running = session("running", { startedAt: "2026-12-14T14:15:00Z" });
    const cycling = session("cycling");
    const state = { ...freshState(now), activities: [
      cycling,
      session("running", { id: "excluded", disposition: "excluded" }),
      session("strength", { id: "ongoing", startedAt: "2026-12-14T16:58:00Z" }),
      session("running", { id: "future", startedAt: "2026-12-14T18:00:00Z" }),
      session("running", { id: "demo", provenance: "demo" }),
      running,
    ] };
    expect(studioTraining(state, now)).toEqual([running, cycling]);
  });
});
