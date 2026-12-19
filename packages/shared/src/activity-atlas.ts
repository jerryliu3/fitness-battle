import { activityRoute } from "./activity-route";
import { cityBySlug, CITY_OPTIONS } from "./cities";
import { countryName } from "./countries";
import { countsForTraining } from "./compete/journal";
import type { Activity } from "./compete/sports";
import type { LngLat } from "./routeGeoUtils";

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
