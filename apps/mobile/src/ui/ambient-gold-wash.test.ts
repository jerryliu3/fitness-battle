import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AMBIENT_GOLD_WASH, getAppColors } from "@fitness-battle/shared";

vi.mock("react-native", () => ({
  useColorScheme: () => "light",
  StyleSheet: { absoluteFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  useAnimatedStyle: (fn: () => unknown) => fn(),
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Defs: "Defs",
  LinearGradient: "LinearGradient",
  Rect: "Rect",
  Stop: "Stop",
}));

import { ScopedThemeProvider } from "../appearance";
import { AmbientGoldWash } from "./ambient-gold-wash";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AmbientGoldWash", () => {
  it.each(["light", "dark"] as const)("uses 580pt canonical gold gradient stops and scrolls with scrollOffset in %s", async (mode) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const gold = getAppColors(mode).gold;
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        createElement(ScopedThemeProvider, {
          mode,
          children: createElement(AmbientGoldWash, {
            scrollOffset: { value: 120 } as never,
            pullOffset: { value: 88 } as never,
          }),
        }),
      );
    });
    const wrapper = tree.root.findByType("AnimatedView" as never);
    expect(wrapper.props.style[0].height).toBe(580);
    expect(wrapper.props.style[1]).toEqual({
      transform: [{ translateY: 44 - 120 }, { scaleY: (580 + 88) / 580 }],
    });
    const stops = tree.root.findAllByType("Stop" as never);
    expect(stops).toHaveLength(AMBIENT_GOLD_WASH.stops.length);
    for (let i = 0; i < AMBIENT_GOLD_WASH.stops.length; i++) {
      const spec = AMBIENT_GOLD_WASH.stops[i]!;
      expect(stops[i]!.props.stopColor).toBe(gold);
      expect(stops[i]!.props.stopOpacity).toBe(mode === "dark" ? spec.darkAlpha : spec.lightAlpha);
    }
    await act(async () => tree.unmount());
  });
});
