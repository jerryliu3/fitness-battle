import { homeHealthColors } from "@fitness-battle/shared";
import { createThemedStyles, useThemedStyles, useHomeHealthColors } from "../theme";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Pressable, View, useWindowDimensions } from "react-native";
import { Circle, G, Line, Path } from "react-native-svg";
import { accountTimeZone, cardElevationStyle, formatHealthNumber, buildHealth7DayCorridorModel, competeNow, dottedCircleDasharray, homeHealthGauge, homeHealthMetrics, homeHealthUnitText, type CompeteState } from "@fitness-battle/shared";
import { ChartScrubber, type ChartDatum } from "../ui/chart-scrubber";
import { ChartSvg, ChartText } from "../ui/chart-text";
import { AppText } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";

type HealthMetricItem = ReturnType<typeof homeHealthMetrics>[number];

const HealthCorridorDetail = memo(function HealthCorridorDetail({
  selected,
  now,
  colors,
  detailAnim,
  detailHeight,
  onMeasureHeight,
  originOffsetX,
  reduceMotion,
  timeZone,
  styles: s,
}: {
  selected: HealthMetricItem;
  now: Date;
  timeZone: string;
  colors: ReturnType<typeof useHomeHealthColors>;
  detailAnim: Animated.Value;
  detailHeight: number;
  onMeasureHeight: (height: number) => void;
  originOffsetX: number;
  reduceMotion: boolean;
  styles: typeof sThemes[keyof typeof sThemes];
}) {
  const [scrubbedPoint, setScrubbedPoint] = useState<ChartDatum | undefined>(undefined);
  useEffect(() => {
    setScrubbedPoint(undefined);
  }, [selected.id]);

  const chart = useMemo(
    () => buildHealth7DayCorridorModel(selected, now, { weekCorridorFallback: true, timeZone }),
    [selected, now, timeZone],
  );
  const scrubPoints = useMemo<ChartDatum[]>(
    () =>
      chart.points
        .filter((p) => p.value != null && p.y != null)
        .map((p) => ({
          id: String(p.index),
          x: p.x,
          y: p.y!,
          label: p.dateLabel,
          value: selected.id === "sleep" ? p.formatted : formatHealthNumber(p.value!),
        })),
    [chart.points, selected.id],
  );

  // Memoize the static SVG scene so scrubbing only updates the reading header and scrubber hairline.
  const chartSvg = useMemo(
    () => (
      <ChartSvg
        width="100%"
        height={chart.height}
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        preserveAspectRatio="none"
        accessible={false}
      >
        {chart.yTicks.map((tick, i) => (
          <G key={`y-${tick.value}-${i}`}>
            <Line
              x1={chart.plotLeft}
              x2={chart.plotRight}
              y1={tick.y}
              y2={tick.y}
              stroke={colors.secondary}
              strokeWidth={0.5}
              opacity={0.3}
            />
            <ChartText x={chart.plotLeft - 6} y={tick.y + 4} textAnchor="end" fill={colors.secondary}>
              {tick.label}
            </ChartText>
          </G>
        ))}
        {chart.hasBaseline && (
          <G>
            <Path d={chart.corridorAreaPath} fill={colors.accent} opacity={0.14} />
            <Line
              x1={chart.plotLeft}
              x2={chart.plotRight}
              y1={chart.corridorYTop}
              y2={chart.corridorYTop}
              stroke={colors.accent}
              strokeDasharray="3 3"
              opacity={0.75}
            />
            <Line
              x1={chart.plotLeft}
              x2={chart.plotRight}
              y1={chart.corridorYBottom}
              y2={chart.corridorYBottom}
              stroke={colors.accent}
              strokeDasharray="3 3"
              opacity={0.75}
            />
          </G>
        )}
        {chart.points.map((p) => {
          if (p.value == null || p.y == null) return null;
          const isOutOfCorridor = p.position === "under" || p.position === "over";
          return (
            <Circle
              key={p.index}
              cx={p.x}
              cy={p.y}
              r={4}
              fill={isOutOfCorridor ? colors.tile : colors.accent}
              stroke={isOutOfCorridor ? colors.accent : "none"}
              strokeWidth={isOutOfCorridor ? 1.6 : 0}
              strokeDasharray={isOutOfCorridor ? dottedCircleDasharray(4, 8) : undefined}
            />
          );
        })}
        {chart.points.map((p) => (
          <ChartText
            key={`l-${p.index}`}
            x={p.x}
            y={chart.height - 4}
            textAnchor="middle"
            fill={p.index === 6 ? colors.text : colors.secondary}
          >
            {p.dayLabel}
          </ChartText>
        ))}
      </ChartSvg>
    ),
    [chart, colors],
  );

  const activeReading = scrubbedPoint ? scrubbedPoint.value : selected.value;
  const animateExpand = !reduceMotion && typeof detailAnim?.interpolate === "function";
  const outerMotionStyle = animateExpand
    ? {
        overflow: "hidden" as const,
        height: detailAnim.interpolate({ inputRange: [0, 1], outputRange: [0, detailHeight] }),
        marginTop: detailAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 16] }),
      }
    : { marginTop: 16 };
  const innerMotionStyle = animateExpand
    ? {
        position: "absolute" as const,
        top: 0,
        left: 0,
        right: 0,
        opacity: detailAnim.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 1, 1] }),
        transform: [
          { translateX: detailAnim.interpolate({ inputRange: [0, 1], outputRange: [originOffsetX, 0] }) },
          { translateY: detailAnim.interpolate({ inputRange: [0, 1], outputRange: [-detailHeight * 0.425, 0] }) },
          { scale: detailAnim.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }) },
        ],
      }
    : undefined;

  return (
    <Animated.View style={outerMotionStyle}>
      <Animated.View
        style={[s.detail, innerMotionStyle]}
        onLayout={(event) => {
          const nextHeight = Math.ceil(event.nativeEvent.layout.height);
          if (nextHeight > 0 && Math.abs(nextHeight - detailHeight) > 1) {
            onMeasureHeight(nextHeight);
          }
        }}
      >
        <View style={s.detailHeader} accessibilityLiveRegion="polite">
          <View style={s.detailTitleRow}>
            <AppText role="label" style={{ color: colors.text }}>
              {selected.name}
            </AppText>
            <AppText role="label" numberOfLines={1} style={{ color: colors.accent, fontVariant: ["tabular-nums"] }}>
              {`${activeReading}${selected.unit && activeReading !== "—" ? ` ${selected.unit}` : ""}`}
            </AppText>
          </View>
        </View>
        <View style={s.chartBox}>
          <ChartScrubber
            key={selected.id}
            hideSummary
            hideSelectionDot
            points={scrubPoints}
            width={chart.width}
            height={chart.height}
            plotTop={chart.plotTop}
            plotBottom={chart.plotBottom}
            onSelectionChange={setScrubbedPoint}
            label={`${selected.name} 7-day trend`}
          >
            {chartSvg}
          </ChartScrubber>
        </View>
      </Animated.View>
    </Animated.View>
  );
});

export function DailyHealth({ state }: { state: CompeteState }) {
const colors=useHomeHealthColors();
const s=useThemedStyles(sThemes);

  const metrics = useMemo(() => homeHealthMetrics(state), [state]);
  const now = useMemo(() => competeNow(state), [state]);
  const timeZone = accountTimeZone(state);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [displayedId, setDisplayedId] = useState<string | null>(null);
  const [detailHeight, setDetailHeight] = useState(218);
  const { fontScale, width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const detailAnim = useRef(new Animated.Value(0)).current;
  const expandedRef = useRef<string | null>(expanded);
  expandedRef.current = expanded;
  const displayedIdRef = useRef<string | null>(null);
  displayedIdRef.current = displayedId;
  const selected = metrics.find((metric) => metric.id === displayedId);
  const selectedIndex = metrics.findIndex((metric) => metric.id === displayedId);
  const originRight = selectedIndex >= 0 && fontScale <= 1.2 && selectedIndex % 2 === 1;

  useEffect(() => {
    if (reduceMotion || typeof Animated?.timing !== "function") {
      setDisplayedId(expanded);
      detailAnim.setValue(expanded ? 1 : 0);
      return;
    }
    if (expanded) {
      if (displayedIdRef.current !== expanded) {
        setDisplayedId(expanded);
      }
      detailAnim.stopAnimation();
      Animated.timing(detailAnim, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
      return;
    }
    if (displayedIdRef.current !== null) {
      detailAnim.stopAnimation();
      Animated.timing(detailAnim, {
        toValue: 0,
        duration: 220,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished && expandedRef.current === null) {
          setDisplayedId(null);
        }
      });
    }
  }, [expanded, reduceMotion, detailAnim]);

  return (
    <View style={s.panel} accessibilityLabel="Today’s health">
      <View>
      <View style={s.grid}>
        {metrics.map((metric) => {
          const gauge = homeHealthGauge(metric);
          const unitText = homeHealthUnitText(metric);
          const contextLabel = gauge.status === "insufficient-history" ? `${metric.context}, building personal range` : metric.context;
          return (
            <Pressable
              key={metric.id}
              accessibilityRole="button"
              accessibilityLabel={`${metric.name}, ${metric.value}${unitText ? ` ${unitText}` : ""}, ${contextLabel}`}
              accessibilityHint="Show reading details"
              accessibilityState={{ expanded: metric.id === expanded }}
              onPress={() => {
                const next = expanded === metric.id ? null : metric.id;
                setExpanded(next);
                if (next) setDisplayedId(next);
              }}
              style={[
                s.tile,
                { width: fontScale > 1.2 ? "100%" : "47%", flexGrow: 1, padding: width < 360 ? 10 : 12 },
                expanded === metric.id && { borderColor: colors.accent },
              ]}
            >
              <View style={s.tileBody}>
                <AppText role="caption" numberOfLines={1} style={s.metricName}>
                  {metric.name}
                </AppText>
                <AppText role="value" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78} style={s.value}>
                  {metric.value}{unitText ? <AppText role="nav" style={s.secondary}>{` ${unitText}`}</AppText> : null}
                </AppText>
              </View>
              <View style={s.signal}>
                <ChartSvg width={48} height={48} viewBox="0 0 144 144" accessible={false}>
                  <Path d={gauge.track} fill="none" stroke={colors.border} strokeWidth={11} strokeLinecap="round" />
                  {gauge.ticks.map((tick, i) => (
                    <Line
                      key={i}
                      x1={tick.outer.x}
                      y1={tick.outer.y}
                      x2={tick.inner.x}
                      y2={tick.inner.y}
                      stroke={colors.comparison}
                      strokeWidth={2.5}
                    />
                  ))}
                  {gauge.corridorArc && (
                    <Path d={gauge.corridorArc} fill="none" stroke={colors.accent} strokeWidth={11} strokeLinecap="round" />
                  )}
                  {gauge.fill && (
                    <Path d={gauge.fill} fill="none" stroke={colors.accent} strokeWidth={11} strokeLinecap="round" />
                  )}
                  {gauge.goalEndpoint && (
                    <Circle
                      cx={gauge.goalEndpoint.x}
                      cy={gauge.goalEndpoint.y}
                      r={9}
                      fill={gauge.goalEndpoint.reached ? colors.accent : colors.comparison}
                      stroke={colors.tile}
                      strokeWidth={3.5}
                    />
                  )}
                  {gauge.marker && (
                    <Circle
                      cx={gauge.marker.x}
                      cy={gauge.marker.y}
                      r={13}
                      fill={colors.accent}
                      stroke="#ffffff"
                      strokeWidth={5.5}
                    />
                  )}
                </ChartSvg>
              </View>
            </Pressable>
          );
        })}
      </View>
      {selected ? (
        <HealthCorridorDetail
          selected={selected}
          now={now}
          colors={colors}
          detailAnim={detailAnim}
          detailHeight={detailHeight}
          onMeasureHeight={setDetailHeight}
          originOffsetX={fontScale > 1.2 ? 0 : (originRight ? 1 : -1) * Math.min(110, width * 0.22)}
          reduceMotion={reduceMotion}
          timeZone={timeZone}
          styles={s}
        />
      ) : null}
      </View>
    </View>
  );
}

const sThemes = createThemedStyles(themeColors=>{const colors=homeHealthColors(themeColors);const elevation=cardElevationStyle(themeColors);return {
  panel: { backgroundColor: "transparent", gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    padding: 12,
    minHeight: 96,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.tile,
    gap: 8,
    ...elevation,
  },
  tileBody: { flex: 1, minWidth: 0, gap: 2, justifyContent: "center" },
  metricName: { color: colors.secondary },
  value: { color: colors.text, fontVariant: ["tabular-nums"] },
  signal: { width: 48, height: 48, flexShrink: 0, alignItems: "center", justifyContent: "center" },
  secondary: { color: colors.secondary },
  detail: {
    backgroundColor: colors.tile,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    ...elevation,
  },
  detailHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  detailTitleRow: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 8 },
  alertBadge: {
    backgroundColor: "rgba(217, 119, 6, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  alertText: { color: colors.comparison },
  chartBox: { width: "100%", overflow: "hidden" },
};});
