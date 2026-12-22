import { describe, expect, it } from "vitest";
import { onboardingHorizonWorldModel, onboardingWorldModel } from "./onboarding-journey";
import {
  middleEastShowcaseHubIfNeeded,
  oceanSmoothingFillersForPins,
  selectSpreadRoutePins,
} from "./horizon-showcase-pins";
import { WEEKLY_RACE_ROUTE_PINS, weeklyRaceRoutePinForEvent } from "./weekly-race-route-catalog";
import { weeklyEventRouteId } from "./weekly-event-venues";

describe("horizon showcase pins", () => {
  it("selects up to twenty spread pins from the catalog", () => {
    const spread = selectSpreadRoutePins(WEEKLY_RACE_ROUTE_PINS, new Set(), 20);
    expect(spread.length).toBe(20);
    const ids = new Set(spread.map((p) => p.id));
    expect(ids.size).toBe(20);
  });

  it("matches weekly host pins to the production shuffle helper", () => {
    const period = "2026-10-20T04:00:00.000Z";
    const runningIds = WEEKLY_RACE_ROUTE_PINS.filter((p) => p.competeSport === "running").map((p) => p.id);
    const pin = weeklyRaceRoutePinForEvent(period, "running");
    expect(pin.id).toBe(weeklyEventRouteId(period, "running", runningIds));
  });

  it("builds a horizon model with weekly hosts plus showcased route paths only", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const real = onboardingWorldModel("running", now);
    const horizon = onboardingHorizonWorldModel(real);
    expect(horizon.pins.length).toBeGreaterThan(real.pins.length);
    const extras = horizon.pins.filter((p) => p.id.startsWith("horizon"));
    expect(extras.length).toBeGreaterThanOrEqual(20);
    expect(extras.some((p) => p.id.startsWith("horizon:event-"))).toBe(true);
    expect(extras.some((p) => p.shortLabel === "Papeete")).toBe(false);
    expect(extras.some((p) => p.shortLabel === "Dubai")).toBe(true);
  });

  it("adds Dubai when no nearby showcase pin already covers the Middle East", () => {
    expect(middleEastShowcaseHubIfNeeded([])?.shortLabel).toBe("Dubai");
    expect(
      middleEastShowcaseHubIfNeeded([{ coordinate: [2.3522, 48.8566] }])?.shortLabel,
    ).toBe("Dubai");
  });

  it("may skip ocean fillers when route spread already covers gaps", () => {
    const dense = selectSpreadRoutePins(WEEKLY_RACE_ROUTE_PINS, new Set(), WEEKLY_RACE_ROUTE_PINS.length);
    expect(oceanSmoothingFillersForPins(dense).length).toBeLessThanOrEqual(5);
  });
});