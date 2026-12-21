import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal, PanResponder, Pressable, View } from "react-native";
import { Defs, LinearGradient, Line, Path, Circle, Stop } from "react-native-svg";
import {
  PROVIDERS,
  WORKOUT_SIZE_LABELS,
  accountTimeZone,
  activityBaseTrainingXp,
  activityComparisons,
  activityHeartRateZones,
  activityTrainingXp,
  cardElevationStyle,
  competeNow,
  countsOnTrack,
  distanceUnitLabel,
  formatClockTime,
  formatDistanceM,
  formatTrainingXp,
  isJournalActivity,
  isVerifiedActivity,
  sportById,
  workoutSizeSummary,
  type Activity,
  type CompeteState,
  type RouteReplaySample,
  type UnitSystem,
} from "@fitness-battle/shared";
import { createThemedStyles, useThemeColors, useThemedStyles } from "../theme";
import { ChartSvg, ChartText } from "../ui/chart-text";
import { AppText } from "../ui/section";
import { ActivityIcon } from "../ui/activity-icon";
import { WorkoutSizeIcon } from "../ui/workout-size-icon";
import { ActivityComparison } from "./activity-comparison";
import {
  ActivityScatterChart,
  ActivityTrajectoryChart,
  ActivityVolumeChart,
  useActivityContextAvailability,
} from "./activity-context";

type PerfMetricKey = "pace" | "heartRate" | "cadence";
type InsightKey = "trajectory" | "volume" | "scatter";

export function formatSpeedOrPace(
  speedMps: number | undefined,
  sport: Activity["sport"],
  units: UnitSystem,
): string | null {
  if (speedMps == null || !Number.isFinite(speedMps) || speedMps <= 0) return null;
  if (sport === "cycling") {
    const val = units === "us" ? speedMps * 2.23693629 : speedMps * 3.6;
    return `${val.toFixed(1)} ${units === "us" ? "mph" : "km/h"}`;
  }
  const distMeters = units === "us" ? 1609.344 : 1000;
  const secPerUnit = Math.round(distMeters / speedMps);
  if (!Number.isFinite(secPerUnit) || secPerUnit <= 0 || secPerUnit > 3600) return null;
  const mins = Math.floor(secPerUnit / 60);
  const secs = secPerUnit % 60;
  return `${mins}'${String(secs).padStart(2, "0")}"/${units === "us" ? "mi" : "km"}`;
}

function formatAvgPace(movingSec: number, distanceM: number, sport: Activity["sport"], units: UnitSystem): string | null {
  if (distanceM <= 0 || movingSec <= 0) return null;
  return formatSpeedOrPace(distanceM / movingSec, sport, units);
}

function formatElevation(elevationM: number, units: UnitSystem): string {
  return units === "us"
    ? `${Math.round(elevationM * 3.28084)} ft`
    : `${Math.round(elevationM)} m`;
}

function PerformanceChart({
  activity,
  samples,
  units,
  progress = 0,
  onSeek,
}: {
  activity: Activity;
  samples: readonly RouteReplaySample[];
  units: UnitSystem;
  progress?: number;
  onSeek?: (progress: number) => void;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);
  const gradId = useId();
  const paceMode = activity.sport !== "cycling";

  const metrics = useMemo(() => {
    const out: { key: PerfMetricKey; label: string }[] = [];
    const speedSamples = samples.filter((row) => typeof row.speedMps === "number" && row.speedMps > 0.1);
    const hrSamples = samples.filter((row) => typeof row.heartRate === "number" && row.heartRate > 0);
    const cadSamples = samples.filter((row) => typeof row.cadence === "number" && row.cadence > 0);
    if (hrSamples.length >= 2) out.push({ key: "heartRate", label: "Heart rate" });
    if (speedSamples.length >= 2) out.push({ key: "pace", label: paceMode ? "Pace" : "Speed" });
    if (cadSamples.length >= 2) out.push({ key: "cadence", label: "Cadence" });
    return out;
  }, [samples, paceMode]);

  const [selectedMetric, setSelectedMetric] = useState<PerfMetricKey>("heartRate");
  const activeKey = metrics.some((m) => m.key === selectedMetric)
    ? selectedMetric
    : metrics[0]?.key ?? null;

  const series = useMemo(() => {
    if (!activeKey) return null;
    const raw: { progress: number; elapsedSec: number; numeric: number; formatted: string }[] = [];
    for (const row of samples) {
      if (activeKey === "pace" && typeof row.speedMps === "number" && row.speedMps > 0.1) {
        const numeric = paceMode ? row.speedMps : (units === "us" ? row.speedMps * 2.23693629 : row.speedMps * 3.6);
        const formatted = formatSpeedOrPace(row.speedMps, activity.sport, units);
        if (formatted) raw.push({ progress: row.progress, elapsedSec: row.elapsedSec, numeric, formatted });
      } else if (activeKey === "heartRate" && typeof row.heartRate === "number" && row.heartRate > 0) {
        raw.push({
          progress: row.progress,
          elapsedSec: row.elapsedSec,
          numeric: row.heartRate,
          formatted: `${Math.round(row.heartRate)} bpm`,
        });
      } else if (activeKey === "cadence" && typeof row.cadence === "number" && row.cadence > 0) {
        raw.push({
          progress: row.progress,
          elapsedSec: row.elapsedSec,
          numeric: row.cadence,
          formatted: `${Math.round(row.cadence)} ${row.cadenceUnit ?? "spm"}`,
        });
      }
    }
    if (raw.length < 2) return null;
    // Downsample cleanly to keep SVG fast
    const step = Math.max(1, Math.ceil(raw.length / 80));
    const sampled = raw.filter((_, idx) => idx === 0 || idx === raw.length - 1 || idx % step === 0);
    const values = sampled.map((p) => p.numeric);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = Math.max(0.01, maxVal - minVal);
    const W = 320;
    const H = 168;
    const L = 8;
    const R = W - L;
    const T = 14;
    const B = 142;
    const endElapsed = Math.max(1, samples.at(-1)?.elapsedSec ?? 0);
    const points = sampled.map((pt) => {
      const x = L + pt.elapsedSec / endElapsed * (R - L);
      const y = B - ((pt.numeric - minVal) / span) * (B - T);
      return { ...pt, x, y };
    });
    const linePath = points.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(" ");
    const areaPath = `${linePath} L ${points.at(-1)!.x.toFixed(1)} ${B} L ${points[0]!.x.toFixed(1)} ${B} Z`;
    return {
      width: W,
      height: H,
      left: L,
      right: R,
      top: T,
      bottom: B,
      points,
      linePath,
      areaPath,
      endElapsed,
    };
  }, [activeKey, samples, paceMode, units, activity.sport]);

  const [inspectedTime, setInspectedTime] = useState<number | null>(null);
  const widthRef = useRef(1);
  const seekRef = useRef(onSeek);
  seekRef.current = onSeek;
  const pan = useMemo(() => {
    function seekAt(x: number) {
      if (!series) return;
      const chartX = x / widthRef.current * series.width;
      const nearest = series.points.reduce((best, point) =>
        Math.abs(point.x - chartX) < Math.abs(best.x - chartX) ? point : best,
      );
      setInspectedTime(nearest.elapsedSec);
      seekRef.current?.(nearest.progress);
    }
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        Math.abs(gesture.dx) > Math.max(4, Math.abs(gesture.dy)),
      onPanResponderTerminationRequest: (_event, gesture) => Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderGrant: event => seekAt(event.nativeEvent.locationX),
      onPanResponderMove: event => seekAt(event.nativeEvent.locationX),
    });
  }, [series]);

  if (!metrics.length || !series) return null;

  const distanceFromCursor = (point: (typeof series.points)[number]) =>
    onSeek ? Math.abs(point.progress - progress) : Math.abs(point.elapsedSec - (inspectedTime ?? 0));
  const activeSample = series.points.reduce((best, point) =>
    distanceFromCursor(point) < distanceFromCursor(best) ? point : best,
  );
  const showCursor = inspectedTime != null || (Boolean(onSeek) && progress > 0);

  return (
    <View style={s.reportSection}>
      {metrics.length > 1 ? (
        <View style={s.metricPills}>
          {metrics.map((m) => {
            const active = m.key === activeKey;
            return (
              <Pressable
                key={m.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedMetric(m.key)}
                style={s.metricTouchTarget}
              >
                <View style={[s.metricPill, active && s.metricPillActive]}>
                  <AppText role={active ? "label" : "caption"} style={{ color: active ? c.textOnAction : c.muted }}>{m.label}</AppText>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : <AppText role="heading">{metrics[0]!.label}</AppText>}

      <View
        {...pan.panHandlers}
        onLayout={(e) => {
          widthRef.current = Math.max(1, e.nativeEvent.layout.width);
        }}
      >
        <ChartSvg width="100%" height={series.height} viewBox={`0 0 ${series.width} ${series.height}`} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.chartSeries} stopOpacity={0.17} />
              <Stop offset="1" stopColor={c.chartSeries} stopOpacity={0.02} />
            </LinearGradient>
          </Defs>
          <Line x1={series.left} x2={series.right} y1={series.top} y2={series.top} stroke={c.line} strokeWidth={1} />
          <Line x1={series.left} x2={series.right} y1={(series.top + series.bottom) / 2} y2={(series.top + series.bottom) / 2} stroke={c.line} strokeDasharray="3 3" strokeWidth={1} />
          <Line x1={series.left} x2={series.right} y1={series.bottom} y2={series.bottom} stroke={c.line} strokeWidth={1} />
          <Path d={series.areaPath} fill={`url(#${gradId})`} />
          <Path d={series.linePath} fill="none" stroke={c.chartSeries} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
          {showCursor && <>
          <Line
            x1={activeSample.x}
            x2={activeSample.x}
            y1={series.top}
            y2={series.bottom}
            stroke={c.ink}
            strokeWidth={1.2}
            strokeOpacity={0.25}
          />
          <Circle cx={activeSample.x} cy={activeSample.y} r={3.5} fill={c.chartSeries} stroke={c.card} strokeWidth={1.5} />
          </>}
          <ChartText x={series.left} y={series.height - 6} fill={c.muted}>0:00</ChartText>
          <ChartText x={(series.left + series.right) / 2} y={series.height - 6} textAnchor="middle" fill={c.muted}>
            {formatClockTime(Math.round(series.endElapsed / 2))}
          </ChartText>
          <ChartText x={series.right} y={series.height - 6} textAnchor="end" fill={c.muted}>
            {formatClockTime(Math.round(series.endElapsed))}
          </ChartText>
        </ChartSvg>
      </View>
      {showCursor && <AppText role="caption" secondary style={s.chartReading}>
        {formatClockTime(Math.round(activeSample.elapsedSec))} · {activeSample.formatted}
      </AppText>}
    </View>
  );
}

/** Focused Report A shared across GPS Replay sheets, full pages, and inline non-GPS sheets. */
export function ActivityFocusedReport({
  activity,
  state,
  routeReplay,
  replayProgress,
  onSeekReplay,
  routePreview,
  onRemove,
}: {
  activity: Activity;
  state: CompeteState;
  routeReplay?: readonly RouteReplaySample[] | null;
  replayProgress?: number;
  onSeekReplay?: (progress: number) => void;
  routePreview?: ReactNode;
  onRemove?: (id: string) => void;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);

  const [confirming, setConfirming] = useState(false);
  const [expanded, setExpanded] = useState<InsightKey | null>(null);

  const displayTz = accountTimeZone(state);
  const sport = sportById(activity.sport);
  const workoutSize = workoutSizeSummary(activity, state.activities);
  const samples = routeReplay?.length ? routeReplay : activity.routeReplay;
  const hrZones = useMemo(() => activityHeartRateZones(activity, samples), [activity, samples]);
  const trainingXp = activityTrainingXp(activity, state.activities);
  const intensityXp = trainingXp - activityBaseTrainingXp(activity);
  const avgPace = sport.gps ? formatAvgPace(activity.movingSec, activity.distanceM, activity.sport, state.units) : null;
  const date = new Date(activity.startedAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: displayTz });
  const time = new Date(activity.startedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: displayTz });
  const { history, hasScatter } = useActivityContextAvailability(activity, state);
  const comparisons = activityComparisons(activity, state.activities, state.units, competeNow(state));

  const cadence = samples?.filter(sample => sample.cadence != null && sample.cadence > 0) ?? [];
  const cadenceUnit = cadence[0]?.cadenceUnit;
  const averageCadence = cadenceUnit && cadence.every(sample => sample.cadenceUnit === cadenceUnit)
    ? cadence.reduce((sum, sample) => sum + sample.cadence!, 0) / cadence.length
    : null;
  const stats: { label: string; value: string }[] = [
    { label: "Workout time", value: formatClockTime(activity.movingSec) },
    ...(activity.distanceM > 0
      ? [{ label: "Distance", value: `${formatDistanceM(activity.distanceM, state.units)} ${distanceUnitLabel(state.units)}` }]
      : []),
    ...(avgPace ? [{ label: activity.sport === "cycling" ? "Avg speed" : "Avg pace", value: avgPace }] : []),
    ...(activity.avgHr != null ? [{ label: "Avg heart rate", value: `${Math.round(activity.avgHr)} bpm` }] : []),
    ...(averageCadence != null ? [{ label: "Avg cadence", value: `${Math.round(averageCadence)} ${cadenceUnit}` }] : []),
    ...(activity.elevationGainM != null && activity.elevationGainM > 0
      ? [{ label: "Elevation gain", value: formatElevation(activity.elevationGainM, state.units) }]
      : []),
  ];

  const extraInsights: { key: InsightKey; title: string; summary: string }[] = [
    ...(history.length > 0
      ? [{
          key: "trajectory" as const,
          title: "Recent trajectory",
          summary: `${history.length} session trend`,
        }]
      : []),
    ...(history.length > 0
      ? [{
          key: "volume" as const,
          title: "Volume added",
          summary: `+${Math.round(activity.movingSec / 60)} min · 7d avg`,
        }]
      : []),
    ...(hasScatter
      ? [{
          key: "scatter" as const,
          title: sport.gps ? "Pace × heart rate" : "Duration × heart rate",
          summary: `${history.length} sessions`,
        }]
      : []),
  ];

  return (
    <View style={s.details}>
      <View style={s.headerStrip}>
          <View style={s.sportBadge}>
            <ActivityIcon activity={activity.sport} variant="badge" />
            <AppText role="heading" accessibilityRole="header">{sport.name}</AppText>
          </View>
          <AppText role="caption" secondary>
            {date} · {time}
            {isJournalActivity(activity)
              ? " · Training log only"
              : !countsOnTrack(activity, "open")
                ? " · Excluded from totals"
                : ""}
          </AppText>
      </View>

      {samples && samples.length >= 2 ? (
        <PerformanceChart
          activity={activity}
          samples={samples}
          units={state.units}
          progress={replayProgress}
          onSeek={onSeekReplay}
        />
      ) : null}

      {hrZones && <HrZonesHero zones={hrZones.ranges} coveredSec={hrZones.coveredSec} />}
      {!sport.gps && !hrZones && !routePreview && (
            <View style={s.workoutSizeHero}>
              <WorkoutSizeIcon bars={workoutSize.bars} size={64} />
              <View style={{ flex: 1, gap: 4 }}>
                <AppText role="caption" secondary>Session effort · {workoutSize.bars}/5</AppText>
                <AppText role="heading" accessibilityRole="header">{WORKOUT_SIZE_LABELS[workoutSize.tier]}</AppText>
                <AppText role="caption" secondary>
                  {!workoutSize.hasBaseline
                    ? "No recent workout baseline"
                    : workoutSize.ratio >= 1
                      ? `${workoutSize.ratio.toFixed(1)}× your usual session`
                      : `${Math.round(workoutSize.ratio * 100)}% of your usual session`}
                </AppText>
              </View>
            </View>
      )}

      {routePreview}
      <View style={s.bentoGrid}>
        {stats.map(stat => (
          <View key={stat.label} style={s.bentoCard}>
            <AppText role="caption" secondary>{stat.label}</AppText>
            <AppText role="metric" style={s.bentoValue}>{stat.value}</AppText>
          </View>
        ))}
      </View>

      {/* Training impact */}
      <View style={s.sectionCard}>
        <View style={s.perfHeader}>
          <AppText role="label">Training impact</AppText>
          <AppText role="value" style={{ color: c.podiumGold, fontVariant: ["tabular-nums"] }}>
            {`${formatTrainingXp(trainingXp)} XP`}
          </AppText>
        </View>
        <View style={s.impactRow}>
          <View style={s.impactItem}>
            <AppText role="caption" secondary>Intensity XP</AppText>
            <AppText role="label" style={{ fontVariant: ["tabular-nums"] }}>
              {intensityXp >= 0.05 ? `+${formatTrainingXp(intensityXp)} XP` : "Base effort"}
            </AppText>
          </View>
          <View style={s.impactItem}>
            <AppText role="caption" secondary>Volume added</AppText>
            <AppText role="label" style={{ fontVariant: ["tabular-nums"] }}>
              +{Math.round(activity.movingSec / 60)} min
            </AppText>
          </View>
        </View>
      </View>

      {comparisons.length > 0 ? (
        <View style={s.sectionCard}>
          <ActivityComparison activity={activity} state={state} />
        </View>
      ) : null}

      {extraInsights.length > 0 ? (
        <View style={s.insightsWrap}>
          <AppText role="label" secondary>Context charts</AppText>
          <View style={s.bentoGrid}>
            {extraInsights.map((tile) => {
                const isOpen = expanded === tile.key;
                return (
                  <Pressable
                    key={tile.key}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                    onPress={() => setExpanded((cur) => (cur === tile.key ? null : tile.key))}
                    style={({ pressed }) => [
                      s.bentoCard,
                      isOpen && s.bentoTileActive,
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <View style={s.tileTop}>
                      <AppText role="label" numberOfLines={1} style={{ flex: 1 }}>{tile.title}</AppText>
                      <AppText role="caption" secondary>{isOpen ? "−" : "+"}</AppText>
                    </View>
                    <AppText role="caption" secondary numberOfLines={1}>{tile.summary}</AppText>
                  </Pressable>
                );
              })}
          </View>

          {expanded ? (
            <View style={s.expandedPanel}>
              {expanded === "trajectory" ? <ActivityTrajectoryChart activity={activity} history={history} units={state.units} /> : null}
              {expanded === "volume" ? <ActivityVolumeChart activity={activity} history={history} /> : null}
              {expanded === "scatter" ? <ActivityScatterChart activity={activity} history={history} units={state.units} /> : null}
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={s.footer}>
        <AppText role="caption" secondary>
          {activity.source === "manual"
            ? "Manually logged"
            : activity.source === "history"
              ? "Imported history"
              : `From ${PROVIDERS.find((provider) => provider.id === activity.source)?.name ?? activity.source}`}{" "}
          · {isVerifiedActivity(activity) ? "GPS tracked" : "Recorded activity"}
        </AppText>
        {onRemove && !isJournalActivity(activity) ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Delete session" style={s.disclosure} onPress={() => setConfirming(true)}>
            <AppText role="caption" secondary style={{ color: c.statusError }}>Delete session</AppText>
          </Pressable>
        ) : null}
        {onRemove && !isJournalActivity(activity) ? (
          <Modal transparent animationType="fade" visible={confirming} onRequestClose={() => setConfirming(false)}>
            <Pressable style={s.modalBackdrop} onPress={() => setConfirming(false)}>
              <Pressable style={s.glassCard} onPress={(e) => e.stopPropagation()}>
                <View style={s.dialogContent}>
                  <AppText role="heading" accessibilityRole="header">Delete session?</AppText>
                  <AppText role="caption" secondary style={{ textAlign: "center" }}>
                    This session will be deleted from your activity and week totals.
                  </AppText>
                  <View style={s.dialogActions}>
                    <Pressable accessibilityRole="button" accessibilityLabel="Cancel" style={s.cancelBtn} onPress={() => setConfirming(false)}>
                      <AppText role="label">Cancel</AppText>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel="Delete session" style={s.deleteBtn} onPress={() => { setConfirming(false); onRemove(activity.id); }}>
                      <AppText role="label" style={{ color: c.textOnError }}>Delete</AppText>
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            </Pressable>
          </Modal>
        ) : null}
      </View>
    </View>
  );
}

const sThemes = createThemedStyles((themeColors) => {
  const c = themeColors;
  return {
    details: { gap: 16 },
    reportSection: { gap: 8 },
    chartReading: { textAlign: "right", fontVariant: ["tabular-nums"] },
    workoutSizeHero: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      padding: 16,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      ...cardElevationStyle(c),
    },
    headerStrip: { gap: 4 },
    sportBadge: { flexDirection: "row", alignItems: "center", gap: 12 },
    bentoGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    bentoCard: {
      flexBasis: "47%",
      flexGrow: 1,
      padding: 14,
      borderRadius: 16,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      gap: 4,
    },
    bentoValue: { fontVariant: ["tabular-nums"] },
    sectionCard: {
      padding: 14,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      gap: 10,
    },
    perfHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    metricPills: { alignSelf: "flex-start", flexDirection: "row", flexWrap: "wrap", gap: 4 },
    metricTouchTarget: { minHeight: 44, justifyContent: "center" },
    metricPill: { minHeight: 28, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: c.soft, justifyContent: "center" },
    metricPillActive: { backgroundColor: c.actionPrimary },
    impactRow: {
      flexDirection: "row",
      gap: 16,
    },
    impactItem: {
      flex: 1,
      gap: 3,
    },
    insightsWrap: { gap: 10 },
    bentoTileActive: {
      borderColor: c.tennis,
      backgroundColor: c.actionSoft,
    },
    tileTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
    expandedPanel: {
      padding: 14,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      ...cardElevationStyle(c),
    },
    footer: { gap: 8, borderTopWidth: 1, borderColor: c.line, paddingTop: 14 },
    disclosure: { minHeight: 40, justifyContent: "center", alignSelf: "flex-start", paddingVertical: 4 },
    modalBackdrop: { flex: 1, backgroundColor: c.overlay, justifyContent: "center", alignItems: "center", padding: 24 },
    glassCard: {
      width: "100%", maxWidth: 300, backgroundColor: `${c.card}f0`, borderRadius: 20,
      borderWidth: 1, borderColor: c.line, padding: 20,
      shadowColor: c.shadow, shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.2, shadowRadius: 24, elevation: 12,
    },
    dialogContent: { gap: 12, alignItems: "center" },
    dialogActions: { flexDirection: "row", gap: 10, marginTop: 6, width: "100%" },
    cancelBtn: { flex: 1, height: 38, justifyContent: "center", alignItems: "center", borderRadius: 12, backgroundColor: c.soft, borderWidth: 1, borderColor: c.line },
    deleteBtn: { flex: 1, height: 38, justifyContent: "center", alignItems: "center", borderRadius: 12, backgroundColor: c.statusError },
    zoneBody: { flexDirection: "row", alignItems: "center", gap: 16 },
    zoneRingWrap: { width: 104, height: 104, alignItems: "center", justifyContent: "center", flexShrink: 0 },
    zoneLegend: { flex: 1, minWidth: 0, gap: 7 },
    zoneRow: { gap: 3 },
    zoneRowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
    zoneTrack: { height: 5, borderRadius: 999, backgroundColor: c.soft, overflow: "hidden" },
    zoneFill: { height: 5, borderRadius: 999 },
  };
});

function HrZonesHero({
  zones,
  coveredSec,
}: {
  zones: NonNullable<ReturnType<typeof activityHeartRateZones>>["ranges"];
  coveredSec: number;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);
  const zoneColor: Record<string, string> = {
    "<120": "#4386ca",
    "120-140": "#32946a",
    "140-160": "#c89126",
    "160-180": "#d87534",
    "180-200": "#ce5159",
    "200+": "#8b60be",
  };
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <View style={s.sectionCard}>
      <AppText role="heading" accessibilityRole="header">Heart-rate zones</AppText>
      <View style={s.zoneBody}>
        <View style={s.zoneRingWrap}>
          <ChartSvg width={104} height={104} viewBox="0 0 104 104">
            <Circle cx={52} cy={52} r={radius} stroke={c.soft} strokeWidth={11} fill="none" />
            {zones.map((z) => {
              const frac = z.seconds / Math.max(1, coveredSec);
              const seg = Math.max(0, frac * circumference - 2);
              const dashArray = `${seg.toFixed(1)} ${circumference.toFixed(1)}`;
              const rotation = -90 + (offset / Math.max(1, coveredSec)) * 360;
              offset += z.seconds;
              return (
                <Circle
                  key={z.id}
                  cx={52}
                  cy={52}
                  r={radius}
                  stroke={zoneColor[z.id] ?? c.muted}
                  strokeWidth={11}
                  strokeDasharray={dashArray}
                  strokeLinecap="round"
                  fill="none"
                  transform={`rotate(${rotation.toFixed(1)} 52 52)`}
                />
              );
            })}
          </ChartSvg>
        </View>
        <View style={s.zoneLegend}>
          {zones.map((z) => (
            <View key={z.id} style={s.zoneRow}>
              <View style={s.zoneRowTop}>
                <AppText role="caption" numberOfLines={1}>{z.label}</AppText>
                <AppText role="caption" secondary style={{ fontVariant: ["tabular-nums"] }}>
                  {z.minutes}m · {z.pct}%
                </AppText>
              </View>
              <View style={s.zoneTrack}>
                <View style={[s.zoneFill, { width: `${z.pct}%`, backgroundColor: zoneColor[z.id] ?? c.muted }]} />
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
