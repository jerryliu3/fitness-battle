import { SHELL_SPACING } from "@fitness-battle/shared";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useAppTheme } from "../../theme";

function Block({ width, height, radius = 12 }: { width: number | `${number}%`; height: number; radius?: number }) {
  const { colors: c, mode } = useAppTheme();
  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor: mode === "dark" ? "rgba(255,255,255,0.06)" : "rgba(20, 43, 59, 0.07)",
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: c.line,
      }}
    />
  );
}

/** Empty-cache home chrome while account hydration completes. */
export function HomeShellSkeleton() {
  const { colors: c } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 520);
  const dial = Math.min(270, Math.max(220, width - SHELL_SPACING.page * 2));

  return (
    <View style={{ flex: 1, backgroundColor: c.paper, paddingHorizontal: SHELL_SPACING.page, paddingTop: 16, gap: 20 }}>
      <Block width={148} height={28} radius={8} />
      <View style={{ alignItems: "center" }}>
        <Block width={dial} height={dial * 0.93} radius={dial / 2} />
      </View>
      <Block width="100%" height={112} radius={16} />
      <Block width="100%" height={88} radius={16} />
    </View>
  );
}