import { useId } from "react";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useAppTheme } from "../theme";

/** Subtle warm-gold top wash tapering smoothly into screen canvas. */
export function AmbientGoldWash() {
  const { mode } = useAppTheme();
  const id = `ambient-gold-${useId().replace(/:/g, "")}`;
  const isDark = mode === "dark";
  const stopColor = isDark ? "#b28b26" : "#ffe7a8";
  return (
    <Svg
      pointerEvents="none"
      accessible={false}
      style={{ position: "absolute", top: 0, left: 0, right: 0, height: 320 }}
      width="100%"
      height={320}
    >
      <Defs>
        <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor={stopColor} stopOpacity={isDark ? 0.14 : 0.55} />
          <Stop offset="38%" stopColor={stopColor} stopOpacity={isDark ? 0.06 : 0.28} />
          <Stop offset="72%" stopColor={stopColor} stopOpacity={isDark ? 0.015 : 0.08} />
          <Stop offset="100%" stopColor={stopColor} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
