"use client";
import { useState } from "react";
import { effortScoreLine, type CompeteState, type OpenLineRange, type ScoreTrack } from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { useScoreTrackLens } from "@/lib/score-track-lens";
import { FocusSegments } from "@/ui/focus-segments";
import { OpenLineChart } from "@/ui/open-line-chart";

export function EffortTrend({ state, email }: { state: CompeteState; email?: string | null }) {
  const { user } = useAuth();
  const [defaultTrack] = useScoreTrackLens();
  const scope = `${user?.id}:${state.primary}`;
  const [lens, setLens] = useState<{ scope: string; track: ScoreTrack } | null>(null);
  const [range, setRange] = useState<OpenLineRange>("fourWeeks");
  const track = lens?.scope === scope ? lens.track : defaultTrack;
  const chart = effortScoreLine(state, track, range, undefined, user?.createdAt);
  return <section id="effort-score" className="effort-open-chart">
    <FocusSegments
      compact
      label="Effort chart score track"
      value={track}
      options={[{ value: "open", label: "Open" }, { value: "verified", label: "GPS Tracked" }]}
      onChange={(nextTrack) => setLens({ scope, track: nextTrack })}
    />
    <OpenLineChart hideTrendLine showAxes={true} live key={`${scope}:${track}`} chart={chart} label={`${track === "open" ? "Open" : "GPS Tracked"} effort score history`} unit="Effort score" range={range} onRangeChange={setRange} />
  </section>;
}
