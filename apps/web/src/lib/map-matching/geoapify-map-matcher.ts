import {
  parseGeoapifyMatchResponse,
  type MapMatcher,
  type MapMatcherInput,
  type MapMatcherChunkResult,
} from "@fitness-battle/shared";

export function createGeoapifyMapMatcher(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): MapMatcher {
  if (!apiKey.trim()) throw new Error("geoapify_not_configured");
  return {
    providerId: "geoapify",
    async matchRoute(input: MapMatcherInput): Promise<MapMatcherChunkResult> {
      const response = await fetchImpl(
        `https://api.geoapify.com/v1/mapmatching?apiKey=${encodeURIComponent(apiKey.trim())}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: input.mode,
            waypoints: input.waypoints.map((waypoint) => ({
              location: waypoint.location,
              ...(waypoint.timestamp ? { timestamp: waypoint.timestamp } : {}),
            })),
          }),
        },
      );
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`geoapify_match_failed:${response.status}:${detail.slice(0, 240)}`);
      }
      return parseGeoapifyMatchResponse(await response.json(), input.mode);
    },
  };
}