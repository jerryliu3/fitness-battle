import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRaceCourse } from "@fitness-battle/shared";

vi.mock("@rnmapbox/maps", () => ({
  Models: "Models",
  ShapeSource: "ShapeSource",
  ModelLayer: "ModelLayer",
}));
vi.mock("./hybrid-racer-models", () => ({
  HYBRID_RACER_PRESET_COUNT: 6,
  HYBRID_RACER_STRIDE_FRAMES: 8,
  DEFAULT_RACER_MODELS: {
    racer0_f0: 1,
    racer0_f1: 2,
    racer1_f0: 3,
    racer2_f0: 4,
    racer5_f0: 5,
  },
  defaultRacerModelIdForIndex: (index: number, frame = 0) =>
    `racer${index % 6}_f${frame % 8}`,
}));
vi.mock("../lib/racer-glb-cache", () => ({
  getCustomRacerGlbUris: () => null,
  subscribeCustomRacerModels: () => () => {},
}));

import { HybridRacersLayer, strideFrameForDistance } from "./hybrid-racers-layer";

describe("HybridRacersLayer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("cycles stride frames at ~11 Hz close up and only registers used preset models", async () => {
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

    // Only presets 0 and 1 should be registered in <Models> (not unused presets 2..5)
    const modelKeys = Object.keys(renderer.root.findByType("Models" as never).props.models);
    expect(modelKeys).toEqual(expect.arrayContaining(["racer0_f0", "racer1_f0"]));
    expect(modelKeys).not.toContain("racer2_f0");
    expect(modelKeys).not.toContain("racer5_f0");

    const ids = () =>
      renderer.root
        .findByType("ShapeSource" as never)
        .props.shape.features.map((f: { properties: { modelId: string } }) => f.properties.modelId);

    expect(ids()).toEqual(["racer0_f0", "racer1_f3"]);

    await act(async () => {
      vi.advanceTimersByTime(88);
    });
    expect(ids()).toEqual(["racer0_f1", "racer1_f4"]);

    await act(async () => {
      vi.advanceTimersByTime(88);
    });
    expect(ids()).toEqual(["racer0_f2", "racer1_f5"]);

    await act(async () => renderer.unmount());
  });

  it("slows stride cadence when zoomed out near minZoom (closeUp=false)", async () => {
    const course = createRaceCourse("Loop", [[-73.9735, 40.7681], [-73.9645, 40.7812]]);
    const callouts = [
      { id: "you", coordinate: [-73.9735, 40.7681] as [number, number], metres: 10, you: true },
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
          closeUp: false,
          reduced: false,
          replayActive: false,
        }),
      );
    });

    const firstId = () =>
      renderer.root.findByType("ShapeSource" as never).props.shape.features[0].properties.modelId;

    expect(firstId()).toBe("racer0_f0");
    await act(async () => {
      vi.advanceTimersByTime(90);
    });
    expect(firstId()).toBe("racer0_f0");
    await act(async () => {
      vi.advanceTimersByTime(50);
    });
    expect(firstId()).toBe("racer0_f1");

    await act(async () => renderer.unmount());
  });

  it("locks stride frames to distance travelled during replay instead of running a timer", async () => {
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

    expect(firstId()).toBe(`racer0_f${strideFrameForDistance(0, 0)}`);

    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(firstId()).toBe(`racer0_f${strideFrameForDistance(0, 0)}`);

    await act(async () => {
      renderer.update(
        createElement(HybridRacersLayer, {
          course,
          callouts: [{ ...callouts[0]!, metres: 0.7 }],
          userId: "u1",
          active: true,
          visible: true,
          reduced: false,
          replayActive: true,
        }),
      );
    });
    expect(firstId()).toBe("racer0_f4");

    await act(async () => renderer.unmount());
  });
});
