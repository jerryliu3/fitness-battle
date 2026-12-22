import { createRaceCourse } from "../race-course";
import type { LngLat } from "../routeGeoUtils";
import { chunkMatchWaypoints, stitchMatchedChunkLines } from "./chunking";
import {
  dedupeRouteCoordinates,
  downsampleRouteCoordinates,
  polylineLengthMetres,
  synthesizeWaypointTimestamps,
} from "./geometry";
import { finalizeMapMatchResult, metricsFromWaypointReports } from "./qa";
import type { GeoapifyWaypointReport, MapMatcher, MapMatchMode, MapMatchResult, MapMatchWaypoint } from "./types";

export const GEOAPIFY_MAX_WAYPOINTS = 1000;
export const GEOAPIFY_MATCH_CHUNK_SIZE = 500;

export function prepareMatchWaypoints(coordinates: readonly LngLat[]): MapMatchWaypoint[] {
  const cleaned = dedupeRouteCoordinates(coordinates);
  if (cleaned.length < 2) return [];
  const capped = downsampleRouteCoordinates(cleaned, GEOAPIFY_MAX_WAYPOINTS);
  const timestamps = synthesizeWaypointTimestamps(capped.length);
  return capped.map((location, index) => ({
    location,
    timestamp: timestamps[index],
  }));
}

export async function runMapMatchingPipeline(
  matcher: MapMatcher,
  rawCoordinates: readonly LngLat[],
  mode: MapMatchMode,
): Promise<MapMatchResult> {
  const cleaned = dedupeRouteCoordinates(rawCoordinates);
  const raw_distance_m = polylineLengthMetres(cleaned);
  if (cleaned.length < 2) {
    throw new Error("Route needs at least two distinct points.");
  }
  // Canonicalize through the same path renderer uses (drops sub-centimetre dupes).
  const canonical = createRaceCourse("match", cleaned).coordinates;
  const waypoints = prepareMatchWaypoints(canonical);
  if (waypoints.length < 2) {
    throw new Error("Route needs at least two distinct points.");
  }

  const chunks = chunkMatchWaypoints(waypoints, GEOAPIFY_MATCH_CHUNK_SIZE);
  const chunkGeometries: LngLat[][] = [];
  const waypointReports: GeoapifyWaypointReport[] = [];
  let matchedDistanceM = 0;

  for (const chunk of chunks) {
    const result = await matcher.matchRoute({ mode, waypoints: chunk });
    chunkGeometries.push(result.matchedCoordinates);
    matchedDistanceM += result.matchedDistanceM;
    waypointReports.push(...result.waypointReports);
  }

  const matchedCoordinates = stitchMatchedChunkLines(chunkGeometries);
  const output_points = matchedCoordinates.length;
  matchedDistanceM = polylineLengthMetres(matchedCoordinates) || matchedDistanceM;

  const metrics = metricsFromWaypointReports(waypointReports, {
    input_points: rawCoordinates.length,
    cleaned_points: cleaned.length,
    output_points,
    raw_distance_m,
    matched_distance_m: matchedDistanceM,
    chunk_count: chunks.length,
  });

  return finalizeMapMatchResult(
    matcher.providerId,
    mode,
    matchedCoordinates,
    matchedDistanceM,
    metrics,
  );
}