import { describe, expect, it } from "vitest";
import { SHELL_COLORS } from "./shell";
import { APP_COLORS, BRAND_SILVER, MEDAL_GOLD, appColorVariables, colorModeForLightPreset, getAppColors, mapboxLightPresetForDate, resolveColorMode, withColorOpacity } from "./appearance";

describe("appearance foundation", () => {
  it("derives the compatibility palette from the canonical light appearance", () => {
    expect(SHELL_COLORS).toBe(APP_COLORS.light);
    for (const [key, value] of Object.entries(SHELL_COLORS)) {
      expect(getAppColors("light")[key as keyof typeof SHELL_COLORS]).toBe(value);
    }
  });
  it("uses primary charts and Polished Silver accents with matching compatibility aliases in both modes", () => {
    for (const c of Object.values(APP_COLORS)) {
      expect(c.actionPrimary).toBe(MEDAL_GOLD.srgb);
      expect(c.chartSeries).toBe(c.actionPrimary);
      expect(c.progressFill).toBe(c.actionPrimary);
      expect(c.fieldTeal).toBe(c.chartSeries);
      expect(c.fieldDeep).toBe(c.surfaceFeature);
      expect(c.accentSecondary).not.toBe(c.chartSeries);
    }
    expect(APP_COLORS.light.accentSecondary).toBe("#626a74");
    expect(APP_COLORS.dark.accentSecondary).toBe("#d7e3ec");
    expect(APP_COLORS.light.chartComparison).toBe("#79838d");
    expect(APP_COLORS.dark.chartComparison).toBe("#acbfcc");
  });
  it("projects all primary roles and aliases from one wide-gamut value", () => {
    const colors = getAppColors("dark", MEDAL_GOLD.displayP3);
    for (const role of ["actionPrimary", "chartSeries", "progressFill", "tennis", "gold", "starEmber", "fieldTeal"] as const) {
      expect(colors[role]).toBe(MEDAL_GOLD.displayP3);
    }
    expect(colors.actionTint).toBe(withColorOpacity(MEDAL_GOLD.displayP3, 0.14));
    expect(colors.actionHighlight).toBe(withColorOpacity(MEDAL_GOLD.displayP3, 0.24));
    expect(APP_COLORS.light.actionTint).toBe("#FFB80024");
    expect(APP_COLORS.light.actionHighlight).toBe("#FFB8003d");
    expect(MEDAL_GOLD.srgbHex).toBe("FFB800");
    expect(MEDAL_GOLD.cssValue).toBe(`var(${MEDAL_GOLD.cssVar}, #FFB800)`);
    expect(colors.podiumGold).toBe(APP_COLORS.dark.podiumGold);
    expect(colors.accentSecondary).toBe(APP_COLORS.dark.accentSecondary);
    expect(appColorVariables("dark", MEDAL_GOLD.displayP3)["--app-field-teal"]).toBe(MEDAL_GOLD.displayP3);
    expect(appColorVariables("dark", MEDAL_GOLD.displayP3)["--app-action-tint"]).toBe(colors.actionTint);
  });
  it("resolves system and manual preferences with a stable fallback", () => {
    expect(resolveColorMode("system", "dark")).toBe("dark");
    expect(resolveColorMode("system", null)).toBe("light");
    expect(resolveColorMode("light", "dark")).toBe("light");
    expect(resolveColorMode("dark", "light")).toBe("dark");
  });
  it("keeps action foregrounds invariant and publishes matching namespaced variables", () => {
    expect(APP_COLORS.dark.textOnAction).toBe(APP_COLORS.light.textOnAction);
    expect(APP_COLORS.dark.actionPrimary).toBe(APP_COLORS.light.actionPrimary);
    expect(APP_COLORS.dark.brandSilver).toBe(BRAND_SILVER);
    expect(APP_COLORS.light.brandSilver).toBe(BRAND_SILVER);
    expect(APP_COLORS.dark.participantComparison).toBe(BRAND_SILVER);
    expect(APP_COLORS.light.participantPrimary).toBe(MEDAL_GOLD.srgb);
    expect(APP_COLORS.dark.textPrimary).not.toBe(APP_COLORS.light.textPrimary);
    expect(Object.keys(appColorVariables("dark"))).toEqual(Object.keys(appColorVariables("light")));
    expect(appColorVariables("dark")["--ink"]).toBe("var(--app-text-primary)");
    expect(appColorVariables("dark")["--app-surface-card"]).toBe(APP_COLORS.dark.surfaceCard);
  });
  it("maps device-local clock hours cleanly to dawn, day, dusk, and night presets", () => {
    expect(mapboxLightPresetForDate(new Date(2026, 9, 21, 5, 30))).toBe("dawn");
    expect(mapboxLightPresetForDate(new Date(2026, 9, 21, 12, 0))).toBe("day");
    expect(mapboxLightPresetForDate(new Date(2026, 9, 21, 17, 45))).toBe("dusk");
    expect(mapboxLightPresetForDate(new Date(2026, 9, 21, 21, 0))).toBe("night");
    expect(mapboxLightPresetForDate(new Date(2026, 9, 21, 3, 15))).toBe("night");
    // Explicit IANA timeZone resolves lighting in that zone rather than device local time.
    expect(mapboxLightPresetForDate(new Date("2026-10-21T10:30:00Z"), "America/New_York")).toBe("dawn");
    expect(mapboxLightPresetForDate(new Date("2026-10-21T16:00:00Z"), "America/New_York")).toBe("day");
    expect(mapboxLightPresetForDate(new Date("2026-10-21T22:00:00Z"), "America/New_York")).toBe("dusk");
    expect(mapboxLightPresetForDate(new Date("2026-10-22T02:00:00Z"), "America/New_York")).toBe("night");
  });
});

it("keeps shared control foregrounds readable in both appearances", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255)
      .map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
    return r!*.2126 + g!*.7152 + b!*.0722;
  };
  for (const c of Object.values(APP_COLORS)) {
    for (const [foreground, background] of [[c.card,c.textPrimary], [c.textOnAction,c.actionPrimary], [c.textOnError,c.statusError], [c.textPrimary,c.surfaceCard], [c.textPrimary,c.accentSecondarySoft], [c.textSecondary,c.surfaceCanvas], [c.textOnFeature,c.surfaceFeature], [c.segmentSelectedText,c.segmentSelected], [c.segmentInactiveText,c.segmentTrack]]) {
      const [a,b] = [luminance(foreground!),luminance(background!)].sort((a,b)=>b-a);
      expect((a!+.05)/(b!+.05)).toBeGreaterThanOrEqual(4.5);
    }
  }
  // Clear Glass map HUD (#ffffffbf) maintains AA contrast for ink and mapHudMuted over dark or light terrain.
  const compositeOver = (fgHex: string, bgRgb: [number, number, number]) => {
    const a = parseInt(fgHex.slice(7, 9) || "ff", 16) / 255;
    const rgb = [1, 3, 5].map((i, idx) => Math.round(parseInt(fgHex.slice(i, i + 2), 16) * a + bgRgb[idx]! * (1 - a)));
    return `#${rgb.map(v => v.toString(16).padStart(2, "0")).join("")}`;
  };
  for (const backdrop of [[0, 0, 0], [255, 255, 255]] as [number, number, number][]) {
    const surface = compositeOver(APP_COLORS.light.mapHudSurface, backdrop);
    for (const fg of [APP_COLORS.light.textPrimary, APP_COLORS.light.mapHudMuted]) {
      const [a, b] = [luminance(fg), luminance(surface)].sort((a, b) => b - a);
      expect((a! + 0.05) / (b! + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  }
  // Canonical brandSilver meets ≥3:1 WCAG non-text contrast on light and dark neutral surfaces.
  for (const c of Object.values(APP_COLORS)) {
    for (const surface of [c.surfaceCanvas, c.surfaceCard]) {
      const [a, b] = [luminance(c.brandSilver), luminance(surface)].sort((x, y) => y - x);
      expect((a! + 0.05) / (b! + 0.05)).toBeGreaterThanOrEqual(3);
    }
  }
});

it("maps Mapbox lighting presets to foreground contrast color modes", () => {
  expect(colorModeForLightPreset("dawn")).toBe("light");
  expect(colorModeForLightPreset("day")).toBe("light");
  expect(colorModeForLightPreset("dusk")).toBe("dark");
  expect(colorModeForLightPreset("night")).toBe("dark");
});

it("resolves Mapbox lighting presets in an explicit timezone", () => {
  expect(mapboxLightPresetForDate(new Date("2026-10-21T10:30:00Z"), "America/New_York")).toBe("dawn");
  expect(mapboxLightPresetForDate(new Date("2026-10-21T16:00:00Z"), "America/New_York")).toBe("day");
  expect(mapboxLightPresetForDate(new Date("2026-10-21T22:00:00Z"), "America/New_York")).toBe("dusk");
  expect(mapboxLightPresetForDate(new Date("2026-10-22T02:00:00Z"), "America/New_York")).toBe("night");
});
