import type {
  GeoapifyWaypointReport,
  MapMatchMetrics,
  MapMatchResult,
  RaceRouteGeometrySource,
  RaceRouteMatchStatus,
} from "./types";

export const MAP_MATCH_QA = {
  maxUnmatchedRatio: 0.15,
  maxMatchDistanceM: 40,
  maxDistanceDeltaPct: 20,
} as const;

export function failedMatchMetrics(inputPoints: number, reason: string): MapMatchMetrics {
  return {
    input_points: inputPoints,
    cleaned_points: 0,
    output_points: 0,
    matched_count: 0,
    interpolated_count: 0,
    merged_count: 0,
    unmatched_count: 0,
    unmatched_ratio: 1,
    avg_match_distance_m: null,
    max_match_distance_m: null,
    raw_distance_m: 0,
    matched_distance_m: 0,
    distance_delta_pct: 0,
    chunk_count: 0,
    flag_reasons: [reason.slice(0, 120)],
  };
}

export function metricsFromWaypointReports(
  reports: readonly GeoapifyWaypointReport[],
  counts: {
    input_points: number;
    cleaned_points: number;
    output_points: number;
    raw_distance_m: number;
    matched_distance_m: number;
    chunk_count: number;
  },
): MapMatchMetrics {
  let matched_count = 0;
  let interpolated_count = 0;
  let merged_count = 0;
  let unmatched_count = 0;
  const matchDistances: number[] = [];

  for (const report of reports) {
    switch (report.match_type) {
      case "matched":
        matched_count += 1;
        if (Number.isFinite(report.match_distance)) matchDistances.push(report.match_distance!);
        break;
      case "interpolated":
        interpolated_count += 1;
        break;
      case "merged":
        merged_count += 1;
        break;
      case "unmatched":
        unmatched_count += 1;
        break;
      default:
        break;
    }
  }

  const considered = matched_count + interpolated_count + merged_count + unmatched_count;
  const unmatched_ratio = considered > 0 ? unmatched_count / considered : 0;
  const avg_match_distance_m = matchDistances.length
    ? matchDistances.reduce((sum, value) => sum + value, 0) / matchDistances.length
    : null;
  const max_match_distance_m = matchDistances.length ? Math.max(...matchDistances) : null;
  const distance_delta_pct = counts.raw_distance_m > 0
    ? ((counts.matched_distance_m - counts.raw_distance_m) / counts.raw_distance_m) * 100
    : 0;

  const flag_reasons: string[] = [];
  if (unmatched_ratio > MAP_MATCH_QA.maxUnmatchedRatio) {
    flag_reasons.push(`unmatched_ratio>${MAP_MATCH_QA.maxUnmatchedRatio}`);
  }
  if (max_match_distance_m != null && max_match_distance_m > MAP_MATCH_QA.maxMatchDistanceM) {
    flag_reasons.push(`max_match_distance_m>${MAP_MATCH_QA.maxMatchDistanceM}`);
  }
  if (Math.abs(distance_delta_pct) > MAP_MATCH_QA.maxDistanceDeltaPct) {
    flag_reasons.push(`distance_delta_pct>${MAP_MATCH_QA.maxDistanceDeltaPct}`);
  }
  if (counts.output_points < 2) {
    flag_reasons.push("empty_matched_geometry");
  }

  return {
    ...counts,
    matched_count,
    interpolated_count,
    merged_count,
    unmatched_count,
    unmatched_ratio,
    avg_match_distance_m,
    max_match_distance_m,
    distance_delta_pct,
    flag_reasons,
  };
}

export function finalizeMapMatchResult(
  provider: string,
  mode: MapMatchResult["mode"],
  matchedCoordinates: MapMatchResult["matchedCoordinates"],
  matchedDistanceM: number,
  metrics: MapMatchMetrics,
): MapMatchResult {
  let status: RaceRouteMatchStatus = "failed";
  let activeGeometrySource: RaceRouteGeometrySource = "raw";
  if (metrics.output_points >= 2 && metrics.flag_reasons.length === 0) {
    status = "matched";
    activeGeometrySource = "matched";
  } else if (metrics.output_points >= 2) {
    status = "flagged";
    activeGeometrySource = "raw";
  }
  return {
    provider,
    mode,
    status,
    activeGeometrySource,
    matchedCoordinates,
    matchedDistanceM,
    metrics,
  };
}