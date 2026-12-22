import { createRaceCourse, type RaceCourse } from "./race-course";
import fixture from "../fixtures/marathon-race-routes.json";
import { weeklyRaceRouteIndex } from "./race-route-rotation";
import type { WeeklyCompeteEventKey } from "./weekly-event-venues";
import { weeklyRaceRoutePinForEvent, type WeeklyRaceRoutePin } from "./weekly-race-route-catalog";

export type MarathonRaceRouteRecord = {
  id: string;
  name: string;
  location: string;
  coordinates: [number, number][];
  sourceSlug: string;
  editionYear: number;
};

export const MARATHON_RACE_ROUTE_CATALOG = fixture.routes as unknown as readonly MarathonRaceRouteRecord[];

const sortedCatalog = [...MARATHON_RACE_ROUTE_CATALOG].sort((a, b) => a.id.localeCompare(b.id));

export function marathonRaceRouteAt(epochMs: number = Date.now()): MarathonRaceRouteRecord {
  return sortedCatalog[weeklyRaceRouteIndex(epochMs, sortedCatalog.length)]!;
}

export function marathonRaceRouteForEvent(
  periodStartIso: string,
  eventKey: WeeklyCompeteEventKey,
  routePins?: readonly WeeklyRaceRoutePin[],
): MarathonRaceRouteRecord {
  const pin = weeklyRaceRoutePinForEvent(periodStartIso, eventKey, routePins);
  const full = sortedCatalog.find((entry) => entry.id === pin.id);
  if (full) return full;
  return {
    id: pin.id,
    name: pin.name,
    location: pin.location,
    coordinates: [pin.coordinate],
    sourceSlug: pin.id,
    editionYear: 2026,
  };
}

export function bundledMarathonRaceCourse(epochMs: number = Date.now()): RaceCourse {
  const route = marathonRaceRouteAt(epochMs);
  return createRaceCourse(route.name, route.coordinates);
}