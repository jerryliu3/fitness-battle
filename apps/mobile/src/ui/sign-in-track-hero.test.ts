import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { APP_COLORS } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  reduced: false,
  active: true,
  mode: "light" as "light" | "dark",
}));

vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
}));
vi.mock("../theme", () => ({
  useAppTheme: () => ({ mode: mock.mode, colors: APP_COLORS[mock.mode] }),
  useThemeColors: () => APP_COLORS[mock.mode],
}));
vi.mock("./section", () => ({
  AppText: (props: Record<string, unknown>) => createElement("Text", props, props.children as never),
}));
vi.mock("./use-reduced-motion", () => ({ useReducedMotion: () => mock.reduced }));
vi.mock("./use-scene-active", () => ({ useSceneActive: () => mock.active }));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  Easing: { linear: "linear", out: () => "out", cubic: "cubic" },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (read: () => unknown) => read(),
  withTiming: vi.fn((value: number) => value),
  withRepeat: vi.fn((value: number) => value),
  cancelAnimation: vi.fn(),
}));

import { withRepeat } from "react-native-reanimated";
import { SignInTrackBackdrop, SignInTrackHero } from "./sign-in-track-hero";

afterEach(() => {
  mock.reduced = false;
  mock.active = true;
  mock.mode = "light";
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("renders 6 stadium lanes, overtaking racers, crest tile, and live indicator without redundant wordmark text", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let backdrop!: ReturnType<typeof create>;
  let hero!: ReturnType<typeof create>;
  await act(async () => {
    backdrop = create(createElement(SignInTrackBackdrop));
    hero = create(createElement(SignInTrackHero));
  });

  expect(backdrop.root.findAllByType("SvgPath" as never)).toHaveLength(6);
  expect(backdrop.root.findAllByType("SvgRadialGradient" as never)).toHaveLength(1);
  expect(backdrop.root.findAllByType("AnimatedView" as never).length).toBeGreaterThan(20);
  expect(withRepeat).toHaveBeenCalledTimes(2);

  const heroPaths = hero.root.findAllByType("SvgPath" as never);
  expect(heroPaths).toHaveLength(2);
  const heroText = hero.root
    .findAllByType("Text" as never)
    .map((node) => [node.props.children].flat().join(""))
    .join(" ");
  expect(heroText).toContain("Chase rivals · Race your level");
  expect(heroText.toLowerCase()).not.toContain("overtaek");

  await act(async () => {
    backdrop.unmount();
    hero.unmount();
  });
});

it("pauses track and pulse loops when reduced motion is enabled and adapts to dark mode", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mock.reduced = true;
  mock.mode = "dark";
  let backdrop!: ReturnType<typeof create>;
  let hero!: ReturnType<typeof create>;
  await act(async () => {
    backdrop = create(createElement(SignInTrackBackdrop));
    hero = create(createElement(SignInTrackHero));
  });

  expect(withRepeat).not.toHaveBeenCalled();
  const crestPaths = hero.root.findAllByType("SvgPath" as never);
  expect(crestPaths[0]!.props.fill).toBe(APP_COLORS.dark.ink);
  expect(crestPaths[1]!.props.fill).toBe(APP_COLORS.dark.tennis);

  await act(async () => {
    backdrop.unmount();
    hero.unmount();
  });
});
