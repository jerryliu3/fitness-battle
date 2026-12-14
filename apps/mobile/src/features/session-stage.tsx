import { createThemedStyles, useThemedStyles } from "../theme";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import {
  accountTimeZone, activityRoute, formatTrainingHours,
  sessionStageModel, sportById,
  type Activity, type CompeteState,
} from "@fitness-battle/shared";
import { ActivityRoute } from "../ui/activity-route";
import { AppText } from "../ui/section";
import { Chip, ChipRow } from "../ui/chip";
import { AnimatedEmber } from "../ui/mascot/animated-ember";
import { ActivityFocusedReport } from "./activity-focused-report";

export function SessionStage({ state, activities, suggestion, onRemove, actions }: {
  state: CompeteState; activities: Activity[]; suggestion?: { kind?: string; title: string; minutes?: number | null; detail: string };
  onRemove: (id: string) => void; actions?: ReactNode;
}) {
  const s = useThemedStyles(sThemes);

  const model = sessionStageModel(activities);
  const [selected, setSelected] = useState<string | null>(null);
  const current = model.rows.find(row => row.id === selected) ?? model.rows[0];
  if (!current) {
    const suggestedMin = suggestion?.minutes ?? 0;
    const isHours = suggestedMin >= 60;
    const timeVal = isHours ? (suggestedMin / 60).toFixed(1) : String(suggestedMin);
    const timeUnit = isHours ? "hr · Suggested time" : "min · Suggested time";
    return <View style={s.stack}>
      <AppText role="display" accessibilityRole="header">{suggestion?.title ?? "Make room to move."}</AppText>
      <View style={s.suggestion}><View><AppText role="hero">{timeVal}</AppText><AppText role="caption" secondary>{timeUnit}</AppText></View><AnimatedEmber size={90} expression="happy" action="idle" loop /></View>
      <AppText secondary>{suggestion?.detail ?? "Nothing recorded today."}</AppText>{suggestion?.kind !== "rest" && actions}
    </View>;
  }
  return <View style={s.stack}>
    {model.rows.length > 1 ? <View style={s.group}>
      <AppText role="label">{`${model.sessions} recorded sessions · ${formatTrainingHours(model.movingSec)} hr total`}</AppText>
      <ChipRow>
        {model.rows.map(row => (
          <Chip
            key={row.id}
            selected={row.id === current.id}
            onPress={() => setSelected(row.id)}
            label={`${sportById(row.sport).name} · ${new Date(row.startedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: accountTimeZone(state) })}`}
          />
        ))}
      </ChipRow>
    </View> : null}
    <ActivityDetailView key={current.id} activity={current} state={state} onRemove={onRemove} />
  </View>;
}

export function ActivityDetailView({
  activity,
  state,
  onRemove,
}: {
  activity: Activity;
  state: CompeteState;
  onRemove?: (id: string) => void;
}) {
  const displayTz = accountTimeZone(state);
  const hasRoute = Boolean(activityRoute(activity));
  const date = new Date(activity.startedAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: displayTz });
  const time = new Date(activity.startedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: displayTz });

  return (
    <ActivityFocusedReport
      activity={activity}
      state={state}
      onRemove={onRemove}
      routePreview={
        hasRoute ? (
          <ActivityRoute
            activity={activity}
            state={state}
            units={state.units}
            history={state.activities}
            dateLabel={`${date} · ${time}`}
            onRemove={onRemove}
          />
        ) : undefined
      }
    />
  );
}

const sThemes = createThemedStyles(() => ({
  stack: { gap: 18 },
  group: { gap: 10 },
  suggestion: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 16, paddingVertical: 12 },
}));
