import { distance } from "@turf/turf";
import type { LngLat } from "../routeGeoUtils";
import { dedupeRouteCoordinates } from "./geometry";
import type { MapMatchWaypoint } from "./types";

export const DEFAULT_MATCH_CHUNK_SIZE = 500;
export const DEFAULT_MATCH_CHUNK_OVERLAP = 4;

export function chunkMatchWaypoints(
  waypoints: readonly MapMatchWaypoint[],
  chunkSize = DEFAULT_MATCH_CHUNK_SIZE,
  overlap = DEFAULT_MATCH_CHUNK_OVERLAP,
): MapMatchWaypoint[][] {
  if (waypoints.length <= chunkSize) return [waypoints.slice()];
  const chunks: MapMatchWaypoint[][] = [];
  let start = 0;
  while (start < waypoints.length) {
    const end = Math.min(waypoints.length, start + chunkSize);
    chunks.push(waypoints.slice(start, end));
    if (end >= waypoints.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

/** Join chunk geometries, dropping duplicated overlap vertices. */
export function stitchMatchedChunkLines(
  parts: readonly LngLat[][],
  joinMetres = 2,
): LngLat[] {
  const merged: LngLat[] = [];
  for (const part of parts) {
    for (const coordinate of part) {
      if (!merged.length) {
        merged.push(coordinate);
        continue;
      }
      const last = merged[merged.length - 1]!;
      if (distance(last, coordinate, { units: "meters" }) >= joinMetres) merged.push(coordinate);
    }
  }
  return dedupeRouteCoordinates(merged);
}