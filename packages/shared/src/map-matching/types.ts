import type { LngLat } from "../routeGeoUtils";

export type MapMatchMode =
  | "walk"
  | "hike"
  | "bicycle"
  | "road_bike"
  | "drive";

export type RaceRouteMatchStatus = "pending" | "matched" | "flagged" | "failed";

export type RaceRouteGeometrySource = "raw" | "matched";

export interface MapMatchWaypoint {
  location: LngLat;
  /** ISO-8601 timestamp; improves matching when present. */
  timestamp?: string;
}

export interface MapMatchMetrics {
  input_points: number;
  cleaned_points: number;
  output_points: number;
  matched_count: number;
  interpolated_count: number;
  merged_count: number;
  unmatched_count: number;
  unmatched_ratio: number;
  avg_match_distance_m: number | null;
  max_match_distance_m: number | null;
  raw_distance_m: number;
  matched_distance_m: number;
  distance_delta_pct: number;
  chunk_count: number;
  flag_reasons: string[];
}

export interface MapMatchResult {
  provider: string;
  mode: MapMatchMode;
  status: RaceRouteMatchStatus;
  activeGeometrySource: RaceRouteGeometrySource;
  matchedCoordinates: LngLat[];
  matchedDistanceM: number;
  metrics: MapMatchMetrics;
}

export interface RaceRouteMatchFields {
  matched_geometry?: LngLat[] | null;
  matched_distance_m?: number | null;
  match_provider?: string | null;
  match_mode?: string | null;
  match_status?: RaceRouteMatchStatus | null;
  match_metrics?: MapMatchMetrics | null;
  active_geometry_source?: RaceRouteGeometrySource | null;
  matched_at?: string | null;
}

export type RaceRouteGeometryRow = {
  coordinates: LngLat[];
} & RaceRouteMatchFields;

export interface MapMatcherInput {
  mode: MapMatchMode;
  waypoints: readonly MapMatchWaypoint[];
}

export type GeoapifyWaypointReport = {
  match_type?: string;
  match_distance?: number;
};

/** One provider chunk response before QA aggregation. */
export interface MapMatcherChunkResult {
  matchedCoordinates: LngLat[];
  matchedDistanceM: number;
  waypointReports: readonly GeoapifyWaypointReport[];
}

/** Provider-agnostic contract; implementations may call HTTP APIs. */
export interface MapMatcher {
  readonly providerId: string;
  matchRoute(input: MapMatcherInput): Promise<MapMatcherChunkResult>;
}