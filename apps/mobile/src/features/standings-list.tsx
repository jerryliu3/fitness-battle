import { Fragment } from "react";
import Animated, { LinearTransition } from "react-native-reanimated";
import { Pressable, Text, View } from "react-native";
import {
  MEDAL_GOLD,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  arenaValueDecimals,
  formatImmersiveScore,
  rankSymbolForScore,
  standingsBar,
  weeklyGoalStandingsIndex,
} from "@fitness-battle/shared";
import { useThemeColors } from "../theme";
import { useFocusStyles } from "../ui/focus";
import { RankAvatar } from "../ui/rank-symbol";
import { AppText, textStyle } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";

export interface StandingsRowItem {
  id: string;
  name: string;
  avatarUrl?: string | null;
  you?: boolean;
  value: number;
}

export interface StandingsWeeklyGoalLine {
  value: number;
  label: string;
  reached?: boolean;
}

/** Shared ranked athlete standings list used in both Compete and Overtake Replay. */
export function StandingsList<T extends StandingsRowItem>({
  ranked,
  hiddenIds = [],
  unit,
  scores = [],
  selectedId,
  weeklyGoal = null,
  onSelectAthlete,
  onOpenProfile,
}: {
  ranked: readonly T[];
  hiddenIds?: readonly string[];
  unit: string;
  scores?: readonly { id: string; elo?: number | null }[];
  selectedId?: string | null;
  weeklyGoal?: StandingsWeeklyGoalLine | null;
  onSelectAthlete?: (lane: T) => void;
  onOpenProfile?: (lane: T, rank: number) => void;
}) {
  const c = useThemeColors();
  const f = useFocusStyles();
  const reduceMotion = useReducedMotion();
  const leaderValue = Math.max(ranked[0]?.value ?? 0, 0.0001);
  const place = (value: number) => 1 + ranked.filter((lane) => lane.value > value).length;
  const decimals = arenaValueDecimals(unit);
  const goalIndex = weeklyGoal && weeklyGoal.value > 0
    ? weeklyGoalStandingsIndex(ranked, weeklyGoal.value)
    : -1;
  const goalAccent = weeklyGoal?.reached ? MEDAL_GOLD.srgb : PARTICIPANT_UNSELECTED_SILVER;
  const renderGoalLine = () => (
    <View
      accessibilityRole="text"
      accessibilityLabel={weeklyGoal?.label}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingVertical: 6,
        paddingHorizontal: 8,
      }}
    >
      <View
        style={{
          flex: 1,
          borderTopWidth: 1.5,
          borderStyle: "dashed",
          borderColor: goalAccent,
          opacity: weeklyGoal?.reached ? 1 : 0.7,
        }}
      />
      <Text
        style={[
          textStyle("caption"),
          { color: goalAccent, fontWeight: "600" },
        ]}
      >
        {weeklyGoal?.reached ? `✓ ${weeklyGoal.label}` : weeklyGoal?.label}
      </Text>
      <View
        style={{
          flex: 1,
          borderTopWidth: 1.5,
          borderStyle: "dashed",
          borderColor: goalAccent,
          opacity: weeklyGoal?.reached ? 1 : 0.7,
        }}
      />
    </View>
  );

  return (
    <View>
      {ranked.map((lane, index) => {
        if (hiddenIds.includes(lane.id)) {
          return (
            <Fragment key={lane.id}>
              {goalIndex === index ? renderGoalLine() : null}
              <View
                style={{ minHeight: 60 }}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
            </Fragment>
          );
        }
        const rank = place(lane.value);
        const bar = standingsBar(lane.value, leaderValue, rank);
        const elo = scores.find((row) => row.id === lane.id)?.elo;
        const isSelected = Boolean(selectedId && lane.id === selectedId);
        return (
          <Fragment key={lane.id}>
            {goalIndex === index ? renderGoalLine() : null}
            <Animated.View
              layout={reduceMotion ? undefined : LinearTransition.duration(240)}
            >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${lane.name}, place ${rank}, ${lane.value.toFixed(decimals)} ${unit}`}
              accessibilityState={{ selected: isSelected }}
              onPress={() => onSelectAthlete?.(lane)}
              style={{
                paddingVertical: 10,
                paddingHorizontal: 8,
                gap: 8,
                borderRadius: 12,
                backgroundColor: isSelected ? c.soft : "transparent",
              }}
            >
              <View style={[f.row, { alignItems: "center", gap: 10 }]}>
                <Text
                  style={[
                    textStyle("label"),
                    { width: 20, color: c.muted, fontVariant: ["tabular-nums"] },
                  ]}
                >
                  {rank}
                </Text>
                <RankAvatar
                  rank={rankSymbolForScore(elo)}
                  src={lane.avatarUrl}
                  name={lane.name}
                  size={36}
                />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <AppText role="label" numberOfLines={1}>
                    {lane.name}
                  </AppText>
                  <Text style={[textStyle("caption"), { color: c.muted }]}>
                    {elo ?? "—"} Effort Score
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text
                    style={{
                      ...textStyle("label"),
                      color: c.ink,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {formatImmersiveScore(lane.value, unit)}
                  </Text>
                </View>
              </View>
              <View
                style={{
                  height: 4,
                  borderRadius: 999,
                  backgroundColor: c.line,
                  overflow: "hidden",
                }}
              >
                <Animated.View
                  layout={reduceMotion ? undefined : LinearTransition.duration(180)}
                  style={{
                    width: `${bar.percent}%`,
                    height: "100%",
                    borderRadius: 999,
                    backgroundColor: isSelected
                      ? PARTICIPANT_SELECTED_GOLD
                      : PARTICIPANT_UNSELECTED_SILVER,
                  }}
                />
              </View>
            </Pressable>
            </Animated.View>
          </Fragment>
        );
      })}
      {goalIndex === ranked.length ? renderGoalLine() : null}
    </View>
  );
}
