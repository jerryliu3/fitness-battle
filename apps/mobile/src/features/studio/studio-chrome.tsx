import { Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue, useDerivedValue } from "react-native-reanimated";
import { AppHeader } from "../../ui/app-header";
import { useAppTheme } from "../../theme";
import { studioHeaderMerge } from "./studio-scroll";

function mixHex(base: string, alpha: number, dark: boolean): string {
  const fallback = dark ? [16, 20, 24] : [244, 245, 242];
  const match = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(base);
  const rgb = match ? match.slice(1).map(channel => parseInt(channel, 16)) : fallback;
  return `rgba(${rgb.join(",")},${alpha})`;
}

export function StudioTopChrome({
  deckRest,
  scrollOffset,
  onHeaderHeight,
}: {
  deckRest: SharedValue<number>;
  scrollOffset: SharedValue<number>;
  onHeaderHeight?: (height: number) => void;
}) {
  const { colors: c, mode } = useAppTheme();
  const merge = useDerivedValue(() => studioHeaderMerge(deckRest.value - scrollOffset.value));

  const backdrop = useAnimatedStyle(() => ({
    backgroundColor: mixHex(c.paper, merge.value, mode === "dark"),
  }));

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.root]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdrop]} />
      <View pointerEvents="box-none" onLayout={event => onHeaderHeight?.(event.nativeEvent.layout.height)}>
        <AppHeader onStudio studioMerge={merge} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 7, ...(Platform.OS === "web" ? { position: "fixed" as const } : undefined) },
});