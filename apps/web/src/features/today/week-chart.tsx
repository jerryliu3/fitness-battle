"use client";

import { useState } from "react";
import { homeTrainingLine, type CompeteState, type OpenLineRange } from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { OpenLineRangeToggle } from "@/features/progress/chart-range-toggle";
import { AppHeading } from "@/ui/section";
import { ChartFrame } from "@/ui/chart-frame";
import { OpenLineChart } from "@/ui/open-line-chart";
import "./week-chart.css";

export function WeekChart({ state, detail = false, ready = true }: { state: CompeteState; detail?: boolean; ready?: boolean }) {
  const { user } = useAuth();
  const [range, setRange] = useState<"week" | "fourWeeks">("week");
  const changeRange = (next: OpenLineRange) => {
    if (next === "week" || next === "fourWeeks") setRange(next);
  };
  const chart = homeTrainingLine(state, range, undefined, user?.createdAt);
  return <ChartFrame ready={ready}><section className="home-portfolio" aria-label="Training volume">
    <div className="home-portfolio-header">
      <AppHeading level={detail ? 2 : 1} role="value">Training volume</AppHeading>
      <OpenLineRangeToggle value={range} onChange={changeRange} includeYear={false} />
    </div>
    <OpenLineChart openHero hideRangeToggle showDateRange={false} showAxes={true} live chart={chart} label="Cumulative training hours" unit="hrs" range={range} onRangeChange={changeRange} includeYear={false} />
  </section></ChartFrame>;
}
