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
  DEFAULT_RACER_MODELS: {
    racer0_stand: 1,
    racer0_run: 2,
    racer1_stand: 3,
    racer1_run: 4,
    racer2_stand: 5,
    racer2_run: 6,
  },
  defaultRacerModelIdForIndex: (index: number, moving = false) =>
    `racer${index % 4}_${moving ? "run" : "stand"}`,
}));
vi.mock("../lib/racer-glb-cache", () => ({
  getCustomRacerGlbUri: () => null,
  subscribeCustomRacerModels: () => () => {},
}));

import { HybridRacersLayer } from "./hybrid-racers-layer";

describe("HybridRacersLayer", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses standing pose when stationary, run pose during replay, proportional 2.4 scale, and opaque location-indicator", async () => {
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
          reduced: false,
          replayActive: false,
        }),
      );
    });

    const modelKeys = Object.keys(renderer.root.findByType("Models" as never).props.models);
    expect(modelKeys).toEqual(["racer0_stand", "racer0_run", "racer1_stand", "racer1_run"]);
    expect(modelKeys).not.toContain("racer2_stand");

    const modelLayer = renderer.root.findByType("ModelLayer" as never);
    expect(modelLayer.props.style.modelScale).toEqual([2.4, 2.4, 2.4]);
    expect(modelLayer.props.style.modelType).toBe("location-indicator");
    expect(modelLayer.props.style.modelOpacity).toBe(1);

    const features = () =>
      renderer.root.findByType("ShapeSource" as never).props.shape.features;
    expect(features()[0].properties.bearing).toBeCloseTo(
      (courseForwardHeading(course, 10) + 180) % 360,
      4,
    );
    expect(features().map((f: { properties: { modelId: string } }) => f.properties.modelId)).toEqual([
      "racer0_stand",
      "racer1_stand",
    ]);

    await act(async () => {
      renderer.update(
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
    expect(features().map((f: { properties: { modelId: string } }) => f.properties.modelId)).toEqual([
      "racer0_run",
      "racer1_run",
    ]);

    await act(async () => renderer.unmount());
  });
});
