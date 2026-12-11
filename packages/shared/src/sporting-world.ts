import type { CompeteState, SportId } from "./compete/sports";
import { competitionQueue } from "./compete/participation";
import { SPORTS } from "./compete/sports";
import { marathonRaceRouteAt, MARATHON_RACE_ROUTE_CATALOG, type MarathonRaceRouteRecord } from "./marathon-race-routes";
import type { RaceCourse } from "./race-course";

export type SportingWorldZoomBand = "EARTH VIEW" | "REGIONAL VIEW" | "LOCAL VIEW";

export type SportingWorldPin = {
  id: string;
  sport: SportId;
  sportName: string;
  title: string;
  shortLabel: string;
  location: string;
  coordinate: [number, number];
  status: "Registered" | "Upcoming wave" | "Open this week" | "Route catalog";
  activeWeek: boolean;
  registered: boolean;
};

export type SportingWorldModel = {
  focusSport: SportId;
  pins: SportingWorldPin[];
  defaultSelectedId: string;
};

export const SPORTING_WORLD_ZOOM = {
  earth: 0.65,
  zoomInTarget: 6.2,
  ctaThreshold: 5.5,
} as const;

export function sportingWorldZoomBand(zoom: number): SportingWorldZoomBand {
  if (zoom >= 7) return "LOCAL VIEW";
  if (zoom >= 3) return "REGIONAL VIEW";
  return "EARTH VIEW";
}

export function sportingWorldCtaLabel(
  zoom: number,
  pin: Pick<SportingWorldPin, "registered">,
): string {
  if (zoom < SPORTING_WORLD_ZOOM.ctaThreshold) return "Zoom in ›";
  return pin.registered ? "See race ›" : "Register ›";
}

export function resolveSportingWorldFocusSport(state: CompeteState): SportId {
  const optedInGps = state.ratings.filter(
    (r) => r.optedIn && (r.sport === "running" || r.sport === "cycling" || r.sport === "walking"),
  );
  return (
    optedInGps.find((r) => r.sport === state.primary)?.sport ??
    optedInGps[0]?.sport ??
    (state.primary === "running" || state.primary === "cycling" || state.primary === "walking"
      ? state.primary
      : "running")
  );
}

function shortCityLabel(location: string, fallbackName: string): string {
  const head = location.split(",")[0]?.trim();
  if (head) return head;
  const trimmed = fallbackName.trim();
  return trimmed.length > 18 ? `${trimmed.slice(0, 17)}…` : trimmed || "Course";
}

function catalogLocationForCourse(courseName: string): MarathonRaceRouteRecord | undefined {
  const normalized = courseName.trim().toLowerCase();
  return MARATHON_RACE_ROUTE_CATALOG.find(
    (entry) => entry.name.toLowerCase() === normalized,
  );
}

/** Build the Compete landing globe pins from real competition state and catalog courses. */
export function buildSportingWorldModel(
  state: CompeteState,
  now: Date,
  loadedCourse?: RaceCourse | null,
): SportingWorldModel {
  const focusSport: SportId = resolveSportingWorldFocusSport(state);
  const sportName = SPORTS.find((s) => s.id === focusSport)?.name ?? "Running";
  const isOptedIn = state.ratings.some((r) => r.sport === focusSport && r.optedIn);
  const queue = isOptedIn ? competitionQueue(state, focusSport, now) : null;
  const isQueued = Boolean(queue?.queued || queue?.awaitingField);

  const weekRoute = marathonRaceRouteAt(now.getTime());
  const matchedCourseRecord = loadedCourse ? catalogLocationForCourse(loadedCourse.name) : undefined;
  const activeCoordinate: [number, number] =
    loadedCourse?.coordinates[0]
      ? [loadedCourse.coordinates[0][0], loadedCourse.coordinates[0][1]]
      : weekRoute.coordinates[0]!;
  const activeLocation = matchedCourseRecord?.location ?? weekRoute.location;
  const activeTitle = loadedCourse?.name ?? weekRoute.name;
  const activeId = matchedCourseRecord?.id ?? weekRoute.id;
  const activeStatus: SportingWorldPin["status"] = !isOptedIn
    ? "Open this week"
    : isQueued
      ? "Upcoming wave"
      : "Registered";

  const activePin: SportingWorldPin = {
    id: `world:${activeId}`,
    sport: focusSport,
    sportName,
    title: activeTitle,
    shortLabel: shortCityLabel(activeLocation, activeTitle),
    location: activeLocation,
    coordinate: activeCoordinate,
    status: activeStatus,
    activeWeek: true,
    registered: isOptedIn,
  };

  const catalogPins: SportingWorldPin[] = MARATHON_RACE_ROUTE_CATALOG.filter(
    (route) => route.id !== activeId && route.coordinates.length > 0,
  ).map((route) => ({
    id: `world:${route.id}`,
    sport: focusSport,
    sportName,
    title: route.name,
    shortLabel: shortCityLabel(route.location, route.name),
    location: route.location,
    coordinate: [route.coordinates[0]![0], route.coordinates[0]![1]],
    status: "Route catalog",
    activeWeek: false,
    registered: isOptedIn,
  }));

  return {
    focusSport,
    pins: [activePin, ...catalogPins],
    defaultSelectedId: activePin.id,
  };
}
