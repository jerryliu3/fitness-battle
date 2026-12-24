import { useAppTheme } from "../theme";
import { View, type ViewProps } from "react-native";

/** Tier B translucent fallback; iOS uses native `MaterialPanel` view when `AnchoredChoice` is in the binary. */
export function MaterialPanel({ style, fallbackColor, cornerRadius: _cornerRadius, ...props }: ViewProps & { fallbackColor?: string; cornerRadius?: number }) {
  const { colors } = useAppTheme();
  return <View {...props} style={[{ backgroundColor: fallbackColor ?? `${colors.card}66` }, style]} />;
}
