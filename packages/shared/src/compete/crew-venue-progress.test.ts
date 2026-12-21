import { expect, it } from "vitest";
import {
  crewVenueWeekRouteProgress,
  finalizeCrewSceneInjectModel,
} from "./crew-venue-progress";

it("caps crew week fill at one lap", () => {
  expect(crewVenueWeekRouteProgress(13.6 * 3600, 10 * 3600)).toBe(1);
});

it("defaults group fill from crewTotal even when only one member routeValue exists", () => {
  const model = finalizeCrewSceneInjectModel({
    type: "crew-scene",
    lanes: false,
    progress: 0.12,
    routeTarget: 10 * 3600,
    crewTotal: 13.6 * 3600,
    trackSegments: [{ id: "stale", start: 0, fraction: 0.12 }],
    members: [
      { routeValue: 1.2 * 3600 },
    ],
  });
  expect(model.progress).toBe(1);
  expect(model.trackSegments).toEqual([]);
});

it("keeps per-member segments in Individual or replay focus", () => {
  const segments = [{ id: "a", start: 0, fraction: 0.5 }];
  const model = finalizeCrewSceneInjectModel({
    type: "crew-scene",
    lanes: false,
    progress: 0.5,
    routeTarget: 36000,
    crewTotal: 18000,
    highlightMemberId: "a",
    trackSegments: segments,
    members: [],
  });
  expect(model.progress).toBe(0.5);
  expect(model.trackSegments).toBe(segments);
});