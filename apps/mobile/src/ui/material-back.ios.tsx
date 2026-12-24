import { requireNativeView, requireOptionalNativeModule } from "expo";
import { Pressable, Text, type ViewProps } from "react-native";
import { useAppTheme, useThemeColors } from "../theme";
import { IconButton } from "./icon-button";
import { MapHudBackdrop, useMapHud } from "./map-hud";
import { textStyle } from "./section";
const NativeBack = requireOptionalNativeModule("AnchoredChoice")
  ? requireNativeView<ViewProps & { backButton: boolean; dark: boolean; onSelect(): void }>("AnchoredChoice") : null;
export function MaterialBack({ onPress, label = "Back to events" }: { onPress(): void; label?: string }) {
  const { mode } = useAppTheme();
  return NativeBack ? <NativeBack accessibilityLabel={label} backButton dark={mode === "dark"} onSelect={onPress} style={{ width: 44, height: 44 }} />
    : <IconButton glass icon="back" label={label} onPress={onPress} />;
}

export function MaterialClose({
  onPress,
  disabled = false,
  label = "Close",
  glass = true,
}: {
  onPress(): void;
  disabled?: boolean;
  label?: string;
  glass?: boolean;
}) {
  const c = useThemeColors();
  const hud = useMapHud();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        ...(glass ? hud.chrome : { borderWidth: 1, borderColor: c.line, backgroundColor: c.card }),
        overflow: glass ? "hidden" : undefined,
        alignItems: "center",
        justifyContent: "center",
        shadowColor: c.shadow,
        shadowOpacity: glass ? 0.08 : 0,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
      })}
    >
      {glass ? <MapHudBackdrop radius={22} /> : null}
      <Text style={{ ...textStyle("heading"), color: glass ? hud.ink : c.ink }}>✕</Text>
    </Pressable>
  );
}
