import { createThemedStyles, useThemedStyles, useThemeColors } from "../theme";
import { FocusSegments } from "../ui/focus";
import { ActivityDetailSheet } from "./activity-detail-sheet";
import { AppText, StatusBadge } from "../ui/section";
import { OpenLineChart } from "../ui/open-line-chart";
import { ChartSvg, ChartText } from "../ui/chart-text";
import { ChartScrubber } from "../ui/chart-scrubber";
import { useScoreTrackLens } from "../lib/score-track-lens";
import { useAuth } from "../lib/auth";
import { useId, useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { ClipPath, Defs, G, Line, LinearGradient, Path, Polygon, Rect, Circle, Stop } from "react-native-svg";
import {
  accountTimeZone,
  athleteProfileSummary,
  competeNow,
  effortScoreComparison,
  effortScoreLine,
  formatClockTime,
  formatRecordValue,
  isIncreasingRecord,
  personalRecordChart,
  personalRecordHistory,
  recordAttemptValue,
  recordChipLabel,
  recordSpecsForSport,
  SPORTS,
  type Activity,
  type ChartDatum,
  type CompeteState,
  type EffortHistoryRange,
  type RecordAttempt,
  type ScoreTrack,
  type SportId,
} from "@fitness-battle/shared";

const EFFORT_RANGES: readonly { value: EffortHistoryRange; label: string }[] = [
  { value: "fourWeeks", label: "1M" },
  { value: "twelveWeeks", label: "3M" },
  { value: "twentyFourWeeks", label: "6M" },
  { value: "year", label: "1Y" },
];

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
}: {
  state: CompeteState;
  onOpenJourney?: () => void;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);
  const { user } = useAuth();
  const [defaultTrack] = useScoreTrackLens();

  const [effortRange, setEffortRange] = useState<EffortHistoryRange>("fourWeeks");

  const prClipId = useId();
  const prGradId = useId();
  const radarGradId = useId();
  // Selected PR sport, distance, and inspected PR attempt
  const [selectedPRSport, setSelectedPRSport] = useState<SportId>("running");
  const [selectedPRKey, setSelectedPRKey] = useState<string>("running:5k");
  const [inspectedPRAttempt, setInspectedPRAttempt] = useState<RecordAttempt | null>(null);
  const [scrubbedPRPoint, setScrubbedPRPoint] = useState<ChartDatum | undefined>();
  const [inspectedActivity, setInspectedActivity] = useState<Activity | null>(null);
  const [inspectedEffort, setInspectedEffort] = useState<ChartDatum | undefined>();

  const now = useMemo(() => competeNow(state), [state]);
  const displayTz = accountTimeZone(state);
  const scope = `${user?.id}:${state.primary}`;
  const [lens, setLens] = useState<{ scope: string; track: ScoreTrack } | null>(null);
  const track = lens?.scope === scope ? lens.track : defaultTrack;

  // Chart & Profile models
  const effortChart = useMemo(
    () => effortScoreLine(state, track, effortRange, now, user?.createdAt),
    [state, track, effortRange, now, user?.createdAt],
  );

  const profileSummary = useMemo(
    () => athleteProfileSummary(state, now, displayTz),
    [state, now, displayTz],
  );

  const scoreComparison = useMemo(
    () => effortScoreComparison(state, track, effortRange, now),
    [state, track, effortRange, now],
  );

  // PR Records & Distances
  const allRecords = useMemo(
    () => personalRecordHistory(state, now),
    [state, now],
  );

  const availableDistances = useMemo(() => {
    return SPORTS.flatMap((sportSpec) =>
      recordSpecsForSport(sportSpec.id)
        .filter((d) =>
          allRecords.some(
            (r) => r.sport === sportSpec.id && r.distanceId === d.id,
          ),
        )
        .map((d) => ({
          key: `${sportSpec.id}:${d.id}`,
          label: d.label,
          sport: sportSpec.id,
          distanceId: d.id,
        })),
    );
  }, [allRecords]);

  const availableSportsForPR = useMemo(() => {
    const sportSet = new Set(availableDistances.map((d) => d.sport));
    return SPORTS.filter((sportSpec) => sportSet.has(sportSpec.id));
  }, [availableDistances]);

  const activePRSport = useMemo(() => {
    if (availableSportsForPR.some((s) => s.id === selectedPRSport)) return selectedPRSport;
    return availableSportsForPR[0]?.id ?? null;
  }, [availableSportsForPR, selectedPRSport]);

  const sportDistances = useMemo(() => {
    if (!activePRSport) return [];
    return availableDistances.filter((d) => d.sport === activePRSport);
  }, [availableDistances, activePRSport]);

  const activeDistance = useMemo(() => {
    if (sportDistances.length === 0) return null;
    return (
      sportDistances.find((d) => d.key === selectedPRKey) ??
      sportDistances[0] ??
      null
    );
  }, [sportDistances, selectedPRKey]);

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

  const targetPRId = activePRPoint?.id ?? prSummary?.latest.activityId;

  const radarCx = 140;
  const radarCy = 104;
  const radarMaxR = 72;
  const currentRadarScores = profileSummary.axes.map((a) => a.score);
  const priorRadarScores = profileSummary.axes.map((a) => a.priorScore);

  return (
    <View style={s.container}>
      {/* 1. Effort Score Hero Chart */}
      <View style={s.chartCard}>
        <View style={s.chartHeaderRow}>
          <View style={{ flex: 1, gap: 2, minWidth: 115 }}>
            <AppText role="caption" secondary>
              {track === "verified" ? "GPS Effort Score" : "Open Effort Score"}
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
            <FocusSegments
              compact
              label="Effort track"
              value={track}
              options={[
                { value: "open", label: "Open" },
                { value: "verified", label: "GPS" },
              ]}
              onChange={(nextTrack) => setLens({ scope, track: nextTrack })}
            />
            <FocusSegments
              compact
              label="Effort time range"
              value={effortRange}
              options={EFFORT_RANGES}
              onChange={(next) => { setEffortRange(next); setInspectedEffort(undefined); }}
            />
          </View>
        </View>

        <View style={s.chartBody}>
          <OpenLineChart
            showAxes={true}
            live
            uniformAspect
            key={`${scope}:${track}`}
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

      {/* 2. Athlete Profile Pentagon */}
      <View style={s.chartCard}>
        <View style={s.sectionHeaderRow}>
          <AppText role="heading">Athlete Profile</AppText>
          <AppText role="caption" secondary>28d rolling</AppText>
        </View>

        <View style={s.radarWrap}>
          <ChartSvg width="100%" height={206} viewBox="0 0 280 206">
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
              { top: 54, right: 0, width: 72, alignItems: "flex-start" as const },
              { bottom: 8, right: 6, width: 76, alignItems: "flex-start" as const },
              { bottom: 8, left: 6, width: 76, alignItems: "flex-end" as const },
              { top: 54, left: 0, width: 72, alignItems: "flex-end" as const },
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

      {/* 3. 2-Column Bento: Consistency + Effort Rhythm */}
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

        <View style={s.bentoCard}>
          <View style={{ gap: 2 }}>
            <AppText role="label">Effort Rhythm</AppText>
            <AppText role="caption" secondary>Daily XP (14d)</AppText>
          </View>
          <View style={s.rhythmRows}>
            {[0, 1].map((rowIdx) => (
              <View key={rowIdx} style={s.rhythmWeekRow}>
                {profileSummary.effortRhythmBars.slice(rowIdx * 7, rowIdx * 7 + 7).map((bar) => (
                  <View key={bar.dayKey} style={[s.rhythmSlot, { backgroundColor: c.soft }]}>
                    {bar.fraction > 0 ? (
                      <View
                        style={{
                          width: "100%",
                          height: `${Math.round(bar.fraction * 100)}%`,
                          borderRadius: 6,
                          backgroundColor: c.tennis,
                        }}
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* 4. PR Progression Section */}
        <View style={{ gap: 12 }}>
          <View style={s.sectionHeaderRow}>
            <AppText role="heading">PR Progression</AppText>
          </View>

          <View style={s.prCard}>
          {/* Single-Sport PR Filter + Distance Segmented Tabs */}
          {availableSportsForPR.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingBottom: 10 }}
            >
              {availableSportsForPR.map((sportSpec) => {
                const active = sportSpec.id === activePRSport;
                return (
                  <Pressable
                    key={sportSpec.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      setSelectedPRSport(sportSpec.id);
                      const first = availableDistances.find((d) => d.sport === sportSpec.id);
                      if (first) setSelectedPRKey(first.key);
                      setInspectedPRAttempt(null);
                      setScrubbedPRPoint(undefined);
                    }}
                    style={[s.chip, active && s.chipActive]}
                  >
                    <AppText role="label" style={{ color: active ? c.card : c.ink }}>
                      {sportSpec.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {sportDistances.length > 1 ? (
            <View style={{ paddingBottom: 12 }}>
              <FocusSegments
                label="Personal record benchmark"
                value={activeDistance?.key ?? sportDistances[0]!.key}
                options={sportDistances.map((d) => ({ value: d.key, label: d.label }))}
                onChange={(key) => {
                  setSelectedPRKey(key);
                  setInspectedPRAttempt(null);
                  setScrubbedPRPoint(undefined);
                }}
              />
            </View>
          ) : activeDistance ? (
            <View style={{ paddingBottom: 8 }}>
              <AppText role="caption" secondary>{activeDistance.label}</AppText>
            </View>
          ) : null}

          {/* PR Headline & Progression Summary */}
          {prSummary ? (
            <View style={{ gap: 12 }}>
              <View style={s.prHeadlineRow}>
                <View style={{ gap: 2, flex: 1 }}>
                  <AppText role="caption" secondary>{activePRPoint ? "Selected PR" : "Current PR"}</AppText>
                  <AppText role="hero" style={{ fontVariant: ["tabular-nums"] }}>
                    {activePRPoint?.value ?? formatRecordValue(prSummary.latestVal, prSummary.latest.distanceId, state.units)}
                  </AppText>
                  {prSummary.delta > 0 ? (
                    <AppText role="caption" style={{ color: c.tennis, fontWeight: "600" }}>
                      {`${prSummary.increasing ? "+" : ""}${formatRecordValue(prSummary.delta, prSummary.latest.distanceId, state.units)} ${prSummary.increasing ? "better" : "faster"} than first record`}
                    </AppText>
                  ) : null}
                </View>

                {prSummary.delta > 0 && (
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <AppText role="caption" secondary>
                      {!prSummary.increasing ? "↓ faster" : "↑ further"}
                    </AppText>
                    <View style={s.gainPill}>
                      <AppText role="label" style={{ color: c.tennis }}>
                        {prSummary.increasing ? "+" : "-"}
                        {prSummary.pct.toFixed(1)}%
                      </AppText>
                    </View>
                  </View>
                )}
              </View>

              {/* Interactive PR Progression Chart */}
              {prChartData && (
                <View style={{ marginVertical: 4 }}>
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
                        : "Personal record progression, lower time is faster"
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
                    height={164}
                    viewBox={`0 0 ${prChartData.width} ${prChartData.height}`}
                    preserveAspectRatio="none"
                  >
                    <Defs>
                      <LinearGradient id={prGradId} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={c.tennis} stopOpacity={0.26} />
                        <Stop offset="1" stopColor={c.tennis} stopOpacity={0.01} />
                      </LinearGradient>
                      {activePRPoint && (
                        <>
                          <ClipPath id={`${prClipId}-left`}><Rect x={0} y={0} width={activePRPoint.x} height={prChartData.height} /></ClipPath>
                          <ClipPath id={`${prClipId}-right`}><Rect x={activePRPoint.x} y={0} width={Math.max(0, prChartData.width - activePRPoint.x)} height={prChartData.height} /></ClipPath>
                        </>
                      )}
                    </Defs>

                    <Line
                      x1={prChartData.left}
                      x2={prChartData.right}
                      y1={prChartData.bottom}
                      y2={prChartData.bottom}
                      stroke={c.line}
                      strokeWidth={1}
                    />

                    {/* Horizontal grid lines & Right-aligned Y-axis labels */}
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
                          x={prChartData.right + 8}
                          y={t.y + 4}
                          textAnchor="start"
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

                    {/* Area fade gradient under smooth curve */}
                    {prChartData.areaPath ? (
                      <Path d={prChartData.areaPath} fill={`url(#${prGradId})`} />
                    ) : null}

                    {/* Smooth monotone path with right-side dimming when selected */}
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
                    {/* Hollow dots for past records; solid filled dot on latest/selected */}
                    {prChartData.points.map((pt, idx) => {
                      const isLatest = idx === prChartData.points.length - 1;
                      const isSelected = activePRPoint ? pt.activityId === activePRPoint.id : isLatest;
                      const dimmed = Boolean(activePRPoint && pt.x > activePRPoint.x);
                      return (
                        <Circle
                          key={pt.activityId}
                          cx={pt.x}
                          cy={pt.y}
                          r={isSelected ? 5 : 4}
                          fill={isSelected ? c.tennis : c.card}
                          stroke={isSelected ? c.card : c.tennis}
                          strokeWidth={2}
                          opacity={dimmed ? 0.35 : 1}
                        />
                      );
                    })}
                  </ChartSvg>
                  </ChartScrubber>
                </View>
              )}

              {/* Recent records list highlights PR on chart; inline button opens activity */}
              <View style={{ gap: 6, marginTop: 4 }}>
                <AppText role="caption" secondary>Recent records</AppText>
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
                        setInspectedPRAttempt(attempt);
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
                            setInspectedPRAttempt(attempt);
                            setInspectedActivity(found);
                          }}
                          style={({ pressed }) => [
                            s.inlineViewBtn,
                            isHighlighted && { backgroundColor: c.actionPrimary, borderColor: c.actionPrimary },
                            pressed && { opacity: 0.78 },
                          ]}
                        >
                          <AppText
                            role="caption"
                            style={{
                              fontWeight: "600",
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
    radarWrap: {
      position: "relative",
      width: "100%",
      height: 206,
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
    rhythmRows: {
      gap: 8,
    },
    rhythmWeekRow: {
      flexDirection: "row",
      gap: 6,
      height: 36,
    },
    rhythmSlot: {
      flex: 1,
      height: "100%",
      borderRadius: 6,
      overflow: "hidden",
      justifyContent: "flex-end",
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
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.line,
    },
    chipActive: {
      backgroundColor: c.ink,
      borderColor: c.ink,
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
