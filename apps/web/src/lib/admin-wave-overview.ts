import { weeklyPeriodBounds, type LngLat } from "@fitness-battle/shared";
import type { AdminRouteAssignment } from "./admin-route-overview";
import type { AdminWaveFieldParticipants } from "./admin-wave-participants";

export type WaveLifecycle = "upcoming" | "current" | "past";
export type AdminWaveIndexEntry = {
  key: string;
  kind: "wave" | "week";
  startsAt: string;
  periodStart: string;
  endsAt: string;
  fieldCount: number;
  eventVenueCount: number;
  legacyAssignment: AdminRouteAssignment | null;
};
export type AdminStoredCourse = {
  routeId: string; routeName: string; location?: string; createdAt: string;
  coordinates: LngLat[] | null; distanceM: number | null;
};
export type AdminWaveDetail = {
  key: string;
  legacy: AdminStoredCourse | null;
  eventVenues: (AdminStoredCourse & { eventKey: string })[];
  participants: AdminWaveFieldParticipants[];
};

export function waveLifecycle(row: Pick<AdminWaveIndexEntry, "startsAt" | "endsAt">, now = Date.now()): WaveLifecycle {
  if (Date.parse(row.startsAt) > now) return "upcoming";
  return Date.parse(row.endsAt) > now ? "current" : "past";
}

export function buildAdminWaveIndex(
  fields: { wave_start: string }[],
  assignments: AdminRouteAssignment[],
  venues: { period_start: string; event_key: string }[],
): AdminWaveIndexEntry[] {
  const waves = new Map<string, AdminWaveIndexEntry>();
  const venueCounts = new Map<string, Set<string>>();
  for (const venue of venues) {
    const period = new Date(venue.period_start).toISOString();
    const keys = venueCounts.get(period) ?? new Set<string>();
    keys.add(venue.event_key); venueCounts.set(period, keys);
  }

  function entry(start: string, kind: "wave" | "week"): AdminWaveIndexEntry {
    const startsAt = new Date(start).toISOString();
    const period = weeklyPeriodBounds(new Date(start));
    return {
      key: `${kind}:${startsAt}`, kind, startsAt, periodStart: period.startsAt.toISOString(), endsAt: period.endsAt.toISOString(),
      fieldCount: 0, eventVenueCount: venueCounts.get(period.startsAt.toISOString())?.size ?? 0, legacyAssignment: null,
    };
  }
  function ensureWave(start: string) {
    const key = new Date(start).toISOString();
    let wave = waves.get(key);
    if (!wave) { wave = entry(key, "wave"); waves.set(key, wave); }
    return wave;
  }
  for (const field of fields) if (Number.isFinite(Date.parse(field.wave_start))) ensureWave(field.wave_start).fieldCount++;
  for (const assignment of assignments) ensureWave(assignment.wave_start).legacyAssignment = assignment;
  const rows = [...waves.values()];
  const represented = new Set(rows.map(row => row.periodStart));
  // Event venues are weekly, not wave-specific. Do not invent a wave when only a venue exists.
  for (const period of venueCounts.keys()) if (!represented.has(period)) rows.push(entry(period, "week"));
  return rows.sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
}
