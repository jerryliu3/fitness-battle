import { flattenGeoJsonLineCoordinates } from "./geometry";
import type { GeoapifyWaypointReport, MapMatcherChunkResult, MapMatchMode } from "./types";

type GeoapifyFeatureCollection = {
  features?: {
    geometry?: { type: string; coordinates: unknown };
    properties?: {
      distance?: number;
      mode?: string;
      waypoints?: GeoapifyWaypointReport[];
    };
  }[];
};

export function parseGeoapifyMatchResponse(
  payload: GeoapifyFeatureCollection,
  _mode: MapMatchMode,
): MapMatcherChunkResult {
  const feature = payload.features?.[0];
  const geometry = feature?.geometry;
  const properties = feature?.properties;
  const matchedCoordinates = geometry
    ? flattenGeoJsonLineCoordinates(geometry)
    : [];
  const matchedDistanceM = Number.isFinite(properties?.distance)
    ? Number(properties!.distance)
    : 0;
  const waypointReports = Array.isArray(properties?.waypoints)
    ? properties!.waypoints
    : [];
  if (!matchedCoordinates.length) {
    throw new Error("geoapify_empty_geometry");
  }
  return { matchedCoordinates, matchedDistanceM, waypointReports };
}