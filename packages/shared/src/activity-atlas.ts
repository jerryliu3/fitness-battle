import { activityRoute } from "./activity-route";
import { cityBySlug, CITY_OPTIONS } from "./cities";
import { countryName } from "./countries";
import { countsForTraining } from "./compete/journal";
import type { Activity } from "./compete/sports";
import { dayKey, monthlyPeriodBounds, weeklyPeriodBounds } from "./period";
import type { LngLat } from "./routeGeoUtils";
import { shiftTrainingMonth, type TrainingRange } from "./training-view";

export interface AtlasRoute {
  activity: Activity;
  lines: LngLat[][];
}

const regionLabels = typeof Intl.DisplayNames === "function"
  ? new Intl.DisplayNames(["en"], { type: "region", fallback: "none" })
  : undefined;

export function atlasProfilePlace(city: string, countryCode?: string | null) {
  const raw = city.trim();
  const code = countryCode?.trim().toUpperCase();
  const country = code && /^[A-Z]{2}$/.test(code) ? code : undefined;
  const known = cityBySlug(raw) ?? CITY_OPTIONS.find(item =>
    item.name.toLowerCase() === raw.toLowerCase() && item.countryCode === country,
  );
  const matchedCity = known && (!country || known.countryCode === country) ? known : undefined;
  const region = country ?? matchedCity?.countryCode;
  const countryLabel = region && (countryName(region) ?? regionLabels?.of(region) ?? region);
  return {
    label: [...new Set([matchedCity?.name ?? raw, countryLabel])].filter(Boolean).join(", "),
    coordinate: matchedCity ? [matchedCity.lng, matchedCity.lat] as LngLat : null,
    country: region,
  };
}

// GeoJSON cuts routes at ±180° so a crossing never draws across the whole map.
function splitAtDateLine(points: LngLat[]): LngLat[][] {
  const lines: LngLat[][] = [];
  let start = 0;
  let entry: LngLat | undefined;
  for (let i = 1; i < points.length; i++) {
    const [fromLng, fromLat] = points[i - 1];
    const [toLng, toLat] = points[i];
    if (Math.abs(toLng - fromLng) > 180) {
      const edge = fromLng > 0 ? 180 : -180;
      const delta = toLng + 2 * edge - fromLng;
      const latitude = delta === 0 ? toLat : fromLat + (toLat - fromLat) * (edge - fromLng) / delta;
      const line = points.slice(start, i);
      if (entry) line.unshift(entry);
      line.push([edge, latitude]);
      lines.push(line);
      start = i;
      entry = [-edge, latitude];
    }
  }
  if (!entry) return [points];
  lines.push([entry, ...points.slice(start)]);
  return lines;
}

export function activityAtlasRoutes(activities: readonly Activity[], now: Date): AtlasRoute[] {
  const routes: (AtlasRoute & { startedAtMs: number })[] = [];
  const cutoff = now.getTime();
  for (const activity of activities) {
    if ((!activity.summaryPolyline && !activity.detailedPolyline) || !countsForTraining(activity)) continue;
    const startedAtMs = Date.parse(activity.startedAt);
    if (!(startedAtMs <= cutoff)) continue;
    // The atlas draws every activity at once. Reserve detailed geometry for individual route views.
    const coordinates = activityRoute({ summaryPolyline: activity.summaryPolyline })
      ?? activityRoute({ detailedPolyline: activity.detailedPolyline });
    if (coordinates) routes.push({ activity, lines: splitAtDateLine(coordinates), startedAtMs });
  }
  return routes.sort((a, b) => b.startedAtMs - a.startedAtMs);
}

/** Fit the smallest longitudinal span, including tracks that cross the date line. */
export function atlasCameraFrame(
  points: Iterable<LngLat>,
  viewport: { width: number; height: number },
  worldZoom: number,
  fallback: LngLat,
): { center: LngLat; zoom: number } {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  const coordinates: number[] = [];
  for (const [lng, lat] of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    coordinates.push(lng);
  }
  if (!coordinates.length) return { center: fallback, zoom: worldZoom };

  if (east - west > 120) {
    coordinates.sort((a, b) => a - b);
    let gap = west + 360 - east;
    let split = -1;
    for (let i = 1; i < coordinates.length; i++) {
      const distance = coordinates[i] - coordinates[i - 1];
      if (distance > gap) {
        gap = distance;
        split = i;
      }
    }
    if (split >= 0) {
      west = coordinates[split];
      east = coordinates[split - 1] + 360;
    }
  }

  const mercator = (lat: number) => Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * Math.PI / 180)) / (2 * Math.PI);
  const bottom = mercator(south);
  const top = mercator(north);
  const center: LngLat = [
    ((west + (east - west) / 2 + 540) % 360) - 180,
    Math.atan(Math.sinh(Math.PI * (top + bottom))) * 180 / Math.PI,
  ];
  const span = east - west;
  const zoom = Math.min(
    14,
    Math.log2(Math.max(1, viewport.width) * 360 / (512 * span)),
    Math.log2(Math.max(1, viewport.height) / (512 * (top - bottom))),
  );
  return { center, zoom: span > 120 ? worldZoom : Math.max(worldZoom, zoom) };
}

export const ATLAS_HEAT_COLORS = {
  low: "#208CFF",
  medium: "#FFBD2E",
  high: "#FF642F",
} as const;

export interface AtlasHeatLine {
  activityId: string;
  visits: number;
  lines: LngLat[][];
}

const HEAT_CELL_DEGREES = 0.002;
const HEAT_DETAIL_VERTEX_LIMIT = 60_000;
const HEAT_COLUMN_COUNT = 180_001;

function heatCell(a: LngLat, b: LngLat): number {
  const column = Math.floor((180 + (a[0] + b[0]) / 2) / HEAT_CELL_DEGREES);
  const row = Math.floor((90 + (a[1] + b[1]) / 2) / HEAT_CELL_DEGREES);
  return row * HEAT_COLUMN_COUNT + column;
}

function splitHeatLine(line: LngLat[]) {
  const pieces: { cell: number; coordinates: LngLat[] }[] = [];
  for (let i = 1; i < line.length; i++) {
    const start = line[i - 1];
    const end = line[i];
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    // Bound the work for sparse tracks and unusually long GPS gaps.
    const samples = Math.max(1, Math.min(32, Math.ceil(2 * Math.max(Math.abs(dx), Math.abs(dy)) / HEAT_CELL_DEGREES)));
    let from = start;
    for (let sample = 1; sample <= samples; sample++) {
      const to: LngLat = sample === samples ? end : [start[0] + dx * sample / samples, start[1] + dy * sample / samples];
      const cell = heatCell(from, to);
      const last = pieces[pieces.length - 1];
      if (last?.cell === cell) last.coordinates.push(to);
      else pieces.push({ cell, coordinates: [from, to] });
      from = to;
    }
  }
  return pieces;
}

function overviewHeat(routes: readonly AtlasRoute[]): AtlasHeatLine[] {
  const counts = new Map<number, number>();
  const cellsByRoute = routes.map(({ lines }) => {
    const cells = new Set<number>();
    for (const line of lines) {
      const stride = Math.max(1, Math.floor(line.length / 24));
      for (let i = 0; i < line.length; i += stride) cells.add(heatCell(line[i], line[i]));
      const end = line[line.length - 1];
      if (end) cells.add(heatCell(end, end));
    }
    for (const cell of cells) counts.set(cell, (counts.get(cell) ?? 0) + 1);
    return cells;
  });
  return routes.map(({ activity, lines }, index) => {
    let peak = 1;
    for (const cell of cellsByRoute[index]) peak = Math.max(peak, counts.get(cell) ?? 1);
    return { activityId: activity.id, visits: peak, lines };
  });
}

/** Count distinct activities per small area, then apply the count to the GPS lines themselves. */
export function activityAtlasHeat(routes: readonly AtlasRoute[]): {
  detail: AtlasHeatLine[];
  overview: AtlasHeatLine[];
} {
  if (routes.length <= 1) {
    const lines = routes.map(({ activity, lines }) => ({ activityId: activity.id, visits: 1, lines }));
    return { detail: lines, overview: lines };
  }
  const vertices = routes.reduce((total, { lines }) => (
    lines.reduce((count, line) => count + line.length, total)
  ), 0);
  if (vertices > HEAT_DETAIL_VERTEX_LIMIT) {
    const lines = overviewHeat(routes);
    return { detail: lines, overview: lines };
  }
  const counts = new Map<number, number>();
  const prepared = routes.map(route => {
    const lines = route.lines.map(splitHeatLine);
    const visited = new Set<number>();
    for (const line of lines) {
      for (const { cell } of line) visited.add(cell);
    }
    for (const cell of visited) counts.set(cell, (counts.get(cell) ?? 0) + 1);
    return { route, lines };
  });
  const detail: AtlasHeatLine[] = [];
  const overview: AtlasHeatLine[] = [];
  for (const { route, lines } of prepared) {
    let peak = 1;
    const bands = new Map<number, LngLat[][]>();
    for (const line of lines) {
      let lastCount = 0;
      let run: LngLat[] = [];
      for (const { cell, coordinates } of line) {
        const visits = counts.get(cell) ?? 1;
        peak = Math.max(peak, visits);
        if (visits === lastCount) {
          for (let i = 1; i < coordinates.length; i++) run.push(coordinates[i]);
        } else {
          run = coordinates;
          const band = bands.get(visits) ?? [];
          band.push(run);
          bands.set(visits, band);
          lastCount = visits;
        }
      }
    }
    for (const [visits, segments] of bands) detail.push({ activityId: route.activity.id, visits, lines: segments });
    overview.push({ activityId: route.activity.id, visits: peak, lines: route.lines });
  }
  return { detail, overview };
}

/** Equal counts share a color. One density level stays at the cool end. */
export function atlasHeatRanks(lines: readonly AtlasHeatLine[]): Map<number, number> {
  const levels = [...new Set(lines.map(line => line.visits))].sort((a, b) => a - b);
  return new Map(levels.map((visits, index) => [visits, index / Math.max(1, levels.length - 1)]));
}

export interface DefaultJourneyPeriod {
  horizon: TrainingRange;
  anchor: Date;
  startsAt: Date;
  endsAt: Date;
  routes: AtlasRoute[];
}

function routesInBounds(routes: readonly AtlasRoute[], startsAt: Date, endsAt: Date): AtlasRoute[] {
  const start = startsAt.getTime();
  const end = endsAt.getTime();
  return routes.filter((route) => {
    const at = Date.parse(route.activity.startedAt);
    return at >= start && at < end;
  });
}

/**
 * Pick the most recent time range containing routed activities (week -> month -> year -> latest prior month),
 * falling back to the current week when no routes exist at all.
 */
export function defaultJourneyPeriod(
  activities: readonly Activity[],
  now: Date,
  timeZone: string,
): DefaultJourneyPeriod {
  const allRoutes = activityAtlasRoutes(activities, now);
  const week = weeklyPeriodBounds(now, timeZone);
  const weekRoutes = routesInBounds(allRoutes, week.startsAt, week.endsAt);
  if (weekRoutes.length) return { horizon: "week", anchor: now, ...week, routes: weekRoutes };

  const month = monthlyPeriodBounds(now, timeZone);
  const monthRoutes = routesInBounds(allRoutes, month.startsAt, month.endsAt);
  if (monthRoutes.length) return { horizon: "month", anchor: now, ...month, routes: monthRoutes };

  const january = shiftTrainingMonth(month.startsAt, 1 - Number(dayKey(month.startsAt, timeZone).slice(5, 7)), timeZone);
  const year = { startsAt: january, endsAt: shiftTrainingMonth(january, 12, timeZone) };
  const yearRoutes = routesInBounds(allRoutes, year.startsAt, year.endsAt);
  if (yearRoutes.length) return { horizon: "year", anchor: now, ...year, routes: yearRoutes };

  const latest = allRoutes[0];
  if (latest) {
    const anchor = new Date(latest.activity.startedAt);
    const priorMonth = monthlyPeriodBounds(anchor, timeZone);
    return { horizon: "month", anchor, ...priorMonth, routes: routesInBounds(allRoutes, priorMonth.startsAt, priorMonth.endsAt) };
  }

  return { horizon: "week", anchor: now, ...week, routes: [] };
}
