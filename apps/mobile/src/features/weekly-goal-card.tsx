import { useMemo } from "react";
import { Text, View } from "react-native";
import {
  MEDAL_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  activeWeeklyGoalSports,
  competeNow,
  sportById,
  weeklyGoalProgress,
  type CompeteState,
} from "@fitness-battle/shared";
import { cardElevationStyle, useThemeColors } from "../theme";
import { AppText, textStyle } from "../ui/section";

export function WeeklyGoalCard({ state }: { state: CompeteState }) {
  const c = useThemeColors();
  const items = useMemo(() => {
    const now = competeNow(state);
    return activeWeeklyGoalSports(state, now).map((sport) => weeklyGoalProgress(state, sport, now));
  }, [state]);

  if (items.length === 0) return null;

  return (
    <View
      accessibilityLabel="Weekly goal progress"
      style={[
        cardElevationStyle(c),
        {
          borderRadius: 16,
          borderWidth: 1,
          borderColor: c.line,
          backgroundColor: c.card,
          paddingHorizontal: 16,
          paddingVertical: 14,
          gap: 12,
        },
      ]}
    >
      <AppText role="caption" secondary>
        Weekly goal
      </AppText>
      <View style={{ gap: 12 }}>
        {items.map((item) => {
          const accent = item.reached ? MEDAL_GOLD.srgb : PARTICIPANT_UNSELECTED_SILVER;
          return (
            <View key={item.sport} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                <AppText role="label">{sportById(item.sport).name}</AppText>
                <Text style={[textStyle("label"), { color: accent, fontVariant: ["tabular-nums"] }]}>
                  {item.reached ? `✓ ${item.currentLabel} / ${item.targetLabel}` : `${item.currentLabel} / ${item.targetLabel}`}
                </Text>
              </View>
              <View
                style={{
                  height: 6,
                  borderRadius: 999,
                  backgroundColor: c.line,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${item.barPercent}%`,
                    height: "100%",
                    borderRadius: 999,
                    backgroundColor: accent,
                  }}
                />
              </View>
              <Text style={[textStyle("caption"), { color: item.reached ? MEDAL_GOLD.srgb : c.muted }]}>
                {item.paceHint}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
