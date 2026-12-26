import { freshState, type Activity, type SportId } from "@fitness-battle/shared";
import { describe, expect, it } from "vitest";
import {
  studioAnchorForPage,
  studioDeckCover,
  studioEquipment,
  studioHeaderMerge,
  studioMetrics,
  studioParallaxDrift,
  studioSceneObscured,
  studioTraining,
} from "./studio-state";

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
    ["cycling", "running", "running", "cycling"],
    ["running", "running", "running", "running"],
    ["strength", "strength", "strength", "strength"],
    ["walking", "walking", "none", "none"],
  ] as const)("%s preference with a completed %s session", (primary, sport, wall, floor) => {
    const state = { ...freshState(now), primary, onboardingCompleted: true };
    for (const event of [undefined, "cycling", "running", "strength"] as const) {
      expect(studioEquipment(state, [session(sport)], event)).toMatchObject({
        primary: wall === "none" ? event ?? wall : wall, secondary: wall === "none" ? "none" : event ?? floor,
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

describe("studioAnchorForPage", () => {
  it("maps each deck page to its world anchor", () => {
    expect(studioAnchorForPage(0)).toBe(3);
    expect(studioAnchorForPage(1)).toBe(1);
    expect(studioAnchorForPage(4)).toBe(2);
    expect(studioAnchorForPage(-2)).toBe(3);
    expect(studioAnchorForPage(99)).toBe(2);
  });
});

describe("v24 studio scroll and layout math", () => {
  it("anchors resting pagination center below the bed at 52% of visible viewport height", () => {
    const metrics = studioMetrics(390, 918, 104);
    expect(metrics.renderHeight).toBeCloseTo(624, 2);
    expect(metrics.heroHeight).toBeCloseTo(624, 2);
    expect(metrics.restDots).toBeCloseTo(918 * 0.52, 2);
    expect(metrics.deckRest).toBeCloseTo(918 * 0.52 - 22, 2);
    expect(metrics.minDeckHeight).toBe(814);
  });

  it("computes gentle 12% parallax capped at 38px and zero when reduced motion is enabled", () => {
    expect(studioParallaxDrift(-15, false)).toBe(0);
    expect(studioParallaxDrift(0, false)).toBe(0);
    expect(studioParallaxDrift(180, false)).toBeCloseTo(21.6, 4);
    expect(studioParallaxDrift(250, false)).toBeCloseTo(30, 4);
    expect(studioParallaxDrift(324, false)).toBe(38);
    expect(studioParallaxDrift(500, false)).toBe(38);
    expect(studioParallaxDrift(180, true)).toBe(0);
  });

  it("computes deck cover, header merge, and obscured state", () => {
    const { deckRest } = studioMetrics(390, 918, 104);

    expect(studioDeckCover(0, deckRest)).toBe(0);
    expect(studioDeckCover(180, deckRest)).toBeGreaterThan(0.7);
    const expandedScroll = deckRest - 104;
    const expandedCover = studioDeckCover(expandedScroll, deckRest);
    expect(expandedCover).toBe(1);

    expect(studioHeaderMerge(0, deckRest, 104)).toBe(0);
    expect(studioHeaderMerge(deckRest - 180, deckRest, 104)).toBe(0);
    expect(studioHeaderMerge(expandedScroll, deckRest, 104)).toBe(1);

    expect(studioSceneObscured(0, deckRest, 104, 0)).toBe(false);
    expect(studioSceneObscured(expandedScroll, deckRest, 104, expandedCover)).toBe(true);
  });
});
