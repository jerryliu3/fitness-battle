import { ambientGoldWashCss, appColorVariables, cardElevationCss, getAppColors, homeHealthColors, MEDAL_GOLD, type AppColors, type AppearancePreference } from "@fitness-battle/shared";
import type { CSSProperties } from "react";

/** SVG and inline styles inherit the same CSS variables as ordinary components. */
export const colors = Object.fromEntries(Object.entries(getAppColors()).map(([name, value]) => [
  name, `var(--app-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}, ${value})`,
])) as AppColors;
export const healthColors = homeHealthColors(colors);
export const APPEARANCE_COOKIE = "fb_appearance";
export function parseAppearance(value: string | null | undefined): AppearancePreference {
  return value === "light" || value === "dark" ? value : "system";
}
export function appearanceVariables(preference: AppearancePreference): CSSProperties {
  const brand = `var(${MEDAL_GOLD.cssVar}, var(--overtaek-brand-gold-srgb))`;
  const light = appColorVariables("light", brand);
  const dark = appColorVariables("dark", brand);
  const lightShadow = cardElevationCss("light");
  const darkShadow = cardElevationCss("dark");
  return {
    "--overtaek-brand-gold-srgb": MEDAL_GOLD.srgb,
    "--overtaek-brand-gold-p3": MEDAL_GOLD.displayP3,
    colorScheme: preference === "system" ? "light dark" : preference,
    "--app-card-shadow": preference === "system" ? `light-dark(${lightShadow}, ${darkShadow})` : preference === "dark" ? darkShadow : lightShadow,
    "--app-gold-wash": ambientGoldWashCss(preference),
    "--map-hud-clear-surface": light["--app-map-hud-surface"],
    "--map-hud-clear-border": light["--app-map-hud-border"],
    "--map-hud-clear-muted": light["--app-map-hud-muted"],
    "--map-hud-clear-ink": light["--app-text-primary"],
    ...Object.fromEntries(Object.entries(light).map(([key, value]) => [key,
      preference === "system" && key.startsWith("--app-") && value !== dark[key] ? `light-dark(${value}, ${dark[key]})` : preference === "dark" ? dark[key] : value,
    ])),
  } as CSSProperties;
}
