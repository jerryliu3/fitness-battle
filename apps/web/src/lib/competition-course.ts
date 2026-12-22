import "server-only";
import {
  competeSportForWeeklyEvent,
  competitionEasternWeekStartIso,
  effectiveRaceRouteCoordinates,
  raceCourseFromAssignment,
  weeklyEventRouteId,
  type LngLat,
  type RaceCourse,
  type WeeklyCompeteEventKey,
} from "@fitness-battle/shared";
import { competitionAuthorityDatabase } from "./competition-authority";

export type RegisteredCompetitionVenue = {
  course: RaceCourse;
  location: string;
  routeId: string;
};

type VenueDatabase = ReturnType<typeof competitionAuthorityDatabase>;

/** Matches `/api/compete/course` registration checks before authority writes. */
export async function hasRegisteredVenueAccess(
  db: Pick<VenueDatabase, "from">,
  userId: string,
  eventKey: WeeklyCompeteEventKey,
  waveStart: string,
  waveEnd: string,
): Promise<boolean> {
  if (eventKey === "sleep") {
    const health = await db.from("health_ratings").select("user_id")
      .eq("user_id", userId).eq("metric", "sleep").eq("opted_in", true).maybeSingle();
    if (health.error) throw health.error;
    return Boolean(health.data);
  }
  const registration = await db.from("wave_enrollments").select("user_id")
    .eq("user_id", userId).eq("sport", eventKey).eq("wave_start", waveStart).eq("week_end", waveEnd).maybeSingle();
  if (registration.error) throw registration.error;
  return Boolean(registration.data);
}

/** Call only after verifying the caller's registration for these exact bounds. */
export async function registeredCompetitionVenue(
  eventKey: WeeklyCompeteEventKey,
  waveStart: string,
  waveEnd: string,
): Promise<RegisteredCompetitionVenue> {
  // Must match `period_bounds('weekly', waveStart, …, 'America/New_York')` used in `competition_route`.
  const periodStart = competitionEasternWeekStartIso(waveStart);
  const db = competitionAuthorityDatabase();
  const readSnapshot = () => db.from("weekly_event_venues")
    .select("route_id,route_name,route_location,coordinates")
    .eq("period_start", periodStart)
    .eq("event_key", eventKey)
    .maybeSingle();
  let snapshot = await readSnapshot();
  if (snapshot.error) throw snapshot.error;
  if (!snapshot.data) {
    const poolSport = competeSportForWeeklyEvent(eventKey);
    if (!poolSport) throw new Error("competition_route_unavailable");
    const catalog = await db.from("race_routes").select("id").eq("is_active", true).eq("compete_sport", poolSport).order("id");
    if (catalog.error) throw catalog.error;
    if (!catalog.data?.length) throw new Error("competition_route_unavailable");
    const routeId = weeklyEventRouteId(
      periodStart,
      eventKey,
      catalog.data.map((row) => row.id),
    );
    if (!routeId) throw new Error("competition_route_unavailable");
    const selected = await db.from("race_routes").select(
      "id,name,location,coordinates,matched_geometry,active_geometry_source,match_status",
    )
      .eq("id", routeId).eq("is_active", true).single();
    if (selected.error) throw selected.error;
    const route = selected.data as {
      id: string;
      name: string;
      location: string | null;
      coordinates: LngLat[];
      matched_geometry: LngLat[] | null;
      active_geometry_source: "raw" | "matched" | null;
      match_status: string | null;
    };
    const displayCoordinates = effectiveRaceRouteCoordinates({
      coordinates: route.coordinates,
      matched_geometry: route.matched_geometry,
      active_geometry_source: route.active_geometry_source,
      match_status: route.match_status as "pending" | "matched" | "flagged" | "failed" | null,
    });
    const saved = await db.from("weekly_event_venues").upsert({
      period_start: periodStart,
      event_key: eventKey,
      route_id: route.id,
      route_name: route.name,
      route_location: route.location ?? "",
      coordinates: displayCoordinates,
    }, { onConflict: "period_start,event_key", ignoreDuplicates: true });
    if (saved.error) throw saved.error;
    snapshot = await readSnapshot();
    if (snapshot.error) throw snapshot.error;
  }
  if (!snapshot.data) throw new Error("competition_route_unavailable");
  const row = snapshot.data;
  return {
    routeId: row.route_id,
    location: row.route_location || row.route_name,
    course: raceCourseFromAssignment({
      name: row.route_name,
      coordinates: row.coordinates,
      periodStart: waveStart,
      periodEnd: waveEnd,
    }, waveStart, waveEnd),
  };
}