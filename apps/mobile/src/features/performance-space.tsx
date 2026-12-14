import { createThemedStyles, useThemedStyles, useThemeColors } from "../theme";
import { ActivityDetailSheet } from "./activity-detail-sheet";
import { AppText, StatusBadge } from "../ui/section";
import { OpenLineChart } from "../ui/open-line-chart";
import { BenchmarkChart } from "../ui/benchmark-chart";
import { ChartSvg, ChartText } from "../ui/chart-text";
import { ChartScrubber } from "../ui/chart-scrubber";
import { ChoicePicker } from "../ui/choice-picker";
import { useScoreTrackLens } from "../lib/score-track-lens";
import { useAuth } from "../lib/auth";
import { useId, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { ClipPath, Defs, G, Line, Path, Rect, Circle } from "react-native-svg";
import {
  accountTimeZone,
  competeNow,
  defaultTrainingSports,
  earliestDataDate,
  effortScoreComparison,
  effortScoreLine,
  formatClockTime,
  formatRecordValue,
  isIncreasingRecord,
  personalRecordChart,
  personalRecordHistory,
  recordAttemptValue,
  recordSpecsForSport,
  SPORT_IDS,
  trainingBuckets,
  trainingComparison,
  type Activity,
  type ChartDatum,
  type CompeteState,
  type EffortHistoryRange,
  type RecordAttempt,
  type ScoreTrack,
  type SportId,
  type EffortScoreSportFilter,
  type TrainingRange,
} from "@fitness-battle/shared";
import {
  EFFORT_RANGE_CHOICES,
  SCORE_TRACK_CHOICES,
  TRAINING_SPORT_CHOICES,
  VOLUME_RANGE_CHOICES,
  type TrainingSportChoice,
} from "./progress-filters";

export function PerformanceSpace({
  state,
}: {
  state: CompeteState;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);
  const { user } = useAuth();
  const [defaultTrack] = useScoreTrackLens();

  const [effortRange, setEffortRange] = useState<EffortHistoryRange>("fourWeeks");
  const [volumeRange, setVolumeRange] = useState<TrainingRange>("week");
  const [effortSport, setEffortSport] = useState<EffortScoreSportFilter>("all");
  const [volumeSport, setVolumeSport] = useState<TrainingSportChoice>("all");

  const prClipId = useId();
  const [selectedPrSport, setSelectedPrSport] = useState<SportId | "">("");
  const [selectedPrSpecId, setSelectedPrSpecId] = useState<string>("");
  const [inspectedPRAttempt, setInspectedPRAttempt] = useState<RecordAttempt | null>(null);
  const [scrubbedPRPoint, setScrubbedPRPoint] = useState<ChartDatum | undefined>();
  const [inspectedActivity, setInspectedActivity] = useState<Activity | null>(null);
  const [inspectedEffort, setInspectedEffort] = useState<ChartDatum | undefined>();
  const [inspectedVolume, setInspectedVolume] = useState<{ label: string; value: string } | undefined>();

  const now = useMemo(() => competeNow(state), [state]);
  const displayTz = accountTimeZone(state);
  const scope = `${user?.id}:${state.primary}`;
  const [lens, setLens] = useState<{ scope: string; track: ScoreTrack } | null>(null);
  const track = lens?.scope === scope ? lens.track : defaultTrack;

  // Chart models
  const effortChart = useMemo(
    () => effortScoreLine(state, track, effortRange, now, user?.createdAt, effortSport),
    [state, track, effortRange, now, user?.createdAt, effortSport],
  );

  const sportsFilter = useMemo<SportId[]>(() => {
    if (volumeSport === "all") return defaultTrainingSports();
    return [volumeSport];
  }, [volumeSport]);

  const volumeBuckets = useMemo(
    () => trainingBuckets(state.activities, sportsFilter, volumeRange, now, now, "open", displayTz),
    [state.activities, sportsFilter, volumeRange, now, displayTz],
  );
  const volumeVisibleFrom = useMemo(
    () => earliestDataDate(state, now, user?.createdAt),
    [state, now, user?.createdAt],
  );

  const scoreComparison = useMemo(
    () => effortScoreComparison(state, track, effortRange, now, effortSport),
    [state, track, effortRange, now, effortSport],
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

  const prChartData = useMemo(() => {
    return personalRecordChart(activeDistanceRows, now, 320, 160, state.units);
  }, [activeDistanceRows, now, state.units]);

  const formatActivityDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: displayTz,
    });
  };

  const prScrubPoints = useMemo<ChartDatum[]>(() => {
    if (!prChartData) return [];
    return prChartData.points.map((p) => ({
      id: p.activityId,
      x: p.x,
      y: p.y,
      label: formatActivityDate(p.startedAt),
      value: formatRecordValue(recordAttemptValue(p), p.distanceId, state.units),
    }));
  }, [prChartData, displayTz, state.units]);

  const activePRPoint = scrubbedPRPoint
    ?? (inspectedPRAttempt ? prScrubPoints.find((p) => p.id === inspectedPRAttempt.activityId) : undefined);

  const prSummary = useMemo(() => {
    if (!activeDistanceRows.length || !activeDistance) return null;
    const initial = activeDistanceRows[0]!;
    const latest = activeDistanceRows.at(-1)!;
    const initialVal = recordAttemptValue(initial);
    const latestVal = recordAttemptValue(latest);
    const increasing = isIncreasingRecord(activeDistance.distanceId);
    const delta = increasing ? latestVal - initialVal : initialVal - latestVal;
    const pct = initialVal > 0 ? (delta / initialVal) * 100 : 0;
    return {
      initial,
      latest,
      initialVal,
      latestVal,
      increasing,
      delta,
      pct,
    };
  }, [activeDistanceRows, activeDistance]);

  const insightText = volumeComparison.percent == null
    ? null
    : volumeComparison.label;

  const effortScoreTitle =
    effortSport === "all"
      ? track === "verified"
        ? "Peak GPS effort score"
        : "Peak effort score"
      : track === "verified"
        ? "GPS effort score"
        : "Effort score";

  const resetPrInspection = () => {
    setInspectedPRAttempt(null);
    setScrubbedPRPoint(undefined);
  };

  return (
    <View style={s.container}>
      {/* 1. Effort Score Hero Chart */}
      <View style={s.chartCard}>
        <View style={s.chartHeaderRow}>
          <View style={{ flex: 1, gap: 2, minWidth: 115 }}>
            <AppText role="caption" secondary>
              {effortScoreTitle}
            </AppText>
            <View style={s.valueRow}>
              <AppText role="hero" style={{ fontVariant: ["tabular-nums"] }}>
                {inspectedEffort?.value ?? effortChart.value}
              </AppText>
              {scoreComparison && !inspectedEffort && (
                <View style={s.trendPill}>
                  <AppText role="label" style={{ color: c.tennis }}>
                    {scoreComparison.pct > 0 ? "↑ " : scoreComparison.pct < 0 ? "↓ " : ""}
                    {scoreComparison.pct > 0 ? "+" : ""}
                    {scoreComparison.pct.toFixed(0)}%
                  </AppText>
                </View>
              )}
            </View>

          </View>
          <View style={s.compactControls}>
            <ChoicePicker
              compact
              systemMenu
              label="Effort sport"
              value={effortSport}
              options={TRAINING_SPORT_CHOICES}
              onChange={(next) => {
                setEffortSport(next);
                setInspectedEffort(undefined);
              }}
            />
            <ChoicePicker
              compact
              systemMenu
              label="Effort track"
              value={track}
              options={SCORE_TRACK_CHOICES}
              onChange={(nextTrack) => setLens({ scope, track: nextTrack })}
            />
            <ChoicePicker
              compact
              systemMenu
              label="Effort time range"
              value={effortRange}
              options={EFFORT_RANGE_CHOICES}
              onChange={(next) => {
                setEffortRange(next);
                setInspectedEffort(undefined);
              }}
            />
          </View>
        </View>

        <View style={s.chartBody}>
          <OpenLineChart
            showAxes={true}
            live
            uniformAspect
            key={`${scope}:${track}:${effortSport}`}
            chart={effortChart}
            label={`${track === "verified" ? "GPS Tracked" : "Open"} effort score history`}
            unit="Effort score"
            range={effortRange}
            onRangeChange={setEffortRange}
            hideSummary={true}
            hideRangeToggle={true}
            onSelectionChange={setInspectedEffort}
          />
        </View>
      </View>

      {/* 2. Training Volume Benchmark Chart */}
      <View style={s.chartCard}>
        <View style={s.chartHeaderRow}>
          <View style={{ flex: 1, gap: 2, minWidth: 115 }}>
            <AppText role="caption" secondary>Training Volume</AppText>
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
          <View style={s.compactControls}>
            <ChoicePicker
              compact
              systemMenu
              label="Volume sport"
              value={volumeSport}
              options={TRAINING_SPORT_CHOICES}
              onChange={(next) => {
                setVolumeSport(next);
                setInspectedVolume(undefined);
              }}
            />
            <ChoicePicker
              compact
              systemMenu
              label="Volume time range"
              value={volumeRange}
              options={VOLUME_RANGE_CHOICES}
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
        </View>
      </View>

      {/* 3. PR Progression Section */}
        <View style={{ gap: 12 }}>
          <View style={s.sectionHeaderRow}>
            <AppText role="heading">PR Progression</AppText>
          </View>

          <View style={s.prCard}>
          {prSports.length > 0 ? (
            <View style={s.prPickerRow}>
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
              {prSpecChoices.length > 0 ? (
                <ChoicePicker
                  compact
                  systemMenu
                  label="PR type"
                  value={resolvedPrSpecId}
                  options={prSpecChoices.map((spec) => ({
                    value: spec.id,
                    label: spec.label,
                  }))}
                  onChange={(next) => {
                    setSelectedPrSpecId(next);
                    resetPrInspection();
                  }}
                />
              ) : null}
            </View>
          ) : null}

          {/* PR Headline & Progression Summary */}
          {prSummary ? (
            <View style={{ gap: 12 }}>
              <View style={s.prHeadlineRow}>
                <View style={{ gap: 2 }}>
                  <AppText role="caption" secondary>{activePRPoint ? "Selected PR" : "Current PR"}</AppText>
                  <AppText role="hero" style={{ fontVariant: ["tabular-nums"] }}>
                    {activePRPoint?.value ?? formatRecordValue(prSummary.latestVal, prSummary.latest.distanceId, state.units)}
                  </AppText>
                </View>

                {prSummary.delta > 0 && (
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <AppText role="caption" secondary>Improvement</AppText>
                    <View style={s.gainPill}>
                      <AppText role="label" style={{ color: c.tennis }}>
                        {prSummary.increasing ? "+" : "-"}
                        {formatRecordValue(prSummary.delta, prSummary.latest.distanceId, state.units)} ({prSummary.increasing ? "+" : "-"}
                        {prSummary.pct.toFixed(1)}%)
                      </AppText>
                    </View>
                    <AppText role="caption" secondary>
                      from {formatRecordValue(prSummary.initialVal, prSummary.initial.distanceId, state.units)}
                    </AppText>
                  </View>
                )}
              </View>

              {/* Interactive PR Progression Chart */}
              {prChartData && (
                <View style={{ marginVertical: 8 }}>
                  <ChartScrubber
                    points={prScrubPoints}
                    width={prChartData.width}
                    height={prChartData.height}
                    plotTop={prChartData.top}
                    plotBottom={prChartData.bottom}
                    dotColor={c.tennis}
                    dotBorderColor={c.card}
                    label={
                      prChartData.increasing
                        ? "Personal record progression, higher value is further"
                        : "Personal record progression"
                    }
                    selectedPointId={inspectedPRAttempt?.activityId}
                    hideSummary
                    onSelectionChange={setScrubbedPRPoint}
                    onSelect={(id) => {
                      setInspectedPRAttempt(
                        activeDistanceRows.find((r) => r.activityId === id) ?? null,
                      );
                    }}
                  >
                  <ChartSvg
                    width="100%"
                    height={160}
                    viewBox={`0 0 ${prChartData.width} ${prChartData.height}`}
                    preserveAspectRatio="none"
                  >
                    {activePRPoint && (
                      <Defs>
                        <ClipPath id={`${prClipId}-left`}><Rect x={0} y={0} width={activePRPoint.x} height={prChartData.height} /></ClipPath>
                        <ClipPath id={`${prClipId}-right`}><Rect x={activePRPoint.x} y={0} width={Math.max(0, prChartData.width - activePRPoint.x)} height={prChartData.height} /></ClipPath>
                      </Defs>
                    )}
                    {/* X and Y axes lines */}
                    <Line
                      x1={prChartData.left}
                      x2={prChartData.left}
                      y1={prChartData.top}
                      y2={prChartData.bottom}
                      stroke={c.line}
                      strokeWidth={1}
                    />
                    <Line
                      x1={prChartData.left}
                      x2={prChartData.right}
                      y1={prChartData.bottom}
                      y2={prChartData.bottom}
                      stroke={c.line}
                      strokeWidth={1}
                    />

                    {/* Horizontal grid lines & Y-axis labels */}
                    {prChartData.ticks.map((t, idx) => (
                      <G key={`ytick-${t.seconds}-${idx}`}>
                        <Line
                          x1={prChartData.left}
                          x2={prChartData.right}
                          y1={t.y}
                          y2={t.y}
                          stroke={c.line}
                          strokeWidth={0.5}
                          strokeDasharray="3 3"
                        />
                        <ChartText
                          x={prChartData.left - 6}
                          y={t.y + 4}
                          textAnchor="end"
                          fill={c.muted}
                        >
                          {t.label}
                        </ChartText>
                      </G>
                    ))}

                    {/* X-axis labels */}
                    {prChartData.xTicks.map((xt, idx) => (
                      <ChartText
                        key={`xtick-${xt.label}-${idx}`}
                        x={xt.x}
                        y={prChartData.bottom + 16}
                        textAnchor={prChartData.xTicks.length === 1 ? "middle" : idx === 0 ? "start" : "end"}
                        fill={c.muted}
                      >
                        {xt.label}
                      </ChartText>
                    ))}


                    {/* Linear path with right-side dimming when selected */}
                    {prChartData.path ? (
                      activePRPoint ? (
                        <>
                          <G clipPath={`url(#${prClipId}-left)`}>
                            <Path
                              d={prChartData.path}
                              fill="none"
                              stroke={c.tennis}
                              strokeWidth={2.5}
                              strokeLinecap="round"
                            />
                          </G>
                          <G clipPath={`url(#${prClipId}-right)`} opacity={0.3}>
                            <Path
                              d={prChartData.path}
                              fill="none"
                              stroke={c.tennis}
                              strokeWidth={2.5}
                              strokeLinecap="round"
                            />
                          </G>
                        </>
                      ) : (
                        <Path
                          d={prChartData.path}
                          fill="none"
                          stroke={c.tennis}
                          strokeWidth={2.5}
                          strokeLinecap="round"
                        />
                      )
                    ) : null}
                    {/* PR milestone dots visible by default; points to the right dim while scrubbing */}
                    {prChartData.points.map((pt) => (
                      <Circle
                        key={pt.activityId}
                        cx={pt.x}
                        cy={pt.y}
                        r={4}
                        fill={c.tennis}
                        stroke={c.card}
                        strokeWidth={1.5}
                        opacity={activePRPoint && pt.x > activePRPoint.x ? 0.3 : 1}
                      />
                    ))}
                  </ChartSvg>
                  </ChartScrubber>
                </View>
              )}

              {/* Inspected PR Detail Card */}
              {inspectedPRAttempt && (
                <View style={s.inspectedPRBox}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <AppText role="label">
                      PR on {formatActivityDate(inspectedPRAttempt.startedAt)}
                    </AppText>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <AppText role="value" style={{ fontVariant: ["tabular-nums"] }}>
                        {formatRecordValue(recordAttemptValue(inspectedPRAttempt), inspectedPRAttempt.distanceId, state.units)}
                      </AppText>
                      <StatusBadge tone={inspectedPRAttempt.verified ? "success" : "neutral"}>
                        {inspectedPRAttempt.verified ? "GPS recorded" : "Manual"}
                      </StatusBadge>
                    </View>
                  </View>
                  {state.activities.some((a) => a.id === inspectedPRAttempt.activityId) ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View workout session"
                    onPress={() => {
                      const found = state.activities.find(
                        (a) => a.id === inspectedPRAttempt.activityId,
                      );
                      if (found) setInspectedActivity(found);
                    }}
                    style={s.inspectActionBtn}
                  >
                    <AppText role="label" style={{ color: c.card }}>
                      View activity
                    </AppText>
                  </Pressable>
                  ) : null}
                </View>
              )}
            </View>
          ) : (
            <View style={{ marginVertical: 8, justifyContent: "center" }}>
              <ChartSvg width="100%" height={160} viewBox="0 0 320 160" preserveAspectRatio="none">
                <Path d="M 54 16 V 126 H 306" fill="none" stroke={c.line} />
              </ChartSvg>
              <AppText role="caption" secondary style={{ position: "absolute", left: 60, right: 16, textAlign: "center" }}>
                Your personal bests will appear here.
              </AppText>
            </View>
          )}
        </View>
      </View>

      {insightText ? (
      <View style={s.insightCard}>
        <View style={s.insightIcon}>
          <AppText role="value" style={{ color: c.tennis }}>✦</AppText>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <AppText role="label">Training Insight</AppText>
          <AppText role="body" secondary>
            {insightText}
          </AppText>
        </View>
      </View>
      ) : null}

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
    chartCard: {
      padding: 16,
      borderRadius: 20,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      gap: 16,
    },
    prCard: {
      padding: 16,
      borderRadius: 20,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      gap: 12,
    },
    chartHeaderRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 12,
    },
    compactControls: {
      gap: 6,
      alignItems: "flex-end",
      alignSelf: "flex-start",
      flexShrink: 0,
    },
    prPickerRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      paddingBottom: 4,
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
      marginTop: 4,
    },
    sectionHeaderRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    prHeadlineRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      paddingVertical: 4,
    },
    gainPill: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 10,
      backgroundColor: c.actionTint,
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
    },
    inspectActionBtn: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: c.ink,
    },
    insightCard: {
      padding: 16,
      borderRadius: 20,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
      flexDirection: "row",
      gap: 12,
      alignItems: "flex-start",
    },
    insightIcon: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: c.actionTint,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 2,
    },
  };
});
