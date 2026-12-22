import { describe, expect, it } from "vitest";
import type { LngLat } from "../routeGeoUtils";
import { stitchMatchedChunkLines } from "./chunking";
import { effectiveRaceRouteCoordinates, flattenGeoJsonLineCoordinates } from "./geometry";
import { parseGeoapifyMatchResponse } from "./geoapify-response";
import { finalizeMapMatchResult, metricsFromWaypointReports } from "./qa";

describe("map matching helpers", () => {
  it("flattens MultiLineString geometry", () => {
    const flat = flattenGeoJsonLineCoordinates({
      type: "MultiLineString",
      coordinates: [[[0, 0], [0.001, 0]], [[0.001, 0], [0.002, 0.001]]],
    });
    expect(flat.length).toBeGreaterThan(2);
  });

  it("chooses matched geometry only when active and status matched", () => {
    const raw: LngLat[] = [[0, 0], [0.01, 0]];
    const matched: LngLat[] = [[0, 0], [0.01, 0.001]];
    expect(effectiveRaceRouteCoordinates({
      coordinates: [...raw],
      matched_geometry: [...matched],
      active_geometry_source: "matched",
      match_status: "matched",
    })).toEqual([...matched]);
    expect(effectiveRaceRouteCoordinates({
      coordinates: [...raw],
      matched_geometry: [...matched],
      active_geometry_source: "raw",
      match_status: "flagged",
    })).toEqual([...raw]);
  });

  it("flags high unmatched ratio", () => {
    const metrics = metricsFromWaypointReports(
      [
        { match_type: "matched", match_distance: 2 },
        { match_type: "unmatched" },
      ],
      {
        input_points: 2,
        cleaned_points: 2,
        output_points: 5,
        raw_distance_m: 1000,
        matched_distance_m: 1005,
        chunk_count: 1,
      },
    );
    const result = finalizeMapMatchResult("geoapify", "walk", [[0, 0], [0.01, 0]], 1005, metrics);
    expect(result.status).toBe("flagged");
    expect(result.activeGeometrySource).toBe("raw");
    expect(metrics.flag_reasons.length).toBeGreaterThan(0);
  });

  it("parses a Geoapify payload", () => {
    const chunk = parseGeoapifyMatchResponse({
      features: [{
        geometry: { type: "LineString", coordinates: [[10, 47], [10.01, 47.01]] },
        properties: {
          distance: 1500,
          mode: "walk",
          waypoints: [{ match_type: "matched", match_distance: 1.2 }],
        },
      }],
    }, "walk");
    expect(chunk.matchedCoordinates).toHaveLength(2);
    expect(chunk.waypointReports).toHaveLength(1);
  });

  it("stitches chunk lines without duplicating overlap", () => {
    const stitched = stitchMatchedChunkLines([
      [[0, 0], [0.01, 0]],
      [[0.01, 0], [0.02, 0.01]],
    ]);
    expect(stitched).toHaveLength(3);
  });
});