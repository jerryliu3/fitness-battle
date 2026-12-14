import { createRaceCourse, type RaceCourse } from "./race-course";
import fixture from "../fixtures/marathon-race-routes.json";
import { weeklyRaceRouteIndex } from "./race-route-rotation";
import {
  weeklyEventRouteId,
  type WeeklyCompeteEventKey,
} from "./weekly-event-venues";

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
): MarathonRaceRouteRecord {
  const routeId = weeklyEventRouteId(
    periodStartIso,
    eventKey,
    sortedCatalog.map((entry) => entry.id),
  );
  return sortedCatalog.find((entry) => entry.id === routeId) ?? sortedCatalog[0]!;
}

export function bundledMarathonRaceCourse(epochMs: number = Date.now()): RaceCourse {
  const route = marathonRaceRouteAt(epochMs);
  return createRaceCourse(route.name, route.coordinates);
}