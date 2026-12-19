import { createThemedStyles, useAppTheme, useThemedStyles, useThemeColors } from "../theme";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Polyline, Rect, Stop } from "react-native-svg";
import { interpolateOpenLineModel, polylineAreaPath, type ChartDatum, type EffortHistoryRange, type OpenLineModel, type OpenLineRange } from "@fitness-battle/shared";
import { OpenLineRangeToggle } from "../features/chart-range-toggle";
import { ChartSvg, ChartText } from "./chart-text";
import { AppText, textStyle } from "./section";
import { useReducedMotion } from "./use-reduced-motion";
import { useChartTween } from "./use-chart-tween";
import { ChartScrubber } from "./chart-scrubber";
import { useSceneActive } from "./use-scene-active";

export function OpenLineChart({ chart: targetChart, label, unit, range, onRangeChange, includeYear = true, live = false, openHero = false, footerAction, showAxes = true, showDateRange = false, hideSummary = false, hideRangeToggle = false, hideTrendLine = false, volume, uniformAspect = false, onSelectionChange, onDeckScrollLock }: {
  chart: OpenLineModel; showAxes?: boolean; showDateRange?: boolean; label: string; unit: string; range: OpenLineRange | EffortHistoryRange;
  onRangeChange: (range: OpenLineRange) => void; includeYear?: boolean; live?: boolean; openHero?: boolean; footerAction?: ReactNode;
  volume?: readonly { x: number; width: number; hours: number }[];
  hideSummary?: boolean; hideRangeToggle?: boolean; hideTrendLine?: boolean; uniformAspect?: boolean; onSelectionChange?: (point: ChartDatum | undefined) => void;
  onDeckScrollLock?: (locked: boolean) => void;
}) {
const c=useThemeColors();
const { mode } = useAppTheme();
const s=useThemedStyles(sThemes);

  const clipId = useId();
  const reduceMotion = useReducedMotion();
  const animatedChart = useChartTween(targetChart, String(range), interpolateOpenLineModel, reduceMotion);
  const [selectedId, setSelectedId] = useState<string>();
  useEffect(() => { setSelectedId(undefined); }, [range]);
  const selectedPoint = targetChart.points.find(point => point.id === selectedId);
  const selected = !!selectedPoint;
  const chart = selected || volume ? targetChart : animatedChart;
  const maxVolume = Math.ceil(Math.max(1, ...(volume ?? []).map(item => item.hours)));
  const plotWidthWithAxis = chart.width + (volume ? 22 : 0);
  const active = useSceneActive();
  const [plotWidth, setPlotWidth] = useState(0);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    pulse.setValue(0);
    if (!live || selected || reduceMotion || !active) return;
    // Animate a native overlay, never SVG props: JS-driven SVG pulses commit the
    // Fabric shadow tree and trigger every retained ScrollView's clipping walk.
    const animation = Animated.loop(Animated.timing(pulse, {
      toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease),
      useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [live, selected, pulse, reduceMotion, active]);
  const end = chart.points.at(-1);
  const showRangeInHeader = !hideRangeToggle && (range === "week" || range === "fourWeeks" || range === "year");
  const dotBorderColor = c.white;

  const renderLines = (keyPrefix: string) => (
    <>
      {openHero && chart.segments.map((line, i) => {
        if (!line || !line.includes(" ")) return null;
        const areaPath = polylineAreaPath(line, chart.bottom);
        return areaPath ? <Path key={`${keyPrefix}-area-${i}`} d={areaPath} fill={`url(#${clipId}-area)`} /> : null;
      })}
      {openHero && mode === "light" && chart.bridges?.map((line, index) => (
        <Polyline key={`${keyPrefix}-bridge-under-${index}`} points={line} fill="none" stroke="#4c390d" strokeOpacity={0.22} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {openHero && mode === "light" && chart.segments.map((line, i) => {
        if (!line || !line.includes(" ")) return null;
        return <Polyline key={`${keyPrefix}-seg-under-${i}`} points={line} fill="none" stroke="#4c390d" strokeOpacity={0.22} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />;
      })}
      {chart.bridges?.map((line, index) => <Polyline key={`${keyPrefix}-bridge-${index}`} points={line} fill="none" stroke={c.tennis} strokeWidth={2.75} strokeLinecap="round" strokeLinejoin="round" />)}
      {chart.segments.map((line, i) => {
        if (!line || !line.includes(" ")) return null;
        return <Polyline key={`${keyPrefix}-seg-${i}`} points={line} fill="none" stroke={c.tennis} strokeWidth={2.75} strokeLinecap="round" strokeLinejoin="round" />;
      })}
    </>
  );

  return <View style={{ gap: openHero ? 8 : 12 }}>
    {hideSummary && showRangeInHeader && (
      <View style={s.rangeTopRight}>
        <OpenLineRangeToggle value={range} onChange={onRangeChange} includeYear={includeYear} />
      </View>
    )}
    <ChartScrubber
      points={targetChart.points}
      width={plotWidthWithAxis}
      height={chart.height}
      uniformAspect={uniformAspect}
      plotTop={chart.top}
      plotBottom={chart.bottom}
      dotColor={c.tennis}
      dotBorderColor={dotBorderColor}
      label={label}
      onDeckScrollLock={onDeckScrollLock}
      onSelectionChange={point => { setSelectedId(point?.id); onSelectionChange?.(point); }}
      hideSummary={hideSummary}
      renderSummary={hideSummary ? undefined : point => (
        <View style={s.headerRow}>
          <View style={[s.reading, !showDateRange && { minHeight: undefined }]}>
            {showDateRange && (
              <AppText role="caption" secondary>
                {chart.date}
              </AppText>
            )}
            <Text style={s.value}>{point?.value ?? chart.value}<Text style={s.unit}> {unit}</Text></Text>
          </View>
          {showRangeInHeader && (
            <View style={s.rangeWrap}>
              <OpenLineRangeToggle value={range} onChange={onRangeChange} includeYear={includeYear} />
            </View>
          )}
        </View>
      )}
    >
      <View onLayout={event => setPlotWidth(event.nativeEvent.layout.width)} style={{ position: "relative" }}><ChartSvg width="100%" height={chart.height} viewBox={`0 0 ${plotWidthWithAxis} ${chart.height}`} preserveAspectRatio={uniformAspect ? "xMidYMid meet" : "none"} accessible={false}>
        <Defs>
          {openHero && (
            <LinearGradient id={`${clipId}-area`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={c.tennis} stopOpacity={0.16} />
              <Stop offset="100%" stopColor={c.tennis} stopOpacity={0} />
            </LinearGradient>
          )}
          {selectedPoint && (
            <>
              <ClipPath id={`${clipId}-left`}><Rect x={0} y={0} width={selectedPoint.x} height={chart.height} /></ClipPath>
              <ClipPath id={`${clipId}-right`}><Rect x={selectedPoint.x} y={0} width={Math.max(0, chart.width - selectedPoint.x)} height={chart.height} /></ClipPath>
            </>
          )}
        </Defs>
        {volume?.map(bar => {
          const height = bar.hours / maxVolume * (chart.bottom - chart.top);
          const inspected = selectedPoint && selectedPoint.x >= bar.x && selectedPoint.x < bar.x + bar.width;
          return <Rect key={bar.x} x={bar.x} y={chart.bottom - height} width={bar.width * 0.8} height={height}
            fill={c.muted} fillOpacity={inspected ? 0.48 : 0.27} rx={2} />;
        })}
        {showAxes && <G>
          {chart.yTicks.map((tick, i) => <G key={`${tick.y}-${i}`}><Line x1={chart.left} x2={chart.right} y1={tick.y} y2={tick.y} stroke={c.line} strokeWidth={.5}/><ChartText x={chart.left - 6} y={tick.y + 4} textAnchor="end" fill={c.muted}>{tick.label}</ChartText></G>)}
          {volume && [0, maxVolume / 2, maxVolume].map(hours => (
            <ChartText key={hours} x={chart.right + 7} y={chart.bottom - (chart.bottom - chart.top) * hours / maxVolume + 4}
              textAnchor="start" fill={c.muted}>{hours}h</ChartText>
          ))}
          {chart.xTicks.map((tick, i) => <ChartText key={i} x={tick.x} y={chart.bottom + 18} textAnchor={tick.anchor ?? (i === 0 ? "start" : i === chart.xTicks.length - 1 ? "end" : "middle")} fill={c.muted}>{tick.label}</ChartText>)}
        </G>}
        {!!chart.trendLine && !hideTrendLine && (
          <>
            <Polyline
              points={chart.trendLine}
              fill="none"
              stroke={openHero ? c.brandSilver : c.secondary}
              strokeWidth={1.75}
              strokeDasharray="4 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
        {selectedPoint ? (
          <>
            <G clipPath={`url(#${clipId}-left)`}>{renderLines("l")}</G>
            <G clipPath={`url(#${clipId}-right)`} opacity={0.3}>{renderLines("r")}</G>
          </>
        ) : renderLines("all")}
        {!selected && end && (
          <Circle cx={end.x} cy={end.y} r={4} fill={c.tennis} stroke={dotBorderColor} strokeWidth={2} />
        )}
      </ChartSvg>
      {live && !selected && !reduceMotion && active && end && plotWidth > 0 && (() => {
        const meetScale = uniformAspect ? Math.min(plotWidth / plotWidthWithAxis, 1) : 1;
        const liveX = uniformAspect
          ? (plotWidth - plotWidthWithAxis * meetScale) / 2 + end.x * meetScale
          : (end.x * plotWidth) / plotWidthWithAxis;
        const liveY = uniformAspect
          ? (chart.height - chart.height * meetScale) / 2 + end.y * meetScale
          : end.y;
        return (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: liveX - 12,
              top: liveY - 12,
              width: 24,
              height: 24,
            }}
          >
            <Animated.View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                backgroundColor: c.tennis,
                opacity: pulse.interpolate({ inputRange: [0, 0.65, 0.9, 1], outputRange: [0.5, 0.18, 0, 0] }),
                transform: [{ scale: pulse.interpolate({ inputRange: [0, 0.75, 1], outputRange: [3.5 / 12, 1, 1] }) }],
              }}
            />
          </View>
        );
      })()}
      </View>
    </ChartScrubber>
    {!!footerAction && <View style={s.footer}>{footerAction}</View>}
  </View>;
}
const sThemes = createThemedStyles(themeColors=>{const c=themeColors;return {
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  rangeTopRight: { flexDirection: "row", justifyContent: "flex-end" },
  rangeWrap: { flexShrink: 0 },
  reading: { minHeight: 50, gap: 4, flex: 1, minWidth: 0 },
  value: { ...textStyle("hero"), color: c.ink, fontVariant: ["tabular-nums"] },
  unit: { ...textStyle("body"), color: c.muted },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 12 },
};});
