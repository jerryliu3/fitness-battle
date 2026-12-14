import { View, type ViewProps } from "react-native";

export function FadeMask({ fadeHeight: _fadeHeight, ...props }: ViewProps & { fadeHeight?: number }) {
  return <View {...props} />;
}
