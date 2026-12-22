import { describe, expect, it } from "vitest";
import { findWeeklyRaceRoutePin, weeklyRaceRoutePinForEvent } from "./weekly-race-route-catalog";
import { competeSportForWeeklyEvent } from "./weekly-event-venues";

describe("weekly race route catalog", () => {
  const period = "2026-10-20T04:00:00.000Z";

  it("resolves cycling and running pools separately", () => {
    expect(competeSportForWeeklyEvent("cycling")).toBe("cycling");
    const cyclingPin = weeklyRaceRoutePinForEvent(period, "cycling");
    const runningPin = weeklyRaceRoutePinForEvent(period, "running");
    expect(cyclingPin.competeSport).toBe("cycling");
    expect(runningPin.competeSport).toBe("running");
    expect(runningPin.id).not.toBe(cyclingPin.id);
  });

  it("finds catalog entries by course title or nearby coordinate", () => {
    const byName = findWeeklyRaceRoutePin("Boston Marathon 2026");
    expect(byName?.location).toContain("Boston");
    const byCoord = findWeeklyRaceRoutePin("Unknown", [-71.51809, 42.2298]);
    expect(byCoord?.name).toContain("Boston");
  });
});