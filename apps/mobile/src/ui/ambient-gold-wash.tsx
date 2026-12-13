import { useId } from "react";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useAppTheme } from "../theme";

/** Subtle warm-gold top wash tapering smoothly into screen canvas. */
export function AmbientGoldWash() {
  const { mode } = useAppTheme();
  const id = `ambient-gold-${useId().replace(/:/g, "")}`;
  const isDark = mode === "dark";
  return (
    <Svg
      pointerEvents="none"
      accessible={false}
      style={{ position: "absolute", top: 0, left: 0, right: 0, height: 280 }}
      width="100%"
      height={280}
    >
      <Defs>
        <RadialGradient id={id} cx="50%" cy="-8%" rx="88%" ry="68%">
          <Stop offset="0%" stopColor={isDark ? "#b28b26" : "#ffe7a8"} stopOpacity={isDark ? 0.14 : 0.44} />
          <Stop offset="55%" stopColor={isDark ? "#b28b26" : "#ffe7a8"} stopOpacity={isDark ? 0.04 : 0.14} />
          <Stop offset="100%" stopColor={isDark ? "#b28b26" : "#ffe7a8"} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
