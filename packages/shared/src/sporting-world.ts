import { ordinalPlace } from "./arena-view";
import { formatArenaVolume } from "./compete-field-view";
import { weeklyBoard } from "./compete/engine";
import { buildSleepView } from "./compete/health";
import { competitionQueue } from "./compete/participation";
import { competitionTrack, SPORTS, type CompeteState, type SportId } from "./compete/sports";
import { COMPETE_CATEGORIES, type CompeteCategory, type CompeteEvent } from "./compete-home";
import { marathonRaceRouteForEvent } from "./marathon-race-routes";
import {
  findWeeklyRaceRoutePin,
  WEEKLY_RACE_ROUTE_PINS,
  type WeeklyRaceRoutePin,
} from "./weekly-race-route-catalog";
import {
  competitionEasternWeekStartIso,
  type WeeklyCompeteEventKey,
} from "./weekly-event-venues";
import { weeklyPeriodBounds } from "./period";
import { competitionCourseWindow } from "./phone-views";
import type { RaceCourse } from "./race-course";
import { weeklyRaceRouteIndex } from "./race-route-rotation";
import { specialEventFormatLabel, type SpecialEventEdition } from "./special-events";

export type SportingWorldPinKind = "gps" | "metric" | "recovery" | "special";
export type SportingWorldSection = "enrolled" | "special" | "registration";

export type SportingWorldPin = {
  id: string;
  kind: SportingWorldPinKind;
  targetSection: SportingWorldSection;
  targetKey: string;
  categoryId?: CompeteCategory;
  sport: CompeteEvent;
  sportName: string;
  title: string;
  shortLabel: string;
  location: string;
  coordinate: [number, number];
  status: "Registered" | "Upcoming wave" | "Open this week" | null;
  activeWeek: boolean;
  registered: boolean;
};

export type SportingWorldEvent = {
  id: CompeteEvent;
  sport: CompeteEvent;
  sportName: string;
  pinId: string;
  geographic: boolean;
  shortLabel: string;
  location: string;
  courseTitle: string;
  status: "Registered" | "Upcoming wave" | "Available";
  registered: boolean;
  queued: boolean;
  totalLabel: string;
  totalValue: string;
  placeValue: string | null;
  ctaLabel: string;
};

export type SportingWorldSpecialPinMeta = {
  editionId: string;
  pinId: string;
  shortLabel: string;
  location: string;
  coordinate: [number, number];
};

export type SportingWorldSelectionTarget = {
  pinId: string;
  section: SportingWorldSection;
  targetKey: string;
  categoryId?: CompeteCategory;
};

export type SportingWorldModel = {
  focusSport: SportId;
  pins: SportingWorldPin[];
  defaultSelectedId: string;
  events: SportingWorldEvent[];
  specialPins: SportingWorldSpecialPinMeta[];
  defaultSelectedEventId: CompeteEvent;
};

export const SPORTING_WORLD_ZOOM = {
  earth: 1.13,
  zoomInTarget: 6.2,
  ctaThreshold: 5.5,
} as const;

type WorldCityRecord = {
  id: string;
  name: string;
  location: string;
  coordinate: [number, number];
};

const ALL_WORLD_CITIES: readonly WorldCityRecord[] = WEEKLY_RACE_ROUTE_PINS.map((pin) => ({
  id: pin.id,
  name: pin.name,
  location: pin.location,
  coordinate: pin.coordinate,
}));

/** Zoom level where the globe sphere fills `diameterPx` logical pixels (`D = (512 / π) * 2^z`). */
export function sportingWorldEarthZoom(diameterPx: number): number {
  const safeDiameter = Math.max(220, diameterPx);
  return Number(Math.max(0.4, Math.min(2.8, Math.log2((safeDiameter * Math.PI) / 512))).toFixed(2));
}

export function normalizeLongitude(lng: number): number {
  const wrapped = ((lng + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/** Shift a normalized longitude onto the same 360° branch as an unwrapped spin longitude. */
export function unwrapLongitudeNear(unwrappedLng: number, normalizedLng: number): number {
  const base = normalizeLongitude(unwrappedLng);
  let delta = normalizedLng - base;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return unwrappedLng + delta;
}

/**
 * Advance globe longitude for ambient rotation (eastward by default).
 * Use `wrap: false` for Mapbox camera centers so linear segments do not snap at ±180°.
 */
export function advanceGlobeSpinLongitude(
  lng: number,
  elapsedMs: number,
  degPerSec = 10.5,
  options?: { wrap?: boolean },
): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return options?.wrap === false ? lng : normalizeLongitude(lng);
  }
  const next = lng + (degPerSec * elapsedMs) / 1000;
  return options?.wrap === false ? next : normalizeLongitude(next);
}

/**
 * Mapbox camera target for the next spin segment. Longitude stays normalized for state, but when the
 * eastward (or westward) segment crosses ±180° we command a short unwrapped target (≤ one segment past
 * the antimeridian) so linear easing does not rewind. Never accumulates multi-turn longitude values.
 */
export function globeSpinCameraTargetLongitude(
  centerLngNormalized: number,
  segDeg: number,
  spinDegPerSec: number,
): number {
  const magnitude = Math.abs(segDeg);
  if (magnitude <= 0) return centerLngNormalized;

  if (spinDegPerSec >= 0) {
    const wrapped = normalizeLongitude(centerLngNormalized + magnitude);
    // Eastward cross of ±180°: normalized longitude jumps backward on the number line.
    if (wrapped + magnitude <= centerLngNormalized - 0.01) {
      return centerLngNormalized + magnitude;
    }
    return wrapped;
  }

  const wrapped = normalizeLongitude(centerLngNormalized - magnitude);
  if (wrapped - magnitude >= centerLngNormalized + 0.01) {
    return centerLngNormalized - magnitude;
  }
  return wrapped;
}

/**
 * Single auto-spin tick: normalized state only, with a short unwrapped camera target when crossing ±180°.
 * Never accumulates multi-revolution longitude — the caller must not merge map camera feedback into state.
 */
export function tickGlobeAutoSpin(
  centerLngNormalized: number,
  dtMs: number,
  segmentMs: number,
  spinDegPerSec: number,
): { centerLng: number; cameraLng: number; dtDeg: number; segDeg: number } {
  const dtDeg = (spinDegPerSec * Math.max(0, dtMs)) / 1000;
  const segDeg = (spinDegPerSec * segmentMs) / 1000;
  const centerLng = normalizeLongitude(centerLngNormalized + dtDeg);
  const cameraLng = globeSpinCameraTargetLongitude(centerLng, segDeg, spinDegPerSec);
  const span = Math.abs(normalizeLongitude(cameraLng - centerLng));
  const cap = Math.max(Math.abs(segDeg), 0.01) * 1.35;
  if (span > cap) {
    return {
      centerLng,
      cameraLng: normalizeLongitude(centerLng + Math.sign(spinDegPerSec || 1) * Math.abs(segDeg)),
      dtDeg,
      segDeg,
    };
  }
  return { centerLng, cameraLng, dtDeg, segDeg };
}

/** Spin smoothly near visible event hubs and ease faster across sparse ocean spans. */
export function adaptiveGlobeSpinDegPerSec(
  pins: readonly SportingWorldPin[],
  center: readonly [number, number],
  baseDegPerSec = 10.5,
  fastDegPerSec = 22,
  nearThresholdRad = 0.55,
): number {
  if (!pins.length) return baseDegPerSec;
  let minDist = Infinity;
  for (const pin of pins) {
    const d = sportingWorldAngularDistanceRad(center, pin.coordinate);
    if (d < minDist) minDist = d;
  }
  const inner = nearThresholdRad * 0.65;
  const outer = nearThresholdRad * 1.35;
  const t = Math.max(0, Math.min(1, (minDist - inner) / Math.max(0.001, outer - inner)));
  return baseDegPerSec + (fastDegPerSec - baseDegPerSec) * t;
}

/** Zoom and top padding so a curved globe horizon fills the upper viewport with balanced top whitespace. */
export function horizonGlobeFraming(width: number, height: number, topClearancePx = 96): { zoom: number; paddingTop: number } {
  const safeW = Math.max(280, width);
  const safeH = Math.max(480, height);
  const zoom = sportingWorldEarthZoom(Math.round(safeW * 1.38));
  const diameterPx = (512 / Math.PI) * Math.pow(2, zoom);
  const desiredCenterY = Math.max(0, topClearancePx) + diameterPx / 2;
  const paddingTop = Math.max(0, Math.min(Math.round(safeH * 0.65), Math.round(2 * desiredCenterY - safeH)));
  return { zoom, paddingTop };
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
  const dLng = normalizeLongitude(b[0] - a[0]) * DEG_TO_RAD;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * Math.atan2(Math.sqrt(Math.min(1, h)), Math.sqrt(Math.max(0, 1 - h)));
}

function maxVisiblePinRad(zoom: number): number {
  // Stay well inside the visible globe face (~75° max) so limb pins never flicker.
  return Math.min(1.3, 1.45 / Math.max(1, Math.pow(2, Math.max(0, zoom - 0.8) * 0.45)));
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
  const maxVisibleRad = maxVisiblePinRad(zoom);
  const visible = pins
    .map((pin) => ({
      id: pin.id,
      dist: sportingWorldAngularDistanceRad(center, pin.coordinate),
    }))
    .filter((entry) => entry.dist <= maxVisibleRad);

  if (!visible.length) return currentSelectedId;

  visible.sort((a, b) => a.dist - b.dist);
  const nearest = visible[0]!;
  const currentEntry = visible.find((entry) => entry.id === currentSelectedId);

  if (!currentEntry || currentEntry.id === nearest.id) return nearest.id;
  return nearest.dist < currentEntry.dist * hysteresisRatio ? nearest.id : currentEntry.id;
}

/**
 * Ambient Screen 0 city ticker selector: advances to an approaching visible city before
 * it crosses the center line, cycling roughly every ~1.5s on average without picking cities already behind center.
 */
export function selectHorizonSpinPin(
  pins: readonly SportingWorldPin[],
  center: readonly [number, number] | null | undefined,
  currentSelectedId: string,
  zoom: number = SPORTING_WORLD_ZOOM.earth,
  msSinceLastSwitch = Infinity,
  spinDegPerSec = 10.5,
  minDwellMs = 1500,
): string {
  if (!pins.length || !center || !Number.isFinite(center[0]) || !Number.isFinite(center[1])) {
    return currentSelectedId;
  }
  const dir = spinDegPerSec >= 0 ? 1 : -1;
  const maxVisibleRad = maxVisiblePinRad(zoom);
  const signedAhead = (lng: number) => normalizeLongitude(lng - center[0]) * dir;

  const currentPin = pins.find((pin) => pin.id === currentSelectedId);
  const currentVisible =
    currentPin != null && sportingWorldAngularDistanceRad(center, currentPin.coordinate) <= maxVisibleRad;
  if (currentVisible && currentPin) {
    // Never switch away while the active city is still approaching/crossing center or within min dwell.
    if (signedAhead(currentPin.coordinate[0]) > -5 || msSinceLastSwitch < minDwellMs) {
      return currentSelectedId;
    }
  }

  // Aim slightly ahead of center in the spin direction so the next city lights up before reaching center.
  const leadCenter: readonly [number, number] = [normalizeLongitude(center[0] + dir * 18), center[1]];
  const approaching = pins
    .map((pin) => ({
      id: pin.id,
      aheadLng: signedAhead(pin.coordinate[0]),
      visDist: sportingWorldAngularDistanceRad(center, pin.coordinate),
      leadDist: sportingWorldAngularDistanceRad(leadCenter, pin.coordinate),
    }))
    .filter((entry) => entry.visDist <= maxVisibleRad && entry.aheadLng >= 2 && entry.aheadLng <= 72);

  if (approaching.length > 0) {
    approaching.sort((a, b) => a.leadDist - b.leadDist);
    return approaching[0]!.id;
  }

  if (currentVisible) return currentSelectedId;
  return selectNearestVisiblePin(pins, leadCenter, currentSelectedId, zoom, 0.88);
}

/** CTA label adapts gently to zoom depth and event registration state. */
export function sportingWorldCtaLabel(zoom: number, pin: SportingWorldPin): string {
  if (zoom < SPORTING_WORLD_ZOOM.ctaThreshold) return "Zoom in ›";
  return pin.registered ? "Enter ›" : "Register ›";
}

export function resolveSportingWorldFocusSport(state: CompeteState): SportId {
  const optedIn = state.ratings.filter((r) => r.optedIn);
  return (
    optedIn.find((r) => r.sport === state.primary)?.sport ??
    optedIn[0]?.sport ??
    (SPORTS.some((s) => s.id === state.primary && (state.primary === "running" || state.primary === "cycling" || state.primary === "walking"))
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
  routePins?: readonly WeeklyRaceRoutePin[],
): WeeklyRaceRoutePin | undefined {
  return findWeeklyRaceRoutePin(courseName, coordinate, routePins);
}

const ALL_WORLD_EVENTS: readonly CompeteEvent[] = ["running", "cycling", "walking", "strength", "sleep"];

function categoryForEvent(eventId: CompeteEvent): CompeteCategory {
  return COMPETE_CATEGORIES.find((c) => (c.events as readonly string[]).includes(eventId))?.id ?? "distance";
}

function isRaceCourseObject(value: unknown): value is RaceCourse {
  return Boolean(value && typeof value === "object" && "name" in value && "coordinates" in value);
}

function eventCityFallback(
  eventId: CompeteEvent,
  periodStartIso: string,
  routePins?: readonly WeeklyRaceRoutePin[],
): WorldCityRecord {
  const route = marathonRaceRouteForEvent(periodStartIso, eventId as WeeklyCompeteEventKey, routePins);
  return { id: route.id, name: route.name, location: route.location, coordinate: route.coordinates[0]! };
}

/** Deterministic weekly host city for any standard Compete event (GPS, Strength, or Sleep). */
export function sportingWorldEventCity(
  state: CompeteState,
  eventId: CompeteEvent,
  now: Date,
  loadedCourse?: RaceCourse | null,
  routePins?: readonly WeeklyRaceRoutePin[],
): { pinId: string; location: string; shortLabel: string; title: string; coordinate: [number, number] } {
  const weekAnchor = eventId === "sleep" ? weeklyPeriodBounds(now) : competitionCourseWindow(state, now, eventId);
  const periodStartIso = competitionEasternWeekStartIso(weekAnchor.startsAt);
  if (loadedCourse) {
    const loadedCoord: [number, number] | undefined = loadedCourse.coordinates[0]
      ? [loadedCourse.coordinates[0][0], loadedCourse.coordinates[0][1]]
      : undefined;
    const matched = catalogLocationForCourse(loadedCourse.name, loadedCoord, routePins);
    const location = matched?.location ?? loadedCourse.name;
    const title = loadedCourse.name;
    const id = matched?.id ?? loadedCourse.name;
    return {
      pinId: `world:${eventId}:${id}`,
      location,
      shortLabel: shortCityLabel(location, title),
      title,
      coordinate: loadedCoord ?? eventCityFallback(eventId, periodStartIso, routePins).coordinate,
    };
  }
  const fallback = eventCityFallback(eventId, periodStartIso, routePins);
  return {
    pinId: `world:${eventId}:${fallback.id}`,
    location: fallback.location,
    shortLabel: shortCityLabel(fallback.location, fallback.name),
    title: fallback.name,
    coordinate: fallback.coordinate,
  };
}

/** Deterministic weekly host city for a special event edition. */
export function sportingWorldSpecialCity(
  edition: SpecialEventEdition,
  index: number,
  now: Date,
): SportingWorldSpecialPinMeta {
  const anchorMs = Number.isFinite(Date.parse(edition.startsAt)) ? Date.parse(edition.startsAt) : now.getTime();
  const baseIdx = weeklyRaceRouteIndex(anchorMs, ALL_WORLD_CITIES.length);
  const offset = (baseIdx + 5 + index * 2) % ALL_WORLD_CITIES.length;
  const city = ALL_WORLD_CITIES[offset]!;
  return {
    editionId: edition.id,
    pinId: `world:${city.id}:special:${edition.id}`,
    location: city.location,
    shortLabel: shortCityLabel(city.location, edition.title),
    coordinate: city.coordinate,
  };
}

/** Resolve which carousel event corresponds to a tapped or auto-selected globe pin without flickering among shared-city events. */
export function resolveSportingWorldEventForPin(
  events: readonly SportingWorldEvent[],
  pinId: string,
  currentEventId?: string | null,
): CompeteEvent | undefined {
  const current = events.find((event) => event.id === currentEventId && event.pinId === pinId);
  if (current) return current.id;
  return (
    events.find((event) => event.pinId === pinId && event.registered)?.id ??
    events.find((event) => event.pinId === pinId)?.id
  );
}

/** Resolve which Compete section and card should be scrolled into view and highlighted for a globe pin. */
export function resolveSportingWorldTarget(
  pins: readonly SportingWorldPin[],
  pinId: string,
  preferredTargetKey?: string | null,
): SportingWorldSelectionTarget | null {
  const preferred = preferredTargetKey
    ? pins.find((p) => p.id === pinId && p.targetKey === preferredTargetKey)
    : undefined;
  const match =
    preferred ??
    pins.find((p) => p.id === pinId && p.targetSection === "enrolled") ??
    pins.find((p) => p.id === pinId && p.targetSection === "special") ??
    pins.find((p) => p.id === pinId);
  if (!match) return null;
  return {
    pinId: match.id,
    section: match.targetSection,
    targetKey: match.targetKey,
    categoryId: match.categoryId,
  };
}

function eventCtaLabel(registered: boolean, queued: boolean): string {
  if (!registered) return "Join event ›";
  return queued ? "View registration ›" : "View event ›";
}

/** Build the Compete landing globe pins and weekly city assignments across enrolled, special, and registration events. */
export function buildSportingWorldModel(
  state: CompeteState,
  now: Date,
  courseOrMap?: RaceCourse | Partial<Record<CompeteEvent, RaceCourse | null>> | null,
  options?: { specialEvents?: readonly SpecialEventEdition[]; routePins?: readonly WeeklyRaceRoutePin[] },
): SportingWorldModel {
  const routePins = options?.routePins;
  const focusSport: SportId = resolveSportingWorldFocusSport(state);
  const orderedEvents: CompeteEvent[] = [
    focusSport,
    ...ALL_WORLD_EVENTS.filter((ev) => ev !== focusSport),
  ];

  const pins: SportingWorldPin[] = [];
  const cityByEvent = new Map<CompeteEvent, { pinId: string; location: string; shortLabel: string; title: string }>();
  const seenPinIds = new Set<string>();

  for (const eventId of orderedEvents) {
    const isSleep = eventId === "sleep";
    const isStrength = eventId === "strength";
    const isOptedIn = isSleep
      ? state.healthRatings.some((r) => r.metric === "sleep" && r.optedIn)
      : state.ratings.some((r) => r.sport === eventId && r.optedIn);
    const queue = isOptedIn ? competitionQueue(state, eventId, now) : null;
    const isQueued = Boolean(queue?.queued || queue?.awaitingField);
    const loadedCourse = isRaceCourseObject(courseOrMap)
      ? eventId === focusSport
        ? courseOrMap
        : null
      : courseOrMap?.[eventId] ?? null;

    const city = sportingWorldEventCity(state, eventId, now, loadedCourse, routePins);
    const sportName = isSleep
      ? "Recovery"
      : SPORTS.find((s) => s.id === eventId)?.name ?? (isStrength ? "Strength" : "Event");
    const kind: SportingWorldPinKind = isSleep ? "recovery" : isStrength ? "metric" : "gps";
    const targetSection: SportingWorldSection = isOptedIn ? "enrolled" : "registration";
    const status: SportingWorldPin["status"] = !isOptedIn
      ? "Open this week"
      : isQueued
        ? "Upcoming wave"
        : "Registered";

    cityByEvent.set(eventId, {
      pinId: city.pinId,
      location: city.location,
      shortLabel: city.shortLabel,
      title: city.title,
    });

    if (seenPinIds.has(city.pinId)) continue;
    seenPinIds.add(city.pinId);
    pins.push({
      id: city.pinId,
      kind,
      targetSection,
      targetKey: eventId,
      categoryId: targetSection === "registration" ? categoryForEvent(eventId) : undefined,
      sport: eventId,
      sportName,
      title: city.title,
      shortLabel: city.shortLabel,
      location: city.location,
      coordinate: city.coordinate,
      status,
      activeWeek: true,
      registered: isOptedIn,
    });
  }

  const specialPins: SportingWorldSpecialPinMeta[] = [];
  for (const [idx, edition] of (options?.specialEvents ?? []).entries()) {
    const meta = sportingWorldSpecialCity(edition, idx, now);
    specialPins.push(meta);
    const enrolled = Boolean(edition.entry);
    pins.push({
      id: meta.pinId,
      kind: "special",
      targetSection: "special",
      targetKey: edition.id,
      sport: edition.sport,
      sportName: specialEventFormatLabel(edition.config),
      title: edition.title,
      shortLabel: meta.shortLabel,
      location: meta.location,
      coordinate: meta.coordinate,
      status: enrolled ? "Registered" : "Open this week",
      activeWeek: true,
      registered: enrolled,
    });
  }

  const events: SportingWorldEvent[] = ALL_WORLD_EVENTS.map((eventId) => {
    const city = cityByEvent.get(eventId)!;
    if (eventId === "sleep") {
      const rating = state.healthRatings.find((r) => r.metric === "sleep");
      const registered = Boolean(rating?.optedIn);
      const queue = registered ? competitionQueue(state, "sleep", now) : null;
      const queued = Boolean(queue?.queued || queue?.awaitingField);
      const sleepView =
        registered && !queued && rating
          ? buildSleepView({
              name: state.name,
              nights: state.sleepNights,
              rating,
              results: state.healthResults,
              now,
            })
          : null;
      const hasScore = Boolean(sleepView && sleepView.nightsLogged > 0);
      return {
        id: "sleep",
        sport: "sleep",
        sportName: "Recovery",
        pinId: city.pinId,
        geographic: true,
        shortLabel: city.shortLabel,
        location: city.location,
        courseTitle: "7-night recovery",
        status: !registered ? "Available" : queued ? "Upcoming wave" : "Registered",
        registered,
        queued,
        totalLabel: hasScore ? "Contest score" : "Format",
        totalValue: hasScore && sleepView ? `${Math.round(sleepView.contestScore)} pts` : "Sleep · 7 nights",
        placeValue: hasScore && sleepView?.place ? ordinalPlace(sleepView.place) : null,
        ctaLabel: eventCtaLabel(registered, queued),
      };
    }

    const sport = eventId;
    const isOptedIn = state.ratings.some((r) => r.sport === sport && r.optedIn);
    const queue = isOptedIn ? competitionQueue(state, sport, now) : null;
    const queued = Boolean(queue?.queued || queue?.awaitingField);
    const board = isOptedIn && !queued ? weeklyBoard(state, sport, competitionTrack(sport), now) : [];
    const you = board.find((row) => row.you);
    const sportName = SPORTS.find((s) => s.id === sport)?.name ?? (sport === "strength" ? "Strength" : "Event");

    return {
      id: eventId,
      sport,
      sportName,
      pinId: city.pinId,
      geographic: true,
      shortLabel: city.shortLabel,
      location: city.location,
      courseTitle: sport === "strength" ? "Weekly · Duration" : city.title,
      status: !isOptedIn ? "Available" : queued ? "Upcoming wave" : "Registered",
      registered: isOptedIn,
      queued,
      totalLabel: isOptedIn && !queued && you ? "Current total" : sport === "strength" ? "Format" : "Course",
      totalValue:
        isOptedIn && !queued && you
          ? formatArenaVolume(sport, you, state.units)
          : sport === "strength"
            ? "Weekly · Duration"
            : city.title,
      placeValue: isOptedIn && !queued && you ? ordinalPlace(you.place) : null,
      ctaLabel: eventCtaLabel(isOptedIn, queued),
    };
  });

  const registeredGeo = events.find((e) => e.registered) ?? events[0]!;
  const defaultSelectedEventId = registeredGeo.id;
  const defaultSelectedId = registeredGeo.pinId ?? pins[0]!.id;

  return {
    focusSport,
    pins,
    defaultSelectedId,
    events,
    specialPins,
    defaultSelectedEventId,
  };
}
