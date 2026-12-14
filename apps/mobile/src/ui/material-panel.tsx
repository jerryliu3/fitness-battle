import { useAppTheme } from "../theme";
import { View, type ViewProps } from "react-native";
export function MaterialPanel({ style, fallbackColor, cornerRadius: _cornerRadius, ...props }: ViewProps & { fallbackColor?: string; cornerRadius?: number }) {
  const { colors } = useAppTheme();
  return <View {...props} style={[{ backgroundColor: fallbackColor ?? `${colors.card}66` }, style]} />;
}
