import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { courseForwardHeading, createRaceCourse } from "@fitness-battle/shared";

vi.mock("@rnmapbox/maps", () => ({
  Models: "Models",
  ShapeSource: "ShapeSource",
  ModelLayer: "ModelLayer",
}));
vi.mock("./hybrid-racer-models", () => ({
  HYBRID_RACER_PRESET_COUNT: 4,
  HYBRID_RACER_STRIDE_FRAMES: 16,
  DEFAULT_RACER_MODELS: {
    racer0_f0: 1,
    racer0_f1: 2,
    racer1_f0: 3,
    racer2_f0: 4,
    racer3_f0: 5,
  },
  defaultRacerModelIdForIndex: (index: number, frame = 0) =>
    `racer${index % 4}_f${frame % 16}`,
}));
vi.mock("../lib/racer-glb-cache", () => ({
  getCustomRacerGlbUris: () => null,
  subscribeCustomRacerModels: () => () => {},
}));

import { HybridRacersLayer } from "./hybrid-racers-layer";

describe("HybridRacersLayer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("cycles 16 stride frames smoothly (~23 fps), faces forward (+180 deg), renders opaque, and prunes unused VRAM models", async () => {
    const course = createRaceCourse("Loop", [[-73.9735, 40.7681], [-73.9645, 40.7812]]);
    const callouts = [
      { id: "you", coordinate: [-73.9735, 40.7681] as [number, number], metres: 10, you: true },
      { id: "rival", coordinate: [-73.972, 40.77] as [number, number], metres: 20 },
    ];
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(HybridRacersLayer, {
          course,
          callouts,
          userId: "u1",
          active: true,
          visible: true,
          closeUp: true,
          reduced: false,
          replayActive: false,
        }),
      );
    });

    // Only presets 0 and 1 should be registered in <Models>
    const modelKeys = Object.keys(renderer.root.findByType("Models" as never).props.models);
    expect(modelKeys).toEqual(expect.arrayContaining(["racer0_f0", "racer1_f0"]));
    expect(modelKeys).not.toContain("racer2_f0");
    expect(modelKeys).not.toContain("racer3_f0");

    // Opaque location-indicator rendering (never faded by Mapbox building transparency)
    const modelLayer = renderer.root.findByType("ModelLayer" as never);
    expect(modelLayer.props.style.modelType).toBe("location-indicator");
    expect(modelLayer.props.style.modelOpacity).toBe(1);

    // Forward bearing aligned with +180° offset for glTF +Z forward
    const features = () =>
      renderer.root.findByType("ShapeSource" as never).props.shape.features;
    expect(features()[0].properties.bearing).toBeCloseTo(
      (courseForwardHeading(course, 10) + 180) % 360,
      4,
    );

    const ids = () =>
      features().map((f: { properties: { modelId: string } }) => f.properties.modelId);

    expect(ids()).toEqual(["racer0_f0", "racer1_f5"]);

    await act(async () => {
      vi.advanceTimersByTime(44);
    });
    expect(ids()).toEqual(["racer0_f1", "racer1_f6"]);

    await act(async () => {
      vi.advanceTimersByTime(44);
    });
    expect(ids()).toEqual(["racer0_f2", "racer1_f7"]);

    await act(async () => renderer.unmount());
  });

  it("uses brisk continuous cadence during replay instead of strobing on compressed weekly distance", async () => {
    const course = createRaceCourse("Loop", [[-73.9735, 40.7681], [-73.9645, 40.7812]]);
    const callouts = [
      { id: "you", coordinate: [-73.9735, 40.7681] as [number, number], metres: 0, you: true },
    ];
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        createElement(HybridRacersLayer, {
          course,
          callouts,
          userId: "u1",
          active: true,
          visible: true,
          reduced: false,
          replayActive: true,
        }),
      );
    });

    const firstId = () =>
      renderer.root.findByType("ShapeSource" as never).props.shape.features[0].properties.modelId;

    expect(firstId()).toBe("racer0_f0");
    await act(async () => {
      vi.advanceTimersByTime(36);
    });
    expect(firstId()).toBe("racer0_f1");

    await act(async () => renderer.unmount());
  });
});
