import { useId } from "react";
import { StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useAppTheme } from "../theme";

/** Subtle warm-gold top wash bleeding smoothly across the screen canvas. */
export function AmbientGoldWash() {
  const { mode } = useAppTheme();
  const id = `ambient-gold-${useId().replace(/:/g, "")}`;
  const isDark = mode === "dark";
  const stopColor = isDark ? "#b28b26" : "#ffe7a8";
  return (
    <Svg
      pointerEvents="none"
      accessible={false}
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
    >
      <Defs>
        <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor={stopColor} stopOpacity={isDark ? 0.20 : 0.48} />
          <Stop offset="22%" stopColor={stopColor} stopOpacity={isDark ? 0.14 : 0.34} />
          <Stop offset="48%" stopColor={stopColor} stopOpacity={isDark ? 0.07 : 0.17} />
          <Stop offset="74%" stopColor={stopColor} stopOpacity={isDark ? 0.025 : 0.06} />
          <Stop offset="95%" stopColor={stopColor} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
