import type { ArenaSceneLane } from "./arena-view";
import { raceCoursePosition, raceEffortMetres, type RaceCourse } from "./race-course";
import type { LngLat } from "./routeGeoUtils";

export interface CourseMinimapPoint {
  x: number;
  y: number;
  metres: number;
}

export interface CourseMinimapAthlete {
  id: string;
  x: number;
  y: number;
  metres: number;
  routeMetres: number;
  value: number;
  you: boolean;
  selected: boolean;
  returning: boolean;
}

export interface CourseMinimapModel {
  width: number;
  height: number;
  maxMetres: number;
  maxValue: number;
  finishMetres: number | null;
  routePath: string;
  points: CourseMinimapPoint[];
  start: { x: number; y: number };
  finish: { x: number; y: number } | null;
  athletes: CourseMinimapAthlete[];
}

export interface CourseMinimapOptions {
  width?: number;
  height?: number;
  padding?: number;
  maxPoints?: number;
  selectedId?: string | null;
  finishRouteMetres?: number | null;
}

/** Inverse of `raceEffortMetres` — converts route metres back to the host display unit. */
export function raceMetresToEffort(metres: number, unit: string): number | null {
  const safe = Math.max(0, Number.isFinite(metres) ? metres : 0);
  if (unit === "km") return safe / 1000;
  if (unit === "mi") return safe / 1609.344;
  if (unit === "steps") return safe;
  return null;
}

function unwrapLng(lng: number, refLng: number): number {
  return lng + 360 * Math.round((refLng - lng) / 360);
}

function toSvgPath(points: readonly { x: number; y: number }[]): string {
  if (!points.length) return "";
  let d = `M${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    d += `L${points[i]!.x.toFixed(1)} ${points[i]!.y.toFixed(1)}`;
  }
  return d;
}

function sampleRoute(course: RaceCourse, maxMetres: number, maxPoints: number): { coordinate: LngLat; metres: number }[] {
  const clampedMax = Math.max(0, Math.min(maxMetres, course.length));
  if (clampedMax <= 0) {
    return [
      { coordinate: course.coordinates[0]!, metres: 0 },
      { coordinate: course.coordinates[0]!, metres: 0 },
    ];
  }
  const raw: { coordinate: LngLat; metres: number }[] = [
    { coordinate: raceCoursePosition(course, 0).coordinate, metres: 0 },
  ];
  for (let i = 1; i < course.coordinates.length; i++) {
    const m = course.metres[i]!;
    if (m >= clampedMax) break;
    raw.push({ coordinate: course.coordinates[i]!, metres: m });
  }
  raw.push({ coordinate: raceCoursePosition(course, clampedMax).coordinate, metres: clampedMax });

  if (raw.length <= maxPoints) return raw;
  const result: { coordinate: LngLat; metres: number }[] = [raw[0]!];
  const interiorSlots = Math.max(0, maxPoints - 2);
  for (let i = 1; i <= interiorSlots; i++) {
    const index = Math.round((i * (raw.length - 1)) / (interiorSlots + 1));
    const sample = raw[index]!;
    if (sample.metres > result[result.length - 1]!.metres) result.push(sample);
  }
  result.push(raw[raw.length - 1]!);
  return result;
}

/**
 * Pure route-outline minimap model for SVG rendering and tap/drag seeking.
 * Shows 0..finishRouteMetres before anyone finishes, or 0..min(furthest, course.length)
 * once an athlete passes finish (return-leg athletes stay clamped along the route).
 */
export function buildCourseMinimap(
  course: RaceCourse,
  lanes: readonly Pick<ArenaSceneLane, "id" | "value" | "you" | "ghost">[],
  unit: string,
  options: CourseMinimapOptions = {},
): CourseMinimapModel {
  const width = options.width ?? 128;
  const height = options.height ?? 96;
  const padding = options.padding ?? 16;
  const maxPoints = Math.max(2, options.maxPoints ?? 96);
  const finishMetres =
    options.finishRouteMetres != null && options.finishRouteMetres > 0
      ? Math.min(options.finishRouteMetres, course.length)
      : null;

  const roster = lanes.filter((lane) => !lane.ghost);
  const positioned = roster
    .map((lane) => {
      const metres = raceEffortMetres(lane.value, unit);
      if (metres === null) return null;
      return { lane, pos: raceCoursePosition(course, metres) };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const maxEarnedMetres = positioned.reduce((max, entry) => Math.max(max, entry.pos.metres), 0);
  const maxMetres =
    finishMetres != null && maxEarnedMetres <= finishMetres
      ? finishMetres
      : maxEarnedMetres > 0
        ? Math.min(maxEarnedMetres, course.length)
        : course.length;
  const maxValue = raceMetresToEffort(maxMetres, unit) ?? 0;

  const sampled = sampleRoute(course, maxMetres, maxPoints);
  const refLng = course.coordinates[0]![0];
  let minLat = Infinity;
  let maxLat = -Infinity;
  const includeLat = (coord: LngLat) => {
    if (coord[1] < minLat) minLat = coord[1];
    if (coord[1] > maxLat) maxLat = coord[1];
  };
  for (const s of sampled) includeLat(s.coordinate);
  const finishCoord = finishMetres != null ? raceCoursePosition(course, finishMetres).coordinate : null;
  if (finishCoord) includeLat(finishCoord);
  for (const entry of positioned) includeLat(entry.pos.coordinate);

  const cosLat = Math.max(0.08, Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180));
  const rawProject = (coord: LngLat) => ({
    x: (unwrapLng(coord[0], refLng) - refLng) * cosLat,
    y: -coord[1],
  });

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const expand = (p: { x: number; y: number }) => {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  };
  const rawSampled = sampled.map((s) => {
    const p = rawProject(s.coordinate);
    expand(p);
    return { ...p, metres: s.metres };
  });
  const rawFinish = finishCoord ? rawProject(finishCoord) : null;
  if (rawFinish) expand(rawFinish);
  const rawAthletes = positioned.map((entry) => {
    const p = rawProject(entry.pos.coordinate);
    expand(p);
    return { ...entry, ...p };
  });

  const innerW = Math.max(1, width - padding * 2);
  const innerH = Math.max(1, height - padding * 2);
  const spanX = Math.max(0, maxX - minX);
  const spanY = Math.max(0, maxY - minY);
  const scale =
    spanX === 0 && spanY === 0
      ? 1
      : Math.min(spanX > 0 ? innerW / spanX : Infinity, spanY > 0 ? innerH / spanY : Infinity);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const centerX = width / 2;
  const centerY = height / 2;
  const project = (p: { x: number; y: number }) => ({
    x: centerX + (p.x - midX) * scale,
    y: centerY + (p.y - midY) * scale,
  });

  const points: CourseMinimapPoint[] = rawSampled.map((p) => ({
    ...project(p),
    metres: p.metres,
  }));
  const start = points[0]
    ? { x: points[0].x, y: points[0].y }
    : { x: centerX, y: centerY };
  const finish = rawFinish ? project(rawFinish) : null;
  const selectedId = options.selectedId ?? null;
  const athletes: CourseMinimapAthlete[] = rawAthletes.map((entry) => ({
    id: entry.lane.id,
    ...project(entry),
    metres: entry.pos.metres,
    routeMetres: entry.pos.routeMetres,
    value: entry.lane.value,
    you: Boolean(entry.lane.you),
    selected: Boolean(selectedId && entry.lane.id === selectedId),
    returning: entry.pos.returning,
  }));

  return {
    width,
    height,
    maxMetres,
    maxValue,
    finishMetres,
    routePath: toSvgPath(points),
    points,
    start,
    finish,
    athletes,
  };
}

/** Interpolates the SVG point along the minimap route for a given route distance (metres). */
export function courseMinimapPointAtMetres(
  model: CourseMinimapModel,
  metres: number,
): { x: number; y: number } {
  const { points } = model;
  if (!points.length) return model.start;
  const target = Math.max(0, Math.min(model.maxMetres, Number.isFinite(metres) ? metres : 0));
  if (target <= points[0]!.metres) return { x: points[0]!.x, y: points[0]!.y };
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    if (target <= curr.metres) {
      const span = curr.metres - prev.metres;
      const t = span > 0 ? (target - prev.metres) / span : 0;
      return {
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
      };
    }
  }
  const last = points[points.length - 1]!;
  return { x: last.x, y: last.y };
}

/** Builds an SVG path string for the highlighted route segment from Start (0) to `toMetres`. */
export function courseMinimapProgressPath(
  model: CourseMinimapModel,
  toMetres: number,
): string {
  const { points } = model;
  if (points.length < 2) return "";
  const target = Math.max(0, Math.min(model.maxMetres, Number.isFinite(toMetres) ? toMetres : 0));
  if (target <= 0) return "";
  const clipped: { x: number; y: number }[] = [{ x: points[0]!.x, y: points[0]!.y }];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    if (curr.metres < target) {
      clipped.push({ x: curr.x, y: curr.y });
    } else {
      const span = curr.metres - prev.metres;
      const t = span > 0 ? (target - prev.metres) / span : 0;
      clipped.push({
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
      });
      break;
    }
  }
  return toSvgPath(clipped);
}

/** Projects a tap/drag point in minimap SVG coordinates to the nearest point on the rendered route. */
export function projectCourseMinimapPoint(
  model: CourseMinimapModel,
  x: number,
  y: number,
): { x: number; y: number; metres: number; distance: number } {
  const { points } = model;
  if (!points.length) return { x: model.start.x, y: model.start.y, metres: 0, distance: Infinity };
  if (points.length === 1) {
    const p = points[0]!;
    return { x: p.x, y: p.y, metres: p.metres, distance: Math.hypot(x - p.x, y - p.y) };
  }
  let bestX = points[0]!.x;
  let bestY = points[0]!.y;
  let bestMetres = points[0]!.metres;
  let bestDistSq = Infinity;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lenSq)) : 0;
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const distSq = (x - px) * (x - px) + (y - py) * (y - py);
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestX = px;
      bestY = py;
      bestMetres = a.metres + (b.metres - a.metres) * t;
    }
  }

  return {
    x: bestX,
    y: bestY,
    metres: Math.max(0, Math.min(model.maxMetres, bestMetres)),
    distance: Math.sqrt(bestDistSq),
  };
}
