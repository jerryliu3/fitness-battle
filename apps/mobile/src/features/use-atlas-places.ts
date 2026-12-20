import { useEffect, useMemo, useState } from "react";
import { atlasProfilePlace, type CompeteState, type LngLat } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";

type MapboxPlace = {
  geometry?: { coordinates?: number[] };
  properties?: { name?: string; context?: { place?: { name?: string }; country?: { name?: string } } };
};

async function geocodePlace(direction: "forward" | "reverse", params: Record<string, string>, signal: AbortSignal) {
  const query = new URLSearchParams({ ...params, access_token: mobileEnv.mapboxAccessToken });
  const response = await fetch(`https://api.mapbox.com/search/geocode/v6/${direction}?${query}`, { signal });
  if (!response.ok) return undefined;
  const { features } = await response.json() as { features?: MapboxPlace[] };
  return features?.[0];
}

export function useAtlasPlaces(state: CompeteState, start: LngLat | undefined, canMap: boolean) {
  const place = useMemo(() => atlasProfilePlace(state.city, state.countryCode), [state.city, state.countryCode]);
  const [profileLookup, setProfileLookup] = useState<{ place: typeof place; coordinate: LngLat }>();
  const [startLookup, setStartLookup] = useState<{ longitude: number; latitude: number; label: string }>();
  const [longitude, latitude] = start ?? [];
  const profileCoordinate = place.coordinate ?? (profileLookup?.place === place ? profileLookup.coordinate : null);
  const profile = profileCoordinate ? { label: place.label, coordinate: profileCoordinate } : null;

  useEffect(() => {
    if (!canMap || place.coordinate || !place.label) return;
    const abort = new AbortController();
    const city = state.city.trim();
    void geocodePlace("forward", {
      q: city || place.label,
      ...(place.country && { country: place.country.toLowerCase() }),
      types: city ? "place" : "country",
      autocomplete: "false",
      limit: "1",
    }, abort.signal).then(feature => {
      const point = feature?.geometry?.coordinates;
      if (!abort.signal.aborted && point?.length === 2 && point.every(Number.isFinite)) {
        setProfileLookup({ place, coordinate: [point[0], point[1]] });
      }
    }).catch(() => {});
    return () => abort.abort();
  }, [canMap, place, state.city]);

  useEffect(() => {
    if (!canMap || longitude == null || latitude == null) return;
    const abort = new AbortController();
    void geocodePlace("reverse", {
      longitude: String(longitude), latitude: String(latitude), types: "locality,place,country",
    }, abort.signal).then(feature => {
      const properties = feature?.properties;
      const label = [...new Set([properties?.name ?? properties?.context?.place?.name, properties?.context?.country?.name])]
        .filter(Boolean).join(", ");
      if (!abort.signal.aborted && label) setStartLookup({ longitude, latitude, label });
    }).catch(() => {});
    return () => abort.abort();
  }, [canMap, longitude, latitude]);

  const startLabel = startLookup?.longitude === longitude && startLookup?.latitude === latitude ? startLookup?.label : undefined;
  return { profile, startLabel };
}
