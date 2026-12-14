import { useThemeColors } from "../theme";
import { ChartSvg, ChartText } from "../ui/chart-text";

import { useId, useState } from "react";
import { View } from "react-native";
import { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import {
  formatRecordValue,
  personalRecordChart,
  recordAttemptValue,
  APP_TIMEZONE,
  type ChartDatum,
  type RecordAttempt,
  type UnitSystem,
} from "@fitness-battle/shared";
import { ChartScrubber } from "../ui/chart-scrubber";

export function RecordChart({
  rows,
  selected,
  now,
  onSelect,
  onSelectionChange,
  displayTimeZone = APP_TIMEZONE,
  units = "us",
}: {
  rows: RecordAttempt[];
  selected?: string | null;
  displayTimeZone?: string;
  units?: UnitSystem;
  now: Date;
  onSelect: (id: string) => void;
  onSelectionChange?: (point: ChartDatum | undefined) => void;
}) {
const clubColors=useThemeColors();
  const clipId = useId();
  const gradId = useId();
  const [scrubbed, setScrubbed] = useState<ChartDatum | undefined>();
  const date = (at: string) =>
    new Date(at).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: displayTimeZone,
    });

  const chart = personalRecordChart(rows, now, 340, 170, units);
  if (!chart) return null;
  const scrubPoints: ChartDatum[] = chart.points.map(point => ({
    id: point.activityId,
    x: point.x,
    y: point.y,
    label: date(point.startedAt),
    value: formatRecordValue(recordAttemptValue(point), point.distanceId, units),
  }));
  const activePoint = scrubbed ?? (selected ? scrubPoints.find((p) => p.id === selected) : undefined);
  const axisLabel = chart.increasing
    ? "Personal record timeline, higher value is further"
    : "Personal record timeline, lower time is faster";
  return (
    <View style={{ marginVertical: 16 }}>
      <ChartScrubber
        hideSummary
        selectedPointId={selected ?? undefined}
        label={axisLabel}
        points={scrubPoints}
        width={chart.width}
        height={chart.height}
        plotTop={16}
        plotBottom={chart.height - 28}
        dotColor={clubColors.chartSeries}
        dotBorderColor={clubColors.surfaceCard}
        onSelectionChange={point => { setScrubbed(point); onSelectionChange?.(point); }}
        onSelect={onSelect}
      >
      <ChartSvg
        preserveAspectRatio="none"
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        width="100%"
        height={190}
        accessibilityLabel={axisLabel}
      >
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={clubColors.chartSeries} stopOpacity={0.26} />
            <Stop offset="1" stopColor={clubColors.chartSeries} stopOpacity={0.01} />
          </LinearGradient>
          {activePoint && (
            <>
              <ClipPath id={`${clipId}-left`}><Rect x={0} y={0} width={activePoint.x} height={chart.height} /></ClipPath>
              <ClipPath id={`${clipId}-right`}><Rect x={activePoint.x} y={0} width={Math.max(0, chart.width - activePoint.x)} height={chart.height} /></ClipPath>
            </>
          )}
        </Defs>
        {chart.ticks.map((t) => (
          <G key={t.seconds}>
            <Line
              x1={chart.left}
              x2={chart.right}
              y1={t.y}
              y2={t.y}
              stroke={clubColors.line}
            />
            <ChartText
              x={chart.right + 8}
              y={t.y + 4}
              textAnchor="start"
              fill={clubColors.muted}
            >
              {t.label}
            </ChartText>
          </G>
        ))}
        {chart.areaPath ? <Path d={chart.areaPath} fill={`url(#${gradId})`} /> : null}
        {activePoint ? (
          <>
            <G clipPath={`url(#${clipId}-left)`}>
              <Path d={chart.path} fill="none" stroke={clubColors.chartSeries} strokeWidth={2} />
            </G>
            <G clipPath={`url(#${clipId}-right)`} opacity={0.3}>
              <Path d={chart.path} fill="none" stroke={clubColors.chartSeries} strokeWidth={2} />
            </G>
          </>
        ) : (
          <Path d={chart.path} fill="none" stroke={clubColors.chartSeries} strokeWidth={2} />
        )}
        {chart.points.map((pt, idx) => {
          const isLatest = idx === chart.points.length - 1;
          const isSelected = activePoint ? pt.activityId === activePoint.id : isLatest;
          return (
            <Circle
              key={pt.activityId}
              cx={pt.x}
              cy={pt.y}
              r={isSelected ? 5 : 4}
              fill={isSelected ? clubColors.chartSeries : clubColors.surfaceCard}
              stroke={isSelected ? clubColors.surfaceCard : clubColors.chartSeries}
              strokeWidth={2}
              opacity={activePoint && pt.x > activePoint.x ? 0.3 : 1}
            />
          );
        })}
        <ChartText
          x={chart.points.length===1?(chart.left+chart.right)/2:chart.left}
          textAnchor={chart.points.length===1?"middle":"start"}
          y={chart.height - 8}
          fill={clubColors.muted}
        >
          {date(chart.start)}
        </ChartText>
        <ChartText
          x={chart.right}
          y={chart.height - 8}
          textAnchor="end"
          fill={clubColors.muted}
        >
          {chart.points.length>1?date(chart.end):""}
        </ChartText>
      </ChartSvg>
      </ChartScrubber>
    </View>
  );
}
