import { useId } from "react";
import { View } from "react-native";
import Svg from "react-native-svg";
import { CLUBHOUSE_ART_VIEWBOX, clubhousePalette, clubhouseSceneNodes } from "@fitness-battle/shared";
import { drawFieldNode } from "./field-course";
import { useAppTheme } from "../theme";
import { AppText } from "./section";

export function ClubhouseCover() {
  const { mode } = useAppTheme();
  const dark = mode === "dark";
  const p = clubhousePalette(dark);
  const gradId = useId();

  return (
    <View
      accessible
      accessibilityLabel="Clubhouse pavilion banner"
      style={{
        height: 176,
        borderRadius: 18,
        overflow: "hidden",
        backgroundColor: p.skyLow,
        position: "relative",
      }}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={CLUBHOUSE_ART_VIEWBOX}
        preserveAspectRatio="xMidYMid slice"
      >
        {clubhouseSceneNodes(dark, gradId).map(drawFieldNode)}
      </Svg>
      <View
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
          backgroundColor: p.pillBg,
          borderWidth: 1,
          borderColor: p.pillBorder,
        }}
      >
        <AppText role="label" style={{ color: p.pillInk }}>
          Clubhouse
        </AppText>
      </View>
    </View>
  );
}
