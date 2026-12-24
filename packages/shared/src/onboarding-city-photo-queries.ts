function onboardingCityPhotoRegion(city: string, location?: string): { cleanCity: string; region: string; cityRegion: string } {
  const cleanCity = city.trim();
  const region = (location?.split(",").slice(1).join(" ") ?? "").trim();
  const cityRegion = region && !region.toLowerCase().includes(cleanCity.toLowerCase())
    ? `${cleanCity} ${region}`.replace(/\s+/g, " ").trim()
    : cleanCity;
  return { cleanCity, region, cityRegion };
}

/** Stable lookup key for a host city's bundled Unsplash photo record. */
export function onboardingCityPhotoKey(city: string, location: string): string {
  return `${city.trim()}\0${location.trim()}`;
}

/** Deterministic landscape search query for a weekly host city photo. */
export function onboardingCityPhotoQuery(city: string, location?: string): string {
  const { cityRegion } = onboardingCityPhotoRegion(city, location);
  return `${cityRegion} city skyline landscape`.replace(/\s+/g, " ").trim();
}

/**
 * Ordered Unsplash search queries for a host city. The primary query prefers recognizable skylines;
 * later queries cover cities (for example Maastricht) where the strict phrase returns no results.
 */
export function onboardingCityPhotoQueries(city: string, location?: string): string[] {
  const { cleanCity, region, cityRegion } = onboardingCityPhotoRegion(city, location);
  const primary = onboardingCityPhotoQuery(city, location);
  const candidates = [
    primary,
    cityRegion !== primary ? cityRegion : null,
    `${cleanCity} city`,
    region ? `${region} city skyline landscape` : null,
  ];
  const seen = new Set<string>();
  const queries: string[] = [];
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const query = raw.replace(/\s+/g, " ").trim();
    if (seen.has(query)) continue;
    seen.add(query);
    queries.push(query);
  }
  return queries;
}