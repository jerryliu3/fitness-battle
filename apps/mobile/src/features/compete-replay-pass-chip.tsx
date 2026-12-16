import { View } from "react-native";
import { AppText } from "../ui/section";
import { useThemeColors } from "../theme";
import { PARTICIPANT_SELECTED_GOLD } from "@fitness-battle/shared";

export function CompeteReplayPassChip({
  sportLabel,
  headline,
  tone,
  overtakeLabel,
}: {
  sportLabel: string;
  headline: string;
  tone: "gain" | "passed";
  overtakeLabel: string | null;
}) {
  const c = useThemeColors();
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: 12, left: 16, right: 16, alignItems: "center", gap: 6, zIndex: 30 }}
    >
      <View style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
        <AppText role="caption">{sportLabel}</AppText>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          maxWidth: "100%",
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 999,
          backgroundColor: c.card,
          borderWidth: 1,
          borderColor: tone === "gain" ? PARTICIPANT_SELECTED_GOLD : c.line,
        }}
      >
        <AppText role="label" numberOfLines={1} style={{ flexShrink: 1 }}>
          {headline}
        </AppText>
        {overtakeLabel ? (
          <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: c.soft }}>
            <AppText role="caption">{overtakeLabel}</AppText>
          </View>
        ) : null}
      </View>
    </View>
  );
}