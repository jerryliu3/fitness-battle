import { isProviderLive } from "@fitness-battle/shared";
import { getServerFitnessProvider } from "@/lib/fitness";
import { serviceDb } from "@/lib/fitness-store";
import type { CategorySlug } from "@fitness-battle/shared";
import { NextResponse } from "next/server";
import { normalizeRouteReplay } from "@fitness-battle/shared";
import { resolveRequestUserId } from "@/lib/auth/request-user";
import { createRequestClient } from "@/lib/supabase/request";

/** Owner-only, lazy sample read: large sensor series never join initial account hydration. */
export async function GET(request: Request) {
  const owner = await resolveRequestUserId(request);
  if (!owner) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("activityId");
  if (!id || id.length > 512) return NextResponse.json({ error: "invalid_activity" }, { status: 400 });
  const db = await createRequestClient(request);
  const { data, error } = await db.from("activities").select("route_replay,provider,external_id,sport,detailed_polyline,distance_m").eq("user_id", owner).eq("compete_key", id).maybeSingle();
  if (error) return NextResponse.json({ error: "replay_unavailable" }, { status: 503 });
  if (!data) return NextResponse.json({ error: "activity_not_found" }, { status: 404 });
  let samples = normalizeRouteReplay(data.route_replay);
  if (data.provider === "strava" && isProviderLive("strava") && samples.length === 0) {
    try {
      const distanceM = Number((data as { distance_m?: unknown }).distance_m);
      const route = await getServerFitnessProvider("strava").routeForActivity(
        owner,
        data.external_id,
        data.sport as CategorySlug,
        ...(Number.isFinite(distanceM) && distanceM > 0 ? [distanceM] : []),
      );
      if (route.detailedPolyline || route.bestEfforts) {
        const result = await serviceDb()
          ?.from("activities")
          .update({
            ...(route.detailedPolyline ? {
              detailed_polyline: route.detailedPolyline,
              summary_polyline: route.summaryPolyline,
              route_bounds: route.routeBounds,
              route_replay: route.routeReplay ?? null,
              elevation_gain_m: route.elevationGainM,
            } : {}),
            ...(route.bestEfforts ? { best_efforts: route.bestEfforts } : {}),
          })
          .eq("user_id", owner)
          .eq("provider", "strava")
          .eq("external_id", data.external_id);
        if (!result?.error) {
          if (route.routeReplay) samples = normalizeRouteReplay(route.routeReplay);
          if (route.detailedPolyline) data.detailed_polyline = route.detailedPolyline;
        }
      }
    } catch {
      // Optional telemetry stream sync: if Strava streams are unavailable (e.g. manual workout without GPS),
      // fall through to return existing activity data without failing the request.
    }
  }
  return NextResponse.json({ detailedPolyline: data.detailed_polyline, routeReplay: samples }, { headers: { "Cache-Control": "private, no-store" } });
}
