import Svg, { Circle, Path } from "react-native-svg";
import { View } from "react-native";
import {
  COURSE_GOAL_PIN_VIEW_H,
  COURSE_GOAL_PIN_VIEW_W,
  MEDAL_GOLD,
  courseGoalPinLayout,
} from "@fitness-battle/shared";
import { useAppTheme } from "../theme";
import { AppText } from "./section";

const PIN_BODY =
  "M12 1.5c-4.8 0-8.7 3.9-8.7 8.8 0 7.6 8.7 27.2 8.7 27.2s8.7-19.6 8.7-27.2C20.7 5.4 16.8 1.5 12 1.5z";

export function CourseGoalPin({ zoom }: { zoom: number }) {
  const { colors } = useAppTheme();
  const layout = courseGoalPinLayout(zoom);
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Race goal"
      collapsable={false}
      style={{ width: layout.width, height: layout.height }}
    >
      <AppText
        role="label"
        style={{
          position: "absolute",
          top: 0,
          alignSelf: "center",
          color: MEDAL_GOLD.srgb,
          flexShrink: 0,
        }}
      >
        Goal
      </AppText>
      <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center" }}>
        <Svg width={layout.pinWidth} height={layout.pinHeight} viewBox={`0 0 ${COURSE_GOAL_PIN_VIEW_W} ${COURSE_GOAL_PIN_VIEW_H}`}>
          <Path d={PIN_BODY} fill={MEDAL_GOLD.srgb} stroke={colors.ink} strokeWidth={1.35} />
          <Circle cx={12} cy={10.2} r={3.4} fill="#ffffff" stroke={colors.ink} strokeWidth={0.9} />
        </Svg>
      </View>
    </View>
  );
}