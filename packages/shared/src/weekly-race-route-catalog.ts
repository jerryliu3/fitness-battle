import pinsFixture from "../fixtures/weekly-race-route-pins.json";
import {
  competeSportForWeeklyEvent,
  weeklyEventRouteId,
  type WeeklyCompeteEventKey,
} from "./weekly-event-venues";

export type WeeklyRaceRoutePin = {
  id: string;
  name: string;
  location: string;
  competeSport: "running" | "cycling";
  coordinate: [number, number];
};

const PIN_LIST = (pinsFixture as unknown as { pins: WeeklyRaceRoutePin[] }).pins as readonly WeeklyRaceRoutePin[];

const pinsById = new Map(PIN_LIST.map((pin) => [pin.id, pin]));

export const WEEKLY_RACE_ROUTE_PINS: readonly WeeklyRaceRoutePin[] = PIN_LIST;

function resolvePinList(pins?: readonly WeeklyRaceRoutePin[]): readonly WeeklyRaceRoutePin[] {
  return pins?.length ? pins : PIN_LIST;
}

function resolvePinsById(pins?: readonly WeeklyRaceRoutePin[]): Map<string, WeeklyRaceRoutePin> {
  if (!pins?.length) return pinsById;
  return new Map(pins.map((pin) => [pin.id, pin]));
}

/** Validates route pin rows from /api/onboarding/catalog. */
export function parseWeeklyRaceRoutePins(raw: unknown): readonly WeeklyRaceRoutePin[] | null {
  if (!Array.isArray(raw)) return null;
  const pins: WeeklyRaceRoutePin[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || !row.id.trim()) return null;
    if (typeof row.name !== "string" || !row.name.trim()) return null;
    if (typeof row.location !== "string" || !row.location.trim()) return null;
    if (
      !Array.isArray(row.coordinate) ||
      row.coordinate.length !== 2 ||
      typeof row.coordinate[0] !== "number" ||
      !Number.isFinite(row.coordinate[0]) ||
      typeof row.coordinate[1] !== "number" ||
      !Number.isFinite(row.coordinate[1])
    ) {
      return null;
    }
    const competeSport = row.competeSport === "cycling" ? "cycling" : "running";
    pins.push({
      id: row.id,
      name: row.name,
      location: row.location,
      competeSport,
      coordinate: [row.coordinate[0], row.coordinate[1]],
    });
  }
  return pins.length > 0 ? pins : null;
}

export function activeWeeklyRouteIdsForSport(
  competeSport: "running" | "cycling",
  pins?: readonly WeeklyRaceRoutePin[],
): string[] {
  return resolvePinList(pins)
    .filter((pin) => pin.competeSport === competeSport)
    .map((pin) => pin.id)
    .sort((a, b) => a.localeCompare(b));
}

export function weeklyRaceRoutePinById(
  routeId: string,
  pins?: readonly WeeklyRaceRoutePin[],
): WeeklyRaceRoutePin | undefined {
  return resolvePinsById(pins).get(routeId);
}

/** Matches production shuffle over bundled active catalog ids for one weekly event. */
export function weeklyRaceRoutePinForEvent(
  periodStartIso: string,
  eventKey: WeeklyCompeteEventKey,
  pins?: readonly WeeklyRaceRoutePin[],
): WeeklyRaceRoutePin {
  const list = resolvePinList(pins);
  const byId = resolvePinsById(pins);
  const poolSport = competeSportForWeeklyEvent(eventKey) ?? "running";
  const activeIds = activeWeeklyRouteIdsForSport(poolSport, list);
  const routeId = weeklyEventRouteId(periodStartIso, eventKey, activeIds);
  const pin = routeId ? byId.get(routeId) : undefined;
  return pin ?? byId.get(activeIds[0]!) ?? list[0]!;
}

export function findWeeklyRaceRoutePin(
  courseName: string,
  coordinate?: readonly [number, number],
  pins?: readonly WeeklyRaceRoutePin[],
): WeeklyRaceRoutePin | undefined {
  const list = resolvePinList(pins);
  const normalized = courseName.trim().toLowerCase();
  const byName = list.find((entry) => entry.name.toLowerCase() === normalized);
  if (byName) return byName;
  if (!coordinate) return undefined;
  let best: WeeklyRaceRoutePin | undefined;
  let bestDist = 0.008;
  for (const entry of list) {
    const dLng = entry.coordinate[0] - coordinate[0];
    const dLat = entry.coordinate[1] - coordinate[1];
    const approx = Math.hypot(dLng, dLat);
    if (approx < bestDist) {
      bestDist = approx;
      best = entry;
    }
  }
  return best;
}