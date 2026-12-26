import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRaceCourse, freshState, MEDAL_GOLD, reduceCompete, type CompeteState } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  scrollTo: vi.fn(),
  playCue: vi.fn(),
  setCamera: vi.fn(),
}));

const MOCK_COURSES = {
  running: createRaceCourse("San Francisco", [[-122.4194, 37.7749], [-122.41, 37.78]]),
  cycling: createRaceCourse("Kyoto, Japan", [[135.7681, 35.0116], [135.77, 35.02]]),
  walking: createRaceCourse("Chicago, IL", [[-87.620677, 41.880905], [-87.619, 41.885]]),
} as const;

vi.mock("react-native", () => {
  class AnimatedValue {
    value: number;
    constructor(v: number) {
      this.value = v;
    }
    setValue(v: number) {
      this.value = v;
    }
    stopAnimation() {}
    interpolate() {
      return 0;
    }
  }
  return {
    Animated: {
      Value: AnimatedValue,
      View: "AnimatedView",
      ScrollView: "AnimatedScrollView",
      createAnimatedComponent: (c: unknown) => c,
      loop: () => ({ start() {}, stop() {} }),
      sequence: (steps: unknown[]) => steps[0],
      timing: () => ({ start() {}, stop() {} }),
      event: (_mapping: unknown, config?: { listener?: (e: unknown) => void }) => (e: unknown) =>
        config?.listener?.(e),
    },
    Easing: {
      inOut: () => () => 0,
      out: () => (progress: number) => progress,
      ease: () => 0,
      cubic: () => 0,
    },
    Platform: { OS: "ios" },
    Pressable: "Pressable",
    StyleSheet: { create: (s: unknown) => s },
    Text: "Text",
    View: "View",
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1, scale: 3 }),
  };
});

vi.mock("react-native-gesture-handler", () => {
  const makeGesture = () => {
    const gesture: Record<string, unknown> = {};
    for (const method of [
      "cancelsTouchesInView",
      "shouldCancelWhenOutside",
      "onTouchesDown",
      "onTouchesUp",
      "onTouchesCancelled",
      "onFinalize",
    ]) {
      gesture[method] = () => gesture;
    }
    return gesture;
  };
  return { GestureDetector: "GestureDetector", Gesture: { Manual: makeGesture } };
});

vi.mock("react-native-reanimated", () => ({
  default: { View: "ReanimatedView" },
  Extrapolation: { CLAMP: "clamp" },
  interpolate: (v: number) => v,
  runOnJS: (fn: unknown) => fn,
  useAnimatedReaction: () => {},
  useAnimatedStyle: (fn: () => unknown) => fn(),
  useSharedValue: (v: number) => ({ value: v }),
  withTiming: (v: number) => v,
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => unknown, ...args: unknown[]) => fn(...args),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
vi.mock("@rnmapbox/maps", () => ({
  default: { setAccessToken: vi.fn() },
  Atmosphere: "Atmosphere",
  Camera: "Camera",
  CircleLayer: "CircleLayer",
  MapView: "MapView",
  ShapeSource: "ShapeSource",
  StyleImport: "StyleImport",
  SymbolLayer: "SymbolLayer",
}));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ offlineMode: false }) }));
vi.mock("../lib/compete-store", () => ({ useCompeteStore: () => ({ debugActive: false }) }));
vi.mock("../lib/env", () => ({ mobileEnv: { mapboxAccessToken: "pk.test" } }));
vi.mock("../lib/haptics", () => ({ playCue: mock.playCue }));
vi.mock("../theme", () => ({
  cardElevationStyle: () => ({}),
  useAppTheme: () => ({ mode: "light" }),
  useThemeColors: () => ({
    card: "#ffffff",
    line: "#e3e9e7",
    ink: "#142b3b",
    focusRing: "#edc420",
    actionPrimary: "#edc420",
    textOnAction: "#142b3b",
    soft: "#f2f4f3",
    paper: "#ffffff",
    podiumGold: "#edc420",
    white: "#ffffff",
    actionSoft: "#fff5d1",
    accentSecondarySoft: "#e9eff2",
  }),
}));
vi.mock("../ui/app-icon", () => ({ AppIcon: "AppIcon" }));
vi.mock("../ui/carousel-page-indicator", () => ({ CarouselPageIndicator: "CarouselPageIndicator" }));
vi.mock("../ui/medal-gold-fill", () => ({ MedalGoldFill: "MedalGoldFill" }));
vi.mock("../ui/section", () => ({ AppText: "AppText" }));
vi.mock("../ui/use-local-light-preset", () => ({ useLocalLightPreset: () => "day" }));
vi.mock("../ui/use-reduced-motion", () => ({ useReducedMotion: () => false }));
vi.mock("./compete-home-sections", () => ({ EventArt: "EventArt" }));
vi.mock("./deferred-course-map", () => ({ nativeCourseMapAvailable: false }));
vi.mock("./event-home", () => ({ CoursePreview: "CoursePreview" }));
vi.mock("./use-competition-course", () => ({
  useCompetitionCourse: (sport: keyof typeof MOCK_COURSES) => ({ course: MOCK_COURSES[sport] ?? null }),
}));

import { SportingWorld, sportingWorldStageHeight } from "./sporting-world";
import SportingWorldGlobeNative from "./sporting-world-globe";
import { buildSportingWorldModel, type SportingWorldPin } from "@fitness-battle/shared";

function buildState(): CompeteState {
  let state = freshState(new Date("2026-10-21T12:00:00Z"));
  state = reduceCompete(state, { type: "opt-in", sport: "running", now: "2026-10-21T09:00:00Z" });
  return state;
}

describe("SportingWorld (mobile)", () => {
  let renderer: ReactTestRenderer;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    mock.scrollTo.mockClear();
    mock.playCue.mockClear();
    mock.setCamera.mockClear();
  });

  afterEach(async () => {
    if (renderer) await act(async () => renderer.unmount());
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("computes consistent stage height and renders fallback globe card when Mapbox native view is unavailable", async () => {
    expect(sportingWorldStageHeight(390)).toBe(320);
    const model = buildSportingWorldModel(buildState(), new Date("2026-10-21T12:00:00Z"), MOCK_COURSES);
    const onSelectPin = vi.fn();
    await act(async () => {
      renderer = create(
        createElement(SportingWorld, {
          model,
          selectedPinId: model.defaultSelectedId,
          onSelectPin,
        }),
      );
    });

    expect(renderer.root.findAllByType("AppText" as never).some((n) => n.props.children === model.pins[0]!.shortLabel)).toBe(true);
    const secondPin = model.pins[1]!;
    const fallbackCta = renderer.root.findByProps({ accessibilityLabel: `${secondPin.shortLabel}, ${secondPin.sportName}` });
    await act(async () => fallbackCta.props.onPress());
    expect(mock.playCue).toHaveBeenCalledWith("selection");
    expect(onSelectPin).toHaveBeenCalledWith(secondPin, "tap");
  });

  it("renders the globe at world scale before there are destinations", async () => {
    await act(async () => {
      renderer = create(createElement(SportingWorldGlobeNative, {
        pins: [],
        selectedId: "",
        zoom: 0.65,
        earthZoom: 0.65,
        onSelectPin: vi.fn(),
      }));
    });

    expect(renderer.root.findByType("MapView" as never).props.projection).toBe("globe");
    expect(renderer.root.findByType("Camera" as never).props.defaultSettings.zoomLevel).toBe(0.65);
    const citySource = renderer.root
      .findAllByType("ShapeSource" as never)
      .find((node) => node.props.id === "sporting-world-cities");
    expect(citySource?.props.shape.features).toEqual([]);
  });

  it("keeps the complete gold paint on the first visible pulse frame", async () => {
    const model = buildSportingWorldModel(buildState(), new Date("2026-10-21T12:00:00Z"), MOCK_COURSES);
    await act(async () => {
      renderer = create(createElement(SportingWorldGlobeNative, {
        pins: model.pins,
        selectedId: model.defaultSelectedId,
        lightPins: true,
        zoom: 0.65,
        earthZoom: 0.65,
        onSelectPin: vi.fn(),
      }));
    });
    const pulse = () => renderer.root.findAllByType("CircleLayer" as never)
      .find((node) => node.props.id === "sporting-world-pulse-ring")!.props.style;
    expect(pulse().circleOpacity).toBe(0);

    const frames = vi.mocked(requestAnimationFrame).mock.calls;
    await act(async () => {
      frames[0]![0](0);
      frames[1]![0](100);
    });
    expect(pulse()).toMatchObject({
      circleColor: MEDAL_GOLD.srgb,
      circlePitchAlignment: "map",
      circleStrokeWidth: 0,
    });
    expect(pulse().circleOpacity).toBeGreaterThan(0);
    expect(pulse().circleRadius).toBeGreaterThan(6.5);
  });

  it("uses gold horizon rings and waits for the city to reach one-third of the viewport", async () => {
    vi.useFakeTimers();
    const model = buildSportingWorldModel(buildState(), new Date("2026-10-21T12:00:00Z"), MOCK_COURSES);
    const pins: SportingWorldPin[] = [
      { ...model.pins[0]!, id: "current", coordinate: [0, 26] },
      { ...model.pins[1]!, id: "next", coordinate: [35, 26] },
    ];
    const getPointInView = vi.fn().mockResolvedValue([261, 200]);
    const onAutoSelectPin = vi.fn();
    await act(async () => {
      renderer = create(createElement(SportingWorldGlobeNative, {
        pins,
        selectedId: "current",
        horizon: true,
        autoSpin: true,
        zoom: 1.3,
        earthZoom: 1.3,
        onSelectPin: vi.fn(),
        onAutoSelectPin,
      }), {
        createNodeMock: (element) => element.type === "MapView"
          ? { getPointInView }
          : element.type === "Camera" ? { setCamera: mock.setCamera } : null,
      });
    });
    const dots = renderer.root.findAllByType("CircleLayer" as never)
      .find((node) => node.props.id === "sporting-world-dots")!;
    expect(dots.props.style.circleStrokeColor).toBe("#edc420");
    expect(dots.props.style.circleColor).toEqual([
      "case", ["==", ["get", "selected"], 1], "#edc420", "#ffffff",
    ]);
    await act(async () => {
      renderer.root.findByType("ReanimatedView" as never).props.onLayout({
        nativeEvent: { layout: { width: 390, height: 844 } },
      });
      await vi.advanceTimersByTimeAsync(1680);
    });
    expect(getPointInView).toHaveBeenCalledWith([35, 26]);
    expect(onAutoSelectPin).not.toHaveBeenCalled();

    getPointInView.mockResolvedValue([260, 200]);
    await act(async () => { await vi.advanceTimersByTimeAsync(120); });
    expect(onAutoSelectPin).toHaveBeenCalledExactlyOnceWith("next");
  });

  it("formats special pin labels with ★ and preserves pin highlight state on SportingWorldGlobeNative", async () => {
    const pins: SportingWorldPin[] = [
      {
        id: "san-francisco",
        kind: "gps",
        targetSection: "enrolled",
        targetKey: "running",
        sport: "running",
        sportName: "Running",
        title: "San Francisco",
        shortLabel: "San Francisco",
        location: "San Francisco, CA",
        coordinate: [-122.4194, 37.7749],
        status: "Registered",
        activeWeek: true,
        registered: true,
      },
      {
        id: "kyoto:special:relay",
        kind: "special",
        targetSection: "special",
        targetKey: "relay",
        sport: "cycling",
        sportName: "Pair · 72h",
        title: "Kyoto Relay",
        shortLabel: "Kyoto",
        location: "Kyoto, Japan",
        coordinate: [135.7681, 35.0116],
        status: "Open this week",
        activeWeek: true,
        registered: false,
      },
    ];
    const onTap = vi.fn();
    await act(async () => {
      renderer = create(
        createElement(SportingWorldGlobeNative, {
          pins,
          selectedId: "san-francisco",
          highlightedId: null,
          zoom: 1.5,
          earthZoom: 1.5,
          onSelectPin: onTap,
        }),
        {
          createNodeMock: (el) => (el.type === "Camera" ? { setCamera: mock.setCamera } : null),
        },
      );
    });

    const camera = renderer.root.findByType("Camera" as never);
    expect(camera.props.minZoomLevel).toBe(0);

    const shapeSource = renderer.root
      .findAllByType("ShapeSource" as never)
      .find((node) => node.props.id === "sporting-world-cities")!;
    const shape = shapeSource.props.shape as GeoJSON.FeatureCollection<GeoJSON.Point>;
    expect(shape.features.every((f) => f.properties?.selected === 0)).toBe(true);
    expect(shape.features.find((f) => f.id === "kyoto:special:relay")?.properties?.shortLabel).toBe("★ Kyoto");
    expect(mock.setCamera).not.toHaveBeenCalled();

    await act(async () => {
      shapeSource.props.onPress({ features: [{ properties: { id: "kyoto:special:relay" } }] });
    });
    expect(onTap).toHaveBeenCalledWith("kyoto:special:relay");
    expect(mock.setCamera).toHaveBeenCalledTimes(1);

    await act(async () => {
      renderer.update(
        createElement(SportingWorldGlobeNative, {
          pins,
          selectedId: "kyoto:special:relay",
          highlightedId: "kyoto:special:relay",
          zoom: 1.5,
          earthZoom: 1.5,
          onSelectPin: onTap,
        }),
      );
    });

    const updatedShape = renderer.root
      .findAllByType("ShapeSource" as never)
      .find((node) => node.props.id === "sporting-world-cities")!.props.shape as GeoJSON.FeatureCollection<GeoJSON.Point>;
    expect(updatedShape.features.find((f) => f.id === "san-francisco")?.properties?.registered).toBe(1);

    expect(updatedShape.features.find((f) => f.id === "kyoto:special:relay")?.properties?.registered).toBe(0);
    expect(updatedShape.features.find((f) => f.id === "kyoto:special:relay")?.properties?.selected).toBe(1);
    expect(mock.setCamera).toHaveBeenCalledTimes(1);

    await act(async () => {
      renderer.update(
        createElement(SportingWorldGlobeNative, {
          pins,
          selectedId: "san-francisco",
          highlightedId: "san-francisco",
          focusRequest: 1,
          zoom: 1.5,
          earthZoom: 1.5,
          onSelectPin: onTap,
        }),
      );
    });
    expect(mock.setCamera).toHaveBeenCalledTimes(2);
    expect(mock.setCamera).toHaveBeenLastCalledWith(
      expect.objectContaining({
        centerCoordinate: [-122.4194, 37.7749],
        animationMode: "easeTo",
      }),
    );
  });
});
