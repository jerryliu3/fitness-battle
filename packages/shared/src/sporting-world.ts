import type { CompeteState, SportId } from "./compete/sports";
import { competitionQueue } from "./compete/participation";
import { SPORTS } from "./compete/sports";
import { marathonRaceRouteAt, MARATHON_RACE_ROUTE_CATALOG, type MarathonRaceRouteRecord } from "./marathon-race-routes";
import { competitionCourseWindow } from "./phone-views";
import type { RaceCourse } from "./race-course";

export type SportingWorldPin = {
  id: string;
  sport: SportId;
  sportName: string;
  title: string;
  shortLabel: string;
  location: string;
  coordinate: [number, number];
  status: "Registered" | "Upcoming wave" | "Open this week" | null;
  activeWeek: boolean;
  registered: boolean;
};

export type SportingWorldModel = {
  focusSport: SportId;
  pins: SportingWorldPin[];
  defaultSelectedId: string;
};

export const SPORTING_WORLD_ZOOM = {
  earth: 1.13,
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

function catalogLocationForCourse(
  courseName: string,
  coordinate?: readonly [number, number],
): MarathonRaceRouteRecord | undefined {
  const normalized = courseName.trim().toLowerCase();
  const byName = MARATHON_RACE_ROUTE_CATALOG.find(
    (entry) => entry.name.toLowerCase() === normalized,
  );
  if (byName) return byName;
  if (!coordinate) return undefined;
  return MARATHON_RACE_ROUTE_CATALOG.find(
    (entry) =>
      entry.coordinates[0] &&
      sportingWorldAngularDistanceRad(coordinate, entry.coordinates[0]) < 0.008,
  );
}

const GEOGRAPHIC_WORLD_SPORTS: readonly SportId[] = ["running", "cycling", "walking"];

function isRaceCourseObject(value: unknown): value is RaceCourse {
  return Boolean(value && typeof value === "object" && "name" in value && "coordinates" in value);
}

/** Build the Compete landing globe pins from real active weekly competition state. */
export function buildSportingWorldModel(
  state: CompeteState,
  now: Date,
  courseOrMap?: RaceCourse | Partial<Record<SportId, RaceCourse | null>> | null,
): SportingWorldModel {
  const focusSport: SportId = resolveSportingWorldFocusSport(state);
  const orderedSports: SportId[] = [
    focusSport,
    ...GEOGRAPHIC_WORLD_SPORTS.filter((sport) => sport !== focusSport),
  ];

  const pins: SportingWorldPin[] = [];
  const seenIds = new Set<string>();

  for (const sport of orderedSports) {
    const sportName = SPORTS.find((s) => s.id === sport)?.name ?? "Running";
    const isOptedIn = state.ratings.some((r) => r.sport === sport && r.optedIn);
    const queue = isOptedIn ? competitionQueue(state, sport, now) : null;
    const isQueued = Boolean(queue?.queued || queue?.awaitingField);

    const loadedCourse = isRaceCourseObject(courseOrMap)
      ? sport === focusSport
        ? courseOrMap
        : null
      : courseOrMap?.[sport] ?? null;
    const periodStartMs = competitionCourseWindow(state, now, sport).startsAt.getTime();
    const weekRoute = marathonRaceRouteAt(periodStartMs);
    const loadedCoord: [number, number] | undefined = loadedCourse?.coordinates[0]
      ? [loadedCourse.coordinates[0][0], loadedCourse.coordinates[0][1]]
      : undefined;
    const matchedCourseRecord = loadedCourse
      ? catalogLocationForCourse(loadedCourse.name, loadedCoord)
      : undefined;
    const activeCoordinate: [number, number] = loadedCoord ?? weekRoute.coordinates[0]!;
    const activeLocation = matchedCourseRecord?.location ?? (loadedCourse ? loadedCourse.name : weekRoute.location);
    const activeTitle = loadedCourse?.name ?? weekRoute.name;
    const activeId = matchedCourseRecord?.id ?? (loadedCourse ? loadedCourse.name : weekRoute.id);
    const pinId = `world:${activeId}`;
    if (seenIds.has(pinId)) continue;
    seenIds.add(pinId);

    const status: SportingWorldPin["status"] = !isOptedIn
      ? "Open this week"
      : isQueued
        ? "Upcoming wave"
        : "Registered";

    pins.push({
      id: pinId,
      sport,
      sportName,
      title: activeTitle,
      shortLabel: shortCityLabel(activeLocation, activeTitle),
      location: activeLocation,
      coordinate: activeCoordinate,
      status,
      activeWeek: true,
      registered: isOptedIn,
    });
  }

  return {
    focusSport,
    pins,
    defaultSelectedId: pins[0]!.id,
  };
}
