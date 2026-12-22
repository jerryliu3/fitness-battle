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

export function activeWeeklyRouteIdsForSport(competeSport: "running" | "cycling"): string[] {
  return PIN_LIST.filter((pin) => pin.competeSport === competeSport)
    .map((pin) => pin.id)
    .sort((a, b) => a.localeCompare(b));
}

export function weeklyRaceRoutePinById(routeId: string): WeeklyRaceRoutePin | undefined {
  return pinsById.get(routeId);
}

/** Matches production shuffle over bundled active catalog ids for one weekly event. */
export function weeklyRaceRoutePinForEvent(
  periodStartIso: string,
  eventKey: WeeklyCompeteEventKey,
): WeeklyRaceRoutePin {
  const poolSport = competeSportForWeeklyEvent(eventKey) ?? "running";
  const activeIds = activeWeeklyRouteIdsForSport(poolSport);
  const routeId = weeklyEventRouteId(periodStartIso, eventKey, activeIds);
  const pin = routeId ? pinsById.get(routeId) : undefined;
  return pin ?? pinsById.get(activeIds[0]!) ?? PIN_LIST[0]!;
}

export function findWeeklyRaceRoutePin(
  courseName: string,
  coordinate?: readonly [number, number],
): WeeklyRaceRoutePin | undefined {
  const normalized = courseName.trim().toLowerCase();
  const byName = PIN_LIST.find((entry) => entry.name.toLowerCase() === normalized);
  if (byName) return byName;
  if (!coordinate) return undefined;
  let best: WeeklyRaceRoutePin | undefined;
  let bestDist = 0.008;
  for (const entry of PIN_LIST) {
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