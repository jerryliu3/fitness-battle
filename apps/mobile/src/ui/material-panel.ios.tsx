import { useAppTheme } from "../theme";
import { requireNativeView, requireOptionalNativeModule } from "expo";
import { useEffect, useState } from "react";
import { AccessibilityInfo, View, type ViewProps } from "react-native";
// Named views are absent in older binaries; requiring one does not throw synchronously.
const anchoredChoice = requireOptionalNativeModule<{ ViewPrototypes?: Record<string, unknown> }>("AnchoredChoice");
const NativePanel = anchoredChoice?.ViewPrototypes?.AnchoredChoice_MaterialPanel
  ? requireNativeView<ViewProps & { dark: boolean; cornerRadius?: number }>("AnchoredChoice", "MaterialPanel") : null;
/** Tier A native blur (`UIGlassEffect` / `systemUltraThinMaterial`) when Reduce Transparency is off. */
export function MaterialPanel({ style, fallbackColor, cornerRadius, ...props }: ViewProps & { fallbackColor?: string; cornerRadius?: number }) {
  const { mode, colors } = useAppTheme();
  const [reduceTransparency, setReduceTransparency] = useState(true);
  useEffect(() => {
    if (!fallbackColor || !NativePanel) return;
    let current = true;
    const subscription = AccessibilityInfo.addEventListener("reduceTransparencyChanged", value => {
      current = false;
      setReduceTransparency(value);
    });
    void AccessibilityInfo.isReduceTransparencyEnabled().then(value => {
      if (current) setReduceTransparency(value);
    });
    return () => {
      current = false;
      subscription.remove();
    };
  }, [fallbackColor]);
  return NativePanel && (!fallbackColor || !reduceTransparency) ? <NativePanel {...props} dark={mode === "dark"} cornerRadius={cornerRadius} style={style} /> : <View {...props} style={[{ backgroundColor: fallbackColor ?? `${colors.card}66` }, style]} />;
}
