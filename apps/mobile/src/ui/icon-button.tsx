import { MedalGoldFill } from "./medal-gold-fill";
import { useThemeColors } from "../theme";
import { Pressable, StyleSheet } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { playCue } from "../lib/haptics";
import { AppIcon } from "./app-icon";
import { MapHudBackdrop, useMapHud } from "./map-hud";

/**
 * Circular shell icon control.
 *
 * **Variant props (HUD contract — `docs/plans/glass-chrome-migration.md`):**
 * - Default (`glass={false}`): solid `card` on paper — settings, onboarding, lists.
 * - `glass`: map/compete/replay HUD over live content (`MapHudBackdrop`).
 * - `primary`: Medal Gold fill for play and other CTAs on immersive surfaces.
 * - `dotted`: lightweight Home add affordance; no fill.
 */
export function IconButton({ icon, label, onPress, disabled = false, haptic = true, primary = false, glass = false, dotted = false }: {
  icon: "back" | "forward" | "plus" | "sync" | "expand" | "edit" | "play" | "pause" | "replay"; label: string; onPress: () => void; disabled?: boolean; haptic?: boolean; primary?: boolean; glass?: boolean; dotted?: boolean;
}) {
const c=useThemeColors();
const hud=useMapHud();
const size = dotted ? 28 : 44;

  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    accessibilityState={{ disabled }} hitSlop={dotted ? 8 : undefined}
    onPress={() => { if (disabled) return; if (haptic) void playCue("light"); onPress(); }}
<<<<<<< HEAD
    style={({ pressed }) => ({
      width: size,
      height: size,
      borderRadius: size / 2,
      ...(glass && !dotted && !primary ? hud.chrome : { borderWidth: dotted ? 0 : 1, borderColor: c.line }),
      backgroundColor: dotted ? "transparent" : primary ? undefined : glass ? "transparent" : c.card,
      overflow: glass && !dotted ? "hidden" : undefined,
      alignItems: "center",
      justifyContent: "center",
      opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
    })}>
=======
    style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, borderWidth: dotted ? 0 : 1,
      borderColor: glass ? (hud.chrome?.borderColor ?? "rgba(255, 255, 255, 0.16)") : c.line,
      backgroundColor: dotted ? "transparent" : primary ? undefined : glass ? (hud.pillFill ?? hud.chrome?.backgroundColor) : c.card,
      alignItems: "center", justifyContent: "center",
      opacity: disabled ? 0.4 : pressed ? 0.65 : 1 })}>
>>>>>>> 1e1ade16 (feat(glass): Phase 1 HUD tokens, Android tab bar, paper pickers)
    {dotted && (
      <Svg width={size} height={size} viewBox="0 0 28 28" style={StyleSheet.absoluteFill} accessible={false}>
        <Circle cx={14} cy={14} r={12.75} fill="none" stroke={c.muted} strokeWidth={1.5} strokeDasharray="3.2 4.8" strokeLinecap="round" />
      </Svg>
    )}
    {primary && !dotted && <MedalGoldFill radius={22} />}
    {glass && !primary && !dotted && <MapHudBackdrop radius={22} />}
    <AppIcon name={icon} size={dotted ? 14 : 22} color={dotted ? c.muted : primary ? c.textOnAction : glass ? hud.ink : c.ink} />
  </Pressable>;
}
