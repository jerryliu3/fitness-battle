import { Pressable, Text } from "react-native";
import { useThemeColors } from "../theme";
import { IconButton } from "./icon-button";
import { MapHudBackdrop, useMapHud } from "./map-hud";
import { textStyle } from "./section";
export function MaterialBack({ onPress, label = "Back to events" }: { onPress(): void; label?: string }) { return <IconButton glass icon="back" label={label} onPress={onPress} />; }
export function MaterialClose({
  onPress,
  disabled = false,
  label = "Close",
  tinted = false,
  glass = true,
}: {
  onPress(): void;
  disabled?: boolean;
  label?: string;
  tinted?: boolean;
  /** HUD glass over map/field; use `false` on paper sheets (e.g. sync review). */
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
        opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
      })}
    >
      {glass ? <MapHudBackdrop radius={22} tinted={tinted} /> : null}
      <Text style={{ ...textStyle("heading"), color: glass ? hud.ink : c.ink }}>✕</Text>
    </Pressable>
  );
}
