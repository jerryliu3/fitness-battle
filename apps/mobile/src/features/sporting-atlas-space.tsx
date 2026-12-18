import { useEffect, useMemo, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import {
  accountTimeZone, distanceUnitLabel, formatDistanceM, sportById, sportingAtlasDestinations, sportingWorldEarthZoom,
  type CompeteState, type SportingAtlasRace,
} from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import { mobileEnv } from "../lib/env";
import { useThemeColors } from "../theme";
import { FocusSegments } from "../ui/focus";
import { AppText } from "../ui/section";
import { nativeCourseMapAvailable } from "./deferred-course-map";

const Globe = nativeCourseMapAvailable
  ? (require("./sporting-world-globe").default as typeof import("./sporting-world-globe").default)
  : null;
const GLOBE_HEIGHT = 265;
const countryLabels = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : undefined;

export function SportingAtlasSpace({ state }: { state: CompeteState }) {
  const { units } = state;
  const c = useThemeColors();
  const { user, accessToken, offlineMode } = useAuth();
  const account = user?.mode === "supabase" && user.dataOrigin !== "synthetic" && !offlineMode && accessToken ? user.id : null;
  const [load, setLoad] = useState<{ account: string; races: SportingAtlasRace[]; error: boolean }>();
  const [retry, setRetry] = useState(0);
  const [group, setGroup] = useState<"city" | "country">("city");
  const [selectedId, setSelectedId] = useState("");
  const [focus, setFocus] = useState(0);
  const { width } = useWindowDimensions();
  const earthZoom = sportingWorldEarthZoom(Math.min(width - 40, GLOBE_HEIGHT - 12));
  const [zoom, setZoom] = useState(earthZoom);

  useEffect(() => {
    if (!account || !accessToken) return;
    const abort = new AbortController();
    void import("../lib/supabase").then(async ({ supabase }) => {
      const { data, error } = await supabase.rpc("sporting_atlas_results").abortSignal(abort.signal);
      if (error || !Array.isArray(data)) throw new Error("Atlas unavailable");
      if (!abort.signal.aborted) setLoad({ account, races: data as SportingAtlasRace[], error: false });
    }).catch(() => {
      if (!abort.signal.aborted) setLoad({ account, races: [], error: true });
    });
    return () => abort.abort();
  }, [account, accessToken, retry]);

  const current = account && load?.account === account ? load : undefined;
  const atlas = useMemo(() => sportingAtlasDestinations(current?.races ?? []), [current?.races]);
  const countries = useMemo(() => {
    const entries = new Map<string, typeof atlas.cities[number] & { cities: typeof atlas.cities }>();
    for (const city of atlas.cities) {
      const id = city.countryCode ?? "unknown";
      const name = city.countryCode ? countryLabels?.of(city.countryCode) ?? city.countryCode : "Country unavailable";
      const entry = entries.get(id) ?? { ...city, pin: { ...city.pin, id, title: name, shortLabel: name }, cities: [], races: [], distanceM: 0 };
      entry.cities.push(city);
      entry.races.push(...city.races);
      entry.distanceM += city.distanceM;
      entries.set(id, entry);
    }
    return [...entries.values()].sort((a, b) => b.distanceM - a.distanceM);
  }, [atlas.cities]);
  const destinations = group === "city" ? atlas.cities : countries;
  const pins = useMemo(() => destinations.map(item => item.pin), [destinations]);
  const selected = destinations.find(item => item.pin.id === selectedId) ?? destinations[0];
  const selectedCountry = group === "country" ? countries.find(item => item.pin.id === selected?.pin.id) : undefined;
  const select = (id: string) => { setSelectedId(id); setFocus(value => value + 1); };
  const distance = (metres: number) => `${formatDistanceM(metres, units)} ${distanceUnitLabel(units)}`;
  const total = atlas.cities.reduce((sum, city) => sum + city.distanceM, 0);
  const raceCount = atlas.cities.reduce((sum, city) => sum + city.races.length, 0);
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: accountTimeZone(state) });

  return <View style={{ gap: 14 }}>
    <AppText role="heading" accessibilityRole="header">Sporting Atlas</AppText>
    <AppText role="caption" secondary>Credited virtual race distance</AppText>
    {Globe && mobileEnv.mapboxAccessToken ? <View style={{ height: GLOBE_HEIGHT, borderRadius: 20, overflow: "hidden", backgroundColor: c.soft }}>
      <Globe key={selected ? "destinations" : "world"} pins={pins} selectedId={selected?.pin.id ?? ""}
        zoom={zoom} earthZoom={earthZoom} focusRequest={focus}
        onZoomChange={setZoom} onSelectPin={select} onAutoSelectPin={setSelectedId} />
    </View> : null}
    {account && !current ? <AppText role="body" secondary>Loading race destinations…</AppText>
      : current?.error ? <Pressable accessibilityRole="button" onPress={() => { setLoad(undefined); setRetry(value => value + 1); }}>
        <AppText role="label">Couldn’t load race destinations. Try again</AppText>
      </Pressable>
      : !selected ? <View style={{ borderRadius: 18, padding: 14, gap: 4, backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
        <AppText role="label">No race destinations yet</AppText>
        <AppText role="body" secondary>
          {offlineMode
            ? "Connect to load your race destinations."
            : !user
              ? "Sign in and finish a GPS race with a recorded course to add your first destination."
              : atlas.unmapped
                ? "Your recorded races don’t have an archived destination yet."
                : "Finish a GPS race with a recorded course to add your first destination."}
        </AppText>
      </View>
      : <>
        <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 10 }}>
          <AppText role="value">{distance(total)}</AppText>
          <AppText role="caption" secondary>{atlas.cities.length} {atlas.cities.length === 1 ? "destination" : "destinations"} · {raceCount} {raceCount === 1 ? "race" : "races"}</AppText>
        </View>
        <FocusSegments compact label="Group destinations" value={group}
          options={[{ value: "city", label: "Cities" }, { value: "country", label: "Countries" }]}
          onChange={value => { setGroup(value); setSelectedId(""); setFocus(count => count + 1); }} />
        <View style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <AppText role="heading" style={{ flex: 1 }}>{selected.pin.title}</AppText>
            <AppText role="label">{distance(selected.distanceM)}</AppText>
          </View>
          {selectedCountry ? selectedCountry.cities.map(city => (
            <Pressable key={city.pin.id} accessibilityRole="button" accessibilityLabel={`Explore ${city.pin.title} races`} onPress={() => { setGroup("city"); select(city.pin.id); }}
              style={{ minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <AppText role="label">{city.pin.title} ›</AppText>
              <AppText role="caption" secondary>{distance(city.distanceM)}</AppText>
            </Pressable>
          )) : selected.races.map(race => (
            <View key={`${race.sport}:${race.periodStart}`} style={{ gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.line }}>
              <AppText role="label">{race.courseName}</AppText>
              <AppText role="caption" secondary>
                {sportById(race.sport).name} · {date.format(new Date(race.periodEnd))} · {distance(race.distanceM)} · {race.place} of {race.fieldSize}
              </AppText>
            </View>
          ))}
        </View>
        {destinations.map(item => <Pressable key={item.pin.id} accessibilityRole="button"
          accessibilityState={{ selected: item.pin.id === selected.pin.id }} onPress={() => select(item.pin.id)}
          style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.podiumGold }} />
          <AppText role={item.pin.id === selected.pin.id ? "label" : "body"} style={{ flex: 1 }}>{item.pin.title}</AppText>
          <AppText role="label">{distance(item.distanceM)}</AppText>
        </Pressable>)}
        {atlas.unmapped > 0 && <AppText role="caption" secondary>{atlas.unmapped} {atlas.unmapped === 1 ? "race has" : "races have"} no archived destination.</AppText>}
      </>}
  </View>;
}
