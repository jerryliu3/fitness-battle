import {
  decodePolyline,
  normalizeBestEfforts,
  normalizeRouteReplay,
  type ActivitySample,
  type CategorySlug,
  type FitnessProviderId,
} from "@fitness-battle/shared";

const INGEST_SPORTS = new Set<CategorySlug>(["running", "cycling", "walking", "strength"]);

export function sanitizeActivitySample(
  provider: FitnessProviderId,
  raw: Partial<ActivitySample>,
): ActivitySample | null {
  if (!raw.externalId || !raw.startedAt || !raw.categorySlug) return null;
  if (!INGEST_SPORTS.has(raw.categorySlug)) return null;
  const started = new Date(raw.startedAt);
  if (Number.isNaN(started.getTime())) return null;
  const metric = Number(raw.metricValue);
  if (!Number.isFinite(metric) || metric < 0) return null;
  const safeLine = (value: unknown) => {
    if (typeof value !== "string" || value.length > 500000) return null;
    try {
      const points = decodePolyline(value);
      return points.length >= 2 &&
        points.every(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90)
        ? value
        : null;
    } catch {
      return null;
    }
  };
  return {
    summaryPolyline: safeLine(raw.summaryPolyline),
    detailedPolyline: safeLine(raw.detailedPolyline),
    routeReplay: normalizeRouteReplay(raw.routeReplay),
    bestEfforts: normalizeBestEfforts(raw.bestEfforts, raw.categorySlug) ?? null,
    elevationGainM: raw.elevationGainM != null && Number.isFinite(Number(raw.elevationGainM)) ? Number(raw.elevationGainM) : null,
    routeBounds:
      Array.isArray(raw.routeBounds) &&
      raw.routeBounds.length === 4 &&
      raw.routeBounds.every((n) => typeof n === "number" && Number.isFinite(n))
        ? (raw.routeBounds as [number, number, number, number])
        : null,
    id: `${provider}-${raw.externalId}`,
    provider,
    externalId: String(raw.externalId).slice(0, 200),
    categorySlug: raw.categorySlug,
    startedAt: started.toISOString(),
    metricValue: metric,
    movingSec: raw.movingSec != null ? Number(raw.movingSec) : undefined,
    avgHr: raw.avgHr ?? null,
    rawName: String(raw.rawName ?? raw.categorySlug).slice(0, 200),
    journalOnly: Boolean(raw.journalOnly),
    ...(raw.historyHighlight ? { historyHighlight: true } : {}),
  };
}
