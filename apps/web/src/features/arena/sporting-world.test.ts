import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSportingWorldModel, createRaceCourse, freshState, reduceCompete, type CompeteState } from "@fitness-battle/shared";

const mock = vi.hoisted(() => ({
  mapboxToken: "pk.test",
}));

const MOCK_COURSES = {
  running: createRaceCourse("San Francisco", [[-122.4194, 37.7749], [-122.41, 37.78]]),
  cycling: createRaceCourse("Kyoto, Japan", [[135.7681, 35.0116], [135.77, 35.02]]),
  walking: createRaceCourse("Chicago, IL", [[-87.620677, 41.880905], [-87.619, 41.885]]),
} as const;

vi.mock("next/dynamic", () => ({
  default: () => "SportingWorldGlobeWeb",
}));
vi.mock("@/lib/env", () => ({
  webEnv: {
    get mapboxAccessToken() {
      return mock.mapboxToken;
    },
  },
}));
vi.mock("@/theme/appearance-provider", () => ({
  useAppearanceMode: () => "light",
}));

import { SportingWorld } from "./sporting-world";

function buildState(): CompeteState {
  let state = freshState(new Date("2026-10-21T12:00:00Z"));
  state = reduceCompete(state, { type: "opt-in", sport: "running", now: "2026-10-21T09:00:00Z" });
  return state;
}

describe("SportingWorld (web)", () => {
  let renderer: ReactTestRenderer;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    mock.mapboxToken = "pk.test";
  });

  afterEach(async () => {
    if (renderer) await act(async () => renderer.unmount());
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders focused Globe pins across weekly events and emits pin selection events", async () => {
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

    const globe = renderer.root.findByType("SportingWorldGlobeWeb" as never);
    expect(globe.props.pins).toHaveLength(5);
    expect(globe.props.highlightedId).toBe(model.defaultSelectedId);

    const cyclingPin = model.pins.find((p) => p.sport === "cycling")!;
    await act(async () => globe.props.onAutoSelectPin(cyclingPin.id));
    expect(onSelectPin).toHaveBeenCalledWith(cyclingPin, "auto");

    const strengthPin = model.pins.find((p) => p.sport === "strength")!;
    await act(async () => globe.props.onSelectPin(strengthPin.id));
    expect(onSelectPin).toHaveBeenCalledWith(strengthPin, "tap");
  });

  it("renders fallback chip controls without Mapbox token", async () => {
    mock.mapboxToken = "";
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

    const secondPin = model.pins[1]!;
    const focusCycling = renderer.root.findByProps({ "aria-label": `${secondPin.shortLabel}, ${secondPin.sportName}` });
    await act(async () => focusCycling.props.onClick());
    expect(onSelectPin).toHaveBeenCalledWith(secondPin, "tap");
  });
});
