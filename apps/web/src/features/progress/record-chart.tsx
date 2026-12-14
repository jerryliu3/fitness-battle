"use client";
import { useId } from "react";
import { ChartSvg, ChartText } from "@/ui/chart-text";
import { colors as c } from "@/theme/app-colors";

import {
  formatRecordValue,
  personalRecordChart,
  recordAttemptValue,
  APP_TIMEZONE,
  type RecordAttempt,
  type UnitSystem,
} from "@fitness-battle/shared";
export function RecordChart({
  rows,
  selected,
  now,
  onSelect,
  displayTimeZone = APP_TIMEZONE,
  units = "us",
}: {
  rows: RecordAttempt[];
  selected: string;
  now: Date;
  displayTimeZone?: string;
  units?: UnitSystem;
  onSelect: (id: string) => void;
}) {
  const date = (at: string) =>
    new Date(at).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: displayTimeZone,
    });
  const gradId = useId();
  const chart = personalRecordChart(rows, now, 340, 170, units);
  if (!chart) return null;
  const axisLabel = chart.increasing
    ? "Personal record timeline, higher value is further"
    : "Personal record timeline, lower time is faster";
  return (
    <div className="record-chart">
      <ChartSvg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        role="group"
        aria-label={axisLabel}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.chartSeries} stopOpacity={0.26} />
            <stop offset="100%" stopColor={c.chartSeries} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <ChartText x={chart.left} y={12} fill="var(--muted)">
          {chart.kind === "distance" ? "Distance" : chart.kind === "duration" ? "Duration" : "Finish time"}
        </ChartText>
        <ChartText x={chart.right + 8} y={12} fill="var(--muted)">
          {chart.increasing ? "↑ further" : "↓ faster"}
        </ChartText>
        {chart.ticks.map((t) => (
          <g key={t.seconds}>
            <line
              x1={chart.left}
              x2={chart.right}
              y1={t.y}
              y2={t.y}
              stroke="var(--line, #e0e5dc)"
            />
            <ChartText
              x={chart.right + 8}
              y={t.y + 4}
              textAnchor="start"
              fill="var(--muted, #616c63)"

            >
              {t.label}
            </ChartText>
          </g>
        ))}
        {chart.areaPath && <path d={chart.areaPath} fill={`url(#${gradId})`} />}
        <path
          d={chart.path}
          fill="none"
          stroke={c.chartSeries}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {chart.points.map((p, idx) => {
          const isLatest = idx === chart.points.length - 1;
          const isSelected = selected ? selected === p.activityId : isLatest;
          return (
          <g
            key={p.activityId}
            role="button"
            tabIndex={0}
            aria-label={`${date(p.startedAt)}, ${formatRecordValue(recordAttemptValue(p), p.distanceId, units)}`}
            aria-pressed={selected === p.activityId}
            onClick={() => onSelect(p.activityId)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(p.activityId);
              }
            }}
            className="record-chart-point"
          >
            <circle cx={p.x} cy={p.y} r={20} fill="transparent" />
            <circle
              cx={p.x}
              cy={p.y}
              r={isSelected ? 5 : 4}
              fill={isSelected ? c.chartSeries : c.surfaceCard}
              stroke={isSelected ? c.surfaceCard : c.chartSeries}
              strokeWidth={2}
            />
          </g>
          );
        })}
        <ChartText x={chart.points.length===1?(chart.left+chart.right)/2:chart.left} textAnchor={chart.points.length===1?"middle":"start"} y={chart.height - 8} fill="var(--muted, #616c63)" >
          {date(chart.start)}
        </ChartText>
        <ChartText
          x={chart.right}
          y={chart.height - 8}
          textAnchor="end"
          fill="var(--muted, #616c63)"

        >
          {chart.points.length>1?date(chart.end):""}
        </ChartText>
      </ChartSvg>
    </div>
  );
}
