import { useEffect, useState } from "react";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { ActivityIndicator, Pressable, View } from "react-native";
import {
  raceClock,
  racePercentLabel,
  type StandingsDistribution,
  type StandingsSource,
} from "@fitness-battle/shared";
import { createThemedStyles, useThemeColors, useThemedStyles } from "../theme";
import { AppText } from "./section";

const SOURCE_LABELS: Record<StandingsSource, string> = {
  all: "All data",
  overtaek: "Overtaek",
  published: "Published races",
};

export function StandingsDistributionChart({
  title,
  source,
  distribution,
  loading = false,
  unavailable = false,
  onRetry,
}: {
  title: string;
  source: StandingsSource;
  distribution: StandingsDistribution | null;
  loading?: boolean;
  unavailable?: boolean;
  onRetry?: () => void;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    setSelected(null);
  }, [title, source, distribution?.total]);

  const activeBin =
    selected != null && distribution
      ? distribution.bins.find((b) => b.bucket === selected) ?? null
      : null;

  return (
    <View style={s.card}>
      <View style={s.header}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText role="caption" secondary>{SOURCE_LABELS[source]}</AppText>
          <AppText role="heading" accessibilityRole="header">{title}</AppText>
        </View>
        {distribution ? (
          <View style={s.countPill}>
            <AppText role="caption" style={s.tabular}>
              {distribution.total.toLocaleString()} {distribution.total === 1 ? "mark" : "marks"}
            </AppText>
          </View>
        ) : null}
      </View>

      {loading && !distribution ? (
        <View style={s.loadingBox}>
          <ActivityIndicator accessibilityLabel="Loading standings distribution" />
        </View>
      ) : unavailable && !distribution ? (
        <View style={s.emptyBox}>
          <AppText role="body" secondary>Distribution unavailable right now.</AppText>
          {onRetry ? (
            <Pressable accessibilityRole="button" onPress={onRetry} style={s.retryBtn}>
              <AppText role="label">Retry</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : !distribution ? (
        <View style={s.emptyBox}>
          <AppText role="body" secondary>
            No published finishes in this field.
          </AppText>
        </View>
      ) : (
        <>
          {/* Key stats strip */}
          <View style={s.statsRow}>
            <View style={s.statCell}>
              <AppText role="caption" secondary>Fastest</AppText>
              <AppText role="label" style={s.tabular}>{raceClock(distribution.fastestMs)}</AppText>
            </View>
            <View style={s.statDivider} />
            <View style={s.statCell}>
              <AppText role="caption" secondary>Median</AppText>
              <AppText role="label" style={s.tabular}>{raceClock(distribution.medianMs)}</AppText>
            </View>
            <View style={s.statDivider} />
            <View style={s.statCell}>
              <AppText role="caption" secondary>Your pace estimate</AppText>
              <AppText role="label" style={[s.tabular, distribution.yourTimeMs != null ? { color: c.tennis } : null]}>
                {distribution.yourTimeMs != null ? raceClock(distribution.yourTimeMs) : "—"}
              </AppText>
            </View>
            {distribution.yourPercentile != null ? (
              <>
                <View style={s.statDivider} />
                <View style={s.statCell}>
                  <AppText role="caption" secondary>Est. faster than</AppText>
                  <AppText role="label" style={[s.tabular, { color: c.green }]}>
                    {racePercentLabel(distribution.yourPercentile)}
                  </AppText>
                </View>
              </>
            ) : null}
          </View>

          <StandingsHistogram
            bins={distribution.bins}
            selected={selected}
            onSelect={setSelected}
            lowLabel={raceClock(distribution.minimumMs)}
            highLabel={raceClock(distribution.minimumMs + distribution.bins.length * distribution.binWidthMs)}
            userLabel="your pace estimate"
          />

          {/* Active bin readout or legend */}
          <View style={s.readoutRow}>
            <AppText role="caption" secondary style={{ flex: 1 }} accessibilityLiveRegion="polite">
              {activeBin
                ? `${activeBin.label} · ${activeBin.count.toLocaleString()} ${activeBin.count === 1 ? "finish" : "finishes"}${activeBin.containsUser ? " · your pace estimate" : ""}`
                : distribution.yourTimeMs != null
                  ? "Highlighted bar compares your all-time moving pace with published finish times."
                  : "Tap any bar to inspect finish-time range"}
            </AppText>
          </View>

          {/* Percentile cutoffs strip */}
          {distribution.benchmarks ? (
            <View style={s.cutoffsRow}>
              {(
                [
                  ["Top 1%", distribution.benchmarks.top1Ms],
                  ["Top 5%", distribution.benchmarks.top5Ms],
                  ["Top 10%", distribution.benchmarks.top10Ms],
                  ["Top 25%", distribution.benchmarks.top25Ms],
                ] as const
              )
                .filter(([, ms]) => ms != null)
                .map(([label, ms]) => (
                  <View key={label} style={s.cutoffChip}>
                    <AppText role="caption" secondary>{label}</AppText>
                    <AppText role="caption" style={s.tabular}>{raceClock(ms!)}</AppText>
                  </View>
                ))}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

type HistogramBin = {
  bucket: number;
  label?: string;
  count: number;
  height: number;
  containsUser?: boolean;
};

export function StandingsHistogram({
  bins, selected, onSelect, lowLabel, middleLabel, highLabel, userLabel, curve,
}: {
  bins: readonly HistogramBin[];
  selected?: number | null;
  onSelect?: (selected: number | null) => void;
  lowLabel: string;
  middleLabel?: string;
  highLabel: string;
  userLabel?: string;
  curve?: { marker: number | null };
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);
  const [plotWidth, setPlotWidth] = useState(0);
  const width = plotWidth || 1;
  const plotHeight = 144;
  const marker = curve?.marker;
  // Smooth counts across neighboring score bands without changing the bar counts.
  const bandwidth = 1.25;
  function curveY(fraction: number) {
    const position = fraction * bins.length - 0.5;
    const weighted = bins.reduce((sum, bin, index) => {
      const distance = (position - index) / bandwidth;
      return sum + bin.height * Math.exp(-0.5 * distance * distance);
    }, 0);
    return plotHeight * (1 - weighted / (100 * Math.sqrt(2 * Math.PI) * bandwidth));
  }
  const path = curve && plotWidth > 0
    ? Array.from({ length: 101 }, (_, index) => {
      const fraction = index / 100;
      return `${index ? "L" : "M"}${fraction * width} ${curveY(fraction)}`;
    }).join(" ")
    : null;

  return (
    <View style={s.plotWrap}>
      <View onLayout={curve ? event => setPlotWidth(event.nativeEvent.layout.width) : undefined}
        style={[s.barsRow, curve && { gap: 0 }]}>
        {bins.map(bin => {
          const active = selected === bin.bucket;
          const bar = <View style={[s.bar, {
            width: curve ? "82%" : "100%", alignSelf: "center",
            height: bin.count === 0 && curve ? 2 : `${Math.max(bin.count > 0 ? 6 : 0, bin.height)}%`,
            backgroundColor: active ? c.ink : bin.containsUser ? c.tennis : bin.count === 0 && curve ? c.line : c.accentSecondary,
            opacity: active || bin.containsUser ? 1 : 0.45,
          }]} />;
          return onSelect ? (
            <Pressable key={bin.bucket} accessibilityRole="button" accessibilityState={{ selected: active }}
              accessibilityLabel={`${bin.label ? `${bin.label}, ` : ""}${bin.count.toLocaleString()}${bin.containsUser && userLabel ? `, ${userLabel}` : ""}`}
              onPress={() => onSelect(active ? null : bin.bucket)} style={s.barCol}>
              {bar}
            </Pressable>
          ) : <View key={bin.bucket} style={s.barCol}>{bar}</View>;
        })}
        {path && (
          <Svg pointerEvents="none" accessible={false} width={width} height={plotHeight}
            style={{ position: "absolute", left: 0, bottom: 0, overflow: "visible" }}>
            <Path d={path} fill="none" stroke={c.ink} strokeWidth={2} />
            {marker != null && <>
              <Line x1={marker * width} x2={marker * width} y1={curveY(marker)} y2={plotHeight}
                stroke={c.ink} strokeWidth={1} strokeDasharray="3 3" />
              <Circle cx={marker * width} cy={curveY(marker)} r={5}
                fill={c.tennis} stroke={c.ink} strokeWidth={1} />
            </>}
          </Svg>
        )}
      </View>
      <View style={s.axisRow}>
        <AppText role="caption" secondary style={[s.tabular, middleLabel != null && { flex: 1 }]}>{lowLabel}</AppText>
        {middleLabel != null && <AppText role="caption" secondary style={[s.tabular, { flex: 1, textAlign: "center" }]}>{middleLabel}</AppText>}
        {highLabel !== lowLabel && <AppText role="caption" secondary style={[s.tabular, middleLabel != null && { flex: 1, textAlign: "right" }]}>{highLabel}</AppText>}
      </View>
    </View>
  );
}

const sThemes = createThemedStyles((c) => ({
  card: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: c.paper,
    borderWidth: 1,
    borderColor: c.line,
  },
  loadingBox: {
    height: 170,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyBox: {
    paddingVertical: 28,
    alignItems: "center",
    gap: 10,
  },
  retryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: c.paper,
    borderWidth: 1,
    borderColor: c.line,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.paper,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.line,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  statCell: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: c.line,
  },
  plotWrap: {
    gap: 6,
  },
  barsRow: {
    height: 150,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 3,
    paddingTop: 6,
  },
  barCol: {
    flex: 1,
    height: "100%",
    justifyContent: "flex-end",
  },
  bar: {
    width: "100%",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  axisRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  readoutRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  cutoffsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  cutoffChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: c.paper,
    borderWidth: 1,
    borderColor: c.line,
  },
  tabular: {
    fontVariant: ["tabular-nums"],
  },
}));
