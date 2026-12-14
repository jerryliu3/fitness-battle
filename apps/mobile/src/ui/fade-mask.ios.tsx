import { requireNativeView, requireOptionalNativeModule } from "expo";
import { View, type ViewProps } from "react-native";

const anchoredChoice = requireOptionalNativeModule<{ ViewPrototypes?: Record<string, unknown> }>("AnchoredChoice");
const NativeFadeMask = anchoredChoice?.ViewPrototypes?.AnchoredChoice_FadeMaskView
  ? requireNativeView<ViewProps & { fadeHeight?: number }>("AnchoredChoice", "FadeMaskView")
  : anchoredChoice?.ViewPrototypes?.AnchoredChoice_FadeMask
    ? requireNativeView<ViewProps & { fadeHeight?: number }>("AnchoredChoice", "FadeMask")
    : null;

export function FadeMask({ fadeHeight = 64, ...props }: ViewProps & { fadeHeight?: number }) {
  return NativeFadeMask ? <NativeFadeMask {...props} fadeHeight={fadeHeight} /> : <View {...props} />;
}
