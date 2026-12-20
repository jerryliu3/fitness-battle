import { describe, expect, it } from "vitest";
import { activityAtlasHeat, atlasCameraFrame, atlasHeatRanks, activityAtlasRoutes, atlasProfilePlace } from "./activity-atlas";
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

  it("fits local paths, handles dateline routes, and falls back for worldwide history", () => {
    const frame = (points: [number, number][]) => atlasCameraFrame(points, { width: 300, height: 320 }, 1, [0, 20]);
    expect(frame([[-74.02, 40.71], [-73.97, 40.76]]).zoom).toBeGreaterThan(10);
    expect(Math.abs(frame([[179, 10], [-179, 11]]).center[0])).toBeCloseTo(180);
    expect(frame([[-74, 40], [0, 51], [139, 35]]).zoom).toBe(1);
    expect(frame([])).toEqual({ center: [0, 20], zoom: 1 });
  });

  it("warms shared portions without counting repeated passes within one activity", () => {
    const a: [number, number] = [0.0002, 0.0002];
    const b: [number, number] = [0.0012, 0.0002];
    const c: [number, number] = [0.0062, 0.0002];
    const routes = [
      { activity, lines: [[a, b, a, b, c]] },
      { activity: { ...activity, id: "second" }, lines: [[a, b]] },
    ];
    const { overview, detail } = activityAtlasHeat(routes);
    expect(overview.map(route => route.visits)).toEqual([2, 2]);
    const first = detail.filter(route => route.activityId === activity.id);
    expect(first.map(route => route.visits).sort()).toEqual([1, 2]);
    expect(first.find(route => route.visits === 2)?.lines[0][0]).toEqual(a);
    expect(first.find(route => route.visits === 1)?.lines[0].at(-1)).toEqual(c);
    expect(detail.filter(route => route.activityId === "second").map(route => route.visits)).toEqual([2]);
  });

  it("keeps antimeridian pieces separate even when they have the same intensity", () => {
    const lines: [number, number][][] = [
      [[179.998, 10], [180, 10]],
      [[-180, 10], [-179.998, 10]],
    ];
    const second = { ...activity, id: "second" };
    expect(activityAtlasHeat([{ activity, lines }, { activity: second, lines }]).detail[0].lines).toHaveLength(2);
    expect(activityAtlasHeat([])).toEqual({ detail: [], overview: [] });
  });

  it("keeps complete geometry in the sampled view for large histories", () => {
    const point: [number, number] = [0.001, 0.001];
    const line = Array.from({ length: 30_001 }, () => point);
    const routes = [
      { activity, lines: [line] },
      { activity: { ...activity, id: "second" }, lines: [line] },
    ];
    const { overview, detail } = activityAtlasHeat(routes);
    expect(detail).toBe(overview);
    expect(overview.map(route => route.visits)).toEqual([2, 2]);
    expect(overview[0].lines[0]).toBe(line);
  });

  it("spreads distinct scoped densities across the palette and keeps ties equal", () => {
    const ranks = (...counts: number[]) => atlasHeatRanks(counts.map(visits => ({ activityId: "run", visits, lines: [] })));
    expect([...ranks(2, 1, 1)]).toEqual([[1, 0], [2, 1]]);
    expect([...ranks(9, 2, 30, 9)]).toEqual([[2, 0], [9, 0.5], [30, 1]]);
    expect([...ranks(3, 3)]).toEqual([[3, 0]]);
  });

  it("uses a matching profile city and leaves uncatalogued places for geocoding", () => {
    expect(atlasProfilePlace("Toronto", "CA")).toMatchObject({
      label: "Toronto, Canada", coordinate: [-79.3832, 43.6532],
    });
    expect(atlasProfilePlace("Toronto", "US")).toMatchObject({ coordinate: null, country: "US" });
    expect(atlasProfilePlace("", "CA")).toMatchObject({ label: "Canada", coordinate: null });
  });
});
