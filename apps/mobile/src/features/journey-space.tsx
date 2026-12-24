import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import BottomSheet, { BottomSheetSectionList, BottomSheetScrollView, type BottomSheetBackgroundProps } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  accountTimeZone, activityAtlasRoutes, atlasCameraFrame, clampTrainingAnchor, clubDuration, competeNow,
  countsForTraining, dayKey, defaultJourneyPeriod, distanceUnitLabel, earliestDataDate, formatDistanceM, formatWeeklyCompetitionRange,
  monthlyPeriodBounds, shiftTrainingMonth, shiftZonedDay, sportById, sportingAtlasDestinations, sportingAtlasRoutes,
  sportingWorldEarthZoom, trainingRangeNavigation, weeklyPeriodBounds,
  type Activity, type CompeteState, type LngLat, type TrainingRange,
} from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useAuth } from "../lib/auth";
import { useThemeColors } from "../theme";
import { CompactActivityRow } from "../ui/activity-list-row";
import { IconButton } from "../ui/icon-button";
import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { MaterialPanel } from "../ui/material-panel";
import { useStandingsSheetMaterial } from "../ui/standings-sheet-material";
import { AppIcon } from "../ui/app-icon";
import { AnchoredMenu, AnchoredMenuItem, useAnchoredMenu } from "../ui/anchored-menu";
import { FocusButton, FocusTextButton } from "../ui/focus";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { AppText } from "../ui/section";
import { ActivityDetailSheet } from "./activity-detail-sheet";
import type { AtlasCameraTarget } from "./activity-atlas-map";
import { nativeCourseMapAvailable } from "./deferred-course-map";
import { JOURNEY_HORIZON_CHOICES } from "./progress-filters";
import { atlasDestinationPins, atlasRaceOverlapsHorizon, SportingAtlasDetails, useSportingAtlasRaces } from "./sporting-atlas-space";
import { useAtlasProfilePlace } from "./use-atlas-profile-place";

const EMPTY: LngLat = [0, 20];
const PEEK_HEIGHT = 154;

function AtlasSheetBackground({ style }: BottomSheetBackgroundProps) {
  const { fallbackColor, borderColor } = useStandingsSheetMaterial();
  return (
    <View pointerEvents="none" accessible={false} style={[style, styles.sheetBackground, { borderColor }]}>
      <MaterialPanel style={StyleSheet.absoluteFill} fallbackColor={fallbackColor} cornerRadius={26} />
    </View>
  );
}

export function JourneySpace({ state, initialHorizon, onBack }: {
  state: CompeteState;
  initialHorizon?: TrainingRange;
  onBack?: () => void;
}) {
  const c = useThemeColors();
  const hud = useMapHud();
  const { user, accessToken } = useAuth();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bottom = insets.bottom;
  const reducedMotion = useReducedMotion();
  const tz = accountTimeZone(state);
  const now = useMemo(() => competeNow(state), [state]);
  const earliest = useMemo(() => earliestDataDate(state, now, user?.createdAt), [state, now, user?.createdAt]);
  const autoPeriod = useMemo(() => defaultJourneyPeriod(state.activities, now, tz), [state.activities, now, tz]);
  const [horizon, setHorizon] = useState<TrainingRange>(initialHorizon ?? autoPeriod.horizon);
  const [anchor, setAnchor] = useState<Date | null>(initialHorizon ? null : autoPeriod.anchor);
  const viewed = anchor ?? now;
  const [layer, setLayer] = useState<"activities" | "races">("activities");
  const layerMenu = useAnchoredMenu({ minWidth: 220, estimatedHeight: layer === "races" ? 148 : 96, placement: "below" });
  const horizonMenu = useAnchoredMenu({ minWidth: 160, estimatedHeight: 132, placement: "below" });
  const [sheetIndex, setSheetIndex] = useState(0);
  const sheetRef = useRef<BottomSheet>(null);
  const reopenSheet = useRef(0);
  const onSheetChange = useCallback((index: number) => {
    if (index >= 0) reopenSheet.current = index;
    setSheetIndex(index);
  }, []);
  const [selected, setSelected] = useState<string | null>(null);
  const [report, setReport] = useState(false);
  const [replay, setReplay] = useState<"idle" | "playing" | "paused">("idle");
  const stopReplay = useCallback(() => setReplay("idle"), []);
  const [raceId, setRaceId] = useState("");
  const [selectedRaceRoute, setSelectedRaceRoute] = useState("");
  const [group, setGroup] = useState<"city" | "country">("city");
  const [height, setHeight] = useState(0);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<AtlasCameraTarget | null>(null);
  const currentCamera = useRef<AtlasCameraTarget | null>(null);
  const previousCamera = useRef<AtlasCameraTarget | null>(null);
  const raceLoad = useSportingAtlasRaces(layer === "races");

  useEffect(() => {
    if (initialHorizon) { setHorizon(initialHorizon); setAnchor(null); }
  }, [initialHorizon]);
  const { startsAt, endsAt } = useMemo(() => {
    if (horizon === "week") return weeklyPeriodBounds(viewed, tz);
    const month = monthlyPeriodBounds(viewed, tz);
    if (horizon === "month") return month;
    const january = shiftTrainingMonth(month.startsAt, 1 - Number(dayKey(month.startsAt, tz).slice(5, 7)), tz);
    return { startsAt: january, endsAt: shiftTrainingMonth(january, 12, tz) };
  }, [horizon, viewed, tz]);
  const start = startsAt.getTime();
  const end = endsAt.getTime();
  const activities = useMemo(() => state.activities.filter(activity => {
    const at = Date.parse(activity.startedAt);
    return at >= start && at < end && at <= now.getTime() && countsForTraining(activity);
  }).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)), [state.activities, start, end, now]);
  const allRoutes = useMemo(() => activityAtlasRoutes(state.activities, now), [state.activities, now]);
  const routes = useMemo(() => allRoutes.filter(route => {
    const at = Date.parse(route.activity.startedAt);
    return at >= start && at < end;
  }), [allRoutes, start, end]);
  const races = useMemo(() => sportingAtlasDestinations((raceLoad.current?.races ?? []).filter(
    race => atlasRaceOverlapsHorizon(race, startsAt, endsAt),
  )), [raceLoad.current?.races, startsAt, endsAt]);
  const raceRoutes = useMemo(() => sportingAtlasRoutes(races), [races]);
  const pins = useMemo(() => atlasDestinationPins(races, group), [races, group]);
  const chosen = selected ? activities.find(activity => activity.id === selected) : undefined;
  const chosenRoute = selected ? routes.find(route => route.activity.id === selected) : undefined;
  const available = nativeCourseMapAvailable && Boolean(mobileEnv.mapboxAccessToken);
  const profile = useAtlasProfilePlace(state, available);
  const AtlasMap = available && !failed
    ? (require("./activity-atlas-map").default as typeof import("./activity-atlas-map").default)
    : null;
  const snapPoints = useMemo(() => [PEEK_HEIGHT, Math.max(PEEK_HEIGHT + 1, Math.floor((height - bottom) * 0.70))], [height, bottom]);
  const sheetHeight = snapPoints[Math.max(0, sheetIndex)] ?? PEEK_HEIGHT;
  const topPadding = insets.top + 156;
  const historyPadding = sheetIndex < 0 ? bottom + 60 : sheetHeight;
  const detailPadding = bottom + 92;
  const earthZoom = sportingWorldEarthZoom(Math.min(width, Math.max(220, height - bottom - PEEK_HEIGHT)));
  // Fit period changes to the compact map viewport even if the history was expanded.
  const fitPadding = bottom + (sheetIndex < 0 ? 50 : PEEK_HEIGHT);
  const viewport = useMemo(() => ({
    width: width - 64,
    height: height - topPadding - fitPadding - 32,
  }), [width, height, topPadding, fitPadding]);
  const detailViewport = { width: viewport.width, height: height - topPadding - detailPadding - 32 };

  const periodFrame = useMemo(() => {
    function* points() {
      if (layer === "races") {
        for (const pin of pins) yield pin.coordinate;
        for (const route of raceRoutes) yield* route.coordinates;
      } else if (routes.length) {
        for (const { lines } of routes) for (const line of lines) yield* line;
      } else {
        const prior = allRoutes.find(route => Date.parse(route.activity.startedAt) < start);
        if (prior) {
          const priorDate = new Date(prior.activity.startedAt);
          const bounds = horizon === "week"
            ? weeklyPeriodBounds(priorDate, tz)
            : horizon === "month"
              ? monthlyPeriodBounds(priorDate, tz)
              : (() => {
                const m = monthlyPeriodBounds(priorDate, tz);
                const jan = shiftTrainingMonth(m.startsAt, 1 - Number(dayKey(m.startsAt, tz).slice(5, 7)), tz);
                return { startsAt: jan, endsAt: shiftTrainingMonth(jan, 12, tz) };
              })();
          const pStart = bounds.startsAt.getTime();
          const pEnd = bounds.endsAt.getTime();
          for (const route of allRoutes) {
            const at = Date.parse(route.activity.startedAt);
            if (at >= pStart && at < pEnd) for (const line of route.lines) yield* line;
          }
        }
      }
    }
    return atlasCameraFrame(points(), viewport, earthZoom, profile?.coordinate ?? EMPTY);
  }, [layer, pins, raceRoutes, routes, allRoutes, start, horizon, tz, viewport, earthZoom, profile?.coordinate]);

  // Account refreshes can rebuild the source. Only period, layer, and initial race load move the camera.
  const frameKey = `${start}:${end}:${layer}:${layer === "races" ? Boolean(pins.length) : Boolean(routes.length)}`;
  const appliedFrame = useRef("");
  const hasAnimatedPeriodFit = useRef(false);
  useEffect(() => {
    if (!height || appliedFrame.current === frameKey) return;
    appliedFrame.current = frameKey;
    setSheetIndex(index => Math.min(index, 0));
    setSelected(null);
    setReport(false);
    setReplay("idle");
    setRaceId("");
    setSelectedRaceRoute("");
    previousCamera.current = null;
    currentCamera.current = null;
    const duration = hasAnimatedPeriodFit.current ? 1150 : 0;
    hasAnimatedPeriodFit.current = true;
    setTarget({ ...periodFrame, heading: 0, duration });
  }, [frameKey, height, periodFrame]);

  const selectActivity = useCallback((id: string) => {
    if (!selected) previousCamera.current = currentCamera.current ?? target;
    setReport(false);
    setReplay("idle");
    setSelected(id);
  }, [selected, target]);
  const clearActivity = useCallback(() => {
    setSelected(null);
    stopReplay();
    if (previousCamera.current) setTarget({ ...previousCamera.current });
    previousCamera.current = null;
  }, [stopReplay]);
  const onMapPress = useCallback(() => { if (selected) clearActivity(); }, [selected, clearActivity]);
  const onClusterPress = useCallback((center: LngLat, zoom: number) => {
    clearActivity();
    setTarget({ center, zoom, duration: 700 });
  }, [clearActivity]);
  // Stable map callback keeps the history ShapeSource mounted on selection.
  const selectFromMap = useRef(selectActivity);
  selectFromMap.current = selected ? clearActivity : selectActivity;
  const onRoutePress = useCallback((id: string) => selectFromMap.current(id), []);
  const onCameraIdle = useCallback((camera: AtlasCameraTarget) => { currentCamera.current = camera; }, []);
  const onMapError = useCallback(() => setFailed(true), []);
  const selectRace = useCallback((id: string) => {
    setRaceId(id);
    setSelectedRaceRoute("");
    const city = races.cities.find(item => item.pin.id === id);
    const paths = raceRoutes.filter(route => city ? route.destinationId === id : (route.countryCode ?? "unknown") === id);
    const centers = city ? [city.pin.coordinate] : races.cities
      .filter(item => (item.countryCode ?? "unknown") === id).map(item => item.pin.coordinate);
    const points = paths.flatMap(route => route.coordinates).concat(centers);
    if (points.length) setTarget({ ...atlasCameraFrame(points, viewport, earthZoom, EMPTY), heading: 0 });
  }, [raceRoutes, races.cities, viewport, earthZoom]);
  const selectRaceRoute = useCallback((id: string) => {
    const route = raceRoutes.find(item => item.id === id);
    if (!route) return;
    setRaceId(group === "city" ? route.destinationId : route.countryCode ?? "unknown");
    setSelectedRaceRoute(id);
    setTarget({ ...atlasCameraFrame(route.coordinates, viewport, earthZoom, EMPTY), heading: 0 });
  }, [raceRoutes, group, viewport, earthZoom]);

  const sheetHandle = useCallback(() => (
    <View accessible accessibilityRole="adjustable" accessibilityLabel="Activity sheet"
      accessibilityActions={[{ name: "increment", label: "Expand" }, { name: "decrement", label: "Collapse" }]}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === "increment") sheetRef.current?.expand();
        else sheetRef.current?.collapse();
      }} style={styles.handleTarget}>
      <View style={[styles.handle, { backgroundColor: hud.muted ?? c.muted }]} />
    </View>
  ), [c.muted, hud.muted]);
  const date = useMemo(() => new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: tz }), [tz]);
  const sections = useMemo(() => {
    const groups = new Map<string, Activity[]>();
    for (const activity of activities) {
      const key = dayKey(new Date(activity.startedAt), tz);
      const group = groups.get(key);
      if (group) group.push(activity);
      else groups.set(key, [activity]);
    }
    return [...groups].map(([key, data]) => ({ key, title: date.format(new Date(data[0].startedAt)), data }));
  }, [activities, date, tz]);
  const navigation = trainingRangeNavigation(viewed, earliest, now, horizon, tz);
  const move = (direction: number) => {
    const next = horizon === "week" ? shiftZonedDay(viewed, direction * 7, tz)
      : shiftTrainingMonth(viewed, direction * (horizon === "year" ? 12 : 1), tz);
    setAnchor(clampTrainingAnchor(next, earliest, now, horizon, tz));
  };
  const title = horizon === "week" ? formatWeeklyCompetitionRange(startsAt, tz)
    : startsAt.toLocaleDateString("en-US", { year: "numeric", ...(horizon === "month" ? { month: "long" } : {}), timeZone: tz });
  const summarize = (activity: Activity) => [
    activity.distanceM > 0 ? `${formatDistanceM(activity.distanceM, state.units)} ${distanceUnitLabel(state.units)}` : null,
    clubDuration(activity.movingSec),
  ].filter(Boolean).join(" · ");
  const layerName = layer === "activities" ? "Activities" : "Race destinations";
  const count = layer === "activities" ? activities.length : races.cities.reduce((sum, city) => sum + city.races.length, 0);
  const countLabel = layer === "activities" ? (count === 1 ? "1 activity" : `${count} activities`) : (count === 1 ? "1 race" : `${count} races`);
  const inlineReplay = Boolean(chosenRoute && AtlasMap && !reducedMotion);
  const toggleReplay = () => {
    if (replay === "playing") { setReplay("paused"); return; }
    if (replay === "idle" && chosenRoute) {
      setTarget({ ...atlasCameraFrame(chosenRoute.lines.flat(), detailViewport, earthZoom, EMPTY), heading: 0 });
    }
    setReplay("playing");
  };
  const row = (activity: Activity) => (
    <CompactActivityRow title={sportById(activity.sport).name} metadata={summarize(activity)}
      accessibilityLabel={`${sportById(activity.sport).name}, ${date.format(new Date(activity.startedAt))}, ${summarize(activity)}`}
      activity={activity} history={state.activities} showGraphic={false}
      accessToken={accessToken} prefetchActivity={activity} divider onPress={() => {
        selectActivity(activity.id);
        const route = routes.find(item => item.activity.id === activity.id);
        if (route) setTarget({ ...atlasCameraFrame(route.lines.flat(), detailViewport, earthZoom, EMPTY), heading: 0 });
      }} />
  );

  return (
    <View style={[styles.stage, { backgroundColor: c.soft }]} onLayout={event => setHeight(event.nativeEvent.layout.height)}>
      {AtlasMap && height > 0 ? <AtlasMap routes={routes} raceRoutes={raceRoutes} selectedRaceRoute={selectedRaceRoute} onSelectRaceRoute={selectRaceRoute} pins={pins} layer={layer} profile={profile}
        initialCamera={periodFrame} target={target} selected={chosenRoute?.activity.id ?? null}
        raceId={raceId} replay={replay} onReplayFinish={stopReplay} onSelect={onRoutePress} onSelectRace={selectRace} onCameraIdle={onCameraIdle}
        onMapPress={onMapPress} onClusterPress={onClusterPress}
        paddingTop={topPadding} paddingBottom={chosen ? detailPadding : historyPadding}
        ornamentBottom={PEEK_HEIGHT + 8}
        onError={onMapError} /> : AtlasMap ? null : (
        <View style={styles.unavailable}>
          <AppText secondary>Activity map unavailable.</AppText>
          {failed && <FocusTextButton label="Reload activity map" onPress={() => setFailed(false)} />}
        </View>
      )}
      <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 8 }]}>
        <View pointerEvents="box-none" style={styles.topRow}>
          {onBack ? (
            <IconButton glass icon="back" label="Back" onPress={onBack} />
          ) : <View style={styles.headerSpacer} />}
          <View style={[styles.capsule, styles.controls, hud.chrome]}>
            <MapHudBackdrop radius={14} />
            <Pressable accessibilityRole="button" accessibilityLabel={`Previous ${horizon}`} accessibilityState={{ disabled: !navigation.prevAllowed }}
              disabled={!navigation.prevAllowed} onPress={() => { onMapPress(); move(-1); }} style={[styles.icon, !navigation.prevAllowed && styles.disabled]}>
              <AppIcon name="back" size={18} color={hud.ink} />
            </Pressable>
            <AppText role="heading" numberOfLines={1} adjustsFontSizeToFit style={[styles.dateLabel, { color: hud.ink }]}>{title}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel={`Next ${horizon}`} accessibilityState={{ disabled: !navigation.nextAllowed }}
              disabled={!navigation.nextAllowed} onPress={() => { onMapPress(); move(1); }} style={[styles.icon, !navigation.nextAllowed && styles.disabled]}>
              <AppIcon name="forward" size={18} color={hud.ink} />
            </Pressable>
          </View>
          <View style={styles.headerSpacer} />
        </View>
        <View pointerEvents="box-none" style={styles.secondaryActions} ref={layerMenu.anchorRef} collapsable={false}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Map options, showing ${layerName.toLowerCase()}`}
            accessibilityState={{ expanded: layerMenu.open }} onPress={() => { onMapPress(); horizonMenu.close(); layerMenu.toggle(); }}
            style={[styles.mapOption, hud.chrome, styles.glassTrigger]}>
            <MapHudBackdrop radius={12} />
            <AppText role="label" style={{ color: hud.ink }}>{layerName} ▾</AppText>
          </Pressable>
        </View>
        <View pointerEvents="box-none" style={styles.secondaryActions} ref={horizonMenu.anchorRef} collapsable={false}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Date range, ${horizon}`} accessibilityState={{ expanded: horizonMenu.open }}
            onPress={() => { onMapPress(); layerMenu.close(); horizonMenu.toggle(); }} style={[styles.icon, styles.glassButton, hud.chrome, styles.glassTrigger]}>
            <MapHudBackdrop radius={22} />
            <AppIcon name="calendar" size={19} color={hud.ink} />
          </Pressable>
        </View>
        <AnchoredMenu
          open={layerMenu.open}
          onClose={layerMenu.close}
          menuLayout={layerMenu.menuLayout}
          accessibilityLabel="Close map layer menu"
          variant="glass"
          dimBackdrop={false}
        >
          {(["activities", "races"] as const).map(value => (
            <AnchoredMenuItem
              key={value}
              label={value === "activities" ? "Activities" : "Race destinations"}
              accessibilityLabel={value === "activities" ? "Show activities" : "Show race destinations"}
              selected={layer === value}
              onPress={() => {
                setLayer(value);
                layerMenu.close();
              }}
            />
          ))}
          {layer === "races" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={group === "city" ? "Group race destinations by country" : "Group race destinations by city"}
              onPress={() => {
                setGroup(group === "city" ? "country" : "city");
                setRaceId("");
                setSelectedRaceRoute("");
                layerMenu.close();
              }}
              style={({ pressed }) => [{ minHeight: 44, paddingHorizontal: 12, justifyContent: "center" }, pressed && { opacity: 0.7 }]}
            >
              <AppText role="label" style={{ color: hud.ink }}>{group === "city" ? "Group by country" : "Group by city"}</AppText>
            </Pressable>
          ) : null}
        </AnchoredMenu>
        <AnchoredMenu
          open={horizonMenu.open}
          onClose={horizonMenu.close}
          menuLayout={horizonMenu.menuLayout}
          accessibilityLabel="Close time horizon menu"
          variant="glass"
          dimBackdrop={false}
        >
          {JOURNEY_HORIZON_CHOICES.map(({ value, label }) => (
            <AnchoredMenuItem
              key={value}
              label={label}
              accessibilityLabel={label}
              selected={value === horizon}
              onPress={() => {
                setHorizon(value);
                horizonMenu.close();
              }}
            />
          ))}
        </AnchoredMenu>
      </View>

      <View pointerEvents={chosen || sheetIndex < 0 ? "none" : "box-none"}
        accessibilityElementsHidden={Boolean(chosen) || sheetIndex < 0}
        importantForAccessibility={chosen || sheetIndex < 0 ? "no-hide-descendants" : "auto"}
        style={[StyleSheet.absoluteFill, styles.sheetHost, chosen && styles.hidden]}>
        <BottomSheet ref={sheetRef} index={sheetIndex} snapPoints={snapPoints}
          enableDynamicSizing={false} enablePanDownToClose onChange={onSheetChange}
          backgroundComponent={AtlasSheetBackground} handleComponent={sheetHandle}>
          <View style={[styles.controls, styles.sheetHeader]}>
            <AppText role="heading" style={[styles.grow, { color: hud.ink }]}>{layerName}</AppText>
            <AppText role="caption" style={{ color: hud.muted }}>{countLabel}</AppText>
            <Pressable style={styles.icon} accessibilityRole="button" accessibilityLabel="Close history sheet"
              onPress={() => sheetRef.current?.close()}><AppText role="heading" style={{ color: hud.ink }}>×</AppText></Pressable>
          </View>
          {layer === "activities" ? <BottomSheetSectionList sections={sections} keyExtractor={activity => activity.id}
            renderItem={({ item }) => row(item)} contentContainerStyle={[styles.sheetContent, { paddingBottom: bottom + 16 }]}
            renderSectionHeader={({ section }) => <AppText role="caption" style={{ paddingTop: 10, color: hud.muted }}>{section.title}</AppText>}
            stickySectionHeadersEnabled={false} ListEmptyComponent={<AppText secondary>No activities in this period.</AppText>} />
            : <BottomSheetScrollView contentContainerStyle={[styles.sheetContent, { paddingBottom: bottom + 16 }]}><SportingAtlasDetails
              state={state} atlas={races} account={raceLoad.account} current={raceLoad.current}
              offlineMode={raceLoad.offlineMode} user={raceLoad.user} onRetry={raceLoad.retryAtlas}
              group={group} onGroupChange={value => { setGroup(value); setRaceId(""); setSelectedRaceRoute(""); }}
              selectedId={raceId} onSelect={selectRace} raceRoutes={raceRoutes} selectedRaceRoute={selectedRaceRoute} onSelectRaceRoute={selectRaceRoute} /></BottomSheetScrollView>}
        </BottomSheet>
      </View>
      {!chosen && sheetIndex < 0 && <Pressable accessibilityRole="button" accessibilityLabel={`Open history, ${countLabel}`}
        onPress={() => setSheetIndex(reopenSheet.current)} style={[styles.open, { bottom: bottom + 8 }, hud.chrome]}>
        <MapHudBackdrop radius={24} />
        <AppText role="label" style={{ color: hud.ink }}>{countLabel}</AppText>
      </Pressable>}
      {chosen && <View style={[styles.detail, { bottom: bottom + 8 }, hud.chrome]}>
        <MapHudBackdrop radius={14} />
        {inlineReplay && <IconButton primary icon={replay === "playing" ? "pause" : "play"}
          label={replay === "playing" ? "Pause route preview" : "Play route preview"} onPress={toggleReplay} />}
        <View style={styles.grow}>
          <AppText role="row" numberOfLines={1} style={{ color: hud.ink }}>{sportById(chosen.sport).name}</AppText>
          <AppText role="caption" numberOfLines={1} style={{ color: hud.muted }}>{date.format(new Date(chosen.startedAt))}</AppText>
        </View>
        <FocusButton label={chosenRoute ? "View full replay" : "View activity"} onPress={() => { stopReplay(); setReport(true); }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Close activity details" style={styles.icon} onPress={clearActivity}>
          <AppText role="heading" style={{ color: hud.ink }}>×</AppText>
        </Pressable>
      </View>}
      {report && chosen && <ActivityDetailSheet activity={chosen} state={state} onClose={() => setReport(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: "hidden" },
  unavailable: { flex: 1, justifyContent: "center", alignItems: "center" },
  top: { position: "absolute", top: 8, left: 12, right: 12, gap: 6, zIndex: 3 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  headerSpacer: { width: 44, height: 44 },
  capsule: { flex: 1, maxWidth: 238, minWidth: 0, borderRadius: 14, borderWidth: 1, paddingHorizontal: 2 },
  controls: { flexDirection: "row", alignItems: "center" },
  dateLabel: { flex: 1, minWidth: 0, textAlign: "center" },
  secondaryActions: { alignItems: "flex-end", gap: 6 },
  glassButton: { borderRadius: 22 },
  glassTrigger: { overflow: "hidden", backgroundColor: "transparent" },
  icon: { minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" },
  disabled: { opacity: 0.35 },
  grow: { flex: 1, minWidth: 0 },
  mapOption: { alignSelf: "flex-end", borderRadius: 10, minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  sheetHost: { zIndex: 2 },
  sheetBackground: { borderRadius: 26, borderWidth: 1, overflow: "hidden" },
  sheetHeader: { paddingLeft: 16, paddingRight: 8 },
  sheetContent: { paddingHorizontal: 16 },
  hidden: { opacity: 0 },
  handleTarget: { minHeight: 24, alignItems: "center", justifyContent: "center" },
  handle: { width: 40, height: 4, borderRadius: 2 },
  open: { position: "absolute", alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 18, borderRadius: 24 },
  detail: { position: "absolute", left: 12, right: 12, paddingLeft: 12, paddingVertical: 5, borderRadius: 14, borderWidth: 1,
    flexDirection: "row", alignItems: "center", gap: 4 },
});
