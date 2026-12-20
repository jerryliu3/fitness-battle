import { useEffect, useMemo, useState } from "react";
import { atlasProfilePlace, type CompeteState, type LngLat } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";

export function useAtlasProfilePlace(state: CompeteState, canMap: boolean) {
  const place = useMemo(() => atlasProfilePlace(state.city, state.countryCode), [state.city, state.countryCode]);
  const [profileLookup, setProfileLookup] = useState<{ place: typeof place; coordinate: LngLat }>();
  const profileCoordinate = place.coordinate ?? (profileLookup?.place === place ? profileLookup.coordinate : null);
  const profile = profileCoordinate ? { label: place.label, coordinate: profileCoordinate } : null;

  useEffect(() => {
    if (!canMap || place.coordinate || !place.label) return;
    const abort = new AbortController();
    const city = state.city.trim();
    const query = new URLSearchParams({
      q: city || place.label,
      ...(place.country && { country: place.country.toLowerCase() }),
      types: city ? "place" : "country",
      autocomplete: "false",
      limit: "1",
      access_token: mobileEnv.mapboxAccessToken,
    });
    void fetch(`https://api.mapbox.com/search/geocode/v6/forward?${query}`, { signal: abort.signal }).then(async response => {
      if (!response.ok) return;
      const { features } = await response.json() as { features?: { geometry?: { coordinates?: number[] } }[] };
      const feature = features?.[0];
      const point = feature?.geometry?.coordinates;
      if (!abort.signal.aborted && point?.length === 2 && point.every(Number.isFinite)) {
        setProfileLookup({ place, coordinate: [point[0], point[1]] });
      }
    }).catch(() => {});
    return () => abort.abort();
  }, [canMap, place, state.city]);

  return profile;
}
