import {
  extractBestEffortsFromSeries,
  normalizeBestEfforts,
  normalizeRouteReplay,
  type ActivitySample,
  type CategorySlug,
} from "@fitness-battle/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface BackfillActivityRow {
  id: string;
  user_id: string;
  provider: string;
  external_id: string;
  sport: string;
  started_at: string;
  distance_m: number | string | null;
  moving_sec: number | string | null;
  route_replay: unknown;
  best_efforts: unknown;
}

export type StravaRouteFetcher = (
  userId: string,
  externalId: string,
  sport: CategorySlug,
  officialDistanceM?: number,
) => Promise<Partial<ActivitySample>>;

export interface BackfillBestEffortsOptions {
  db: SupabaseClient;
  apply?: boolean;
  userId?: string;
  includeStrava?: boolean;
  maxStrava?: number;
  delayMs?: number;
  fetchStravaRoute?: StravaRouteFetcher;
  sleep?: (ms: number) => Promise<void>;
  log?: (entry: Record<string, unknown>) => void;
}

export interface BackfillBestEffortsSummary {
  mode: "apply" | "dry-run";
  scanned: number;
  fromReplay: number;
  fromStrava: number;
  stravaCandidates: number;
  skipped: number;
  failed: number;
  rateLimited: boolean;
}

function minQualifyingMeters(sport: string): number {
  if (sport === "running") return 1000;
  if (sport === "cycling") return 10000;
  return Infinity;
}

export function bestEffortsFromRouteReplay(
  routeReplay: unknown,
  sport: CategorySlug,
  distanceM: number,
): Record<string, number> | undefined {
  if (!(distanceM > 0)) return undefined;
  const samples = normalizeRouteReplay(routeReplay);
  if (samples.length < 2) return undefined;
  return extractBestEffortsFromSeries(
    samples.map((s) => s.progress * distanceM),
    samples.map((s) => s.elapsedSec),
    sport,
    distanceM,
  );
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function backfillActivityBestEfforts(
  options: BackfillBestEffortsOptions,
): Promise<BackfillBestEffortsSummary> {
  const apply = options.apply === true;
  const includeStrava = options.includeStrava === true;
  const maxStrava = options.maxStrava ?? 50;
  const delayMs = options.delayMs ?? 250;
  const sleep = options.sleep ?? defaultSleep;
  const log = options.log ?? ((entry) => console.log(JSON.stringify(entry)));

  const summary: BackfillBestEffortsSummary = {
    mode: apply ? "apply" : "dry-run",
    scanned: 0,
    fromReplay: 0,
    fromStrava: 0,
    stravaCandidates: 0,
    skipped: 0,
    failed: 0,
    rateLimited: false,
  };

  for (let offset = 0; ; offset += 500) {
    let query = options.db
      .from("activities")
      .select(
        "id, user_id, provider, external_id, sport, started_at, distance_m, moving_sec, route_replay, best_efforts",
      )
      .is("best_efforts", null)
      .in("sport", ["running", "cycling"])
      .eq("disposition", "counted")
      .neq("provenance", "demo")
      .gte("distance_m", 1000)
      .gt("moving_sec", 0)
      .order("started_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + 499);

    if (options.userId) {
      query = query.eq("user_id", options.userId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as BackfillActivityRow[];
    if (rows.length === 0) break;

    for (const row of rows) {
      const distanceM = Number(row.distance_m ?? 0);
      if (distanceM < minQualifyingMeters(row.sport)) continue;
      summary.scanned += 1;

      const sport = row.sport as CategorySlug;
      const replayEfforts = bestEffortsFromRouteReplay(
        row.route_replay,
        sport,
        distanceM,
      );

      if (replayEfforts) {
        if (apply) {
          const { error: updateError } = await options.db
            .from("activities")
            .update({ best_efforts: replayEfforts })
            .eq("id", row.id);
          if (updateError) {
            summary.failed += 1;
            log({ id: row.id, source: "route_replay", error: updateError.message });
            continue;
          }
        }
        summary.fromReplay += 1;
        log({
          id: row.id,
          userId: row.user_id,
          provider: row.provider,
          startedAt: row.started_at,
          source: "route_replay",
          bestEfforts: replayEfforts,
        });
        continue;
      }

      if (row.provider !== "strava" || !includeStrava) {
        summary.skipped += 1;
        continue;
      }

      if (!apply) {
        summary.stravaCandidates += 1;
        continue;
      }

      if (
        summary.rateLimited ||
        !options.fetchStravaRoute ||
        summary.stravaCandidates >= maxStrava
      ) {
        summary.skipped += 1;
        continue;
      }

      summary.stravaCandidates += 1;
      if (summary.stravaCandidates > 1 && delayMs > 0) {
        await sleep(delayMs);
      }

      try {
        const route = await options.fetchStravaRoute(
          row.user_id,
          row.external_id,
          sport,
          distanceM,
        );
        const bestEfforts = normalizeBestEfforts(route.bestEfforts, sport);
        if (!bestEfforts && !route.detailedPolyline) {
          summary.skipped += 1;
          continue;
        }
        const patch: Record<string, unknown> = {
          ...(bestEfforts ? { best_efforts: bestEfforts } : {}),
          ...(route.detailedPolyline
            ? {
                detailed_polyline: route.detailedPolyline,
                summary_polyline: route.summaryPolyline,
                route_bounds: route.routeBounds,
                route_replay: route.routeReplay ?? null,
                elevation_gain_m: route.elevationGainM,
              }
            : {}),
        };
        const { error: updateError } = await options.db
          .from("activities")
          .update(patch)
          .eq("id", row.id);
        if (updateError) {
          summary.failed += 1;
          log({ id: row.id, source: "strava", error: updateError.message });
          continue;
        }
        if (bestEfforts) summary.fromStrava += 1;
        else summary.skipped += 1;
        log({
          id: row.id,
          userId: row.user_id,
          provider: row.provider,
          externalId: row.external_id,
          startedAt: row.started_at,
          source: "strava",
          bestEfforts: bestEfforts ?? null,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "strava_fetch_failed";
        if (message === "strava_streams_failed:429") {
          summary.rateLimited = true;
        }
        summary.skipped += 1;
        log({
          id: row.id,
          userId: row.user_id,
          externalId: row.external_id,
          source: "strava",
          skipped: message,
        });
      }
    }

    if (rows.length < 500) break;
  }

  return summary;
}
