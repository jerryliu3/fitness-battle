"use client";
import { colors as c } from "@/theme/app-colors";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { interpolateOpenLineModel, polylineAreaPath, type OpenLineModel, type OpenLineRange } from "@fitness-battle/shared";
import { OpenLineRangeToggle } from "@/features/progress/chart-range-toggle";
import { ChartScrubber } from "./chart-scrubber";
import "./open-line-chart.css";
import { ChartSvg, ChartText } from "./chart-text";
import { useChartTween } from "./use-chart-tween";

export function OpenLineChart({ chart: targetChart, label, unit, range, onRangeChange, includeYear = true, live = false, openHero = false, hideRangeToggle = false, footerAction, showAxes = true, showDateRange = true, hideTrendLine = false }: {
  chart: OpenLineModel; showAxes?: boolean; showDateRange?: boolean; label: string; unit: string; range: OpenLineRange;
  onRangeChange: (range: OpenLineRange) => void; includeYear?: boolean; live?: boolean; openHero?: boolean; hideRangeToggle?: boolean; footerAction?: ReactNode; hideTrendLine?: boolean;
}) {
  const areaId = useId();
  const reduced = Boolean(useReducedMotion());
  const chart = useChartTween(targetChart, String(range), interpolateOpenLineModel, reduced);
  const [selected, setSelected] = useState(false);
  useEffect(() => { setSelected(false); }, [range]);
  const end = chart.points.at(-1);
  const dotBorder = openHero ? c.paper : c.card;

  return <div className="open-line-chart">
    <ChartScrubber points={targetChart.points} width={chart.width} height={chart.height} plotTop={chart.top} plotBottom={chart.bottom} label={label} onSelectionChange={point => setSelected(!!point)}
      renderSummary={point => <div className="open-line-reading" style={{ minHeight: point || showDateRange ? 78 : 50 }}>{(point || showDateRange) && <span>{point?.label ?? chart.date}</span>}<strong>{point?.value ?? chart.value}<small> {unit}</small></strong></div>}>
      <ChartSvg viewBox={`0 0 ${chart.width} ${chart.height}`} preserveAspectRatio="none" aria-hidden="true">
        {openHero && (
          <defs>
            <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.tennis} stopOpacity="0.16" />
              <stop offset="100%" stopColor={c.tennis} stopOpacity="0" />
            </linearGradient>
          </defs>
        )}
        {showAxes && <g>
        {chart.yTicks.map((tick, i) => <g key={`${tick.y}-${i}`}><line x1={chart.left} x2={chart.right} y1={tick.y} y2={tick.y} stroke={c.line} strokeWidth={.5}/><ChartText x={chart.left - 6} y={tick.y + 4} textAnchor="end" fill={c.muted}>{tick.label}</ChartText></g>)}
        {chart.xTicks.map((tick, i) => <ChartText key={i} x={tick.x} y={chart.bottom + 18} textAnchor={tick.anchor ?? (i === 0 ? "start" : i === chart.xTicks.length - 1 ? "end" : "middle")} fill={c.muted}>{tick.label}</ChartText>)}
        </g>}
        {chart.trendLine && !hideTrendLine && <>
          <polyline points={chart.trendLine} fill="none" stroke={openHero ? c.brandSilver : c.secondary} strokeWidth="1.75" strokeDasharray="4 4" strokeLinecap="round" strokeLinejoin="round" />
        </>}
        {openHero && chart.segments.map((line, i) => {
          if (!line || !line.includes(" ")) return null;
          const areaPath = polylineAreaPath(line, chart.bottom);
          return areaPath ? <path key={`area-${i}`} d={areaPath} fill={`url(#${areaId})`} /> : null;
        })}
        {openHero && chart.bridges?.map((line, index) => <polyline key={`bridge-under-${index}`} points={line} fill="none" stroke="light-dark(rgb(76 57 13 / 0.22), transparent)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />)}
        {openHero && chart.segments.map((line, i) => line && line.includes(" ") ? <polyline key={`seg-under-${i}`} points={line} fill="none" stroke="light-dark(rgb(76 57 13 / 0.22), transparent)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" /> : null)}
        {chart.bridges?.map((line, index) => <polyline key={`bridge-${index}`} points={line} fill="none" stroke={c.tennis} strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />)}
        {chart.segments.map((line, i) => {
          if (!line) return null;
          if (!line.includes(" ")) {
            const [cx, cy] = line.split(",").map(Number);
            return <circle key={i} cx={cx} cy={cy} r={3} fill={c.tennis} />;
          }
          return <polyline key={i} points={line} fill="none" stroke={c.tennis} strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />;
        })}

        {!selected && end && <circle cx={end.x} cy={end.y} r="4" fill={c.tennis} stroke={dotBorder} strokeWidth="2" />}
        {chart.points.length === 1 && !end && <circle cx={chart.points[0]!.x} cy={chart.points[0]!.y} r="3" fill={c.tennis} />}
      </ChartSvg>
      {live && !selected && end && <span className="open-line-live" style={{ background: c.tennis, left: `${end.x / chart.width * 100}%`, top: `${end.y / chart.height * 100}%` }}><i /></span>}
    </ChartScrubber>
    {(!hideRangeToggle || footerAction) && <div className="open-line-footer">{!hideRangeToggle && <OpenLineRangeToggle value={range} onChange={onRangeChange} includeYear={includeYear} />}{footerAction}</div>}
  </div>;
}
