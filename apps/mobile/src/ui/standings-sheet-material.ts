import { useThemeColors } from "../theme";

/** Material fallback for standings / wave overlays on the compete field. */
export function useStandingsSheetMaterial() {
  const c = useThemeColors();
  return {
    fallbackColor: c.mapHudSurface,
    borderColor: c.mapHudBorder,
  };
}
