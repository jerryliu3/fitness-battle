import { APP_COLORS, getAppColors, type AppColors, type ColorMode } from "./appearance";
import { stripWebProductPrefix } from "./product-routes";

/**
 * Phone-first shell shared by Expo and the web column.
 * Plain data only — no React, DOM, or native imports.
 */

export const SHELL_TAB_IDS = ["today", "arena", "you", "field"] as const;

export type ShellTabId = (typeof SHELL_TAB_IDS)[number];

export interface ShellTab {
  id: ShellTabId;
  label: string;
  /** Same path on the web column and the Expo tab navigator. */
  href: `/${ShellTabId}`;
}

export const SHELL_TABS: readonly ShellTab[] = [
  { id: "today", label: "Home", href: "/today" },
  { id: "arena", label: "Compete", href: "/arena" },
  { id: "you", label: "Progress", href: "/you" },
  { id: "field", label: "Crew", href: "/field" },
];

export function isShellTabId(
  value: string | null | undefined,
): value is ShellTabId {
  return (
    value === "today" ||
    value === "arena" ||
    value === "field" ||
    value === "you"
  );
}

export function shellTabById(id: string | null | undefined): ShellTab | null {
  if (!isShellTabId(id)) return null;
  return SHELL_TABS.find((tab) => tab.id === id) ?? null;
}

/** Match a pathname to a tab. Query strings and trailing slashes are ignored. */
export function shellTabFromPath(
  path: string | null | undefined,
): ShellTab | null {
  if (!path) return null;
  const clean = stripWebProductPrefix(path.split("?")[0] ?? "/");
  return (
    SHELL_TABS.find(
      (tab) => clean === tab.href || clean.startsWith(`${tab.href}/`),
    ) ?? null
  );
}

/** Compatibility view of the canonical light appearance, never a second palette. */
export const SHELL_COLORS = getAppColors("light");

export const SHELL_RADIUS = {
  small: 6,
  thumbnail: 10,
  control: 12,
  card: 16,
  featureCard: 24,
  sheet: 28,
  pill: 999,
} as const;

export const AMBIENT_GOLD_WASH = {
  height: 580,
  stops: [
    { offset: 0, lightAlpha: 0.23, darkAlpha: 0.13 },
    { offset: 0.26, lightAlpha: 0.1104, darkAlpha: 0.0624 },
    { offset: 0.65, lightAlpha: 0.0253, darkAlpha: 0.0143 },
    { offset: 1, lightAlpha: 0, darkAlpha: 0 },
  ],
} as const;

export function ambientGoldWashCss(mode: ColorMode | "system" = "light"): string {
  const color = (alpha: number) =>
    alpha === 0
      ? "transparent"
      : `color-mix(in srgb, var(--overtaek-brand-gold, #ffb800) ${Number((alpha * 100).toFixed(2))}%, transparent)`;
  const stops = AMBIENT_GOLD_WASH.stops.map(({ offset, lightAlpha, darkAlpha }) => {
    const pos = `${Math.round(offset * AMBIENT_GOLD_WASH.height)}px`;
    const value =
      mode === "system"
        ? `light-dark(${color(lightAlpha)}, ${color(darkAlpha)})`
        : color(mode === "dark" ? darkAlpha : lightAlpha);
    return `${value} ${pos}`;
  });
  return `linear-gradient(180deg, ${stops.join(", ")})`;
}

export function cardElevationCss(mode: ColorMode = "light"): string {
  const rgb = mode === "dark" ? "0, 0, 0" : "32, 42, 40";
  return `0 2px 4px rgba(${rgb}, 0.045), 0 7px 14px -6px rgba(${rgb}, 0.16)`;
}

/** Approved Contact + Lift B (100%) using native boxShadow with negative spread so shadow casts cleanly underneath cards. */
export const SHELL_ELEVATION = {
  light: {
    boxShadow: cardElevationCss("light"),
  },
  dark: {
    boxShadow: cardElevationCss("dark"),
  },
} as const;

export function cardElevation(mode: ColorMode = "light") {
  return SHELL_ELEVATION[mode];
}

export function cardElevationStyle(colors: Pick<AppColors, "paper">) {
  return colors.paper === APP_COLORS.dark.paper ? SHELL_ELEVATION.dark : SHELL_ELEVATION.light;
}

/** Light Home palette shared by the Portfolio chart and daily readings. */
export const HOME_HEALTH_COLORS = {
  background: SHELL_COLORS.paper,
  tile: SHELL_COLORS.card,
  border: SHELL_COLORS.line,
  text: SHELL_COLORS.ink,
  secondary: SHELL_COLORS.muted,
  accent: SHELL_COLORS.fieldTeal,
  comparison: SHELL_COLORS.secondary,
} as const;

/** Afterglow atmosphere, scoped to the existing full-screen settled-week recap. */
export const WEEK_RECAP_COLORS = {
  background: "#192f35",
  glow: "#e6b548",
  warm: "#a28745",
  sage: "#4b5d52",
  scrim: "#09191e",
  scrimOpacity: 0.48,
  text: "#f9f7ec",
  progress: "#fff1bb",
} as const;

export const SHELL_TYPE = {
  display: "Urbanist",
  body: "Urbanist",
} as const;

/** Logical pixels; tracking is in em. Adapters preserve native font scaling. */
export const SHELL_TYPOGRAPHY = {
  display: { size: 30, lineHeight: 36, weight: 700, tracking: -0.025 },
  heading: { size: 22, lineHeight: 28, weight: 600, tracking: -0.015 },
  body: { size: 15, lineHeight: 22, weight: 500, tracking: 0 },
  label: { size: 13, lineHeight: 18, weight: 600, tracking: 0.005 },
  caption: { size: 13, lineHeight: 18, weight: 500, tracking: 0.01 },
  hero: { size: 44, lineHeight: 48, weight: 700, tracking: -0.025 },
  metric: { size: 28, lineHeight: 34, weight: 600, tracking: -0.02 },
  row: { size: 17, lineHeight: 22, weight: 600, tracking: -0.01 },
  value: { size: 24, lineHeight: 28, weight: 600, tracking: -0.015 },
  support: { size: 13, lineHeight: 18, weight: 500, tracking: 0 },
  field: { size: 13, lineHeight: 18, weight: 600, tracking: 0.01 },
  nav: { size: 11, lineHeight: 15, weight: 600, tracking: 0.01 },
} as const;
export type TypographyRole = keyof typeof SHELL_TYPOGRAPHY;
export const SHELL_SECTION = { subtitleGap: 4, contentGap: 12, beforeDivider: 16, afterDivider: 12, dividerWidth: 1, dividerColor: "#d0dad7" } as const;

export const SHELL_SPACING = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, page: 18, section: 24 } as const;
export const SHELL_MOTION = { feedback: 120, transition: 220, reveal: 420 } as const;

export const SHELL_TOKENS = {
  spacing: SHELL_SPACING,
  motion: SHELL_MOTION,
  colors: SHELL_COLORS,
  radius: SHELL_RADIUS,
  type: SHELL_TYPE,
  typography: SHELL_TYPOGRAPHY,
  section: SHELL_SECTION,
} as const;

export const PERSON_ICON_PATH =
  "M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0";

export const SHELL_TAB_ICONS: Record<ShellTabId, string> = {
  today: "M3 10 12 3l9 7v10H15v-7H9v7H3Z",
  arena: "M4 21V4m0 2c5-5 11 5 16 0v9c-5 5-11-5-16 0",
  field:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M16 3a4 4 0 0 1 0 8M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  you: "M3 20h18M3 16l6-6 4 4 8-8M17 6h4v4",
};
