import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  finish: null as null | ((result: { finished: boolean }) => void),
  animations: [] as { toValue: number; duration: number }[],
}));
vi.mock("react-native", () => ({useColorScheme: () => "light",
  Animated: {
    add: () => 0,
    Value: class {
      setValue() {}
      stopAnimation() {}
      interpolate() {
        return 0;
      }
    },
    View: "AnimatedView",
    createAnimatedComponent: (component: unknown) => component,
    timing: (_: unknown, config: { toValue: number; duration: number }) => {
      mock.animations.push(config);
      return ({
      start: (callback: typeof mock.finish) => {
        mock.finish = callback;
      },
      stop() {},
      });
    },
  },
  ActivityIndicator: "ActivityIndicator",
  Easing: {
    in: (value: unknown) => value,
    out: (value: unknown) => value,
    cubic: "cubic",
  },
  PanResponder: { create: (handlers: unknown) => ({ panHandlers: handlers }) },
  BackHandler: { addEventListener: () => ({ remove() {} }) },
  useWindowDimensions: () => ({ height: 844, width: 390 }),
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Modal: "Modal",
  Platform: { OS: "ios" },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Text: "Text",
  View: "View",
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaView: "SafeAreaView",
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));
vi.mock("./app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("./icon-button", () => ({ IconButton: "IconButton" }));
vi.mock("./use-reduced-motion", () => ({ useReducedMotion: () => false }));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn() }));
import { FocusButton, FocusSegments, FocusSheet } from "./focus";
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.unstubAllGlobals();
});

it("retains the button label and blocks presses while busy", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onPress = vi.fn();
  const props = { label: "Save contract", onPress };
  await act(async () => { renderer = create(createElement(FocusButton, { ...props, busy: true })); });
  const button = () => renderer.root.findByType("Pressable" as never);
  expect(button().props.accessibilityState).toEqual({ disabled: true, busy: true });
  expect(button().findByType("Text" as never).props.children).toBe(props.label);
  button().props.onPress();
  expect(onPress).not.toHaveBeenCalled();
  await act(async () => renderer.update(createElement(FocusButton, props)));
  button().props.onPress();
  expect(onPress).toHaveBeenCalledOnce();
});

it("moves a single selection highlight between measured segments", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onChange = vi.fn();
  const options = [{ value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "year", label: "Year" }];
  await act(async () => { renderer = create(createElement(FocusSegments, { label: "Range", options, value: "week", onChange })); });
  const group = () => renderer.root.findAllByType("View" as never).find(node => node.props.accessibilityRole === "tablist")!;
  await act(async () => group().props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
  await act(async () => renderer.root.findAllByType("Pressable" as never)[2]!.props.onPress());
  expect(onChange).toHaveBeenCalledExactlyOnceWith("year");
  await act(async () => renderer.update(createElement(FocusSegments, { label: "Range", options, value: "year", onChange })));
  expect(renderer.root.findAllByType("AnimatedView" as never)).toHaveLength(1);
  expect(mock.animations.at(-1)).toMatchObject({ toValue: 196, duration: 240 });
});

it("uses neutral soft-inset surface tokens for segments in both regular and compact sizes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { APP_COLORS } = await import("@fitness-battle/shared");
  const onChange = vi.fn();
  const options = [{ value: "a", label: "Open" }, { value: "b", label: "GPS Tracked" }];
  await act(async () => {
    renderer = create(createElement(FocusSegments, { label: "Track", options, value: "a", onChange, compact: true }));
  });
  const tablist = renderer.root.findAllByType("View" as never).find((n) => n.props.accessibilityRole === "tablist")!;
  await act(async () => tablist.props.onLayout({ nativeEvent: { layout: { width: 200 } } }));
  const flatten = (s: unknown): Record<string, unknown> => Object.assign({}, ...(Array.isArray(s) ? s.flat(Infinity) : [s]).filter(Boolean));
  const trackStyle = flatten(tablist.props.style);
  expect(trackStyle.backgroundColor).toBe(APP_COLORS.light.segmentTrack);
  const thumbStyle = flatten(renderer.root.findByType("AnimatedView" as never).props.style);
  expect(thumbStyle.backgroundColor).toBe(APP_COLORS.light.segmentSelected);
  expect(thumbStyle.borderColor).toBe(APP_COLORS.light.segmentSelectedBorder);
  const texts = renderer.root.findAllByType("Text" as never);
  expect(flatten(texts[0]!.props.style).color).toBe(APP_COLORS.light.segmentSelectedText);
  expect(flatten(texts[1]!.props.style).color).toBe(APP_COLORS.light.segmentInactiveText);
});
describe("native detail sheet", () => {
  it("retains report content through exit when its parent clears the selected panel", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const onClose = vi.fn();
    const onClosed = vi.fn();
    await act(async () => {
      renderer = create(
        createElement(
          FocusSheet,
          { open: true, title: "Report an issue", onClose, onClosed },
          "Report form",
        ),
      );
    });
    await act(async () => {
      renderer.update(
        createElement(
          FocusSheet,
          { open: false, title: "Delete account", onClose, onClosed },
          "Type DELETE",
        ),
      );
    });
    expect(JSON.stringify(renderer.toJSON())).toContain("Report form");
    expect(JSON.stringify(renderer.toJSON())).not.toContain("Type DELETE");
    expect(renderer.root.findByType("Modal" as never).props.visible).toBe(true);
    await act(async () => mock.finish?.({ finished: true }));
    expect(renderer.root.findByType("Modal" as never).props.visible).toBe(
      false,
    );
    expect(onClosed).not.toHaveBeenCalled();
    await act(async () => renderer.root.findByType("Modal" as never).props.onDismiss());
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});


it("dismisses sheets downward, yields to scrolled content and keeps accessibility dismissal", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onClose = vi.fn();
  await act(async () => { renderer = create(createElement(FocusSheet, { open: true, title: "Your activity", onClose })); });
  const surface = renderer.root.findByProps({ accessibilityLabel: "Dismiss sheet" });
  const gesture = { dx: 0, dy: 120, vy: 0.2, numberActiveTouches: 1, y0: 700 };
  const captures = (change = {}) => surface.props.onMoveShouldSetPanResponderCapture({}, { ...gesture, ...change });
  expect(captures()).toBe(true);
  expect(captures({ dx: 130 })).toBe(false);
  expect(captures({ dy: -120 })).toBe(false);
  expect(captures({ numberActiveTouches: 2 })).toBe(false);
  const scroll = renderer.root.findByType("ScrollView" as never);
  await act(async () => scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 80 } } }));
  expect(captures()).toBe(true); // Scrolling content cannot take the handle gesture.
  expect(renderer.root.findByType("SafeAreaView" as never).props.onMoveShouldSetPanResponderCapture).toBeUndefined();
  await act(async () => surface.props.onPanResponderRelease({}, gesture));
  expect(onClose).toHaveBeenCalledTimes(1);
  await act(async () => renderer.root.findByType("SafeAreaView" as never).props.onAccessibilityEscape());
  expect(onClose).toHaveBeenCalledTimes(2);
  expect(renderer.root.findAllByType("Pressable" as never).some(node => node.props.accessibilityLabel === "Close dialog")).toBe(false);
});

it("springs a short drag back, but dismisses a deliberate downward flick", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onClose = vi.fn();
  await act(async () => { renderer = create(createElement(FocusSheet, { open: true, title: "Activity", onClose })); });
  const surface = renderer.root.findByProps({ accessibilityLabel: "Dismiss sheet" });
  await act(async () => surface.props.onPanResponderRelease({}, { dy: 20, vy: 0.1 }));
  expect(onClose).not.toHaveBeenCalled();
  expect(mock.animations.at(-1)).toMatchObject({ toValue: 0, duration: 180 });
  await act(async () => surface.props.onPanResponderRelease({}, { dy: 30, vy: 1 }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("keeps full-screen map drags inside the map and permits header dismissal", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await act(async () => { renderer = create(createElement(FocusSheet, { open: true, title: "Your route", onClose: vi.fn(), fullScreen: true })); });
  const surface = renderer.root.findByProps({ accessibilityLabel: "Dismiss full screen" });
  const gesture = { dx: 0, dy: 120, numberActiveTouches: 1, y0: 400 };
  const safeSheet = renderer.root.findByType("SafeAreaView" as never);
  expect(safeSheet.props.onMoveShouldSetPanResponderCapture).toBeUndefined();
  expect(safeSheet.props.edges).toEqual([]);
  expect(safeSheet.props.style).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ paddingBottom: 34 }),
      expect.objectContaining({ paddingTop: 44, maxHeight: "100%" }),
    ]),
  );
  expect(surface.props.onMoveShouldSetPanResponderCapture({}, { ...gesture, y0: 60 })).toBe(true);
});
