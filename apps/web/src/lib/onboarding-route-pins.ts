import "server-only";
import type { WeeklyRaceRoutePin } from "@fitness-battle/shared";
import { competitionAuthorityDatabase } from "./competition-authority";

function firstCoordinate(coords: unknown): [number, number] | null {
  if (!Array.isArray(coords) || coords.length === 0) return null;
  const point = coords[0];
  if (!Array.isArray(point) || point.length < 2) return null;
  const lng = Number(point[0]);
  const lat = Number(point[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 85) return null;
  return [lng, lat];
}

/** Active catalog hosts for welcome globe (id + label + start coordinate only). */
export async function fetchLiveWeeklyRaceRoutePins(): Promise<WeeklyRaceRoutePin[] | null> {
  try {
    const db = competitionAuthorityDatabase();
    const { data, error } = await db
      .from("race_routes")
      .select("id,name,location,compete_sport,coordinates")
      .eq("is_active", true)
      .order("id");
    if (error || !data?.length) return null;

    const pins: WeeklyRaceRoutePin[] = [];
    for (const row of data) {
      if (typeof row.id !== "string" || typeof row.name !== "string" || typeof row.location !== "string") continue;
      const coordinate = firstCoordinate(row.coordinates);
      if (!coordinate) continue;
      pins.push({
        id: row.id,
        name: row.name,
        location: row.location,
        competeSport: row.compete_sport === "cycling" ? "cycling" : "running",
        coordinate,
      });
    }
    return pins.length > 0 ? pins : null;
  } catch {
    return null;
  }
}