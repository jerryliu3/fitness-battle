import { describe, expect, it } from "vitest";
import {
  competeSportForWeeklyEvent,
  competitionEasternWeekStartIso,
  shuffledRaceRouteIds,
  weeklyEventRouteId,
  weeklyVenueShuffleSeed,
  WEEKLY_COMPETE_EVENT_KEYS,
} from "./weekly-event-venues";

const IDS = ["a", "b", "c", "d", "e", "f"];

describe("weekly event venue assignment", () => {
  const period = competitionEasternWeekStartIso("2026-10-27T10:00:00.000Z");

  it("uses epoch-millisecond shuffle seeds", () => {
    expect(weeklyVenueShuffleSeed(period)).toBe(String(Date.parse(period)));
  });

  it("shuffles deterministically for a week and differs across weeks", () => {
    const first = shuffledRaceRouteIds(period, IDS);
    const again = shuffledRaceRouteIds(period, IDS);
    expect(again).toEqual(first);
    const nextWeek = competitionEasternWeekStartIso("2026-11-03T10:00:00.000Z");
    expect(shuffledRaceRouteIds(nextWeek, IDS)).not.toEqual(first);
  });

  it("assigns distinct routes to all five events when the catalog has five or more entries", () => {
    const picks = WEEKLY_COMPETE_EVENT_KEYS.map((event) =>
      weeklyEventRouteId(period, event, IDS.slice(0, 5)),
    );
    expect(new Set(picks).size).toBe(5);
  });

  it("maps geographic events to running or cycling catalog pools", () => {
    expect(competeSportForWeeklyEvent("running")).toBe("running");
    expect(competeSportForWeeklyEvent("walking")).toBe("running");
    expect(competeSportForWeeklyEvent("strength")).toBe("running");
    expect(competeSportForWeeklyEvent("cycling")).toBe("cycling");
    expect(competeSportForWeeklyEvent("sleep")).toBeNull();
  });

  it("maps events to the first five slots of the weekly shuffle", () => {
    const shuffled = shuffledRaceRouteIds(period, IDS);
    for (const event of WEEKLY_COMPETE_EVENT_KEYS) {
      expect(weeklyEventRouteId(period, event, IDS)).toBe(
        shuffled[WEEKLY_COMPETE_EVENT_KEYS.indexOf(event)],
      );
    }
  });
});