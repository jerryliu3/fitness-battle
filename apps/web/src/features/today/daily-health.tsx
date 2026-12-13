"use client";
import { healthColors as colors } from "@/theme/app-colors";


import { Fragment, useState, type CSSProperties } from "react";
import { accountTimeZone, formatHealthNumber, buildHealth7DayCorridorModel, competeNow, homeHealthGauge, homeHealthMetrics, homeHealthUnitText, type CompeteState } from "@fitness-battle/shared";
import "./daily-health.css";

const palette = Object.fromEntries(
  Object.entries(colors).map(([key, value]) => [`--health-${key}`, value]),
) as CSSProperties;

export function DailyHealth({ state }: { state: CompeteState }) {
  const metrics = homeHealthMetrics(state);
  const [expanded, setExpanded] = useState<string | null>(null);
  const selected = metrics.find((metric) => metric.id === expanded);

  return (
    <section className="home-health" style={palette} aria-label="Today's health">
      <div className="home-health-grid">
        {metrics.map((metric, index) => {
          const gauge = homeHealthGauge(metric);
          const unitText = homeHealthUnitText(metric);
          const isRowEnd = index % 2 === 1 || index === metrics.length - 1;
          const rowStart = index - (index % 2);
          const isSelectedInRow =
            selected && metrics.slice(rowStart, index + 1).some((item) => item.id === selected.id);
          const contextLabel = gauge.status === "insufficient-history" ? `${metric.context}, building personal range` : metric.context;

          return (
            <Fragment key={metric.id}>
              <button
                type="button"
                className="home-health-tile"
                aria-label={`${metric.name}, ${metric.value}${unitText ? ` ${unitText}` : ""}, ${contextLabel}`}
                aria-expanded={expanded === metric.id}
                aria-controls={expanded === metric.id ? "home-health-detail" : undefined}
                onClick={() => setExpanded(expanded === metric.id ? null : metric.id)}
              >
                <span className="home-health-reading">
                  <span className="home-health-name">{metric.name}</span>
                  <strong>{metric.value}</strong>
                  {unitText && <span className="home-health-unit">{unitText}</span>}
                </span>
                <div className="home-health-signal">
                  <svg viewBox="0 0 144 144" aria-hidden="true">
                    <path d={gauge.track} fill="none" stroke={colors.border} strokeWidth="11" strokeLinecap="round" />
                    {gauge.ticks.map((tick, i) => (
                      <line
                        key={i}
                        x1={tick.outer.x}
                        y1={tick.outer.y}
                        x2={tick.inner.x}
                        y2={tick.inner.y}
                        stroke={colors.comparison}
                        strokeWidth="2.5"
                      />
                    ))}
                    {gauge.corridorArc && (
                      <path d={gauge.corridorArc} fill="none" stroke={colors.accent} strokeWidth="11" strokeLinecap="round" />
                    )}
                    {gauge.fill && (
                      <path d={gauge.fill} fill="none" stroke={colors.accent} strokeWidth="11" strokeLinecap="round" />
                    )}
                    {gauge.goalEndpoint && (
                      <circle
                        cx={gauge.goalEndpoint.x}
                        cy={gauge.goalEndpoint.y}
                        r={9}
                        fill={gauge.goalEndpoint.reached ? colors.accent : colors.comparison}
                        stroke={colors.tile}
                        strokeWidth="3.5"
                      />
                    )}
                    {gauge.marker && (
                      <circle
                        cx={gauge.marker.x}
                        cy={gauge.marker.y}
                        r={13}
                        fill={colors.accent}
                        stroke="#ffffff"
                        strokeWidth="5.5"
                      />
                    )}
                  </svg>
                </div>
              </button>

              {isRowEnd && isSelectedInRow && selected && (() => {
                const chart = buildHealth7DayCorridorModel(selected, competeNow(state), { timeZone: accountTimeZone(state) });
                return (
                  <div
                    id="home-health-detail"
                    className="home-health-detail"
                    role="region"
                    aria-label={`${selected.name} 7-day corridor chart`}
                  >
                    <div className="home-health-chart-header">
                      <div className="home-health-chart-title">
                        <b>{selected.name}</b>

                      </div>

                    </div>
                    <div className="home-health-chart-body">
                      <svg
                        viewBox={`0 0 ${chart.width} ${chart.height}`}
                        className="home-health-chart-svg"
                        aria-label={`${selected.name} 7-day corridor chart`}
                      >
                        {chart.hasBaseline && (() => {
                          const yDiff = chart.corridorYBottom - chart.corridorYTop;
                          const minGap = 13;
                          const topLabelY = yDiff < minGap ? chart.corridorYTop - (minGap - yDiff) / 2 + 3 : chart.corridorYTop + 3;
                          const bottomLabelY = yDiff < minGap ? chart.corridorYBottom + (minGap - yDiff) / 2 + 3 : chart.corridorYBottom + 3;
                          return (
                            <g>
                              <path d={chart.corridorAreaPath} fill="var(--health-accent)" opacity="0.12" />
                              <line
                                x1={38}
                                x2={304}
                                y1={chart.corridorYTop}
                                y2={chart.corridorYTop}
                                stroke="var(--health-accent)"
                                strokeDasharray="3 3"
                                opacity="0.65"
                              />
                              <line
                                x1={38}
                                x2={304}
                                y1={chart.corridorYBottom}
                                y2={chart.corridorYBottom}
                                stroke="var(--health-accent)"
                                strokeDasharray="3 3"
                                opacity="0.65"
                              />
                              <text
                                x={34}
                                y={topLabelY}
                                textAnchor="end"
                                className="home-health-axis-label"
                              >
                                {formatHealthNumber(chart.baselineHigh)}
                              </text>
                              <text
                                x={34}
                                y={bottomLabelY}
                                textAnchor="end"
                                className="home-health-axis-label"
                              >
                                {formatHealthNumber(chart.baselineLow)}
                              </text>
                            </g>
                          );
                        })()}
{chart.lineSegments.map((d, i) => (
                          <path
                            key={i}
                            d={d}
                            fill="none"
                            stroke="var(--health-accent)"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        ))}
                        {chart.points.map((p) => {
                          if (p.value == null || p.y == null) {
                            return (
                              <circle
                                key={p.index}
                                cx={p.x}
                                cy={60}
                                r={3}
                                fill="none"
                                stroke="var(--health-border)"
                                strokeDasharray="2 2"
                              />
                            );
                          }
                          const isUnder = p.position === "under";
                          const ptColor = isUnder ? "var(--health-comparison)" : "var(--health-accent)";
                          return (
                            <g key={p.index}>
                              <circle
                                cx={p.x}
                                cy={p.y}
                                r={p.index === 6 ? 4.5 : 3.5}
                                fill={ptColor}
                                stroke="var(--health-tile)"
                                strokeWidth="1.5"
                              />
                              <text
                                x={p.index === 6 ? Math.min(316, p.x) : p.index === 0 ? Math.max(40, p.x) : p.x}
                                y={Math.max(12, p.y - 7)}
                                textAnchor={p.index === 6 ? "end" : p.index === 0 ? "start" : "middle"}
                                className={isUnder ? "home-health-pt-under" : "home-health-pt-value"}
                              >
                                {p.formatted}
                              </text>
                            </g>
                          );
                        })}
                        {chart.points.map((p) => (
                          <text
                            key={`l-${p.index}`}
                            x={p.x}
                            y={chart.height - 4}
                            textAnchor="middle"
                            className={p.index === 6 ? "home-health-day-label-active" : "home-health-day-label"}
                          >
                            {p.dayLabel}
                          </text>
                        ))}
                      </svg>
                    </div>
                  </div>
                );
              })()}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}
