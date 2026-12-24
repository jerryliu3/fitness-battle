import { Pressable, Text } from "react-native";
import { IconButton } from "./icon-button";
import { MapHudBackdrop, useMapHud } from "./map-hud";
import { textStyle } from "./section";
export function MaterialBack({ onPress, label = "Back to events" }: { onPress(): void; label?: string }) { return <IconButton glass icon="back" label={label} onPress={onPress} />; }
export function MaterialClose({ onPress, disabled = false, label = "Close", tinted = false }: { onPress(): void; disabled?: boolean; label?: string; tinted?: boolean }) {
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
        ...hud.chrome,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
      })}
    >
      <MapHudBackdrop radius={22} tinted={tinted} />
      <Text style={{ ...textStyle("heading"), color: hud.ink }}>✕</Text>
    </Pressable>
  );
}
