import { Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue, useDerivedValue } from "react-native-reanimated";
import { AppHeader } from "../../ui/app-header";
import { useAppTheme } from "../../theme";
import { studioHeaderMerge } from "./studio-scroll";

export function StudioTopChrome({
  deckRest,
  scrollOffset,
  onHeaderHeight,
}: {
  deckRest: SharedValue<number>;
  scrollOffset: SharedValue<number>;
  onHeaderHeight?: (height: number) => void;
}) {
  const { mode } = useAppTheme();
  const paperRgb = mode === "dark" ? "16,20,24" : "244,245,242";
  const merge = useDerivedValue(() => studioHeaderMerge(deckRest.value - scrollOffset.value));

  const backdrop = useAnimatedStyle(() => ({
    backgroundColor: `rgba(${paperRgb},${merge.value})`,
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