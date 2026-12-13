import type { CompeteState, SportId } from "./compete/sports";
import { competitionQueue } from "./compete/participation";
import { SPORTS } from "./compete/sports";
import { marathonRaceRouteAt, MARATHON_RACE_ROUTE_CATALOG, type MarathonRaceRouteRecord } from "./marathon-race-routes";
import type { RaceCourse } from "./race-course";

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
  earth: 1.22,
  zoomInTarget: 6.2,
  ctaThreshold: 5.5,
} as const;

/** Zoom level where the globe sphere fills `diameterPx` logical pixels (`D = (512 / π) * 2^z`). */
export function sportingWorldEarthZoom(diameterPx: number): number {
  const safeDiameter = Math.max(220, diameterPx);
  return Number(Math.max(0.4, Math.min(2.4, Math.log2((safeDiameter * Math.PI) / 512))).toFixed(2));
}

const DEG_TO_RAD = Math.PI / 180;

/** Great-circle angular distance in radians (naturally handles dateline wraparound). */
export function sportingWorldAngularDistanceRad(
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const lat1 = a[1] * DEG_TO_RAD;
  const lat2 = b[1] * DEG_TO_RAD;
  const dLat = lat2 - lat1;
  const dLng = (b[0] - a[0]) * DEG_TO_RAD;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * Math.atan2(Math.sqrt(Math.min(1, h)), Math.sqrt(Math.max(0, 1 - h)));
}

/**
 * Nearest visible destination to the viewport center, ignoring backside/off-screen pins.
 * Preserves current selection if nothing eligible is visible and applies hysteresis to prevent flicker.
 */
export function selectNearestVisiblePin(
  pins: readonly SportingWorldPin[],
  center: readonly [number, number] | null | undefined,
  currentSelectedId: string,
  zoom: number = SPORTING_WORLD_ZOOM.earth,
  hysteresisRatio = 0.78,
): string {
  if (!pins.length || !center || !Number.isFinite(center[0]) || !Number.isFinite(center[1])) {
    return currentSelectedId;
  }
  // Stay well inside the visible globe face (~75° max) so limb pins never flicker.
  const maxVisibleRad = Math.min(
    Math.PI * 0.42,
    Math.max(0.035, (Math.PI * 1.15) / Math.pow(2, Math.max(0, zoom))),
  );
  const visible = pins
    .map((pin) => ({
      pin,
      distance: sportingWorldAngularDistanceRad(center, pin.coordinate),
    }))
    .filter((entry) => entry.distance <= maxVisibleRad);
  if (!visible.length) return currentSelectedId;

  visible.sort((a, b) => {
    const diff = a.distance - b.distance;
    if (Math.abs(diff) > 0.001) return diff;
    if (a.pin.activeWeek !== b.pin.activeWeek) return a.pin.activeWeek ? -1 : 1;
    if (a.pin.registered !== b.pin.registered) return a.pin.registered ? -1 : 1;
    return a.pin.id.localeCompare(b.pin.id);
  });

  const nearest = visible[0]!;
  const current = visible.find((entry) => entry.pin.id === currentSelectedId);
  if (current && nearest.pin.id !== current.pin.id && nearest.distance >= current.distance * hysteresisRatio) {
    return current.pin.id;
  }
  return nearest.pin.id;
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
    registered: false,
  }));

  return {
    focusSport,
    pins: [activePin, ...catalogPins],
    defaultSelectedId: activePin.id,
  };
}
