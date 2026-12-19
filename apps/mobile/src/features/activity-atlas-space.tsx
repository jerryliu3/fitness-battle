import { useEffect, useMemo, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import {
  accountTimeZone, activityAtlasRoutes, atlasProfilePlace, distanceUnitLabel,
  formatDistanceM, sportById, type AtlasRoute, type CompeteState, type LngLat,
} from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useThemeColors } from "../theme";
import { FocusDisclosure, FocusTextButton } from "../ui/focus";
import { AppText, Surface } from "../ui/section";
import { nativeCourseMapAvailable } from "./deferred-course-map";
import type { AtlasCameraTarget } from "./activity-atlas-map";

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

export function ActivityAtlasSpace({ state }: { state: CompeteState }) {
  const c = useThemeColors();
  const { width } = useWindowDimensions();
  const routes = useMemo(() => activityAtlasRoutes(
    state.activities, state.demoNow ? new Date(state.demoNow) : new Date(),
  ), [state.activities, state.demoNow]);
  const place = useMemo(() => atlasProfilePlace(state.city, state.countryCode), [state.city, state.countryCode]);
  const [profileLookup, setProfileLookup] = useState<{ place: typeof place; coordinate: LngLat }>();
  const [startLookup, setStartLookup] = useState<{ longitude: number; latitude: number; label: string }>();
  const [selected, setSelected] = useState<string | null>(null);
  const [target, setTarget] = useState<AtlasCameraTarget | null>(null);
  const [failed, setFailed] = useState(false);
  const [historyPage, setHistoryPage] = useState(0);
  const canMap = nativeCourseMapAvailable && Boolean(mobileEnv.mapboxAccessToken);
  const active = selected ? routes.find(({ activity }) => activity.id === selected) : undefined;
  const [longitude, latitude] = active?.lines[0][0] ?? [];
  const lastPage = Math.max(0, Math.ceil(routes.length / 8) - 1);
  const page = Math.min(historyPage, lastPage);
  const latest = routes[0];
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

  const focus = (route: AtlasRoute) => {
    setSelected(route.activity.id);
    setTarget({ center: route.lines[0][0], zoom: 13 });
  };
  const Map = canMap && !failed
    ? (require("./activity-atlas-map").default as typeof import("./activity-atlas-map").default)
    : null;
  const routeCount = `${routes.length.toLocaleString()} ${routes.length === 1 ? "route" : "routes"}`;
  const activity = active?.activity;
  const timeZone = accountTimeZone(state);
  const date = useMemo(() => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone }), [timeZone]);

  return <View style={{ gap: 10 }}>
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 6 }}>
      <AppText role="label">{routeCount}</AppText>
      {place.label && <AppText role="caption" secondary>{place.label}</AppText>}
    </View>
    {Map ? <>
      <View style={{ height: 352, borderRadius: 20, overflow: "hidden", backgroundColor: c.soft }}>
        <Map routes={routes} width={width - 40} profile={profile} target={target} selected={selected}
          onSelect={setSelected} onError={() => setFailed(true)} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        <FocusTextButton label="World" accessibilityLabel="Return to globe view" onPress={() => {
          setSelected(null);
          setTarget({ center: latest?.lines[0][0] ?? profile?.coordinate ?? [0, 20] });
        }} />
        {latest && <FocusTextButton label="Latest route" onPress={() => focus(latest)} />}
        {profile && <FocusTextButton label="Profile location" onPress={() => {
          setSelected(null);
          setTarget({ center: profile.coordinate, zoom: state.city.trim() ? 10 : 4 });
        }} />}
      </View>
    </> : failed
      ? <FocusTextButton label="Reload activity map" onPress={() => setFailed(false)} />
      : <AppText role="caption" secondary>Activity map unavailable.</AppText>}
    {!latest ? <Surface>
      <AppText role="label">No GPS routes yet</AppText>
      <AppText secondary>Activities with a recorded route will appear here.</AppText>
    </Surface> : Map && <AppText role="caption" secondary>Zoom in to follow a route. Tap it to see the activity.</AppText>}
    {activity && <Surface style={{ gap: 4 }} accessibilityLiveRegion="polite">
      <AppText role="label">{sportById(activity.sport).name} · {formatDistanceM(activity.distanceM, state.units)} {distanceUnitLabel(state.units)}</AppText>
      <AppText role="caption" secondary>{date.format(new Date(activity.startedAt))}{startLookup && startLookup.longitude === longitude && startLookup.latitude === latitude ? ` · Starts in ${startLookup.label}` : ""}</AppText>
      {Map && active && <FocusTextButton label="Zoom to start" onPress={() => focus(active)} />}
    </Surface>}
    {Map && latest && <FocusDisclosure title="Route history">
      {routes.slice(page * 8, (page + 1) * 8).map(route => (
        <FocusTextButton key={route.activity.id}
          label={`${date.format(new Date(route.activity.startedAt))} · ${sportById(route.activity.sport).name}`}
          onPress={() => focus(route)} />
      ))}
      {lastPage > 0 && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {page > 0 && <FocusTextButton label="Newer routes" onPress={() => setHistoryPage(page - 1)} />}
        {page < lastPage && <FocusTextButton label="Older routes" onPress={() => setHistoryPage(page + 1)} />}
      </View>}
    </FocusDisclosure>}
  </View>;
}
