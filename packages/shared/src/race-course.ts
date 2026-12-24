import { bearing, destination, distance, point } from "@turf/turf";
import { shortestAngleDiff, type LngLat } from "./routeGeoUtils";

export interface RaceCourse {
  name: string;
  coordinates: LngLat[];
  /** Prefix distances in metres; build once, then seek in O(log n). */
  metres: number[];
  length: number;
  /** Optional survey samples ordered along the official course. */
  elevation?: { distanceM: number; elevationM: number }[];
}
export const MAX_COURSE_POINTS = 20_000;
export function raceCoordinate(value: unknown): value is LngLat {
  return Array.isArray(value) && value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number" && Number.isFinite(value[0]) && Number.isFinite(value[1]) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 85;
}
export function createRaceCourse(name: string, input: readonly LngLat[]): RaceCourse {
  if (input.length > MAX_COURSE_POINTS) throw new Error("Use a course with at most 20,000 points.");
  const coordinates: LngLat[] = [], metres = [0];
  for (const coordinate of input) {
    if (!raceCoordinate(coordinate)) throw new Error("The course contains an invalid map coordinate.");
    const previous = coordinates.at(-1);
    const gap = previous ? distance(previous, coordinate, { units: "meters" }) : 0;
    if (previous && gap < .01) continue;
    if (previous) metres.push(metres.at(-1)! + gap);
    coordinates.push([coordinate[0], coordinate[1]]);
  }
  if (coordinates.length < 2 || metres.at(-1)! < 1) throw new Error("The course needs at least two distinct points and one metre of distance.");
  return { name: name.trim().slice(0, 120) || "Race course", coordinates, metres, length: metres.at(-1)! };
}

function segmentAt(course: RaceCourse, metres: number) {
  let low = 0, high = course.metres.length - 1;
  while (low + 1 < high) { const middle = (low + high) >>> 1; if (course.metres[middle] <= metres) low = middle; else high = middle; }
  return low;
}
/** Weekly courses alternate direction after each completed traversal. */
export function raceCourseProgress(course: RaceCourse, progress: number) {
  const metres = Math.max(0, Number.isFinite(progress) ? progress : 0);
  const cycle = metres % (2 * course.length);
  const returning = cycle >= course.length;
  const routeMetres = returning ? 2 * course.length - cycle : cycle;
  return { metres, routeMetres, returning };
}

export function raceCoursePosition(course: RaceCourse, progress: number) {
  const { metres, routeMetres, returning } = raceCourseProgress(course, progress);
  let segment = segmentAt(course, routeMetres);
  if (returning && segment > 0 && routeMetres === course.metres[segment]) segment--;
  const a = course.coordinates[segment], b = course.coordinates[segment + 1];
  const forwardHeading = bearing(a, b);
  const coordinate = routeMetres === course.length ? course.coordinates.at(-1)! : destination(point(a), routeMetres - course.metres[segment], forwardHeading, { units: "meters" }).geometry.coordinates as LngLat;
  return { coordinate, heading: returning ? bearing(b, a) : forwardHeading, metres, routeMetres, returning, segment };
}
// Geometry is cached lazily: no offset work for the unreached part of a long route.
const laneCoordinates = new WeakMap<RaceCourse, Map<number, LngLat[]>>();
const laneHeadings = new WeakMap<RaceCourse, number[]>();
function offsetLaneCoordinate(course: RaceCourse, index: number, offset: number): LngLat {
  if (!offset) return course.coordinates[index];
  let headings = laneHeadings.get(course);
  if (!headings) { headings = []; laneHeadings.set(course, headings); }
  if (headings[index] === undefined) {
    const metres = course.metres[index];
    const before = raceCoursePosition(course, Math.max(0, metres - 5));
    const after = raceCoursePosition(course, Math.min(course.length, metres + 5));
    headings[index] = bearing(before.coordinate, after.coordinate);
  }
  return destination(point(course.coordinates[index]), Math.abs(offset), headings[index] + (offset > 0 ? 90 : -90), { units: "meters" }).geometry.coordinates as LngLat;
}
function laneCoordinate(course: RaceCourse, index: number, offset: number): LngLat {
  if (!offset) return course.coordinates[index];
  let lanes = laneCoordinates.get(course);
  if (!lanes) { lanes = new Map(); laneCoordinates.set(course, lanes); }
  let coordinates = lanes.get(offset);
  if (!coordinates) { coordinates = []; lanes.set(offset, coordinates); }
  return coordinates[index] ??= offsetLaneCoordinate(course, index, offset);
}
/** Start-line markers can change offset every frame without caching those offsets. */
export function raceCourseStartCoordinate(course: RaceCourse, lateralMetres: number): LngLat {
  return offsetLaneCoordinate(course, 0, lateralMetres);
}

/** Markers interpolate along the very same offset polyline used by their trails. */
export function raceCourseRacerPosition(course: RaceCourse, progress: number, lateralMetres = 0, cacheLateral = true) {
  const position = raceCoursePosition(course, progress);
  if (!lateralMetres) return { ...position, lateralMetres: 0 };
  const coordinateAt = cacheLateral ? laneCoordinate : offsetLaneCoordinate;
  const a = coordinateAt(course, position.segment, lateralMetres);
  const b = coordinateAt(course, position.segment + 1, lateralMetres);
  const fraction = (position.routeMetres - course.metres[position.segment]) / (course.metres[position.segment + 1] - course.metres[position.segment]);
  const coordinate = fraction === 1 ? b : fraction === 0 ? a : destination(point(a), distance(a, b, { units: "meters" }) * fraction, bearing(a, b), { units: "meters" }).geometry.coordinates as LngLat;
  return { ...position, coordinate, lateralMetres };
}
function trailSampleStepMetres(course: RaceCourse): number {
  return Math.max(8, Math.min(24, course.length / 220));
}

function dedupeTrailCoordinates(coordinates: readonly LngLat[]): LngLat[] {
  const out: LngLat[] = [];
  for (const coordinate of coordinates) {
    if (!out.length || distance(out.at(-1)!, coordinate, { units: "meters" }) >= 0.35) out.push(coordinate);
  }
  return out;
}

function appendTrailCoordinates(target: LngLat[], coordinates: readonly LngLat[]) {
  for (const coordinate of coordinates) {
    if (!target.length || distance(target.at(-1)!, coordinate, { units: "meters" }) >= 0.35) target.push(coordinate);
  }
}

/** Presentation-only corner rounding so sparse weekly vertices read smooth in Mapbox. */
function chaikinSmooth(coordinates: readonly LngLat[], iterations = 1, pinEnd?: LngLat): LngLat[] {
  if (coordinates.length < 3 || iterations <= 0) return [...coordinates];
  let current = [...coordinates];
  for (let iteration = 0; iteration < iterations; iteration++) {
    if (current.length < 3) break;
    const next: LngLat[] = [current[0]!];
    for (let index = 0; index < current.length - 1; index++) {
      const a = current[index]!;
      const b = current[index + 1]!;
      next.push(
        [0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]],
        [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]],
      );
    }
    next.push(pinEnd ?? current.at(-1)!);
    current = dedupeTrailCoordinates(next);
  }
  current[0] = coordinates[0]!;
  current[current.length - 1] = pinEnd ?? coordinates.at(-1)!;
  return current;
}

function smoothDisplayCoordinates(coordinates: readonly LngLat[], pinEnd?: LngLat, iterationsOverride?: number): LngLat[] {
  if (coordinates.length < 4) return [...coordinates];
  const iterations = iterationsOverride ?? (coordinates.length > 240 ? 1 : 2);
  return chaikinSmooth(coordinates, iterations, pinEnd);
}

function sampleRaceCourseDisplayLineParts(
  course: RaceCourse,
  from: number,
  to: number,
  lateralMetres: number,
  step: number,
): { body: LngLat[]; end: LngLat } {
  const coordinates: LngLat[] = [raceCourseRacerPosition(course, from, lateralMetres).coordinate];
  const firstStep = Math.floor(from / step + 1) * step;
  for (let metres = firstStep; metres < to; metres += step) {
    coordinates.push(raceCourseRacerPosition(course, metres, lateralMetres).coordinate);
  }
  const end = raceCourseRacerPosition(course, to, lateralMetres).coordinate;
  const body = dedupeTrailCoordinates(coordinates);
  const last = body.at(-1);
  if (last && distance(last, end, { units: "meters" }) < 0.35) body.pop();
  return { body, end };
}

function sampleRaceCourseDisplayLine(
  course: RaceCourse,
  fromMetres: number,
  toMetres: number,
  lateralMetres = 0,
): LngLat[] {
  const to = Math.max(0, Math.min(toMetres, course.length));
  const from = Math.max(0, Math.min(fromMetres, to));
  if (to <= from) return [];
  const { body, end } = sampleRaceCourseDisplayLineParts(course, from, to, lateralMetres, trailSampleStepMetres(course));
  body.push(end);
  return body;
}

/** Map line strings only — same interpolation as racer markers; canonical `coordinates` are unchanged. */
export function raceCourseDisplayLine(
  course: RaceCourse,
  fromMetres: number,
  toMetres: number,
  lateralMetres = 0,
): LngLat[] {
  const step = trailSampleStepMetres(course);
  const to = Math.max(0, Math.min(toMetres, course.length));
  const from = Math.max(0, Math.min(fromMetres, to));
  if (to <= from) return [];
  const sampled = sampleRaceCourseDisplayLineParts(course, from, to, lateralMetres, step);
  const iterations = Math.ceil(course.length / step) > 240 ? 1 : 2;
  const smoothedBody = sampled.body.length < 4 ? sampled.body : smoothDisplayCoordinates(sampled.body, sampled.body.at(-1), iterations);
  if (!smoothedBody.length) return [sampled.end];
  const tail = smoothedBody.at(-1)!;
  if (distance(tail, sampled.end, { units: "meters" }) >= 0.35) {
    smoothedBody.push(sampled.end);
  } else {
    smoothedBody[smoothedBody.length - 1] = sampled.end;
  }
  return smoothedBody;
}

export function raceCourseTrail(course: RaceCourse, progress: number, lateralMetres = 0): LngLat[] {
  const position = raceCourseRacerPosition(course, progress, lateralMetres);
  if (position.metres === 0) return [];
  if (position.metres <= course.length) {
    return raceCourseDisplayLine(course, 0, position.routeMetres, lateralMetres);
  }
  const forward = sampleRaceCourseDisplayLine(course, 0, course.length, lateralMetres);
  const merged: LngLat[] = [];
  if (position.returning) {
    const toFinish = sampleRaceCourseDisplayLine(course, position.routeMetres, course.length, lateralMetres);
    const returnLeg = toFinish.length > 1 ? toFinish.slice(0, -1).reverse() : [];
    appendTrailCoordinates(merged, forward);
    appendTrailCoordinates(merged, returnLeg);
    appendTrailCoordinates(merged, [position.coordinate]);
  } else {
    const inbound = forward.slice().reverse();
    const outbound = sampleRaceCourseDisplayLine(course, 0, position.routeMetres, lateralMetres);
    appendTrailCoordinates(merged, inbound);
    appendTrailCoordinates(merged, outbound.slice(1));
    appendTrailCoordinates(merged, [position.coordinate]);
  }
  return merged.length < 4 ? merged : smoothDisplayCoordinates(merged, position.coordinate);
}

/** Partial centreline from `fromMetres` through `toMetres` (same lateral offset as trails). */
export function raceCourseSubline(
  course: RaceCourse,
  fromMetres: number,
  toMetres: number,
  lateralMetres = 0,
): LngLat[] {
  return raceCourseDisplayLine(course, fromMetres, toMetres, lateralMetres);
}

export function raceCourseFinishCoordinate(course: RaceCourse, routeMetres: number): LngLat {
  return raceCourseRacerPosition(course, Math.min(routeMetres, course.length), 0).coordinate;
}

export function raceCourseFinishHeading(course: RaceCourse, routeMetres: number): number {
  return raceCourseRacerPosition(course, Math.min(routeMetres, course.length), 0).heading;
}

const FINISH_CHECK_LIGHT = "#ffffff";
const FINISH_CHECK_DARK = "#111418";
const FINISH_HALF_ALONG_METRES = 2.8;
/** Checkered start/finish band half-width across the roadway (metres). Slightly narrower than the athlete lineup. */
export const RACE_START_CHECKER_HALF_ACROSS_METRES = 9.2;
/** Start-line athlete row half-width in metres — a little wider than {@link RACE_START_CHECKER_HALF_ACROSS_METRES}. */
export const RACE_START_LINEUP_HALF_WIDTH_METRES = 10.2;

/** Ground-hugging checker crosswalk across the roadway at the finish (fixed physical metres). */
export function raceCourseFinishCheckerFill(
  course: RaceCourse,
  finishMetres: number,
  _zoom = 16,
): {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: { fill: string };
    geometry: { type: "Polygon"; coordinates: LngLat[][] };
  }[];
} {
  const center = raceCourseFinishCoordinate(course, finishMetres);
  const along = raceCourseFinishHeading(course, finishMetres);
  const cross = along + 90;
  const halfAcross = finishMetres === 0
    ? RACE_START_CHECKER_HALF_ACROSS_METRES
    : 10;
  const halfAlong = FINISH_HALF_ALONG_METRES;
  const corner = (alongSign: number, crossSign: number): LngLat =>
    destination(
      destination(point(center), halfAlong * alongSign, along, { units: "meters" }),
      halfAcross * crossSign,
      cross,
      { units: "meters" },
    ).geometry.coordinates as LngLat;
  const nw = corner(1, 1);
  const ne = corner(1, -1);
  const se = corner(-1, -1);
  const sw = corner(-1, 1);
  const features: {
    type: "Feature";
    properties: { fill: string };
    geometry: { type: "Polygon"; coordinates: LngLat[][] };
  }[] = [];
  const cols = 8;
  const rows = 2;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const t0 = col / cols;
      const t1 = (col + 1) / cols;
      const s0 = row / rows;
      const s1 = (row + 1) / rows;
      const lerp = (a: LngLat, b: LngLat, t: number): LngLat => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
      ];
      const left = lerp(sw, nw, s0);
      const right = lerp(se, ne, s0);
      const left2 = lerp(sw, nw, s1);
      const right2 = lerp(se, ne, s1);
      const p0 = lerp(left, right, t0);
      const p1 = lerp(left, right, t1);
      const p2 = lerp(left2, right2, t1);
      const p3 = lerp(left2, right2, t0);
      features.push({
        type: "Feature",
        properties: { fill: (row + col) % 2 === 0 ? FINISH_CHECK_LIGHT : FINISH_CHECK_DARK },
        geometry: { type: "Polygon", coordinates: [[p0, p1, p2, p3, p0]] },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** Map-aligned benchmark label anchored past the crosswalk band, oriented to the race heading. */
export function raceCourseFinishLabelFeature(
  course: RaceCourse,
  finishMetres: number,
  uprightNorth = false,
  label = "Goal",
): {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: { label: string; bearing: number };
    geometry: { type: "Point"; coordinates: LngLat };
  }[];
} {
  const center = raceCourseFinishCoordinate(course, finishMetres);
  const along = raceCourseFinishHeading(course, finishMetres);
  const normalized = ((along % 360) + 360) % 360;
  const bearing = uprightNorth && normalized > 90 && normalized < 270
    ? (normalized + 180) % 360
    : normalized;
  const coordinates = destination(point(center), FINISH_HALF_ALONG_METRES, bearing, { units: "meters" }).geometry.coordinates as LngLat;
  return {
    type: "FeatureCollection",
    features: [{
      type: "Feature",
      properties: { label, bearing },
      geometry: { type: "Point", coordinates },
    }],
  };
}

export function raceEffortMetres(value: number, unit: string): number | null {
  return unit === "km"
    ? Math.max(0, value) * 1000
    : unit === "mi"
      ? Math.max(0, value) * 1609.344
      : unit === "steps"
        ? Math.max(0, value)
        : null;
}
/** Explicit overview command, in the host's display units. A request can repeat the same target after panning. */
export interface CourseDistanceTarget { value: number; request: number }
export const COURSE_CHASE_PITCH = 85;
export const COURSE_MAX_ZOOM = 22;

export type CourseDimension = "2d" | "3d";
export interface CourseCameraPose { center: LngLat; zoom: number; pitch: number; bearing: number }
export type CoursePassEffectStyle = "sky-strike" | "gold-pulse";
export const DEFAULT_COURSE_PASS_EFFECT: CoursePassEffectStyle = "sky-strike";

/** Presentation frame shared by native and browser overtake maps. */
export interface CourseReplayFrame {
  zoomBoost?: number;
  nearestId?: string;
  focus: number;
  passEffects: { id: string; strength: number; kind?: "gain" | "loss"; seq?: number; style?: CoursePassEffectStyle }[];
  /** Shared-lane map offsets (metres); undefined when separate-lane mode is on. */
  passLaterals?: Record<string, number>;
  /** False on live 4D head: pass laterals only, not replay trail/camera/baseline mode. Omit or true when scrubbing/replaying. */
  historical?: boolean;
}
/** Frame both racers; tighten the camera as the photo-finish timeline slows. */
export function courseReplayPose(course: RaceCourse, you: { metres: number; lateralMetres: number }, rival: { metres: number; lateralMetres: number } | undefined, focus: number, zoomBoost = 0, streetZoom = 21.5): CourseCameraPose {
  const a = raceCourseRacerPosition(course, you.metres, you.lateralMetres).coordinate;
  const b = rival ? raceCourseRacerPosition(course, rival.metres, rival.lateralMetres).coordinate : a;
  const gap = distance(a, b, { units: "meters" });
  const center = gap > .01 ? destination(point(a), gap / 2, bearing(a, b), { units: "meters" }).geometry.coordinates as LngLat : a;
  const close = Math.max(0, Math.min(1, focus));
  const pairFit = Math.log2(Math.max(1, gap / 20));
  const zoom = Math.max(0, Math.min(COURSE_MAX_ZOOM, streetZoom - pairFit + zoomBoost * close));
  return { center, zoom, pitch: COURSE_CHASE_PITCH, bearing: raceCoursePosition(course, you.metres).heading };
}
/** Average the forward race tangent across nearby points, so bends are anticipated. */
export function courseForwardHeading(course: RaceCourse, metres: number) {
  const before = raceCoursePosition(course, Math.max(0, metres - 18));
  const after = raceCoursePosition(course, metres + 18);
  return distance(before.coordinate, after.coordinate, { units: "meters" }) > .01
    ? bearing(before.coordinate, after.coordinate) : raceCoursePosition(course, metres).heading;
}

export interface CourseCameraDriver {
  read(): CourseCameraPose;
  move(pose: CourseCameraPose, duration: number): void;
  stop(userGesture?: boolean): void;
  /** Frame-driven hosts can apply follow poses directly without restarting a flight. */
  follow?(pose: CourseCameraPose): void;
  trace?(poseAt: (fraction: number, elapsedMs?: number) => CourseCameraPose, duration: number): void;
  fit?(bounds: { ne: LngLat; sw: LngLat }, duration: number): void;
}

/** Ease route progress: accelerate, cruise, then decelerate. */
export function courseTravelFraction(linear: number): number {
  const t = Math.max(0, Math.min(1, linear));
  if (t <= 0.14) return (t / 0.14) ** 2 * 0.16;
  if (t >= 0.86) {
    const u = (1 - t) / 0.14;
    return 1 - u * u * 0.16;
  }
  return 0.16 + ((t - 0.14) / 0.72) * 0.68;
}

/** One owner for both platforms. Native engines own every frame between camera commands. */
export function createCourseCamera(driver: CourseCameraDriver, reducedMotion = false, initialDimension: CourseDimension = "3d", centerOnly = false) {
  let lastCourse: RaceCourse | null = null, lastMetres = 0, lastLateral = 0;
  let following = true;
  let dimension: CourseDimension = initialDimension;
  const move = (pose: CourseCameraPose, automatic = false) => {
    if (automatic && driver.follow && !reducedMotion) { driver.follow(pose); return; }
    const from = driver.read();
    const metres = distance(from.center, pose.center, { units: "meters" });
    driver.stop();
    driver.move(pose, reducedMotion ? 0 : automatic ? 500 : Math.min(1800, 400 + 180 * Math.log2(1 + metres / 30)));
  };
  const traceRoute = (course: RaceCourse, from: number, to: number, fromLateral: number, toLateral: number, current: CourseCameraPose) => {
    if (reducedMotion || !driver.trace || Math.abs(to - from) <= .1) return false;
    const duration = Math.min(4000, 800 + 350 * Math.log2(1 + Math.abs(to - from) / 100));
    let smoothedHeading = current.bearing, previousElapsed = 0;
    driver.stop();
    driver.trace((fraction, elapsedMs = fraction * duration) => {
      const progress = fraction >= 1 ? to : from + (to - from) * courseTravelFraction(fraction);
      const lateral = fraction >= 1 ? toLateral : fromLateral + (toLateral - fromLateral) * courseTravelFraction(fraction);
      lastCourse = course; lastMetres = progress; lastLateral = lateral;
      const at = raceCourseRacerPosition(course, progress, lateral);
      if (centerOnly) return { ...driver.read(), center: at.coordinate };
      const desiredHeading = courseForwardHeading(course, progress);
      const dt = Math.max(0, Math.min(64, elapsedMs - previousElapsed));
      previousElapsed = elapsedMs;
      const delta = shortestAngleDiff(smoothedHeading, desiredHeading);
      const adjustment = delta * (1 - Math.exp(-dt / 220));
      smoothedHeading += Math.max(-dt * .18, Math.min(dt * .18, adjustment));
      return { ...current, center: at.coordinate, pitch: dimension === "3d" ? COURSE_CHASE_PITCH : 0, bearing: dimension === "3d" ? smoothedHeading : 0 };
    }, duration);
    return true;
  };
  return {
    anchor(course: RaceCourse, metres: number, lateralMetres = 0) { lastCourse = course; lastMetres = metres; lastLateral = lateralMetres; },
    get courseMetres() { return lastCourse ? lastMetres : null; },
    stopMotion() { driver.stop(true); },
    interrupt(userGesture = true) { following = false; if (userGesture) lastCourse = null; driver.stop(userGesture); },
    setReducedMotion(value: boolean) { reducedMotion = value; driver.stop(); },
    focus(course: RaceCourse, metres: number, automatic = false, lateralMetres = 0) {
      if (automatic && !following) return;
      if (!automatic) following = true;
      const current = driver.read();
      const heading = courseForwardHeading(course, metres);
      const center = raceCourseRacerPosition(course, metres, lateralMetres).coordinate;
      const target = centerOnly ? { ...current, center } : { ...current, center, pitch: dimension === "3d" ? COURSE_CHASE_PITCH : 0, bearing: dimension === "3d" ? heading : 0 };
      if (lastCourse === course && traceRoute(course, lastMetres, metres, lastLateral, lateralMetres, current)) return;
      lastCourse = course; lastMetres = metres; lastLateral = lateralMetres;
      move(target, automatic);
    },
    /** Follow-mode navigation along the course polyline (standings, scrubber, rail). */
    travelAlong(course: RaceCourse, metres: number, lateralMetres = 0) {
      following = true;
      const current = driver.read();
      const from = lastCourse === course ? lastMetres : metres;
      const fromLateral = lastCourse === course ? lastLateral : lateralMetres;
      lastCourse = course;
      if (traceRoute(course, from, metres, fromLateral, lateralMetres, current)) return;
      const heading = courseForwardHeading(course, metres);
      lastCourse = course; lastMetres = metres; lastLateral = lateralMetres;
      driver.stop();
      const center = raceCourseRacerPosition(course, metres, lateralMetres).coordinate;
      driver.move(centerOnly ? { ...current, center } : { ...current, center, pitch: dimension === "3d" ? COURSE_CHASE_PITCH : 0, bearing: dimension === "3d" ? heading : 0 }, 0);
    },
    seek(course: RaceCourse, metres: number) {
      following = false;
      lastCourse = course; lastMetres = metres; lastLateral = 0;
      const current = driver.read();
      driver.stop();
      // Direct manipulation follows the course heading without queuing flights.
      const position = raceCoursePosition(course, metres);
      const heading = courseForwardHeading(course, metres);
      driver.move(centerOnly ? { ...current, center: position.coordinate } : { ...current, center: position.coordinate, pitch: dimension === "3d" ? COURSE_CHASE_PITCH : 0, bearing: dimension === "3d" ? heading : 0 }, 0);
    },
    dimension(value: CourseDimension, moveCamera = true) { dimension = value; if (moveCamera) move({ ...driver.read(), pitch: value === "3d" ? COURSE_CHASE_PITCH : 0, bearing: value === "2d" ? 0 : driver.read().bearing }); },
    zoom(delta: number) { following = false; const current = driver.read(); move({ ...current, zoom: Math.max(0, Math.min(COURSE_MAX_ZOOM, current.zoom + delta)) }); },
    overview(course: Pick<RaceCourse, "coordinates">) {
      following = false;
      dimension = "2d";
      if (!course.coordinates.length) return;
      const unwrapped = course.coordinates.map(c => c[0] + 360 * Math.round((course.coordinates[0][0] - c[0]) / 360));
      const north = Math.max(...course.coordinates.map(c => c[1])), south = Math.min(...course.coordinates.map(c => c[1]));
      const east = Math.max(...unwrapped), west = Math.min(...unwrapped);
      if (east === west && north === south) { move({ ...driver.read(), center: course.coordinates[0], zoom: Math.min(18, driver.read().zoom), pitch: 0, bearing: 0 }); return; }
      if (driver.fit) { driver.stop(); driver.fit({ ne: [east, north], sw: [west, south] }, reducedMotion ? 0 : 900); return; }
      const center: LngLat = [(east + west) / 2, (north + south) / 2];
      // A conservative fit for phone-width viewports, including routes crossing the date line.
      const extent = Math.max(east - west, (north - south) / Math.max(.08, Math.cos(center[1] * Math.PI / 180)), .001);
      move({ center, zoom: Math.max(0, Math.min(18, Math.log2(180 / extent) - 1)), pitch: 0, bearing: 0 });
    },
    get following() { return following; },
  };
}
