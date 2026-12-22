import { cardElevationStyle, createThemedStyles, useAppTheme, useThemedStyles, useThemeColors } from "../theme";
import { ChoicePicker } from "../ui/choice-picker";
import { BenchmarkChart } from "../ui/benchmark-chart";
import { RecordChart } from "./record-chart";
import { ActivityDetailSheet } from "./activity-detail-sheet";
import { AppText, StatusBadge } from "../ui/section";
import { OpenLineChart } from "../ui/open-line-chart";
import { ChartSvg } from "../ui/chart-text";
import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { mobileEnv } from "../lib/env";
import { useScoreTrackLens } from "../lib/score-track-lens";
import { EffortHistoryRangeToggle, TrainingVolumeRangeToggle } from "./chart-range-toggle";
import { useFocusStyles } from "../ui/focus";
import { useAuth } from "../lib/auth";
import { useId, useMemo, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Defs, Line, LinearGradient, Path, Polygon, Circle, Stop } from "react-native-svg";
import {
  accountTimeZone,
  activityAtlasHeat,
  activityAtlasRoutes,
  ATLAS_HEAT_COLORS,
  atlasHeatRanks,
  buildMapboxStaticHeatmapUrl,
  weeklyPeriodBounds,
  formatHealthNumber,
  recordedHealthSeries,
  athleteProfileSummary,
  competeNow,
  competitionTrack,
  effortScoreComparison,
  effortScoreLine,
  formatRecordValue,
  isIncreasingRecord,
  personalRecordHistory,
  personalRecordStepImprovementPct,
  recordAttemptValue,
  recordSpecsForSport,
  SPORT_IDS,
  defaultTrainingSports,
  earliestDataDate,
  trainingBuckets,
  trainingComparison,
  trainingSportChoicesWithData,
  type EffortScoreSportFilter,
  type TrainingRange,
  type Activity,
  type ChartDatum,
  type CompeteState,
  type EffortHistoryRange,
  type SportId,
} from "@fitness-battle/shared";

import {
  TRAINING_SPORT_CHOICES,
  type TrainingSportChoice,
} from "./progress-filters";

function radarPoint(cx: number, cy: number, radius: number, index: number) {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / 5;
  return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
}

function radarPolygonPoints(cx: number, cy: number, maxR: number, scores: readonly number[]) {
  return scores
    .map((score, i) => {
      const r = maxR * (Math.max(0.04, Math.min(100, score)) / 100);
      const pt = radarPoint(cx, cy, r, i);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(" ");
}

export function PerformanceSpace({
  state,
  onOpenJourney,
  onOpenHealthLab,
  signedOut = false,
}: {
  state: CompeteState;
  onOpenJourney?: () => void;
  onOpenHealthLab?: () => void;
  signedOut?: boolean;
}) {
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const hud = useMapHud();
  const { height: windowHeight } = useWindowDimensions();
  const s = useThemedStyles(sThemes);
  const f = useFocusStyles();
  const { user } = useAuth();
  const [defaultTrack] = useScoreTrackLens();

  const [effortRange, setEffortRange] = useState<EffortHistoryRange>("fourWeeks");

  const radarGradId = useId();
  const [effortSport, setEffortSport] = useState<EffortScoreSportFilter>("all");
  const [showVolumeDetails, setShowVolumeDetails] = useState(false);
  const [volumeRange, setVolumeRange] = useState<TrainingRange>("week");
  const [volumeSport, setVolumeSport] = useState<TrainingSportChoice>("all");
  const [inspectedVolume, setInspectedVolume] = useState<{ label: string; value: string }>();
  const [selectedPrSport, setSelectedPrSport] = useState<SportId | "">("");
  const [selectedPrSpecId, setSelectedPrSpecId] = useState("");
  const [selectedRecordId, setSelectedRecordId] = useState<string>();
  const [scrubbedPRPoint, setScrubbedPRPoint] = useState<ChartDatum | undefined>();
  const [inspectedActivity, setInspectedActivity] = useState<Activity | null>(null);
  const [inspectedEffort, setInspectedEffort] = useState<ChartDatum | undefined>();

  const now = useMemo(() => competeNow(state), [state]);
  const displayTz = accountTimeZone(state);
  const scope = `${user?.id}:${state.primary}`;

  const effortSportChoices = useMemo(
    () => trainingSportChoicesWithData(state.activities),
    [state.activities],
  );
  const resolvedEffortSport = useMemo((): EffortScoreSportFilter => {
    if (!effortSportChoices.length) return "all";
    if (effortSport !== "all" && effortSportChoices.some((choice) => choice.value === effortSport)) return effortSport;
    if (effortSportChoices.some((choice) => choice.value === "all")) return "all";
    return effortSportChoices[0]!.value;
  }, [effortSport, effortSportChoices]);
  const resolvedVolumeSport = useMemo((): TrainingSportChoice => {
    if (!effortSportChoices.length) return "all";
    if (volumeSport !== "all" && effortSportChoices.some((choice) => choice.value === volumeSport)) return volumeSport;
    if (effortSportChoices.some((choice) => choice.value === "all")) return "all";
    return effortSportChoices[0]!.value;
  }, [effortSportChoices, volumeSport]);
  const track = useMemo(
    () => (resolvedEffortSport === "all" ? defaultTrack : competitionTrack(resolvedEffortSport)),
    [defaultTrack, resolvedEffortSport],
  );

  // Chart & Profile models
  const effortChart = useMemo(
    () => effortScoreLine(state, track, effortRange, now, user?.createdAt, resolvedEffortSport),
    [state, track, effortRange, now, user?.createdAt, resolvedEffortSport],
  );

  const trainingHours = effortChart.volume.reduce((total, bucket) => total + bucket.hours, 0);
  const inspectedBucket = inspectedEffort
    ? effortChart.volume.find(
        (bucket) =>
          inspectedEffort.x >= bucket.x && inspectedEffort.x < bucket.x + bucket.width,
      )
    : undefined;
  const displayedEffortValue = inspectedEffort?.value ?? effortChart.value;
  const displayedVolumeHours = (inspectedBucket?.hours ?? trainingHours).toFixed(1);

  const profileSummary = useMemo(
    () => athleteProfileSummary(state, now, displayTz),
    [state, now, displayTz],
  );

  const scoreComparison = useMemo(
    () => effortScoreComparison(state, track, effortRange, now, resolvedEffortSport),
    [state, track, effortRange, now, resolvedEffortSport],
  );

  const sportsFilter = useMemo<SportId[]>(() => {
    if (resolvedVolumeSport === "all") return defaultTrainingSports();
    return [resolvedVolumeSport];
  }, [resolvedVolumeSport]);

  const volumeBuckets = useMemo(
    () => showVolumeDetails ? trainingBuckets(state.activities, sportsFilter, volumeRange, now, now, "open", displayTz) : [],
    [state.activities, sportsFilter, volumeRange, now, displayTz, showVolumeDetails],
  );
  const volumeVisibleFrom = useMemo(
    () => earliestDataDate(state, now, user?.createdAt),
    [state, now, user?.createdAt],
  );

  const volumeComparison = useMemo(
    () => trainingComparison(state.activities, sportsFilter, volumeRange, now, now, displayTz),
    [state.activities, sportsFilter, volumeRange, now, displayTz],
  );

  // PR Records & Distances
  const allRecords = useMemo(
    () => personalRecordHistory(state, now),
    [state, now],
  );

  const prSports = useMemo(() => {
    const withRecords = new Set(allRecords.map((r) => r.sport));
    return SPORT_IDS.filter((id) => withRecords.has(id));
  }, [allRecords]);

  const resolvedPrSport = useMemo(() => {
    if (!prSports.length) return "";
    if (selectedPrSport && prSports.includes(selectedPrSport)) return selectedPrSport;
    return prSports[0]!;
  }, [prSports, selectedPrSport]);

  const prSpecChoices = useMemo(() => {
    if (!resolvedPrSport) return [];
    return recordSpecsForSport(resolvedPrSport).filter((spec) =>
      allRecords.some(
        (r) => r.sport === resolvedPrSport && r.distanceId === spec.id,
      ),
    );
  }, [allRecords, resolvedPrSport]);

  const resolvedPrSpecId = useMemo(() => {
    if (!prSpecChoices.length) return "";
    if (selectedPrSpecId && prSpecChoices.some((s) => s.id === selectedPrSpecId)) {
      return selectedPrSpecId;
    }
    return prSpecChoices[0]!.id;
  }, [prSpecChoices, selectedPrSpecId]);

  const activeDistance = useMemo(() => {
    if (!resolvedPrSport || !resolvedPrSpecId) return null;
    const spec = prSpecChoices.find((s) => s.id === resolvedPrSpecId);
    if (!spec) return null;
    return {
      sport: resolvedPrSport,
      distanceId: resolvedPrSpecId,
      label: spec.label,
    };
  }, [resolvedPrSport, resolvedPrSpecId, prSpecChoices]);

  const activeDistanceRows = useMemo(() => {
    if (!activeDistance) return [];
    return allRecords.filter(
      (r) =>
        r.sport === activeDistance.sport &&
        r.distanceId === activeDistance.distanceId,
    );
  }, [allRecords, activeDistance]);

  const formatActivityDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: displayTz,
    });
  };

  const activePRPoint = scrubbedPRPoint;
  const selectedRecord = activeDistanceRows.find(record => record.activityId === selectedRecordId);
  const resetPrInspection = () => { setSelectedRecordId(undefined); setScrubbedPRPoint(undefined); };

  const latestPrRecord = activeDistanceRows.at(-1);
  const displayPrActivityId =
    activePRPoint?.id ?? selectedRecord?.activityId ?? latestPrRecord?.activityId;
  const displayPrRecord = displayPrActivityId
    ? activeDistanceRows.find((row) => row.activityId === displayPrActivityId)
    : latestPrRecord;
  const displayPrPct = useMemo(() => {
    if (!displayPrActivityId) return null;
    return personalRecordStepImprovementPct(activeDistanceRows, displayPrActivityId);
  }, [activeDistanceRows, displayPrActivityId]);
  const prIncreasing = activeDistance ? isIncreasingRecord(activeDistance.distanceId) : true;
  const targetPRId = displayPrActivityId;

  const radarCx = 140;
  const radarCy = 104;
  const [heatmapError, setHeatmapError] = useState(false);
  const journeyHeatmapUrl = useMemo(() => {
    const token = mobileEnv.mapboxAccessToken;
    if (!token) return "";
    const allRoutes = activityAtlasRoutes(state.activities, now);
    if (!allRoutes.length) return "";
    const week = weeklyPeriodBounds(now, displayTz);
    const startMs = week.startsAt.getTime();
    const endMs = week.endsAt.getTime();
    let scoped = allRoutes.filter((r) => {
      const at = Date.parse(r.activity.startedAt);
      return at >= startMs && at < endMs;
    });
    if (!scoped.length) {
      const latestPrior = allRoutes.find((r) => Date.parse(r.activity.startedAt) < startMs) ?? allRoutes[0]!;
      const priorWeek = weeklyPeriodBounds(new Date(latestPrior.activity.startedAt), displayTz);
      const pStart = priorWeek.startsAt.getTime();
      const pEnd = priorWeek.endsAt.getTime();
      scoped = allRoutes.filter((r) => {
        const at = Date.parse(r.activity.startedAt);
        return at >= pStart && at < pEnd;
      });
    }
    const { overview } = activityAtlasHeat(scoped);
    const ranks = atlasHeatRanks(overview);
    const styledRoutes = overview.flatMap((entry) => {
      const intensity = ranks.get(entry.visits) ?? 0;
      const color = intensity >= 0.75 ? ATLAS_HEAT_COLORS.high
        : intensity >= 0.35 ? ATLAS_HEAT_COLORS.medium
        : ATLAS_HEAT_COLORS.low;
      return entry.lines.map((coordinates) => ({ coordinates, color }));
    });
    return buildMapboxStaticHeatmapUrl({
      routes: styledRoutes,
      width: 600,
      height: 680,
      mapStyle: mode === "dark" ? "mapbox/dark-v11" : "mapbox/outdoors-v12",
      padding: 56,
      retina: true,
      mapboxToken: token,
    });
  }, [state.activities, now, displayTz, mode]);
  const journeyCardHeight = Math.round(Math.min(460, Math.max(320, windowHeight * 0.48)));
  const latestHrv = useMemo(() => signedOut ? null :
    recordedHealthSeries(state, "hrv", 7, now, user?.createdAt).findLast(row => row.value != null)?.value,
  [state, now, user?.createdAt, signedOut]);

  const radarMaxR = 72;
  const currentRadarScores = profileSummary.axes.map((a) => a.score);
  const priorRadarScores = profileSummary.axes.map((a) => a.priorScore);

  return (
    <View style={s.container}>
      {onOpenJourney && (
        <Pressable accessibilityRole="button" onPress={onOpenJourney}
          style={({ pressed }) => [
            s.journeyHero,
            { height: journeyCardHeight, backgroundColor: c.soft },
            pressed && { opacity: 0.9 },
          ]}>
          {journeyHeatmapUrl && !heatmapError ? (
            <Image
              source={{ uri: journeyHeatmapUrl }}
              resizeMode="cover"
              style={StyleSheet.absoluteFill}
              onError={() => setHeatmapError(true)}
            />
          ) : null}
          <View style={[s.journeyOverlay, hud.chrome]}>
            <MapHudBackdrop radius={18} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText role="heading" style={{ color: hud.ink }}>Explore recent activities</AppText>
              <AppText role="caption" style={{ color: hud.muted }}>See where you&apos;ve been and competed</AppText>
            </View>
            <AppText accessibilityElementsHidden role="heading" style={{ color: hud.ink }}>›</AppText>
          </View>
        </Pressable>
      )}
      {/* 1. Effort Score Hero Chart */}
      <View style={s.chartCard}>
        <View style={s.sectionHeaderRow}>
          <AppText role="heading" style={{ flex: 1, flexShrink: 1 }}>Training story</AppText>
          {effortSportChoices.length > 0 ? (
            <View style={s.inlinePickerEnd}>
              <ChoicePicker
                compact
                systemMenu
                label="Effort sport"
                value={resolvedEffortSport}
                options={effortSportChoices}
                onChange={(next) => {
                  setEffortSport(next);
                  setInspectedEffort(undefined);
                }}
              />
            </View>
          ) : null}
        </View>
        <EffortHistoryRangeToggle
          value={effortRange}
          onChange={(next) => {
            setEffortRange(next);
            setInspectedEffort(undefined);
          }}
        />
        <View style={s.chartHeaderRow}>
          <View style={{ flex: 1, gap: 2, minWidth: 115 }}>
            <AppText role="caption" secondary>Effort score</AppText>
            <View style={s.valueRow}>
              <AppText role="hero" style={{ fontVariant: ["tabular-nums"] }}>{displayedEffortValue}</AppText>
              {scoreComparison && !inspectedEffort ? <View style={s.trendPill}>
                <AppText role="label" style={{ color: c.tennis }}>
                  {scoreComparison.pct > 0 ? "+" : ""}{scoreComparison.pct.toFixed(0)}%
                </AppText>
              </View> : null}
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Training volume details"
            accessibilityState={{ expanded: showVolumeDetails }} onPress={() => setShowVolumeDetails(current => !current)}
            style={[s.volumeReading, { borderLeftColor: c.line }]}>
            <AppText role="caption" secondary>Training volume</AppText>
            <View style={s.valueRow}>
              <AppText role="hero" style={{ fontVariant: ["tabular-nums"] }}>{displayedVolumeHours} h</AppText>
            </View>
          </Pressable>
        </View>

        <View style={s.chartBody}>
          <OpenLineChart
            showAxes={true}
            openHero
            uniformAspect
            volume={effortChart.volume}
            key={`${scope}:${track}:${resolvedEffortSport}`}
            chart={effortChart}
            label="Effort score history"
            unit="Effort score"
            range={effortRange}
            onRangeChange={setEffortRange}
            hideSummary={true}
            hideRangeToggle={true}
            onSelectionChange={setInspectedEffort}
          />
          <View style={s.chartLegend}>
            <View style={s.legendItem}><View style={[s.legendMark, { backgroundColor: c.tennis }]} /><AppText role="caption" secondary>Effort score</AppText></View>
            <View style={s.legendItem}><View style={[s.legendMark, { height: 8, backgroundColor: c.muted, opacity: 0.45 }]} /><AppText role="caption" secondary>Training hours</AppText></View>
            {effortChart.trendLine ? <AppText role="caption" secondary>– – Trend</AppText> : null}
          </View>
        </View>
      </View>

      {showVolumeDetails && <View style={s.chartCard}>
        <View style={s.chartHeaderRow}>
          <View style={{ flex: 1, gap: 2, minWidth: 115 }}>
            <AppText role="caption" secondary>Training volume</AppText>
            <View style={s.valueRow}>
              <AppText role="hero" style={{ fontVariant: ["tabular-nums"] }}>
                {inspectedVolume?.value ?? (volumeBuckets.reduce((sum, b) => sum + b.movingSec, 0) / 3600).toFixed(1)}
              </AppText>
              <AppText role="value" secondary style={{ alignSelf: "flex-end", marginBottom: 4 }}>
                hrs
              </AppText>
            </View>
            <AppText role="caption" secondary>
              {volumeRange === "week" ? "this week" : volumeRange === "month" ? "this month" : "this year"}
            </AppText>
          </View>
          <View style={{ gap: 8 }}>
            {effortSportChoices.length > 0 ? (
              <View style={s.inlinePicker}>
                <ChoicePicker
                  compact
                  systemMenu
                  label="Volume sport"
                  value={resolvedVolumeSport}
                  options={effortSportChoices}
                  onChange={(next) => {
                    setVolumeSport(next);
                    setInspectedVolume(undefined);
                  }}
                />
              </View>
            ) : null}
            <TrainingVolumeRangeToggle
              value={volumeRange}
              onChange={(next) => {
                setVolumeRange(next);
                setInspectedVolume(undefined);
              }}
            />
          </View>
        </View>

        <View style={s.chartBody}>
          <BenchmarkChart
            key={sportsFilter.join(",")}
            buckets={volumeBuckets}
            now={now}
            displayTimeZone={displayTz}
            visibleFrom={volumeVisibleFrom ?? now}
            dateLabel={volumeRange}
            hideSummary={true}
            onSelectionChange={setInspectedVolume}
          />
          {volumeComparison.percent != null && <AppText role="caption" secondary>{volumeComparison.label}</AppText>}
        </View>
      </View>}

      {/* 2. Athlete Profile Pentagon */}
      <View style={s.chartCard}>
        <View style={s.sectionHeaderRow}>
          <AppText role="heading">Athlete Profile</AppText>
          <AppText role="caption" secondary>28d rolling</AppText>
        </View>

        <View style={s.radarWrap}>
          <ChartSvg width="100%" height={225} viewBox="0 -19 280 225">
            <Defs>
              <LinearGradient id={radarGradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={c.tennis} stopOpacity={0.34} />
                <Stop offset="100%" stopColor={c.tennis} stopOpacity={0.12} />
              </LinearGradient>
            </Defs>
            {[0.25, 0.5, 0.75, 1].map((scale) => (
              <Polygon
                key={scale}
                points={Array.from({ length: 5 }, (_, idx) => {
                  const pt = radarPoint(radarCx, radarCy, radarMaxR * scale, idx);
                  return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                }).join(" ")}
                fill="none"
                stroke={c.line}
                strokeWidth={1}
              />
            ))}
            {[0, 1, 2, 3, 4].map((idx) => {
              const outer = radarPoint(radarCx, radarCy, radarMaxR, idx);
              return (
                <Line
                  key={idx}
                  x1={radarCx}
                  y1={radarCy}
                  x2={outer.x}
                  y2={outer.y}
                  stroke={c.line}
                  strokeWidth={1}
                />
              );
            })}
            {profileSummary.hasPriorData ? (
              <Polygon
                points={radarPolygonPoints(radarCx, radarCy, radarMaxR, priorRadarScores)}
                fill="none"
                stroke={c.muted}
                strokeOpacity={0.45}
                strokeWidth={1.5}
                strokeDasharray="3 3"
              />
            ) : null}
            <Polygon
              points={radarPolygonPoints(radarCx, radarCy, radarMaxR, currentRadarScores)}
              fill={`url(#${radarGradId})`}
              stroke={c.tennis}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {currentRadarScores.map((score, idx) => {
              const r = radarMaxR * (Math.max(0.04, Math.min(100, score)) / 100);
              const pt = radarPoint(radarCx, radarCy, r, idx);
              return (
                <Circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={3.5}
                  fill={c.tennis}
                  stroke={c.card}
                  strokeWidth={1.5}
                />
              );
            })}
          </ChartSvg>

          {/* Vertex labels + tabular scores */}
          {profileSummary.axes.map((axis, idx) => {
            const labelPos = [
              { top: 0, left: "50%", marginLeft: -48, width: 96, alignItems: "center" as const },
              { top: 73, right: 0, width: 72, alignItems: "flex-start" as const },
              { bottom: 8, right: 6, width: 76, alignItems: "flex-start" as const },
              { bottom: 8, left: 6, width: 76, alignItems: "flex-end" as const },
              { top: 73, left: 0, width: 72, alignItems: "flex-end" as const },
            ][idx]!;
            return (
              <View key={axis.id} pointerEvents="none" style={[s.radarLabelBox, labelPos]}>
                <AppText role="caption" secondary numberOfLines={1}>{axis.label}</AppText>
                <AppText role="value" style={{ fontVariant: ["tabular-nums"] }}>{axis.score}</AppText>
              </View>
            );
          })}
        </View>
      </View>

      {/* 3. Consistency and Health Lab */}
      <View style={s.bentoRow}>
        <Pressable
          accessibilityRole={onOpenJourney ? "button" : undefined}
          accessibilityLabel={`Consistency: ${profileSummary.activeDays28} active days`}
          disabled={!onOpenJourney}
          onPress={onOpenJourney}
          style={({ pressed }) => [s.bentoCard, pressed && onOpenJourney ? { opacity: 0.85 } : null]}
        >
          <View style={{ gap: 2 }}>
            <AppText role="label">Consistency</AppText>
            <AppText role="caption" secondary>
              {profileSummary.activeDays28} {profileSummary.activeDays28 === 1 ? "active day" : "active days"}
            </AppText>
          </View>
          <View style={s.consistencyGrid}>
            {[0, 1, 2, 3].map((row) => (
              <View key={row} style={s.consistencyWeekRow}>
                {profileSummary.consistencyCells.slice(row * 7, row * 7 + 7).map((cell) => (
                  <View
                    key={cell.dayKey}
                    style={[
                      s.consistencyTile,
                      {
                        backgroundColor: cell.active ? c.tennis : c.soft,
                        opacity: cell.future ? 0.25 : cell.active ? 0.45 + cell.intensity * 0.55 : 0.75,
                      },
                    ]}
                  />
                ))}
              </View>
            ))}
          </View>
        </Pressable>

        {onOpenHealthLab && (
          <Pressable accessibilityRole="button" onPress={onOpenHealthLab}
            style={({ pressed }) => [s.bentoCard, pressed && { opacity: 0.85 }]}>
            <View style={s.sectionHeaderRow}>
              <AppText role="label">Health Lab</AppText>
              <AppText accessibilityElementsHidden role="label">›</AppText>
            </View>
            {latestHrv != null && <AppText role="heading">{formatHealthNumber(latestHrv)} ms</AppText>}
            <AppText role="caption" secondary>{latestHrv != null ? "Latest HRV" : "HRV, resting heart rate, and sleep"}</AppText>
          </Pressable>
        )}
      </View>

      {/* 4. Personal Bests */}
          <View style={s.prCard}>
          <View style={s.sectionHeaderRow}>
            <AppText role="heading" style={{ flex: 1, flexShrink: 1 }}>Personal Bests</AppText>
            {prSports.length > 0 ? (
              <View style={s.inlinePickerEnd}>
                <ChoicePicker
                  compact
                  systemMenu
                  label="PR sport"
                  value={resolvedPrSport}
                  options={prSports.map((id) => ({
                    value: id,
                    label: TRAINING_SPORT_CHOICES.find((o) => o.value === id)?.label ?? id,
                  }))}
                  onChange={(next) => {
                    setSelectedPrSport(next);
                    setSelectedPrSpecId("");
                    resetPrInspection();
                  }}
                />
              </View>
            ) : null}
          </View>
          {prSpecChoices.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              accessibilityRole="tablist"
              accessibilityLabel="PR distance"
              contentContainerStyle={s.prDistanceCarousel}
            >
              {prSpecChoices.map((spec) => {
                const selected = resolvedPrSpecId === spec.id;
                return (
                  <Pressable
                    key={spec.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    accessibilityLabel={spec.label}
                    onPress={() => {
                      setSelectedPrSpecId(spec.id);
                      resetPrInspection();
                    }}
                    style={[f.chip, selected ? f.chipActive : null]}
                  >
                    <AppText role="label">{spec.label}</AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {/* PR Headline & Progression Summary */}
          {displayPrRecord ? (
            <View style={{ gap: 12 }}>
              <View style={s.valueRow}>
                <AppText role="hero" style={{ fontVariant: ["tabular-nums"] }}>
                  {activePRPoint?.value
                    ?? formatRecordValue(
                      recordAttemptValue(displayPrRecord),
                      displayPrRecord.distanceId,
                      state.units,
                    )}
                </AppText>
                {displayPrPct != null ? (
                  <View style={s.prTrendPill}>
                    <AppText role="label" style={{ color: c.tennis }}>
                      {prIncreasing ? "+" : "-"}
                      {displayPrPct.toFixed(0)}%
                    </AppText>
                  </View>
                ) : null}
              </View>

              <RecordChart key={`${resolvedPrSport}:${resolvedPrSpecId}`} rows={activeDistanceRows}
                selected={selectedRecord?.activityId} now={now} units={state.units} displayTimeZone={displayTz}
                onSelect={setSelectedRecordId} onSelectionChange={setScrubbedPRPoint} />

              <View style={{ gap: 6, marginTop: 4 }}>
                {[...activeDistanceRows].reverse().slice(0, 5).map((attempt) => {
                  const found = state.activities.find((a) => a.id === attempt.activityId);
                  const isHighlighted = targetPRId === attempt.activityId;
                  return (
                    <Pressable
                      key={`${attempt.activityId}:${attempt.startedAt}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isHighlighted }}
                      onPress={() => {
                        setScrubbedPRPoint(undefined);
                        setSelectedRecordId(attempt.activityId);
                      }}
                      style={({ pressed }) => [
                        s.inspectedPRBox,
                        { marginTop: 0 },
                        isHighlighted && { borderColor: c.tennis, backgroundColor: c.actionTint },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText role="label" style={{ fontVariant: ["tabular-nums"] }}>
                          {formatRecordValue(recordAttemptValue(attempt), attempt.distanceId, state.units)}
                        </AppText>
                        <AppText role="caption" secondary>
                          {formatActivityDate(attempt.startedAt)}
                        </AppText>
                      </View>
                      {found ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`View activity from ${formatActivityDate(attempt.startedAt)}`}
                          hitSlop={6}
                          onPress={(event) => {
                            event?.stopPropagation?.();
                            setScrubbedPRPoint(undefined);
                            setSelectedRecordId(attempt.activityId);
                            setInspectedActivity(found);
                          }}
                          style={({ pressed }) => [
                            s.inlineViewBtn,
                            isHighlighted && { backgroundColor: c.actionPrimary, borderColor: c.actionPrimary },
                            pressed && { opacity: 0.78 },
                          ]}
                        >
                          <AppText
                            role="label"
                            style={{
                              color: isHighlighted ? c.textOnAction : c.ink,
                            }}
                          >
                            View activity
                          </AppText>
                        </Pressable>
                      ) : (
                        <StatusBadge tone="neutral">
                          {attempt.verified ? "GPS" : "Manual"}
                        </StatusBadge>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : (
            <View style={{ marginVertical: 8, justifyContent: "center" }}>
              <ChartSvg width="100%" height={160} viewBox="0 0 320 160" preserveAspectRatio="none">
                <Path d="M 14 16 V 126 H 266" fill="none" stroke={c.line} />
              </ChartSvg>
              <AppText role="caption" secondary style={{ position: "absolute", left: 16, right: 56, textAlign: "center" }}>
                Your personal bests will appear here.
              </AppText>
            </View>
          )}
        </View>
      <ActivityDetailSheet
        activity={inspectedActivity}
        units={state.units}
        onClose={() => setInspectedActivity(null)}
      />
    </View>
  );
}

const sThemes = createThemedStyles((themeColors) => {
  const c = themeColors;
  return {
    container: {
      gap: 20,
    },
    journeyHero: {
      borderRadius: 24,
      overflow: "hidden",
      borderWidth: 1,
      borderColor: c.line,
      justifyContent: "flex-end",
      ...cardElevationStyle(c),
    },
    journeyOverlay: {
      margin: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 18,
      borderWidth: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      overflow: "hidden",
    },
    chartCard: {
      padding: 16,
      borderRadius: 20,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      gap: 16,
      ...cardElevationStyle(c),
    },
    prCard: {
      padding: 16,
      borderRadius: 20,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      gap: 12,
      ...cardElevationStyle(c),
    },
    chartHeaderRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 12,
    },
    volumeReading: { minWidth: 104, borderLeftWidth: 1, paddingLeft: 14, gap: 5 },
    chartLegend: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
    legendMark: { height: 2, width: 13, borderRadius: 2 },
    radarWrap: {
      position: "relative",
      width: "100%",
      height: 225,
      alignItems: "center",
      justifyContent: "center",
    },
    radarLabelBox: {
      position: "absolute",
      gap: 1,
    },
    bentoRow: {
      flexDirection: "row",
      gap: 12,
    },
    bentoCard: {
      flex: 1,
      minWidth: 0,
      padding: 14,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      gap: 12,
      ...cardElevationStyle(c),
    },
    consistencyGrid: {
      gap: 5,
    },
    consistencyWeekRow: {
      flexDirection: "row",
      gap: 5,
    },
    consistencyTile: {
      flex: 1,
      aspectRatio: 1,
      borderRadius: 5,
    },
    valueRow: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: 8,
      marginVertical: 4,
    },
    trendPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 99,
      backgroundColor: c.actionTint,
      alignSelf: "center",
    },
    chartBody: {
      gap: 6,
    },
    sectionHeaderRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    inlinePicker: { alignSelf: "flex-start", maxWidth: "100%", flexShrink: 1 },
    inlinePickerEnd: { alignSelf: "flex-end", maxWidth: "58%", flexShrink: 1 },
    prDistanceCarousel: { flexDirection: "row", gap: 7, alignItems: "center" },
    prTrendPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 99,
      backgroundColor: c.actionTint,
      alignSelf: "center",
    },
    inspectedPRBox: {
      marginTop: 8,
      padding: 12,
      borderRadius: 14,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    inlineViewBtn: {
      minHeight: 32,
      paddingHorizontal: 11,
      borderRadius: 999,
      backgroundColor: c.soft,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
  };
});
