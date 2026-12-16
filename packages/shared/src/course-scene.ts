import { formatArenaSteps } from "./compete-field-view";
import { COURSE_MAX_ZOOM, raceCourseRacerPosition, raceCourseSubline, raceCourseTrail, raceEffortMetres, type RaceCourse } from "./race-course";
import { formatActivityRecency, isActivityLive } from "./activity-age";
import { ordinalPlace, type ArenaSceneLane } from "./arena-view";
import { MEDAL_GOLD } from "./appearance";
import { participantAccentColor } from "./participant-color";
import type { LngLat } from "./routeGeoUtils";

export const RACE_LANE_SPACING_METRES = .42;
export const RACE_OVERLAY_WIDTH_PIXELS = 8;
/** Opaque geographic replay progress stroke (screen pixels) at {@link RACE_ROAD_REFERENCE_ZOOM}. */
export const RACE_REPLAY_PROGRESS_WIDTH_PIXELS = RACE_OVERLAY_WIDTH_PIXELS + 6;
/** Finish checkered band spans ~this multiple of the course path width. */
export const RACE_FINISH_BAND_PATH_MULTIPLIER = 4;
/** Target checkered band width at street zoom — roughly one paved lane on the map. */
export const RACE_ROAD_BAND_MIN_WIDTH_PIXELS = 30;
export const RACE_ROAD_REFERENCE_ZOOM = 16;

/** Road-spanning finish band; grows when the chase camera zooms in. */
export function raceRoadBandWidthPixels(zoom: number): number {
  const z = Number.isFinite(zoom) ? zoom : RACE_ROAD_REFERENCE_ZOOM;
  const scaled = RACE_ROAD_BAND_MIN_WIDTH_PIXELS * 2 ** (z - RACE_ROAD_REFERENCE_ZOOM);
  return Math.max(RACE_ROAD_BAND_MIN_WIDTH_PIXELS, scaled);
}

/** Earned route stroke; finish band is {@link RACE_FINISH_BAND_PATH_MULTIPLIER}× this width. */
export function raceCoursePathWidthPixels(zoom: number): number {
  return raceRoadBandWidthPixels(zoom) / RACE_FINISH_BAND_PATH_MULTIPLIER;
}

export function raceFinishMarkerBandWidth(pathWidthPx: number, zoom?: number): number {
  const fromPath = pathWidthPx * RACE_FINISH_BAND_PATH_MULTIPLIER;
  if (zoom !== undefined && Number.isFinite(zoom)) {
    return Math.max(fromPath, raceRoadBandWidthPixels(zoom));
  }
  return fromPath;
}

export const RACE_SEPARATE_WIDTH_PIXELS = 4;
export const RACE_SELECTED_RADIUS_PIXELS = 9;
export const RACE_ATHLETE_RADIUS_PIXELS = 7;
export const RACE_LOCAL_RADIUS_METRES = 250;

/** Initial local ground span, independent of field totals. Perspective/terrain can
 * show more distant scenery; this estimates the flat-ground viewport footprint
 * using Mapbox's default vertical field of view (2 * atan(1/3)). */
export function courseInitialZoom(latitude: number, height: number, pitch: number) {
  // At street pitch the horizon is in frame, so a full ground span is undefined.
  // Use the 60° footprint as a reference and start three zoom levels closer.
  const radians = Math.min(pitch, 60) * Math.PI / 180;
  const streetZoom = pitch > 60 ? 3 : 0;
  const perspective = 1 / (Math.cos(radians) * (1 - (Math.tan(radians) / 3) ** 2));
  return Math.max(0, Math.min(pitch > 60 ? COURSE_MAX_ZOOM : 20, streetZoom + Math.log2(78271.516964 * Math.cos(latitude * Math.PI / 180) * (height > 0 ? height : 600) * perspective / (2 * RACE_LOCAL_RADIUS_METRES))));
}

/** Previews contain you and reachable rivals while preserving full-field rank and leader state. */
export function coursePreviewLanes(lanes: readonly ArenaSceneLane[], unit: string) {
  const you = lanes.find(lane => lane.you && !lane.ghost);
  if (!you) return [];
  const metres = raceEffortMetres(you.value, unit);
  if (metres === null) return [];
  const roster = lanes.filter(lane => !lane.ghost);
  const leaderValue = roster.length ? Math.max(...roster.map(lane => lane.value)) : 0;
  return roster
    .filter(lane => raceEffortMetres(lane.value, unit) !== null)
    .map(lane => ({
      ...lane,
      rank: lane.rank ?? (1 + roster.filter(peer => peer.value > lane.value).length),
      leader: lane.leader ?? (lane.value >= leaderValue),
    }));
}

export function courseBaselineTrail(
  course: RaceCourse,
  finishRouteMetres: number,
  fromRouteMetres = 0,
): { type: "FeatureCollection"; features: readonly { type: "Feature"; id: string; properties: { role: string }; geometry: { type: "LineString"; coordinates: LngLat[] } }[] } {
  const coordinates = raceCourseSubline(course, fromRouteMetres, finishRouteMetres, 0);
  if (coordinates.length < 2) {
    return { type: "FeatureCollection", features: [] };
  }
  return {
    type: "FeatureCollection",
    features: [{
      type: "Feature",
      id: "course-baseline",
      properties: { role: "baseline" },
      geometry: { type: "LineString", coordinates },
    }],
  };
}

function courseOverviewCoordinates(
  course: RaceCourse,
  athletes: readonly { coordinate: LngLat }[],
  trails: { features: readonly { geometry: { coordinates: readonly LngLat[] } }[] },
): LngLat[] {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  const include = (coordinate: LngLat) => {
    const lng = coordinate[0] + 360 * Math.round((course.coordinates[0][0] - coordinate[0]) / 360);
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, coordinate[1]);
    north = Math.max(north, coordinate[1]);
  };
  for (const athlete of athletes) include(athlete.coordinate);
  for (const trail of trails.features) {
    for (const coordinate of trail.geometry.coordinates) include(coordinate);
  }
  return athletes.length ? [[west, south], [east, north]] : [];
}

function courseLaneSpacing(lanes: readonly ArenaSceneLane[]) {
  return lanes.some((lane) => lane.mystery) ? Math.max(RACE_LANE_SPACING_METRES, 8) : RACE_LANE_SPACING_METRES;
}

/** Symmetric lateral offsets for multiple athletes sharing the route start (0 m along-route). */
function startLineLateralOffsets(roster: readonly { id: string; metres: number; you?: boolean }[], spacing: number) {
  const offsets = new Map(roster.map((lane) => [lane.id, 0]));
  const atStart = roster.filter((lane) => lane.metres === 0);
  if (atStart.length < 2) return offsets;
  const ids = atStart.map((lane) => lane.id).sort();
  const you = atStart.find(lane => lane.you)?.id;
  if (you) { ids.splice(ids.indexOf(you), 1); ids.splice(Math.floor(ids.length / 2), 0, you); }
  ids.forEach((id, index) => offsets.set(id, (index - (ids.length - 1) / 2) * spacing));
  return offsets;
}

function capRouteMetres(metres: number, finishMetres: number | null) {
  return finishMetres != null ? Math.min(metres, finishMetres) : metres;
}

function buildCourseGeometry(
  course: RaceCourse,
  lanes: readonly ArenaSceneLane[],
  unit: string,
  spacing: number,
  anchorId: string,
  finishMetres: number | null,
) {
  const roster = lanes.filter(lane => !lane.ghost);
  const ids = roster.map(lane => lane.id).sort();
  const anchor = ids.includes(anchorId) ? anchorId : ids[0];
  const offsets = new Map([[anchor, 0]]);
  // The viewer owns the centerline; peers alternate to either side in stable ID order.
  ids.filter(id => id !== anchor).forEach((id, index) => offsets.set(id, (index % 2 ? 1 : -1) * (1 + Math.floor(index / 2)) * spacing));
  const leaderValue = Math.max(...roster.map(lane => lane.value));
  const athletes = roster.map(lane => {
    const metres = raceEffortMetres(lane.value, unit);
    return metres === null ? null : { ...lane, ...raceCourseRacerPosition(course, capRouteMetres(metres, finishMetres), offsets.get(lane.id)), leader: lane.leader ?? (lane.value >= leaderValue) };
  }).filter(athlete => athlete !== null);
  const trails = { type: "FeatureCollection" as const, features: athletes.filter(athlete => athlete.metres > 0).map(athlete => ({
    type: "Feature" as const, id: athlete.id,
    properties: { color: participantAccentColor(false), priority: 0 },
    geometry: { type: "LineString" as const, coordinates: raceCourseTrail(course, capRouteMetres(athlete.metres, finishMetres), athlete.lateralMetres) },
  })) };
  return {
    athletes,
    trails,
    overviewCoordinates: courseOverviewCoordinates(course, athletes, trails),
  };
}

/** Shared-lane profile view: one centerline trail for the focused athlete; rivals float on-route. */
function buildSharedProfileLaneGeometry(
  course: RaceCourse,
  lanes: readonly ArenaSceneLane[],
  unit: string,
  selectedId: string,
  stableTrail: boolean,
  finishMetres: number | null,
) {
  const roster = lanes.filter((lane) => !lane.ghost);
  const leaderValue = Math.max(...roster.map((lane) => lane.value));
  const prepared = roster
    .map((lane) => {
      const metres = raceEffortMetres(lane.value, unit);
      return metres === null ? null : { lane, metres };
    })
    .filter((entry): entry is { lane: ArenaSceneLane; metres: number } => entry !== null);
  const offsets = startLineLateralOffsets(
    prepared.map(({ lane, metres }) => ({ id: lane.id, metres, you: lane.you })),
    Math.max(courseLaneSpacing(roster), 8),
  );
  const athletes = prepared.map(({ lane, metres }) => ({
    ...lane,
    ...raceCourseRacerPosition(course, capRouteMetres(metres, finishMetres), offsets.get(lane.id) ?? 0),
    leader: lane.leader ?? (lane.value >= leaderValue),
  }));
  const explicitSelected = selectedId
    ? athletes.find((lane) => lane.id === selectedId)
    : undefined;
  const leader = athletes.reduce<typeof athletes[number] | undefined>(
    (best, lane) => (!best || lane.metres > best.metres ? lane : best),
    undefined,
  );
  const trailTarget = explicitSelected ?? leader;
  // After the first traversal the entire course is earned. Keep one forward
  // line as racers continue on the return leg instead of reversing its vertices.
  const trailMetres = trailTarget ? capRouteMetres(trailTarget.metres, finishMetres) : 0;
  const completedLine = stableTrail && trailTarget && trailMetres >= course.length && !trailTarget.lateralMetres
    ? (finishMetres != null ? raceCourseSubline(course, 0, finishMetres, 0) : course.coordinates)
    : undefined;
  const trails = {
    type: "FeatureCollection" as const,
    features:
      trailTarget && trailMetres > 0
        ? [
            {
              type: "Feature" as const,
              id: trailTarget.id,
              properties: {
                color: MEDAL_GOLD.srgb,
                priority: 1,
              },
              geometry: {
                type: "LineString" as const,
                coordinates: completedLine ?? raceCourseTrail(course, trailMetres, trailTarget.lateralMetres),
              },
            },
          ]
        : [],
  };
  return {
    athletes,
    trails,
    overviewCoordinates: courseOverviewCoordinates(course, athletes, trails),
  };
}

// Selection only updates dots and the camera; it must not resend every long trail to Mapbox.
const geometryCache = new WeakMap<
  RaceCourse,
  {
    lanes: readonly ArenaSceneLane[];
    unit: string;
    sharedProfileLane: boolean;
    stableTrail: boolean;
    anchor: string;
    finishMetres: number | null;
    selectedId?: string;
    geometry: ReturnType<typeof buildCourseGeometry>;
  }
>();
export function raceCourseScene(
  course: RaceCourse,
  lanes: readonly ArenaSceneLane[],
  unit: string,
  selectedId: string,
  sharedProfileLane = true,
  stableTrail = false,
  finishRouteMetres?: number | null,
) {
  const anchor = lanes.find((lane) => lane.you && !lane.ghost)?.id ?? "";
  const finishMetres = finishRouteMetres != null && finishRouteMetres > 0
    ? Math.min(finishRouteMetres, course.length)
    : null;
  let cached = geometryCache.get(course);
  if (
    !cached ||
    cached.lanes !== lanes ||
    cached.unit !== unit ||
    cached.sharedProfileLane !== sharedProfileLane ||
    cached.stableTrail !== stableTrail ||
    cached.anchor !== anchor ||
    cached.finishMetres !== finishMetres ||
    (sharedProfileLane && cached.selectedId !== selectedId)
  ) {
    const geometry = sharedProfileLane
      ? buildSharedProfileLaneGeometry(course, lanes, unit, selectedId, stableTrail, finishMetres)
      : buildCourseGeometry(
          course,
          lanes,
          unit,
          courseLaneSpacing(lanes),
          anchor,
          finishMetres,
        );
    cached = {
      lanes,
      unit,
      sharedProfileLane,
      stableTrail,
      anchor,
      finishMetres,
      selectedId: sharedProfileLane ? selectedId : undefined,
      geometry,
    };
    geometryCache.set(course, cached);
  }
  const { athletes, trails, overviewCoordinates: earnedOverview } = cached.geometry;
  const selected = athletes.find(lane => lane.id === selectedId) ?? athletes.find(lane => lane.you) ?? athletes[0];
  const progressMetres = selected?.metres ?? 0;
  const courseBaseline = finishMetres && progressMetres < finishMetres
    ? courseBaselineTrail(course, finishMetres, progressMetres)
    : { type: "FeatureCollection" as const, features: [] };
  const maxEarnedMetres = Math.max(0, ...athletes.map((athlete) => athlete.metres));
  const overviewCoordinates = finishMetres && maxEarnedMetres <= finishMetres
    ? courseOverviewCoordinates(course, athletes, courseBaseline)
    : earnedOverview;
  const calloutOrder = [...athletes].sort((a, b) => Number(Boolean(b.you)) - Number(Boolean(a.you)) || a.id.localeCompare(b.id));
  const slots = new Map(calloutOrder.map((athlete, index) => [athlete.id, index]));
  return {
    selected,
    trails,
    courseBaseline,
    finishRouteMetres: finishMetres,
    overviewCoordinates,
    callouts: athletes.map(athlete => ({ ...athlete, callout: courseCalloutLayout(slots.get(athlete.id) ?? 0) })),
    markers: { type: "FeatureCollection" as const, features: athletes.map(athlete => ({
      type: "Feature" as const, id: athlete.id,
      properties: { id: athlete.id, name: athlete.name, mystery: Boolean(athlete.mystery), you: Boolean(athlete.you), leader: athlete.leader, color: participantAccentColor(athlete.id === selected?.id), selected: athlete.id === selected?.id },
      geometry: { type: "Point" as const, coordinates: athlete.coordinate },
    })) },
  };
}

/** Geographic cards show each athlete’s full earned distance. */
export function courseAthleteDetail(lanes: readonly ArenaSceneLane[], lane: ArenaSceneLane, unit: string) {
  if (lanes.some(peer => peer.mystery)) return "";
  const rank = lane.rank ?? (1 + lanes.filter(peer => !peer.ghost && peer.value > lane.value).length);
  return `${ordinalPlace(rank)} · ${unit === "steps" ? formatArenaSteps(lane.value) : lane.value.toFixed(1)} ${unit}`;
}

export function courseAthleteSubdetail(
  _lanes: readonly ArenaSceneLane[],
  lane: ArenaSceneLane,
  unit: string,
  now: Date = new Date(),
): string | undefined {
  if (_lanes.some(peer => peer.mystery) || lane.ghost) return undefined;
  const volume = lane.lastActivityVolume;
  const recency = formatActivityRecency(lane.lastUpdated, now, true);
  if (volume === undefined || !recency) return undefined;
  return `+${unit === "steps" ? formatArenaSteps(volume) : volume.toFixed(1)} ${unit} • ${recency}`;
}

export function courseAthleteSubdetailLive(
  lane: ArenaSceneLane,
  now: Date = new Date(),
): boolean {
  return isActivityLive(lane.lastUpdated, now);
}

export const COURSE_PORTRAIT_MIN_RADIUS = 10;
export const COURSE_PORTRAIT_MAX_RADIUS = 20;
export const COURSE_PORTRAIT_MIN_ZOOM = 11;
export const COURSE_PORTRAIT_FULL_ZOOM = 17;

/** Scale course portraits smoothly between overview and local zoom while respecting min/max caps. */
export function coursePortraitRadius(zoom = COURSE_PORTRAIT_FULL_ZOOM, focal = false) {
  const maxRadius = focal ? COURSE_PORTRAIT_MAX_RADIUS : 18;
  const minRadius = focal ? COURSE_PORTRAIT_MIN_RADIUS : 9;
  if (!Number.isFinite(zoom)) return maxRadius;
  const t = Math.max(
    0,
    Math.min(1, (zoom - COURSE_PORTRAIT_MIN_ZOOM) / (COURSE_PORTRAIT_FULL_ZOOM - COURSE_PORTRAIT_MIN_ZOOM)),
  );
  return minRadius + (maxRadius - minRadius) * t;
}

/** Portrait node floor tied to replay path thickness so the athlete badge scales with the course. */
export function coursePortraitRadiusForPath(zoom: number, pathWidthPx: number, focal = false): number {
  const pathFloor = pathWidthPx * (focal ? 1.45 : 1.25) + (focal ? 2 : 1);
  return Math.max(coursePortraitRadius(zoom, focal), pathFloor);
}

/** Stable screen-space tiers keep tied racers' cards from stacking on one another. */
export function courseCalloutLayout(slot: number) {
  const tier = Math.floor(slot / 2);
  const row = tier === 0 ? 0 : (tier % 2 ? -1 : 1) * Math.ceil(tier / 2);
  const left = slot % 2 === 0;
  const y = -100 + row * 54;
  const originY = 18 + Math.max(0, -y);
  const height = originY + Math.max(0, y + 48) + 2;
  return { left, y, originY, height, originX: left ? 170 : 0, cardTop: originY + y };
}

/** Ranked callers share the same compact roster in live fields and every replay. */
export function coursePositionLeaders<T extends { id: string; you?: boolean }>(ranked: readonly T[]): T[] {
  const leaders = ranked.slice(0, 3);
  const you = ranked.find(lane => lane.you);
  return you && !leaders.some(lane => lane.id === you.id) ? [...leaders, you] : leaders;
}
