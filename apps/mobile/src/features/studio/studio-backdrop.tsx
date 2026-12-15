import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import type { FloorColor } from "./studio-frame";
import { studioCover } from "./studio-scroll";

export function useStudioCover(scroll: SharedValue<number>, deckRest: number) {
  return useDerivedValue(() => studioCover(Math.max(0, scroll.value), deckRest), [deckRest]);
}

export function StudioTint({ cover, floor, base, dark, height }: {
  cover: SharedValue<number>; floor: FloorColor; base: string; dark: boolean; height: number;
}) {
  const background = useAnimatedStyle(() => ({ opacity: 1 - cover.value }));
  const matches = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(base);
  const rgb = matches ? matches.slice(1).map(channel => parseInt(channel, 16)) : dark ? [16,20,24] : [244,245,242];
  const tone = (floorWeight: number) =>
    `rgb(${rgb.map((channel, i) => Math.round(channel + (floor[i]! - channel) * floorWeight)).join(",")})`;
  const influence = dark ? .18 : .20;
  const end = height + 270;

  return <Animated.View pointerEvents="none" style={[styles.tint, { height: end }, background]}>
    <Svg width="100%" height={end} aria-hidden>
      <Defs>
        <LinearGradient id="studio-tint" x1="0%" x2="0%" y1="0%" y2="100%">
          <Stop offset={0} stopColor={tone(influence)} />
          <Stop offset={height * .65 / end} stopColor={tone(influence)} />
          <Stop offset={height / end} stopColor={tone(influence * .45)} />
          <Stop offset={(height + 100) / end} stopColor={tone(influence * .18)} />
          <Stop offset={1} stopColor={base} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height={end} fill="url(#studio-tint)" />
    </Svg>
  </Animated.View>;
}

export function StudioDeckBacking({ cover, base, topInset }: { cover: SharedValue<number>; base: string; topInset: number }) {
  const overlay = useAnimatedStyle(() => {
    const reach = Math.max(0, (cover.value - .8) / .2);
    return { opacity: cover.value, marginTop: -reach * topInset };
  });
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, overlay]}>
      <View style={{ height: 34, width: "100%" }}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" aria-hidden>
          <Defs>
            <LinearGradient id="studio-deck-cover" x1="0%" x2="0%" y1="0%" y2="100%">
              <Stop offset={0} stopColor={base} stopOpacity={0} />
              <Stop offset={1} stopColor={base} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#studio-deck-cover)" />
        </Svg>
      </View>
      <View style={{ flex: 1, backgroundColor: base }} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tint: { position: "absolute", left: 0, right: 0, top: 0 },
});