import { useId } from "react";
import { StyleSheet } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { AMBIENT_GOLD_WASH } from "@fitness-battle/shared";
import { useAppTheme, useThemeColors } from "../theme";

/** Continuous top wash starting behind safe area and adjusting with both scroll and pull-to-refresh. */
export function AmbientGoldWash({
  scrollOffset,
  pullOffset,
}: {
  scrollOffset?: SharedValue<number>;
  pullOffset?: SharedValue<number>;
}) {
  const { mode } = useAppTheme();
  const c = useThemeColors();
  const id = `ambient-gold-${useId().replace(/:/g, "")}`;
  const isDark = mode === "dark";
  const motion = useAnimatedStyle(() => {
    const scroll = scrollOffset ? Math.max(0, scrollOffset.value) : 0;
    const pull = pullOffset ? Math.max(0, pullOffset.value) : 0;
    const scaleY = (AMBIENT_GOLD_WASH.height + pull) / AMBIENT_GOLD_WASH.height;
    return {
      transform: [
        { translateY: pull / 2 - scroll },
        { scaleY },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[
        { position: "absolute", top: 0, left: 0, right: 0, height: AMBIENT_GOLD_WASH.height },
        motion,
      ]}
    >
      <Svg style={StyleSheet.absoluteFill} width="100%" height={AMBIENT_GOLD_WASH.height}>
        <Defs>
          <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
            {AMBIENT_GOLD_WASH.stops.map((stop) => (
              <Stop
                key={stop.offset}
                offset={`${Math.round(stop.offset * 100)}%`}
                stopColor={c.gold}
                stopOpacity={isDark ? stop.darkAlpha : stop.lightAlpha}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}
