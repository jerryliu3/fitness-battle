import Svg, { Circle, Path } from "react-native-svg";
import { View } from "react-native";
import {
  COURSE_GOAL_PIN_VIEW_H,
  COURSE_GOAL_PIN_VIEW_W,
  MEDAL_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  courseGoalPinLayout,
} from "@fitness-battle/shared";
import { useAppTheme } from "../theme";
import { AppText } from "./section";

const PIN_BODY =
  "M12 1.5c-4.8 0-8.7 3.9-8.7 8.8 0 7.6 8.7 27.2 8.7 27.2s8.7-19.6 8.7-27.2C20.7 5.4 16.8 1.5 12 1.5z";

export function CourseGoalPin({
  zoom,
  label = "Goal",
  reached = false,
}: {
  zoom: number;
  label?: string;
  reached?: boolean;
}) {
  const { colors } = useAppTheme();
  const layout = courseGoalPinLayout(zoom);
  const accent = reached ? MEDAL_GOLD.srgb : PARTICIPANT_UNSELECTED_SILVER;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={label === "Goal" ? "Race goal" : reached ? `${label}, reached` : label}
      collapsable={false}
      style={{ minWidth: layout.width, minHeight: layout.height, alignItems: "center" }}
    >
      <View
        style={{
          paddingHorizontal: 7,
          paddingVertical: 2,
          borderRadius: 999,
          backgroundColor: "rgba(15, 23, 42, 0.78)",
          marginBottom: layout.labelGap,
        }}
      >
        <AppText role="label" numberOfLines={1} style={{ color: accent }}>
          {reached ? `✓ ${label}` : label}
        </AppText>
      </View>
      <Svg width={layout.pinWidth} height={layout.pinHeight} viewBox={`0 0 ${COURSE_GOAL_PIN_VIEW_W} ${COURSE_GOAL_PIN_VIEW_H}`}>
        <Path d={PIN_BODY} fill={accent} stroke={colors.ink} strokeWidth={1.35} />
        <Circle cx={12} cy={10.2} r={3.4} fill="#ffffff" stroke={colors.ink} strokeWidth={0.9} />
      </Svg>
    </View>
  );
}