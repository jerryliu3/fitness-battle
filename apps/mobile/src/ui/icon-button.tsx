import { MedalGoldFill } from "./medal-gold-fill";
import { useThemeColors } from "../theme";
import { Pressable } from "react-native";
import { playCue } from "../lib/haptics";
import { AppIcon } from "./app-icon";
import { MapHudBackdrop, useMapHud } from "./map-hud";


export function IconButton({ icon, label, onPress, disabled = false, haptic = true, primary = false, glass = false, dotted = false }: {
  icon: "back" | "forward" | "plus" | "sync" | "expand" | "edit" | "play" | "pause" | "replay"; label: string; onPress: () => void; disabled?: boolean; haptic?: boolean; primary?: boolean; glass?: boolean; dotted?: boolean;
}) {
const c=useThemeColors();
const hud=useMapHud();
const size = dotted ? 28 : 44;

  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    accessibilityState={{ disabled }} hitSlop={dotted ? 8 : undefined}
    onPress={() => { if (disabled) return; if (haptic) void playCue("light"); onPress(); }}
    style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, borderWidth: dotted ? 1.5 : 1,
      borderStyle: dotted ? "dotted" : "solid",
      borderColor: dotted ? c.muted : glass ? (hud.chrome?.borderColor ?? "rgba(255, 255, 255, 0.16)") : c.line,
      backgroundColor: dotted ? "transparent" : primary ? undefined : glass ? (hud.chrome?.backgroundColor ?? "rgba(20, 20, 19, 0.72)") : c.card,
      alignItems: "center", justifyContent: "center",
      opacity: disabled ? 0.4 : pressed ? 0.65 : 1 })}>
    {primary && !dotted && <MedalGoldFill radius={22} />}
    {glass && !primary && !dotted && <MapHudBackdrop radius={22} />}
    <AppIcon name={icon} size={dotted ? 14 : 22} color={dotted ? c.muted : primary ? c.textOnAction : glass ? hud.ink : c.ink} />
  </Pressable>;
}
