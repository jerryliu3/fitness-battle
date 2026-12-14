import { createElement, useRef } from "react";
import { act, create } from "react-test-renderer";
import { expect, it, vi } from "vitest";
vi.mock("../theme", () => ({ useThemeColors: () => ({}), useAppTheme: () => ({ mode: "light", colors: {} }) }));
vi.mock("./material-panel", () => ({ MaterialPanel: "MaterialPanel" }));
vi.mock("./section", () => ({ textStyle: () => ({}) }));
vi.mock("./use-reduced-motion", () => ({ useReducedMotion: () => true }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) }));
vi.mock("react-native", () => ({ View: "View", Pressable: "Pressable", Text: "Text", useWindowDimensions: () => ({ height: animation.height }) }));
vi.mock("react-native-gesture-handler", () => {
  const makeGesture = () => {
    const gesture: Record<string, unknown> = {};
    for (const method of ["enabled", "maxPointers", "activeOffsetY", "failOffsetX", "maxDistance"]) {
      gesture[method] = () => gesture;
    }
    for (const method of ["onStart", "onUpdate", "onEnd"]) {
      gesture[method] = (callback: unknown) => { gesture[method] = callback; return gesture; };
    }
    return gesture;
  };
  return { GestureDetector: "GestureDetector", GestureHandlerRootView: "GestureRoot",
    Gesture: { Pan: makeGesture, Tap: makeGesture, Race: (...gestures: unknown[]) => gestures, Simultaneous: (...gestures: unknown[]) => gestures, Native: () => ({}) } };
});
const animation = vi.hoisted(() => ({
  height: 200,
  frame: null as number | null,
  destination: 0,
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "Sheet", ScrollView: "ScrollView" },
  useSharedValue: (value: unknown) => useRef({ value }).current,
  useAnimatedStyle: (style: () => Record<string, unknown>) => new Proxy({}, { get: (_, key) => style()[key as string] }),
  cancelAnimation: vi.fn(),
  withTiming: (value: number) => {
    animation.destination = value;
    return animation.frame ?? value;
  },
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnUI: (fn: Function, ...args: unknown[]) => fn(...args),
  scheduleOnRN: (fn: Function, ...args: unknown[]) => fn(...args),
}));
import { CompeteSheet } from "./compete-sheet";
it("keeps stops ordered and body heights nonnegative on short screens", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(createElement(CompeteSheet, { active: true, expandRequest: 0, overview: "Timeline", children: "Standings" })); });
  try {
    const sheet = () => tree.root.findByType("Sheet" as never);
    const body = () => tree.root.findByType("ScrollView" as never);
    const before = sheet().props.style[1].transform[0].translateY;
    expect(body().props.scrollEnabled).toBe(true);
    expect(body().props.style[0]).toMatchObject({ flexGrow: 0, flexShrink: 0 });
    expect(body().props.style[1].height).toBe(34);
    expect(body().props.onScroll).toBeUndefined();
    expect(sheet().props.style[1].transform[0].translateY).toBe(before);
    await act(async () => tree.root.findByProps({ accessibilityRole: "adjustable" }).props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } }));
    expect(sheet().props.style[1].transform[0].translateY).toBeLessThanOrEqual(before);
    expect(body().props.scrollEnabled).toBe(true);
    const overview = tree.root.findAllByType("View" as never).find(node => node.props.onLayout)!;
    await act(async () => overview.props.onLayout({ nativeEvent: { layout: { height: 20 } } }));
    expect(tree.root.findByType("ScrollView" as never).props.style[1].height).toBeGreaterThan(0);
    await act(async () => overview.props.onLayout({ nativeEvent: { layout: { height: 1000 } } }));
    expect(body().props.style[1].height).toBe(0);
    expect(sheet().props.style[1].transform[0].translateY).toBe(0);
  } finally { await act(async () => tree.unmount()); vi.unstubAllGlobals(); }
});

import { CompetitionSheetHeight, useCompetitionSheetHeight } from "./competition-sheet-height";
it("publishes only the collapsed height when the sheet expands", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const Probe = () => createElement("Height", { value: useCompetitionSheetHeight().minimum });
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(createElement(CompetitionSheetHeight, { children: [createElement(Probe, { key: "probe" }), createElement(CompeteSheet, { key: "sheet", active: true, expandRequest: 0, overview: "Timeline", children: "Standings" })] })); });
    expect(tree.root.findByType("Height" as never).props.value).toBe(154);
    await act(async () => tree.root.findByProps({ accessibilityRole: "adjustable" }).props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } }));
    expect(tree.root.findByType("Height" as never).props.value).toBe(154);
  } finally { if (tree) await act(async () => tree.unmount()); vi.unstubAllGlobals(); }
});


it("starts an interrupted drag at the live position and ignores layout retargets until release", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => {
      tree = create(createElement(CompeteSheet, { active: true, expandRequest: 0, overview: "Timeline", children: "Standings" }));
    });
    const offset = () => tree.root.findByType("Sheet" as never).props.style[1].transform[0].translateY;
    const [pan, tap] = tree.root.findAllByType("GestureDetector" as never)[0].props.gesture;
    animation.frame = 4; // Freeze the expanding snap partway to its destination (0).
    await act(async () => tap.onEnd({}, true));
    expect(offset()).toBe(4);

    await act(async () => {
      pan.onStart({ absoluteY: 180 });
      pan.onUpdate({ absoluteY: 180 });
    });
    expect(offset()).toBe(4);

    const overview = tree.root.findAllByType("View" as never).find(node => node.props.onLayout)!;
    await act(async () => overview.props.onLayout({ nativeEvent: { layout: { height: 20 } } }));
    expect(offset()).toBe(4);
    await act(async () => pan.onUpdate({ absoluteY: 181 }));
    expect(offset()).toBe(5);

    animation.frame = null;
    await act(async () => pan.onEnd({ velocityY: 750 }, true));
    expect(animation.destination).toBe(62);
    expect(offset()).toBe(62);
  } finally {
    animation.frame = null;
    if (tree) await act(async () => tree.unmount());
    vi.unstubAllGlobals();
  }
});

it("expands an activity report from its grip and returns to partial on Back", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  animation.height = 844;
  let tree!: ReturnType<typeof create>;
  try {
    const onIndexChange = vi.fn();
    await act(async () => {
      tree = create(createElement(CompeteSheet, {
        active: true, expandRequest: 0, bottomInset: 162, defaultIndex: 1,
        fullPageTitle: "Running", onIndexChange, children: "Activity report",
      }));
    });
    const [pan] = tree.root.findAllByType("GestureDetector" as never)[0].props.gesture;
    await act(async () => {
      pan.onStart({ absoluteY: 480 });
      pan.onUpdate({ absoluteY: 100 });
      pan.onEnd({ velocityY: -600 }, true);
    });
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    await act(async () => tree.root.findByProps({ accessibilityLabel: "Back" }).props.onPress());
    expect(onIndexChange).toHaveBeenLastCalledWith(1);
  } finally {
    if (tree) await act(async () => tree.unmount());
    animation.height = 200;
    vi.unstubAllGlobals();
  }
});
