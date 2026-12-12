import { describe, expect, it } from "vitest";
import { freshState, reduceCompete } from "./compete";
import { createRaceCourse } from "./race-course";
import {
  buildSportingWorldModel,
  resolveSportingWorldFocusSport,
  sportingWorldCtaLabel,
  sportingWorldZoomBand,
} from "./sporting-world";

describe("sporting-world shared model", () => {
  it("maps zoom bands consistently across earth, regional, and local views", () => {
    expect(sportingWorldZoomBand(1.4)).toBe("EARTH VIEW");
    expect(sportingWorldZoomBand(3)).toBe("REGIONAL VIEW");
    expect(sportingWorldZoomBand(6.5)).toBe("REGIONAL VIEW");
    expect(sportingWorldZoomBand(7)).toBe("LOCAL VIEW");
  });

  it("highlights the active weekly venue using real catalog coordinates and registration state", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const openState = freshState(now);
    const openModel = buildSportingWorldModel(openState, now);

    expect(openModel.pins.length).toBeGreaterThanOrEqual(2);
    const activeOpen = openModel.pins.find((p) => p.id === openModel.defaultSelectedId)!;
    expect(activeOpen.activeWeek).toBe(true);
    expect(activeOpen.status).toBe("Open this week");
    expect(activeOpen.registered).toBe(false);

    const joined = reduceCompete(openState, { type: "opt-in", sport: "running", now: "2026-10-21T09:00:00.000Z" });
    const joinedModel = buildSportingWorldModel(joined, now);
    const activeJoined = joinedModel.pins.find((p) => p.id === joinedModel.defaultSelectedId)!;
    expect(activeJoined.registered).toBe(true);
    expect(activeJoined.status).toBe("Registered");
  });

  it("uses loaded course coordinates without leaking rival state", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const state = freshState(now);
    const loaded = createRaceCourse("Custom Lake Loop", [
      [-87.620677, 41.880905],
      [-87.619, 41.885],
    ]);
    const model = buildSportingWorldModel(state, now, loaded);
    const primary = model.pins[0]!;
    expect(primary.title).toBe("Custom Lake Loop");
    expect(primary.coordinate[0]).toBeCloseTo(-87.620677, 4);
  });

  it("resolves cycling focus sport and catalog CTA state from registration", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const cyclingState = reduceCompete(freshState(now), { type: "opt-in", sport: "cycling", now: "2026-10-21T09:00:00.000Z" });
    expect(resolveSportingWorldFocusSport(cyclingState)).toBe("cycling");
    const model = buildSportingWorldModel(cyclingState, now);
    expect(model.focusSport).toBe("cycling");
    expect(model.pins[1]!.registered).toBe(false);
    expect(sportingWorldCtaLabel(1.5, model.pins[1]!)).toBe("Zoom in ›");
    expect(sportingWorldCtaLabel(6.2, model.pins[1]!)).toBe("Register ›");
  });
});
