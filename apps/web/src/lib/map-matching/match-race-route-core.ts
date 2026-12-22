import {
  createRaceCourse,
  failedMatchMetrics,
  runMapMatchingPipeline,
  type LngLat,
  type MapMatchMode,
  type MapMatchResult,
  type RaceRouteMatchFields,
} from "@fitness-battle/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createGeoapifyMapMatcher } from "./geoapify-map-matcher";

export const ROUTE_MATCH_SELECT =
  "id,coordinates,matched_geometry,match_status,active_geometry_source,match_mode,matched_at";

export type RaceRouteRow = {
  id: string;
  coordinates: LngLat[];
} & RaceRouteMatchFields;

export type MatchRaceRoutesOptions = {
  routeIds?: readonly string[];
  activeOnly?: boolean;
  mode?: MapMatchMode;
  geoapifyApiKey: string;
};

export type MatchRaceRoutesReport = {
  routeId: string;
  status: MapMatchResult["status"] | "skipped";
  error?: string;
};

async function listRouteIds(
  db: SupabaseClient,
  options: MatchRaceRoutesOptions,
): Promise<string[]> {
  if (options.routeIds?.length) return [...new Set(options.routeIds)];
  let query = db.from("race_routes").select("id").order("id");
  if (options.activeOnly) query = query.eq("is_active", true);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => row.id as string);
}

export async function matchRaceRouteCatalogEntry(
  db: SupabaseClient,
  routeId: string,
  geoapifyApiKey: string,
  mode: MapMatchMode = "walk",
): Promise<{ route: RaceRouteRow; result: MapMatchResult }> {
  const { data: row, error } = await db
    .from("race_routes")
    .select(ROUTE_MATCH_SELECT)
    .eq("id", routeId)
    .maybeSingle();
  if (error) throw error;
  if (!row) throw new Error("route_not_found");

  const raw = row.coordinates as LngLat[];
  if (!Array.isArray(raw) || raw.length < 2) throw new Error("invalid_route_geometry");

  const matcher = createGeoapifyMapMatcher(geoapifyApiKey);
  let result: MapMatchResult;
  try {
    result = await runMapMatchingPipeline(matcher, raw, mode);
  } catch (error) {
    const message = error instanceof Error ? error.message : "match_failed";
    await db.from("race_routes").update({
      match_status: "failed",
      active_geometry_source: "raw",
      match_provider: "geoapify",
      match_mode: mode,
      match_metrics: failedMatchMetrics(raw.length, message),
      matched_geometry: null,
      matched_distance_m: null,
      matched_at: new Date().toISOString(),
    }).eq("id", routeId);
    throw error;
  }

  const matched_geometry = result.matchedCoordinates.length >= 2
    ? createRaceCourse(routeId, result.matchedCoordinates).coordinates
    : null;

  const { data: updated, error: updateError } = await db
    .from("race_routes")
    .update({
      matched_geometry,
      matched_distance_m: result.matchedDistanceM,
      match_provider: result.provider,
      match_mode: mode,
      match_status: result.status,
      match_metrics: result.metrics,
      active_geometry_source: result.activeGeometrySource,
      matched_at: new Date().toISOString(),
    })
    .eq("id", routeId)
    .select(ROUTE_MATCH_SELECT)
    .single();
  if (updateError) throw updateError;

  return { route: updated as RaceRouteRow, result };
}

export async function matchRaceRouteCatalogEntries(
  db: SupabaseClient,
  options: MatchRaceRoutesOptions,
): Promise<MatchRaceRoutesReport[]> {
  const mode = options.mode ?? "walk";
  const ids = await listRouteIds(db, options);
  const reports: MatchRaceRoutesReport[] = [];
  for (const routeId of ids) {
    try {
      const { result } = await matchRaceRouteCatalogEntry(db, routeId, options.geoapifyApiKey, mode);
      reports.push({ routeId, status: result.status });
    } catch (error) {
      reports.push({
        routeId,
        status: "failed",
        error: error instanceof Error ? error.message : "match_failed",
      });
    }
  }
  return reports;
}