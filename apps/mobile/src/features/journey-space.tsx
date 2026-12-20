import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, ScrollView, SectionList, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  accountTimeZone, activityAtlasRoutes, atlasCameraFrame, clampTrainingAnchor, clubDuration, competeNow,
  countsForTraining, dayKey, distanceUnitLabel, earliestDataDate, formatDistanceM, formatWeeklyCompetitionRange,
  monthlyPeriodBounds, shiftTrainingMonth, shiftZonedDay, sportById, sportingAtlasDestinations,
  sportingWorldEarthZoom, trainingRangeNavigation, weeklyPeriodBounds,
  type Activity, type CompeteState, type LngLat, type TrainingRange,
} from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useAuth } from "../lib/auth";
import { useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { FocusTextButton } from "../ui/focus";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { AppText } from "../ui/section";
import { ActivityDetailSheet } from "./activity-detail-sheet";
import type { AtlasCameraTarget } from "./activity-atlas-map";
import { nativeCourseMapAvailable } from "./deferred-course-map";
import { JOURNEY_HORIZON_CHOICES } from "./progress-filters";
import { atlasDestinationPins, atlasRaceOverlapsHorizon, SportingAtlasDetails, useSportingAtlasRaces } from "./sporting-atlas-space";
import { useAtlasProfilePlace } from "./use-atlas-profile-place";

type Sheet = "peek" | "expanded" | "closed";
const EMPTY: LngLat = [0, 20];
const PEEK_HEIGHT = 150;

export function JourneySpace({ state, initialHorizon = "week" }: {
  state: CompeteState;
  initialHorizon?: TrainingRange;
}) {
  const c = useThemeColors();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bottom = Platform.OS === "ios" ? Math.max(insets.bottom, 56) + 8 : Math.max(insets.bottom, 10) + 74;
  const reducedMotion = useReducedMotion();
  const tz = accountTimeZone(state);
  const now = useMemo(() => competeNow(state), [state]);
  const earliest = useMemo(() => earliestDataDate(state, now, user?.createdAt), [state, now, user?.createdAt]);
  const [horizon, setHorizon] = useState(initialHorizon);
  const [anchor, setAnchor] = useState<Date | null>(null);
  const viewed = anchor ?? now;
  const [capsuleOpen, setCapsuleOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [layer, setLayer] = useState<"activities" | "races">("activities");
  const [sheet, setSheet] = useState<Sheet>("peek");
  const reopenSheet = useRef<Exclude<Sheet, "closed">>("peek");
  const [selected, setSelected] = useState<string | null>(null);
  const [report, setReport] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const stopReplay = useCallback(() => setReplaying(false), []);
  const [raceId, setRaceId] = useState("");
  const [group, setGroup] = useState<"city" | "country">("city");
  const [height, setHeight] = useState(0);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<AtlasCameraTarget | null>(null);
  const currentCamera = useRef<AtlasCameraTarget | null>(null);
  const previousCamera = useRef<AtlasCameraTarget | null>(null);
  const raceLoad = useSportingAtlasRaces(layer === "races");

  useEffect(() => { setHorizon(initialHorizon); }, [initialHorizon]);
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
  const routes = useMemo(() => activityAtlasRoutes(activities, now), [activities, now]);
  const races = useMemo(() => sportingAtlasDestinations((raceLoad.current?.races ?? []).filter(
    race => atlasRaceOverlapsHorizon(race, startsAt, endsAt),
  )), [raceLoad.current?.races, startsAt, endsAt]);
  const pins = useMemo(() => atlasDestinationPins(races, group), [races, group]);
  const chosen = selected ? activities.find(activity => activity.id === selected) : undefined;
  const chosenRoute = selected ? routes.find(route => route.activity.id === selected) : undefined;
  const available = nativeCourseMapAvailable && Boolean(mobileEnv.mapboxAccessToken);
  const profile = useAtlasProfilePlace(state, available);
  const AtlasMap = available && !failed
    ? (require("./activity-atlas-map").default as typeof import("./activity-atlas-map").default)
    : null;
  const sheetHeight = sheet === "expanded" ? Math.max(190, (height - bottom) * 0.70) : PEEK_HEIGHT;
  const topPadding = 98;
  const historyPadding = bottom + (sheet === "closed" ? 50 : sheetHeight);
  const detailPadding = bottom + 92;
  const earthZoom = sportingWorldEarthZoom(Math.min(width, Math.max(220, height - bottom - PEEK_HEIGHT)));
  const viewport = useMemo(() => ({
    width: width - 64,
    height: height - topPadding - historyPadding - 32,
  }), [width, height, topPadding, historyPadding]);
  const detailViewport = { width: viewport.width, height: height - topPadding - detailPadding - 32 };

  const periodFrame = useMemo(() => {
    function* points() {
      if (layer === "races") {
        for (const pin of pins) yield pin.coordinate;
      } else {
        for (const { lines } of routes) for (const line of lines) yield* line;
      }
    }
    return atlasCameraFrame(points(), viewport, earthZoom, profile?.coordinate ?? EMPTY);
  }, [layer, pins, routes, viewport, earthZoom, profile?.coordinate]);

  // Account refreshes can rebuild the source. Only period, layer, and initial race load move the camera.
  const frameKey = `${start}:${end}:${layer}:${layer === "races" ? Boolean(pins.length) : Boolean(routes.length)}`;
  const appliedFrame = useRef("");
  useEffect(() => {
    if (!height || appliedFrame.current === frameKey) return;
    appliedFrame.current = frameKey;
    setSelected(null);
    setReport(false);
    setReplaying(false);
    setRaceId("");
    previousCamera.current = null;
    currentCamera.current = null;
    setTarget({ ...periodFrame, duration: 1150 });
  }, [frameKey, height, periodFrame]);

  const selectActivity = useCallback((id: string) => {
    if (!selected) previousCamera.current = currentCamera.current ?? target;
    setReport(false);
    setReplaying(false);
    setSelected(id);
  }, [selected, target]);
  // Stable map callback keeps the history ShapeSource mounted on selection.
  const selectFromMap = useRef(selectActivity);
  selectFromMap.current = selectActivity;
  const onRoutePress = useCallback((id: string) => selectFromMap.current(id), []);
  const onCameraIdle = useCallback((camera: AtlasCameraTarget) => { currentCamera.current = camera; }, []);
  const onMapError = useCallback(() => setFailed(true), []);
  const selectRace = useCallback((id: string) => {
    setRaceId(id);
    const pin = pins.find(item => item.id === id);
    if (pin) setTarget({ center: pin.coordinate, zoom: Math.max(currentCamera.current?.zoom ?? 0, 5) });
  }, [pins]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 12,
    onPanResponderRelease: (_, gesture) => setSheet(gesture.dy < 0 ? "expanded" : "peek"),
  }), []);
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
  const expanded = sheet === "expanded";
  const toggleSheet = () => setSheet(expanded ? "peek" : "expanded");
  const layerName = layer === "activities" ? "Activities" : "Race destinations";
  const count = layer === "activities" ? activities.length : races.cities.reduce((sum, city) => sum + city.races.length, 0);
  const countLabel = layer === "activities" ? (count === 1 ? "1 activity" : `${count} activities`) : (count === 1 ? "1 race" : `${count} races`);
  const surface = { backgroundColor: c.card, borderColor: c.line };
  const row = (activity: Activity) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${sportById(activity.sport).name}, ${date.format(new Date(activity.startedAt))}, ${summarize(activity)}`}
      style={[styles.activity, { borderColor: c.line }]} onPress={() => {
        selectActivity(activity.id);
        const route = routes.find(item => item.activity.id === activity.id);
        if (route) setTarget(atlasCameraFrame(route.lines.flat(), detailViewport, earthZoom, EMPTY));
      }}>
      <AppText role="row" style={styles.grow}>{sportById(activity.sport).name}</AppText>
      <AppText role="caption" secondary>{summarize(activity)}</AppText>
    </Pressable>
  );

  return (
    <View style={[styles.stage, { backgroundColor: c.soft }]} onLayout={event => setHeight(event.nativeEvent.layout.height)}>
      {AtlasMap ? <AtlasMap routes={routes} pins={pins} layer={layer} profile={profile} target={target} selected={chosenRoute?.activity.id ?? null}
        raceId={raceId} replaying={replaying} onReplayFinish={stopReplay} onSelect={onRoutePress} onSelectRace={selectRace} onCameraIdle={onCameraIdle}
        paddingTop={topPadding} paddingBottom={chosen ? detailPadding : historyPadding}
        attributionBottom={bottom + 6 + (chosen || sheet === "closed" ? 0 : sheetHeight)}
        onError={onMapError} /> : (
        <View style={styles.unavailable}>
          <AppText secondary>Activity map unavailable.</AppText>
          {failed && <FocusTextButton label="Reload activity map" onPress={() => setFailed(false)} />}
        </View>
      )}
      <View pointerEvents="box-none" style={styles.top}>
        <View style={[styles.capsule, surface]}>
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Previous ${horizon}`} accessibilityState={{ disabled: !navigation.prevAllowed }}
              disabled={!navigation.prevAllowed} onPress={() => move(-1)} style={[styles.icon, !navigation.prevAllowed && styles.disabled]}>
              <AppText role="heading">‹</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${horizon}`} accessibilityState={{ expanded: capsuleOpen }}
              style={[styles.grow, styles.date]} onPress={() => { setMenuOpen(false); setCapsuleOpen(open => !open); }}>
              <AppText role="heading" style={styles.dateLabel} numberOfLines={1} adjustsFontSizeToFit>{title}</AppText>
              <View style={capsuleOpen ? styles.chevronUp : styles.chevronDown}>
                <AppIcon name="chevron" size={14} color={c.muted} />
              </View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Next ${horizon}`} accessibilityState={{ disabled: !navigation.nextAllowed }}
              disabled={!navigation.nextAllowed} onPress={() => move(1)} style={[styles.icon, !navigation.nextAllowed && styles.disabled]}>
              <AppText role="heading">›</AppText>
            </Pressable>
          </View>
        </View>
        {capsuleOpen && (
          <View accessibilityRole="radiogroup" accessibilityLabel="Time horizon" style={[styles.dateOptions, surface]}>
              {JOURNEY_HORIZON_CHOICES.map(({ value, label }) => (
                <Pressable key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: value === horizon }}
                  style={styles.dateOption} onPress={() => setHorizon(value)}>
                  <AppText role={value === horizon ? "label" : "body"}>{label}</AppText>
                  {value === horizon && <AppText role="label">✓</AppText>}
                </Pressable>
              ))}
          </View>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel={`Map options, showing ${layerName.toLowerCase()}`}
          accessibilityState={{ expanded: menuOpen }} onPress={() => setMenuOpen(open => !open)} style={[styles.mapOption, surface]}>
          <AppText role="label">{layerName} ▾</AppText>
        </Pressable>
        {menuOpen && <View style={[styles.menu, surface]}>
          {(["activities", "races"] as const).map(value => (
            <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value === "activities" ? "Show activities" : "Show race destinations"} accessibilityState={{ checked: layer === value }} style={styles.menuRow}
              onPress={() => { setLayer(value); setMenuOpen(false); }}>
              <AppText role="label">{value === "activities" ? "Activities" : "Race destinations"}{layer === value ? " ✓" : ""}</AppText>
            </Pressable>
          ))}
          {layer === "races" && <FocusTextButton label={group === "city" ? "Group by country" : "Group by city"} onPress={() => {
            setGroup(group === "city" ? "country" : "city"); setRaceId(""); setMenuOpen(false);
          }} />}
          {AtlasMap && <FocusTextButton label="World" onPress={() => {
            setTarget({ center: periodFrame.center, zoom: earthZoom, duration: 1150 }); setMenuOpen(false);
          }} />}
        </View>}
      </View>

      {sheet !== "closed" && (
        <View pointerEvents={chosen ? "none" : "auto"} accessibilityElementsHidden={Boolean(chosen)}
          importantForAccessibility={chosen ? "no-hide-descendants" : "auto"}
          style={[styles.sheet, surface, { bottom, height: sheetHeight, opacity: chosen ? 0 : 1 }]}>
          <View {...pan.panHandlers} collapsable={false} style={styles.handleTarget}>
            <View style={[styles.handle, { backgroundColor: c.muted }]} />
          </View>
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "Collapse history sheet" : "Expand history sheet"}
              accessibilityState={{ expanded }} onPress={toggleSheet} style={[styles.grow, styles.sheetTitle]}>
              <AppText role="heading" style={styles.grow}>{layerName}</AppText>
              <AppText role="label" style={{ color: c.ink }}>{expanded ? "Collapse" : "View all"}</AppText>
              <View style={expanded ? styles.chevronDown : styles.chevronUp}>
                <AppIcon name="chevron" size={14} color={c.muted} />
              </View>
            </Pressable>
            <Pressable style={styles.icon} accessibilityRole="button" accessibilityLabel="Close history sheet" onPress={() => {
              reopenSheet.current = sheet;
              setSheet("closed");
            }}><AppText role="heading">×</AppText></Pressable>
          </View>
          {layer === "activities" ? (
            !expanded ? activities[0] ? <View><AppText role="caption" secondary>{countLabel}</AppText>{row(activities[0])}</View> : (
              <AppText secondary>No activities in this period.</AppText>
            ) : <SectionList style={styles.grow} sections={sections} keyExtractor={activity => activity.id} renderItem={({ item }) => row(item)}
              renderSectionHeader={({ section }) => <AppText role="caption" secondary style={{ paddingTop: 10 }}>{section.title}</AppText>}
              stickySectionHeadersEnabled={false} ListEmptyComponent={<AppText secondary>No activities in this period.</AppText>} />
          ) : <ScrollView style={styles.grow} scrollEnabled={expanded}><SportingAtlasDetails
            state={state} atlas={races} account={raceLoad.account} current={raceLoad.current}
            offlineMode={raceLoad.offlineMode} user={raceLoad.user} onRetry={raceLoad.retryAtlas}
            group={group} onGroupChange={value => { setGroup(value); setRaceId(""); }}
            selectedId={raceId} onSelect={selectRace} /></ScrollView>}
        </View>
      )}
      {!chosen && sheet === "closed" && <Pressable accessibilityRole="button" accessibilityLabel={`Open history, ${countLabel}`}
        onPress={() => setSheet(reopenSheet.current)} style={[styles.open, { bottom: bottom + 8, backgroundColor: c.actionPrimary }]}>
        <AppText role="label" style={{ color: c.textOnAction }}>{countLabel}</AppText>
      </Pressable>}
      {chosen && <View style={[styles.detail, surface, { bottom: bottom + 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="View activity report" style={styles.grow} onPress={() => {
          stopReplay(); setReport(true);
        }}>
          <AppText role="row">{sportById(chosen.sport).name}</AppText>
          <AppText role="caption" secondary>{date.format(new Date(chosen.startedAt))}</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" style={[styles.replay, { backgroundColor: c.actionPrimary }]} onPress={() => {
          if (!chosenRoute || !AtlasMap || reducedMotion) { setReport(true); return; }
          if (replaying) { stopReplay(); return; }
          setTarget(atlasCameraFrame(chosenRoute.lines.flat(), detailViewport, earthZoom, EMPTY));
          setReplaying(true);
        }}>
          <AppText role="label" style={{ color: c.textOnAction }}>
            {replaying ? "Stop replay" : chosenRoute ? "Replay route" : "View activity"}
          </AppText>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Close activity details" style={styles.icon} onPress={() => {
          setSelected(null);
          stopReplay();
          if (previousCamera.current) setTarget({ ...previousCamera.current });
          previousCamera.current = null;
        }}><AppText role="heading">×</AppText></Pressable>
      </View>}
      {report && chosen && <ActivityDetailSheet activity={chosen} state={state} onClose={() => setReport(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: "hidden" },
  unavailable: { flex: 1, justifyContent: "center", alignItems: "center" },
  top: { position: "absolute", top: 10, left: 12, right: 12, gap: 6, zIndex: 3 },
  capsule: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 4 },
  controls: { flexDirection: "row", alignItems: "center" },
  date: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  dateOptions: { alignSelf: "center", borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, width: "65%" },
  dateOption: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dateLabel: { flexShrink: 1 },
  chevronDown: { transform: [{ rotate: "90deg" }] },
  chevronUp: { transform: [{ rotate: "-90deg" }] },
  icon: { minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" },
  disabled: { opacity: 0.35 },
  grow: { flex: 1, minWidth: 0 },
  mapOption: { alignSelf: "flex-end", borderRadius: 10, borderWidth: 1, minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  menu: { alignSelf: "flex-end", borderRadius: 12, borderWidth: 1, paddingHorizontal: 12 },
  menuRow: { minHeight: 44, justifyContent: "center" },
  sheet: { position: "absolute", left: 0, right: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, paddingHorizontal: 16, paddingBottom: 10, zIndex: 2 },
  sheetTitle: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5 },
  handleTarget: { minHeight: 26, alignItems: "center", justifyContent: "center" },
  handle: { width: 34, height: 4, borderRadius: 2 },
  activity: { minHeight: 48, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "center" },
  open: { position: "absolute", alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 18, borderRadius: 24 },
  replay: { minHeight: 44, borderRadius: 12, paddingHorizontal: 12, justifyContent: "center" },
  detail: { position: "absolute", left: 12, right: 12, paddingLeft: 12, paddingVertical: 5, borderRadius: 14, borderWidth: 1,
    flexDirection: "row", alignItems: "center", gap: 4 },
});
