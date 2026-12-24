import { useMemo } from "react";
import { View } from "react-native";
import { MaterialPanel } from "./material-panel";
import { useThemeColors, useAppTheme } from "../theme";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

/** Semantic ink/chrome tokens for controls floating over maps and fields (`mapHud*` in shared appearance). */
export function useMapHud() {
  const { mode, colors } = useAppTheme();
  const fallback = useThemeColors();
  const palette = colors ?? fallback;
  const light = mode === "light";
  return useMemo(
    () => ({
      light,
      surface: { backgroundColor: palette?.mapHudSurface, borderColor: palette?.mapHudBorder, borderWidth: 1 } as
        | { backgroundColor: string; borderColor: string; borderWidth: number }
        | undefined,
      /** Dark HUD pill fill; prefer over hardcoded `rgba(20, 20, 19, …)` in feature code. */
      pillFill: palette?.mapHudSurface,
      chrome: { backgroundColor: "transparent", borderColor: palette?.mapHudBorder, borderWidth: 1 } as
        | { backgroundColor: string; borderColor: string; borderWidth: number }
        | undefined,
      ink: light ? palette?.ink : palette?.white,
      muted: palette?.mapHudMuted,
      accent: light ? palette?.ink : palette?.tennis,
    }),
    [light, palette?.mapHudSurface, palette?.mapHudBorder, palette?.ink, palette?.white, palette?.mapHudMuted, palette?.tennis],
  );
}

/**
 * Rounded HUD background: `MaterialPanel` (native blur on iOS when available) plus optional `mapHudSurface` tint in light mode.
 * Web parity uses `--map-hud-*` in CSS. See `docs/plans/glass-chrome-migration.md`.
 */
export function MapHudBackdrop({ radius, tinted = false }: { radius: number; tinted?: boolean }) {
  const { mode, colors } = useAppTheme();
  const fallback = useThemeColors();
  const palette = colors ?? fallback;
  return (
    <View pointerEvents="none" accessible={false} style={[FILL, { borderRadius: radius, overflow: "hidden" }]}>
      <MaterialPanel style={FILL} fallbackColor={tinted ? palette?.mapHudSurface : palette?.card} cornerRadius={radius} />
      {mode === "light" || tinted ? <View style={[FILL, { backgroundColor: palette?.mapHudSurface }]} /> : null}
    </View>
  );
}
