import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRaceCourse } from "@fitness-battle/shared";

vi.mock("react-native", () => ({
  View: "View",
  Pressable: "Pressable",
  PanResponder: { create: (handlers: unknown) => ({ panHandlers: handlers }) },
  Animated: {
    View: "AnimatedView",
    Value: class {
      constructor(public value: number) {}
      setValue(next: number) {
        this.value = next;
      }
    },
    timing: (_val: unknown, _cfg: unknown) => ({
      start: (cb?: () => void) => cb?.(),
      stop: () => {},
    }),
  },
  Easing: { out: (fn: unknown) => fn, cubic: (x: number) => x },
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  G: "G",
  Line: "Line",
  Path: "Path",
  Rect: "Rect",
}));
vi.mock("../lib/haptics", () => ({ playCue: vi.fn() }));
vi.mock("./use-reduced-motion", () => ({ useReducedMotion: () => true }));
vi.mock("./map-hud", () => ({
  MapHudBackdrop: "MapHudBackdrop",
  useMapHud: () => ({ light: true, ink: "#111", muted: "#666", chrome: {} }),
}));

import { CourseMinimapHud } from "./course-minimap-hud";

const course = createRaceCourse("Loop", [
  [0, 0],
  [0.01, 0],
  [0.01, 0.01],
]);

let renderer: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer!.unmount());
    renderer = undefined;
  }
  vi.unstubAllGlobals();
});

it("jumps past the leader on tap and supports drag scrubbing", async () => {
  const onChange = vi.fn();
  const onCollapsedChange = vi.fn();
  await act(async () => {
    renderer = create(
      createElement(CourseMinimapHud, {
        course,
        lanes: [{ id: "you", value: 0.3, you: true }],
        unit: "km",
        value: 0.3,
        selectedId: "you",
        finishRouteMetres: course.length,
        collapsed: false,
        onCollapsedChange,
        onChange,
        width: 100,
        height: 100,
      }),
    );
  });

  const surface = renderer!.root.findByProps({ accessibilityLabel: "Course position" });
  // Tap near the top-right corner (finish of the east-then-north L-route)
  await act(async () => {
    surface.props.onPanResponderGrant({ nativeEvent: { locationX: 86, locationY: 14 } });
    surface.props.onPanResponderRelease({}, { dx: 0, dy: 0, vx: 0 });
  });
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange.mock.calls[0]![0]).toBeGreaterThan(course.length / 1000 * 0.9);
  expect(onCollapsedChange).not.toHaveBeenCalled();

  // Drag along route toward bottom-left (start)
  await act(async () => {
    surface.props.onPanResponderGrant({ nativeEvent: { locationX: 86, locationY: 14 } });
    surface.props.onPanResponderMove({}, { dx: 0, dy: 72, vx: 0 });
    surface.props.onPanResponderMove({}, { dx: -72, dy: 72, vx: -0.2 });
    surface.props.onPanResponderRelease({}, { dx: -72, dy: 72, vx: -0.2 });
  });
  expect(onChange.mock.calls.at(-1)![0]).toBeLessThan(0.2);
  expect(onCollapsedChange).not.toHaveBeenCalled();
});

it("collapses on leftward swipe off-route and expands via grip", async () => {
  const onChange = vi.fn();
  const onCollapsedChange = vi.fn();
  await act(async () => {
    renderer = create(
      createElement(CourseMinimapHud, {
        course,
        lanes: [{ id: "you", value: 0.5, you: true }],
        unit: "km",
        value: 0.5,
        finishRouteMetres: course.length,
        collapsed: false,
        onCollapsedChange,
        onChange,
        width: 100,
        height: 100,
      }),
    );
  });

  const surface = renderer!.root.findByProps({ accessibilityLabel: "Course position" });
  // Start in empty top-left corner away from the east-then-north L-route
  await act(async () => {
    surface.props.onPanResponderGrant({ nativeEvent: { locationX: 16, locationY: 16 } });
    surface.props.onPanResponderMove({}, { dx: -44, dy: 0, vx: -0.4 });
    surface.props.onPanResponderRelease({}, { dx: -44, dy: 0, vx: -0.4 });
  });
  expect(onCollapsedChange).toHaveBeenCalledWith(true);
  expect(onChange).not.toHaveBeenCalled();

  await act(async () => {
    renderer!.update(
      createElement(CourseMinimapHud, {
        course,
        lanes: [{ id: "you", value: 0.5, you: true }],
        unit: "km",
        value: 0.5,
        finishRouteMetres: course.length,
        collapsed: true,
        onCollapsedChange,
        onChange,
      }),
    );
  });
  const expand = renderer!.root.findByProps({ accessibilityLabel: "Expand course map" });
  await act(async () => expand.props.onPress());
  expect(onCollapsedChange).toHaveBeenLastCalledWith(false);
});

it("supports accessibility increment and decrement actions", async () => {
  const onChange = vi.fn();
  await act(async () => {
    renderer = create(
      createElement(CourseMinimapHud, {
        course,
        lanes: [{ id: "you", value: 1, you: true }],
        unit: "km",
        value: 1,
        finishRouteMetres: course.length,
        collapsed: false,
        onCollapsedChange: vi.fn(),
        onChange,
      }),
    );
  });

  const surface = renderer!.root.findByProps({ accessibilityLabel: "Course position" });
  const max = surface.props.accessibilityValue.max;
  await act(async () => surface.props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } }));
  expect(onChange).toHaveBeenLastCalledWith(Math.min(max, 1 + max / 20));
  await act(async () => surface.props.onAccessibilityAction({ nativeEvent: { actionName: "decrement" } }));
  expect(onChange).toHaveBeenLastCalledWith(Math.max(0, 1 - max / 20));
});
