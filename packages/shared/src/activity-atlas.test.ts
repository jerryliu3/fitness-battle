import { describe, expect, it } from "vitest";
import { activityAtlasRoutes, atlasProfilePlace } from "./activity-atlas";
import type { Activity } from "./compete/sports";
import { encodePolyline } from "./routeGeoUtils";

const now = new Date("2026-12-19T12:00:00Z");
const activity: Activity = {
  id: "provider-1", source: "strava", sport: "running", startedAt: "2026-12-18T12:00:00Z",
  distanceM: 9000, movingSec: 1800, avgHr: null, verified: true,
  summaryPolyline: encodePolyline([[-74, 40], [-73.96, 40.04], [-74, 40]]),
};

describe("activity atlas", () => {
  it("maps eligible route geometry independently of competition verification", () => {
    const routes = activityAtlasRoutes([
      { ...activity, id: "excluded", disposition: "excluded" },
      { ...activity, id: "preview", provenance: "demo" },
      { ...activity, id: "future", startedAt: "2026-12-20T12:00:00Z" },
      { ...activity, id: "no-geometry", summaryPolyline: null },
      { ...activity, id: "file", source: "manual", provenance: "imported", verified: false },
    ], now);
    expect(routes.map(route => route.activity.id)).toEqual(["file"]);
    expect(routes[0].lines).toEqual([[[-74, 40], [-73.96, 40.04], [-74, 40]]]);
  });

  it("uses the smaller summary and falls back to detailed-only geometry", () => {
    const detailed = [[-74, 40], [-73.99, 40.01], [-73.96, 40.04], [-74, 40]] as [number, number][];
    const detailedPolyline = encodePolyline(detailed);
    const routes = activityAtlasRoutes([
      { ...activity, detailedPolyline },
      { ...activity, id: "detail", summaryPolyline: "?", detailedPolyline },
    ], now);
    expect(routes[0].lines[0]).toHaveLength(3);
    expect(routes[1].lines[0]).toEqual(detailed);
  });

  it.each([1, -1])("retains the start and splits the line at the dateline in direction %s", sign => {
    const routes = activityAtlasRoutes([{
      ...activity, summaryPolyline: encodePolyline([[179 * sign, 10], [-179 * sign, 12]]),
    }], now);
    expect(routes[0].lines).toEqual([
      [[179 * sign, 10], [180 * sign, 11]],
      [[-180 * sign, 11], [-179 * sign, 12]],
    ]);
  });

  it("uses a matching profile city and leaves uncatalogued places for geocoding", () => {
    expect(atlasProfilePlace("Toronto", "CA")).toMatchObject({
      label: "Toronto, Canada", coordinate: [-79.3832, 43.6532],
    });
    expect(atlasProfilePlace("Toronto", "US")).toMatchObject({ coordinate: null, country: "US" });
    expect(atlasProfilePlace("", "CA")).toMatchObject({ label: "Canada", coordinate: null });
  });
});
