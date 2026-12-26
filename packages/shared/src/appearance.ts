import medalGold from "./brand-gold.json";

export const MEDAL_GOLD = Object.freeze({
  srgb: medalGold.srgb,
  srgbHex: medalGold.srgb.slice(1),
  displayP3Channels: Object.freeze(medalGold.displayP3),
  displayP3: `color(display-p3 ${medalGold.displayP3.join(" ")})`,
  iosColorName: medalGold.iosColorName,
  cssVar: "--overtaek-brand-gold",
  cssValue: `var(--overtaek-brand-gold, ${medalGold.srgb})`,
});

/** Canonical cool silver shared across light and dark modes (≥3:1 non-text contrast on all neutral surfaces). */
export const BRAND_SILVER = "#868f9a";

/** Derive an alpha-tinted color string that works in both native sRGB and web CSS var/P3 modes. */
export function withColorOpacity(color: string, opacity: number): string {
  const clamped = Math.max(0, Math.min(1, opacity));
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    return `${color}${Math.round(clamped * 255).toString(16).padStart(2, "0")}`;
  }
  return `color-mix(in srgb, ${color} ${Math.round(clamped * 100)}%, transparent)`;
}

/** Platform-independent semantic color contract. Components never select palette names. */
export type ColorMode = "light" | "dark";
export type AppearancePreference = ColorMode | "system";
export type MapboxLightPreset = "dawn" | "day" | "dusk" | "night";

export const REPLAY_LIGHT_PRESET_DWELL_MS = 380;

const hourFormatters = new Map<string, Intl.DateTimeFormat>();

function hourFormatterForZone(timeZone: string): Intl.DateTimeFormat | null {
  let formatter = hourFormatters.get(timeZone);
  if (formatter) return formatter;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    });
    if (hourFormatters.size >= 32) hourFormatters.clear();
    hourFormatters.set(timeZone, formatter);
    return formatter;
  } catch {
    return null;
  }
}

/** Local or zoned clock light preset for Mapbox Standard (independent of UI theme). */
export function mapboxLightPresetForDate(now: Date = new Date(), timeZone?: string): MapboxLightPreset {
  let hour = now.getHours();
  if (timeZone) {
    const formatter = hourFormatterForZone(timeZone);
    if (formatter) {
      const parsed = Number(formatter.formatToParts(now).find((part) => part.type === "hour")?.value);
      if (Number.isFinite(parsed)) hour = parsed % 24;
    }
  }
  if (hour >= 5 && hour < 7) return "dawn";
  if (hour >= 7 && hour < 17) return "day";
  if (hour >= 17 && hour < 19) return "dusk";
  return "night";
}

/** Contrast color mode matched to Mapbox Standard lighting brightness (independent of system theme). */
export function colorModeForLightPreset(preset: MapboxLightPreset): ColorMode {
  return preset === "day" || preset === "dawn" ? "light" : "dark";
}

function medalGoldRoles(gold: string) {
  return {
    actionPrimary: gold,
    chartSeries: gold,
    progressFill: gold,
    actionTint: withColorOpacity(gold, 0.14),
    actionHighlight: withColorOpacity(gold, 0.24),
  };
}

const light = {
  ...medalGoldRoles(MEDAL_GOLD.srgb),
  textPrimary: "#142b3b", textSecondary: "#637482", textOnAction: "#142b3b",
  actionPressed: "#dfb237", actionSoft: "#fff5d1",
  accentSecondary: "#626a74", accentSecondarySoft: "#e9eff2",
  surfaceCanvas: "#f8f9f6", surfaceCard: "#ffffff", surfaceNavigation: "#ffffff",
  surfaceFeature: "#637580", textOnFeature: "#ffffff", textOnFeatureMuted: "#ffffff",
  surfaceInverse: "#142b3b", textOnInverse: "#ffffff",
  borderSubtle: "#e3e9e7", divider: "#d0dad7",
  segmentTrack: "#e9eef0", segmentSelected: "#ffffff", segmentSelectedBorder: "#dfe5e7",
  segmentSelectedText: "#142b3b", segmentInactiveText: "#53636f",
  chartComparison: "#79838d",
  statusSuccess: "#24765c", statusSuccessSoft: "#e9f5ee", statusError: "#b93c3c",
  statusErrorSoft: "#fbeceb", textOnError: "#ffffff", overlay: "#142b3b80", shadow: "#000000",
  mapHudSurface: "#ffffffbf", mapHudBorder: "#ffffffef", mapHudMuted: "#354a57",
  focusRing: "#626a74", white: "#ffffff",
};

type SemanticColors = { readonly [K in keyof typeof light]: string };
const dark: SemanticColors = {
  ...medalGoldRoles(MEDAL_GOLD.srgb),
  textPrimary: "#f4f6f9", textSecondary: "#9ba3b4", textOnAction: "#142b3b",
  actionPressed: "#dfb237", actionSoft: "#4a4128",
  accentSecondary: "#d7e3ec", accentSecondarySoft: "#20232c",
  surfaceCanvas: "#0b0c10", surfaceCard: "#15171d", surfaceNavigation: "#20232c",
  surfaceFeature: "#20232c", textOnFeature: "#f4f6f9", textOnFeatureMuted: "#9ba3b4",
  surfaceInverse: "#142b3b", textOnInverse: "#ffffff",
  borderSubtle: "#272b36", divider: "#363c4b",
  segmentTrack: "#2a3842", segmentSelected: "#43535e", segmentSelectedBorder: "#52616b",
  segmentSelectedText: "#f4f6f7", segmentInactiveText: "#b3bfc6",
  chartComparison: "#acbfcc",
  statusSuccess: "#8ccdab", statusSuccessSoft: "#203d33", statusError: "#f09c98",
  statusErrorSoft: "#462d32", textOnError: "#142b3b", overlay: "#00000099", shadow: "#000000",
  mapHudSurface: "#141413b8", mapHudBorder: "#ffffff33", mapHudMuted: "#ffffffbf",
  focusRing: "#d7e3ec", white: "#ffffff",
};

function withCompatibility(c: SemanticColors) {
  return Object.freeze({ ...c,
    brandGold: c.actionPrimary, brandSilver: BRAND_SILVER,
    participantPrimary: c.actionPrimary, participantComparison: BRAND_SILVER,
    podiumGold: MEDAL_GOLD.srgb, podiumSilver: "#9fa5af", podiumBronze: "#cd7f32",
    ink: c.textPrimary, muted: c.textSecondary, paper: c.surfaceCanvas, card: c.surfaceCard,
    line: c.borderSubtle, soft: c.accentSecondarySoft, secondary: c.chartComparison,
    tennis: c.actionPrimary, gold: c.actionPrimary, starEmber: c.actionPrimary,
    plum: c.textPrimary, plumDeep: c.surfaceInverse,
    green: c.statusSuccess, greenSoft: c.statusSuccessSoft,
    /** Compatibility names for chart/feature chrome; geographic scenery has its own palette. */
    fieldTeal: c.chartSeries, fieldDeep: c.surfaceFeature,
  });
}
export const APP_COLORS = Object.freeze({ light: withCompatibility(light), dark: withCompatibility(dark) });
export type AppColors = typeof APP_COLORS.light;
export function resolveColorMode(preference: AppearancePreference, system: ColorMode | null | undefined): ColorMode {
  return preference === "system" ? system ?? "light" : preference;
}
export function getAppColors(mode: ColorMode = "light", medalGold?: string): AppColors {
  if (medalGold === undefined) return APP_COLORS[mode];
  return withCompatibility({ ...(mode === "dark" ? dark : light), ...medalGoldRoles(medalGold) });
}
export function homeHealthColors(c: AppColors) {
  return { background: c.paper, tile: c.card, border: c.line, text: c.ink,
    secondary: c.muted, accent: c.chartSeries, comparison: c.chartComparison };
}

/** Web publishes this mapping from shared tokens; no parallel CSS palette to maintain. */
export function appColorVariables(mode: ColorMode, medalGold?: string): Record<string, string> {
  const c = getAppColors(mode, medalGold);
  const variables = Object.fromEntries(Object.entries(c).map(([name, value]) => [
    `--app-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`, value,
  ]));
  const aliases: Record<string, string> = {
    danger: "status-error", red: "status-error", ink: "text-primary", muted: "text-secondary", paper: "surface-canvas", card: "surface-card",
    line: "border-subtle", lime: "action-primary", "lime-deep": "action-pressed",
    accent: "accent-secondary", "accent-soft": "accent-secondary-soft", green: "status-success", "green-soft": "status-success-soft",
    gold: "gold", soft: "soft", "ot-secondary": "chart-comparison", "action-primary": "action-primary",
    "action-soft": "action-soft", "field-deep": "surface-feature", "field-teal": "chart-series", teal: "chart-series",
  };
  for (const [alias, role] of Object.entries(aliases)) variables[`--${alias}`] = `var(--app-${role})`;
  return variables;
}
