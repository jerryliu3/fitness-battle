import { distance, lineString, length } from "@turf/turf";
import type { LngLat } from "../routeGeoUtils";
import type { RaceRouteGeometryRow } from "./types";

export function dedupeRouteCoordinates(
  coordinates: readonly LngLat[],
  minGapMetres = 0.35,
): LngLat[] {
  const out: LngLat[] = [];
  for (const coordinate of coordinates) {
    if (
      !Number.isFinite(coordinate[0])
      || !Number.isFinite(coordinate[1])
      || Math.abs(coordinate[0]) > 180
      || Math.abs(coordinate[1]) > 85
    ) {
      continue;
    }
    if (!out.length || distance(out[out.length - 1]!, coordinate, { units: "meters" }) >= minGapMetres) {
      out.push(coordinate);
    }
  }
  return out;
}

export function polylineLengthMetres(coordinates: readonly LngLat[]): number {
  if (coordinates.length < 2) return 0;
  return length(lineString([...coordinates]), { units: "meters" });
}

/** Flatten GeoJSON LineString / MultiLineString into one continuous line. */
export function flattenGeoJsonLineCoordinates(
  geometry: { type: string; coordinates: unknown },
): LngLat[] {
  if (geometry.type === "LineString" && Array.isArray(geometry.coordinates)) {
    return dedupeRouteCoordinates(geometry.coordinates as LngLat[]);
  }
  if (geometry.type === "MultiLineString" && Array.isArray(geometry.coordinates)) {
    const merged: LngLat[] = [];
    for (const part of geometry.coordinates as LngLat[][]) {
      if (!Array.isArray(part)) continue;
      for (const coordinate of part) merged.push(coordinate);
    }
    return dedupeRouteCoordinates(merged);
  }
  return [];
}

/** Downsample for matcher input while keeping shape (max points inclusive). */
export function downsampleRouteCoordinates(
  coordinates: readonly LngLat[],
  maxPoints: number,
): LngLat[] {
  if (coordinates.length <= maxPoints) return [...coordinates];
  const out: LngLat[] = [coordinates[0]!];
  const step = (coordinates.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    out.push(coordinates[Math.round(i * step)]!);
  }
  out.push(coordinates[coordinates.length - 1]!);
  return dedupeRouteCoordinates(out);
}

export function synthesizeWaypointTimestamps(
  count: number,
  startMs = Date.UTC(2026, 0, 1, 12, 0, 0),
  stepSec = 8,
): string[] {
  return Array.from({ length: count }, (_, index) =>
    new Date(startMs + index * stepSec * 1000).toISOString(),
  );
}

export function effectiveRaceRouteCoordinates(
  route: RaceRouteGeometryRow,
): LngLat[] {
  if (
    route.active_geometry_source === "matched"
    && route.match_status === "matched"
    && route.matched_geometry
    && route.matched_geometry.length >= 2
  ) {
    return route.matched_geometry;
  }
  return route.coordinates;
}