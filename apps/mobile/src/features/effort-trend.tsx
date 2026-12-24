import { useFocusStyles } from "../ui/focus";
import { useMemo, useState } from "react";
import { effortScoreLine, type CompeteState, type ScoreTrack } from "@fitness-battle/shared";
import { useScoreTrackLens } from "../lib/score-track-lens";
import { useAuth } from "../lib/auth";
import { View } from "react-native";
import { OpenLineChart } from "../ui/open-line-chart";
import { ChartFrame } from "../ui/chart-frame";
import { ChoicePicker } from "../ui/choice-picker";
import { SCORE_TRACK_CHOICES, EFFORT_RANGE_CHOICES } from "./progress-filters";
import type { EffortHistoryRange } from "@fitness-battle/shared";

export function EffortTrend({ state }: { state: CompeteState }) {
const f=useFocusStyles();

  const [defaultTrack] = useScoreTrackLens();
  const { user } = useAuth();
  const scope = `${user?.id}:${state.primary}`;
  const [lens, setLens] = useState<{ scope: string; track: ScoreTrack } | null>(null);
  const [range, setRange] = useState<EffortHistoryRange>("fourWeeks");
  const track = lens?.scope === scope ? lens.track : defaultTrack;
  const chart = useMemo(
    () => effortScoreLine(state, track, range, undefined, user?.createdAt, "all"),
    [state, track, range, user?.createdAt],
  );
  return <ChartFrame><View style={f.section}>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "flex-end" }}>
      <ChoicePicker compact glass={false} systemMenu label="Effort chart score track" value={track} options={SCORE_TRACK_CHOICES} onChange={nextTrack => setLens({ scope, track: nextTrack })} />
      <ChoicePicker compact glass={false} systemMenu label="Effort chart time range" value={range} options={EFFORT_RANGE_CHOICES} onChange={setRange} />
    </View>
    <OpenLineChart hideTrendLine showAxes={true} live key={`${scope}:${track}`} chart={chart} label={`${track === "open" ? "Open" : "GPS tracked"} effort score history`} unit="Effort score" range={range} onRangeChange={setRange} />
  </View></ChartFrame>;
}
