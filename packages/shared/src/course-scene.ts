import { formatArenaSteps } from "./compete-field-view";
import { courseMetreBucket, courseOverlapLaterals } from "./course-pass-lateral";
import { COURSE_MAX_ZOOM, raceCourseDisplayLine, raceCourseRacerPosition, raceCourseSubline, raceCourseTrail, raceEffortMetres, type RaceCourse } from "./race-course";
import { formatActivityRecency, isActivityLive } from "./activity-age";
import { ordinalPlace, type ArenaSceneLane } from "./arena-view";
import { MEDAL_GOLD } from "./appearance";
import { COURSE_MARKER_SELECTED_SCALE, participantAccentColor } from "./participant-color";
import type { LngLat } from "./routeGeoUtils";

export const RACE_LANE_SPACING_METRES = .42;
export const RACE_OVERLAY_WIDTH_PIXELS = 8;
export const RACE_SEPARATE_WIDTH_PIXELS = 4;

/** Zoom-scaled Mapbox line-width expression (~1 street lane at street zoom, sharp & thin zoomed out, capped max). */
export function raceCourseLineWidthExpression(sharedLane = true): [
  "interpolate",
  ["exponential", 2],
  ["zoom"],
  13,
  number,
  16,
  number,
  19,
  number,
  20,
  number,
] {
  return ["interpolate", ["exponential", 2], ["zoom"], 13, sharedLane ? 3 : 2, 16, sharedLane ? 7 : 4, 19, sharedLane ? 22 : 11, 20, sharedLane ? 26 : 14];
}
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

function buildCourseGeometry(
  course: RaceCourse,
  lanes: readonly ArenaSceneLane[],
  unit: string,
  spacing: number,
  anchorId: string,
  includeTrails: boolean,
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
    return metres === null ? null : { ...lane, ...raceCourseRacerPosition(course, metres, offsets.get(lane.id)), leader: lane.leader ?? (lane.value >= leaderValue) };
  }).filter(athlete => athlete !== null);
  const trails = { type: "FeatureCollection" as const, features: athletes.filter(athlete => includeTrails && athlete.metres > 0).map(athlete => ({
    type: "Feature" as const, id: athlete.id,
    properties: { color: participantAccentColor(false), priority: 0 },
    geometry: { type: "LineString" as const, coordinates: raceCourseTrail(course, athlete.metres, athlete.lateralMetres) },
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
  trailMode: boolean | "ribbon",
  passLaterals?: Readonly<Record<string, number>>,
) {
  const roster = lanes.filter((lane) => !lane.ghost);
  const leaderValue = Math.max(...roster.map((lane) => lane.value));
  const prepared = roster
    .map((lane) => {
      const metres = raceEffortMetres(lane.value, unit);
      return metres === null ? null : { lane, metres };
    })
    .filter((entry): entry is { lane: ArenaSceneLane; metres: number } => entry !== null);
  const spacing = Math.max(courseLaneSpacing(roster), 8);
  const startOffsets = startLineLateralOffsets(
    prepared.map(({ lane, metres }) => ({ id: lane.id, metres, you: lane.you })),
    spacing,
  );
  const overlapOffsets = courseOverlapLaterals(
    prepared.map(({ lane, metres }) => ({ id: lane.id, metres })),
    spacing,
  );
  const passActiveBuckets = new Set<number>();
  if (passLaterals) {
    for (const { lane, metres } of prepared) {
      if (Math.abs(passLaterals[lane.id] ?? 0) > 1e-6) passActiveBuckets.add(courseMetreBucket(metres));
    }
  }
  const mergedOffsets = new Map<string, number>();
  for (const { lane, metres } of prepared) {
    const id = lane.id;
    const start = startOffsets.get(id) ?? 0;
    const pass = passLaterals?.[id] ?? 0;
    const overlap =
      pass === 0 && metres > 0 && !passActiveBuckets.has(courseMetreBucket(metres))
        ? (overlapOffsets.get(id) ?? 0)
        : 0;
    const lateral = trailMode === "ribbon" && id === selectedId ? 0 : (metres === 0 ? start : 0) + pass + overlap;
    if (Math.abs(lateral) > 1e-6) mergedOffsets.set(id, lateral);
  }
  const athletes = prepared.map(({ lane, metres }) => ({
    ...lane,
    ...raceCourseRacerPosition(course, metres, mergedOffsets.get(lane.id) ?? 0),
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
  const trailMetres = trailTarget ? trailTarget.metres : 0;
  const trailLateral =
    passLaterals && trailTarget && Object.values(passLaterals).some((value) => Math.abs(value) > 1e-6)
      ? 0
      : (trailTarget?.lateralMetres ?? 0);
  const completedLine = trailMode === true && trailTarget && trailMetres >= course.length && !trailLateral
    ? raceCourseDisplayLine(course, 0, course.length, 0)
    : undefined;
  const trails = {
    type: "FeatureCollection" as const,
    features:
      trailMode !== "ribbon" && trailTarget && trailMetres > 0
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
                coordinates: completedLine ?? raceCourseTrail(course, trailMetres, trailLateral),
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
    trailMode: boolean | "ribbon";
    anchor: string;
    selectedId?: string;
    passLaterals?: Readonly<Record<string, number>>;
    geometry: ReturnType<typeof buildCourseGeometry>;
  }
>();
export function raceCourseScene(
  course: RaceCourse,
  lanes: readonly ArenaSceneLane[],
  unit: string,
  selectedId: string,
  sharedProfileLane = true,
  trailMode: boolean | "ribbon" = false,
  finishRouteMetres?: number | null,
  passLaterals?: Readonly<Record<string, number>>,
) {
  const anchor = lanes.find((lane) => lane.you && !lane.ghost)?.id ?? "";
  const finishMetres = finishRouteMetres != null && finishRouteMetres > 0
    ? Math.min(finishRouteMetres, course.length)
    : null;
  const dynamicPassLaterals =
    sharedProfileLane &&
    passLaterals &&
    Object.values(passLaterals).some((value) => Math.abs(value) > 1e-6)
      ? passLaterals : undefined;
  let cached = geometryCache.get(course);
  if (
    !cached ||
    cached.lanes !== lanes ||
    cached.unit !== unit ||
    cached.sharedProfileLane !== sharedProfileLane ||
    cached.trailMode !== trailMode ||
    cached.anchor !== anchor ||
    cached.passLaterals !== dynamicPassLaterals ||
    (sharedProfileLane && cached.selectedId !== selectedId)
  ) {
    const geometry = sharedProfileLane
      ? buildSharedProfileLaneGeometry(
          course,
          lanes,
          unit,
          selectedId,
          trailMode,
          dynamicPassLaterals,
        )
      : buildCourseGeometry(
          course,
          lanes,
          unit,
          courseLaneSpacing(lanes),
          anchor,
          trailMode !== "ribbon",
        );
    cached = {
      lanes,
      unit,
      sharedProfileLane,
      trailMode,
      anchor,
      selectedId: sharedProfileLane ? selectedId : undefined,
      passLaterals: dynamicPassLaterals,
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

export const COURSE_BENCHMARK_PIN_BASE_PX = 48;
export const COURSE_BENCHMARK_PIN_MIN_ZOOM = COURSE_PORTRAIT_MIN_ZOOM;
export const COURSE_BENCHMARK_PIN_FULL_ZOOM = COURSE_PORTRAIT_FULL_ZOOM;
/** Mapbox `text-size` for Start/Goal labels on the crosswalk bands. */
export function raceCourseBenchmarkLabelTextSize(): [
  "interpolate",
  ["exponential", 2],
  ["zoom"],
  number,
  number,
  number,
  number,
  number,
  number,
] {
  return ["interpolate", ["exponential", 2], ["zoom"], 14, 5, 16, 13, 19, 96];
}

/** Scale relative to the zoomed-in goal pin width (26px) — tracks focal portrait diameter. */
export function courseBenchmarkPinScale(zoom = COURSE_BENCHMARK_PIN_FULL_ZOOM) {
  return courseGoalPinLayout(zoom).pinWidth / 26;
}

export const COURSE_GOAL_PIN_VIEW_W = 24;
export const COURSE_GOAL_PIN_VIEW_H = 38;
/** Matches `SHELL_TYPOGRAPHY.label` — pin UI does not scale label type with zoom. */
export const COURSE_GOAL_LABEL_LINE_HEIGHT = 18;
/** Minimum marker width so "Goal" stays on one line at label size (13px semi-bold). */
export const COURSE_GOAL_LABEL_MIN_WIDTH = 36;

export type CourseGoalPinLayout = {
  width: number;
  height: number;
  pinWidth: number;
  pinHeight: number;
  labelGap: number;
  anchorX: number;
  anchorY: number;
};

/** Viewport-pinned goal marker — head size tracks the selected on-course portrait. */
export function courseGoalPinLayout(zoom = COURSE_BENCHMARK_PIN_FULL_ZOOM): CourseGoalPinLayout {
  const focalDiameter = 2 * coursePortraitRadius(zoom, true) * COURSE_MARKER_SELECTED_SCALE;
  const pinWidth = Math.max(14, Math.round(focalDiameter * 0.58));
  const scale = pinWidth / 26;
  const pinHeight = Math.round(COURSE_GOAL_PIN_VIEW_H * (pinWidth / COURSE_GOAL_PIN_VIEW_W));
  const labelGap = Math.max(2, Math.round(3 * scale));
  const labelHeight = COURSE_GOAL_LABEL_LINE_HEIGHT;
  const width = Math.max(pinWidth, Math.round(38 * scale), COURSE_GOAL_LABEL_MIN_WIDTH);
  const height = labelHeight + labelGap + pinHeight;
  return {
    width,
    height,
    pinWidth,
    pinHeight,
    labelGap,
    anchorX: 0.5,
    anchorY: 1,
  };
}

const MERCATOR_METRES_PER_POINT = 78271.516964;

/** Map zoom that frames the start-line athlete row at full portrait size for a given latitude. */
export function courseStartLineOverviewZoom(
  latitude: number,
  lineupHalfWidthMetres: number,
  markerPixelSpan: number,
): number {
  const spanMetres = 2 * lineupHalfWidthMetres;
  const metresPerPoint = spanMetres / markerPixelSpan;
  return Math.log2(MERCATOR_METRES_PER_POINT * Math.cos(latitude * Math.PI / 180) / metresPerPoint);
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
