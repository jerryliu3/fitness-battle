import { describe, expect, it } from "vitest";
import { APP_COLORS } from "./appearance";
import {
  AMBIENT_GOLD_WASH,
  cardElevation,
  cardElevationCss,
  cardElevationStyle,
  SHELL_COLORS,
  SHELL_ELEVATION,
  SHELL_TABS,
  SHELL_TAB_IDS,
  shellTabById,
  shellTabFromPath,
} from "./shell";

describe("phone shell", () => {
  it("names the four product tabs in order", () => {
    expect(SHELL_TABS.map((tab) => tab.id)).toEqual([...SHELL_TAB_IDS]);
    expect(SHELL_TABS.map((tab) => tab.label)).toEqual([
      "Home",
      "Compete",
      "Progress",
      "Crew",
    ]);
    expect(new Set(SHELL_TABS.map((tab) => tab.href)).size).toBe(4);
  });

  it("resolves a tab from its path and ignores a sheet query", () => {
    expect(shellTabFromPath("/arena")?.id).toBe("arena");
    expect(shellTabFromPath("/app/arena")?.id).toBe("arena");
    expect(shellTabFromPath("/you/")?.id).toBe("you");
    expect(shellTabFromPath("/field?sheet=crew")?.id).toBe("field");
    expect(shellTabFromPath("/onboarding")).toBeNull();
    expect(shellTabById("today")?.href).toBe("/today");
    expect(shellTabById("board")).toBeNull();
  });

  it("keeps the Everyday Club navy, yellow, canvas, and Ember tokens", () => {
    expect(SHELL_COLORS.plum).toBe("#142b3b");
    expect(SHELL_COLORS.tennis).toBe("#FFB800");
    expect(SHELL_COLORS.paper).toBe("#f8f9f6");
    expect(SHELL_COLORS.starEmber).toBe("#FFB800");
  });

  it("provides subtle light and dark card elevation tokens and ambient gold wash specs", () => {
    expect(cardElevation("light")).toEqual(SHELL_ELEVATION.light);
    expect(cardElevation("dark")).toEqual(SHELL_ELEVATION.dark);
    expect(SHELL_ELEVATION.light.boxShadow).toBe(cardElevationCss("light"));
    expect(SHELL_ELEVATION.dark.boxShadow).toBe(cardElevationCss("dark"));
    expect(cardElevationStyle(APP_COLORS.light)).toEqual(SHELL_ELEVATION.light);
    expect(cardElevationStyle(APP_COLORS.dark)).toEqual(SHELL_ELEVATION.dark);
    expect(cardElevationCss("light")).toBe("0 2px 4px rgba(32, 42, 40, 0.045), 0 7px 14px -6px rgba(32, 42, 40, 0.16)");
    expect(cardElevationCss("dark")).toBe("0 2px 4px rgba(0, 0, 0, 0.045), 0 7px 14px -6px rgba(0, 0, 0, 0.16)");
    expect(AMBIENT_GOLD_WASH.height).toBe(580);
    expect(AMBIENT_GOLD_WASH.stops).toHaveLength(4);
  });
});
